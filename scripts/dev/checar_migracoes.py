"""Confere, antes de mexer no schema de produção, se as migrações locais
são exatamente as da main do GitHub (origin/main). Ver CONTRIBUTING.md, seção 4.

Motivo (2026-12-08): uma migração aplicada em produção antes de chegar ao
GitHub deixou a produção numa revisão que só existia num computador. A outra
pessoa criou outra migração a partir do mesmo ponto, e o Alembic não conseguiu
aplicá-la ("Can't locate revision").

Usado pelo scripts.dev.em_producao em `alembic upgrade/downgrade/stamp`.
Também roda sozinho (só lê):
    .venv/Scripts/python.exe -m scripts.dev.checar_migracoes
"""
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
PASTA = "migrations/versions"
REF = "origin/main"


def _git(raiz, *args):
    return subprocess.run(
        ["git", *args], cwd=raiz, capture_output=True, text=True, encoding="utf-8",
    )


def _hashes_na_ref(raiz, ref):
    """{nome do arquivo: hash do blob} das migrações em `ref`."""
    r = _git(raiz, "ls-tree", ref, PASTA + "/")
    if r.returncode != 0:
        raise RuntimeError(f"não consegui ler {ref}: {r.stderr.strip()}")
    hashes = {}
    for linha in r.stdout.splitlines():
        info, caminho = linha.split("\t", 1)
        nome = caminho.rsplit("/", 1)[-1]
        if nome.endswith(".py"):
            hashes[nome] = info.split()[2]
    return hashes


def _hash_local(raiz, arquivo):
    # hash-object aplica os mesmos filtros do `git add` (CRLF -> LF), então o
    # mesmo conteúdo dá o mesmo hash em Windows e no GitHub.
    rel = arquivo.relative_to(raiz).as_posix()
    r = _git(raiz, "hash-object", "--path", rel, rel)
    if r.returncode != 0:
        raise RuntimeError(f"não consegui ler {rel}: {r.stderr.strip()}")
    return r.stdout.strip()


def problemas(raiz=RAIZ, ref=REF):
    """Lista de problemas (vazia = migrações locais iguais às de `ref`)."""
    raiz = Path(raiz)
    na_ref = _hashes_na_ref(raiz, ref)
    locais = {p.name: p for p in sorted((raiz / PASTA).glob("*.py"))}
    saida = []
    for nome, arquivo in locais.items():
        if nome not in na_ref:
            saida.append(f"{nome}: não está na {ref}")
        elif _hash_local(raiz, arquivo) != na_ref[nome]:
            saida.append(f"{nome}: diferente da versão na {ref}")
    for nome in sorted(set(na_ref) - set(locais)):
        saida.append(f"{nome}: está na {ref} e falta aqui (faça git pull)")
    return saida


def exigir_iguais_a_main(raiz=RAIZ, buscar=True, ref=REF):
    """Encerra (SystemExit) se as migrações locais não forem as da origin/main."""
    if buscar:
        r = _git(raiz, "fetch", "-q", "origin", "main")
        if r.returncode != 0:
            raise SystemExit(
                "Cancelado: não consegui atualizar a origin/main (sem internet?). "
                "Sem isso não dá para conferir as migrações.\n" + r.stderr.strip()
            )
    try:
        lista = problemas(raiz, ref)
    except RuntimeError as erro:
        raise SystemExit(f"Cancelado: {erro}")
    if lista:
        raise SystemExit(
            "Cancelado: as migrações daqui não são as mesmas da main do GitHub.\n  - "
            + "\n  - ".join(lista)
            + "\n\nMigração só vai para produção depois de estar na main "
            "(CONTRIBUTING.md, seção 4). Se ela ainda não pode ir junto com o "
            "código, mande só o arquivo da migração num PR pequeno."
        )


if __name__ == "__main__":
    exigir_iguais_a_main()
    print("OK: migrações locais iguais às da origin/main.", file=sys.stderr)
