"""radar: tabelas da integração com o Radar (Treinamento) (2026-12-14)

Quatro tabelas novas (radar_eventos, radar_clientes, radar_ocorrencias,
radar_atualizacoes_enviadas). Só cria: nada existente é alterado nem
apagado.

Ordem: aplicar ANTES do código novo subir. O código antigo ignora as
tabelas; o novo sem elas quebra o webhook e o bloco do Radar na Ficha.

Revision ID: b8e4c2a6f3d9
Revises: a9d3f5b7c2e1
Create Date: 2026-12-14 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'b8e4c2a6f3d9'
down_revision: Union[str, Sequence[str], None] = 'a9d3f5b7c2e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _json():
    return sa.JSON(none_as_null=True).with_variant(postgresql.JSONB(none_as_null=True), "postgresql")


def _fk_cliente():
    return sa.Column('cliente_id', sa.Integer(), sa.ForeignKey('clientes.id', ondelete='SET NULL'), nullable=True)


def upgrade() -> None:
    op.create_table(
        'radar_eventos',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('numero', sa.Integer(), nullable=False),
        sa.Column('tipo', sa.String(), nullable=False),
        sa.Column('idcentral', sa.String(), nullable=False),
        _fk_cliente(),
        sa.Column('criado_em_radar', sa.DateTime(timezone=True), nullable=True),
        sa.Column('recebido_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('origem', sa.String(), nullable=False),
        sa.Column('payload', _json(), nullable=True),
        sa.Column('status', sa.String(), nullable=False),
        sa.Column('erro', sa.Text(), nullable=True),
    )
    op.create_index('ix_radar_eventos_numero', 'radar_eventos', ['numero'], unique=True)
    op.create_index('ix_radar_eventos_idcentral', 'radar_eventos', ['idcentral'])
    op.create_index('ix_radar_eventos_cliente_id', 'radar_eventos', ['cliente_id'])
    op.create_index('ix_radar_eventos_recebido_em', 'radar_eventos', ['recebido_em'])

    op.create_table(
        'radar_clientes',
        sa.Column('radar_id', sa.String(), primary_key=True),
        _fk_cliente(),
        sa.Column('idcentral', sa.String(), nullable=False),
        sa.Column('nome', sa.String(), nullable=False),
        sa.Column('situacao', _json(), nullable=True),
        sa.Column('dados', _json(), nullable=True),
        sa.Column('atualizado_em_radar', sa.DateTime(timezone=True), nullable=True),
        sa.Column('sincronizado_em', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_radar_clientes_cliente_id', 'radar_clientes', ['cliente_id'])
    op.create_index('ix_radar_clientes_idcentral', 'radar_clientes', ['idcentral'])

    op.create_table(
        'radar_ocorrencias',
        sa.Column('id', sa.String(), primary_key=True),
        _fk_cliente(),
        sa.Column('idcentral', sa.String(), nullable=False),
        sa.Column('numero', sa.String(), nullable=False),
        sa.Column('dados', _json(), nullable=True),
        sa.Column('atualizada_em_radar', sa.DateTime(timezone=True), nullable=True),
        sa.Column('sincronizado_em', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_radar_ocorrencias_cliente_id', 'radar_ocorrencias', ['cliente_id'])
    op.create_index('ix_radar_ocorrencias_idcentral', 'radar_ocorrencias', ['idcentral'])
    op.create_index('ix_radar_ocorrencias_atualizada_em_radar', 'radar_ocorrencias', ['atualizada_em_radar'])

    op.create_table(
        'radar_atualizacoes_enviadas',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('id_externo', sa.String(), nullable=False),
        sa.Column('ocorrencia_id', sa.String(), nullable=False),
        _fk_cliente(),
        sa.Column('descricao', sa.Text(), nullable=False),
        sa.Column('autor_id', sa.String(), nullable=False),
        sa.Column('autor_nome', sa.String(), nullable=False),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('enviada_em', sa.DateTime(timezone=True), nullable=True),
        sa.Column('erro', sa.Text(), nullable=True),
    )
    op.create_index('ix_radar_atualizacoes_enviadas_id_externo', 'radar_atualizacoes_enviadas', ['id_externo'], unique=True)
    op.create_index('ix_radar_atualizacoes_enviadas_ocorrencia_id', 'radar_atualizacoes_enviadas', ['ocorrencia_id'])
    op.create_index('ix_radar_atualizacoes_enviadas_cliente_id', 'radar_atualizacoes_enviadas', ['cliente_id'])


def downgrade() -> None:
    op.drop_table('radar_atualizacoes_enviadas')
    op.drop_table('radar_ocorrencias')
    op.drop_table('radar_clientes')
    op.drop_table('radar_eventos')
