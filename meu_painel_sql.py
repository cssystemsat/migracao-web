"""Meu painel — fila "Fazer hoje" do usuário logado (2026-12-08).

Junta várias FONTES numa fila única. Cada fonte é uma função
`fonte_<nome>(sessao, usuario, hoje) -> [item]` registrada em FONTES; fonte
nova (contatos vencidos, projetos parados, queda de URs...) = uma função +
uma linha em FONTES, sem mexer no resto.

Item: {tipo: 'tarefa'|'alerta', nivel: 'urgente'|'prioridade'|'pendencia',
origem: 'tarefa'|'flag'|'churn' (|'cadastro' reservado), cliente_id, cliente_nome,
idcentral, texto, dias, rotulo_tempo, acao_label, acao_url, ref_id}.

Ordem: urgente → prioridade → pendência; dentro do nível, mais dias primeiro.

"Meus clientes" = clientes em que o usuário é o CSM atual (responsavel_usuario_id;
sem FK, pelo nome csm_nome) — o CSM atual, não a cópia gravada na flag, que
fica velha quando a carteira é transferida.
"""
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import and_, or_, select

import contatos_sql
import filtros_sql
from db_sql import obter_sessao_leitura
from models import Cliente, ClienteChurn, Flag, Tarefa

# --- Limites (ajuste aqui) -------------------------------------------------
FLAG_DIAS_URGENTE = 7          # flag aberta há N dias ou mais = urgente
TAREFA_DIAS_ANTECEDENCIA = 7   # tarefa com prazo nos próximos N dias = pendência
# ---------------------------------------------------------------------------

FUSO_BR = ZoneInfo("America/Sao_Paulo")
ORDEM_NIVEL = {"urgente": 0, "prioridade": 1, "pendencia": 2}


def hoje_local():
    return datetime.now(FUSO_BR).date()


def _dias_txt(n):
    return f"{n} {'dia' if n == 1 else 'dias'}"


def _data(texto):
    try:
        return date.fromisoformat((texto or "")[:10])
    except ValueError:
        return None


def _item(**campos):
    base = {"tipo": "alerta", "nivel": "pendencia", "origem": "", "cliente_id": None, "cliente_nome": "",
            "idcentral": "", "texto": "", "dias": 0, "rotulo_tempo": "", "acao_label": "", "acao_url": "",
            "ref_id": None}
    base.update(campos)
    return base


def _url_ficha(idcentral, aba=""):
    return f"/cliente/{idcentral}" + (f"/{aba}" if aba else "")


def _meus_clientes(usuario):
    """Filtro SQL: clientes em que o usuário é o CSM atual."""
    uid, nome = usuario["id"], (usuario.get("nome") or "").strip()
    cond = Cliente.responsavel_usuario_id == uid
    if nome:
        cond = or_(cond, and_(Cliente.responsavel_usuario_id.is_(None), Cliente.csm_nome == nome))
    return cond


# --- Fontes ------------------------------------------------------------------

def fonte_tarefas(sessao, usuario, hoje):
    """Tarefas abertas em que sou responsável: vencida = urgente, vence hoje =
    prioridade, vence nos próximos TAREFA_DIAS_ANTECEDENCIA dias = pendência.
    Prazo mais distante ou sem prazo não entra. Nas futuras `dias` é negativo
    (faltam N dias), assim a ordenação põe a mais próxima primeiro."""
    itens = []
    for t in sessao.scalars(select(Tarefa).where(Tarefa.responsavel_id == usuario["id"], Tarefa.concluida.is_(False))):
        prazo = _data(t.data_limite)
        if prazo is None or (prazo - hoje).days > TAREFA_DIAS_ANTECEDENCIA:
            continue
        dias = (hoje - prazo).days
        if dias > 0:
            nivel, rotulo = "urgente", f"atrasada há {_dias_txt(dias)}"
        elif dias == 0:
            nivel, rotulo = "prioridade", "vence hoje"
        else:
            nivel, rotulo = "pendencia", "vence amanhã" if dias == -1 else f"vence em {_dias_txt(-dias)}"
        itens.append(_item(
            tipo="tarefa", nivel=nivel, origem="tarefa",
            cliente_id=t.cliente_id, cliente_nome=t.cliente_nome or "", idcentral=t.idcentral or "",
            texto=t.titulo, dias=dias, rotulo_tempo=rotulo,
            acao_label="Abrir ficha" if t.idcentral else "Ver tarefas",
            acao_url=_url_ficha(t.idcentral) if t.idcentral else "/equipe/tarefas",
            ref_id=t.id,
        ))
    return itens


