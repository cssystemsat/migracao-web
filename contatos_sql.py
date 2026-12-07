"""Controle de contatos ativos (2026-12-07).

Registro diário e rápido de "falei com o cliente hoje", com histórico (uma
linha por cliente por dia em `contatos_ativos`). Substitui o botão de telefone
do sistema antigo (kanban_dashboard_dev), que só gravava a data do último
contato na planilha.

Regras (todas aqui, numa fonte só — rotas e telas só leem o resultado):
- O contato é do CLIENTE: registrado por qualquer pessoa, conta para todas as
  carteiras em que o cliente está. Guardamos quem registrou.
- Só clientes ativos (sem churn).
- Grupo do cliente: "implantacao" se a implantação não foi concluída (mesma
  regra de flags_sql.fases_supervisao_do_cliente); senão o estagio
  (onboarding/ongoing).
- Carteira: em implantação o cliente está na carteira do Implantador E do CS;
  nos outros grupos, só na do CS. Responsável = nome (csm_nome /
  implantador_nome), como no resto do sistema (nem todo CS tem login).
- Prazo = prazo do grupo (config), se preenchido; senão prazo_padrao_dias.
- dias = hoje - último contato; sem registro = "Nunca".
- Status: hoje (cinza) | verde (dias < 70% do prazo) | amarelo (até o prazo) |
  vermelho (acima do prazo) | critico (acima de 3x o prazo ou Nunca).
  "Em dia" = dias <= prazo.
- Métricas por responsável e grupo: % em dia (hoje), cobertura semanal
  (segunda a domingo) e mensal = clientes distintos com contato no período /
  carteira.

NÃO entra na Timeline nem no Histórico da Ficha (decisão da usuária).
"""
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select

import filtros_sql
from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, ClienteChurn, ContatoAtivo, ContatoConfig, ContatoCoberturaSemanal, Usuario, UsuarioSupervisaoFase

FUSO_BR = ZoneInfo("America/Sao_Paulo")
GRUPOS = ("implantacao", "onboarding", "ongoing")
ROTULOS_GRUPO = {"implantacao": "Implantação", "onboarding": "Onboarding", "ongoing": "Ongoing"}
STATUS = ("hoje", "verde", "amarelo", "vermelho", "critico")
NOTA_MAX = 280
SEM_RESPONSAVEL = "Sem responsável"
LIMITE_HISTORICO_MAX = 50

# Chave -> valor inicial (o mesmo da migração e3b7c1d9a5f2). None = vazio.
CONFIG_PADRAO = {
    "prazo_padrao_dias": 10,
    "prazo_implantacao_dias": None,
    "prazo_onboarding_dias": None,
    "prazo_ongoing_dias": None,
    "meta_cobertura_semanal": 25,
    "meta_cobertura_mensal": 90,
    "meta_em_dia": 90,
}
CHAVES_PRAZO_GRUPO = {g: f"prazo_{g}_dias" for g in GRUPOS}
CHAVES_OPCIONAIS = set(CHAVES_PRAZO_GRUPO.values())


class ContatoErro(Exception):
    """Erro de regra (vira 400/403/404 na rota)."""

    def __init__(self, mensagem, status=400):
        super().__init__(mensagem)
        self.status = status


def hoje_local():
    return datetime.now(FUSO_BR).date()


def inicio_semana(dia):
    return dia - timedelta(days=dia.weekday())


# --- Configuração ----------------------------------------------------------

def _num(valor):
    if valor is None:
        return None
    valor = Decimal(valor)
    return int(valor) if valor == valor.to_integral_value() else float(valor)


def ler_config(sessao=None):
    def _ler(s):
        cfg = dict(CONFIG_PADRAO)
        for linha in s.scalars(select(ContatoConfig)):
            if linha.chave in cfg:
                cfg[linha.chave] = _num(linha.valor)
        return cfg
    if sessao is not None:
        return _ler(sessao)
    with obter_sessao_leitura() as s:
        return _ler(s)


