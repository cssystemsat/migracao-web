"""Proteções das migrações (2026-12-08): uma única head no Alembic, e
produção só com as migrações iguais às da origin/main."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory

from scripts.dev import checar_migracoes

RAIZ = Path(__file__).resolve().parents[1]


class HeadUnicaTest(unittest.TestCase):

    def test_alembic_tem_uma_unica_head(self):
        # Falha quando duas branches criaram migração a partir do mesmo ponto
        # (as duas com o mesmo down_revision). Quem juntou por último ajusta o
        # down_revision da sua para a head da main (CONTRIBUTING.md, seção 4).
        script = ScriptDirectory.from_config(Config(str(RAIZ / "alembic.ini")))
        heads = script.get_heads()
        self.assertEqual(len(heads), 1, f"Mais de uma head no Alembic: {heads}")

    def test_toda_migracao_aponta_para_uma_que_existe(self):
        # walk_revisions dá erro se algum down_revision não existir aqui
        # ("Can't locate revision").
        script = ScriptDirectory.from_config(Config(str(RAIZ / "alembic.ini")))
        self.assertTrue(list(script.walk_revisions()))


@unittest.skipUnless(shutil.which("git"), "git não instalado")
class ChecarMigracoesTest(unittest.TestCase):
    """Repositório git de mentira: a branch `main` faz o papel da origin/main."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "teste@exemplo.com")
        self.git("config", "user.name", "Teste")
        self.git("config", "core.autocrlf", "true")
        (self.dir / "migrations" / "versions").mkdir(parents=True)
        self.escrever("a1_inicial.py", "revision = 'a1'\n")
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "inicial")

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.dir, check=True, capture_output=True)

    def escrever(self, nome, texto, crlf=False):
        dados = texto.replace("\n", "\r\n") if crlf else texto
        (self.dir / "migrations" / "versions" / nome).write_bytes(dados.encode())

    def problemas(self):
        return checar_migracoes.problemas(self.dir, ref="main")

    def test_igual_a_main_passa_mesmo_com_crlf_no_windows(self):
        self.escrever("a1_inicial.py", "revision = 'a1'\n", crlf=True)
        self.assertEqual(self.problemas(), [])

    def test_migracao_que_so_existe_aqui_bloqueia(self):
        self.escrever("b2_nova.py", "revision = 'b2'\n")
        self.assertEqual(self.problemas(), ["b2_nova.py: não está na main"])

    def test_migracao_alterada_aqui_bloqueia(self):
        self.escrever("a1_inicial.py", "revision = 'a1'\n# mexi\n")
        self.assertEqual(self.problemas(), ["a1_inicial.py: diferente da versão na main"])

    def test_migracao_da_main_que_falta_aqui_bloqueia(self):
        (self.dir / "migrations" / "versions" / "a1_inicial.py").unlink()
        self.assertEqual(self.problemas(), ["a1_inicial.py: está na main e falta aqui (faça git pull)"])

    def test_exigir_encerra_com_a_lista(self):
        self.escrever("b2_nova.py", "revision = 'b2'\n")
        with self.assertRaises(SystemExit) as erro:
            checar_migracoes.exigir_iguais_a_main(self.dir, buscar=False, ref="main")
        self.assertIn("b2_nova.py", str(erro.exception))
