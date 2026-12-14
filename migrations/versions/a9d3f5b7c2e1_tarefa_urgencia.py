"""tarefas: coluna urgencia (normal/alta/urgente) (2026-12-14)

Urgência em 3 níveis em vez de escala numérica (ver HISTORICO_DECISOES).
Coluna nova NOT NULL com server_default 'normal': as tarefas existentes
ficam 'normal'. Só adiciona (nada é alterado nem apagado).

Ordem: aplicar ANTES do código novo subir. O código antigo ignora a coluna;
o novo sem ela quebra toda leitura de tarefa.

Revision ID: a9d3f5b7c2e1
Revises: c4e8a2d6f1b3
Create Date: 2026-12-14 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a9d3f5b7c2e1'
down_revision: Union[str, Sequence[str], None] = 'c4e8a2d6f1b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('tarefas', sa.Column('urgencia', sa.String(), nullable=False, server_default='normal'))
    op.create_index('ix_tarefas_urgencia', 'tarefas', ['urgencia'])


def downgrade() -> None:
    op.drop_index('ix_tarefas_urgencia', table_name='tarefas')
    op.drop_column('tarefas', 'urgencia')
