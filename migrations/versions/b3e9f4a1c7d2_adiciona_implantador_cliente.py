"""adiciona implantador ao cliente

Implantação vira trilha paralela ao onboarding: o cliente ganha um
responsável próprio de implantação (implantador), separado do CS.
O ajuste de dados (fase "implantacao" -> "onboarding" e preencher
implantador/CS) é feito à parte, não nesta migração.

Revision ID: b3e9f4a1c7d2
Revises: a7d2e5c9f318
Create Date: 2026-12-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b3e9f4a1c7d2'
down_revision: Union[str, Sequence[str], None] = 'a7d2e5c9f318'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('clientes', sa.Column('implantador_usuario_id', sa.String(), nullable=True))
    op.add_column('clientes', sa.Column('implantador_nome', sa.String(), nullable=False, server_default=''))
    op.create_index('ix_clientes_implantador_usuario_id', 'clientes', ['implantador_usuario_id'])
    op.create_foreign_key(
        'fk_clientes_implantador_usuario_id', 'clientes', 'usuarios',
        ['implantador_usuario_id'], ['id'], ondelete='SET NULL',
    )


def downgrade() -> None:
    op.drop_constraint('fk_clientes_implantador_usuario_id', 'clientes', type_='foreignkey')
    op.drop_index('ix_clientes_implantador_usuario_id', table_name='clientes')
    op.drop_column('clientes', 'implantador_nome')
    op.drop_column('clientes', 'implantador_usuario_id')
