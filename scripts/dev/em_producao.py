"""Roda UM comando Python com o .env.producao (banco e integrações de
produção). Fora dele, tudo usa o .env local. Ver CONTRIBUTING.md, seção 8.

    .venv/Scripts/python.exe -m scripts.dev.em_producao <módulo> [args...]

Exemplos:
    ... -m scripts.dev.em_producao alembic current
    ... -m scripts.dev.em_producao alembic upgrade head
    ... -m scripts.dev.em_producao scripts.migracoes_unicas.importar_churns_planilha
    ... -m scripts.dev.em_producao scripts.dev.run_local      (app em :5000 GRAVANDO em produção)
"""
import os
import runpy
import sys

if len(sys.argv) < 2:
    raise SystemExit(__doc__)

# Antes de qualquer import que carregue o ambiente (db_sql, app, alembic).
os.environ["MIGRACAO_AMBIENTE"] = "producao"
for chave in ("DATABASE_URL",):
    os.environ.pop(chave, None)  # não herdar uma URL local do terminal

import ambiente  # noqa: E402

ambiente.carregar()
modulo = sys.argv[1]
print(f"*** PRODUÇÃO: {modulo} {' '.join(sys.argv[2:])} (arquivo {ambiente.arquivo_env().name}) ***", file=sys.stderr)
sys.argv = [modulo] + sys.argv[2:]
runpy.run_module(modulo, run_name="__main__", alter_sys=True)
