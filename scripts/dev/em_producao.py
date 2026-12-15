"""Roda UM comando Python com o .env.producao (banco e integrações de
produção). Fora dele, tudo usa o .env local. Ver CONTRIBUTING.md, seção 8.

    .venv/Scripts/python.exe -m scripts.dev.em_producao <módulo> [args...]

Mostra o banco (sem senha) e pede que se digite PRODUCAO antes de rodar.
Rodam sem a pergunta: os comandos de leitura do Alembic (current, history,
heads, show, check) e o app local (scripts.dev.run_local, decisão da
usuária em 2026-12-08). Migrações e scripts de importação continuam pedindo.

Exemplos:
    ... -m scripts.dev.em_producao alembic current          (só lê)
    ... -m scripts.dev.em_producao alembic upgrade head     (pede PRODUCAO)
    ... -m scripts.dev.em_producao scripts.migracoes_unicas.importar_churns_planilha
    ... -m scripts.dev.em_producao scripts.dev.run_local    (app em :5000 GRAVANDO em produção)
"""
import os
import runpy
import sys

LEITURA_ALEMBIC = {"current", "history", "heads", "show", "check", "branches"}

if len(sys.argv) < 2:
    raise SystemExit(__doc__)

modulo, args = sys.argv[1], sys.argv[2:]

# Antes de qualquer import que carregue o ambiente (db_sql, app, alembic).
os.environ["MIGRACAO_AMBIENTE"] = "producao"
os.environ.pop("DATABASE_URL", None)  # não herdar uma URL local do terminal
os.environ.pop("MIGRACAO_PRODUCAO_CONFIRMADA", None)
so_leitura = modulo == "alembic" and bool(args) and args[0] in LEITURA_ALEMBIC

# Mudar o schema de produção só com as migrações exatamente iguais às da main
# do GitHub (2026-12-08, ver scripts/dev/checar_migracoes.py).
if modulo == "alembic" and bool(args) and args[0] in {"upgrade", "downgrade", "stamp"}:
    from scripts.dev.checar_migracoes import exigir_iguais_a_main

    exigir_iguais_a_main()

sem_pergunta = so_leitura or modulo == "scripts.dev.run_local"
if sem_pergunta:
    os.environ["MIGRACAO_PRODUCAO_CONFIRMADA"] = "1"

import ambiente  # noqa: E402

ambiente.carregar()  # mostra o banco e pede PRODUCAO (menos leitura/app)
if sem_pergunta:
    ambiente.anunciar_banco()
print(f"*** PRODUÇÃO: {modulo} {' '.join(args)} ***", file=sys.stderr)
sys.argv = [modulo] + args
runpy.run_module(modulo, run_name="__main__", alter_sys=True)
