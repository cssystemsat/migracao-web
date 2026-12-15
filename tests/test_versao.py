"""Versão do sistema pela quantidade de commits (versao.py, 2026-12-15)."""
import unittest
from unittest.mock import patch

import tests  # noqa: F401 — ambiente de teste
import versao


class MontarVersaoTest(unittest.TestCase):
    def test_regra_de_99_em_99(self):
        casos = {1: "1.0.1", 2: "1.0.2", 99: "1.0.99", 100: "1.1.1", 198: "1.1.99", 199: "1.2.1", 375: "1.3.78"}
        for total, esperado in casos.items():
            self.assertEqual(versao.montar_versao(total), esperado, total)

    def test_subir_para_maior_nova_recomeca(self):
        self.assertEqual(versao.montar_versao(500, maior=2, base=500), "2.0.0")
        self.assertEqual(versao.montar_versao(501, maior=2, base=500), "2.0.1")
        self.assertEqual(versao.montar_versao(600, maior=2, base=500), "2.1.1")

    def test_sem_git_usa_variavel_ou_some(self):
        with patch.object(versao.subprocess, "run", side_effect=OSError):
            with patch.dict("os.environ", {"VERSAO_COMMITS": "120"}):
                self.assertEqual(versao._contar_commits(), 120)
            with patch.dict("os.environ", {}, clear=False):
                import os
                os.environ.pop("VERSAO_COMMITS", None)
                self.assertIsNone(versao._contar_commits())

    def test_disponivel_nos_templates(self):
        import app
        from flask import render_template_string
        versao.versao_atual.cache_clear()
        with patch.object(versao, "_contar_commits", return_value=150), app.app.test_request_context():
            html = render_template_string("v{{ versao_sistema() }}")
        versao.versao_atual.cache_clear()
        self.assertEqual(html, "v1.1.51")


if __name__ == "__main__":
    unittest.main()
