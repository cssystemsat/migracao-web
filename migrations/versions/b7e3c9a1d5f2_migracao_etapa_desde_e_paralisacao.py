"""migracoes: etapa_desde e motivo_paralisacao (2026-12-14)

Kanban de Migração novo (colunas Análise, Aguardando envio de Comandos,
Comando enviado, Conferência e Reenvio, Paralisada): `etapa_desde` guarda
quando a migração entrou na etapa atual (tempo na etapa do card) e
`motivo_paralisacao` o porquê de estar Paralisada. Só adiciona (nada é
alterado nem apagado); as etapas antigas são lidas na coluna equivalente
pelo código (migracao_etapas.etapa_atual), sem regravar o banco.

Ordem: aplicar ANTES do código novo subir. O código antigo ignora as
colunas; o novo sem elas quebra toda leitura de migração.

Revision ID: b7e3c9a1d5f2
Revises: b8e4c2a6f3d9
Create Date: 2026-12-14 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b7e3c9a1d5f2'
down_revision: Union[str, Sequence[str], None] = 'b8e4c2a6f3d9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('migracoes', sa.Column('etapa_desde', sa.DateTime(), nullable=True))
    op.add_column('migracoes', sa.Column('motivo_paralisacao', sa.Text(), nullable=False, server_default=''))


def downgrade() -> None:
    op.drop_column('migracoes', 'motivo_paralisacao')
    op.drop_column('migracoes', 'etapa_desde')
