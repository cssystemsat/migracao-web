"""separa area, subarea e cargo do usuario

Antes a subárea vinha grudada na área ("CS - Implantação"). Agora:
area="CS", subarea="Implantação". Cargo é campo novo (vazio pra todos).

Revision ID: e8c4a2f1b905
Revises: a8d3f1c6e472
Create Date: 2026-11-30 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e8c4a2f1b905'
down_revision: Union[str, Sequence[str], None] = 'a8d3f1c6e472'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Área antiga combinada -> (área, subárea)
_SEPARACAO = {
    "CS - Implantação": ("CS", "Implantação"),
    "CS - Onboarding": ("CS", "Onboarding"),
    "CS - Ongoing": ("CS", "Ongoing"),
}


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('usuarios', sa.Column('subarea', sa.String(), nullable=True))
    op.add_column('usuarios', sa.Column('cargo', sa.String(), nullable=True))
    usuarios = sa.table(
        'usuarios',
        sa.column('area', sa.String()),
        sa.column('subarea', sa.String()),
    )
    for antiga, (area, subarea) in _SEPARACAO.items():
        op.execute(
            usuarios.update()
            .where(usuarios.c.area == antiga)
            .values(area=area, subarea=subarea)
        )


def downgrade() -> None:
    """Downgrade schema."""
    usuarios = sa.table(
        'usuarios',
        sa.column('area', sa.String()),
        sa.column('subarea', sa.String()),
    )
    for antiga, (area, subarea) in _SEPARACAO.items():
        op.execute(
            usuarios.update()
            .where(usuarios.c.area == area)
            .where(usuarios.c.subarea == subarea)
            .values(area=antiga)
        )
    op.drop_column('usuarios', 'cargo')
    op.drop_column('usuarios', 'subarea')
