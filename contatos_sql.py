"""Controle de contatos ativos (2026-12-07).

Registro rápido de contato com o cliente, com histórico (uma linha por
pessoa por cliente por dia em `contatos_ativos`, desde 2026-12-14; antes era
uma por cliente por dia). Cada registro tem canal (ligacao | whatsapp |
email | reuniao) e resultado (falei | sem_resposta). Substitui o botão de telefone
do sistema antigo (kanban_dashboard_dev), que só gravava a data do último
contato na planilha.

Regras (todas aqui, numa fonte só — rotas e telas só leem o resultado):
- O contato é do CLIENTE: registrado por qualquer pessoa, conta para todas as
  carteiras em que o cliente está. Guardamos quem registrou. Várias pessoas
  podem registrar no mesmo dia (cada uma o seu); o cliente conta uma vez.
- Só resultado "falei" conta para último contato, status, dias, urgência,
  painel, cobertura e foto da semana, e só ele encerra adiamento. "Sem
  resposta" fica no histórico como tentativa.
- Data do registro: de hoje até JANELA_DIAS dias atrás (nunca futuro). Só
  quem registrou ou admin edita/exclui, e só registros dentro da janela.
- Só clientes ativos (sem churn).
- Grupo do cliente: "implantacao" se a implantação não foi concluída (mesma
  regra de responsavel_sql.em_implantacao); senão o estagio
  (onboarding/ongoing).
- Carteira: cada cliente está numa só, a do responsável principal
  (responsavel_sql, 2027-01-02): em implantação, o implantador; depois, o CS.
  Responsável = nome (nem todo CS tem login). Sem ninguém, entra na linha
  "Sem implantador" ou "Sem responsável".
- Prazo = prazo do grupo (config), se preenchido; senão prazo_padrao_dias.
- dias = hoje - último contato "falei"; sem registro = "Nunca".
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
from sqlalchemy.exc import IntegrityError

import filtros_sql
import responsavel_sql
from db_sql import obter_sessao, obter_sessao_leitura
import urs_sql
from models import (Cliente, ClienteChurn, ContatoAdiamento, ContatoAtivo, ContatoConfig, ContatoCoberturaSemanal,
                    Flag, UrComunicacao, Usuario, UsuarioSupervisaoFase)

FUSO_BR = ZoneInfo("America/Sao_Paulo")
GRUPOS = ("implantacao", "onboarding", "ongoing")
ROTULOS_GRUPO = {"implantacao": "Implantação", "onboarding": "Onboarding", "ongoing": "Ongoing"}
STATUS = ("hoje", "verde", "amarelo", "vermelho", "critico")
NOTA_MAX = 280
# Primeira semana fechada já com um responsável por cliente. Nas fotos de antes,
# o cliente em implantação contava para o implantador e para o CS; elas não são
# refeitas, e a tela avisa (cobertura -> "regra_antiga"). Ajustar se a mudança
# for publicada em outra semana.
PRIMEIRA_SEMANA_REGRA_NOVA = date(2027, 1, 4)
LIMITE_HISTORICO_MAX = 50
CANAIS = ("ligacao", "whatsapp", "email", "reuniao")
ROTULOS_CANAL = {"ligacao": "Ligação", "whatsapp": "WhatsApp", "email": "E-mail", "reuniao": "Reunião"}
RESULTADOS = ("falei", "sem_resposta")
JANELA_DIAS = 7  # registro/edição: de hoje até 7 dias atrás

# Chave -> valor inicial (o mesmo da migração e3b7c1d9a5f2). None = vazio.
CONFIG_PADRAO = {
    "prazo_padrao_dias": 10,
    "prazo_implantacao_dias": None,
    "prazo_onboarding_dias": None,
    "prazo_ongoing_dias": None,
    "meta_cobertura_semanal": 25,
    "meta_cobertura_mensal": 90,
    "meta_em_dia": 90,
    # Pesos da nota de urgência (2026-12-08). Valor padrão vale até alguém
    # salvar em Configurações (sem linha na migração).
    "peso_tempo": 40,
    "peso_queda_urs": 30,
    "peso_flag": 30,
    "peso_health_score": 0,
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
        elif chave.startswith("peso_"):
            if numero < 0 or numero > 100:
                raise ContatoErro("Peso deve ser um número entre 0 e 100.")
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
    """implantacao enquanto a implantação não foi concluída
    (responsavel_sql.em_implantacao); senão o estagio."""
    if responsavel_sql.em_implantacao(cliente):
        return "implantacao"
    return cliente.estagio if cliente.estagio in GRUPOS else "onboarding"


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

FALEI = ContatoAtivo.resultado == "falei"


def _ultimos_contatos(sessao, ate=None):
    """{cliente_id: ContatoAtivo} com o contato "falei" mais recente (até
    `ate`), de qualquer pessoa. Com mais de um registro no mesmo dia (uma
    linha por pessoa), vale o último gravado (maior id)."""
    sub = select(ContatoAtivo.cliente_id, func.max(ContatoAtivo.data).label("ultima")).where(FALEI)
    if ate is not None:
        sub = sub.where(ContatoAtivo.data <= ate)
    sub = sub.group_by(ContatoAtivo.cliente_id).subquery()
    linhas = sessao.scalars(
        select(ContatoAtivo).where(FALEI).join(
            sub, (ContatoAtivo.cliente_id == sub.c.cliente_id) & (ContatoAtivo.data == sub.c.ultima))
        .order_by(ContatoAtivo.id))
    return {c.cliente_id: c for c in linhas}  # maior id sobrescreve


def _clientes_ativos(sessao):
    return sessao.scalars(select(Cliente).where(filtros_sql.cliente_ativo())).all()


def _contatados_entre(sessao, inicio, fim):
    """Clientes DISTINTOS com contato "falei" no período."""
    return set(sessao.scalars(
        select(ContatoAtivo.cliente_id).where(FALEI, ContatoAtivo.data >= inicio, ContatoAtivo.data <= fim).distinct()))


def _montar_itens(sessao, cfg, hoje):
    ultimos = _ultimos_contatos(sessao, ate=hoje)
    clientes = _clientes_ativos(sessao)
    ctx = contexto_urgencia(sessao, [c.id for c in clientes], hoje)
    adiados = _adiamentos_ativos(sessao, hoje)
    itens = []
    for c in clientes:
        itens.append(item_contato(c, cfg, hoje, ultimos.get(c.id), adiados.get(c.id)))
        itens[-1]["urgencia"] = urgencia_cliente(itens[-1], ctx, cfg)
    return itens


def item_contato(c, cfg, hoje, ultimo, adiamento):
    """Item da lista de contatos de um cliente (sem a urgência). Usado também
    pela carteira do Meu painel (meu_painel_sql.carteira)."""
    grupo = grupo_do_cliente(c)
    prazo = prazo_do_grupo(grupo, cfg)
    dias = (hoje - ultimo.data).days if ultimo else None
    return {
        "cliente_id": c.id,
        "idcentral": c.idcentral,
        "cliente": c.cliente,
        "csm": c.csm_nome or "",
        "implantador": c.implantador_nome or "",
        "responsavel": responsavel_sql.nome_exibido(c),
        "grupo": grupo,
        "ultimo_contato": ultimo.data.isoformat() if ultimo else None,
        "ultimo_por": (ultimo.usuario_nome or "") if ultimo else "",
        "ultima_nota": (ultimo.nota or "") if ultimo else "",
        "ultima_origem": ultimo.origem if ultimo else None,
        "ultimo_canal": ultimo.canal if ultimo else None,
        "dias": dias,
        "prazo": prazo,
        "status": status_do_contato(dias, prazo),
        "em_dia": em_dia(dias, prazo),
        "adiamento": adiamento,
    }


def _ordem_atraso(item):
    # Nunca primeiro; depois maior dias/prazo; empate pelo nome.
    razao = float("inf") if item["dias"] is None else item["dias"] / item["prazo"]
    return (-razao, (item["cliente"] or "").lower())


def ordenar(itens, ordem="tempo"):
    """"tempo" = Nunca → dias/prazo decrescente; "urgencia" = nota de
    urgência decrescente (empate pelo tempo)."""
    if ordem == "urgencia":
        return sorted(itens, key=lambda i: (-i["urgencia"]["nota"], _ordem_atraso(i)))
    return sorted(itens, key=_ordem_atraso)


def listar(responsavel=None, grupo=None, status=None, busca=None, hoje=None, ordem="tempo"):
    """Lista de clientes ativos com o estado do contato, na `ordem` pedida
    (tempo por padrão). `status` aceita um ou vários (lista ou "a,b")."""
    hoje = hoje or hoje_local()
    if isinstance(status, str):
        status = [s for s in status.split(",") if s]
    with obter_sessao_leitura() as s:
        cfg = ler_config(s)
        itens = _montar_itens(s, cfg, hoje)
    if responsavel:
        itens = [i for i in itens if i["responsavel"] == responsavel]
    if grupo:
        itens = [i for i in itens if i["grupo"] == grupo]
    if status:
        itens = [i for i in itens if i["status"] in status]
    if busca:
        alvo = _normalizar(busca)
        itens = [i for i in itens if alvo in _normalizar(i["cliente"]) or alvo in _normalizar(i["idcentral"])]
    return ordenar(itens, ordem)


def _normalizar(texto):
    import unicodedata
    return unicodedata.normalize("NFKD", str(texto or "")).encode("ascii", "ignore").decode().lower().strip()


def responsaveis_existentes():
    with obter_sessao_leitura() as s:
        nomes = {responsavel_sql.nome_exibido(c) for c in _clientes_ativos(s)}
    return sorted(nomes.difference(responsavel_sql.SEM_NINGUEM), key=str.lower)


# --- Registro --------------------------------------------------------------

def _contato_para_dict(c):
    return {
        "id": c.id, "cliente_id": c.cliente_id, "data": c.data.isoformat(),
        "usuario_id": c.usuario_id, "usuario_nome": c.usuario_nome or "",
        "nota": c.nota or "", "origem": c.origem,
        "canal": c.canal or "ligacao", "resultado": c.resultado or "falei",
    }


def _limpar_nota(nota):
    nota = (nota or "").strip()
    if len(nota) > NOTA_MAX:
        raise ContatoErro(f"A nota pode ter até {NOTA_MAX} caracteres.")
    return nota


def _pode_mexer(contato, usuario_id, admin):
    return admin or (contato.usuario_id and contato.usuario_id == usuario_id)


def _validar(canal, resultado, data, hoje):
    """-> (canal, resultado, date). Data: hoje − JANELA_DIAS ≤ data ≤ hoje."""
    if canal not in CANAIS:
        raise ContatoErro("Canal inválido.")
    if resultado not in RESULTADOS:
        raise ContatoErro("Resultado inválido.")
    if data in (None, ""):
        data = hoje
    if isinstance(data, str):
        try:
            data = date.fromisoformat(data)
        except ValueError:
            raise ContatoErro("Data inválida.")
    if not isinstance(data, date):
        raise ContatoErro("Data inválida.")
    if data > hoje:
        raise ContatoErro("A data do contato não pode ser no futuro.")
    if data < hoje - timedelta(days=JANELA_DIAS):
        raise ContatoErro(f"Só dá para registrar contatos dos últimos {JANELA_DIAS} dias.")
    return canal, resultado, data


def _cliente_no_controle(s, cliente_id):
    if s.get(Cliente, cliente_id) is None:
        raise ContatoErro("Cliente não encontrado.", 404)
    if s.get(ClienteChurn, cliente_id) is not None:
        raise ContatoErro("Cliente cancelado (churn) não entra no controle de contatos.")


def registrar(cliente_id, usuario_id, usuario_nome, canal="ligacao", resultado="falei", data=None, nota=None,
              admin=False, hoje=None):
    """Upsert pelo trio cliente/data/usuário: cada pessoa tem no máximo um
    registro por cliente por dia; registrar de novo atualiza o dela.
    Resultado "falei" encerra o adiamento. -> (dict, criado: bool)."""
    hoje = hoje or hoje_local()
    canal, resultado, data = _validar(canal, resultado, data, hoje)
    nota_limpa = _limpar_nota(nota)
    with obter_sessao() as s:
        _cliente_no_controle(s, cliente_id)
        atual = None
        if usuario_id:
            atual = s.scalar(select(ContatoAtivo).where(
                ContatoAtivo.cliente_id == cliente_id, ContatoAtivo.data == data,
                ContatoAtivo.usuario_id == usuario_id))
        if resultado == "falei":
            _encerrar_adiamentos(s, cliente_id)
        criado = atual is None
        if criado:
            atual = ContatoAtivo(cliente_id=cliente_id, data=data, usuario_id=usuario_id or None,
                                 usuario_nome=usuario_nome or "", origem="app")
            s.add(atual)
        atual.canal, atual.resultado, atual.nota = canal, resultado, nota_limpa
        s.flush()
        return _contato_para_dict(atual), criado


def _contato_editavel(s, contato_id, usuario_id, admin, hoje):
    atual = s.get(ContatoAtivo, contato_id)
    if atual is None:
        raise ContatoErro("Contato não encontrado.", 404)
    if not _pode_mexer(atual, usuario_id, admin):
        raise ContatoErro(f"Só quem registrou ({atual.usuario_nome or 'outra pessoa'}) ou um admin pode alterar.", 403)
    if atual.data < hoje - timedelta(days=JANELA_DIAS):
        raise ContatoErro(f"Só dá para alterar contatos dos últimos {JANELA_DIAS} dias.")
    return atual


def editar(contato_id, usuario_id, canal, resultado, data, nota, admin=False, hoje=None):
    """Edita um registro (só quem registrou ou admin, dentro da janela).
    -> dict."""
    hoje = hoje or hoje_local()
    canal, resultado, data = _validar(canal, resultado, data, hoje)
    nota_limpa = _limpar_nota(nota)
    with obter_sessao() as s:
        atual = _contato_editavel(s, contato_id, usuario_id, admin, hoje)
        _cliente_no_controle(s, atual.cliente_id)
        if data != atual.data and atual.usuario_id and s.scalar(select(ContatoAtivo.id).where(
                ContatoAtivo.cliente_id == atual.cliente_id, ContatoAtivo.data == data,
                ContatoAtivo.usuario_id == atual.usuario_id, ContatoAtivo.id != atual.id)):
            raise ContatoErro("Já existe um registro dessa pessoa para este cliente nessa data.")
        if resultado == "falei":
            _encerrar_adiamentos(s, atual.cliente_id)
        atual.canal, atual.resultado, atual.data, atual.nota = canal, resultado, data, nota_limpa
        s.flush()
        return _contato_para_dict(atual)


def excluir(contato_id, usuario_id, admin=False, hoje=None):
    """Apaga um registro (só quem registrou ou admin, dentro da janela).
    -> dict apagado."""
    hoje = hoje or hoje_local()
    with obter_sessao() as s:
        atual = _contato_editavel(s, contato_id, usuario_id, admin, hoje)
        dados = _contato_para_dict(atual)
        s.delete(atual)
        return dados


def historico(cliente_id, limite=10):
    """Últimos registros do cliente (inclui "sem resposta"), do mais recente."""
    limite = max(1, min(int(limite or 10), LIMITE_HISTORICO_MAX))
    with obter_sessao_leitura() as s:
        linhas = s.scalars(select(ContatoAtivo).where(ContatoAtivo.cliente_id == cliente_id)
                           .order_by(ContatoAtivo.data.desc(), ContatoAtivo.id.desc()).limit(limite))
        return [_contato_para_dict(c) for c in linhas]


def estado_do_cliente(cliente_id, hoje=None, usuario_id=None):
    """Estado do botão de um cliente: mesmo formato de um item de listar()
    (último contato "falei"), mais o que é do usuário logado:
    `meu_contato_hoje` (o registro dele hoje ou None) e `outros_hoje`
    (quem mais registrou hoje, com canal/resultado). None se não existe."""
    hoje = hoje or hoje_local()
    with obter_sessao_leitura() as s:
        cliente = s.get(Cliente, cliente_id)
        if cliente is None:
            return None
        cfg = ler_config(s)
        grupo = grupo_do_cliente(cliente)
        prazo = prazo_do_grupo(grupo, cfg)
        ultimo = s.scalar(select(ContatoAtivo).where(
            ContatoAtivo.cliente_id == cliente_id, ContatoAtivo.data <= hoje, FALEI)
            .order_by(ContatoAtivo.data.desc(), ContatoAtivo.id.desc()).limit(1))
        de_hoje = s.scalars(select(ContatoAtivo).where(
            ContatoAtivo.cliente_id == cliente_id, ContatoAtivo.data == hoje).order_by(ContatoAtivo.id)).all()
        dias = (hoje - ultimo.data).days if ultimo else None
        meu = next((c for c in de_hoje if usuario_id and c.usuario_id == usuario_id), None)
        return {
            "cliente_id": cliente.id, "idcentral": cliente.idcentral, "cliente": cliente.cliente, "grupo": grupo,
            "ultimo_contato": ultimo.data.isoformat() if ultimo else None,
            "ultimo_por": (ultimo.usuario_nome or "") if ultimo else "",
            "ultimo_por_id": ultimo.usuario_id if ultimo else None,
            "ultima_nota": (ultimo.nota or "") if ultimo else "",
            "ultima_origem": ultimo.origem if ultimo else None,
            "ultimo_canal": ultimo.canal if ultimo else None,
            "dias": dias, "prazo": prazo, "status": status_do_contato(dias, prazo), "em_dia": em_dia(dias, prazo),
            "meu_contato_hoje": _contato_para_dict(meu) if meu else None,
            "outros_hoje": [{"usuario_nome": c.usuario_nome or "", "canal": c.canal, "resultado": c.resultado}
                            for c in de_hoje if c is not meu][:5],
            "hoje": hoje.isoformat(),
        }


# --- Métricas --------------------------------------------------------------

def calcular_metricas(itens, contatados_semana, contatados_mes, cfg):
    """Agrega por grupo e responsável. TOTAL de cada grupo e Geral contam
    clientes DISTINTOS. -> {"grupos": {g: {"linhas": [...], "total": {...}}},
    "geral": {...}, "metas": {...}}."""
    def _vazio():
        return {"clientes": set(), "em_dia": set(), "semana": set(), "mes": set()}

    por_grupo = {g: {} for g in GRUPOS}
    totais = {g: _vazio() for g in GRUPOS}
    geral = _vazio()
    for item in itens:
        cid = item["cliente_id"]
        alvos = [totais[item["grupo"]], geral] + [
            por_grupo[item["grupo"]].setdefault(item["responsavel"], _vazio())]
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
                                 key=lambda l: responsavel_sql.ordem_exibicao(l["responsavel"])),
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
    hoje, até o domingo da semana (a foto não guarda o mês). "regra_antiga" =
    foto de antes de PRIMEIRA_SEMANA_REGRA_NOVA (a tela avisa)."""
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
            resultado["regra_antiga"] = bool(fotos) and semana < PRIMEIRA_SEMANA_REGRA_NOVA
            if fotos:
                _aplicar_foto(resultado, fotos, cfg)
    resultado.update(semana_inicio=semana.isoformat(), semana_fim=fim_semana.isoformat(),
                     semana_atual=semana_atual.isoformat(), fechada=fechada)
    return resultado


