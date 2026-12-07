"""Controle de contatos ativos: contatos_ativos, contato_config e
contato_cobertura_semanal (+ valores iniciais da config).

Só cria coisa nova (compatível com o código antigo).

Revision ID: e3b7c1d9a5f2
Revises: c8e1f4a7d2b9
Create Date: 2026-12-07 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e3b7c1d9a5f2'
down_revision: Union[str, Sequence[str], None] = 'c8e1f4a7d2b9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'contatos_ativos',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='CASCADE'), nullable=False),
        sa.Column('data', sa.Date(), nullable=False),
        sa.Column('usuario_id', sa.String(), sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True),
        sa.Column('usuario_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('nota', sa.Text(), nullable=False, server_default=''),
        sa.Column('origem', sa.String(), nullable=False, server_default='app'),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('cliente_id', 'data', name='uq_contatos_ativos_cliente_data'),
    )
    op.create_index('ix_contatos_ativos_cliente_data', 'contatos_ativos', ['cliente_id', sa.text('data DESC')])
    op.create_index('ix_contatos_ativos_data', 'contatos_ativos', ['data'])

    config = op.create_table(
        'contato_config',
        sa.Column('chave', sa.String(), primary_key=True),
        sa.Column('valor', sa.Numeric(10, 2), nullable=True),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('atualizado_por', sa.String(), nullable=False, server_default=''),
    )
    op.bulk_insert(config, [
        {'chave': 'prazo_padrao_dias', 'valor': 10},
        {'chave': 'prazo_implantacao_dias', 'valor': None},
        {'chave': 'prazo_onboarding_dias', 'valor': None},
        {'chave': 'prazo_ongoing_dias', 'valor': None},
        {'chave': 'meta_cobertura_semanal', 'valor': 25},
        {'chave': 'meta_cobertura_mensal', 'valor': 90},
        {'chave': 'meta_em_dia', 'valor': 90},
    ])

    op.create_table(
        'contato_cobertura_semanal',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('semana_inicio', sa.Date(), nullable=False),
        sa.Column('responsavel', sa.String(), nullable=False),
        sa.Column('grupo', sa.String(), nullable=False),
        sa.Column('total_carteira', sa.Integer(), nullable=False),
        sa.Column('contatados', sa.Integer(), nullable=False),
        sa.Column('pct_em_dia_no_fechamento', sa.Numeric(5, 2), nullable=True),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('semana_inicio', 'responsavel', 'grupo', name='uq_contato_cobertura_semana_resp_grupo'),
    )
    op.create_index('ix_contato_cobertura_semanal_semana_inicio', 'contato_cobertura_semanal', ['semana_inicio'])


def downgrade() -> None:
    op.drop_table('contato_cobertura_semanal')
    op.drop_table('contato_config')
    op.drop_table('contatos_ativos')
