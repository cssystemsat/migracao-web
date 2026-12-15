"""Versão do sistema (2026-12-15), mostrada no canto inferior esquerdo.

Regra (decisão da usuária):
- MAIOR.MENOR.N, calculada pela quantidade de commits do repositório.
- N vai de 1 a 99; no commit seguinte a MENOR sobe 1 e N recomeça em 1
  (1.0.99 -> 1.1.1).
- A MAIOR só muda quando o time decidir (ex.: "subir para a 2.0"). Para isso:
  VERSAO_MAIOR = 2 e COMMITS_ANTES_DA_MAIOR = quantidade de commits naquele
  momento — a contagem recomeça e aparece 2.0.0 até o próximo commit.

De onde vem a contagem, em ordem:
1. git local (`git rev-list --count HEAD`) — máquina de desenvolvimento.
2. API do GitHub com o commit que o Render informa (RENDER_GIT_COMMIT e
   RENDER_GIT_REPO_SLUG) — no Render o clone não tem o histórico inteiro.
   O repositório é público, então não precisa de token.
3. Variável VERSAO_COMMITS (número fixo, último recurso).
"""
import json
import os
import re
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

VERSAO_MAIOR = 1
COMMITS_ANTES_DA_MAIOR = 0
COMMITS_POR_MENOR = 99

_RAIZ = Path(__file__).resolve().parent
_TENTAR_DE_NOVO_SEG = 600  # sem versão: tenta contar de novo a cada 10 min
_GITHUB_TIMEOUT_SEG = 4


def montar_versao(total_commits, maior=VERSAO_MAIOR, base=COMMITS_ANTES_DA_MAIOR, por_menor=COMMITS_POR_MENOR):
    n = int(total_commits) - int(base)
    if n <= 0:
        return f"{maior}.0.0"
    return f"{maior}.{(n - 1) // por_menor}.{(n - 1) % por_menor + 1}"


def _contar_commits_git():
    try:
        raso = subprocess.run(
            ["git", "rev-parse", "--is-shallow-repository"],
            cwd=_RAIZ, capture_output=True, text=True, timeout=5,
        )
        if raso.returncode != 0 or raso.stdout.strip() == "true":
            return None
        r = subprocess.run(
            ["git", "rev-list", "--count", "HEAD"],
            cwd=_RAIZ, capture_output=True, text=True, timeout=5,
        )
        if r.returncode == 0 and r.stdout.strip().isdigit():
            return int(r.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        pass
    return None


def _contar_commits_github():
    """Total de commits até o commit do deploy, pela API do GitHub: pedindo 1
    commit por página, o número da última página (cabeçalho Link) é o total."""
    commit = os.environ.get("RENDER_GIT_COMMIT", "").strip()
    repo = os.environ.get("RENDER_GIT_REPO_SLUG", "").strip()
    if not commit or not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        return None
    url = f"https://api.github.com/repos/{repo}/commits?sha={commit}&per_page=1"
    pedido = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json",
        "User-Agent": "migracao-web-versao",
    })
    try:
        with urllib.request.urlopen(pedido, timeout=_GITHUB_TIMEOUT_SEG) as resp:
            link = resp.headers.get("Link", "") or ""
            ultima = re.search(r'[?&]page=(\d+)>;\s*rel="last"', link)
            if ultima:
                return int(ultima.group(1))
            return len(json.loads(resp.read().decode("utf-8") or "[]")) or None
    except Exception:
        return None


def _contar_commits():
    """Commits até o HEAD; None se nenhuma fonte responder."""
    for fonte in (_contar_commits_git, _contar_commits_github):
        total = fonte()
        if total:
            return total
    valor = os.environ.get("VERSAO_COMMITS", "").strip()
    return int(valor) if valor.isdigit() else None


_cache = {"valor": None, "quando": 0.0, "contando": False}
_cache_lock = threading.Lock()


def _calcular():
    total = _contar_commits()
    with _cache_lock:
        _cache["valor"] = montar_versao(total) if total is not None else ""
        _cache["quando"] = time.monotonic()
        _cache["contando"] = False


def versao_atual():
    """NUNCA espera a contagem (incidente 2026-12-15: no Render a contagem
    travava e o login ficou sem responder). Devolve o que já está calculado;
    se ainda não há valor (ou o último falhou há mais de
    _TENTAR_DE_NOVO_SEG), dispara a contagem em segundo plano e devolve ""
    — a versão aparece nas páginas seguintes."""
    with _cache_lock:
        valor, quando = _cache["valor"], _cache["quando"]
        if valor:
            return valor
        if valor == "" and time.monotonic() - quando < _TENTAR_DE_NOVO_SEG:
            return ""
        if not _cache["contando"]:
            _cache["contando"] = True
            threading.Thread(target=_calcular, name="versao-sistema", daemon=True).start()
        return ""


def limpar_cache():
    with _cache_lock:
        _cache["valor"], _cache["quando"], _cache["contando"] = None, 0.0, False


def aquecer_em_segundo_plano():
    """Conta já na subida do app, pra primeira página não esperar o GitHub."""
    versao_atual()