def salvar_config(campos, autor=""):
    """Grava as chaves conhecidas. Prazos são inteiros >= 1 (o da fase aceita
    vazio = usa o padrão); metas são % de 0 a 100. -> config completa."""
    novos = {}
    for chave, valor in (campos or {}).items():
        if chave not in CONFIG_PADRAO:
            continue
        if valor in (None, ""):
            if chave not in CHAVES_OPCIONAIS:
                raise ContatoErro(f"Preencha {chave}.")
            novos[chave] = None
            continue
        try:
            numero = Decimal(str(valor).replace(",", "."))
        except Exception:
            raise ContatoErro(f"Valor inválido em {chave}.")
        if chave.startswith("prazo_"):
            if numero != numero.to_integral_value() or numero < 1 or numero > 365:
                raise ContatoErro("Prazo deve ser um número inteiro de dias entre 1 e 365.")
        elif numero < 0 or numero > 100:
            raise ContatoErro("Meta deve ser um percentual entre 0 e 100.")
        novos[chave] = numero
    with obter_sessao() as s:
        existentes = {c.chave: c for c in s.scalars(select(ContatoConfig))}
        for chave, valor in novos.items():
            linha = existentes.get(chave)
            if linha is None:
                s.add(ContatoConfig(chave=chave, valor=valor, atualizado_por=autor))
            else:
                linha.valor = valor
                linha.atualizado_por = autor
        s.flush()
        return ler_config(s)


def prazo_do_grupo(grupo, cfg):
    return cfg.get(CHAVES_PRAZO_GRUPO.get(grupo, "")) or cfg["prazo_padrao_dias"]


# --- Regras puras ----------------------------------------------------------

def grupo_do_cliente(cliente):
    """implantacao enquanto a implantação não foi concluída; senão o estagio.
    Mesma regra de flags_sql.fases_supervisao_do_cliente e do emImplantacao
    do front."""
    if cliente.estagio != "ongoing" and cliente.tem_implantacao is not False and not cliente.implantado:
        return "implantacao"
    return cliente.estagio if cliente.estagio in GRUPOS else "onboarding"


def responsaveis_do_cliente(cliente, grupo):
    """Carteiras em que o cliente está: em implantação, Implantador e CS (os
    dois); senão só o CS. Sem nenhum -> [SEM_RESPONSAVEL]."""
    nomes = []
    candidatos = [cliente.implantador_nome, cliente.csm_nome] if grupo == "implantacao" else [cliente.csm_nome]
    for nome in candidatos:
        nome = (nome or "").strip()
        if nome and nome not in nomes:
            nomes.append(nome)
    return nomes or [SEM_RESPONSAVEL]


def status_do_contato(dias, prazo):
    """dias None = Nunca."""
    if dias is None:
        return "critico"
    if dias <= 0:
        return "hoje"
    if dias < 0.7 * prazo:
        return "verde"
    if dias <= prazo:
        return "amarelo"
    if dias > 3 * prazo:
        return "critico"
    return "vermelho"


def em_dia(dias, prazo):
    return dias is not None and dias <= prazo


def _pct(parte, total):
    return round(parte * 100.0 / total, 1) if total else None


# --- Leitura base ----------------------------------------------------------

def _ultimos_contatos(sessao, ate=None):
    """{cliente_id: ContatoAtivo} com o contato mais recente (até `ate`)."""
    sub = select(ContatoAtivo.cliente_id, func.max(ContatoAtivo.data).label("ultima"))
    if ate is not None:
        sub = sub.where(ContatoAtivo.data <= ate)
    sub = sub.group_by(ContatoAtivo.cliente_id).subquery()
    linhas = sessao.scalars(
        select(ContatoAtivo).join(
            sub, (ContatoAtivo.cliente_id == sub.c.cliente_id) & (ContatoAtivo.data == sub.c.ultima)))
    return {c.cliente_id: c for c in linhas}


