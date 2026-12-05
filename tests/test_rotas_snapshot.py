"""Falha se as rotas do app (URL + métodos + endpoint) mudarem em relação a
tests/rotas_snapshot.txt. Mudança proposital: regenere com
`python -m scripts.dev.snapshot_rotas` (ver cabeçalho do script)."""
import difflib
import unittest

import app
from scripts.dev.snapshot_rotas import ARQUIVO_SNAPSHOT, gerar_texto


class RotasSnapshotTest(unittest.TestCase):
    def test_rotas_iguais_ao_snapshot(self):
        salvo = ARQUIVO_SNAPSHOT.read_text(encoding="utf-8")
        atual = gerar_texto(app.app)
        if salvo != atual:
            diff = "".join(difflib.unified_diff(
                salvo.splitlines(True), atual.splitlines(True),
                "rotas_snapshot.txt (salvo)", "rotas atuais"))
            self.fail("Rotas mudaram. Se foi de propósito, regenere com "
                      "`python -m scripts.dev.snapshot_rotas`.\n" + diff)


if __name__ == "__main__":
    unittest.main()