def _aplicar_foto(resultado, fotos, cfg):
    """Troca carteira/contatados/% em dia pelos números gravados no
    fechamento. Só ficam as linhas da foto: quem está na carteira de hoje e
    não estava nela repetiria clientes já contados em outra linha. Linhas que
    não existem mais hoje entram só com os números da foto."""
    metas = resultado["metas"]
    for g in GRUPOS:
        bloco = resultado["grupos"][g]
        por_nome = {l["responsavel"]: l for l in bloco["linhas"]}
        do_grupo = [f for f in fotos if f.grupo == g]
        bloco["linhas"] = [por_nome[f.responsavel] for f in do_grupo if f.responsavel in por_nome]
        if not do_grupo:  # grupo sem nenhum cliente no fechamento
            bloco["total"].update(carteira=0, em_dia=0, pct_em_dia=None, contatados_semana=0, pct_semana=None,
                                  contatados_mes=0, pct_mes=None, meta_atingida=None,
                                  metas_atingidas=dict.fromkeys(("em_dia", "semana", "mes"), False))
        for f in do_grupo:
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
        bloco["linhas"].sort(key=lambda l: responsavel_sql.ordem_exibicao(l["responsavel"]))


def metricas_do_responsavel(responsavel, hoje=None):
    """% em dia e cobertura da semana/mês de uma pessoa (todas as fases
    juntas, clientes distintos) — card da Visão Geral."""
    hoje = hoje or hoje_local()
    with obter_sessao_leitura() as s:
        cfg = ler_config(s)
        itens = [i for i in _montar_itens(s, cfg, hoje) if i["responsavel"] == responsavel]
        semana = inicio_semana(hoje)
        sem = _contatados_entre(s, semana, hoje)
        mes = _contatados_entre(s, hoje.replace(day=1), hoje)
    m = calcular_metricas(itens, sem, mes, cfg)
    return {**m["geral"], "metas": m["metas"]}


