"""marca edição de acontecimento (editado_em / editado_por)

Revision ID: c6f2a8d4e913
Revises: b3e9f4a1c7d2
Create Date: 2026-12-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c6f2a8d4e913'
down_revision: Union[str, Sequence[str], None] = 'b3e9f4a1c7d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('cliente_eventos', sa.Column('editado_em', sa.DateTime(timezone=True), nullable=True))
    op.add_column('cliente_eventos', sa.Column('editado_por', sa.String(), nullable=False, server_default=''))


def downgrade() -> None:
    op.drop_column('cliente_eventos', 'editado_por')
    op.drop_column('cliente_eventos', 'editado_em')
