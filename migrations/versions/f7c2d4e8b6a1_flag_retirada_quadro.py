"""flags: coluna retirada_quadro_em (2026-12-10)

Flag encerrada pode ser retirada do quadro antes dos 7 dias da coluna
Resolvida (botão "Retirar do quadro"). Coluna nova, nula, sem default: só
adiciona (nada é alterado nem apagado).

Ordem: aplicar ANTES do código novo subir. O código antigo ignora a coluna;
o novo sem ela quebra o GET /api/flags.

Revision ID: f7c2d4e8b6a1
Revises: e5b1c9d3a7f4
Create Date: 2026-12-10 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f7c2d4e8b6a1'
down_revision: Union[str, Sequence[str], None] = 'e5b1c9d3a7f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('flags', sa.Column('retirada_quadro_em', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('flags', 'retirada_quadro_em')