ORDEM_FILA = {"nunca": 0, "atrasado": 1, "vencendo": 2}


def painel_do_responsavel(responsavel, limite=5, hoje=None, ordem="tempo"):
    """Resumo do painel "Seus clientes sem contato" do Dashboard.
    Fila = Nunca, atrasados (dias > prazo) e vencendo nos próximos 3 dias,
    nessa ordem (dentro de cada grupo, do mais urgente). -> {"fila": top
    `limite`, "total_fila", "contatados_hoje", "proximo_vencimento"
    ({cliente, idcentral, dias_restantes} ou None), "metricas", "hoje"}."""
    hoje = hoje or hoje_local()
    with obter_sessao_leitura() as s:
        cfg = ler_config(s)
        itens = [i for i in _montar_itens(s, cfg, hoje) if i["responsavel"] == responsavel]
        sem = _contatados_entre(s, inicio_semana(hoje), hoje)
        mes = _contatados_entre(s, hoje.replace(day=1), hoje)
    m = calcular_metricas(itens, sem, mes, cfg)

    def _fila(i):
        if i["dias"] is None:
            return "nunca"
        if i["dias"] > i["prazo"]:
            return "atrasado"
        if i["status"] != "hoje" and i["prazo"] - i["dias"] <= 3:
            return "vencendo"
        return None

    fila = []
    for i in itens:
        if i["adiamento"]:
            continue  # adiado: fora da fila, mas conta nas métricas
        g = _fila(i)
        if g:
            fila.append({**i, "fila": g, "dias_restantes": i["prazo"] - i["dias"] if i["dias"] is not None else None})
    if ordem == "urgencia":
        fila = ordenar(fila, "urgencia")
    else:
        fila.sort(key=lambda i: (ORDEM_FILA[i["fila"]], _ordem_atraso(i)))
    proximo = None
    restantes = [i for i in itens if i["dias"] is not None and i["status"] != "hoje" and i["dias"] <= i["prazo"]]
    if restantes:
        p = min(restantes, key=lambda i: (i["prazo"] - i["dias"], (i["cliente"] or "").lower()))
        proximo = {"cliente": p["cliente"], "idcentral": p["idcentral"], "dias_restantes": p["prazo"] - p["dias"]}
    return {
        "fila": fila[:limite],
        "total_fila": len(fila),
        "contatados_hoje": sum(1 for i in itens if i["status"] == "hoje"),
        "adiados": sum(1 for i in itens if i["adiamento"]),
        "proximo_vencimento": proximo,
        "metricas": {**m["geral"], "metas": m["metas"]},
        "hoje": hoje.isoformat(),
    }


