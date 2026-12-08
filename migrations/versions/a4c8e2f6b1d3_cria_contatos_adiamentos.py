"""Contatos ativos: tabela contatos_adiamentos ("Adiar" cliente da fila).

Só cria coisa nova (compatível com o código antigo). Os pesos da nota de
urgência ficam em contato_config (chave/valor) e usam o valor padrão do
código até alguém salvar — sem linha nova aqui.

Revision ID: a4c8e2f6b1d3
Revises: e3b7c1d9a5f2
Create Date: 2026-12-08 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a4c8e2f6b1d3'
down_revision: Union[str, Sequence[str], None] = 'e3b7c1d9a5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'contatos_adiamentos',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='CASCADE'), nullable=False),
        sa.Column('usuario_id', sa.String(), sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True),
        sa.Column('usuario_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('ate', sa.Date(), nullable=False),
        sa.Column('motivo', sa.Text(), nullable=False),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('cancelado_em', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index('ix_contatos_adiamentos_cliente_ativo', 'contatos_adiamentos', ['cliente_id', 'cancelado_em'])


def downgrade() -> None:
    op.drop_index('ix_contatos_adiamentos_cliente_ativo', table_name='contatos_adiamentos')
    op.drop_table('contatos_adiamentos')
