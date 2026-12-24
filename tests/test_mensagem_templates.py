"""Meus templates (mensagem_templates_sql.py + rotas/mensagem_templates.py):
CRUD, isolamento por dono (inclusive de admin), perfil e validações."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app
import db_sql
from models import Base, MensagemTemplate, Usuario

URL = "/api/mensagem-templates"
EMAIL = {"nome": "Retorno", "canal": "email", "assunto": "Oi {empresa}", "corpo": "Olá, {contato}!\n\nAté."}


class MensagemTemplatesTest(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
        self.addCleanup(engine.dispose)
        self.Sessao = sessionmaker(bind=engine)
        p = patch.object(db_sql, "SessionLocal", self.Sessao)
        p.start()
        self.addCleanup(p.stop)
        with self.Sessao() as s:
            s.add_all([Usuario(id=u, usuario=u, usuario_norm=u, senha_hash="x", nome=u) for u in ("ana", "bia", "chefe")])
            s.commit()
        self.ana = self._logar("ana")
        self.bia = self._logar("bia")
        self.chefe = self._logar("chefe", "adm")

    def _logar(self, uid, perfil="analista"):
        c = app.app.test_client()
        with c.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id=uid, app_usuario_nome=uid, app_usuario_perfil=perfil)
        return c

    def _criar(self, cliente=None, **extra):
        return (cliente or self.ana).post(URL, json={**EMAIL, **extra})

    def _nomes(self, cliente):
        return [t["nome"] for t in cliente.get(URL).get_json()["templates"]]

    def test_criar_listar_editar_excluir(self):
        r = self._criar()
        self.assertEqual(r.status_code, 201)
        t = r.get_json()["template"]
        self.assertEqual({k: t[k] for k in EMAIL}, EMAIL)
        self._criar(nome="agenda")
        self.assertEqual(self._nomes(self.ana), ["agenda", "Retorno"])
        r = self.ana.put(f"{URL}/{t['id']}", json={**EMAIL, "nome": "RETORNO", "corpo": "Novo"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["template"]["corpo"], "Novo")
        self.assertEqual(self.ana.delete(f"{URL}/{t['id']}").status_code, 200)
        self.assertEqual(self._nomes(self.ana), ["agenda"])
        self.assertEqual(self.ana.delete(f"{URL}/{t['id']}").status_code, 404)

    def test_template_de_outro_e_404_ate_para_admin(self):
        tid = self._criar().get_json()["template"]["id"]
        for outro in (self.bia, self.chefe):
            self.assertEqual(self._nomes(outro), [])
            self.assertEqual(outro.put(f"{URL}/{tid}", json={**EMAIL, "nome": "Meu"}).status_code, 404)
            self.assertEqual(outro.put(f"{URL}/{tid}", json={}).status_code, 404)
            self.assertEqual(outro.delete(f"{URL}/{tid}").status_code, 404)
        self.assertEqual(self._nomes(self.ana), ["Retorno"])

    def test_usuario_id_do_corpo_e_ignorado(self):
        tid = self._criar(usuario_id="bia").get_json()["template"]["id"]
        self.ana.put(f"{URL}/{tid}", json={**EMAIL, "usuario_id": "bia"})
        with self.Sessao() as s:
            self.assertEqual(s.get(MensagemTemplate, tid).usuario_id, "ana")
        self.assertEqual(self._nomes(self.bia), [])

    def test_visualizacao_barrada_nas_quatro_rotas(self):
        tid = self._criar().get_json()["template"]["id"]
        c = self._logar("ana", "visualizacao")
        for r in (c.get(URL), c.post(URL, json=EMAIL), c.put(f"{URL}/{tid}", json=EMAIL), c.delete(f"{URL}/{tid}")):
            self.assertEqual(r.status_code, 403)
        self.assertEqual(self._nomes(self.ana), ["Retorno"])

    def test_validacoes(self):
        for ruim in ({"nome": "  "}, {"nome": None}, {"nome": "x" * 101}, {"canal": "sms"}, {"canal": ["email"]},
                     {"assunto": ""}, {"assunto": "x" * 201}, {"corpo": "\n "}, {"corpo": "x" * 5001}):
            with self.subTest(ruim=str(ruim)[:40]):
                r = self._criar(**ruim)
                self.assertEqual(r.status_code, 400)
                self.assertTrue(r.get_json()["error"])
        self.assertEqual(self.ana.post(URL, json=["x"]).status_code, 400)
        self.assertEqual(self._criar(nome="x" * 100, assunto="x" * 200, corpo="x" * 5000).status_code, 201)

    def test_nome_repetido_so_do_mesmo_usuario(self):
        self._criar(nome="Ação")
        r = self._criar(nome=" AÇÃO ")
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.get_json()["error"], "Você já tem um template com esse nome.")
        self.assertEqual(self._criar(self.bia, nome="Ação").status_code, 201)
        outro = self._criar(nome="Outro").get_json()["template"]["id"]
        self.assertEqual(self.ana.put(f"{URL}/{outro}", json={**EMAIL, "nome": "ação"}).status_code, 409)

    def test_whatsapp_limpa_o_assunto(self):
        t = self._criar(canal="whatsapp", assunto="sobrou").get_json()["template"]
        self.assertEqual(t["assunto"], "")


if __name__ == "__main__":
    unittest.main()
