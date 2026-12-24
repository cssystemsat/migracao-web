"""Meus templates (aba Ações da Ficha): templates pessoais de e-mail e
WhatsApp. Regras em mensagem_templates_sql.py. O dono é sempre o usuário da
sessão; `usuario_id` no corpo é ignorado. Perfil de visualização não usa."""
from flask import Blueprint, jsonify, request, session

import mensagem_templates_sql as templates_sql
from rotas.comum import _posso_operar

bp = Blueprint("mensagem_templates", __name__, url_prefix="/api/mensagem-templates")


@bp.before_request
def _so_operador():
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não usa templates de mensagem."), 403
    return None


@bp.errorhandler(templates_sql.TemplateErro)
def _erro(e):
    return jsonify(ok=False, error=str(e)), e.status


def _dono():
    return session["app_usuario_id"]


def _dados():
    dados = request.get_json(silent=True)
    return dados if isinstance(dados, dict) else {}


@bp.route("", methods=["GET"])
def listar():
    return jsonify(ok=True, templates=templates_sql.listar(_dono()))


@bp.route("", methods=["POST"])
def criar():
    return jsonify(ok=True, template=templates_sql.criar(_dono(), _dados())), 201


@bp.route("/<int:template_id>", methods=["PUT"])
def editar(template_id):
    return jsonify(ok=True, template=templates_sql.editar(_dono(), template_id, _dados()))


@bp.route("/<int:template_id>", methods=["DELETE"])
def excluir(template_id):
    templates_sql.excluir(_dono(), template_id)
    return jsonify(ok=True)
