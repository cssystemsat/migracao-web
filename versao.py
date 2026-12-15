"""Versão do sistema (2026-12-15), mostrada no canto inferior esquerdo.

Regra (decisão da usuária):
- MAIOR.MENOR.N, calculada pela quantidade de commits do repositório.
- N vai de 1 a 99; no commit seguinte a MENOR sobe 1 e N recomeça em 1
  (1.0.99 -> 1.1.1).
- A MAIOR só muda quando o time decidir (ex.: "subir para a 2.0"). Para isso:
  VERSAO_MAIOR = 2 e COMMITS_ANTES_DA_MAIOR = quantidade de commits naquele
  momento — a contagem recomeça e aparece 2.0.0 até o próximo commit.
"""
import os
import subprocess
from functools import lru_cache
from pathlib import Path

VERSAO_MAIOR = 1
COMMITS_ANTES_DA_MAIOR = 0
COMMITS_POR_MENOR = 99

_RAIZ = Path(__file__).resolve().parent


def montar_versao(total_commits, maior=VERSAO_MAIOR, base=COMMITS_ANTES_DA_MAIOR, por_menor=COMMITS_POR_MENOR):
    n = int(total_commits) - int(base)
    if n <= 0:
        return f"{maior}.0.0"
    return f"{maior}.{(n - 1) // por_menor}.{(n - 1) % por_menor + 1}"


def _contar_commits():
    """Commits até o HEAD (git). Sem git (ou clone raso), tenta a variável
    VERSAO_COMMITS; sem nada, None."""
    try:
        raso = subprocess.run(
            ["git", "rev-parse", "--is-shallow-repository"],
            cwd=_RAIZ, capture_output=True, text=True, timeout=5,
        )
        if raso.returncode == 0 and raso.stdout.strip() != "true":
            r = subprocess.run(
                ["git", "rev-list", "--count", "HEAD"],
                cwd=_RAIZ, capture_output=True, text=True, timeout=5,
            )
            if r.returncode == 0 and r.stdout.strip().isdigit():
                return int(r.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        pass
    valor = os.environ.get("VERSAO_COMMITS", "").strip()
    return int(valor) if valor.isdigit() else None


@lru_cache(maxsize=1)
def versao_atual():
    """Calculada uma vez por processo (o código só muda num deploy novo).
    Vazio se não der pra contar — melhor não mostrar do que mostrar errado."""
    total = _contar_commits()
    return montar_versao(total) if total is not None else ""
