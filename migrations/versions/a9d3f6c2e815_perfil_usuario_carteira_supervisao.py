"""perfil do usuário: carteira de clientes e supervisão por fase

Separa os dois papéis que a `subarea` acumulava (ver
docs/HISTORICO_DECISOES.md, 2026-12-05):
- `usuarios.tem_carteira` (bool) + `usuario_carteira_fases(usuario_id, fase)`:
  com quais clientes a pessoa trabalha. A área decide a lista: CS -> CSM /
  Implantador nas fases marcadas; Comercial -> Consultor Comercial, sem fase.
- `usuario_supervisao_fases(usuario_id, fase)`: que fases ela supervisiona
  (só sugestão de acompanhante das Flags; não dá permissão).

Dados (nada é apagado — `subarea` continua até a limpeza final):
- CS com subárea Implantação/Onboarding/Ongoing -> carteira nessa fase;
- área Comercial -> com carteira; demais áreas -> sem carteira;
- supervisão: login luiz.felipe -> onboarding, login rafaela -> ongoing
  (decisão da usuária, 2026-12-05; nomes só aqui, script de uso único);
  outros com cargo Supervisor em CS -> supervisionam a fase da subárea.

Revision ID: a9d3f6c2e815
Revises: b7e3d1f9a2c4
Create Date: 2026-12-05 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a9d3f6c2e815'
down_revision: Union[str, Sequence[str], None] = 'b7e3d1f9a2c4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CHECK_FASE = "fase IN ('implantacao', 'onboarding', 'ongoing')"
FASE_POR_SUBAREA = {"implantação": "implantacao", "implantacao": "implantacao",
                    "onboarding": "onboarding", "ongoing": "ongoing"}
SUPERVISORES_INICIAIS = {"luiz.felipe": "onboarding", "rafaela": "ongoing"}


def upgrade() -> None:
    op.add_column('usuarios', sa.Column('tem_carteira', sa.Boolean(), nullable=False, server_default=sa.false()))
    for tabela in ('usuario_carteira_fases', 'usuario_supervisao_fases'):
        op.create_table(
            tabela,
            sa.Column('usuario_id', sa.String(), nullable=False),
            sa.Column('fase', sa.String(), nullable=False),
            sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('usuario_id', 'fase'),
            sa.CheckConstraint(CHECK_FASE, name=f'ck_{tabela}_fase'),
        )
    op.create_index('ix_usuario_supervisao_fases_fase', 'usuario_supervisao_fases', ['fase'])
    _migrar_dados()


def _migrar_dados():
    conn = op.get_bind()
    carteira_t = sa.table('usuario_carteira_fases', sa.column('usuario_id', sa.String), sa.column('fase', sa.String))
    supervisao_t = sa.table('usuario_supervisao_fases', sa.column('usuario_id', sa.String), sa.column('fase', sa.String))

    usuarios = conn.execute(sa.text("SELECT id, usuario_norm, area, subarea, cargo FROM usuarios")).fetchall()
    for uid, login, area, subarea, cargo in usuarios:
        fase_subarea = FASE_POR_SUBAREA.get((subarea or "").strip().lower())
        tem_carteira = False
        if area == "CS" and fase_subarea:
            conn.execute(carteira_t.insert().values(usuario_id=uid, fase=fase_subarea))
            tem_carteira = True
        elif area == "Comercial":
            tem_carteira = True
        if tem_carteira:
            conn.execute(sa.text("UPDATE usuarios SET tem_carteira = :t WHERE id = :id"), {"t": True, "id": uid})

        fase_sup = SUPERVISORES_INICIAIS.get(login)
        if not fase_sup and (cargo or "") == "Supervisor":
            fase_sup = fase_subarea
        if fase_sup:
            if area == "CS":
                conn.execute(supervisao_t.insert().values(usuario_id=uid, fase=fase_sup))
                # Só o cargo Supervisor supervisiona (regra de 2026-12-05).
                conn.execute(sa.text("UPDATE usuarios SET cargo = 'Supervisor' WHERE id = :id"), {"id": uid})
            else:
                # Só CS supervisiona; quem não é de CS fica pra ajuste manual.
                print(f"[a9d3f6c2e815] {login}: supervisão de {fase_sup} ignorada (área {area!r}, não CS)")


def downgrade() -> None:
    op.drop_index('ix_usuario_supervisao_fases_fase', table_name='usuario_supervisao_fases')
    op.drop_table('usuario_supervisao_fases')
    op.drop_table('usuario_carteira_fases')
    op.drop_column('usuarios', 'tem_carteira')
