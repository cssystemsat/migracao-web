"""App Personalizado: app_kanban_cards (cards do kanban de apps, ligados ao
cadastro de clientes), app_kanban_dados (checklist por cliente) e
app_kanban_movimentos (histórico do "Info").

Só cria coisa nova (compatível com o código antigo).

Encadeada depois de a4c8e2f6b1d3 (contatos_adiamentos) em 2026-12-08: as
duas nasceram de e3b7c1d9a5f2 ao mesmo tempo, e a de contatos já estava
aplicada em produção quando esta foi publicada.

Revision ID: f4a2b8c6d1e3
Revises: a4c8e2f6b1d3
Create Date: 2026-12-08 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f4a2b8c6d1e3'
down_revision: Union[str, Sequence[str], None] = 'a4c8e2f6b1d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _bool(nome):
    return sa.Column(nome, sa.Boolean(), nullable=False, server_default=sa.text('false'))


def upgrade() -> None:
    op.create_table(
        'app_kanban_cards',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='SET NULL'), nullable=True),
        sa.Column('company_name', sa.String(), nullable=False),
        sa.Column('csm', sa.String(), nullable=True),
        sa.Column('comercial', sa.String(), nullable=True),
        sa.Column('start_date', sa.DateTime(), nullable=True),
        sa.Column('stage', sa.String(), nullable=False),
        sa.Column('order_index', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('priority', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('refusal_reason', sa.Text(), nullable=True),
        sa.Column('created_by', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.Column('delivered_at', sa.DateTime(), nullable=True),
        _bool('ios_rejected'),
        _bool('android_rejected'),
        sa.Column('ios_store_url', sa.Text(), nullable=True),
        sa.Column('android_store_url', sa.Text(), nullable=True),
        _bool('key_turned'),
        sa.Column('key_turned_at', sa.DateTime(), nullable=True),
        sa.Column('platform', sa.String(), nullable=True),
        sa.Column('platform_group_id', sa.Integer(), nullable=True),
        _bool('store_rejected'),
        _bool('store_published'),
        sa.Column('store_url', sa.Text(), nullable=True),
        sa.Column('stage_entered_at', sa.DateTime(), nullable=True),
        sa.Column('pending_comment', sa.Text(), nullable=True),
        sa.Column('store_published_at', sa.DateTime(), nullable=True),
    )
    op.create_index('ix_app_kanban_cards_stage', 'app_kanban_cards', ['stage'])
    op.create_index('ix_app_kanban_cards_platform_group_id', 'app_kanban_cards', ['platform_group_id'])
    op.create_index('ix_app_kanban_cards_cliente_id', 'app_kanban_cards', ['cliente_id'])

    op.create_table(
        'app_kanban_dados',
        sa.Column('grupo_id', sa.Integer(), primary_key=True, autoincrement=False),
        _bool('nome_app'),
        _bool('logomarca'),
        _bool('descricao_curta'),
        _bool('descricao_longa'),
        _bool('site_online'),
        _bool('politica_privacidade'),
        _bool('loja_propria'),
        sa.Column('nome_app_loja', sa.String(), nullable=False, server_default=''),
        sa.Column('qual_loja', sa.String(), nullable=False, server_default=''),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('atualizado_por', sa.String(), nullable=False, server_default=''),
    )

    op.create_table(
        'app_kanban_movimentos',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('grupo_id', sa.Integer(), nullable=False),
        sa.Column('plataforma', sa.String(), nullable=True),
        sa.Column('de_stage', sa.String(), nullable=True),
        sa.Column('para_stage', sa.String(), nullable=False),
        sa.Column('usuario_id', sa.String(), sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True),
        sa.Column('usuario_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_app_kanban_movimentos_grupo_criado', 'app_kanban_movimentos', ['grupo_id', 'criado_em'])


def downgrade() -> None:
    op.drop_table('app_kanban_movimentos')
    op.drop_table('app_kanban_dados')
    op.drop_table('app_kanban_cards')
