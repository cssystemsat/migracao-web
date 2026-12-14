"""Acesso SQL a ClienteEvento (timeline por setor da Ficha) e
ClienteComentario (comentários do Histórico → Detalhado)."""
from datetime import timezone

from sqlalchemy import or_

from db_sql import obter_sessao
from models import Cliente, ClienteComentario, ClienteEvento, Usuario


# origem_tipo dos acontecimentos criados pelos avisos do Radar (radar_sql.py).
ORIGEM_RADAR = "radar_evento"


# --- Comentários (Histórico → Detalhado; não entram na Timeline) ---


def _comentario_para_dict(c, autor_area=None):
    """`autor_area`: área ATUAL de quem escreveu (usuarios.area) — é o setor
    da nota nos chips do Histórico → Detalhado. None = autor sem área (ou
    removido): a nota só aparece em "Todos"."""
    criado_em = c.criado_em
    if criado_em.tzinfo is None:
        # Coluna sem fuso devolve naive — o valor gravado é UTC (_agora);
        # explicita o offset pro navegador converter pro horário local.
        criado_em = criado_em.replace(tzinfo=timezone.utc)
    return {
        "id": c.id,
        "texto": c.texto,
        "autor_id": c.autor_id,
        "autor_nome": c.autor_nome,
        "criado_em": criado_em.isoformat(),
        "autor_area": autor_area,
    }


def _area_do_autor(sessao, autor_id):
    if not autor_id:
        return None
    usuario = sessao.get(Usuario, autor_id)
    return usuario.area if usuario else None


def listar_comentarios(cliente_id):
    with obter_sessao() as sessao:
        comentarios = (
            sessao.query(ClienteComentario)
            .filter(ClienteComentario.cliente_id == cliente_id)
            .order_by(ClienteComentario.criado_em)
            .all()
        )
        ids_autores = {c.autor_id for c in comentarios if c.autor_id}
        areas = dict(
            sessao.query(Usuario.id, Usuario.area).filter(Usuario.id.in_(ids_autores)).all()
        ) if ids_autores else {}
        return [_comentario_para_dict(c, areas.get(c.autor_id)) for c in comentarios]


def criar_comentario(cliente_id, texto, autor_id, autor_nome):
    novo = ClienteComentario(cliente_id=cliente_id, texto=texto, autor_id=autor_id, autor_nome=autor_nome)
    with obter_sessao() as sessao:
        sessao.add(novo)
        sessao.flush()
        return _comentario_para_dict(novo, _area_do_autor(sessao, autor_id))


def buscar_comentario(cliente_id, comentario_id):
    with obter_sessao() as sessao:
        c = sessao.get(ClienteComentario, comentario_id)
        if not c or c.cliente_id != cliente_id:
            return None
        return _comentario_para_dict(c, _area_do_autor(sessao, c.autor_id))


