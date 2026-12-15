"""Etapas (colunas) do Kanban de Migração — fonte única (2026-12-14).

A movimentação é manual: o time arrasta o card de uma coluna pra outra, e
cada mudança vira um acontecimento na Timeline do cliente (setor Migração).
"Paralisada" exige o motivo, que também vai pra Timeline.

As etapas antigas (antes de 2026-12-14) não são regravadas no banco: quem
ainda tiver uma delas é LIDO na coluna equivalente (ver `etapa_atual`), e o
Histórico de migrações encerradas continua mostrando o rótulo antigo.
"""

MIGRACAO_ETAPAS = ["analise", "aguardando_comandos", "comando_enviado", "conferencia", "paralisada"]
MIGRACAO_ETAPA_PADRAO = "analise"
MIGRACAO_ETAPA_PARALISADA = "paralisada"

MIGRACAO_ETAPA_ROTULOS = {
    "analise": "Análise / Coleta de Dados",
    "aguardando_comandos": "Aguardando envio de Comandos",
    "comando_enviado": "Comando enviado",
    "conferencia": "Conferência e Reenvio",
    "paralisada": "Paralisada",
}

# Etapas de antes de 2026-12-14 → coluna nova equivalente.
MIGRACAO_ETAPAS_ANTIGAS = {
    "importacao": "aguardando_comandos",
    "comandos": "comando_enviado",
    "concluido": "conferencia",
}
MIGRACAO_ETAPA_ROTULOS_ANTIGOS = {
    "importacao": "Importação",
    "comandos": "Envio de Comandos",
    "concluido": "Validação / Concluído",
}


def etapa_atual(etapa):
    """Etapa gravada → coluna do Kanban (etapas antigas e vazio incluídos)."""
    etapa = (etapa or "").strip()
    if etapa in MIGRACAO_ETAPAS:
        return etapa
    return MIGRACAO_ETAPAS_ANTIGAS.get(etapa, MIGRACAO_ETAPA_PADRAO)


def rotulo_etapa(etapa):
    return MIGRACAO_ETAPA_ROTULOS.get(etapa) or MIGRACAO_ETAPA_ROTULOS_ANTIGOS.get(etapa) or etapa or "—"
