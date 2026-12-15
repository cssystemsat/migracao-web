"""Atualiza o VERSAO_COMMITS.txt antes de publicar (2026-12-15).

A versão do sistema em produção vem desse arquivo (o Render não conta
commits — ver versao.py). Rodar LOGO ANTES do push para a main, depois do
último commit/merge:

    .venv\\Scripts\\python.exe -m scripts.dev.atualizar_versao
        -> grava a contagem certa e faz o commit "Versão X.Y.Z"

    .venv\\Scripts\\python.exe -m scripts.dev.atualizar_versao --verificar
        -> só confere (sai com erro se o arquivo não bater com o HEAD)

O commit da versão conta também: o arquivo guarda (commits do HEAD + 1) e,
depois desse commit, o HEAD tem exatamente esse número.
"""
import subprocess
import sys

import versao


def _git(*args):
    return subprocess.run(["git", *args], cwd=versao._RAIZ, capture_output=True, text=True, check=True).stdout.strip()


def main(argv):
    total = versao.contar_commits_git()
    if total is None:
        print("Não consegui contar os commits (sem git ou clone raso). Nada feito.")
        return 1
    no_arquivo = versao.ler_arquivo_contagem()
    if "--verificar" in argv:
        if no_arquivo == total:
            print(f"OK: VERSAO_COMMITS.txt = {total} (versão {versao.montar_versao(total)}).")
            return 0
        print(f"DESATUALIZADO: arquivo = {no_arquivo}, HEAD = {total}. Rode sem --verificar.")
        return 1
    if no_arquivo == total:
        print(f"Já está certo: {total} commits, versão {versao.montar_versao(total)}.")
        return 0
    if _git("diff", "--cached", "--name-only"):
        print("Há arquivos no stage (git add) — faça o commit deles antes. Nada feito.")
        return 1
    novo = total + 1
    versao.ARQUIVO_CONTAGEM.write_text(f"{novo}\n", encoding="utf-8", newline="\n")
    rotulo = versao.montar_versao(novo)
    _git("add", "--", versao.ARQUIVO_CONTAGEM.name)
    _git("commit", "-m", f"Versão {rotulo}", "--", versao.ARQUIVO_CONTAGEM.name)
    confere = versao.contar_commits_git()
    print(f"Versão {rotulo}: VERSAO_COMMITS.txt = {novo}, HEAD = {confere}"
          + (" (OK)" if confere == novo else " (NÃO BATE — confira)"))
    return 0 if confere == novo else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
