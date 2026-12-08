"""App Personalizado: kanban dos aplicativos personalizados vendidos (regras
em app_personalizado_sql.py; tela em frontend/src/telas/app-personalizado/).

Leitura liberada pra todo perfil; qualquer mudança barra o perfil de
visualização (_posso_operar). O histórico fica na própria tabela
app_kanban_movimentos (botão "Info") e, pra card ligado a um cliente, também
na Timeline da Ficha (cliente_eventos, setor CS) — sem auditoria geral.
"""
import io

import openpyxl
from flask import Blueprint, Response, jsonify, request, session

import app_personalizado_sql as app_sql
from rotas.comum import _posso_operar, _usuario_atual_nome

bp = Blueprint("app_personalizado", __name__, url_prefix="/api/app-personalizado")


def _erro(e):
    return jsonify(ok=False, error=str(e)), e.status


def _so_operador():
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode alterar o kanban — apenas consultar."), 403
    return None


def _usuario():
    return session.get("app_usuario_id"), _usuario_atual_nome()


@bp.route("", methods=["GET"])
def listar():
    return jsonify(ok=True, pode_editar=_posso_operar(), **app_sql.listar())


@bp.route("/clientes", methods=["GET"])
def clientes():
    return jsonify(ok=True, clientes=app_sql.clientes_do_cadastro())


@bp.route("/cards", methods=["POST"])
def criar():
    if (barrado := _so_operador()):
        return barrado
    dados = request.get_json(silent=True) or {}
    try:
        cliente_id = int(dados.get("cliente_id"))
    except (TypeError, ValueError):
        return jsonify(ok=False, error="Escolha uma empresa do cadastro."), 400
    try:
        inicio = app_sql._converter_edicao("start_date", dados.get("start_date"))
        card = app_sql.criar(cliente_id, *_usuario(), csm=dados.get("csm"), comercial=dados.get("comercial"),
                             start_date=inicio)
    except app_sql.AppErro as e:
        return _erro(e)
    return jsonify(ok=True, card=card)


@bp.route("/cards/<int:card_id>", methods=["PATCH"])
def editar(card_id):
    if (barrado := _so_operador()):
        return barrado
    try:
        cards = app_sql.editar(card_id, request.get_json(silent=True) or {}, _usuario_atual_nome())
    except app_sql.AppErro as e:
        return _erro(e)
    return jsonify(ok=True, cards=cards)


@bp.route("/cards/<int:card_id>/mover", methods=["POST"])
def mover(card_id):
    if (barrado := _so_operador()):
        return barrado
    para = (request.get_json(silent=True) or {}).get("stage")
    try:
        app_sql.mover(card_id, para, *_usuario())
    except app_sql.AppErro as e:
        return _erro(e)
    # Mover mexe em prioridade de outros cards e pode criar/apagar card:
    # devolve a lista toda, que é pequena.
    return jsonify(ok=True, **app_sql.listar())


@bp.route("/cards/<int:card_id>", methods=["DELETE"])
def excluir(card_id):
    if (barrado := _so_operador()):
        return barrado
    try:
        app_sql.excluir(card_id, _usuario_atual_nome())
    except app_sql.AppErro as e:
        return _erro(e)
    return jsonify(ok=True, **app_sql.listar())


@bp.route("/grupos/<int:grupo_id>/prioridade", methods=["POST"])
def prioridade(grupo_id):
    if (barrado := _so_operador()):
        return barrado
    try:
        valor = int((request.get_json(silent=True) or {}).get("prioridade") or 0)
        prioridades = app_sql.definir_prioridade(grupo_id, valor)
    except ValueError:
        return jsonify(ok=False, error="Prioridade inválida."), 400
    except app_sql.AppErro as e:
        return _erro(e)
    return jsonify(ok=True, prioridades=prioridades)


@bp.route("/grupos/<int:grupo_id>/movimentos", methods=["GET"])
def movimentos(grupo_id):
    return jsonify(ok=True, movimentos=app_sql.movimentos(grupo_id))


@bp.route("/grupos/<int:grupo_id>/dados", methods=["PUT"])
def salvar_dados(grupo_id):
    if (barrado := _so_operador()):
        return barrado
    try:
        dados = app_sql.salvar_dados(grupo_id, request.get_json(silent=True) or {}, _usuario_atual_nome())
    except app_sql.AppErro as e:
        return _erro(e)
    return jsonify(ok=True, dados=dados)


@bp.route("/exportar", methods=["GET"])
def exportar():
    """XLSX de uma coluna do kanban (?stage=), com todos os campos."""
    stage = request.args.get("stage", "")
    try:
        cabecalho, linhas = app_sql.linhas_exportacao(stage)
    except app_sql.AppErro as e:
        return _erro(e)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = app_sql.ETAPAS[stage][:31]
    ws.append(cabecalho)
    for linha in linhas:
        ws.append(linha)
    buffer = io.BytesIO()
    wb.save(buffer)
    return Response(
        buffer.getvalue(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="app-personalizado-{stage}.xlsx"'},
    )