def fonte_flags(sessao, usuario, hoje):
    """Flags abertas dos meus clientes (ativos): há FLAG_DIAS_URGENTE dias ou
    mais = urgente; menos = prioridade."""
    linhas = sessao.execute(
        select(Flag, Cliente).join(Cliente, Cliente.id == Flag.cliente_id)
        .where(Flag.encerrada_em.is_(None), _meus_clientes(usuario), filtros_sql.cliente_ativo())).all()
    itens = []
    for flag, cliente in linhas:
        aberta = flag.aberta_em.astimezone(FUSO_BR).date() if flag.aberta_em.tzinfo else flag.aberta_em.date()
        dias = max(0, (hoje - aberta).days)
        itens.append(_item(
            nivel="urgente" if dias >= FLAG_DIAS_URGENTE else "prioridade", origem="flag",
            cliente_id=cliente.id, cliente_nome=cliente.cliente, idcentral=cliente.idcentral,
            texto=f"Flag aberta há {_dias_txt(dias)}, ainda sem desfecho", dias=dias, rotulo_tempo=_dias_txt(dias),
            acao_label="Abrir flag", acao_url="/crm/flags", ref_id=flag.id,
        ))
    return itens


def fonte_pendencias(sessao, usuario, hoje):
    """Pendências dos meus clientes: churn sem motivo ou sem boleto. (Cliente
    sem Código IdCentral ficou fora desta etapa — decisão da usuária,
    2026-12-08: só admin grava o campo.)"""
    itens = []
    churns = sessao.execute(
        select(ClienteChurn, Cliente).join(Cliente, Cliente.id == ClienteChurn.cliente_id)
        .where(_meus_clientes(usuario),
               or_(ClienteChurn.motivo_cancelamento == "", ClienteChurn.boleto_valor.is_(None)))).all()
    for churn, cliente in churns:
        faltam = [n for n, falta in (("motivo", not churn.motivo_cancelamento), ("boleto", churn.boleto_valor is None)) if falta]
        saida = _data(churn.data_saida)
        dias = max(0, (hoje - saida).days) if saida else 0
        itens.append(_item(
            origem="churn", cliente_id=cliente.id, cliente_nome=cliente.cliente, idcentral=cliente.idcentral,
            texto=f"Churn sem {' e sem '.join(faltam)}", dias=dias, rotulo_tempo=_dias_txt(dias) if saida else "",
            acao_label="Completar churn", acao_url=_url_ficha(cliente.idcentral, "churn"), ref_id=cliente.id,
        ))
    return itens


# Ordem aqui não importa (a fila é reordenada); nome -> função.
FONTES = {
    "tarefas": fonte_tarefas,
    "flags": fonte_flags,
    "pendencias": fonte_pendencias,
}


def ordenar(itens):
    return sorted(itens, key=lambda i: (ORDEM_NIVEL[i["nivel"]], -(i["dias"] or 0), (i["cliente_nome"] or "").lower()))


def fila_fazer_hoje(usuario, hoje=None):
    """usuario = {"id", "nome" (nome de responsável), "perfil"}."""
    hoje = hoje or hoje_local()
    with obter_sessao_leitura() as s:
        itens = [item for fonte in FONTES.values() for item in fonte(s, usuario, hoje)]
    return ordenar(itens)


# --- Minha carteira (2026-12-14) ---------------------------------------------
# Lista única do Meu painel: uma linha por cliente da carteira, com os sinais
# já calculados aqui (o navegador só ordena, filtra e desenha). Substitui a
# fila "Fazer hoje" e os painéis de contatos, URs e health no Meu painel.

