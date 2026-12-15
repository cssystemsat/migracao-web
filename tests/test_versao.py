"""Versão do sistema pela quantidade de commits (versao.py, 2026-12-15)."""
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import tests  # noqa: F401 — ambiente de teste
import versao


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

    def _arquivo(self, conteudo):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        caminho = Path(pasta.name) / "VERSAO_COMMITS.txt"
        if conteudo is not None:
            caminho.write_text(conteudo, encoding="utf-8")
        p = patch.object(versao, "ARQUIVO_CONTAGEM", caminho)
        p.start()
        self.addCleanup(p.stop)

    def test_em_producao_so_le_o_arquivo(self):
        """No Render: só o arquivo escrito por quem publicou — nem git."""
        self._arquivo("389\n")
        with patch.dict(os.environ, {"RENDER": "true"}), \
                patch.object(versao.subprocess, "run") as git:
            self.assertEqual(versao._contar_commits(), 389)
        git.assert_not_called()

    def test_em_producao_sem_arquivo_some(self):
        for conteudo in (None, "", "abc", "0"):
            with self.subTest(conteudo=conteudo):
                self._arquivo(conteudo)
                with patch.dict(os.environ, {"RENDER": "true"}):
                    self.assertIsNone(versao._contar_commits())

    def test_maquina_de_dev_usa_git_e_cai_no_arquivo(self):
        self._arquivo("300\n")
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("RENDER", None)
            with patch.object(versao, "contar_commits_git", return_value=412):
                self.assertEqual(versao._contar_commits(), 412)
            with patch.object(versao, "contar_commits_git", return_value=None):
                self.assertEqual(versao._contar_commits(), 300)

    def test_clone_raso_nao_conta_pelo_git(self):
        raso = MagicMock(returncode=0, stdout="true\n")
        with patch.object(versao.subprocess, "run", return_value=raso) as run:
            self.assertIsNone(versao.contar_commits_git())
        self.assertEqual(run.call_count, 1)

    def test_arquivo_do_repositorio_bate_com_o_formato(self):
        """O VERSAO_COMMITS.txt versionado precisa ser um número válido."""
        self.assertTrue(versao.ARQUIVO_CONTAGEM.exists(), "falta VERSAO_COMMITS.txt (rode scripts.dev.atualizar_versao)")
        self.assertIsNotNone(versao.ler_arquivo_contagem())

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
