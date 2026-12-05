"""cria flags (ocorrências), flag_eventos e flag_acompanhantes + migra flags atuais

Cada cliente com `flag` preenchida vira uma ocorrência (aberta_em = data da
migração, data_aproximada = true):
- cliente em churn            -> ocorrência ENCERRADA, desfecho virou_churn;
- flag_status == "resolvida"  -> ocorrência ENCERRADA, desfecho resolvida;
- demais                      -> ocorrência ABERTA com o status atual.
Nas encerradas, cliente.flag (e espelhos legados) é limpo. Acompanhantes das
abertas = supervisor(es) da fase do cliente (usuario_supervisao_fases, criada
na a9d3f6c2e815).

Reescrita em 2026-12-05 antes de ir pra produção: não cria mais
`usuarios.supervisor_fase` — a supervisão virou tabela própria.

Revision ID: c4f8a2d6b913
Revises: a9d3f6c2e815
Create Date: 2026-12-05 00:00:00.000000

"""
from datetime import datetime, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c4f8a2d6b913'
down_revision: Union[str, Sequence[str], None] = 'a9d3f6c2e815'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NIVEL = {"Yellow Flag": "yellow", "Red Flag": "red", "Black Flag": "black"}
STATUS_ABERTA = ("nova", "plano", "tratativa", "escalonar", "fora_setor")
PROBLEMA_VAZIO = "(não registrado antes da migração)"


