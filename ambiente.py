"""Qual arquivo de variáveis de ambiente carregar (2026-12-06).

- `.env`: ambiente LOCAL, o padrão (SQLite local, integrações desligadas).
- `.env.producao`: produção (Postgres do Render etc.). Só é lido quando
  MIGRACAO_AMBIENTE=producao — de propósito, pelo atalho
  `python -m scripts.dev.em_producao ...` (CONTRIBUTING.md, seção 8).

Em produção, antes de qualquer coisa, mostra o banco (sem senha) e pede que
se digite PRODUCAO. Só os comandos de leitura listados no em_producao pulam
a pergunta (MIGRACAO_PRODUCAO_CONFIRMADA=1).

No Render nenhum dos dois arquivos existe: as variáveis vêm do provedor, e
load_dotenv não sobrescreve variável que já está definida.
"""
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

RAIZ = Path(__file__).resolve().parent
PALAVRA_CONFIRMACAO = "PRODUCAO"


def em_producao():
    return os.environ.get("MIGRACAO_AMBIENTE", "").strip().lower() == "producao"


def arquivo_env():
    return RAIZ / (".env.producao" if em_producao() else ".env")


def descrever_banco(url=None):
    """Para mostrar na tela: ambiente + banco, nunca usuário nem senha."""
    url = url if url is not None else os.environ.get("DATABASE_URL", "")
    ambiente = "PRODUÇÃO" if em_producao() else "LOCAL"
    if not url:
        return f"{ambiente} (sem DATABASE_URL: SQLite padrão local_dev.db)"
    p = urlparse(url)
    if p.scheme.startswith("sqlite"):
        return f"{ambiente} (SQLite {url.split(':///', 1)[-1]})"
    return f"{ambiente} ({p.scheme.split('+')[0]} em {p.hostname}{p.path})"


def anunciar_banco(url=None):
    print(f"Banco: {descrever_banco(url)}", file=sys.stderr)


def confirmar_producao():
    """Pede que se digite PRODUCAO. Sem terminal (ou resposta errada), sai
    sem fazer nada. Uma confirmação vale para o processo inteiro."""
    if os.environ.get("MIGRACAO_PRODUCAO_CONFIRMADA") == "1":
        return
    anunciar_banco()
    try:
        resposta = input(f"Vai rodar em PRODUÇÃO. Digite {PALAVRA_CONFIRMACAO} para continuar: ")
    except EOFError:
        resposta = ""
    if resposta.strip() != PALAVRA_CONFIRMACAO:
        raise SystemExit("Cancelado: nada foi feito em produção.")
    os.environ["MIGRACAO_PRODUCAO_CONFIRMADA"] = "1"


def carregar():
    arquivo = arquivo_env()
    if em_producao() and not arquivo.exists():
        raise SystemExit(f"MIGRACAO_AMBIENTE=producao, mas {arquivo.name} não existe na raiz do projeto.")
    load_dotenv(arquivo)
    if em_producao():
        confirmar_producao()


def processo_e_script():
    """True quando o processo é um script de scripts/ (python -m scripts.x ou
    o arquivo direto) — não o app (gunicorn/Flask) nem os testes."""
    return "/scripts/" in sys.argv[0].replace("\\", "/")
