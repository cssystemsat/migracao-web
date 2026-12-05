"""Filtros SQL compartilhados entre os módulos *_sql, num lugar neutro (sem
importar nenhum deles) pra não criar import circular — ex.: clientes_sql já
importa objetivos_sql, então objetivos_sql não pode importar clientes_sql."""
from sqlalchemy import select

from models import Cliente, ClienteChurn


def cliente_ativo(coluna_cliente_id=None):
    """Cliente sem churn registrado. Cliente cancelado não conta em lista,
    contagem, atraso nem dashboard de nenhuma área (decisões da usuária de
    2026-11-30 e 2026-12-05) — só na página de Churn e na própria Ficha.
    `coluna_cliente_id`: a coluna que aponta pro cliente quando a consulta
    não parte de Cliente (ex.: Migracao.cliente_id); padrão Cliente.id."""
    coluna = Cliente.id if coluna_cliente_id is None else coluna_cliente_id
    return coluna.not_in(select(ClienteChurn.cliente_id))


def ids_clientes_cancelados(sessao):
    """Ids dos clientes com churn — pra agregações que leem tudo e só precisam
    tirar o cancelado de uma parte da conta (ex.: atrasados/pendentes do
    Dashboard de Implantação, sem mexer no histórico de concluídos)."""
    return {cid for (cid,) in sessao.query(ClienteChurn.cliente_id)}
