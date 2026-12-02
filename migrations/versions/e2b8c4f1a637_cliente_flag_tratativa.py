"""cliente: tratativa da flag (status, problema, prazo)

Revision ID: e2b8c4f1a637
Revises: d7a3b9e1f524
Create Date: 2026-12-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e2b8c4f1a637'
down_revision: Union[str, Sequence[str], None] = 'd7a3b9e1f524'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('clientes', sa.Column('flag_status', sa.String(), nullable=False, server_default=''))
    op.add_column('clientes', sa.Column('flag_problema', sa.Text(), nullable=False, server_default=''))
    op.add_column('clientes', sa.Column('flag_prazo', sa.String(), nullable=False, server_default=''))


def downgrade() -> None:
    op.drop_column('clientes', 'flag_prazo')
    op.drop_column('clientes', 'flag_problema')
    op.drop_column('clientes', 'flag_status')
