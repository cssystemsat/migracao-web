"""Acesso SQL a ClienteEvento (timeline por setor da Ficha) e
ClienteComentario (comentários do Histórico → Detalhado)."""
from datetime import datetime, time, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError

from db_sql import obter_sessao
from models import Cliente, ClienteComentario, ClienteEvento, ContatoAtivo, Usuario


# origem_tipo dos acontecimentos criados pelos avisos do Radar (radar_sql.py).
ORIGEM_RADAR = "radar_evento"


# --- Comentários (Histórico → Detalhado; não entram na Timeline) ---


def _iso_utc(valor):
    if valor is None:
        return None
    if valor.tzinfo is None:
        # Coluna sem fuso devolve naive — o valor gravado é UTC (_agora);
        # explicita o offset pro navegador converter pro horário local.
        valor = valor.replace(tzinfo=timezone.utc)
    return valor.isoformat()


def _comentario_para_dict(c, autor_area=None):
    """`autor_area`: área ATUAL de quem escreveu (usuarios.area) — é o setor
    da nota nos chips do Histórico → Detalhado. None = autor sem área (ou
    removido): a nota só aparece em "Todos"."""
    return {
        "id": c.id,
        "texto": c.texto,
        "autor_id": c.autor_id,
        "autor_nome": c.autor_nome,
        "criado_em": _iso_utc(c.criado_em),
        "autor_area": autor_area,
        "evento_id": c.evento_id,
        "editado_em": _iso_utc(c.editado_em),
        "editado_por": c.editado_por or "",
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
            # Nota transformada em acontecimento aparece como o acontecimento.
            .filter(ClienteComentario.evento_id.is_(None))
            .order_by(ClienteComentario.criado_em)
            .all()
        )
        # Contato ativo com comentário entra como nota (2026-12-15). Só
        # leitura aqui: editar/excluir continua no modal de contato.
        contatos = (
            sessao.query(ContatoAtivo)
            .filter(ContatoAtivo.cliente_id == cliente_id, ContatoAtivo.nota != "")
            .all()
        )
        contatos = [c for c in contatos if (c.nota or "").strip()]
        ids_autores = {c.autor_id for c in comentarios if c.autor_id}
        ids_autores |= {c.usuario_id for c in contatos if c.usuario_id}
        areas = dict(
            sessao.query(Usuario.id, Usuario.area).filter(Usuario.id.in_(ids_autores)).all()
        ) if ids_autores else {}
        itens = [_comentario_para_dict(c, areas.get(c.autor_id)) for c in comentarios]
        itens += [_contato_como_nota(c, areas.get(c.usuario_id)) for c in contatos]
        return sorted(itens, key=lambda i: i["criado_em"] or "")


_ROTULO_CANAL_CONTATO = {"ligacao": "Ligação", "whatsapp": "WhatsApp", "email": "E-mail", "reuniao": "Reunião"}
_ROTULO_RESULTADO_CONTATO = {"falei": "Falei com o cliente", "sem_resposta": "Sem resposta"}
_FUSO_LOCAL = ZoneInfo("America/Sao_Paulo")


def _contato_como_nota(c, autor_area=None):
    """Contato ativo no formato de nota (origem "contato"). Hora = quando foi
    gravado; se a data do contato é retroativa, fica no meio-dia do dia do
    contato (pra cair no dia certo do histórico)."""
    criado = c.criado_em
    if criado is not None and criado.tzinfo is None:
        criado = criado.replace(tzinfo=timezone.utc)
    if criado is None or criado.astimezone(_FUSO_LOCAL).date() != c.data:
        criado = datetime.combine(c.data, time(12, 0), tzinfo=_FUSO_LOCAL)
    return {
        "id": f"contato-{c.id}",
        "origem": "contato",
        "texto": c.nota.strip(),
        "contato_canal": _ROTULO_CANAL_CONTATO.get(c.canal or "ligacao", c.canal or ""),
        "contato_resultado": _ROTULO_RESULTADO_CONTATO.get(c.resultado or "falei", c.resultado or ""),
        "autor_id": c.usuario_id,
        "autor_nome": c.usuario_nome or "",
        "criado_em": criado.astimezone(timezone.utc).isoformat(),
        "autor_area": autor_area,
        "evento_id": None,
        "editado_em": None,
        "editado_por": "",
    }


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


def editar_comentario(cliente_id, comentario_id, texto, editado_por):
    """Troca o texto; marca editado_em/editado_por só se mudou."""
    with obter_sessao() as sessao:
        alvo = sessao.get(ClienteComentario, comentario_id)
        if not alvo or alvo.cliente_id != cliente_id:
            return None
        if alvo.texto != texto:
            alvo.texto = texto
            alvo.editado_em = datetime.now(timezone.utc)
            alvo.editado_por = editado_por
        return _comentario_para_dict(alvo, _area_do_autor(sessao, alvo.autor_id))


class NotaJaTransformada(Exception):
    pass


