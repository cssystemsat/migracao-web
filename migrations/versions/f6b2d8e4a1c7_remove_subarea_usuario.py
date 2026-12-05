"""remove usuarios.subarea (perfil do usuário, fase 6)

A subárea fazia dois papéis (carteira e supervisão) e foi substituída por
usuarios.tem_carteira + usuario_carteira_fases + usuario_supervisao_fases
(a9d3f6c2e815). Nada mais lê a coluna.

Downgrade recria a coluna e preenche o que dá: CS -> fase da carteira (só
quando há exatamente uma); Suporte "Hardware" não volta (informação perdida).

Revision ID: f6b2d8e4a1c7
Revises: c4f8a2d6b913
Create Date: 2026-12-05 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f6b2d8e4a1c7'
down_revision: Union[str, Sequence[str], None] = 'c4f8a2d6b913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ROTULO = {"implantacao": "Implantação", "onboarding": "Onboarding", "ongoing": "Ongoing"}


def upgrade() -> None:
    with op.batch_alter_table('usuarios') as batch:
        batch.drop_column('subarea')


def downgrade() -> None:
    op.add_column('usuarios', sa.Column('subarea', sa.String(), nullable=True))
    conn = op.get_bind()
    fases = {}
    for uid, fase in conn.execute(sa.text("SELECT usuario_id, fase FROM usuario_carteira_fases")):
        fases.setdefault(uid, []).append(fase)
    for uid, lista in fases.items():
        if len(lista) == 1:
            conn.execute(sa.text("UPDATE usuarios SET subarea = :s WHERE id = :id AND area = 'CS'"),
                         {"s": ROTULO[lista[0]], "id": uid})