def _clientes_ativos(sessao):
    return sessao.scalars(select(Cliente).where(filtros_sql.cliente_ativo())).all()


def _contatados_entre(sessao, inicio, fim):
    return set(sessao.scalars(
        select(ContatoAtivo.cliente_id).where(ContatoAtivo.data >= inicio, ContatoAtivo.data <= fim).distinct()))


def _montar_itens(sessao, cfg, hoje):
    ultimos = _ultimos_contatos(sessao, ate=hoje)
    itens = []
    for c in _clientes_ativos(sessao):
        grupo = grupo_do_cliente(c)
        prazo = prazo_do_grupo(grupo, cfg)
        ultimo = ultimos.get(c.id)
        dias = (hoje - ultimo.data).days if ultimo else None
        itens.append({
            "cliente_id": c.id,
            "idcentral": c.idcentral,
            "cliente": c.cliente,
            "csm": c.csm_nome or "",
            "implantador": c.implantador_nome or "",
            "responsaveis": responsaveis_do_cliente(c, grupo),
            "grupo": grupo,
            "ultimo_contato": ultimo.data.isoformat() if ultimo else None,
            "ultimo_por": (ultimo.usuario_nome or "") if ultimo else "",
            "ultima_nota": (ultimo.nota or "") if ultimo else "",
            "ultima_origem": ultimo.origem if ultimo else None,
            "dias": dias,
            "prazo": prazo,
            "status": status_do_contato(dias, prazo),
            "em_dia": em_dia(dias, prazo),
        })
    return itens


def _ordem_atraso(item):
    # Nunca primeiro; depois maior dias/prazo; empate pelo nome.
    razao = float("inf") if item["dias"] is None else item["dias"] / item["prazo"]
    return (-razao, (item["cliente"] or "").lower())


def listar(responsavel=None, grupo=None, status=None, busca=None, hoje=None):
    """Lista de clientes ativos com o estado do contato, do mais atrasado ao
    mais recente. `status` aceita um ou vários (lista ou "a,b")."""
    hoje = hoje or hoje_local()
    if isinstance(status, str):
        status = [s for s in status.split(",") if s]
    with obter_sessao_leitura() as s:
        cfg = ler_config(s)
        itens = _montar_itens(s, cfg, hoje)
    if responsavel:
        itens = [i for i in itens if responsavel in i["responsaveis"]]
    if grupo:
        itens = [i for i in itens if i["grupo"] == grupo]
    if status:
        itens = [i for i in itens if i["status"] in status]
    if busca:
        alvo = _normalizar(busca)
        itens = [i for i in itens if alvo in _normalizar(i["cliente"]) or alvo in _normalizar(i["idcentral"])]
    itens.sort(key=_ordem_atraso)
    return itens


def _normalizar(texto):
    import unicodedata
    return unicodedata.normalize("NFKD", str(texto or "")).encode("ascii", "ignore").decode().lower().strip()


def responsaveis_existentes():
    with obter_sessao_leitura() as s:
        nomes = set()
        for c in _clientes_ativos(s):
            nomes.update(responsaveis_do_cliente(c, grupo_do_cliente(c)))
    nomes.discard(SEM_RESPONSAVEL)
    return sorted(nomes, key=str.lower)


# --- Registro --------------------------------------------------------------

def _contato_para_dict(c):
    return {
        "id": c.id, "cliente_id": c.cliente_id, "data": c.data.isoformat(),
        "usuario_id": c.usuario_id, "usuario_nome": c.usuario_nome or "",
        "nota": c.nota or "", "origem": c.origem,
    }


def _limpar_nota(nota):
    nota = (nota or "").strip()
    if len(nota) > NOTA_MAX:
        raise ContatoErro(f"A nota pode ter até {NOTA_MAX} caracteres.")
    return nota


def _pode_mexer(contato, usuario_id, admin):
    return admin or (contato.usuario_id and contato.usuario_id == usuario_id)


