"""Versão do sistema (2026-12-15), mostrada no canto inferior esquerdo.

Regra (decisão da usuária):
- MAIOR.MENOR.N, calculada pela quantidade de commits do repositório.
- N vai de 1 a 99; no commit seguinte a MENOR sobe 1 e N recomeça em 1
  (1.0.99 -> 1.1.1).
- A MAIOR só muda quando o time decidir (ex.: "subir para a 2.0"). Para isso:
  VERSAO_MAIOR = 2 e COMMITS_ANTES_DA_MAIOR = quantidade de commits naquele
  momento — a contagem recomeça e aparece 2.0.0 até o próximo commit.

De onde vem a contagem (decisão de 2026-12-15, depois do incidente em que
contar no Render travou o login):
- Em produção (Render, variável RENDER): SÓ do arquivo VERSAO_COMMITS.txt,
  escrito na máquina de quem publica por `scripts/dev/atualizar_versao.py`
  logo antes de publicar. Nada de git nem rede no servidor.
- Na máquina de desenvolvimento: git local (`git rev-list --count HEAD`);
  sem git, o arquivo.
"""
import os
import subprocess
import threading
import time
from pathlib import Path

VERSAO_MAIOR = 1
COMMITS_ANTES_DA_MAIOR = 0
COMMITS_POR_MENOR = 99

_RAIZ = Path(__file__).resolve().parent
ARQUIVO_CONTAGEM = _RAIZ / "VERSAO_COMMITS.txt"
_TENTAR_DE_NOVO_SEG = 600  # sem versão: tenta contar de novo a cada 10 min


def montar_versao(total_commits, maior=VERSAO_MAIOR, base=COMMITS_ANTES_DA_MAIOR, por_menor=COMMITS_POR_MENOR):
    n = int(total_commits) - int(base)
    if n <= 0:
        return f"{maior}.0.0"
    return f"{maior}.{(n - 1) // por_menor}.{(n - 1) % por_menor + 1}"


def _em_producao():
    return bool(os.environ.get("RENDER", "").strip())


def contar_commits_git():
    """Commits até o HEAD no git local; None sem git ou em clone raso."""
    try:
        raso = subprocess.run(
            ["git", "rev-parse", "--is-shallow-repository"],
            cwd=_RAIZ, capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
        )
        if raso.returncode != 0 or raso.stdout.strip() != "false":
            return None
        r = subprocess.run(
            ["git", "rev-list", "--count", "HEAD"],
            cwd=_RAIZ, capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
        )
        if r.returncode == 0 and r.stdout.strip().isdigit():
            return int(r.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        pass
    return None


def ler_arquivo_contagem():
    try:
        texto = ARQUIVO_CONTAGEM.read_text(encoding="utf-8").strip()
    except OSError:
        return None
    return int(texto) if texto.isdigit() and int(texto) > 0 else None


def _contar_commits():
    if _em_producao():
        return ler_arquivo_contagem()
    return contar_commits_git() or ler_arquivo_contagem()


_cache = {"valor": None, "quando": 0.0, "contando": False}
_cache_lock = threading.Lock()


def _calcular():
    try:
        total = _contar_commits()
    except Exception:
        total = None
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
    """Conta já na subida do app, pra primeira página já ter a versão."""
    versao_atual()
