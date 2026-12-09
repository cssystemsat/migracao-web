"""Conexão com o banco relacional (log de auditoria + histórico do cliente).
Roda em PARALELO ao Firestore (ver app.py) — não é o banco principal do app,
só a base nova pra essas duas features (ver plano de escopo aprovado).

DATABASE_URL:
  - produção: string do Postgres (o Render injeta sozinho quando você cria
    o addon de banco por lá).
  - local/dev: se a variável não estiver definida, cai pra um arquivo SQLite
    (`local_dev.db`, na raiz do projeto) — zero infra pra rodar/testar, e é
    SQL de verdade (não uma simulação, ao contrário do Firestore fake do
    servidor_local).
"""
import os
from contextlib import contextmanager

import ambiente
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from models import Base

# Lê .env (local, padrão) ou .env.producao (só com MIGRACAO_AMBIENTE=producao,
# ver ambiente.py). No Render as env vars já vêm do provedor e não são
# sobrescritas.
ambiente.carregar()

DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///local_dev.db")

# Render (e a maioria dos provedores) ainda entrega a URL como "postgres://",
# mas o SQLAlchemy 2.x só aceita o dialeto "postgresql://" — normaliza aqui
# pra não depender de lembrar disso toda vez que a env var for configurada.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

# pool_pre_ping: testa a conexão antes de usar (o Postgres do Render derruba
# conexão ociosa; sem isso a 1ª requisição depois de um tempo parado dava erro).
# pool_recycle=300: troca conexões com mais de 5 min. Com gunicorn gthread
# (8 threads, gunicorn.conf.py) o pool padrão 5 + 10 de folga basta.
engine = create_engine(DATABASE_URL, future=True, pool_pre_ping=True, pool_recycle=300)

# Script de scripts/ (os que gravam incluídos) mostra em qual banco vai rodar.
# Em produção o ambiente.carregar() já mostrou, junto com a confirmação.
if ambiente.processo_e_script() and not ambiente.em_producao():
    ambiente.anunciar_banco(DATABASE_URL)

# SQLite vem com checagem de FOREIGN KEY desligada por padrão (por conexão) —
# sem isso, ON DELETE CASCADE/SET NULL dos models.py simplesmente não
# aconteceriam no SQLite local, mesmo funcionando certo no Postgres de
# produção. Liga aqui pra dev/teste local se comportar igual a produção.
if engine.dialect.name == "sqlite":
    @event.listens_for(engine, "connect")
    def _ativar_fk_sqlite(conexao_dbapi, _):
        cursor = conexao_dbapi.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, future=True, expire_on_commit=False)


def criar_tabelas():
    """Cria as tabelas direto a partir dos models — só pra teste local rápido.
    Produção usa Alembic (pasta migrations/) pra versionar o schema."""
    Base.metadata.create_all(engine)


@contextmanager
def obter_sessao():
    """`with obter_sessao() as sessao: ...` — comita no fim do bloco se não
    deu erro, desfaz e propaga a exceção se deu."""
    sessao = SessionLocal()
    try:
        yield sessao
        sessao.commit()
    except Exception:
        sessao.rollback()
        raise
    finally:
        sessao.close()


@contextmanager
def obter_sessao_leitura():
    """Igual a `obter_sessao`, só pra consultas que não escrevem nada — sem o
    COMMIT no fim do bloco. Um SELECT não precisa confirmar transação
    nenhuma; o COMMIT de `obter_sessao` nesse caso é uma viagem a mais até o
    banco pra nada, e com o banco em outra região (produção no Render, longe
    de quem testa local) isso dobra a latência de cada leitura. Fechar a
    sessão sem commitar simplesmente descarta a transação implícita (nunca
    houve nada pra perder)."""
    sessao = SessionLocal()
    try:
        yield sessao
    finally:
        sessao.close()
