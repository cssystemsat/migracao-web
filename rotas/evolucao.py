"""Seção "Evolução" da Visão Geral da Ficha e Health Score: um endpoint de
leitura por gráfico, para cada um carregar sozinho (um falhar não derruba os
outros), mais o score do dia e a configuração (Configurações > Health Score)."""
from flask import Blueprint, jsonify, request

import clientes_sql
import financeiro_sql
import health_sql
import ssxdesk_api
import urs_sql
from auditoria import diff_campos, registrar_acao
from rotas.comum import _usuario_atual_nome
from rotas.urs import periodo_urs_da_requisicao
from permissoes import pode_area_config

bp = Blueprint("evolucao", __name__)


def _cliente_existe(cliente_id):
    return clientes_sql.buscar_cliente_por_id(cliente_id) is not None


def _nao_encontrado():
    return jsonify(ok=False, error="Cliente não encontrado."), 404


@bp.route("/api/clientes/<int:cliente_id>/evolucao/urs", methods=["GET"])
def evolucao_urs(cliente_id):
    if not _cliente_existe(cliente_id):
        return _nao_encontrado()
    return jsonify(ok=True, **urs_sql.evolucao_urs(cliente_id, dias=periodo_urs_da_requisicao()))


@bp.route("/api/clientes/<int:cliente_id>/evolucao/financeiro", methods=["GET"])
def evolucao_financeiro(cliente_id):
    if not _cliente_existe(cliente_id):
        return _nao_encontrado()
    return jsonify(ok=True, **financeiro_sql.evolucao_financeira(cliente_id))


# --- Health Score -------------------------------------------------------------

def contar_chamados_abertos(cliente):
    """Contagem para a rotina diária (mesma busca de GET .../chamados)."""
    chamados = ssxdesk_api.listar_chamados_por_idcentral(cliente.get("codigo_idcentral") or cliente["idcentral"])
    return len(ssxdesk_api.separar_abertos_e_concluidos(chamados)[0])


def _contador_de_chamados():
    """None quando a chave do SSX Desk não está configurada (servidor local):
    a rotina só recalcula os scores."""
    return contar_chamados_abertos if ssxdesk_api._API_KEY else None


@bp.route("/api/clientes/<int:cliente_id>/health", methods=["GET"])
def health_cliente(cliente_id):
    """Score do dia para o destaque da Visão Geral. Recalcula e grava o
    registro de hoje (abrir a Ficha também conta como recálculo) e dispara a
    rotina diária se ela ainda não rodou hoje."""
    health_sql.disparar_rotina_diaria_se_preciso(contar=_contador_de_chamados())
    resultado = health_sql.registrar_health(cliente_id)
    if resultado is None:
        return _nao_encontrado()
    cfg = health_sql.ler_config()
    return jsonify(
        ok=True, **resultado, cor=health_sql.faixa_de_cor(resultado["score"], cfg),
        fase_rotulo=health_sql.ROTULO_FASE.get(resultado["fase"], resultado["fase"]),
        meta=health_sql.meta_da_fase(resultado["fase"], cfg),
    )


@bp.route("/api/clientes/<int:cliente_id>/evolucao/health", methods=["GET"])
def evolucao_health(cliente_id):
    if not _cliente_existe(cliente_id):
        return _nao_encontrado()
    return jsonify(ok=True, **health_sql.evolucao_health(cliente_id))


@bp.route("/api/health/config", methods=["GET"])
def ler_config_health():
    if not pode_area_config("config-health"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    return jsonify(ok=True, config=health_sql.ler_config())


@bp.route("/api/health/config", methods=["PUT"])
def salvar_config_health():
    if not pode_area_config("config-health"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    antes = health_sql.ler_config()
    try:
        depois = health_sql.salvar_config(request.get_json(silent=True) or {},
                                          autor=_usuario_atual_nome())
    except health_sql.HealthErro as e:
        return jsonify(ok=False, error=str(e)), 400
    mudancas = diff_campos(antes, depois, {k: k for k in health_sql.CONFIG_PADRAO})
    if mudancas:
        registrar_acao(acao="editar", entidade_tipo="health_config", entidade_id=0,
                       entidade_nome="Health Score", titulo="Configuração do Health Score alterada",
                       mudancas=mudancas)
    return jsonify(ok=True, config=depois)
