"""perfis de acesso por aba: tabela perfis_acesso + usuarios.perfil_acesso_id
e usuarios.permissoes_personalizadas (etapa 1, 2026-12-09)

Só acrescenta (tabela nova e duas colunas nullable): pode rodar em produção
ANTES do código novo subir. Todo usuário existente fica sem template e sem
personalização = acesso total (nada muda no deploy).

Revision ID: a3f8c1d6b247
Revises: e9a3c5f7b2d4
Create Date: 2026-12-09 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'a3f8c1d6b247'
down_revision: Union[str, Sequence[str], None] = 'e9a3c5f7b2d4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _json():
    return sa.JSON(none_as_null=True).with_variant(postgresql.JSONB(none_as_null=True), "postgresql")


def upgrade() -> None:
    op.create_table(
        'perfis_acesso',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('nome', sa.String(), nullable=False),
        sa.Column('descricao', sa.Text(), nullable=False, server_default=''),
        sa.Column('area', sa.String(), nullable=True),
        sa.Column('permissoes', _json(), nullable=False),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('nome', name='uq_perfis_acesso_nome'),
    )
    with op.batch_alter_table('usuarios') as batch:
        batch.add_column(sa.Column('perfil_acesso_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('permissoes_personalizadas', _json(), nullable=True))
        batch.create_foreign_key('fk_usuarios_perfil_acesso_id', 'perfis_acesso',
                                 ['perfil_acesso_id'], ['id'], ondelete='RESTRICT')
        batch.create_index('ix_usuarios_perfil_acesso_id', ['perfil_acesso_id'])


def downgrade() -> None:
    with op.batch_alter_table('usuarios') as batch:
        batch.drop_index('ix_usuarios_perfil_acesso_id')
        batch.drop_constraint('fk_usuarios_perfil_acesso_id', type_='foreignkey')
        batch.drop_column('permissoes_personalizadas')
        batch.drop_column('perfil_acesso_id')
    op.drop_table('perfis_acesso')
