"""Correção única do deploy do perfil do usuário (2026-12-05): clientes
ativos cujo CSM não tem carteira na fase atual ficam SEM CSM (pendentes pro
adm escolher), com a saída registrada no histórico de cada cliente.

Uso (DATABASE_URL apontando pro banco certo):
    python -m scripts.migracoes_unicas.liberar_csm_fora_da_fase            # só lista
    python -m scripts.migracoes_unicas.liberar_csm_fora_da_fase --aplicar  # grava
"""
import sys

import app
import auditoria
import transferencia_sql
from db_sql import obter_sessao_leitura
from models import Cliente, ClienteChurn, Usuario
import usuarios_sql
from sqlalchemy import select


def _listar():
    casos = []
    with obter_sessao_leitura() as s:
        for c in s.query(Cliente).filter(Cliente.responsavel_usuario_id.isnot(None),
                                         Cliente.id.not_in(select(ClienteChurn.cliente_id))):
            u = s.get(Usuario, c.responsavel_usuario_id)
            atrib = usuarios_sql.atribuicoes_de(s, u) if u else {}
            if not (u and usuarios_sql.carteira_cobre(transferencia_sql._vinculo("csm", c), u.area, atrib)):
                casos.append((c.idcentral, c.cliente, c.estagio, c.csm_nome))
    return casos


if "--aplicar" not in sys.argv:
    for caso in _listar():
        print(" | ".join(str(x) for x in caso))
    print("Simulação. Rode com --aplicar para gravar.")
    raise SystemExit

with app.app.test_request_context():
    from flask import session
    session["app_usuario_nome"] = "Correção de deploy"
    liberados = transferencia_sql.liberar_csm_fora_da_fase()
    for lib in liberados:
        auditoria.registrar_trocas_responsavel(
            cliente_id=lib["cliente_id"], idcentral=lib["idcentral"], cliente_nome=lib["cliente"],
            trocas=[("csm", lib["de"], "")], origem="mudanca_fase",
            motivo="CSM sem carteira na fase atual do cliente (correção do deploy)")
        print(f"{lib['idcentral']} | {lib['cliente']} | saiu: {lib['de']}")
print(f"{len(liberados)} cliente(s) ficaram sem CSM.")