def registrar_hoje(cliente_id, usuario_id, usuario_nome, nota=None, admin=False, hoje=None):
    """Upsert do contato de hoje. Já registrado hoje: `nota` (se vier) é
    atualizada por quem registrou ou admin; por outra pessoa o registro fica
    como está (o contato já conta pro cliente). -> (dict, criado: bool)."""
    hoje = hoje or hoje_local()
    nota_limpa = None if nota is None else _limpar_nota(nota)
    with obter_sessao() as s:
        cliente = s.get(Cliente, cliente_id)
        if cliente is None:
            raise ContatoErro("Cliente não encontrado.", 404)
        if s.get(ClienteChurn, cliente_id) is not None:
            raise ContatoErro("Cliente cancelado (churn) não entra no controle de contatos.")
        atual = s.scalar(select(ContatoAtivo).where(ContatoAtivo.cliente_id == cliente_id, ContatoAtivo.data == hoje))
        if atual is None:
            atual = ContatoAtivo(cliente_id=cliente_id, data=hoje, usuario_id=usuario_id or None,
                                 usuario_nome=usuario_nome or "", nota=nota_limpa or "", origem="app")
            s.add(atual)
            s.flush()
            return _contato_para_dict(atual), True
        if nota_limpa is not None and nota_limpa != (atual.nota or ""):
            if not _pode_mexer(atual, usuario_id, admin):
                raise ContatoErro(f"Contato de hoje registrado por {atual.usuario_nome or 'outra pessoa'}: "
                                  "só quem registrou ou um admin edita a nota.", 403)
            atual.nota = nota_limpa
            s.flush()
        return _contato_para_dict(atual), False


def desfazer_hoje(cliente_id, usuario_id, admin=False, hoje=None):
    """Apaga o contato de hoje (só quem registrou ou admin). -> dict apagado."""
    hoje = hoje or hoje_local()
    with obter_sessao() as s:
        atual = s.scalar(select(ContatoAtivo).where(ContatoAtivo.cliente_id == cliente_id, ContatoAtivo.data == hoje))
        if atual is None:
            raise ContatoErro("Não há contato registrado hoje para este cliente.", 404)
        if not _pode_mexer(atual, usuario_id, admin):
            raise ContatoErro(f"Só quem registrou ({atual.usuario_nome or 'outra pessoa'}) ou um admin pode desfazer.", 403)
        dados = _contato_para_dict(atual)
        s.delete(atual)
        return dados


def historico(cliente_id, limite=10):
    limite = max(1, min(int(limite or 10), LIMITE_HISTORICO_MAX))
    with obter_sessao_leitura() as s:
        linhas = s.scalars(select(ContatoAtivo).where(ContatoAtivo.cliente_id == cliente_id)
                           .order_by(ContatoAtivo.data.desc()).limit(limite))
        return [_contato_para_dict(c) for c in linhas]


def estado_do_cliente(cliente_id, hoje=None):
    """Estado do botão de um cliente só (Ficha): mesmo formato de um item de
    listar(), ou None se o cliente não está ativo."""
    hoje = hoje or hoje_local()
    with obter_sessao_leitura() as s:
        cliente = s.get(Cliente, cliente_id)
        if cliente is None:
            return None
        cfg = ler_config(s)
        grupo = grupo_do_cliente(cliente)
        prazo = prazo_do_grupo(grupo, cfg)
        ultimo = s.scalar(select(ContatoAtivo).where(ContatoAtivo.cliente_id == cliente_id, ContatoAtivo.data <= hoje)
                          .order_by(ContatoAtivo.data.desc()).limit(1))
        dias = (hoje - ultimo.data).days if ultimo else None
        return {
            "cliente_id": cliente.id, "idcentral": cliente.idcentral, "cliente": cliente.cliente, "grupo": grupo,
            "ultimo_contato": ultimo.data.isoformat() if ultimo else None,
            "ultimo_por": (ultimo.usuario_nome or "") if ultimo else "",
            "ultimo_por_id": ultimo.usuario_id if ultimo else None,
            "ultima_nota": (ultimo.nota or "") if ultimo else "",
            "dias": dias, "prazo": prazo, "status": status_do_contato(dias, prazo), "em_dia": em_dia(dias, prazo),
        }


