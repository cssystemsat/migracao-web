"""Dashboard inicial e Dashboard de Implantação.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
from datetime import datetime

from flask import Blueprint, jsonify, request

import clientes_sql
import dashboard_implantacao_sql
import impedimentos_sql
import indicadores_dashboard
import migracoes_sql
import objetivos_sql

from rotas.comum import (
    _cache_api_obter, ESTAGIO_CLIENTE_PADRAO, ESTAGIOS_CLIENTE, IMPLANTACAO_ETAPA_PADRAO,
    IMPLANTACAO_ETAPAS, MIGRACAO_ETAPA_PADRAO, MIGRACAO_ETAPAS, STATUS_MIGRACAO_PADRAO,
    STATUS_VEICULO_VALIDOS,
)

bp = Blueprint("dashboard", __name__)


# --- MIGRAÇÃO COMO TENTATIVA DO CLIENTE (clientes/<id>/migracoes/<migracao_id>) ---
# Cada tentativa tem início/fim/status/motivo — é o que falta hoje pra rastrear
# migração cancelada ou incompleta (o motivo em si ainda não tem tela pra
# preencher; o campo já existe pronto pra quando essa tela for construída).
STATUS_MIGRACAO_VALIDOS = ["em_andamento", "concluida", "cancelada", "incompleta"]


STATUS_VEICULO_PADRAO = "Aguardando"


@bp.route("/api/dashboard")
def dashboard_indicadores():
    # Dashboard é a tela inicial: o resultado fica 5 min em cache (ver
    # _cache_api_obter). Sem isso, cada abertura refazia as contagens.
    return jsonify(**_cache_api_obter("dashboard", _carregar_dashboard, ttl=300))


@bp.route("/api/dashboard/indicadores")
def dashboard_cards_indicadores():
    """Os seis cards do Dashboard inicial (indicadores_dashboard)."""
    return jsonify(**_cache_api_obter("dashboard_indicadores", indicadores_dashboard.calcular_indicadores, ttl=300))


@bp.route("/api/dashboard-ongoing")
def dashboard_ongoing_indicadores():
    """Cards do Dashboard de Ongoing (indicadores_dashboard, só a fase Ongoing)."""
    return jsonify(**_cache_api_obter("dashboard_ongoing", indicadores_dashboard.calcular_indicadores_ongoing, ttl=300))


def _carregar_dashboard():
    # Implantação (Postgres, tabela clientes) — contagem direto no banco.
    # Antes lia a coleção Firestore legada (IMPLANTACAO_CLIENTES_COLLECTION),
    # que parou de receber cliente novo desde a virada pra Postgres e ficava
    # com número parado/errado.
    total_implantacao, implantacao_ativos = clientes_sql.contar_clientes_implantacao()

    # Migração (modelo unificado, Postgres) — mesma métrica de antes
    # (total de tentativas rastreadas vs. quantas já concluíram todas as
    # etapas), só que agora só sobre o Postgres (a coleção legada
    # "migracao_clientes" foi descontinuada).
    por_etapa_migracao, total_clientes = migracoes_sql.contar_por_etapa(MIGRACAO_ETAPAS, MIGRACAO_ETAPA_PADRAO)
    migracao_ativos = total_clientes - por_etapa_migracao.get("concluido", 0)

    por_status, total_veiculos = migracoes_sql.contar_veiculos_por_status(STATUS_VEICULO_VALIDOS, STATUS_VEICULO_PADRAO)

    por_estagio, _ = clientes_sql.contar_por_estagio(ESTAGIOS_CLIENTE, ESTAGIO_CLIENTE_PADRAO)
    migracoes_por_status, _ = migracoes_sql.contar_por_status(STATUS_MIGRACAO_VALIDOS, STATUS_MIGRACAO_PADRAO)
    migracoes_em_andamento = migracoes_por_status["em_andamento"]

    return dict(
        ok=True,
        total_clientes=total_clientes,
        total_veiculos=total_veiculos,
        por_status=por_status,
        total_implantacao=total_implantacao,
        implantacao_ativos=implantacao_ativos,
        migracao_ativos=migracao_ativos,
        por_estagio=por_estagio,
        migracoes_em_andamento=migracoes_em_andamento,
    )


def _periodo_dashboard_implantacao():
    """Lê ?de=AAAA-MM-DD&ate=AAAA-MM-DD da querystring — o front monta esse
    par a partir do seletor de período (mês/trimestre/ano/custom); aqui só
    valida o formato. Sem os dois, o dashboard mostra tudo (sem filtro)."""
    def _parse(valor):
        valor = (valor or "").strip()
        if not valor:
            return None
        try:
            return datetime.strptime(valor, "%Y-%m-%d").date()
        except ValueError:
            return None
    return _parse(request.args.get("de")), _parse(request.args.get("ate"))


@bp.route("/api/dashboard-implantacao")
def dashboard_implantacao_indicadores():
    data_de, data_ate = _periodo_dashboard_implantacao()
    # Cache só pra consulta sem período (a mais comum, abertura da tela) —
    # igual racional do /api/dashboard, mas period-aware não vale a pena
    # cachear (chave explodiria em combinações). Qualquer escrita em /api/ já
    # invalida o cache de qualquer forma (ver _cache_api_invalidar).
    if data_de is None and data_ate is None:
        return jsonify(**_cache_api_obter("dashboard_implantacao", _carregar_dashboard_implantacao, ttl=300))
    return jsonify(**_carregar_dashboard_implantacao(data_de, data_ate))


@bp.route("/api/dashboard-implantacao/hoje")
def dashboard_implantacao_hoje():
    """Clientes em implantação agora, com a situação de cada um (sem período)."""
    return jsonify(ok=True, **_cache_api_obter(
        "dashboard_implantacao_hoje", dashboard_implantacao_sql.retrato_hoje, ttl=300))


@bp.route("/api/dashboard-implantacao/resultados")
def dashboard_implantacao_resultados():
    """Resultados dos últimos ?dias=30|90|365 (padrão 90), corridos até hoje."""
    janelas = {str(d): d for d in dashboard_implantacao_sql.JANELAS_DIAS}
    dias = janelas.get(request.args.get("dias", str(dashboard_implantacao_sql.JANELA_PADRAO)).strip())
    if dias is None:
        return jsonify(ok=False, error=f"Período inválido: use {', '.join(janelas)} dias."), 400
    return jsonify(ok=True, **_cache_api_obter(
        f"dashboard_implantacao_resultados_{dias}", lambda: dashboard_implantacao_sql.resultados(dias), ttl=300))


@bp.route("/api/dashboard-implantacao/impedimentos")
def dashboard_implantacao_impedimentos_filtrados():
    """Drill-down dos blocos "Por responsabilidade"/"Maiores categorias" de
    Impedimentos e gargalos: clicar abre a lista de registros que batem."""
    responsabilidade = (request.args.get("responsabilidade") or "").strip() or None
    categoria = (request.args.get("categoria") or "").strip() or None
    if responsabilidade and responsabilidade not in impedimentos_sql.RESPONSABILIDADES:
        return jsonify(ok=False, error="Responsabilidade inválida."), 400
    return jsonify(ok=True, impedimentos=impedimentos_sql.listar_por_filtro(responsabilidade, categoria))


@bp.route("/api/dashboard-implantacao/objetivos-atrasados")
def dashboard_implantacao_objetivos_atrasados():
    return jsonify(ok=True, objetivos=objetivos_sql.listar_objetivos_atrasados())


@bp.route("/api/dashboard-implantacao/sem-objetivo")
def dashboard_implantacao_sem_objetivo():
    return jsonify(ok=True, clientes=objetivos_sql.listar_clientes_sem_objetivo_especifico())


@bp.route("/api/dashboard-implantacao/concluidos-por-objetivos")
def dashboard_implantacao_concluidos_por_objetivos():
    data_de, data_ate = _periodo_dashboard_implantacao()
    return jsonify(ok=True, clientes=objetivos_sql.listar_clientes_concluidos_por_objetivos(data_de, data_ate))


@bp.route("/api/dashboard-implantacao/objetivo-clientes")
def dashboard_implantacao_objetivo_clientes():
    """Drill-down do ranking "objetivos mais recorrentes"/"maior tempo":
    clicar num objetivo abre a lista de clientes que o usam."""
    nome = (request.args.get("nome") or "").strip()
    if not nome:
        return jsonify(ok=False, error="Informe o nome do objetivo."), 400
    return jsonify(ok=True, clientes=objetivos_sql.clientes_por_objetivo_nome(nome))


def _carregar_dashboard_implantacao(data_de=None, data_ate=None):
    total_implantacao, implantacao_ativos = clientes_sql.contar_clientes_implantacao()
    por_etapa, _ = clientes_sql.contar_por_etapa_implantacao(IMPLANTACAO_ETAPAS, IMPLANTACAO_ETAPA_PADRAO)
    clientes_atrasados = clientes_sql.listar_clientes_implantacao_atrasados()
    implantacoes_iniciadas_periodo = clientes_sql.contar_clientes_implantacao_iniciados(data_de, data_ate)
    tempo_medio_dias, tempo_medio_amostra = clientes_sql.tempo_medio_implantacao()
    objetivos = objetivos_sql.estatisticas_dashboard_implantacao(data_de, data_ate)
    impedimentos = impedimentos_sql.estatisticas_dashboard_impedimentos()
    ativacao = objetivos_sql.estatisticas_dashboard_ativacao()

    return dict(
        ok=True,
        periodo_de=data_de.isoformat() if data_de else None,
        periodo_ate=data_ate.isoformat() if data_ate else None,
        total_implantacao=total_implantacao,
        implantacao_ativos=implantacao_ativos,
        # "Implantações concluídas" pelo switch "Implantado" (regra oficial
        # de todo o sistema desde 2026-12-01, ver Cliente.implantado) — não confundir com
        # implantacoes_concluidas_por_objetivos (métrica nova, só deste
        # dashboard, calculada em objetivos_sql.estatisticas_dashboard_implantacao).
        implantacao_concluidos=total_implantacao - implantacao_ativos,
        implantacoes_iniciadas_periodo=implantacoes_iniciadas_periodo,
        tempo_medio_implantacao_dias=tempo_medio_dias,
        tempo_medio_implantacao_amostra=tempo_medio_amostra,
        por_etapa=por_etapa,
        clientes_atrasados=clientes_atrasados,
        **objetivos,
        impedimentos=impedimentos,
        ativacao=ativacao,
    )
