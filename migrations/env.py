import os
import sys
from logging.config import fileConfig

from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context

# Raiz do projeto (pai de migrations/) precisa estar no path pra achar models.py
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

# Alembic roda como processo separado (não passa por app.py/db_sql.py), então
# carrega o ambiente por conta própria: .env (local) por padrão; produção só
# com `python -m scripts.dev.em_producao alembic ...` (ver ambiente.py).
import ambiente  # noqa: E402

ambiente.carregar()
from models import Base  # noqa: E402

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Mesma env var DATABASE_URL do resto do app (db_sql.py) — não duplica a
# URL no alembic.ini, senão dev/produção divergiriam fácil.
_database_url = os.environ.get("DATABASE_URL", "sqlite:///local_dev.db")
if _database_url.startswith("postgres://"):
    _database_url = _database_url.replace("postgres://", "postgresql://", 1)
# set_main_option guarda o valor num ConfigParser, que trata "%" como início
# de interpolação — senha com caractere percent-encoded (ex: "%40" pro "@")
# quebra sem escapar o "%" antes.
config.set_main_option("sqlalchemy.url", _database_url.replace("%", "%%"))

# Antes de rodar, mostra em qual banco (local ou produção, sem senha). Em
# produção o ambiente.carregar() já mostrou e pediu a confirmação.
if not ambiente.em_producao():
    ambiente.anunciar_banco(_database_url)

target_metadata = Base.metadata

# other values from the config, defined by the needs of env.py,
# can be acquired:
# my_important_option = config.get_main_option("my_important_option")
# ... etc.


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
