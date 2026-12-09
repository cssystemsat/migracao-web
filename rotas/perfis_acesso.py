"""Templates de perfil de acesso por aba (Configurações → Templates → Perfis
de acesso). Só admin. Regras em permissoes.py; persistência em
perfis_acesso_sql.py."""
from flask import Blueprint, jsonify, request

import perfis_acesso_sql
import permissoes
from rotas.comum import AREAS_USUARIO, _sou_admin

bp = Blueprint("perfis_acesso", __name__)

_SO_ADMIN = "Apenas administradores podem gerenciar perfis de acesso."


def _ler_payload():
    data = request.get_json(force=True, silent=True) or {}
    return (data.get("nome"), data.get("descricao"), data.get("area"), data.get("permissoes"))


@bp.route("/api/perfis-acesso", methods=["GET"])
def listar_perfis_acesso():
    if not _sou_admin():
        return jsonify(ok=False, error=_SO_ADMIN), 403
    return jsonify(ok=True, catalogo=permissoes.catalogo_para_o_front(),
                   areas=AREAS_USUARIO, templates=perfis_acesso_sql.listar())


@bp.route("/api/perfis-acesso", methods=["POST"])
def criar_perfil_acesso():
    if not _sou_admin():
        return jsonify(ok=False, error=_SO_ADMIN), 403
    nome, descricao, area, perms = _ler_payload()
    try:
        novo = perfis_acesso_sql.criar(nome, descricao, area, perms, AREAS_USUARIO)
    except perfis_acesso_sql.PerfilAcessoInvalido as e:
        return jsonify(ok=False, error=str(e)), 400
    return jsonify(ok=True, template=novo)


@bp.route("/api/perfis-acesso/<int:perfil_id>", methods=["PUT"])
def editar_perfil_acesso(perfil_id):
    if not _sou_admin():
        return jsonify(ok=False, error=_SO_ADMIN), 403
    nome, descricao, area, perms = _ler_payload()
    try:
        salvo = perfis_acesso_sql.editar(perfil_id, nome, descricao, area, perms, AREAS_USUARIO)
    except perfis_acesso_sql.PerfilAcessoInvalido as e:
        return jsonify(ok=False, error=str(e)), 400
    if salvo is None:
        return jsonify(ok=False, error="Template não encontrado."), 404
    return jsonify(ok=True, template=salvo)


@bp.route("/api/perfis-acesso/<int:perfil_id>", methods=["DELETE"])
def excluir_perfil_acesso(perfil_id):
    if not _sou_admin():
        return jsonify(ok=False, error=_SO_ADMIN), 403
    excluido, usuarios = perfis_acesso_sql.excluir(perfil_id)
    if excluido is None:
        return jsonify(ok=False, error="Template não encontrado."), 404
    if not excluido:
        return jsonify(
            ok=False, usuarios=usuarios,
            error=f"Este template está ligado a {len(usuarios)} usuário(s). Troque o template deles antes de excluir.",
        ), 409
    return jsonify(ok=True)
