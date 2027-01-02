"""Acesso SQL a Tarefa. `responsavel_id`/`criado_por` são FK pra Usuario,
`cliente_id` FK pra Cliente (ON DELETE CASCADE — ver clientes_sql.excluir_cliente,
que lê as tarefas antes de apagar o cliente pra registrar auditoria, já que o
cascade em si não loga nada)."""
from datetime import timezone

from db_sql import obter_sessao
from models import HistoricoCliente, LogAuditoria, Tarefa

# Momentos da tarefa que aparecem no Histórico > Detalhado da Ficha
# (2026-12-10). A chave é o `titulo` gravado em historico_cliente pelo
# registrar_acao das rotas de tarefa; edição comum ("Tarefa editada",
# "Tarefa em andamento"...) e exclusão ficam de fora.
TITULO_TAREFA_CRIADA = "Tarefa criada"
TITULO_TAREFA_CONCLUIDA = "Tarefa concluída"
TITULO_TAREFA_CANCELADA = "Tarefa cancelada"
TITULO_TAREFA_REABERTA = "Tarefa reaberta"
TITULO_TAREFA_VINCULADA = "Vinculada ao cliente"
TITULO_TAREFA_DESVINCULADA = "Desvinculada do cliente"
MOMENTOS_HISTORICO_TAREFA = {
    TITULO_TAREFA_CRIADA: "criada",
    TITULO_TAREFA_CONCLUIDA: "concluida",
    TITULO_TAREFA_CANCELADA: "cancelada",
    TITULO_TAREFA_REABERTA: "reaberta",
    TITULO_TAREFA_VINCULADA: "vinculada",
    TITULO_TAREFA_DESVINCULADA: "desvinculada",
}


# Urgência da tarefa (2026-12-14), da menor para a maior.
URGENCIAS = ("normal", "alta", "urgente")


def _tarefa_para_dict(t):
    return {
        "id": t.id,
        "titulo": t.titulo,
        "descricao": t.descricao,
        "data_limite": t.data_limite,
        "cliente_id": t.cliente_id,
        "idcentral": t.idcentral,
        "cliente_nome": t.cliente_nome,
        "responsavel_id": t.responsavel_id,
        "responsavel_nome": t.responsavel_nome,
        "concluida": t.concluida,
        "concluida_em": t.concluida_em,
        "criado_por": t.criado_por,
        "criado_por_nome": t.criado_por_nome,
        "criado_em": t.criado_em,
        "resultado": t.resultado,
        "resultado_descricao": t.resultado_descricao,
        "finalizada_por_nome": t.finalizada_por_nome,
        "publica": bool(t.publica),
        "em_andamento": bool(t.em_andamento),
        "urgencia": t.urgencia or "normal",
        "proxima_acao": bool(t.proxima_acao),
        "impedimento_id": t.impedimento_id,
        "objetivo_id": t.objetivo_id,
    }


def listar_por_cliente(cliente_id):
    with obter_sessao() as sessao:
        tarefas = sessao.query(Tarefa).filter(Tarefa.cliente_id == cliente_id).all()
        return [_tarefa_para_dict(t) for t in tarefas]


def listar_historico_cliente(cliente_id, usuario_id=""):
    """Momentos das tarefas gravados sob o cliente (historico_cliente), do
    mais antigo ao mais recente. As linhas guardam o cliente da época: tarefa
    desvinculada depois continua com os itens antigos aqui (decisão da
    usuária). O título é o atual da tarefa. Tarefa excluída não aparece
    (2026-12-14) — só fica no log de auditoria.

    `pode_abrir`: o link para os detalhes só vale se a pessoa ainda vê a
    tarefa hoje — vinculada a este cliente, pública, ou ela criou ou é a
    responsável. Senão o item aparece sem link ("(sem acesso)")."""
    with obter_sessao() as sessao:
        linhas = (
            sessao.query(HistoricoCliente, LogAuditoria.entidade_nome)
            .outerjoin(LogAuditoria, LogAuditoria.id == HistoricoCliente.log_auditoria_id)
            .filter(
                HistoricoCliente.cliente_id == str(cliente_id),
                HistoricoCliente.tipo == "tarefa",
                HistoricoCliente.titulo.in_(list(MOMENTOS_HISTORICO_TAREFA)),
            )
            .order_by(HistoricoCliente.criado_em, HistoricoCliente.id)
            .all()
        )
        ids = {int(h.tarefa_id) for h, _ in linhas if str(h.tarefa_id or "").isdigit()}
        atuais = {
            t.id: t for t in sessao.query(Tarefa).filter(Tarefa.id.in_(ids)).all()
        } if ids else {}

        def pode_abrir(t):
            return t is not None and (
                str(t.cliente_id or "") == str(cliente_id)
                or bool(t.publica)
                or (usuario_id and usuario_id in (t.criado_por, t.responsavel_id))
            )

        itens = []
        for h, titulo_log in linhas:
            tid = int(h.tarefa_id) if str(h.tarefa_id or "").isdigit() else None
            criado_em = h.criado_em
            if criado_em.tzinfo is None:
                criado_em = criado_em.replace(tzinfo=timezone.utc)
            atual = atuais.get(tid)
            # Tarefa excluída some do histórico do cliente (decisão da
            # usuária, 2026-12-14); o rastro continua no log de auditoria.
            if atual is None:
                continue
            itens.append({
                "id": h.id,
                "tarefa_id": tid,
                "momento": MOMENTOS_HISTORICO_TAREFA[h.titulo],
                "titulo_tarefa": (atual.titulo if atual else "") or titulo_log or "",
                "tarefa_existe": atual is not None,
                "pode_abrir": bool(pode_abrir(atual)),
                "descricao": h.descricao or "",
                "autor_nome": h.autor_nome or "",
                "criado_em": criado_em.isoformat(),
            })
        return itens