# --- Métricas --------------------------------------------------------------

def calcular_metricas(itens, contatados_semana, contatados_mes, cfg):
    """Agrega por grupo e responsável. TOTAL de cada grupo e Geral contam
    clientes DISTINTOS (cliente em implantação está em duas carteiras, mas
    conta uma vez no total). -> {"grupos": {g: {"linhas": [...], "total": {...}}},
    "geral": {...}, "metas": {...}}."""
    def _vazio():
        return {"clientes": set(), "em_dia": set(), "semana": set(), "mes": set()}

    por_grupo = {g: {} for g in GRUPOS}
    totais = {g: _vazio() for g in GRUPOS}
    geral = _vazio()
    for item in itens:
        cid = item["cliente_id"]
        alvos = [totais[item["grupo"]], geral] + [
            por_grupo[item["grupo"]].setdefault(r, _vazio()) for r in item["responsaveis"]]
        for a in alvos:
            a["clientes"].add(cid)
            if item["em_dia"]:
                a["em_dia"].add(cid)
            if cid in contatados_semana:
                a["semana"].add(cid)
            if cid in contatados_mes:
                a["mes"].add(cid)

    metas = {"em_dia": cfg["meta_em_dia"], "semana": cfg["meta_cobertura_semanal"], "mes": cfg["meta_cobertura_mensal"]}

    def _linha(nome, a):
        carteira = len(a["clientes"])
        linha = {
            "responsavel": nome, "carteira": carteira,
            "em_dia": len(a["em_dia"]), "pct_em_dia": _pct(len(a["em_dia"]), carteira),
            "contatados_semana": len(a["semana"]), "pct_semana": _pct(len(a["semana"]), carteira),
            "contatados_mes": len(a["mes"]), "pct_mes": _pct(len(a["mes"]), carteira),
        }
        linha["metas_atingidas"] = {
            k: (linha[f"pct_{k}"] is not None and linha[f"pct_{k}"] >= metas[k]) for k in ("em_dia", "semana", "mes")}
        linha["meta_atingida"] = all(linha["metas_atingidas"].values()) if carteira else None
        return linha

    return {
        "grupos": {
            g: {
                "rotulo": ROTULOS_GRUPO[g],
                "linhas": sorted((_linha(n, a) for n, a in por_grupo[g].items()),
                                 key=lambda l: (l["responsavel"] == SEM_RESPONSAVEL, l["responsavel"].lower())),
                "total": _linha("TOTAL", totais[g]),
            } for g in GRUPOS
        },
        "geral": _linha("Geral", geral),
        "metas": metas,
    }


def cobertura(semana=None, hoje=None):
    """Métricas da semana (segunda) pedida. Semana atual: calculada na hora.
    Semana fechada: carteira, contatados e % em dia vêm da foto
    (contato_cobertura_semanal); a % do mês é recalculada com a carteira de
    hoje, até o domingo da semana (a foto não guarda o mês)."""
    hoje = hoje or hoje_local()
    semana_atual = inicio_semana(hoje)
    semana = inicio_semana(semana or semana_atual)
    if semana > semana_atual:
        raise ContatoErro("Semana no futuro.")
    fechada = semana < semana_atual
    fim_semana = semana + timedelta(days=6)
    ref = fim_semana if fechada else hoje
    with obter_sessao_leitura() as s:
        cfg = ler_config(s)
        itens = _montar_itens(s, cfg, ref)
        sem = _contatados_entre(s, semana, fim_semana)
        mes = _contatados_entre(s, ref.replace(day=1), ref)
        resultado = calcular_metricas(itens, sem, mes, cfg)
        if fechada:
            fotos = s.scalars(select(ContatoCoberturaSemanal).where(
                ContatoCoberturaSemanal.semana_inicio == semana)).all()
            resultado["foto"] = bool(fotos)
            if fotos:
                _aplicar_foto(resultado, fotos, cfg)
    resultado.update(semana_inicio=semana.isoformat(), semana_fim=fim_semana.isoformat(),
                     semana_atual=semana_atual.isoformat(), fechada=fechada)
    return resultado