def upgrade() -> None:
    op.create_table(
        'flags',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('cliente_id', sa.Integer(), nullable=False),
        sa.Column('nivel', sa.String(), nullable=False),
        sa.Column('status', sa.String(), nullable=False, server_default='nova'),
        sa.Column('status_desde', sa.DateTime(timezone=True), nullable=False),
        sa.Column('problema', sa.Text(), nullable=False),
        sa.Column('plano_acao', sa.Text(), nullable=False, server_default=''),
        sa.Column('prazo', sa.String(), nullable=False, server_default=''),
        sa.Column('aberta_por_id', sa.String(), nullable=True),
        sa.Column('aberta_por_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('aberta_em', sa.DateTime(timezone=True), nullable=False),
        sa.Column('data_aproximada', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('responsavel_usuario_id', sa.String(), nullable=True),
        sa.Column('responsavel_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('encerrada_em', sa.DateTime(timezone=True), nullable=True),
        sa.Column('resolucao', sa.Text(), nullable=False, server_default=''),
        sa.Column('desfecho', sa.String(), nullable=False, server_default=''),
        sa.Column('caminho', sa.String(), nullable=False, server_default=''),
        sa.ForeignKeyConstraint(['cliente_id'], ['clientes.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['responsavel_usuario_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_flags_cliente_id', 'flags', ['cliente_id'])
    op.create_index('ix_flags_aberta_em', 'flags', ['aberta_em'])
    op.create_index('ix_flags_encerrada_em', 'flags', ['encerrada_em'])
    op.create_index(
        'uq_flags_cliente_aberta', 'flags', ['cliente_id'], unique=True,
        postgresql_where=sa.text('encerrada_em IS NULL'),
        sqlite_where=sa.text('encerrada_em IS NULL'),
    )

    op.create_table(
        'flag_eventos',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('flag_id', sa.Integer(), nullable=False),
        sa.Column('tipo', sa.String(), nullable=False),
        sa.Column('de', sa.String(), nullable=False, server_default=''),
        sa.Column('para', sa.String(), nullable=False, server_default=''),
        sa.Column('autor_id', sa.String(), nullable=True),
        sa.Column('autor_nome', sa.String(), nullable=False, server_default=''),
        sa.Column('data', sa.DateTime(timezone=True), nullable=False),
        sa.Column('texto', sa.Text(), nullable=False, server_default=''),
        sa.ForeignKeyConstraint(['flag_id'], ['flags.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_flag_eventos_flag_id', 'flag_eventos', ['flag_id'])

    op.create_table(
        'flag_acompanhantes',
        sa.Column('flag_id', sa.Integer(), nullable=False),
        sa.Column('usuario_id', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['flag_id'], ['flags.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('flag_id', 'usuario_id'),
    )
    op.create_index('ix_flag_acompanhantes_usuario_id', 'flag_acompanhantes', ['usuario_id'])

    _migrar_flags_atuais()


def _migrar_flags_atuais():
    conn = op.get_bind()
    agora = datetime.now(timezone.utc)

    flags_t = sa.table(
        'flags',
        sa.column('id', sa.Integer), sa.column('cliente_id', sa.Integer), sa.column('nivel', sa.String),
        sa.column('status', sa.String), sa.column('status_desde', sa.DateTime(timezone=True)),
        sa.column('problema', sa.Text), sa.column('plano_acao', sa.Text), sa.column('prazo', sa.String),
        sa.column('aberta_por_id', sa.String), sa.column('aberta_por_nome', sa.String),
        sa.column('aberta_em', sa.DateTime(timezone=True)), sa.column('data_aproximada', sa.Boolean),
        sa.column('responsavel_usuario_id', sa.String), sa.column('responsavel_nome', sa.String),
        sa.column('encerrada_em', sa.DateTime(timezone=True)), sa.column('resolucao', sa.Text),
        sa.column('desfecho', sa.String), sa.column('caminho', sa.String),
    )
    eventos_t = sa.table(
        'flag_eventos',
        sa.column('flag_id', sa.Integer), sa.column('tipo', sa.String), sa.column('de', sa.String),
        sa.column('para', sa.String), sa.column('autor_id', sa.String), sa.column('autor_nome', sa.String),
        sa.column('data', sa.DateTime(timezone=True)), sa.column('texto', sa.Text),
    )
    acomp_t = sa.table('flag_acompanhantes', sa.column('flag_id', sa.Integer), sa.column('usuario_id', sa.String))

    em_churn = {r[0] for r in conn.execute(sa.text("SELECT cliente_id FROM cliente_churn"))}
    supervisores = {}
    for uid, fase in conn.execute(sa.text(
        "SELECT u.id, s.fase FROM usuarios u JOIN usuario_supervisao_fases s ON s.usuario_id = u.id "
        "WHERE u.ativo = :t ORDER BY u.usuario"
    ), {"t": True}):
        supervisores.setdefault(fase, []).append(uid)

    clientes = conn.execute(sa.text(
        "SELECT id, flag, flag_status, flag_problema, flag_prazo, responsavel_usuario_id, csm_nome, estagio "
        "FROM clientes WHERE flag IN ('Yellow Flag', 'Red Flag', 'Black Flag')"
    )).fetchall()

    for cid, flag, status, problema, prazo, resp_id, csm, estagio in clientes:
        nivel = NIVEL[flag]
        status = (status or "").strip() or "nova"
        if cid in em_churn:
            desfecho = "virou_churn"
        elif status == "resolvida":
            desfecho = "resolvida"
        else:
            desfecho = ""
        if not desfecho and status not in STATUS_ABERTA:
            status = "nova"
        encerrada = bool(desfecho)
        caminho = nivel + ({"virou_churn": ">churn", "resolvida": ">resolvida"}.get(desfecho, ""))
        resolucao = ""
        if desfecho == "virou_churn":
            resolucao = "Encerrada na migração: cliente já estava em churn."
        elif desfecho == "resolvida":
            resolucao = "Encerrada na migração: estava na coluna Resolvida do quadro antigo."

        flag_id = conn.execute(flags_t.insert().values(
            cliente_id=cid, nivel=nivel, status="resolvida" if encerrada else status, status_desde=agora,
            problema=(problema or "").strip() or PROBLEMA_VAZIO, plano_acao="", prazo=(prazo or "")[:10],
            aberta_por_id=None, aberta_por_nome="Migração", aberta_em=agora, data_aproximada=True,
            responsavel_usuario_id=resp_id, responsavel_nome=csm or "",
            encerrada_em=agora if encerrada else None, resolucao=resolucao, desfecho=desfecho, caminho=caminho,
        ).returning(flags_t.c.id)).scalar_one()

        conn.execute(eventos_t.insert().values(
            flag_id=flag_id, tipo="abertura", de="", para=nivel, autor_id=None, autor_nome="Migração",
            data=agora, texto="Flag migrada do controle antigo (data de abertura aproximada).",
        ))
        if encerrada:
            conn.execute(eventos_t.insert().values(
                flag_id=flag_id, tipo="encerramento", de=status, para=desfecho, autor_id=None,
                autor_nome="Migração", data=agora, texto=resolucao,
            ))
            conn.execute(sa.text(
                "UPDATE clientes SET flag = '', flag_status = '', flag_problema = '', flag_prazo = '' WHERE id = :id"
            ), {"id": cid})
        else:
            for uid in supervisores.get((estagio or "").strip().lower(), []):
                conn.execute(acomp_t.insert().values(flag_id=flag_id, usuario_id=uid))


def downgrade() -> None:
    # Não devolve as flags encerradas na migração pro cliente (informação de
    # "virou churn"/"resolvida" fica perdida no downgrade) — só derruba as tabelas.
    op.drop_index('ix_flag_acompanhantes_usuario_id', table_name='flag_acompanhantes')
    op.drop_table('flag_acompanhantes')
    op.drop_index('ix_flag_eventos_flag_id', table_name='flag_eventos')
    op.drop_table('flag_eventos')
    op.drop_index('uq_flags_cliente_aberta', table_name='flags')
    op.drop_index('ix_flags_encerrada_em', table_name='flags')
    op.drop_index('ix_flags_aberta_em', table_name='flags')
    op.drop_index('ix_flags_cliente_id', table_name='flags')
    op.drop_table('flags')
