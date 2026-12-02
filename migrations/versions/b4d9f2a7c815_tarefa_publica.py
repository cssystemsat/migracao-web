"""tarefa: visibilidade pública/privada (Quadro de tarefas)

Revision ID: b4d9f2a7c815
Revises: e2b8c4f1a637
Create Date: 2026-12-02 00:00:00.000000

Tarefas existentes ficam privadas (server_default false) — decisão da
usuária: nada do que já existe passa a aparecer no Quadro de tarefas.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b4d9f2a7c815'
down_revision: Union[str, Sequence[str], None] = 'e2b8c4f1a637'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('tarefas', sa.Column('publica', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_index('ix_tarefas_publica', 'tarefas', ['publica'])


def downgrade() -> None:
    op.drop_index('ix_tarefas_publica', table_name='tarefas')
    op.drop_column('tarefas', 'publica')
