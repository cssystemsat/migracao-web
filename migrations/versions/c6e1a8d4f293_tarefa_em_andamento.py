"""tarefa: status em andamento (Quadro de tarefas)

Revision ID: c6e1a8d4f293
Revises: b4d9f2a7c815
Create Date: 2026-12-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c6e1a8d4f293'
down_revision: Union[str, Sequence[str], None] = 'b4d9f2a7c815'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('tarefas', sa.Column('em_andamento', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column('tarefas', 'em_andamento')
