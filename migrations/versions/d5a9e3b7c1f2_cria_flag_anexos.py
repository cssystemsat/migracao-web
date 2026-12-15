"""flags: tabela flag_anexos (2026-12-15)

Arquivos e imagens anexados à flag (seção "Anexos" do detalhe). Tabela
nova, ligada a flags com ON DELETE CASCADE: só adiciona (nada é alterado
nem apagado).

Ordem: aplicar ANTES do código novo subir. O código antigo ignora a tabela;
o novo sem ela quebra o GET /api/flags/<id>.

Revision ID: d5a9e3b7c1f2
Revises: c4d8e2f6a1b3
Create Date: 2026-12-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd5a9e3b7c1f2'
down_revision: Union[str, Sequence[str], None] = 'c4d8e2f6a1b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'flag_anexos',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('flag_id', sa.Integer(), nullable=False),
        sa.Column('nome_arquivo', sa.String(), nullable=False),
        sa.Column('tipo_mime', sa.String(), nullable=False),
        sa.Column('tamanho', sa.Integer(), nullable=False),
        sa.Column('conteudo', sa.Text(), nullable=False),
        sa.Column('enviado_por_id', sa.String(), nullable=True),
        sa.Column('enviado_por_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('enviado_em', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['flag_id'], ['flags.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_flag_anexos_flag_id'), 'flag_anexos', ['flag_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_flag_anexos_flag_id'), table_name='flag_anexos')
    op.drop_table('flag_anexos')