# Pesos da nota de urgência (0–100, soma limitada a 100). Decisão da usuária.
PESO_TAREFA_ATRASADA = 20
PESO_TAREFA_URGENTE = 10      # tarefa urgente atrasada ou que vence hoje (soma ao atraso)
PESO_FLAG = {"yellow": 10, "red": 25, "black": 25}
PESO_CONTATO_VENCIDO = 25      # proporcional a dias/prazo, cheio com 2× o prazo
PESO_QUEDA_URS = 15            # cheio com queda de QUEDA_URS_SATURA % ou mais
PESO_HEALTH_VERMELHO = 15
PESO_CHURN_PENDENTE = 10
QUEDA_URS_MINIMA = 5.0         # % de queda a partir da qual conta (1ª faixa do Health)


def _implantador_sou_eu(usuario):
    uid, nome = usuario["id"], (usuario.get("nome") or "").strip()
    cond = Cliente.implantador_usuario_id == uid
    if nome:
        cond = or_(cond, and_(Cliente.implantador_usuario_id.is_(None), Cliente.implantador_nome == nome))
    return cond


def _sou_csm(cliente, usuario):
    if cliente.responsavel_usuario_id:
        return cliente.responsavel_usuario_id == usuario["id"]
    nome = (usuario.get("nome") or "").strip()
    return bool(nome) and (cliente.csm_nome or "") == nome


def _papeis(cliente, usuario):
    """Papéis do usuário no cliente: CSM atual sempre; implantador só na fase
    em que ele é responsável (implantação), a mesma regra do contato ativo
    (contatos_sql.responsaveis_do_cliente)."""
    papeis = []
    if _sou_csm(cliente, usuario):
        papeis.append("csm")
    if contatos_sql.grupo_do_cliente(cliente) == "implantacao":
        uid, nome = usuario["id"], (usuario.get("nome") or "").strip()
        sou = (cliente.implantador_usuario_id == uid if cliente.implantador_usuario_id
               else bool(nome) and (cliente.implantador_nome or "") == nome)
        if sou:
            papeis.append("implantador")
    return papeis


NIVEL_FLAG_TXT = {"yellow": "amarela", "red": "vermelha", "black": "preta"}


def fatores_urgencia(linha):
    """Fatores que somam na nota de urgência do cliente: [{"texto", "pontos"}].
    Regra da Black Flag (decisão da usuária, 2026-12-14): com flag preta
    aberta, contato vencido, queda de URs e health baixo NÃO somam (a flag já
    representa o problema) — só a flag e a tarefa atrasada. Selos e colunas
    continuam aparecendo. O tooltip da coluna Urgência da Carteira mostra esta
    lista (2026-12-14)."""
    fatores = []
    t = linha["tarefas"]
    if t["atrasadas"]:
        fatores.append({"texto": "tarefa atrasada", "pontos": PESO_TAREFA_ATRASADA})
    # Tarefa urgente atrasada ou que vence hoje: soma além do atraso (2026-12-14),
    # também com Black Flag.
    if t.get("urgentes"):
        fatores.append({"texto": "tarefa urgente", "pontos": PESO_TAREFA_URGENTE})
    flag = linha["flag"]
    if flag:
        fatores.append({"texto": f"flag {NIVEL_FLAG_TXT.get(flag['nivel'], '')}".strip(),
                        "pontos": PESO_FLAG.get(flag["nivel"], 0)})
    if linha["churn_pendente"]:
        fatores.append({"texto": "churn pendente", "pontos": PESO_CHURN_PENDENTE})
    if not (flag and flag["nivel"] == "black"):
        c = linha["contato"]
        if c and linha["contato_vencido"]:
            razao = 2 if c["dias"] is None else min(c["dias"] / c["prazo"], 2)
            fatores.append({"texto": "contato vencido", "pontos": PESO_CONTATO_VENCIDO * razao / 2})
        urs = linha["urs_pct"]
        if urs is not None and -urs >= QUEDA_URS_MINIMA:
            fatores.append({"texto": "queda de URs",
                            "pontos": PESO_QUEDA_URS * min(-urs / contatos_sql.QUEDA_URS_SATURA, 1)})
        if linha["health"] and linha["health"]["cor"] == "vermelho":
            fatores.append({"texto": "health vermelho", "pontos": PESO_HEALTH_VERMELHO})
    return fatores


