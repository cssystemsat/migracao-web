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
