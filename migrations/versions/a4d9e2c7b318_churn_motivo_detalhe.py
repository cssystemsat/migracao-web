"""churn: motivo vira lista fechada + motivo_detalhe

Coluna nova `cliente_churn.motivo_detalhe` (texto livre). O motivo do
cancelamento passa a ser um dos 12 de clientes_sql.CHURN_MOTIVOS. O texto
livre dos cancelamentos já registrados pela Ficha vai pro detalhe, e o
motivo fica "" (sem categoria) até a usuária escolher um da lista.

Compatível com o código antigo (coluna nova com default; o código antigo
não a lê). Aplicar logo antes do deploy, por quem aplica migração em
produção (CONTRIBUTING.md).

Revision ID: a4d9e2c7b318
Revises: f6b2d8e4a1c7
Create Date: 2026-12-06 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a4d9e2c7b318'
down_revision: Union[str, Sequence[str], None] = 'f6b2d8e4a1c7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Cópia fixa da lista de hoje (migração não importa código do app, que muda).
MOTIVOS = (
    "Adaptação do sistema",
    "Discordância contratual (técnica)",
    "Discordância contratual (valores)",
    "Falha interna",
    "Fechamento da empresa",
    "Migração para concorrente",
    "Migração para sistema próprio",
    "Não evoluiu no mercado",
    "Não viu valor no produto",
    "Problemas pessoais/empresariais",
    "Sem contato e se torna inadimplente",
    "Venda de carteira",
)


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'cliente_churn',
        sa.Column('motivo_detalhe', sa.Text(), nullable=False, server_default=''),
    )
    churn = sa.table(
        'cliente_churn',
        sa.column('motivo_cancelamento', sa.Text()),
        sa.column('motivo_detalhe', sa.Text()),
    )
    op.execute(
        churn.update()
        .where(churn.c.motivo_cancelamento.notin_(MOTIVOS))
        .where(churn.c.motivo_cancelamento != '')
        .values(motivo_detalhe=churn.c.motivo_cancelamento, motivo_cancelamento='')
    )


def downgrade() -> None:
    """Downgrade schema."""
    churn = sa.table(
        'cliente_churn',
        sa.column('motivo_cancelamento', sa.Text()),
        sa.column('motivo_detalhe', sa.Text()),
    )
    op.execute(
        churn.update()
        .where(churn.c.motivo_cancelamento == '')
        .values(motivo_cancelamento=churn.c.motivo_detalhe)
    )
    op.drop_column('cliente_churn', 'motivo_detalhe')
