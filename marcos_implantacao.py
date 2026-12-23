"""Marcos da trilha de Implantação/Onboarding: ids, prazos e nomes — FONTE
ÚNICA (2026-12-08). Antes os prazos viviam só no front
(static/js/implantacao.js); agora o backend precisa deles (fator "marcos
atrasados" do Health Score, health_sql.py) e o front recebe estes mesmos
valores pelo template (dados-app.implantacaoMarcosRegras, rotas/paginas.py).

Sem dependência de Flask/Firestore: pode ser importado de qualquer módulo.
"""
from datetime import date, timedelta

IMPLANTACAO_MARCOS = ["marco-1", "marco-2", "marco-3", "marco-4", "marco-5"]

# Prazo de cada marco em dias corridos desde a data de entrada do cliente.
IMPLANTACAO_MARCO_PRAZOS = {"marco-1": 7, "marco-2": 21, "marco-3": 60, "marco-4": 120, "marco-5": 180}

# Nome, dono e dia de início de cada marco (Plano de Sucesso do Cliente — 180 dias).
IMPLANTACAO_MARCOS_INFO = {
    "marco-1": {"nome": "Setup e Ativação Rápida", "dono": "Implantação", "inicio": 1},
    "marco-2": {"nome": "Quick Win e Primeiro Valor Percebido", "dono": "Implantação", "inicio": 8},
    "marco-3": {"nome": "Adoção e Expansão Inicial", "dono": "Implantação", "inicio": 22},
    "marco-4": {"nome": "Consolidação e Otimização", "dono": "Onboarding", "inicio": 61},
    "marco-5": {"nome": "Maturação e Advocacia", "dono": "Onboarding", "inicio": 121},
}


def regras_para_o_front():
    return {"marcos": IMPLANTACAO_MARCOS, "prazos": IMPLANTACAO_MARCO_PRAZOS, "info": IMPLANTACAO_MARCOS_INFO}


def data_entrada_valida(texto):
    try:
        return date.fromisoformat(str(texto or "")[:10])
    except ValueError:
        return None


def cliente_usa_marcos(tem_implantacao, fase_entrada):
    """Mesma regra de clienteUsaMarcos (static/js/nucleo.js)."""
    return tem_implantacao is not False or fase_entrada == "onboarding"


def marcos_vencidos(data_entrada, marcos_concluidos, hoje):
    """Marcos não concluídos cujo prazo já passou (dias desde a entrada >
    prazo — mesma regra de marcoAtrasado no front). -> lista de dicts
    {marco, nome, vencimento (date)}, na ordem dos marcos. Sem data de
    entrada válida -> []."""
    entrada = data_entrada_valida(data_entrada)
    if not entrada:
        return []
    concluidos = set(marcos_concluidos or [])
    vencidos = []
    for marco in IMPLANTACAO_MARCOS:
        if marco in concluidos:
            continue
        prazo = IMPLANTACAO_MARCO_PRAZOS[marco]
        if (hoje - entrada).days > prazo:
            vencidos.append({"marco": marco, "nome": IMPLANTACAO_MARCOS_INFO[marco]["nome"],
                             "vencimento": entrada + timedelta(days=prazo)})
    return vencidos
