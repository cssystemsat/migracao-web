"""contatos_ativos: canal, resultado e um registro por pessoa por dia (2026-12-14)

Botão de contato vira modal (canal, resultado, data, nota). Colunas novas
com server_default (registros existentes, inclusive os importados da
planilha, ficam 'ligacao'/'falei'). A UNIQUE (cliente_id, data) vira
(cliente_id, data, usuario_id): CSM e implantador registram cada um o seu.

Ordem: aplicar ANTES do código novo subir. O código antigo continua
funcionando com as colunas novas (ignora), mas passa a poder gravar duas
linhas no mesmo dia se dois usuários clicarem — inofensivo.

Downgrade: se houver dois registros do mesmo cliente no mesmo dia, a
UNIQUE antiga não volta; apague os excedentes antes.

Revision ID: c4e8a2d6f1b3
Revises: f7c2d4e8b6a1
Create Date: 2026-12-14 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c4e8a2d6f1b3'
down_revision: Union[str, None] = 'f7c2d4e8b6a1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('contatos_ativos') as batch:
        batch.add_column(sa.Column('canal', sa.String(), nullable=False, server_default='ligacao'))
        batch.add_column(sa.Column('resultado', sa.String(), nullable=False, server_default='falei'))
        batch.drop_constraint('uq_contatos_ativos_cliente_data', type_='unique')
        batch.create_unique_constraint('uq_contatos_ativos_cliente_data_usuario', ['cliente_id', 'data', 'usuario_id'])


def downgrade() -> None:
    with op.batch_alter_table('contatos_ativos') as batch:
        batch.drop_constraint('uq_contatos_ativos_cliente_data_usuario', type_='unique')
        batch.create_unique_constraint('uq_contatos_ativos_cliente_data', ['cliente_id', 'data'])
        batch.drop_column('resultado')
        batch.drop_column('canal')
