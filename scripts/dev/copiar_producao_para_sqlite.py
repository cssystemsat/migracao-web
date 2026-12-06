"""Copia o banco de PRODUÇÃO (Postgres do Render) para um SQLite local, pra
testar telas com dados reais sem risco de gravar na produção.

Uso:
    python -m scripts.dev.copiar_producao_para_sqlite

- Lê a URL da produção do DATABASE_URL do .env.producao (o .env é o local).
- A conexão com a produção é aberta em modo SÓ-LEITURA no próprio Postgres
  (default_transaction_read_only), então mesmo um erro neste script não
  consegue gravar lá.
- Destino: %LOCALAPPDATA%\\migracao-web-teste\\copia_producao.db — fora do
  projeto (nunca vai pro git) e fora do OneDrive (não sincroniza).
- Tabelas de credenciais (senha cifrada de sistema externo) não são copiadas.

Pra usar a cópia, suba o servidor com:
    DATABASE_URL=sqlite:///<caminho impresso no final>

APAGUE o arquivo ao terminar os testes (contém dados de clientes).
"""
import os
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine, event, inspect

from models import Base

TABELAS_SENSIVEIS = {"credenciais", "credenciais_cliente"}
LOTE = 500

PASTA_DESTINO = Path(os.environ["LOCALAPPDATA"]) / "migracao-web-teste"
ARQUIVO_DESTINO = PASTA_DESTINO / "copia_producao.db"


def _url_producao():
    url = dotenv_values(Path(__file__).resolve().parents[2] / ".env.producao").get("DATABASE_URL") or ""
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    if not url.startswith("postgresql"):
        raise SystemExit("DATABASE_URL do .env.producao não é Postgres (o arquivo existe?) — nada a copiar.")
    return url


def _engine_somente_leitura(url):
    origem = create_engine(url, future=True)

    @event.listens_for(origem, "connect")
    def _travar_leitura(conexao_dbapi, _):
        cursor = conexao_dbapi.cursor()
        cursor.execute("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY")
        cursor.close()

    return origem


def main():
    origem = _engine_somente_leitura(_url_producao())

    PASTA_DESTINO.mkdir(parents=True, exist_ok=True)
    if ARQUIVO_DESTINO.exists():
        ARQUIVO_DESTINO.unlink()
    destino = create_engine(f"sqlite:///{ARQUIVO_DESTINO.as_posix()}", future=True)
    Base.metadata.create_all(destino)

    existentes = set(inspect(origem).get_table_names())
    resumo = {}
    with origem.connect() as leitura, destino.begin() as escrita:
        for tabela in Base.metadata.sorted_tables:
            if tabela.name not in existentes or tabela.name in TABELAS_SENSIVEIS:
                continue
            resultado = leitura.execution_options(stream_results=True).execute(tabela.select())
            total = 0
            while True:
                lote = resultado.mappings().fetchmany(LOTE)
                if not lote:
                    break
                escrita.execute(tabela.insert(), [dict(linha) for linha in lote])
                total += len(lote)
            resumo[tabela.name] = total

    for nome, total in resumo.items():
        print(f"  {nome}: {total}")
    print(f"\nCópia salva em: {ARQUIVO_DESTINO}")
    print(f"DATABASE_URL=sqlite:///{ARQUIVO_DESTINO.as_posix()}")
    print("Lembrete: apague esse arquivo ao terminar os testes.")


if __name__ == "__main__":
    main()
