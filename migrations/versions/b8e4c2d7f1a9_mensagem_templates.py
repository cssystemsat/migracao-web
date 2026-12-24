"""Templates pessoais de mensagem (aba Ações da Ficha, "Meus templates").

Só cria uma tabela nova (compatível com o código antigo).

Revision ID: b8e4c2d7f1a9
Revises: a6d3f1b8c5e2
Create Date: 2026-12-23 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b8e4c2d7f1a9'
down_revision: Union[str, Sequence[str], None] = 'a6d3f1b8c5e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'mensagem_templates',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('usuario_id', sa.String(), sa.ForeignKey('usuarios.id', ondelete='CASCADE'), nullable=False),
        sa.Column('nome', sa.String(), nullable=False),
        sa.Column('canal', sa.String(), nullable=False),
        sa.Column('assunto', sa.String(), nullable=False, server_default=''),
        sa.Column('corpo', sa.Text(), nullable=False),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_mensagem_templates_usuario_id', 'mensagem_templates', ['usuario_id'])


def downgrade() -> None:
    op.drop_table('mensagem_templates')
