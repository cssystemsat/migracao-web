"""Responsável principal do cliente (2027-01-02) — FONTE ÚNICA da regra.

- Em implantação: o IMPLANTADOR. O CS só apoia e não é cobrado. Sem
  implantador, o cliente fica "Sem implantador" (nunca cai no CS).
- Implantação concluída (ou cliente em Ongoing): o CS. O implantador fica só
  como histórico na Ficha. Sem CS: "Sem responsável".

Os marcos são exceção: continuam sob controle do CS, inclusive na implantação.

O vínculo com o usuário é o *_usuario_id; o nome só vale quando o cliente não
tem o id gravado (nem todo responsável tem login). As funções aceitam um
Cliente ou uma linha de consulta com as mesmas colunas. O front tem a mesma
regra em clientes-crm/dados.ts (emImplantacao e responsavelExibido).
"""
from sqlalchemy import and_, not_, or_

from models import Cliente

SEM_IMPLANTADOR = "Sem implantador"
SEM_RESPONSAVEL = "Sem responsável"
# Linhas "sem ninguém", na ordem em que aparecem no fim das listas.
SEM_NINGUEM = (SEM_IMPLANTADOR, SEM_RESPONSAVEL)

# papel -> (coluna do id, coluna do nome)
COLUNAS = {
    "implantador": ("implantador_usuario_id", "implantador_nome"),
    "csm": ("responsavel_usuario_id", "csm_nome"),
}


def em_implantacao(cliente):
    return cliente.estagio != "ongoing" and cliente.tem_implantacao is not False and not cliente.implantado


def papel_principal(cliente):
    return "implantador" if em_implantacao(cliente) else "csm"


def responsavel(cliente):
    """(usuario_id ou None, nome ou "") do responsável principal."""
    col_id, col_nome = COLUNAS[papel_principal(cliente)]
    return getattr(cliente, col_id) or None, (getattr(cliente, col_nome) or "").strip()


def nome_exibido(cliente):
    """Nome do responsável principal, ou "Sem implantador"/"Sem responsável"."""
    _, col_nome = COLUNAS[papel_principal(cliente)]
    nome = (getattr(cliente, col_nome) or "").strip()
    return nome or (SEM_IMPLANTADOR if em_implantacao(cliente) else SEM_RESPONSAVEL)


def ordem_exibicao(nome):
    """Chave de ordenação por nome, com as linhas "sem ninguém" no fim."""
    return (SEM_NINGUEM.index(nome) + 1 if nome in SEM_NINGUEM else 0, nome.lower())


def e_usuario(cliente, papel, usuario):
    """`usuario` ({"id", "nome"}) ocupa o papel ("csm"/"implantador") no cliente?"""
    col_id, col_nome = COLUNAS[papel]
    dono = getattr(cliente, col_id)
    if dono:
        return dono == usuario["id"]
    nome = (usuario.get("nome") or "").strip()
    return bool(nome) and (getattr(cliente, col_nome) or "").strip() == nome


# --- As mesmas regras em SQL ---------------------------------------------------

def sql_em_implantacao():
    return and_(Cliente.estagio != "ongoing", Cliente.tem_implantacao.is_not(False), Cliente.implantado.is_not(True))


def _sql_e_usuario(papel, usuario):
    col_id, col_nome = (getattr(Cliente, c) for c in COLUNAS[papel])
    nome = (usuario.get("nome") or "").strip()
    cond = col_id == usuario["id"]
    return or_(cond, and_(col_id.is_(None), col_nome == nome)) if nome else cond


def sql_sou_o_responsavel(usuario):
    """Filtro: clientes em que `usuario` é o responsável principal."""
    implantacao = sql_em_implantacao()
    return or_(and_(implantacao, _sql_e_usuario("implantador", usuario)),
               and_(not_(implantacao), _sql_e_usuario("csm", usuario)))
