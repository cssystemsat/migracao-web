"""cria cliente_comentarios

Comentários livres do Histórico → Detalhado da Ficha (não entram na
Timeline). Tabela nova e vazia — não mexe em dado existente.

Revision ID: a7d2e5c9f318
Revises: f1c7d3a9e204
Create Date: 2026-11-30 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a7d2e5c9f318'
down_revision: Union[str, Sequence[str], None] = 'f1c7d3a9e204'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'cliente_comentarios',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('cliente_id', sa.Integer(), nullable=False),
        sa.Column('texto', sa.Text(), nullable=False),
        sa.Column('autor_id', sa.String(), nullable=False, server_default=''),
        sa.Column('autor_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('criado_em', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['cliente_id'], ['clientes.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_cliente_comentarios_cliente_id'), 'cliente_comentarios', ['cliente_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_cliente_comentarios_cliente_id'), table_name='cliente_comentarios')
    op.drop_table('cliente_comentarios')
