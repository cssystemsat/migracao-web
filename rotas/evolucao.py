"""Seção "Evolução" da Visão Geral da Ficha: um endpoint de leitura por
gráfico, para cada um carregar sozinho (um falhar não derruba os outros)."""
from flask import Blueprint, jsonify

import clientes_sql
import urs_sql
from rotas.urs import periodo_urs_da_requisicao

bp = Blueprint("evolucao", __name__)


@bp.route("/api/clientes/<int:cliente_id>/evolucao/urs", methods=["GET"])
def evolucao_urs(cliente_id):
    if not clientes_sql.buscar_cliente_por_id(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, **urs_sql.evolucao_urs(cliente_id, dias=periodo_urs_da_requisicao()))
