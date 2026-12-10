"""flags: novas colunas do quadro (2026-12-10)

O quadro passa a ter: Nova Flag, Plano de ação feito, Em tratativa,
Encaminhado ao comercial, Coordenação/Gerência de CS, Futuro Churn e
Resolvida. Saem "Precisa escalonar" (escalonar) e "Fora do setor"
(fora_setor): as flags ABERTAS nesses status vão para "Em tratativa"
(decisão do usuário), com um evento mudou_status na linha do tempo de cada
uma, e o espelho legado clientes.flag_status acompanha.

Só dados (o status é texto livre; nenhuma coluna muda). Pode rodar antes ou
depois do código novo subir: o código antigo mostra essas flags em Em
tratativa, e o novo também (status desconhecido cai em Em tratativa).
O downgrade não desfaz: não há como saber de que coluna cada uma veio
(os eventos guardam, se precisar).

Revision ID: e5b1c9d3a7f4
Revises: d4f8a1c6e2b9
Create Date: 2026-12-10 00:00:00.000000

"""
from datetime import datetime, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e5b1c9d3a7f4'
down_revision: Union[str, Sequence[str], None] = 'd4f8a1c6e2b9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

REMOVIDOS = ("escalonar", "fora_setor")
DESTINO = "tratativa"
TEXTO = "Coluna removida do quadro de Flags; a flag foi para Em tratativa."


def upgrade() -> None:
    conn = op.get_bind()
    agora = datetime.now(timezone.utc)
    flags = conn.execute(
        sa.text("SELECT id, cliente_id, status FROM flags WHERE encerrada_em IS NULL AND status IN ('escalonar', 'fora_setor')")
    ).fetchall()
    for flag_id, cliente_id, status in flags:
        conn.execute(
            sa.text(
                "INSERT INTO flag_eventos (flag_id, tipo, de, para, autor_id, autor_nome, data, texto) "
                "VALUES (:flag_id, 'mudou_status', :de, :para, NULL, 'Sistema', :data, :texto)"
            ),
            {"flag_id": flag_id, "de": status, "para": DESTINO, "data": agora, "texto": TEXTO},
        )
        conn.execute(
            sa.text("UPDATE flags SET status = :para, status_desde = :data WHERE id = :id"),
            {"para": DESTINO, "data": agora, "id": flag_id},
        )
        conn.execute(
            sa.text("UPDATE clientes SET flag_status = :para WHERE id = :id AND flag_status IN ('escalonar', 'fora_setor')"),
            {"para": DESTINO, "id": cliente_id},
        )
    print(f"Flags movidas para Em tratativa: {len(flags)}")


def downgrade() -> None:
    # Não desfaz (ver docstring): os eventos mudou_status guardam a coluna de origem.
    pass
