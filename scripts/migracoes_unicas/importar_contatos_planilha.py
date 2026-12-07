"""Importação inicial do Controle de contatos ativos (2026-12-07): a data do
último contato que o sistema antigo (kanban_dashboard_dev) gravava na
planilha principal de CS vira UM registro por cliente em contatos_ativos
(origem='importado_planilha', sem usuário).

Fonte: planilha de CS (rotas/ferramentas.py, PLANILHA_CS_URL e
PLANILHA_CS_ONGOING_URL) — abas Marcos (gid=0) e Ongoing (gid=1152476970).
Coluna B = nome do cliente, coluna L = data do último contato (dd/mm/aaaa).
Lidas pela POSIÇÃO, não pelo cabeçalho (o botão antigo gravava em K/L).

Fora da "Sincronizar Planilha" de propósito: roda uma vez só.

Uso (DATABASE_URL apontando pro banco certo):
    python -m scripts.migracoes_unicas.importar_contatos_planilha
        Prévia: não grava. Mostra quantos seriam criados e os nomes que não
        casaram (revisão manual).
    python -m scripts.migracoes_unicas.importar_contatos_planilha --aplicar
        Grava.

Casamento pelo nome do cliente (sem acento/maiúscula/espaços extras) com
clientes ATIVOS. Nome que bate com mais de um cliente fica de fora (listado
como ambíguo). Cliente nas duas abas: vale a data mais recente. Rodar de novo
não duplica (cliente que já tem registro importado é pulado).
"""
import sys
from datetime import date, datetime

import contatos_sql
from rotas.ferramentas import PLANILHA_CS_ONGOING_URL, PLANILHA_CS_URL, _buscar_planilha_cs

COLUNA_NOME = 1   # B
COLUNA_DATA = 11  # L


def _parse_data(texto):
    texto = str(texto or "").strip()
    if not texto:
        return None
    for formato in ("%d/%m/%Y", "%d/%m/%y", "%Y-%m-%d"):
        try:
            dia = datetime.strptime(texto, formato).date()
        except ValueError:
            continue
        return dia if dia <= date.today() else None
    return None


def ler_pares():
    pares, invalidas = [], []
    for aba, url in (("Marcos", PLANILHA_CS_URL), ("Ongoing", PLANILHA_CS_ONGOING_URL)):
        df = _buscar_planilha_cs(url)
        if df.shape[1] <= COLUNA_DATA:
            raise SystemExit(f"Aba {aba}: planilha tem só {df.shape[1]} colunas; esperava a L.")
        print(f"Aba {aba}: coluna B = {df.columns[COLUNA_NOME]!r}, coluna L = {df.columns[COLUNA_DATA]!r}")
        for _, linha in df.iterrows():
            nome = str(linha.iloc[COLUNA_NOME] or "").strip()
            bruto = str(linha.iloc[COLUNA_DATA] or "").strip()
            if not nome:
                continue
            dia = _parse_data(bruto)
            if bruto and dia is None:
                invalidas.append(f"{aba}: {nome} -> {bruto!r}")
            pares.append((nome, dia))
    return pares, invalidas


def main(argv):
    aplicar = "--aplicar" in argv
    pares, invalidas = ler_pares()
    resumo = contatos_sql.importar_ultimos_contatos(pares, aplicar=aplicar)
    print()
    print("GRAVADO" if aplicar else "PRÉVIA (nada gravado; rode com --aplicar para gravar)")
    print(f"  linhas lidas: {len(pares)}")
    print(f"  registros {'criados' if aplicar else 'a criar'}: {resumo['criados']}")
    print(f"  já existiam: {resumo['ja_existiam']}")
    print(f"  sem data (ou data inválida/futura): {resumo['sem_data']}")
    if invalidas:
        print(f"\nDatas que não foram entendidas ({len(invalidas)}):")
        for i in invalidas:
            print(f"  - {i}")
    if resumo["ambiguos"]:
        print(f"\nNomes que batem com mais de um cliente ({len(resumo['ambiguos'])}):")
        for n in sorted(set(resumo["ambiguos"])):
            print(f"  - {n}")
    if resumo["nao_casados"]:
        print(f"\nNomes sem cliente ativo correspondente — revisar à mão ({len(resumo['nao_casados'])}):")
        for n in sorted(set(resumo["nao_casados"]), key=str.lower):
            print(f"  - {n}")


if __name__ == "__main__":
    main(sys.argv[1:])
