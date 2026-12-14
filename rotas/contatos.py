"""Controle de contatos ativos (regras em contatos_sql.py).

Registrar/editar/excluir não vai pra auditoria nem pro Histórico da Ficha (decisão
da usuária): a própria tabela contatos_ativos guarda quem e quando. Só a
mudança de configuração (admin) é auditada.
"""
from datetime import date

from flask import Blueprint, jsonify, request, session

import contatos_sql
from auditoria import diff_campos, registrar_acao
from rotas.comum import _posso_operar, _sou_admin, _usuario_atual_nome
from permissoes import pode_area_config

bp = Blueprint("contatos", __name__)


def _erro(e):
    return jsonify(ok=False, error=str(e)), e.status


def _data_param(nome):
    valor = request.args.get(nome)
    if not valor:
        return None
    try:
        return date.fromisoformat(valor)
    except ValueError:
        return False


def _fechar_semana():
    # Foto da semana fechada no primeiro acesso (sem agendador no app). Falha
    # aqui não pode derrubar a tela.
    try:
        contatos_sql.fechar_semanas_pendentes()
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Falha ao gravar a foto da semana de contatos")


def _estado(cliente_id):
    return contatos_sql.estado_do_cliente(cliente_id, usuario_id=session.get("app_usuario_id"))


@bp.route("/api/clientes/<int:cliente_id>/contatos", methods=["POST"])
def registrar_contato(cliente_id):
    """Corpo {canal, resultado, data, nota}. Upsert pelo trio
    cliente/data/usuário logado."""
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não registra contato."), 403
    dados = request.get_json(silent=True) or {}
    try:
        contato, criado = contatos_sql.registrar(
            cliente_id, session.get("app_usuario_id"), _usuario_atual_nome(),
            canal=dados.get("canal"), resultado=dados.get("resultado"), data=dados.get("data"),
            nota=dados.get("nota"), admin=_sou_admin())
    except contatos_sql.ContatoErro as e:
        return _erro(e)
    return jsonify(ok=True, contato=contato, criado=criado, estado=_estado(cliente_id))


