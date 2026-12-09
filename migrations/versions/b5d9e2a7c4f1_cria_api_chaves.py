"""chaves da API externa: tabela api_chaves (2026-12-09)

Só cria uma tabela nova (nada é alterado nem apagado): pode rodar em
produção ANTES do código novo subir — o código antigo não conhece a tabela
e segue funcionando só com API_EXTERNA_CHAVES. O inverso NÃO vale: código
novo sem a tabela dá erro em toda chamada da API e na aba Chaves.

Revision ID: b5d9e2a7c4f1
Revises: a3f8c1d6b247
Create Date: 2026-12-09 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b5d9e2a7c4f1'
down_revision: Union[str, Sequence[str], None] = 'a3f8c1d6b247'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'api_chaves',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('nome', sa.String(), nullable=False),
        sa.Column('nome_norm', sa.String(), nullable=False),
        sa.Column('hash_chave', sa.String(), nullable=False),
        sa.Column('prefixo', sa.String(), nullable=False),
        sa.Column('criada_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('criada_por_id', sa.String(), nullable=False),
        sa.Column('criada_por_nome', sa.String(), nullable=False),
        sa.Column('revogada_em', sa.DateTime(timezone=True), nullable=True),
        sa.Column('revogada_por_id', sa.String(), nullable=False, server_default=''),
        sa.Column('revogada_por_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('ultimo_uso_em', sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint('hash_chave', name='uq_api_chaves_hash_chave'),
    )
    op.create_index('ix_api_chaves_nome_norm', 'api_chaves', ['nome_norm'])
    op.create_index('uq_api_chaves_nome_ativa', 'api_chaves', ['nome_norm'], unique=True,
                    postgresql_where=sa.text('revogada_em IS NULL'),
                    sqlite_where=sa.text('revogada_em IS NULL'))


def downgrade() -> None:
    op.drop_index('uq_api_chaves_nome_ativa', table_name='api_chaves')
    op.drop_index('ix_api_chaves_nome_norm', table_name='api_chaves')
    op.drop_table('api_chaves')
