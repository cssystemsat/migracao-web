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

    def test_contato_com_comentario_entra_como_nota(self):
        from datetime import date
        from models import ContatoAtivo
        with self.SessionLocal() as sessao:
            sessao.add(ContatoAtivo(cliente_id=self.cliente_id, data=date(2026, 12, 10), usuario_nome="Bia",
                                    nota=" Pediu retorno ", canal="whatsapp", resultado="sem_resposta"))
            sessao.add(ContatoAtivo(cliente_id=self.cliente_id, data=date(2026, 12, 11), usuario_nome="Bia", nota=""))
            sessao.commit()
        self._login(perfil="adm")
        lista = self.client.get(f"/api/clientes/{self.cliente_id}/comentarios").get_json()["comentarios"]
        self.assertEqual(len(lista), 1)
        nota = lista[0]
        self.assertEqual(nota["origem"], "contato")
        self.assertEqual(nota["texto"], "Pediu retorno")
        self.assertEqual(nota["contato_canal"], "WhatsApp")
        self.assertEqual(nota["contato_resultado"], "Sem resposta")
        self.assertFalse(nota["pode_excluir"])
        # Data retroativa: meio-dia de Brasília do dia do contato.
        self.assertEqual(nota["criado_em"], "2026-12-10T15:00:00+00:00")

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