def transformar_comentario(cliente_id, comentario_id, dados):
    """Cria o acontecimento e liga a nota a ele NA MESMA transação: se algo
    falhar no meio, não sobra evento solto. Devolve o evento (dict), None se
    a nota não existe neste cliente, ou levanta NotaJaTransformada (a nota já
    tem evento — cobre o clique duplo; o UNIQUE de evento_id cobre a corrida)."""
    try:
        with obter_sessao() as sessao:
            nota = sessao.get(ClienteComentario, comentario_id, with_for_update=True)
            if not nota or nota.cliente_id != cliente_id:
                return None
            if nota.evento_id is not None:
                raise NotaJaTransformada()
            evento = ClienteEvento(cliente_id=cliente_id, **dados)
            sessao.add(evento)
            sessao.flush()
            nota.evento_id = evento.id
            sessao.flush()
            return _evento_para_dict(evento, nota)
    except IntegrityError:
        raise NotaJaTransformada()


def voltar_evento_a_nota(cliente_id, evento_id):
    """Desfaz a transformação: a descrição do acontecimento (se preenchida)
    vira o texto da nota, senão vale o texto original; remove o evento, solta
    o vínculo e recalcula a última ação — tudo na mesma transação. Devolve a
    nota (dict) ou None se o evento não existe/não veio de uma nota."""
    with obter_sessao() as sessao:
        evento = sessao.get(ClienteEvento, evento_id)
        if not evento or evento.cliente_id != cliente_id:
            return None
        nota = sessao.query(ClienteComentario).filter(ClienteComentario.evento_id == evento_id).first()
        if not nota:
            return None
        descricao = (evento.descricao or "").strip()
        if descricao and descricao != nota.texto:
            nota.texto = descricao
            nota.editado_em = datetime.now(timezone.utc)
            nota.editado_por = evento.editado_por or nota.editado_por or ""
        nota.evento_id = None
        sessao.flush()
        sessao.delete(evento)
        sessao.flush()
        _recalcular_ultima_acao(sessao, cliente_id)
        return _comentario_para_dict(nota, _area_do_autor(sessao, nota.autor_id))


def excluir_comentario(cliente_id, comentario_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(ClienteComentario, comentario_id)
        if not alvo or alvo.cliente_id != cliente_id:
            return False
        sessao.delete(alvo)
        return True


def _evento_para_dict(e, nota=None):
    """`nota`: nota de origem (ClienteComentario) quando o acontecimento foi
    transformado de uma nota — a tela mostra "veio de uma nota", oferece
    "Voltar a ser nota" e ordena pela hora da nota dentro do dia."""
    extra = {}
    if nota is not None:
        extra = {
            "nota_id": nota.id,
            "nota_autor_nome": nota.autor_nome,
            "nota_autor_id": nota.autor_id,
            "nota_criado_em": _iso_utc(nota.criado_em),
        }
    return {
        **extra,
        "id": e.id,
        "setor": e.setor,
        "titulo": e.titulo,
        "descricao": e.descricao,
        "data": e.data,
        "responsavel": e.responsavel,
        "tag": e.tag,
        # Painel de Anotações esconde os avisos automáticos do Radar.
        "origem_tipo": e.origem_tipo,
        "registrado_em": _iso_utc(e.registrado_em),
        "editado_em": e.editado_em.isoformat() if e.editado_em else None,
        "editado_por": e.editado_por or "",
    }


def cliente_existe(cliente_id):
    with obter_sessao() as sessao:
        return sessao.get(Cliente, cliente_id) is not None


def listar_eventos(cliente_id):
    with obter_sessao() as sessao:
        eventos = sessao.query(ClienteEvento).filter(ClienteEvento.cliente_id == cliente_id).all()
        notas = {
            n.evento_id: n
            for n in sessao.query(ClienteComentario).filter(
                ClienteComentario.cliente_id == cliente_id,
                ClienteComentario.evento_id.isnot(None),
            )
        }
        return [_evento_para_dict(e, notas.get(e.id)) for e in eventos]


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
            if campo == "registrado_em":
                # SQLite devolve sem fuso: compara pelo mesmo ISO em UTC.
                if _iso_utc(alvo.registrado_em) != _iso_utc(valor):
                    alvo.registrado_em = valor
                    mudou = True
                continue
            if getattr(alvo, campo) != valor:
                setattr(alvo, campo, valor)
                mudou = True
        if mudou and editado_por is not None:
            alvo.editado_em = datetime.now(timezone.utc)
            alvo.editado_por = editado_por
        nota = sessao.query(ClienteComentario).filter(ClienteComentario.evento_id == evento_id).first()
        return _evento_para_dict(alvo, nota)


def excluir_evento(cliente_id, evento_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(ClienteEvento, evento_id)
        if not alvo or alvo.cliente_id != cliente_id:
            return False
        # Acontecimento que veio de nota: a nota reaparece (o ON DELETE SET
        # NULL faz o mesmo no banco; aqui fica explícito e vale sem FK ligada).
        sessao.query(ClienteComentario).filter(ClienteComentario.evento_id == evento_id).update(
            {ClienteComentario.evento_id: None}, synchronize_session=False,
        )
        sessao.delete(alvo)
        return True


def recalcular_ultima_acao(cliente_id):
    """Denormaliza o evento mais recente (maior "data") direto no Cliente —
    mesmo racional de antes, agora com ORDER BY SQL em vez de order_by do
    Firestore."""
    with obter_sessao() as sessao:
        _recalcular_ultima_acao(sessao, cliente_id)


def _recalcular_ultima_acao(sessao, cliente_id):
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
