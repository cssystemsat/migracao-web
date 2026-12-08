"""Evolução financeira: cliente_financeiro_mensal (boleto e valor mínimo por
cliente por mês, UNIQUE cliente+mês).

Só cria coisa nova (compatível com o código antigo). Sem dado inicial: o
histórico real começa no primeiro Sincronizar Planilha depois do deploy.

Revision ID: d2f6a8c4e1b7
Revises: b5d9e3a7c1f2
Create Date: 2026-12-08 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd2f6a8c4e1b7'
down_revision: Union[str, Sequence[str], None] = 'b5d9e3a7c1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'cliente_financeiro_mensal',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='CASCADE'), nullable=False),
        sa.Column('mes', sa.Date(), nullable=False),
        sa.Column('boleto', sa.Numeric(12, 2), nullable=True),
        sa.Column('minimo', sa.Numeric(12, 2), nullable=True),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('cliente_id', 'mes', name='uq_cliente_financeiro_mensal_cliente_mes'),
    )
    op.create_index('ix_cliente_financeiro_mensal_cliente_id', 'cliente_financeiro_mensal', ['cliente_id'])


def downgrade() -> None:
    op.drop_index('ix_cliente_financeiro_mensal_cliente_id', table_name='cliente_financeiro_mensal')
    op.drop_table('cliente_financeiro_mensal')
