"""migracoes: responsável operacional (2026-12-15)

Quem opera a migração (geralmente João ou Duda), separado do CSM do cliente
— empresas de ongoing também migram e o CSM não é quem executa. Só adiciona
coluna com padrão vazio — nada é apagado.

Ordem: aplicar ANTES do código novo subir (o código novo lê a coluna).

Revision ID: e7c2a9d4b6f1
Revises: d5a9e3b7c1f2
Create Date: 2026-12-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e7c2a9d4b6f1'
down_revision: Union[str, Sequence[str], None] = 'd5a9e3b7c1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('migracoes', sa.Column('responsavel_operacional', sa.String(), nullable=False, server_default=''))


def downgrade() -> None:
    with op.batch_alter_table('migracoes') as batch:
        batch.drop_column('responsavel_operacional')
