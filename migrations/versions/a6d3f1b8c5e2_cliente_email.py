"""Cliente: e-mail (ficha cadastral; preenche os e-mails da aba Ações).

Só adiciona uma coluna texto com padrão "" (compatível com o código antigo).

Revision ID: a6d3f1b8c5e2
Revises: e7c2a9d4b6f1
Create Date: 2026-12-23 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a6d3f1b8c5e2'
down_revision: Union[str, Sequence[str], None] = 'e7c2a9d4b6f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('clientes', sa.Column('email', sa.String(), nullable=False, server_default=''))


def downgrade() -> None:
    with op.batch_alter_table('clientes') as batch:
        batch.drop_column('email')
