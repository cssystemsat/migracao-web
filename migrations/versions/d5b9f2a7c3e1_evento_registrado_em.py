"""cliente_eventos: registrado_em (2026-12-15)

Hora em que o acontecimento foi registrado. O campo `data` é só o dia;
sem hora, no chat do Histórico/Anotações o acontecimento ia para o topo do
dia, antes de notas escritas mais cedo. Nulo nos antigos (continuam no topo
do dia). Só adiciona.

Ordem: aplicar ANTES do código novo subir.

Revision ID: d5b9f2a7c3e1
Revises: c3a7e5d1f9b2
Create Date: 2026-12-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd5b9f2a7c3e1'
down_revision: Union[str, Sequence[str], None] = 'c3a7e5d1f9b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('cliente_eventos', sa.Column('registrado_em', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('cliente_eventos', 'registrado_em')
