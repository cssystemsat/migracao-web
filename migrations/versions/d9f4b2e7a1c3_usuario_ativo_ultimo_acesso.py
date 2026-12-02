"""usuario: ativo + ultimo_acesso (controle de usuários ativos / online)

Revision ID: d9f4b2e7a1c3
Revises: c6e1a8d4f293
Create Date: 2026-12-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd9f4b2e7a1c3'
down_revision: Union[str, Sequence[str], None] = 'c6e1a8d4f293'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('usuarios', sa.Column('ativo', sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column('usuarios', sa.Column('ultimo_acesso', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('usuarios', 'ultimo_acesso')
    op.drop_column('usuarios', 'ativo')