def _aplicar_foto(resultado, fotos, cfg):
    """Troca carteira/contatados/% em dia pelos números gravados no
    fechamento. Linhas que não existem mais na carteira de hoje entram só com
    os números da foto."""
    metas = resultado["metas"]
    for g in GRUPOS:
        bloco = resultado["grupos"][g]
        por_nome = {l["responsavel"]: l for l in bloco["linhas"]}
        for f in (f for f in fotos if f.grupo == g):
            nome = "TOTAL" if f.responsavel == "TOTAL" else f.responsavel
            linha = bloco["total"] if nome == "TOTAL" else por_nome.get(nome)
            if linha is None:
                linha = {"responsavel": nome, "contatados_mes": None, "pct_mes": None}
                bloco["linhas"].append(linha)
            pct_em_dia = _num(f.pct_em_dia_no_fechamento)
            linha.update(carteira=f.total_carteira, contatados_semana=f.contatados,
                         pct_semana=_pct(f.contatados, f.total_carteira), pct_em_dia=pct_em_dia,
                         em_dia=None if pct_em_dia is None else round(pct_em_dia * f.total_carteira / 100))
            linha["metas_atingidas"] = {
                k: (linha.get(f"pct_{k}") is not None and linha[f"pct_{k}"] >= metas[k]) for k in ("em_dia", "semana", "mes")}
            linha["meta_atingida"] = all(linha["metas_atingidas"].values()) if linha["carteira"] else None
        bloco["linhas"].sort(key=lambda l: (l["responsavel"] == SEM_RESPONSAVEL, l["responsavel"].lower()))


def metricas_do_responsavel(responsavel, hoje=None):
    """% em dia e cobertura da semana/mês de uma pessoa (todas as fases
    juntas, clientes distintos) — card da Visão Geral."""
    hoje = hoje or hoje_local()
    with obter_sessao_leitura() as s:
        cfg = ler_config(s)
        itens = [i for i in _montar_itens(s, cfg, hoje) if responsavel in i["responsaveis"]]
        semana = inicio_semana(hoje)
        sem = _contatados_entre(s, semana, hoje)
        mes = _contatados_entre(s, hoje.replace(day=1), hoje)
    m = calcular_metricas(itens, sem, mes, cfg)
    return {**m["geral"], "metas": m["metas"]}


# --- Foto da semana fechada -----------------------------------------------

# Evita refazer a consulta a cada requisição depois que a foto já existe
# (por processo; com vários processos cada um confere uma vez).
_semana_fechada_verificada = None

def fechar_semanas_pendentes(hoje=None):
    """Grava a foto da última semana fechada se ainda não existe. Sem
    agendador no app: roda no primeiro acesso às telas de contatos depois que
    a semana fecha. Só a ÚLTIMA semana fechada — semanas mais antigas que
    ninguém abriu ficam sem foto (a carteira daquela época não é conhecida).
    Idempotente (UNIQUE semana/responsável/grupo). -> semana gravada ou None."""
    global _semana_fechada_verificada
    hoje = hoje or hoje_local()
    semana = inicio_semana(hoje) - timedelta(days=7)
    if _semana_fechada_verificada == semana:
        return None
    with obter_sessao_leitura() as s:
        if s.scalar(select(func.count()).select_from(ContatoCoberturaSemanal)
                    .where(ContatoCoberturaSemanal.semana_inicio == semana)):
            _semana_fechada_verificada = semana
            return None
    fim = semana + timedelta(days=6)
    with obter_sessao() as s:
        cfg = ler_config(s)
        itens = _montar_itens(s, cfg, fim)
        sem = _contatados_entre(s, semana, fim)
        m = calcular_metricas(itens, sem, set(), cfg)
        existentes = {(f.responsavel, f.grupo) for f in s.scalars(select(ContatoCoberturaSemanal).where(
            ContatoCoberturaSemanal.semana_inicio == semana))}
        for g, bloco in m["grupos"].items():
            for linha in bloco["linhas"] + [bloco["total"]]:
                if (linha["responsavel"], g) in existentes or not linha["carteira"]:
                    continue
                s.add(ContatoCoberturaSemanal(
                    semana_inicio=semana, responsavel=linha["responsavel"], grupo=g,
                    total_carteira=linha["carteira"], contatados=linha["contatados_semana"],
                    pct_em_dia_no_fechamento=linha["pct_em_dia"]))
    _semana_fechada_verificada = semana
    return semana