def excluir_comentario(cliente_id, comentario_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(ClienteComentario, comentario_id)
        if not alvo or alvo.cliente_id != cliente_id:
            return False
        sessao.delete(alvo)
        return True


def _evento_para_dict(e):
    return {
        "id": e.id,
        "setor": e.setor,
        "titulo": e.titulo,
        "descricao": e.descricao,
        "data": e.data,
        "responsavel": e.responsavel,
        "tag": e.tag,
        "editado_em": e.editado_em.isoformat() if e.editado_em else None,
        "editado_por": e.editado_por or "",
    }


def cliente_existe(cliente_id):
    with obter_sessao() as sessao:
        return sessao.get(Cliente, cliente_id) is not None


def listar_eventos(cliente_id):
    with obter_sessao() as sessao:
        eventos = sessao.query(ClienteEvento).filter(ClienteEvento.cliente_id == cliente_id).all()
        return [_evento_para_dict(e) for e in eventos]


def criar_evento(cliente_id, dados):
    novo = ClienteEvento(cliente_id=cliente_id, **dados)
    with obter_sessao() as sessao:
        sessao.add(novo)
        sessao.flush()
        return _evento_para_dict(novo)


def sincronizar_eventos_objetivos_pendentes(cliente_id, objetivos, titulos_legados=()):
    pendentes = [objetivo for objetivo in objetivos if not objetivo.get("feito")]
    ids_pendentes = {str(objetivo["id"]) for objetivo in pendentes}
    titulos = {f"Objetivo concluído: {objetivo['nome']}" for objetivo in pendentes}
    titulos.update(titulos_legados)
    if not ids_pendentes and not titulos:
        return False

    with obter_sessao() as sessao:
        eventos = sessao.query(ClienteEvento).filter(
            ClienteEvento.cliente_id == cliente_id,
            ClienteEvento.setor == "Implantação",
        ).all()
        para_excluir = [
            evento for evento in eventos
            if (
                evento.origem_tipo == "objetivo"
                and evento.origem_id in ids_pendentes
            ) or (
                evento.origem_tipo is None
                and evento.titulo in titulos
            )
        ]
        for evento in para_excluir:
            sessao.delete(evento)
        return bool(para_excluir)


def sincronizar_eventos_marcos(cliente_id, marcos_concluidos, implantacao_concluida):
    marcos_ativos = {str(marco) for marco in marcos_concluidos}
    titulos_legados = {
        f"{marco.replace('marco-', 'Marco ')} concluído"
        for marco in ("marco-1", "marco-2", "marco-3", "marco-4", "marco-5")
        if marco not in marcos_ativos
    }
    if not implantacao_concluida:
        titulos_legados.add("Implantação concluída (5 marcos)")
        titulos_legados.add("Marcos concluídos (5 marcos)")

    with obter_sessao() as sessao:
        eventos = sessao.query(ClienteEvento).filter(
            ClienteEvento.cliente_id == cliente_id,
            ClienteEvento.setor == "Implantação",
        ).all()
        para_excluir = [
            evento for evento in eventos
            if (
                evento.origem_tipo == "marco"
                and evento.origem_id not in marcos_ativos
            ) or (
                evento.origem_tipo == "implantacao"
                and evento.origem_id == "concluido"
                and not implantacao_concluida
            ) or (
                evento.origem_tipo is None
                and evento.titulo in titulos_legados
            )
        ]
        for evento in para_excluir:
            sessao.delete(evento)
        return bool(para_excluir)


def atualizar_datas_eventos_marcos(cliente_id, datas_por_marco):
    """Corrige a data do evento de "<Marco N> concluído" na Timeline quando a
    data de finalização do marco é ajustada manualmente (marcos_concluidos_em
    em app.py) — só atualiza evento já existente, não cria nada."""
    if not datas_por_marco:
        return False
    with obter_sessao() as sessao:
        eventos = sessao.query(ClienteEvento).filter(
            ClienteEvento.cliente_id == cliente_id,
            ClienteEvento.origem_tipo == "marco",
            ClienteEvento.origem_id.in_(list(datas_por_marco.keys())),
        ).all()
        alterado = False
        for evento in eventos:
            nova_data = datas_por_marco.get(evento.origem_id)
            if nova_data and evento.data != nova_data:
                evento.data = nova_data
                alterado = True
        return alterado


def editar_evento(cliente_id, evento_id, dados, editado_por=None):
    """`editado_por` informado = edição feita por uma pessoa: se algo mudou,
    marca editado_em/editado_por. Ajustes automáticos não passam e não marcam."""
    with obter_sessao() as sessao:
        alvo = sessao.get(ClienteEvento, evento_id)
        if not alvo or alvo.cliente_id != cliente_id:
            return None
        mudou = False
        for campo, valor in dados.items():
            if getattr(alvo, campo) != valor:
                setattr(alvo, campo, valor)
                mudou = True
        if mudou and editado_por is not None:
            from datetime import datetime
            alvo.editado_em = datetime.now(timezone.utc)
            alvo.editado_por = editado_por
        return _evento_para_dict(alvo)


def excluir_evento(cliente_id, evento_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(ClienteEvento, evento_id)
        if not alvo or alvo.cliente_id != cliente_id:
            return False
        sessao.delete(alvo)
        return True


def recalcular_ultima_acao(cliente_id):
    """Denormaliza o evento mais recente (maior "data") direto no Cliente —
    mesmo racional de antes, agora com ORDER BY SQL em vez de order_by do
    Firestore."""
    with obter_sessao() as sessao:
        cliente = sessao.get(Cliente, cliente_id)
        if not cliente:
            return
        # Avisos automáticos do Radar (Treinamento) não são ação do CS: não
        # contam como última ação nem tiram o cliente de "parado"
        # (decisão 2026-12-14, HISTORICO_DECISOES).
        ultimo = (
            sessao.query(ClienteEvento)
            .filter(ClienteEvento.cliente_id == cliente_id)
            .filter(or_(ClienteEvento.origem_tipo.is_(None), ClienteEvento.origem_tipo != ORIGEM_RADAR))
            .order_by(ClienteEvento.data.desc())
            .first()
        )
        if ultimo:
            cliente.ultima_acao = f"[{ultimo.setor}] {ultimo.titulo}"
            cliente.ultima_acao_data = ultimo.data or ""
        else:
            cliente.ultima_acao = ""
            cliente.ultima_acao_data = ""
