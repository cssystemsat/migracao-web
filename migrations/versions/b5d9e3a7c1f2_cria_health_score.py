"""Health Score calculado pelo sistema: cliente_health_registro (1 por
cliente por dia e origem), health_config (faixas/descontos/metas, chave ->
valor), cliente_chamados_contagem (última contagem de chamados abertos do
SSX Desk) e a coluna clientes.valor_unitario_ur.

Só cria coisa nova (compatível com o código antigo). Sem dado inicial: os
padrões da configuração ficam no código (health_sql.CONFIG_PADRAO) até
alguém salvar em Configurações.

Revision ID: b5d9e3a7c1f2
Revises: f4a2b8c6d1e3
Create Date: 2026-12-08 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b5d9e3a7c1f2'
down_revision: Union[str, Sequence[str], None] = 'f4a2b8c6d1e3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('clientes', sa.Column('valor_unitario_ur', sa.Numeric(12, 2), nullable=True))

    op.create_table(
        'cliente_health_registro',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='CASCADE'), nullable=False),
        sa.Column('data', sa.Date(), nullable=False),
        sa.Column('score', sa.Integer(), nullable=False),
        sa.Column('origem', sa.String(), nullable=False, server_default='sistema'),
        sa.Column('fase', sa.String(), nullable=False, server_default=''),
        sa.Column('fatores', sa.JSON(), nullable=False),
        sa.Column('calculado_em', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('cliente_id', 'data', 'origem', name='uq_cliente_health_registro_cliente_data_origem'),
        sa.CheckConstraint("origem IN ('sistema', 'planilha')", name='ck_cliente_health_registro_origem'),
    )
    op.create_index('ix_cliente_health_registro_cliente_id', 'cliente_health_registro', ['cliente_id'])

    op.create_table(
        'health_config',
        sa.Column('chave', sa.String(), primary_key=True),
        sa.Column('valor', sa.Numeric(10, 2), nullable=True),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('atualizado_por', sa.String(), nullable=False, server_default=''),
    )

    op.create_table(
        'cliente_chamados_contagem',
        sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('abertos', sa.Integer(), nullable=False),
        sa.Column('contado_em', sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('cliente_chamados_contagem')
    op.drop_table('health_config')
    op.drop_index('ix_cliente_health_registro_cliente_id', table_name='cliente_health_registro')
    op.drop_table('cliente_health_registro')
    with op.batch_alter_table('clientes') as batch:
        batch.drop_column('valor_unitario_ur')