# --- Nota de urgência (2026-12-08) -----------------------------------------
# nota (0–100) = Σ(peso × valor) / Σ(pesos dos fatores COM dado) × 100.
# Cada fator devolve valor de 0 a 1, ou None = sem dado (sai do numerador e
# do denominador, para não punir nem favorecer). Peso de cada fator em
# contato_config ("peso_<chave>"). Fator novo (NPS detrator, chamados
# abertos...) = uma fonte em contexto_urgencia + uma entrada em FATORES +
# o peso em CONFIG_PADRAO; o resto do código não muda.

QUEDA_URS_SATURA = 20.0  # % de queda das URs atualizadas que vale 1
URS_JANELA_DIAS = 30     # mesma janela padrão do card de URs da Ficha
FLAG_VALOR = {"yellow": 0.4, "red": 0.7, "black": 1.0}
FLAG_TEXTO = {"yellow": "Flag amarela", "red": "Flag vermelha", "black": "Flag preta"}


def _fator_tempo(item, ctx):
    if item["dias"] is None:
        return 1.0, "Nunca contatado"
    valor = min(item["dias"] / item["prazo"], 2) / 2
    return valor, f"{item['dias']} {'dia' if item['dias'] == 1 else 'dias'} (prazo {item['prazo']})"


def _fator_queda_urs(item, ctx):
    variacao = ctx["urs"].get(item["cliente_id"])
    if variacao is None:
        return None, ""
    valor = 0.0 if variacao >= 0 else min(-variacao / QUEDA_URS_SATURA, 1.0)
    sinal = "+" if variacao >= 0 else "−"
    return valor, f"URs {sinal}{_fmt_num(abs(variacao))}%"


