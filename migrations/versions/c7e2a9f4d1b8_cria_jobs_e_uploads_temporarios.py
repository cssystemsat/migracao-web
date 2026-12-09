"""jobs longos e uploads temporários no banco: tabelas jobs e uploads_temporarios (2026-12-09)

O estado das operações longas (importação, SMS em massa, exclusão/associação
em massa, verificação de comunicação SSX, importação de URs) e os arquivos
entre /upload e /executar saem dos dicionários em memória de cada processo
(ver jobs_sql.py e uploads_sql.py).

Só cria duas tabelas (nada é alterado nem apagado): pode rodar em produção
ANTES do código novo subir — o código antigo não conhece as tabelas e segue
com os dicionários. O inverso NÃO vale: código novo sem as tabelas dá erro
em todo upload e toda operação em massa.

Revision ID: c7e2a9f4d1b8
Revises: b5d9e2a7c4f1
Create Date: 2026-12-09 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'c7e2a9f4d1b8'
down_revision: Union[str, Sequence[str], None] = 'b5d9e2a7c4f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSON_JOBS = sa.JSON(none_as_null=True).with_variant(postgresql.JSONB(none_as_null=True), "postgresql")


def upgrade() -> None:
    op.create_table(
        'jobs',
        sa.Column('id', sa.String(), primary_key=True),
        sa.Column('tipo', sa.String(), nullable=False),
        sa.Column('status', sa.String(), nullable=False),
        sa.Column('total', sa.Integer(), nullable=False),
        sa.Column('atual', sa.Integer(), nullable=False),
        sa.Column('sucessos', sa.Integer(), nullable=False),
        sa.Column('erros', sa.Integer(), nullable=False),
        sa.Column('logs', JSON_JOBS, nullable=False),
        sa.Column('resultado', JSON_JOBS, nullable=True),
        sa.Column('erro', sa.Text(), nullable=True),
        sa.Column('usuario_id', sa.String(), nullable=True),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('atualizado_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('concluido_em', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index('ix_jobs_status_atualizado_em', 'jobs', ['status', 'atualizado_em'])
    op.create_index('ix_jobs_criado_em', 'jobs', ['criado_em'])

    op.create_table(
        'uploads_temporarios',
        sa.Column('id', sa.String(), primary_key=True),
        sa.Column('tipo', sa.String(), nullable=False),
        sa.Column('conteudo', sa.LargeBinary(), nullable=True),
        sa.Column('dados', JSON_JOBS, nullable=True),
        sa.Column('usuario_id', sa.String(), nullable=True),
        sa.Column('criado_em', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_uploads_temporarios_criado_em', 'uploads_temporarios', ['criado_em'])


def downgrade() -> None:
    op.drop_index('ix_uploads_temporarios_criado_em', table_name='uploads_temporarios')
    op.drop_table('uploads_temporarios')
    op.drop_index('ix_jobs_criado_em', table_name='jobs')
    op.drop_index('ix_jobs_status_atualizado_em', table_name='jobs')
    op.drop_table('jobs')
