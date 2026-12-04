"""cria cliente_projetos e cliente_projeto_etapas

Projetos do cliente (N por cliente, vários ativos ao mesmo tempo) e suas
etapas de acompanhamento. Tabelas novas e vazias — não mexe em dado
existente; o código antigo simplesmente não as usa.

Revision ID: b7e3d1f9a2c4
Revises: d9f4b2e7a1c3
Create Date: 2026-12-04 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b7e3d1f9a2c4'
down_revision: Union[str, Sequence[str], None] = 'd9f4b2e7a1c3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'cliente_projetos',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('cliente_id', sa.Integer(), nullable=False),
        sa.Column('titulo', sa.String(), nullable=False),
        sa.Column('status', sa.String(), nullable=False, server_default='planejado'),
        sa.Column('qtd_placas', sa.Integer(), nullable=True),
        sa.Column('hardware', sa.String(), nullable=False, server_default=''),
        sa.Column('prazo', sa.String(), nullable=False, server_default=''),
        sa.Column('o_que_falta', sa.Text(), nullable=False, server_default=''),
        sa.Column('motivo_parado', sa.Text(), nullable=False, server_default=''),
        sa.Column('anotacoes', sa.Text(), nullable=False, server_default=''),
        sa.Column('data_inicio', sa.String(), nullable=False, server_default=''),
        sa.Column('data_fim', sa.String(), nullable=False, server_default=''),
        sa.Column('criado_por_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('criado_em', sa.String(), nullable=False, server_default=''),
        sa.Column('atualizado_em', sa.String(), nullable=False, server_default=''),
        sa.Column('atualizado_por_nome', sa.String(), nullable=False, server_default=''),
        sa.ForeignKeyConstraint(['cliente_id'], ['clientes.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_cliente_projetos_cliente_id', 'cliente_projetos', ['cliente_id'])

    op.create_table(
        'cliente_projeto_etapas',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('projeto_id', sa.Integer(), nullable=False),
        sa.Column('nome', sa.String(), nullable=False),
        sa.Column('estado', sa.String(), nullable=False, server_default='pendente'),
        sa.Column('data', sa.String(), nullable=False, server_default=''),
        sa.Column('observacao', sa.Text(), nullable=False, server_default=''),
        sa.Column('ordem', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('concluida_em', sa.String(), nullable=False, server_default=''),
        sa.ForeignKeyConstraint(['projeto_id'], ['cliente_projetos.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_cliente_projeto_etapas_projeto_id', 'cliente_projeto_etapas', ['projeto_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_cliente_projeto_etapas_projeto_id', table_name='cliente_projeto_etapas')
    op.drop_table('cliente_projeto_etapas')
    op.drop_index('ix_cliente_projetos_cliente_id', table_name='cliente_projetos')
    op.drop_table('cliente_projetos')