@bp.route("/api/contatos/<int:contato_id>", methods=["PUT"])
def editar_contato(contato_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não altera contato."), 403
    dados = request.get_json(silent=True) or {}
    try:
        contato = contatos_sql.editar(
            contato_id, session.get("app_usuario_id"), dados.get("canal"), dados.get("resultado"),
            dados.get("data"), dados.get("nota"), admin=_sou_admin())
    except contatos_sql.ContatoErro as e:
        return _erro(e)
    return jsonify(ok=True, contato=contato, estado=_estado(contato["cliente_id"]))


@bp.route("/api/contatos/<int:contato_id>", methods=["DELETE"])
def excluir_contato(contato_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não altera contato."), 403
    try:
        contato = contatos_sql.excluir(contato_id, session.get("app_usuario_id"), admin=_sou_admin())
    except contatos_sql.ContatoErro as e:
        return _erro(e)
    return jsonify(ok=True, contato=contato, estado=_estado(contato["cliente_id"]))


@bp.route("/api/clientes/<int:cliente_id>/contatos", methods=["GET"])
def historico_contatos(cliente_id):
    try:
        limite = int(request.args.get("limite", 10))
    except ValueError:
        limite = 10
    estado = _estado(cliente_id)
    if estado is None:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, contatos=contatos_sql.historico(cliente_id, limite), estado=estado)


@bp.route("/api/contatos", methods=["GET"])
def listar_contatos():
    _fechar_semana()
    grupo = request.args.get("grupo") or None
    if grupo and grupo not in contatos_sql.GRUPOS:
        return jsonify(ok=False, error="Grupo inválido."), 400
    itens = contatos_sql.listar(
        responsavel=request.args.get("responsavel") or None, grupo=grupo,
        status=request.args.get("status") or None, busca=request.args.get("busca") or None,
        ordem=_ordem_param())
    limite = request.args.get("limite", type=int)
    total = len(itens)
    if limite:
        itens = itens[:limite]
    eu = _usuario_atual_nome()
    resposta = dict(ok=True, contatos=itens, total=total, eu=eu,
                    responsaveis=contatos_sql.responsaveis_existentes(),
                    pode_supervisionar=contatos_sql.pode_supervisionar(
                        session.get("app_usuario_id"), session.get("app_usuario_perfil")),
                    hoje=contatos_sql.hoje_local().isoformat())
    if request.args.get("metricas") == "1" and request.args.get("responsavel"):
        resposta["metricas"] = contatos_sql.metricas_do_responsavel(request.args["responsavel"])
    return jsonify(resposta)


@bp.route("/api/contatos/painel", methods=["GET"])
def painel_contatos():
    """Painel "Seus clientes sem contato" do Dashboard (usuário logado)."""
    _fechar_semana()
    # Mesmo nome do card antigo: o "responsável" do login (data-usuario-responsavel).
    eu = (request.args.get("responsavel") or "").strip()
    if not eu:
        return jsonify(ok=True, eu="", painel=None)
    return jsonify(ok=True, eu=eu, painel=contatos_sql.painel_do_responsavel(eu, ordem=_ordem_param()))


@bp.route("/api/contatos/urs-queda", methods=["GET"])
def urs_em_queda():
    """Painel "Seus clientes com queda de URs" do Dashboard."""
    eu = (request.args.get("responsavel") or "").strip()
    if not eu:
        return jsonify(ok=True, painel=None)
    return jsonify(ok=True, painel=contatos_sql.urs_em_queda_do_responsavel(eu))


def _ordem_param():
    return "urgencia" if request.args.get("ordem") == "urgencia" else "tempo"


@bp.route("/api/contatos/adiados", methods=["GET"])
def listar_adiados():
    return jsonify(ok=True, adiados=contatos_sql.listar_adiados(responsavel=request.args.get("responsavel") or None))


@bp.route("/api/clientes/<int:cliente_id>/adiamento", methods=["POST"])
def adiar_contato(cliente_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Seu perfil é só de visualização."), 403
    dados = request.get_json(silent=True) or {}
    try:
        adiamento = contatos_sql.adiar(cliente_id, session.get("app_usuario_id"), _usuario_atual_nome(),
                                       dados.get("ate"), dados.get("motivo"))
    except contatos_sql.ContatoErro as e:
        return _erro(e)
    return jsonify(ok=True, adiamento=adiamento)


@bp.route("/api/clientes/<int:cliente_id>/adiamento", methods=["DELETE"])
def cancelar_adiamento_contato(cliente_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Seu perfil é só de visualização."), 403
    return jsonify(ok=True, cancelado=contatos_sql.cancelar_adiamento(cliente_id))


@bp.route("/api/contatos/cobertura", methods=["GET"])
def cobertura_contatos():
    if not contatos_sql.pode_supervisionar(session.get("app_usuario_id"), session.get("app_usuario_perfil")):
        return jsonify(ok=False, error="Apenas supervisores e administradores."), 403
    semana = _data_param("semana")
    if semana is False:
        return jsonify(ok=False, error="Semana inválida (use AAAA-MM-DD)."), 400
    _fechar_semana()
    try:
        return jsonify(ok=True, **contatos_sql.cobertura(semana))
    except contatos_sql.ContatoErro as e:
        return _erro(e)


@bp.route("/api/contatos/config", methods=["GET"])
def ler_config_contatos():
    if not pode_area_config("config-contatos"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    return jsonify(ok=True, config=contatos_sql.ler_config())


@bp.route("/api/contatos/config", methods=["PUT"])
def salvar_config_contatos():
    if not pode_area_config("config-contatos"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    antes = contatos_sql.ler_config()
    try:
        depois = contatos_sql.salvar_config(request.get_json(silent=True) or {}, autor=_usuario_atual_nome())
    except contatos_sql.ContatoErro as e:
        return _erro(e)
    mudancas = diff_campos(antes, depois, {k: k for k in contatos_sql.CONFIG_PADRAO})
    if mudancas:
        registrar_acao(acao="editar", entidade_tipo="contato_config", entidade_id=0,
                       entidade_nome="Contatos ativos", titulo="Configuração de contatos ativos alterada",
                       mudancas=mudancas)
    return jsonify(ok=True, config=depois)
