"""Qual arquivo de variáveis de ambiente carregar (2026-12-06).

- `.env`: ambiente LOCAL, o padrão (SQLite local, integrações desligadas).
- `.env.producao`: produção (Postgres do Render etc.). Só é lido quando
  MIGRACAO_AMBIENTE=producao — de propósito, pelo atalho
  `python -m scripts.dev.em_producao ...` (CONTRIBUTING.md, seção 8).

No Render nenhum dos dois existe: as variáveis vêm do provedor, e
load_dotenv não sobrescreve variável que já está definida.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

RAIZ = Path(__file__).resolve().parent


def em_producao():
    return os.environ.get("MIGRACAO_AMBIENTE", "").strip().lower() == "producao"


def arquivo_env():
    return RAIZ / (".env.producao" if em_producao() else ".env")


def carregar():
    arquivo = arquivo_env()
    if em_producao() and not arquivo.exists():
        raise SystemExit(f"MIGRACAO_AMBIENTE=producao, mas {arquivo.name} não existe na raiz do projeto.")
    load_dotenv(arquivo)