# --- Permissões ------------------------------------------------------------

def pode_supervisionar(usuario_id, perfil):
    """Aba Supervisão: admin, cargo Supervisor/Gestor ou quem supervisiona
    alguma fase (usuario_supervisao_fases)."""
    if perfil == "adm":
        return True
    if not usuario_id:
        return False
    with obter_sessao_leitura() as s:
        u = s.get(Usuario, usuario_id)
        if u is None:
            return False
        if (u.cargo or "") in ("Supervisor", "Gestor"):
            return True
        return bool(s.scalar(select(func.count()).select_from(UsuarioSupervisaoFase)
                             .where(UsuarioSupervisaoFase.usuario_id == usuario_id)))


# --- Importação inicial (planilha antiga) ----------------------------------

def importar_ultimos_contatos(pares, aplicar=True):
    """`pares` = [(nome_cliente, date)] da planilha antiga. Casa pelo nome
    (sem acento/maiúscula/espaços extras) com clientes ativos e cria UM
    registro por cliente (origem='importado_planilha', sem usuário). Rodar de
    novo não duplica: cliente que já tem registro importado é pulado, e a
    data que já existe no cliente (UNIQUE) também.
    `aplicar=False` = prévia (conta, não grava).
    -> {"criados", "ja_existiam", "sem_data", "nao_casados": [nomes], "ambiguos": [nomes]}."""
    resumo = {"criados": 0, "ja_existiam": 0, "sem_data": 0, "nao_casados": [], "ambiguos": []}
    with obter_sessao() as s:
        por_nome = {}
        for c in _clientes_ativos(s):
            por_nome.setdefault(_normalizar_nome(c.cliente), []).append(c.id)
        importados = set(s.scalars(select(ContatoAtivo.cliente_id).where(ContatoAtivo.origem == "importado_planilha")))
        datas = {(cid, d) for cid, d in s.execute(select(ContatoAtivo.cliente_id, ContatoAtivo.data))}
        # Mesmo cliente em mais de uma linha (ex.: abas Marcos e Ongoing):
        # vale a data mais recente.
        escolhidos = {}
        for nome, dia in pares:
            if not (nome or "").strip():
                continue
            if dia is None:
                resumo["sem_data"] += 1
                continue
            ids = por_nome.get(_normalizar_nome(nome), [])
            if not ids:
                resumo["nao_casados"].append(nome.strip())
                continue
            if len(ids) > 1:
                resumo["ambiguos"].append(nome.strip())
                continue
            if ids[0] not in escolhidos or dia > escolhidos[ids[0]]:
                escolhidos[ids[0]] = dia
        for cid, dia in escolhidos.items():
            if cid in importados or (cid, dia) in datas:
                resumo["ja_existiam"] += 1
                continue
            if aplicar:
                s.add(ContatoAtivo(cliente_id=cid, data=dia, usuario_id=None, usuario_nome="",
                                   nota="", origem="importado_planilha"))
            resumo["criados"] += 1
    return resumo


def _normalizar_nome(nome):
    import re
    return re.sub(r"\s+", " ", _normalizar(nome))
