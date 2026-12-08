"""Importação única dos cards do App Personalizado (2026-12-08): export CSV
da tabela app_kanban_cards do sistema antigo -> app_kanban_cards, já com as
etapas novas, o card único antes de "Em desenvolvimento" e a ligação com o
cadastro de clientes.

O CSV tem dados de clientes: fica FORA do repositório (não commitar).

Uso (da raiz, DATABASE_URL apontando pro banco certo):
    python -m scripts.migracoes_unicas.importar_app_kanban_cards <arquivo.csv>
        Prévia: valida e mostra o que faria, sem gravar.
    python -m scripts.migracoes_unicas.importar_app_kanban_cards <arquivo.csv> --aplicar
        Grava (só se não houver nenhum erro de validação).

Rodar de novo não duplica (upsert pelo id) e não desfaz ligação com cliente
já feita. Regras em app_personalizado_sql.py.
"""
import sys

import app_personalizado_sql as app_sql


def main(argv):
    arquivos = [a for a in argv if not a.startswith("--")]
    if len(arquivos) != 1:
        raise SystemExit(__doc__)
    aplicar = "--aplicar" in argv

    lido = app_sql.ler_csv(arquivos[0])
    erros, avisos = lido["erros"], lido["avisos"]
    print(f"Linhas válidas: {len(lido['cards'])}  ·  erros: {len(erros)}  ·  avisos: {len(avisos)}")
    for numero, ident, msg in erros:
        print(f"  ERRO linha {numero} (id {ident}): {msg}")
    for numero, ident, msg in avisos:
        print(f"  aviso linha {numero} (id {ident}): {msg}")
    if erros:
        raise SystemExit("\nNada foi gravado: corrija os erros acima no arquivo e rode de novo.")

    cards, juntados = app_sql.preparar(lido["cards"])
    for card in juntados:
        print(f"  junção: card {card['platform']} {card['id']} de {card['company_name']} descartado "
              f"(card único em {app_sql.ETAPAS[card['stage']]}, fica o {card['platform_group_id']})")

    resumo = app_sql.importar(cards, aplicar=aplicar)
    print()
    print("GRAVADO" if aplicar else "PRÉVIA (nada gravado; rode com --aplicar para gravar)")
    print(f"  cards {'criados' if aplicar else 'a criar'}: {resumo['criados']}")
    print(f"  cards {'atualizados' if aplicar else 'a atualizar'}: {resumo['atualizados']}")
    print(f"  ligados a um cliente do cadastro: {resumo['ligados']} de {len(cards)}")
    if resumo["ambiguos"]:
        print(f"\nNomes que batem com mais de um cliente — ligar à mão ({len(resumo['ambiguos'])}):")
        for nome in resumo["ambiguos"]:
            print(f"  - {nome}")
    if resumo["nao_casados"]:
        print(f"\nEmpresas sem cliente com o mesmo nome — ligar à mão ({len(resumo['nao_casados'])}):")
        for nome in resumo["nao_casados"]:
            print(f"  - {nome}")
    if aplicar:
        print(f"\nTotal na tabela agora: {app_sql.contar_por()}")


if __name__ == "__main__":
    main(sys.argv[1:])
