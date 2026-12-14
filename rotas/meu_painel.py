"""Meu painel (2026-12-08) — tela inicial do usuário logado. Regras da fila
em meu_painel_sql.py."""
from flask import Blueprint, jsonify, session

import health_sql
import meu_painel_sql
import radar_sql
from rotas.comum import _usuario_atual_nome
from rotas.evolucao import _contador_de_chamados

bp = Blueprint("meu_painel", __name__)


def _usuario_logado():
    return {
        "id": session.get("app_usuario_id"),
        "nome": _usuario_atual_nome(),
        "perfil": session.get("app_usuario_perfil"),
    }


@bp.route("/api/meu-painel/fila", methods=["GET"])
def fila_fazer_hoje():
    usuario = _usuario_logado()
    nome = usuario["nome"] or session.get("app_usuario_nome", "")
    # Avisos do Radar perdidos pelo webhook: recupera em segundo plano
    # (no máximo a cada 15 min, ver radar_sql).
    radar_sql.disparar_recuperacao_em_segundo_plano()
    return jsonify(ok=True, itens=meu_painel_sql.fila_fazer_hoje(usuario),
                   primeiro_nome=(nome.split() or [""])[0],
                   hoje=meu_painel_sql.hoje_local().isoformat())


@bp.route("/api/meu-painel/carteira", methods=["GET"])
def minha_carteira():
    """Minha carteira (2026-12-14): uma linha por cliente com os sinais já
    calculados (meu_painel_sql.carteira). Dispara a rotina diária do Health
    antes (como a rota de health da Ficha), para o score não ficar velho."""
    health_sql.disparar_rotina_diaria_se_preciso(contar=_contador_de_chamados())
    usuario = _usuario_logado()
    nome = usuario["nome"] or session.get("app_usuario_nome", "")
    return jsonify(ok=True, primeiro_nome=(nome.split() or [""])[0], **meu_painel_sql.carteira(usuario))


@bp.route("/api/meu-painel/health", methods=["GET"])
def health_da_carteira():
    """Painel "Health Score da sua carteira". Dispara a rotina diária (como a
    rota de health da Ficha) para o número não ficar velho; a leitura em si
    não grava nada."""
    health_sql.disparar_rotina_diaria_se_preciso(contar=_contador_de_chamados())
    return jsonify(ok=True, **health_sql.health_da_carteira(_usuario_logado()))
