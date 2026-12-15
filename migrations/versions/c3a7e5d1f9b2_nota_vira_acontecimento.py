"""cliente_comentarios: evento_id, editado_em, editado_por (2026-12-15)

Nota do Histórico que vira acontecimento não é apagada: fica ligada ao
evento (`evento_id`, único, ON DELETE SET NULL) e deixa de aparecer como
nota. Assim guardamos autor, hora e texto original, e dá para voltar atrás.
`editado_em`/`editado_por`: nota passou a ser editável (autor ou admin).
Só adiciona colunas (nada é alterado nem apagado).

Ordem: aplicar ANTES do código novo subir. O código antigo ignora as
colunas; o novo sem elas quebra a leitura das notas.

Revision ID: c3a7e5d1f9b2
Revises: b7e3c9a1d5f2
Create Date: 2026-12-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c3a7e5d1f9b2'
down_revision: Union[str, Sequence[str], None] = 'b7e3c9a1d5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('cliente_comentarios') as batch:
        batch.add_column(sa.Column('evento_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('editado_em', sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column('editado_por', sa.String(), nullable=False, server_default=''))
        batch.create_unique_constraint('uq_cliente_comentarios_evento_id', ['evento_id'])
        batch.create_foreign_key(
            'fk_cliente_comentarios_evento_id', 'cliente_eventos', ['evento_id'], ['id'], ondelete='SET NULL',
        )


def downgrade() -> None:
    with op.batch_alter_table('cliente_comentarios') as batch:
        batch.drop_constraint('fk_cliente_comentarios_evento_id', type_='foreignkey')
        batch.drop_constraint('uq_cliente_comentarios_evento_id', type_='unique')
        batch.drop_column('editado_por')
        batch.drop_column('editado_em')
        batch.drop_column('evento_id')