class NotaViraAcontecimentoTest(ClienteComentariosTest):
    """Parte 1 (2026-12-15): transformar sem duplicar, voltar a ser nota, editar."""

    EVENTO = {"setor": "CS", "titulo": "Ligou reclamando", "descricao": "Cliente ligou",
              "data": "2026-12-10", "responsavel": "Ana", "tag": ""}

    def _nota(self, texto="Cliente ligou"):
        return self.client.post(
            f"/api/clientes/{self.cliente_id}/comentarios", json={"texto": texto}
        ).get_json()["comentario"]["id"]

    def _transformar(self, nid, **extra):
        return self.client.post(
            f"/api/clientes/{self.cliente_id}/comentarios/{nid}/transformar", json={**self.EVENTO, **extra}
        )

    def _listas(self):
        notas = self.client.get(f"/api/clientes/{self.cliente_id}/comentarios").get_json()["comentarios"]
        eventos = self.client.get(f"/api/clientes/{self.cliente_id}/eventos").get_json()["eventos"]
        return notas, eventos

    def test_transformar_deixa_um_unico_item(self):
        self._login()
        nid = self._nota()
        r = self._transformar(nid)
        self.assertEqual(r.status_code, 200)
        notas, eventos = self._listas()
        self.assertEqual(notas, [])
        self.assertEqual(len(eventos), 1)
        self.assertEqual(eventos[0]["nota_id"], nid)
        self.assertEqual(eventos[0]["nota_autor_nome"], "Ana")
        self.assertTrue(eventos[0]["registrado_em"])
        self.assertTrue(eventos[0]["nota_criado_em"])
        self.assertEqual(self._ultima_acao(), "[CS] Ligou reclamando")

    def test_repetir_da_409_sem_criar_nada(self):
        self._login()
        nid = self._nota()
        self.assertEqual(self._transformar(nid).status_code, 200)
        self.assertEqual(self._transformar(nid).status_code, 409)
        self.assertEqual(len(self._listas()[1]), 1)

    def test_falha_no_meio_nao_deixa_evento_solto(self):
        import cliente_eventos_sql
        self._login()
        nid = self._nota()
        with patch.object(cliente_eventos_sql, "_evento_para_dict", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                cliente_eventos_sql.transformar_comentario(self.cliente_id, nid, dict(self.EVENTO))
        notas, eventos = self._listas()
        self.assertEqual(eventos, [])
        self.assertEqual([n["id"] for n in notas], [nid])

    def test_voltar_a_ser_nota_recupera_texto_e_ultima_acao(self):
        self._login()
        nid = self._nota("texto original")
        eid = self._transformar(nid, descricao="").get_json()["evento"]["id"]
        r = self.client.post(f"/api/clientes/{self.cliente_id}/eventos/{eid}/voltar-nota")
        self.assertEqual(r.status_code, 200)
        notas, eventos = self._listas()
        self.assertEqual(eventos, [])
        self.assertEqual([n["texto"] for n in notas], ["texto original"])
        self.assertFalse(self._ultima_acao())
        # Descrição preenchida passa a ser o texto da nota.
        eid = self._transformar(nid, descricao="texto revisado").get_json()["evento"]["id"]
        self.client.post(f"/api/clientes/{self.cliente_id}/eventos/{eid}/voltar-nota")
        self.assertEqual([n["texto"] for n in self._listas()[0]], ["texto revisado"])

    def test_hora_do_acontecimento_opcional_e_editavel(self):
        self._login()
        base = f"/api/clientes/{self.cliente_id}/eventos"
        ev = self.client.post(base, json={**self.EVENTO, "registrado_em": "2026-12-10T12:30:00.000Z"}).get_json()["evento"]
        self.assertTrue(ev["registrado_em"].startswith("2026-12-10T12:30:00"))
        # Mesmo valor de novo não marca como editado.
        r = self.client.put(f"{base}/{ev['id']}", json={**self.EVENTO, "registrado_em": "2026-12-10T12:30:00.000Z"})
        self.assertIsNone(r.get_json()["evento"]["editado_em"])
        # Apagar a hora: sem hora.
        r = self.client.put(f"{base}/{ev['id']}", json={**self.EVENTO, "registrado_em": None})
        self.assertIsNone(r.get_json()["evento"]["registrado_em"])
        # Sem o campo: criação usa a hora atual.
        self.assertTrue(self.client.post(base, json=self.EVENTO).get_json()["evento"]["registrado_em"])

    def test_voltar_em_evento_sem_nota_da_404(self):
        self._login()
        eid = self.client.post(f"/api/clientes/{self.cliente_id}/eventos", json=self.EVENTO).get_json()["evento"]["id"]
        r = self.client.post(f"/api/clientes/{self.cliente_id}/eventos/{eid}/voltar-nota")
        self.assertEqual(r.status_code, 404)
        self.assertEqual(len(self._listas()[1]), 1)

    def test_excluir_acontecimento_faz_a_nota_reaparecer(self):
        self._login()
        nid = self._nota()
        eid = self._transformar(nid).get_json()["evento"]["id"]
        self.assertEqual(self.client.delete(f"/api/clientes/{self.cliente_id}/eventos/{eid}").status_code, 200)
        notas, eventos = self._listas()
        self.assertEqual(eventos, [])
        self.assertEqual([n["id"] for n in notas], [nid])

    def test_editar_so_autor_ou_admin(self):
        self._login(usuario_id="u1", nome="Ana")
        nid = self._nota("antes")
        url = f"/api/clientes/{self.cliente_id}/comentarios/{nid}"
        r = self.client.put(url, json={"texto": "antes"})
        self.assertIsNone(r.get_json()["comentario"]["editado_em"])
        r = self.client.put(url, json={"texto": "depois"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["comentario"]["editado_por"], "Ana")
        self.assertTrue(r.get_json()["comentario"]["editado_em"])
        self.assertEqual(self.client.put(url, json={"texto": "x" * 4001}).status_code, 400)
        self._login(usuario_id="u2", nome="Bia")
        self.assertEqual(self.client.put(url, json={"texto": "Bia mudou"}).status_code, 403)
        self._login(usuario_id="u3", nome="Admin", perfil="adm")
        self.assertEqual(self.client.put(url, json={"texto": "Admin mudou"}).status_code, 200)

    def test_nota_de_outro_cliente_da_404(self):
        self._login()
        nid = self._nota()
        outro = self.cliente_id + 999
        self.assertEqual(self.client.put(f"/api/clientes/{outro}/comentarios/{nid}", json={"texto": "a"}).status_code, 404)
        r = self.client.post(f"/api/clientes/{outro}/comentarios/{nid}/transformar", json=self.EVENTO)
        self.assertEqual(r.status_code, 404)
        eid = self._transformar(nid).get_json()["evento"]["id"]
        self.assertEqual(self.client.post(f"/api/clientes/{outro}/eventos/{eid}/voltar-nota").status_code, 404)

    def test_visualizacao_bloqueado_nas_tres_rotas(self):
        self._login()
        nid = self._nota()
        eid = self._transformar(nid).get_json()["evento"]["id"]
        self._login(perfil="visualizacao")
        base = f"/api/clientes/{self.cliente_id}"
        self.assertEqual(self.client.put(f"{base}/comentarios/{nid}", json={"texto": "a"}).status_code, 403)
        self.assertEqual(self.client.post(f"{base}/comentarios/{nid}/transformar", json=self.EVENTO).status_code, 403)
        self.assertEqual(self.client.post(f"{base}/eventos/{eid}/voltar-nota").status_code, 403)
        # Criar, editar e excluir acontecimento também são barrados.
        self.assertEqual(self.client.post(f"{base}/eventos", json=self.EVENTO).status_code, 403)
        self.assertEqual(self.client.put(f"{base}/eventos/{eid}", json=self.EVENTO).status_code, 403)
        self.assertEqual(self.client.delete(f"{base}/eventos/{eid}").status_code, 403)


class LigarNotasDuplicadasTest(unittest.TestCase):
    def test_pares_unicos_ligam_e_ambiguos_vao_para_revisao(self):
        from scripts.migracoes_unicas.ligar_notas_duplicadas import encontrar_pares
        notas = [(1, 10, "Ligou"), (2, 10, " Repetida "), (3, 10, "Repetida"), (4, 11, "Ligou"), (5, 10, "Sozinha")]
        eventos = [(100, 10, "Ligou "), (101, 10, "Repetida"), (102, 12, "Ligou"), (103, 11, "Ligou"), (104, 11, "Ligou")]
        ligar, revisar = encontrar_pares(notas, eventos)
        self.assertEqual(ligar, [(1, 100)])
        self.assertEqual(sorted(revisar), [([2, 3], [101]), ([4], [103, 104])])


if __name__ == "__main__":
    unittest.main()
