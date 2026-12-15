"""migracoes: empresa fora do CRM (2026-12-15)

Importação do histórico de migrações: empresas antigas que não estão mais no
CRM continuam no controle de Migração. `cliente_id` passa a aceitar nulo
(migração sem cliente = empresa fora do CRM) e `nome_empresa` guarda o nome
dela. Só afrouxa uma restrição e adiciona coluna — nada é apagado.

Ordem: aplicar ANTES do código novo subir (o código novo lê nome_empresa).

Revision ID: c4d8e2f6a1b3
Revises: b7e3c9a1d5f2
Create Date: 2026-12-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c4d8e2f6a1b3'
down_revision: Union[str, Sequence[str], None] = 'b7e3c9a1d5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('migracoes', sa.Column('nome_empresa', sa.String(), nullable=False, server_default=''))
    with op.batch_alter_table('migracoes') as batch:
        batch.alter_column('cliente_id', existing_type=sa.Integer(), nullable=True)


def downgrade() -> None:
    # Só volta se não houver migração sem cliente (senão o NOT NULL falha).
    with op.batch_alter_table('migracoes') as batch:
        batch.alter_column('cliente_id', existing_type=sa.Integer(), nullable=False)
    op.drop_column('migracoes', 'nome_empresa')
