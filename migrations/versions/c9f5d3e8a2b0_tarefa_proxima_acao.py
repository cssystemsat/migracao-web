"""Próxima ação do cliente no Dashboard de Implantação.

`tarefas` ganha a marca `proxima_acao` e a ligação opcional ao impedimento ou
ao objetivo. Excluir um deles só limpa a ligação. Compatível com o código
antigo: as colunas têm padrão ou aceitam nulo.

Revision ID: c9f5d3e8a2b0
Revises: b8e4c2d7f1a9
Create Date: 2027-01-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c9f5d3e8a2b0'
down_revision: Union[str, Sequence[str], None] = 'b8e4c2d7f1a9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('tarefas') as batch:
        batch.add_column(sa.Column('proxima_acao', sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.add_column(sa.Column('impedimento_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('objetivo_id', sa.Integer(), nullable=True))
        batch.create_foreign_key('fk_tarefas_impedimento_id', 'cliente_objetivo_impedimentos',
                                 ['impedimento_id'], ['id'], ondelete='SET NULL')
        batch.create_foreign_key('fk_tarefas_objetivo_id', 'cliente_objetivos',
                                 ['objetivo_id'], ['id'], ondelete='SET NULL')
        batch.create_index('ix_tarefas_impedimento_id', ['impedimento_id'])
        batch.create_index('ix_tarefas_objetivo_id', ['objetivo_id'])


def downgrade() -> None:
    with op.batch_alter_table('tarefas') as batch:
        batch.drop_index('ix_tarefas_objetivo_id')
        batch.drop_index('ix_tarefas_impedimento_id')
        batch.drop_constraint('fk_tarefas_objetivo_id', type_='foreignkey')
        batch.drop_constraint('fk_tarefas_impedimento_id', type_='foreignkey')
        batch.drop_column('objetivo_id')
        batch.drop_column('impedimento_id')
        batch.drop_column('proxima_acao')
