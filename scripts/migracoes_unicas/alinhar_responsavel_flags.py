"""Correção única da regra de responsável principal (2027-01-02): flags ABERTAS
gravadas com o CS em cliente em implantação passam para o implantador (ou ficam
sem responsável, se não houver). Cada flag mudada ganha um evento na linha do
tempo dela. Não mexe em flag encerrada nem no cliente. Rodar de novo não repete.

Uso (em produção, sempre pelo scripts.dev.em_producao):
    python -m scripts.migracoes_unicas.alinhar_responsavel_flags            # só mostra
    python -m scripts.migracoes_unicas.alinhar_responsavel_flags --aplicar  # grava
"""
import sys

import flags_sql
import responsavel_sql
from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, Flag

AUTOR = (None, "Correção do responsável")
TEXTO = "Regra de responsável principal: em implantação, o implantador; depois, o CS"


def _abertas(sessao):
    return (sessao.query(Flag, Cliente).join(Cliente, Cliente.id == Flag.cliente_id)
            .filter(Flag.encerrada_em.is_(None)).order_by(Cliente.cliente, Flag.id))


def simular():
    """-> (linhas, total de flags abertas). Uma linha por flag que mudaria."""
    with obter_sessao_leitura() as s:
        linhas, total = [], 0
        for flag, cliente in _abertas(s):
            total += 1
            novo_id, novo_nome = responsavel_sql.responsavel(cliente)
            if (flag.responsavel_usuario_id, (flag.responsavel_nome or "").strip()) == (novo_id, novo_nome):
                continue
            linhas.append({"flag_id": flag.id, "idcentral": cliente.idcentral, "cliente": cliente.cliente,
                           "nivel": flag.nivel, "em_implantacao": responsavel_sql.em_implantacao(cliente),
                           "de": flag.responsavel_nome or "(vazio)", "para": responsavel_sql.nome_exibido(cliente)})
        return linhas, total


def aplicar():
    """Grava tudo numa transação só. -> nº de flags que trocaram de pessoa."""
    with obter_sessao() as s:
        return sum(1 for flag, cliente in _abertas(s).all()
                   if flags_sql.gravar_responsavel(s, flag, cliente, AUTOR, texto=TEXTO))


def main(argumentos):
    linhas, total = simular()
    for l in linhas:
        fase = "em implantação" if l["em_implantacao"] else "implantado"
        mudanca = f"{l['de']} -> {l['para']}" if l["de"] != l["para"] else f"{l['de']} (só o vínculo com o usuário)"
        print(f"{l['idcentral']} | {l['cliente']} | {l['nivel']} | {fase} | {mudanca}")
    print(f"{len(linhas)} de {total} flag(s) aberta(s) a ajustar.")
    if "--aplicar" in argumentos:
        print(f"Gravado: {aplicar()} flag(s) trocaram de responsável.")
    else:
        print("Simulação: nada foi gravado. Rode com --aplicar para gravar.")


if __name__ == "__main__":
    main(sys.argv[1:])
