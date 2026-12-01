"""Comentários do Histórico → Detalhado: ficam fora da Timeline (/eventos)
e não mexem na "última ação" do cliente."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import app
import db_sql
from models import Base, Cliente


class ClienteComentariosTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(
            self.engine,
            "connect",
            lambda conexao, _: conexao.execute("PRAGMA foreign_keys=ON"),
        )
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        self.patcher = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.addCleanup(self.engine.dispose)
        with self.SessionLocal() as sessao:
            sessao.add(Cliente(idcentral="com-1", cliente="Cliente A"))
            sessao.commit()
            self.cliente_id = sessao.scalar(select(Cliente).where(Cliente.idcentral == "com-1")).id
        self.client = app.app.test_client()

    def _login(self, usuario_id="u1", nome="Ana", perfil="analista"):
        with self.client.session_transaction() as sessao:
            sessao["app_ok"] = True
            sessao["app_usuario_id"] = usuario_id
            sessao["app_usuario_nome"] = nome
            sessao["app_usuario_perfil"] = perfil

    def _ultima_acao(self):
        with self.SessionLocal() as sessao:
            return sessao.get(Cliente, self.cliente_id).ultima_acao

    def test_comentario_nao_entra_na_timeline_nem_na_ultima_acao(self):
        self._login()
        r = self.client.post(f"/api/clientes/{self.cliente_id}/comentarios", json={"texto": "  Ligar amanhã  "})
        self.assertEqual(r.status_code, 200)
        comentario = r.get_json()["comentario"]
        self.assertEqual(comentario["texto"], "Ligar amanhã")
        self.assertEqual(comentario["autor_nome"], "Ana")
        self.assertTrue(comentario["criado_em"].endswith("+00:00"))

        eventos = self.client.get(f"/api/clientes/{self.cliente_id}/eventos").get_json()["eventos"]
        self.assertEqual(eventos, [])
        self.assertFalse(self._ultima_acao())

        lista = self.client.get(f"/api/clientes/{self.cliente_id}/comentarios").get_json()["comentarios"]
        self.assertEqual([c["texto"] for c in lista], ["Ligar amanhã"])
        self.assertTrue(lista[0]["pode_excluir"])

    def test_texto_vazio_e_perfil_visualizacao_sao_barrados(self):
        self._login()
        r = self.client.post(f"/api/clientes/{self.cliente_id}/comentarios", json={"texto": "   "})
        self.assertEqual(r.status_code, 400)
        self._login(perfil="visualizacao")
        r = self.client.post(f"/api/clientes/{self.cliente_id}/comentarios", json={"texto": "oi"})
        self.assertEqual(r.status_code, 403)

    def test_so_autor_ou_admin_exclui(self):
        self._login(usuario_id="u1", nome="Ana")
        cid = self.client.post(
            f"/api/clientes/{self.cliente_id}/comentarios", json={"texto": "nota"}
        ).get_json()["comentario"]["id"]

        self._login(usuario_id="u2", nome="Bia")
        lista = self.client.get(f"/api/clientes/{self.cliente_id}/comentarios").get_json()["comentarios"]
        self.assertFalse(lista[0]["pode_excluir"])
        r = self.client.delete(f"/api/clientes/{self.cliente_id}/comentarios/{cid}")
        self.assertEqual(r.status_code, 403)

        self._login(usuario_id="u3", nome="Admin", perfil="adm")
        r = self.client.delete(f"/api/clientes/{self.cliente_id}/comentarios/{cid}")
        self.assertEqual(r.status_code, 200)
        lista = self.client.get(f"/api/clientes/{self.cliente_id}/comentarios").get_json()["comentarios"]
        self.assertEqual(lista, [])

    def test_comentario_de_outro_cliente_nao_e_encontrado(self):
        self._login()
        cid = self.client.post(
            f"/api/clientes/{self.cliente_id}/comentarios", json={"texto": "nota"}
        ).get_json()["comentario"]["id"]
        r = self.client.delete(f"/api/clientes/{self.cliente_id + 999}/comentarios/{cid}")
        self.assertEqual(r.status_code, 404)


if __name__ == "__main__":
    unittest.main()