def urgencia_carteira(linha):
    """Nota 0–100 do cliente: soma de fatores_urgencia (teto 100)."""
    return min(100, round(sum(f["pontos"] for f in fatores_urgencia(linha))))


def precisa_atencao(linha):
    """"Precisa de atenção" (padrão do Meu painel, 2026-12-14): pelo menos
    uma exceção — tarefa atrasada ou que vence hoje, flag aberta, churn
    pendente, Health na faixa vermelha, queda de URs >= QUEDA_URS_MINIMA % ou
    contato vencido (não adiado)."""
    t = linha["tarefas"]
    urs = linha["urs_pct"]
    return bool(
        t["atrasadas"] or t["vencem_hoje"] or linha["flag"] or linha["churn_pendente"]
        or (linha["health"] and linha["health"]["cor"] == "vermelho")
        or (urs is not None and -urs >= QUEDA_URS_MINIMA)
        or linha["contato_vencido"])


def _resumo_tarefas(tarefas, hoje):
    urgentes = sum(1 for t in tarefas if (t.urgencia or "normal") == "urgente"
                   and (p := _data(t.data_limite)) is not None and p <= hoje)
    prazos = sorted(p for p in (_data(t.data_limite) for t in tarefas) if p)
    atrasadas = [p for p in prazos if p < hoje]
    futuras = [p for p in prazos if p >= hoje]
    return {
        "abertas": len(tarefas),
        "atrasadas": len(atrasadas),
        "atraso_dias": (hoje - atrasadas[0]).days if atrasadas else 0,
        "vencem_hoje": sum(1 for p in prazos if p == hoje),
        "urgentes": urgentes,  # urgentes atrasadas ou que vencem hoje
        "proxima": futuras[0].isoformat() if futuras else None,
    }


