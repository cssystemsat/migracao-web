"""usuário: senha_provisoria (sugere trocar a senha no primeiro acesso)

Revision ID: d7a3b9e1f524
Revises: c6f2a8d4e913
Create Date: 2026-12-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd7a3b9e1f524'
down_revision: Union[str, Sequence[str], None] = 'c6f2a8d4e913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('usuarios', sa.Column('senha_provisoria', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column('usuarios', 'senha_provisoria')
