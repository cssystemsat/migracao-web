"""Grava em tests/rotas_snapshot.txt a lista ordenada de todas as rotas do app
(URL + métodos + endpoint). Rede de segurança da refatoração: o teste
tests/test_rotas_snapshot.py falha se a lista atual divergir do arquivo.

Quando a mudança de rota for proposital (ex.: endpoints renomeados ao migrar
para Blueprints), regenere conscientemente, rodando da raiz:

    DATABASE_URL=sqlite:///:memory: python -m scripts.dev.snapshot_rotas

Não abre conexão com nada: o import do app só monta o client do Firestore
(preguiçoso) e o engine SQL.
"""
import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
ARQUIVO_SNAPSHOT = RAIZ / "tests" / "rotas_snapshot.txt"

# Ignorados nos métodos: o Flask acrescenta sozinho em toda rota.
_METODOS_AUTOMATICOS = {"HEAD", "OPTIONS"}


def listar_rotas(flask_app):
    linhas = []
    for regra in flask_app.url_map.iter_rules():
        metodos = ",".join(sorted(set(regra.methods) - _METODOS_AUTOMATICOS))
        linhas.append(f"{regra.rule}  [{metodos}]  {regra.endpoint}")
    return sorted(linhas)


def gerar_texto(flask_app):
    return "\n".join(listar_rotas(flask_app)) + "\n"


def main():
    if not os.environ.get("DATABASE_URL"):
        sys.exit("Defina DATABASE_URL=sqlite:///:memory: antes (não depender do banco do .env).")
    sys.path.insert(0, str(RAIZ))
    import app

    texto = gerar_texto(app.app)
    ARQUIVO_SNAPSHOT.write_text(texto, encoding="utf-8")
    print(f"{texto.count(chr(10))} rotas gravadas em {ARQUIVO_SNAPSHOT}")


if __name__ == "__main__":
    main()