def carteira(usuario, hoje=None):
    """-> {clientes: [linha], contadores, hoje}.

    Carteira = clientes ATIVOS em que sou o CSM atual ou o implantador na
    fase de implantação (pelo id; sem vínculo, pelo nome), mais os meus
    cancelados com churn incompleto (só para o selo de pendência). Uma
    leitura por fonte para a lista toda (sem consulta por cliente).
    Tarefas: TODAS as minhas abertas do cliente (qualquer prazo)."""
    import health_sql  # health_sql importa este módulo
    hoje = hoje or hoje_local()
    hcfg = health_sql.ler_config()
    with obter_sessao_leitura() as s:
        candidatos = s.scalars(select(Cliente).where(or_(_meus_clientes(usuario), _implantador_sou_eu(usuario)))).all()
        churns = {c.cliente_id: c for c in s.scalars(
            select(ClienteChurn).where(ClienteChurn.cliente_id.in_([c.id for c in candidatos])))} if candidatos else {}
        clientes = []
        for c in candidatos:
            papeis = _papeis(c, usuario)
            if not papeis:
                continue
            churn = churns.get(c.id)
            faltam = []
            if churn is not None:
                faltam = [n for n, f in (("motivo", not churn.motivo_cancelamento),
                                         ("boleto", churn.boleto_valor is None)) if f]
                if not faltam or "csm" not in papeis:
                    continue  # cancelado só entra pela pendência de churn (do CSM)
            clientes.append((c, papeis, faltam, churn is not None))
        ids = [c.id for c, *_ in clientes]
        ativos = [c.id for c, _, _, cancelado in clientes if not cancelado]

        minhas = s.scalars(select(Tarefa).where(Tarefa.responsavel_id == usuario["id"], Tarefa.concluida.is_(False))).all()
        flags = {}
        if ids:
            for f in s.scalars(select(Flag).where(Flag.encerrada_em.is_(None), Flag.cliente_id.in_(ids))):
                aberta = f.aberta_em.astimezone(FUSO_BR).date() if f.aberta_em.tzinfo else f.aberta_em.date()
                flags[f.cliente_id] = {"id": f.id, "nivel": f.nivel, "dias": max(0, (hoje - aberta).days)}
        ccfg = contatos_sql.ler_config(s)
        ultimos = contatos_sql._ultimos_contatos(s, ate=hoje)
        adiados = contatos_sql._adiamentos_ativos(s, hoje)
        urs = contatos_sql._medicoes_urs_por_cliente(s, ativos, hoje)
        scores = health_sql.ultimos_scores(s, ativos)

    por_cliente = {}
    for t in minhas:
        if t.cliente_id:
            por_cliente.setdefault(t.cliente_id, []).append(t)
    linhas = []
    for c, papeis, faltam, cancelado in clientes:
        contato = None if cancelado else contatos_sql.item_contato(c, ccfg, hoje, ultimos.get(c.id), adiados.get(c.id))
        vencido = bool(contato) and not contato["adiamento"] and (contato["dias"] is None or contato["dias"] > contato["prazo"])
        reg = scores.get(c.id)
        linha = {
            "cliente_id": c.id, "cliente": c.cliente or "", "idcentral": c.idcentral or "",
            "grupo": contatos_sql.grupo_do_cliente(c), "papeis": papeis, "cancelado": cancelado,
            "tarefas": _resumo_tarefas(por_cliente.get(c.id, []), hoje),
            "flag": flags.get(c.id),
            "contato": contato, "contato_vencido": vencido,
            "churn_pendente": " e ".join(faltam),
            "urs_pct": urs[c.id]["pct"] if c.id in urs else None,
            "health": ({"score": reg.score, "cor": health_sql.faixa_de_cor(reg.score, hcfg)}
                       if reg and health_sql.score_tem_dados(reg) else None),
        }
        linha["urgencia"] = urgencia_carteira(linha)
        linha["urgencia_fatores"] = [{"texto": f["texto"], "pontos": round(f["pontos"])}
                                     for f in fatores_urgencia(linha)]
        linha["atencao"] = precisa_atencao(linha)
        linhas.append(linha)
    linhas.sort(key=lambda l: l["cliente"].lower())

    ativas = [l for l in linhas if not l["cancelado"]]
    scores_ok = [l["health"]["score"] for l in ativas if l["health"]]
    media = int(sum(scores_ok) / len(scores_ok) + 0.5) if scores_ok else None
    prazos = [_data(t.data_limite) for t in minhas]
    return {
        "clientes": linhas,
        "contadores": {
            "tarefas_hoje": sum(1 for p in prazos if p and p <= hoje),
            "tarefas_atrasadas": sum(1 for p in prazos if p and p < hoje),
            "flags": sum(1 for l in linhas if l["flag"]),
            "sem_contato": sum(1 for l in linhas if l["contato_vencido"]),
            "pendencias": sum(1 for l in linhas if l["churn_pendente"]),
            # mesma métrica "em dia" da tela de Contatos (dias <= prazo), em % da carteira ativa
            "contato_em_dia_pct": contatos_sql._pct(sum(1 for l in ativas if l["contato"]["em_dia"]), len(ativas)),
            "health_medio": {"score": media, "cor": health_sql.faixa_de_cor(media, hcfg)} if media is not None else None,
            # quantos clientes em cada faixa (barra do indicador Health médio)
            "health_faixas": {cor: sum(1 for l in ativas if l["health"] and l["health"]["cor"] == cor)
                              for cor in ("verde", "ambar", "vermelho")},
            "health_vermelho": sum(1 for l in ativas if l["health"] and l["health"]["cor"] == "vermelho"),
            "queda_urs": sum(1 for l in ativas if l["urs_pct"] is not None and -l["urs_pct"] >= QUEDA_URS_MINIMA),
        },
        "hoje": hoje.isoformat(),
    }
