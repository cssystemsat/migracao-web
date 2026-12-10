"""comentários nas tarefas: tabela tarefa_comentarios (2026-12-10)

Só cria uma tabela (nada é alterado nem apagado): pode rodar em produção
ANTES do código novo subir — o código antigo não conhece a tabela. O inverso
NÃO vale: código novo sem a tabela quebra o /api/tarefas (contagem de
comentários).

Revision ID: d4f8a1c6e2b9
Revises: c7e2a9f4d1b8
Create Date: 2026-12-10 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd4f8a1c6e2b9'
down_revision: Union[str, Sequence[str], None] = 'c7e2a9f4d1b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'tarefa_comentarios',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('tarefa_id', sa.Integer(), nullable=False),
        sa.Column('texto', sa.Text(), nullable=False),
        sa.Column('autor_id', sa.String(), nullable=True),
        sa.Column('autor_nome', sa.String(), nullable=False),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('editado_em', sa.DateTime(timezone=True), nullable=True),
        sa.Column('removido_em', sa.DateTime(timezone=True), nullable=True),
        sa.Column('removido_por_id', sa.String(), nullable=True),
        sa.Column('removido_por_nome', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['tarefa_id'], ['tarefas.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['autor_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['removido_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_tarefa_comentarios_tarefa', 'tarefa_comentarios', ['tarefa_id', 'removido_em'])


def downgrade() -> None:
    op.drop_index('ix_tarefa_comentarios_tarefa', table_name='tarefa_comentarios')
    op.drop_table('tarefa_comentarios')