def _fator_flag(item, ctx):
    nivel = ctx["flags"].get(item["cliente_id"])
    if not nivel:
        return 0.0, ""
    return FLAG_VALOR.get(nivel, 0.0), FLAG_TEXTO.get(nivel, "Flag")


def _fator_health_score(item, ctx):
    # PREPARADO, MAS INATIVO: ainda não existe fonte de health score.
    valor = ctx["health"].get(item["cliente_id"])
    if valor is None:
        return None, ""
    return valor, f"Health score {round((1 - valor) * 100)}"


# (chave, rótulo curto da conta, função). Peso = cfg["peso_<chave>"].
FATORES = [
    ("tempo", "Tempo", _fator_tempo),
    ("queda_urs", "URs", _fator_queda_urs),
    ("flag", "Flag", _fator_flag),
    ("health_score", "Health score", _fator_health_score),
]


def _fmt_num(n):
    return str(round(n, 1)).replace(".0", "").replace(".", ",") if n != int(n) else str(int(n))


def _variacao_urs_por_cliente(sessao, ids, hoje):
    """{cliente_id: % de variação} (ver _medicoes_urs_por_cliente)."""
    return {cid: m["pct"] for cid, m in _medicoes_urs_por_cliente(sessao, ids, hoje).items()}


def _medicoes_urs_por_cliente(sessao, ids, hoje):
    """{cliente_id: {pct, inicio, fim, inicio_data, fim_data}} — % de
    variação das URs atualizadas na janela; mesma
    medição do "crescimento real" da Ficha (urs_sql.calcular_crescimento),
    em % da quantidade atualizada no início. Sem 2 medições ou início 0 =
    ausente (sem dado). Duas consultas para a lista toda."""
    if not ids:
        return {}
    limite = hoje - timedelta(days=URS_JANELA_DIAS)
    ids = list(ids)
    linhas = sessao.execute(
        select(UrComunicacao.cliente_id, UrComunicacao.data, UrComunicacao.total, UrComunicacao.atualizadas_hoje)
        .where(UrComunicacao.cliente_id.in_(ids), UrComunicacao.data > limite, UrComunicacao.data <= hoje)).all()
    ultima_antes = (select(UrComunicacao.cliente_id, func.max(UrComunicacao.data).label("d"))
                    .where(UrComunicacao.cliente_id.in_(ids), UrComunicacao.data <= limite)
                    .group_by(UrComunicacao.cliente_id).subquery())
    linhas += sessao.execute(
        select(UrComunicacao.cliente_id, UrComunicacao.data, UrComunicacao.total, UrComunicacao.atualizadas_hoje)
        .join(ultima_antes, (UrComunicacao.cliente_id == ultima_antes.c.cliente_id)
              & (UrComunicacao.data == ultima_antes.c.d))).all()
    por_cliente = {}
    for cid, d, total, atualizadas in linhas:
        por_cliente.setdefault(cid, []).append((d, total, atualizadas))
    resultado = {}
    for cid, medicoes in por_cliente.items():
        cresc = urs_sql.calcular_crescimento(medicoes, dias=URS_JANELA_DIAS, hoje=hoje)
        if cresc["crescimento_real"] is None:
            continue
        inicio = next(m for m in medicoes if m[0].isoformat() == cresc["inicio_data"])
        if not inicio[2]:
            continue
        resultado[cid] = {
            "pct": round(cresc["crescimento_real"] / inicio[2] * 100, 1),
            "inicio": inicio[2], "fim": inicio[2] + cresc["crescimento_real"],
            "inicio_data": cresc["inicio_data"], "fim_data": cresc["fim_data"],
        }
    return resultado


