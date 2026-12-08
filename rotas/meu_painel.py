"""Meu painel (2026-12-08) — tela inicial do usuário logado. Regras da fila
em meu_painel_sql.py."""
from flask import Blueprint, jsonify, session

import meu_painel_sql
from rotas.comum import _usuario_atual_nome

bp = Blueprint("meu_painel", __name__)


@bp.route("/api/meu-painel/fila", methods=["GET"])
def fila_fazer_hoje():
    usuario = {
        "id": session.get("app_usuario_id"),
        "nome": _usuario_atual_nome(),
        "perfil": session.get("app_usuario_perfil"),
    }
    nome = usuario["nome"] or session.get("app_usuario_nome", "")
    return jsonify(ok=True, itens=meu_painel_sql.fila_fazer_hoje(usuario),
                   primeiro_nome=(nome.split() or [""])[0],
                   hoje=meu_painel_sql.hoje_local().isoformat())
