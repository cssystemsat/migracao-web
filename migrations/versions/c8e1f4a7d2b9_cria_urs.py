"""URs: clientes.base_ssx + tabelas ur_comunicacao e ur_base

- `clientes.base_ssx` (texto, único quando preenchido, gravado em maiúsculas):
  nome da base SSX, chave pra casar com a planilha de log de URs.
- `ur_comunicacao` / `ur_base`: medições diárias por (base_ssx, data), com
  cliente_id NULLABLE (linha de base ainda sem cliente fica guardada).

Só cria coisa nova (compatível com o código antigo). O preenchimento do
base_ssx a partir de dados_planilha["_chave_planilha"] é um script à parte
(scripts/migracoes_unicas/preencher_base_ssx.py), rodado depois.

Revision ID: c8e1f4a7d2b9
Revises: a4d9e2c7b318
Create Date: 2026-12-07 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c8e1f4a7d2b9'
down_revision: Union[str, Sequence[str], None] = 'a4d9e2c7b318'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _colunas_comuns():
    return [
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('base_ssx', sa.String(), nullable=False),
        sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='SET NULL'), nullable=True),
        sa.Column('data', sa.Date(), nullable=False),
    ]


def upgrade() -> None:
    op.add_column('clientes', sa.Column('base_ssx', sa.String(), nullable=True))
    op.create_index('ix_clientes_base_ssx', 'clientes', ['base_ssx'], unique=True)

    op.create_table(
        'ur_comunicacao',
        *_colunas_comuns(),
        sa.Column('atualizadas_3d', sa.Integer(), nullable=False),
        sa.Column('atualizadas_hoje', sa.Integer(), nullable=False),
        sa.Column('total', sa.Integer(), nullable=False),
        sa.Column('desatualizadas', sa.Integer(), nullable=False),
        sa.Column('pct_desatualizadas', sa.Numeric(5, 2), nullable=True),
        sa.Column('importado_em', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('base_ssx', 'data', name='uq_ur_comunicacao_base_data'),
    )
    op.create_index('ix_ur_comunicacao_base_ssx', 'ur_comunicacao', ['base_ssx'])
    op.create_index('ix_ur_comunicacao_cliente_id', 'ur_comunicacao', ['cliente_id'])

    op.create_table(
        'ur_base',
        *_colunas_comuns(),
        sa.Column('qtd_atual', sa.Integer(), nullable=False),
        sa.Column('qtd_7d', sa.Integer(), nullable=True),
        sa.Column('qtd_1d', sa.Integer(), nullable=True),
        sa.Column('importado_em', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('base_ssx', 'data', name='uq_ur_base_base_data'),
    )
    op.create_index('ix_ur_base_base_ssx', 'ur_base', ['base_ssx'])
    op.create_index('ix_ur_base_cliente_id', 'ur_base', ['cliente_id'])


def downgrade() -> None:
    op.drop_table('ur_base')
    op.drop_table('ur_comunicacao')
    op.drop_index('ix_clientes_base_ssx', table_name='clientes')
    op.drop_column('clientes', 'base_ssx')