def urs_em_queda_do_responsavel(responsavel, limite=5, hoje=None):
    """Painel do Dashboard "Seus clientes com queda de URs" (2026-12-08):
    clientes ativos da carteira com queda nas URs atualizadas (mesma medição
    do fator queda_urs e do card de URs da Ficha), da maior queda (%) para a
    menor. -> {"clientes": top `limite`, "total", "sem_medicao", "janela_dias"}."""
    hoje = hoje or hoje_local()
    with obter_sessao_leitura() as s:
        clientes = [c for c in _clientes_ativos(s)
                    if responsavel_sql.nome_exibido(c) == responsavel]
        medicoes = _medicoes_urs_por_cliente(s, [c.id for c in clientes], hoje)
    em_queda = []
    for c in clientes:
        m = medicoes.get(c.id)
        if m and m["pct"] < 0:
            em_queda.append({"cliente_id": c.id, "idcentral": c.idcentral, "cliente": c.cliente,
                             "grupo": grupo_do_cliente(c), **m})
    em_queda.sort(key=lambda i: (i["pct"], (i["cliente"] or "").lower()))
    return {"clientes": em_queda[:limite], "total": len(em_queda),
            "sem_medicao": len(clientes) - len(medicoes), "janela_dias": URS_JANELA_DIAS}


