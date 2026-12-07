"""ambiente.py (2026-12-06): .env local por padrão, .env.producao só com
MIGRACAO_AMBIENTE=producao, banco mostrado sem senha e confirmação antes de
qualquer coisa em produção."""
import os
import unittest
from unittest.mock import patch

import ambiente

URL_PG = "postgresql://usuario:senha-secreta@banco.exemplo.com:5432/meu_db"


class AmbienteTest(unittest.TestCase):

    def test_padrao_e_o_env_local(self):
        with patch.dict(os.environ, {"MIGRACAO_AMBIENTE": ""}):
            self.assertFalse(ambiente.em_producao())
            self.assertEqual(ambiente.arquivo_env().name, ".env")
        with patch.dict(os.environ, {"MIGRACAO_AMBIENTE": "producao"}):
            self.assertEqual(ambiente.arquivo_env().name, ".env.producao")

    def test_descricao_do_banco_nunca_mostra_usuario_nem_senha(self):
        with patch.dict(os.environ, {"MIGRACAO_AMBIENTE": "producao"}):
            texto = ambiente.descrever_banco(URL_PG)
        self.assertEqual(texto, "PRODUÇÃO (postgresql em banco.exemplo.com/meu_db)")
        self.assertNotIn("senha", texto)
        self.assertNotIn("usuario", texto)
        with patch.dict(os.environ, {"MIGRACAO_AMBIENTE": ""}):
            self.assertEqual(ambiente.descrever_banco("sqlite:///C:/x/local.db"), "LOCAL (SQLite C:/x/local.db)")

    def test_producao_sem_digitar_PRODUCAO_cancela(self):
        for resposta in ("", "sim", "producao"):
            with self.subTest(resposta=resposta), \
                    patch.dict(os.environ, {"MIGRACAO_AMBIENTE": "producao", "DATABASE_URL": URL_PG}), \
                    patch("builtins.input", return_value=resposta):
                os.environ.pop("MIGRACAO_PRODUCAO_CONFIRMADA", None)
                with self.assertRaises(SystemExit):
                    ambiente.confirmar_producao()

    def test_sem_terminal_cancela(self):
        with patch.dict(os.environ, {"MIGRACAO_AMBIENTE": "producao", "DATABASE_URL": URL_PG}), \
                patch("builtins.input", side_effect=EOFError):
            os.environ.pop("MIGRACAO_PRODUCAO_CONFIRMADA", None)
            with self.assertRaises(SystemExit):
                ambiente.confirmar_producao()

    def test_confirmacao_vale_para_o_processo(self):
        with patch.dict(os.environ, {"MIGRACAO_AMBIENTE": "producao", "DATABASE_URL": URL_PG}), \
                patch("builtins.input", return_value="PRODUCAO") as perguntar:
            os.environ.pop("MIGRACAO_PRODUCAO_CONFIRMADA", None)
            ambiente.confirmar_producao()
            ambiente.confirmar_producao()
            self.assertEqual(perguntar.call_count, 1)

    def test_so_script_de_scripts_anuncia(self):
        with patch("sys.argv", ["C:\\projeto\\scripts\\migracoes_unicas\\x.py"]):
            self.assertTrue(ambiente.processo_e_script())
        with patch("sys.argv", ["gunicorn"]):
            self.assertFalse(ambiente.processo_e_script())
