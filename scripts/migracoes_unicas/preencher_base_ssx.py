"""Preenche clientes.base_ssx a partir de dados_planilha["_chave_planilha"]
(1ª coluna da planilha de CS, que é o nome da base SSX, ex. "SSX_WEBTRAC").

Só preenche quem está VAZIO e cuja chave começa com "SSX_"; nunca sobrescreve
um base_ssx já preenchido. Chave repetida entre clientes é pulada e listada.
Depois liga as URs já importadas de cada base ao cliente.

Uso (DATABASE_URL apontando pro banco certo; rodar depois da migração c8e1f4a7d2b9):
    python -m scripts.migracoes_unicas.preencher_base_ssx            # só simula
    python -m scripts.migracoes_unicas.preencher_base_ssx --aplicar  # grava
"""
import sys
from collections import Counter

import urs_sql
from db_sql import obter_sessao
from models import Cliente


def main(aplicar):
    with obter_sessao() as s:
        clientes = s.query(Cliente).all()
        chaves = {c.id: urs_sql.normalizar_base_ssx((c.dados_planilha or {}).get("_chave_planilha")) for c in clientes}
        usadas = {c.base_ssx for c in clientes if c.base_ssx}
        repetidas = {k for k, n in Counter(v for v in chaves.values() if v).items() if n > 1}

        casaram, ja_tinham, sem_chave, conflito = [], [], [], []
        for c in clientes:
            chave = chaves[c.id]
            if c.base_ssx:
                ja_tinham.append(c)
            elif not chave or not chave.startswith("SSX_"):
                sem_chave.append(c)
            elif chave in repetidas or chave in usadas:
                conflito.append((c, chave))
            else:
                casaram.append((c, chave))

        print(f"Clientes: {len(clientes)}")
        print(f"  casaram (seriam preenchidos): {len(casaram)}")
        print(f"  já tinham base_ssx: {len(ja_tinham)}")
        print(f"  sem chave SSX_ em dados_planilha: {len(sem_chave)}")
        for c in sem_chave:
            print(f"    - {c.idcentral} | {c.cliente}")
        print(f"  chave repetida/já usada (pulados): {len(conflito)}")
        for c, chave in conflito:
            print(f"    - {c.idcentral} | {c.cliente} | {chave}")

        if not aplicar:
            print("Simulação. Rode com --aplicar para gravar.")
            s.rollback()
            return
        for c, chave in casaram:
            c.base_ssx = chave
        s.flush()
        for c, chave in casaram:
            urs_sql.ligar_base_ao_cliente(c.id, chave, sessao=s)
        print(f"{len(casaram)} cliente(s) preenchidos.")


if __name__ == "__main__":
    main("--aplicar" in sys.argv)