def _health_score_por_cliente(sessao, ids):
    """Interface pronta para o health score (0 = saudável, 1 = crítico).
    Ainda não há fonte: devolve vazio (todo cliente "sem dado")."""
    return {}


def contexto_urgencia(sessao, ids, hoje):
    """Dados dos fatores para a lista toda, numa leitura por fonte (sem N+1)."""
    flags = dict(sessao.execute(
        select(Flag.cliente_id, Flag.nivel).where(Flag.encerrada_em.is_(None), Flag.cliente_id.in_(list(ids)))).all()) if ids else {}
    return {
        "flags": flags,
        "urs": _variacao_urs_por_cliente(sessao, ids, hoje),
        "health": _health_score_por_cliente(sessao, ids),
    }


def urgencia_cliente(item, ctx, cfg):
    """-> {"nota": 0–100, "fatores": [{chave, rotulo, texto, valor, peso,
    contribuicao}] só os com dado, do que mais pesou ao que menos pesou}."""
    fatores = []
    soma = pesos = 0.0
    for chave, rotulo, calcular in FATORES:
        peso = float(cfg.get(f"peso_{chave}") or 0)
        valor, texto = calcular(item, ctx)
        if valor is None or peso <= 0:
            continue
        soma += peso * valor
        pesos += peso
        fatores.append({"chave": chave, "rotulo": rotulo, "texto": texto, "valor": round(valor, 2),
                        "peso": peso, "contribuicao": round(peso * valor, 2)})
    fatores.sort(key=lambda f: -f["contribuicao"])
    return {"nota": round(soma / pesos * 100) if pesos else 0, "fatores": fatores}


