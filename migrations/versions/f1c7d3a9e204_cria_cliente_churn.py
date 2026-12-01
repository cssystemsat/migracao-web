"""cria cliente_churn

Churn (cancelamento) do cliente, 1:1 com clientes. Tabela nova e vazia —
não mexe em dado existente; o código antigo simplesmente não a usa.

Revision ID: f1c7d3a9e204
Revises: e8c4a2f1b905
Create Date: 2026-11-30 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f1c7d3a9e204'
down_revision: Union[str, Sequence[str], None] = 'e8c4a2f1b905'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'cliente_churn',
        sa.Column('cliente_id', sa.Integer(), nullable=False),
        sa.Column('data_saida', sa.String(), nullable=False),
        sa.Column('tipo', sa.String(), nullable=False, server_default=''),
        sa.Column('motivo_cancelamento', sa.Text(), nullable=False, server_default=''),
        sa.Column('motivo_cliente', sa.Text(), nullable=False, server_default=''),
        sa.Column('motivo_csm', sa.Text(), nullable=False, server_default=''),
        sa.Column('motivo_financeiro', sa.Text(), nullable=False, server_default=''),
        sa.Column('motivo_comercial', sa.Text(), nullable=False, server_default=''),
        sa.Column('boleto_valor', sa.Numeric(12, 2), nullable=True),
        sa.Column('registrado_em', sa.String(), nullable=False, server_default=''),
        sa.Column('registrado_por', sa.String(), nullable=False, server_default=''),
        sa.ForeignKeyConstraint(['cliente_id'], ['clientes.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('cliente_id'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('cliente_churn')