def listar_historico_tarefa(tarefa_id):
    """Histórico completo de UMA tarefa (detalhe da tarefa, 2026-12-14): tudo
    que o log de auditoria tem dela — inclusive edições campo a campo e
    "em andamento" —, do mais antigo ao mais recente. Comentários ficam de
    fora (já aparecem na seção própria). O Detalhado da Ficha mostra só uma
    linha-resumo por tarefa; o vai-e-volta fica visível aqui."""
    with obter_sessao() as sessao:
        logs = (
            sessao.query(LogAuditoria)
            .filter(
                LogAuditoria.entidade_tipo == "tarefa",
                LogAuditoria.entidade_id == str(tarefa_id),
                LogAuditoria.acao.notin_(["comentar", "editar_comentario", "remover_comentario"]),
            )
            .order_by(LogAuditoria.timestamp, LogAuditoria.id)
            .all()
        )
        itens = []
        for log in logs:
            quando = log.timestamp
            if quando.tzinfo is None:
                quando = quando.replace(tzinfo=timezone.utc)
            itens.append({
                "id": log.id,
                "acao": log.acao,
                "autor_nome": log.usuario_nome or "",
                "criado_em": quando.isoformat(),
                "mudancas": [
                    {"rotulo": m.rotulo or m.campo, "valor_de": m.valor_de or "", "valor_para": m.valor_para or ""}
                    for m in log.mudancas
                ],
            })
        return itens


def listar_apenas_minhas(usuario_id):
    with obter_sessao() as sessao:
        tarefas = sessao.query(Tarefa).filter(Tarefa.responsavel_id == usuario_id).all()
        return [_tarefa_para_dict(t) for t in tarefas]


def listar_minhas_e_criadas(usuario_id):
    with obter_sessao() as sessao:
        tarefas = sessao.query(Tarefa).filter(
            (Tarefa.responsavel_id == usuario_id) | (Tarefa.criado_por == usuario_id)
        ).all()
        return [_tarefa_para_dict(t) for t in tarefas]


def listar_publicas():
    """Quadro de tarefas (Equipe): só as marcadas como públicas."""
    with obter_sessao() as sessao:
        tarefas = sessao.query(Tarefa).filter(Tarefa.publica.is_(True)).all()
        return [_tarefa_para_dict(t) for t in tarefas]


def listar_nao_concluidas():
    """Usado pelo job de notificação de prazo (ver app.py) — varre todas as
    tarefas abertas pra achar as que estão perto do vencimento ou atrasadas.
    Tabela de tarefas é pequena (uso interno da equipe), não precisa de filtro
    de data no SQL."""
    with obter_sessao() as sessao:
        tarefas = sessao.query(Tarefa).filter(Tarefa.concluida.is_(False)).all()
        return [_tarefa_para_dict(t) for t in tarefas]


def buscar_tarefa(tarefa_id):
    with obter_sessao() as sessao:
        t = sessao.get(Tarefa, tarefa_id)
        return _tarefa_para_dict(t) if t else None


def criar_tarefa(campos):
    nova = Tarefa(**campos)
    with obter_sessao() as sessao:
        sessao.add(nova)
        sessao.flush()
        return _tarefa_para_dict(nova)


def editar_tarefa(tarefa_id, campos):
    with obter_sessao() as sessao:
        alvo = sessao.get(Tarefa, tarefa_id)
        if not alvo:
            return None
        for campo, valor in campos.items():
            setattr(alvo, campo, valor)
        return _tarefa_para_dict(alvo)


def concluir_tarefa(tarefa_id, resultado, descricao, finalizada_por_nome, concluida_em):
    with obter_sessao() as sessao:
        alvo = sessao.get(Tarefa, tarefa_id)
        if not alvo:
            return None
        alvo.concluida = True
        alvo.em_andamento = False
        alvo.concluida_em = concluida_em
        alvo.resultado = resultado
        alvo.resultado_descricao = descricao
        alvo.finalizada_por_nome = finalizada_por_nome
        return _tarefa_para_dict(alvo)


def reabrir_tarefa(tarefa_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(Tarefa, tarefa_id)
        if not alvo:
            return None
        alvo.concluida = False
        alvo.em_andamento = False
        alvo.concluida_em = ""
        alvo.resultado = ""
        alvo.resultado_descricao = ""
        alvo.finalizada_por_nome = ""
        return _tarefa_para_dict(alvo)


def definir_em_andamento(tarefa_id, em_andamento):
    with obter_sessao() as sessao:
        alvo = sessao.get(Tarefa, tarefa_id)
        if not alvo:
            return None
        alvo.em_andamento = bool(em_andamento)
        return _tarefa_para_dict(alvo)


def excluir_tarefa(tarefa_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(Tarefa, tarefa_id)
        if not alvo:
            return False
        sessao.delete(alvo)
        return True


def listar_entre(usuario_a, usuario_b):
    """Tarefas que um passou pro outro (nos dois sentidos) — página da Equipe."""
    with obter_sessao() as sessao:
        tarefas = sessao.query(Tarefa).filter(
            ((Tarefa.responsavel_id == usuario_a) & (Tarefa.criado_por == usuario_b))
            | ((Tarefa.responsavel_id == usuario_b) & (Tarefa.criado_por == usuario_a))
        ).all()
        return [_tarefa_para_dict(t) for t in tarefas]
