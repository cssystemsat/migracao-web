"""Etapa 1 do "responsável por código" (2026-12-14): preenche o código do
usuário (responsavel/implantador/vendedor_usuario_id) nos clientes que só
têm o nome em texto, para a ligação cliente <-> usuário deixar de depender
do nome. Não apaga nada; regrava o nome mostrado com o nome atual do usuário.

Relatório:
  PREENCHER  nome casa com um usuário (nome de exibição ou login, sem acento/maiúscula)
  SEM_USUARIO nome não casa com nenhum usuário — revisar à mão
  LIMPAR     pessoa que saiu (SAIRAM): com --aplicar, apaga o nome (fica sem responsável)
  DIVERGENTE já tem código, mas o nome gravado difere do nome de exibição atual
             (com --aplicar, regrava o nome atual do usuário — o código é que vale)

Uso (DATABASE_URL apontando pro banco certo; faça backup antes em produção):
    python -m scripts.migracoes_unicas.preencher_codigo_responsavel            # só lista
    python -m scripts.migracoes_unicas.preencher_codigo_responsavel --aplicar  # grava
"""
import sys
import unicodedata

from db_sql import obter_sessao
from models import Cliente, Usuario

PAPEIS = (
    ("CS", "responsavel_usuario_id", "csm_nome"),
    ("Implantador", "implantador_usuario_id", "implantador_nome"),
    ("Comercial", "vendedor_usuario_id", "vendedor_nome"),
)


# Decisões da usuária sobre a listagem de produção (2026-12-15):
# grafia antiga -> nome de exibição/login do usuário certo.
APELIDOS = {"luis": "luiz", "patricia": "patricia fernandes"}
# Pessoas que saíram da empresa: o cliente fica sem responsável (pendente).
SAIRAM = {"carlos braga", "fernanda"}


def _n(t):
    return unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().strip().lower()


def main(aplicar):
    contagem = {"PREENCHER": 0, "SEM_USUARIO": 0, "DIVERGENTE": 0}
    with obter_sessao() as s:
        usuarios = s.query(Usuario).all()
        por_id = {u.id: u for u in usuarios}
        por_nome = {}
        # Nome de exibição tem prioridade sobre login em caso de colisão.
        for u in usuarios:
            if u.usuario:
                por_nome.setdefault(_n(u.usuario), u)
        for u in usuarios:
            if u.nome_responsavel:
                por_nome[_n(u.nome_responsavel)] = u

        for c in s.query(Cliente).order_by(Cliente.cliente).all():
            for papel, col_id, col_nome in PAPEIS:
                uid, nome = getattr(c, col_id), (getattr(c, col_nome) or "").strip()
                if uid:
                    u = por_id.get(uid)
                    atual = (u.nome_responsavel or u.usuario) if u else ""
                    if nome and _n(nome) != _n(atual):
                        contagem["DIVERGENTE"] += 1
                        print(f"DIVERGENTE  | {papel:11} | {c.idcentral} | {c.cliente} | gravado: {nome} | usuário: {atual}")
                        if aplicar:
                            setattr(c, col_nome, atual)
                    continue
                if not nome:
                    continue
                if _n(nome) in SAIRAM:
                    contagem["LIMPAR"] = contagem.get("LIMPAR", 0) + 1
                    print(f"LIMPAR      | {papel:11} | {c.idcentral} | {c.cliente} | {nome} (saiu)")
                    if aplicar:
                        setattr(c, col_nome, "")
                    continue
                u = por_nome.get(_n(nome)) or por_nome.get(APELIDOS.get(_n(nome), ""))
                if u:
                    contagem["PREENCHER"] += 1
                    print(f"PREENCHER   | {papel:11} | {c.idcentral} | {c.cliente} | {nome} -> {u.usuario}")
                    if aplicar:
                        setattr(c, col_id, u.id)
                        setattr(c, col_nome, u.nome_responsavel or u.usuario)
                else:
                    contagem["SEM_USUARIO"] += 1
                    print(f"SEM_USUARIO | {papel:11} | {c.idcentral} | {c.cliente} | {nome}")
        if not aplicar:
            s.rollback()

    print(" · ".join(f"{k}: {v}" for k, v in contagem.items()))
    print("Gravado." if aplicar else "Simulação. Rode com --aplicar para gravar.")


if __name__ == "__main__":
    main("--aplicar" in sys.argv)
