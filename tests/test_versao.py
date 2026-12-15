"""Versão do sistema pela quantidade de commits (versao.py, 2026-12-15)."""
import os
import threading
import time
import unittest
from unittest.mock import MagicMock, patch

import tests  # noqa: F401 — ambiente de teste
import versao


def _resposta(link="", corpo="[]"):
    resp = MagicMock()
    resp.headers = {"Link": link} if link else {}
    resp.read.return_value = corpo.encode("utf-8")
    resp.__enter__ = lambda s: s
    resp.__exit__ = lambda s, *a: False
    return resp


RENDER = {"RENDER_GIT_COMMIT": "abc123", "RENDER_GIT_REPO_SLUG": "cssystemsat/migracao-web"}


class MontarVersaoTest(unittest.TestCase):
    def setUp(self):
        versao.limpar_cache()
        self.addCleanup(versao.limpar_cache)

    def test_regra_de_99_em_99(self):
        casos = {1: "1.0.1", 2: "1.0.2", 99: "1.0.99", 100: "1.1.1", 198: "1.1.99", 199: "1.2.1", 375: "1.3.78"}
        for total, esperado in casos.items():
            self.assertEqual(versao.montar_versao(total), esperado, total)

    def test_subir_para_maior_nova_recomeca(self):
        self.assertEqual(versao.montar_versao(500, maior=2, base=500), "2.0.0")
        self.assertEqual(versao.montar_versao(501, maior=2, base=500), "2.0.1")
        self.assertEqual(versao.montar_versao(600, maior=2, base=500), "2.1.1")

    def test_sem_git_usa_github_do_render(self):
        """No Render o clone é raso: conta pela API do GitHub (última página
        do cabeçalho Link, 1 commit por página)."""
        link = ('<https://api.github.com/repositories/1/commits?sha=abc123&per_page=1&page=2>; rel="next", '
                '<https://api.github.com/repositories/1/commits?sha=abc123&per_page=1&page=389>; rel="last"')
        with patch.object(versao.subprocess, "run", side_effect=OSError), \
                patch.dict(os.environ, RENDER), \
                patch.object(versao.urllib.request, "urlopen", return_value=_resposta(link)) as abrir:
            self.assertEqual(versao._contar_commits(), 389)
        url = abrir.call_args[0][0].full_url
        self.assertIn("/repos/cssystemsat/migracao-web/commits?sha=abc123&per_page=1", url)

    def test_github_fora_do_ar_usa_variavel_ou_some(self):
        with patch.object(versao.subprocess, "run", side_effect=OSError), \
                patch.dict(os.environ, RENDER), \
                patch.object(versao.urllib.request, "urlopen", side_effect=OSError("sem rede")):
            with patch.dict(os.environ, {"VERSAO_COMMITS": "120"}):
                self.assertEqual(versao._contar_commits(), 120)
            os.environ.pop("VERSAO_COMMITS", None)
            self.assertIsNone(versao._contar_commits())

    def test_fora_do_render_nao_chama_github(self):
        with patch.object(versao.subprocess, "run", side_effect=OSError), \
                patch.dict(os.environ, {}, clear=False), \
                patch.object(versao.urllib.request, "urlopen") as abrir:
            for chave in ("RENDER_GIT_COMMIT", "RENDER_GIT_REPO_SLUG", "VERSAO_COMMITS"):
                os.environ.pop(chave, None)
            self.assertIsNone(versao._contar_commits())
        abrir.assert_not_called()

    def _esperar_contagem(self):
        for _ in range(200):
            with versao._cache_lock:
                if not versao._cache["contando"]:
                    return
            threading.Event().wait(0.01)
        self.fail("contagem não terminou")

    def test_pagina_nao_espera_a_contagem(self):
        """Incidente 2026-12-15: a contagem travou no Render e o login parou.
        versao_atual devolve na hora, mesmo com a contagem presa."""
        liberar = threading.Event()

        def contagem_presa():
            liberar.wait(5)
            return 150

        with patch.object(versao, "_contar_commits", side_effect=contagem_presa):
            inicio = time.monotonic()
            self.assertEqual(versao.versao_atual(), "")
            self.assertEqual(versao.versao_atual(), "")  # não dispara outra contagem
            self.assertLess(time.monotonic() - inicio, 0.5)
            liberar.set()
            self._esperar_contagem()
            self.assertEqual(versao.versao_atual(), "1.1.51")

    def test_sem_versao_tenta_de_novo_depois(self):
        with patch.object(versao, "_contar_commits", side_effect=[None, 200]) as contar:
            self.assertEqual(versao.versao_atual(), "")
            self._esperar_contagem()
            self.assertEqual(versao.versao_atual(), "")  # falhou agora há pouco: não tenta
            with versao._cache_lock:
                versao._cache["quando"] -= versao._TENTAR_DE_NOVO_SEG + 1
            self.assertEqual(versao.versao_atual(), "")  # passou o prazo: tenta em segundo plano
            self._esperar_contagem()
            self.assertEqual(versao.versao_atual(), "1.2.2")
        self.assertEqual(contar.call_count, 2)

    def test_disponivel_nos_templates(self):
        import app
        from flask import render_template_string
        with patch.object(versao, "_contar_commits", return_value=150):
            versao.versao_atual()
            self._esperar_contagem()
        with app.app.test_request_context():
            html = render_template_string("v{{ versao_sistema() }}")
        self.assertEqual(html, "v1.1.51")


if __name__ == "__main__":
    unittest.main()
