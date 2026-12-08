"""Cliente: CNPJ, endereço principal e endereço de correspondência.

Só adiciona colunas texto com padrão "" (compatível com o código antigo).

Revision ID: e9a3c5f7b2d4
Revises: d2f6a8c4e1b7
Create Date: 2026-12-08 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e9a3c5f7b2d4'
down_revision: Union[str, Sequence[str], None] = 'd2f6a8c4e1b7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUNAS = [
    'cnpj',
    'endereco_cep', 'endereco_logradouro', 'endereco_numero', 'endereco_complemento', 'endereco_bairro',
    'corresp_cep', 'corresp_logradouro', 'corresp_numero', 'corresp_complemento', 'corresp_bairro',
    'corresp_cidade', 'corresp_estado',
]


def upgrade() -> None:
    for coluna in COLUNAS:
        op.add_column('clientes', sa.Column(coluna, sa.String(), nullable=False, server_default=''))


def downgrade() -> None:
    with op.batch_alter_table('clientes') as batch:
        for coluna in reversed(COLUNAS):
            batch.drop_column(coluna)