# --- Adiar (soneca) ---------------------------------------------------------
MOTIVO_ADIAR_MAX = 140


def _adiamento_para_dict(a):
    return {"id": a.id, "ate": a.ate.isoformat(), "motivo": a.motivo,
            "usuario_nome": a.usuario_nome or "", "criado_em": a.criado_em.isoformat() if a.criado_em else None}


def _adiamentos_ativos(sessao, hoje):
    """{cliente_id: dict} dos adiamentos ativos (não cancelados, ate > hoje)."""
    linhas = sessao.scalars(select(ContatoAdiamento).where(
        ContatoAdiamento.cancelado_em.is_(None), ContatoAdiamento.ate > hoje).order_by(ContatoAdiamento.id))
    return {a.cliente_id: _adiamento_para_dict(a) for a in linhas}


def _encerrar_adiamentos(sessao, cliente_id):
    for a in sessao.scalars(select(ContatoAdiamento).where(
            ContatoAdiamento.cliente_id == cliente_id, ContatoAdiamento.cancelado_em.is_(None))):
        a.cancelado_em = datetime.now(FUSO_BR)


def adiar(cliente_id, usuario_id, usuario_nome, ate, motivo, hoje=None):
    """Tira o cliente da fila até `ate` (volta sozinho nesse dia). Substitui
    um adiamento ativo anterior. -> dict do adiamento."""
    hoje = hoje or hoje_local()
    motivo = " ".join((motivo or "").split())
    if not motivo:
        raise ContatoErro("Informe o motivo do adiamento.")
    if len(motivo) > MOTIVO_ADIAR_MAX:
        raise ContatoErro(f"Motivo deve ter no máximo {MOTIVO_ADIAR_MAX} caracteres.")
    if isinstance(ate, str):
        try:
            ate = date.fromisoformat(ate)
        except ValueError:
            raise ContatoErro("Data inválida.")
    if not isinstance(ate, date) or ate <= hoje or ate > hoje + timedelta(days=180):
        raise ContatoErro("Escolha uma data entre amanhã e 180 dias.")
    with obter_sessao() as s:
        if s.get(Cliente, cliente_id) is None:
            raise ContatoErro("Cliente não encontrado.", 404)
        if s.get(ClienteChurn, cliente_id) is not None:
            raise ContatoErro("Cliente cancelado (churn) não entra no controle de contatos.")
        _encerrar_adiamentos(s, cliente_id)
        a = ContatoAdiamento(cliente_id=cliente_id, usuario_id=usuario_id or None,
                             usuario_nome=usuario_nome or "", ate=ate, motivo=motivo)
        s.add(a)
        s.flush()
        return _adiamento_para_dict(a)


def cancelar_adiamento(cliente_id):
    """Cancela o adiamento ativo do cliente (volta para a fila). -> bool."""
    with obter_sessao() as s:
        ativos = s.scalars(select(ContatoAdiamento).where(
            ContatoAdiamento.cliente_id == cliente_id, ContatoAdiamento.cancelado_em.is_(None))).all()
        _encerrar_adiamentos(s, cliente_id)
        return bool(ativos)


def listar_adiados(responsavel=None, hoje=None):
    """Clientes com adiamento ativo (da carteira de `responsavel`, se vier),
    pela data de retorno."""
    itens = [i for i in listar(responsavel=responsavel, hoje=hoje) if i["adiamento"]]
    return sorted(itens, key=lambda i: (i["adiamento"]["ate"], (i["cliente"] or "").lower()))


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
    try:
        semana_gravada = _gravar_foto_semana(semana, fim)
    except IntegrityError:
        # Outra requisição/thread gravou a mesma semana ao mesmo tempo (UNIQUE
        # semana/responsável/grupo): a foto já existe, segue normalmente.
        semana_gravada = None
    _semana_fechada_verificada = semana
    return semana_gravada


def _gravar_foto_semana(semana, fim):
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
    registro por cliente (origem='importado_planilha', sem usuário, canal
    'ligacao', resultado 'falei'). Rodar de novo não duplica: cliente que já
    tem registro importado é pulado, e cliente que já tem qualquer registro
    naquela data também. A checagem é feita aqui (não depende da UNIQUE:
    com usuario_id NULL ela não barra duplicata).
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
                                   nota="", origem="importado_planilha", canal="ligacao", resultado="falei"))
            resumo["criados"] += 1
    return resumo


def _normalizar_nome(nome):
    import re
    return re.sub(r"\s+", " ", _normalizar(nome))
