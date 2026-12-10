"""Acesso SQL a TarefaComentario (comentários nas tarefas, 2026-12-10).
Regras (quem comenta, edita, apaga) ficam nas rotas de rotas/equipe.py."""
from datetime import timezone

from sqlalchemy import func

from db_sql import obter_sessao, obter_sessao_leitura
from models import TarefaComentario, _agora


def _iso(valor):
    if valor is None:
        return None
    if valor.tzinfo is None:
        valor = valor.replace(tzinfo=timezone.utc)
    return valor.isoformat()


def _para_dict(c):
    removido = c.removido_em is not None
    return {
        "id": c.id,
        "tarefa_id": c.tarefa_id,
        # Removido: o texto não sai do servidor (continua no banco e no log).
        "texto": "" if removido else c.texto,
        "autor_id": c.autor_id or "",
        "autor_nome": c.autor_nome,
        "criado_em": _iso(c.criado_em),
        "editado_em": _iso(c.editado_em),
        "removido": removido,
        "removido_em": _iso(c.removido_em),
        "removido_por_nome": c.removido_por_nome,
    }


def listar(tarefa_id):
    with obter_sessao_leitura() as sessao:
        itens = (
            sessao.query(TarefaComentario)
            .filter(TarefaComentario.tarefa_id == tarefa_id)
            .order_by(TarefaComentario.criado_em, TarefaComentario.id)
            .all()
        )
        return [_para_dict(c) for c in itens]


def obter(comentario_id):
    with obter_sessao_leitura() as sessao:
        c = sessao.get(TarefaComentario, comentario_id)
        return _para_dict(c) if c else None


def buscar(comentario_id):
    """Dict completo, com o texto mesmo se removido (uso interno das rotas)."""
    with obter_sessao_leitura() as sessao:
        c = sessao.get(TarefaComentario, comentario_id)
        if not c:
            return None
        d = _para_dict(c)
        d["texto"] = c.texto
        return d


def criar(tarefa_id, texto, autor_id, autor_nome):
    with obter_sessao() as sessao:
        c = TarefaComentario(tarefa_id=tarefa_id, texto=texto, autor_id=autor_id or None, autor_nome=autor_nome)
        sessao.add(c)
        sessao.flush()
        return _para_dict(c)


def editar(comentario_id, texto):
    with obter_sessao() as sessao:
        c = sessao.get(TarefaComentario, comentario_id)
        c.texto = texto
        c.editado_em = _agora()
        sessao.flush()
        return _para_dict(c)


def remover(comentario_id, por_id, por_nome):
    with obter_sessao() as sessao:
        c = sessao.get(TarefaComentario, comentario_id)
        c.removido_em = _agora()
        c.removido_por_id = por_id or None
        c.removido_por_nome = por_nome
        sessao.flush()
        return _para_dict(c)


def contar_por_tarefa(tarefa_ids):
    """{tarefa_id: qtd de comentários não removidos} numa consulta só
    (contador do card nas listas de tarefas). Tarefa sem comentário não
    aparece no dict."""
    ids = list({int(i) for i in tarefa_ids if i is not None})
    if not ids:
        return {}
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(TarefaComentario.tarefa_id, func.count(TarefaComentario.id))
            .filter(TarefaComentario.tarefa_id.in_(ids), TarefaComentario.removido_em.is_(None))
            .group_by(TarefaComentario.tarefa_id)
            .all()
        )
        return {tid: qtd for tid, qtd in linhas}
