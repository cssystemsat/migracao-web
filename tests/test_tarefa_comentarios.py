"""Comentários nas tarefas (2026-12-10): quem comenta, notificações, @menção
restrita a quem vê a tarefa, edição/exclusão lógica e contador agregado."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import notificacoes_sql
from models import Base, Cliente, LogAuditoria, Tarefa, TarefaComentario, Usuario


class ComentariosTarefaTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.S = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.S)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        p = patch.object(notificacoes_sql, "criar_notificacao")
        self.notif = p.start()
        self.addCleanup(p.stop)
        with self.S() as s:
            s.add_all([
                Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"),
                Usuario(id="u2", usuario="beto", usuario_norm="beto", senha_hash="x", nome="Beto"),
                Usuario(id="u3", usuario="caio", usuario_norm="caio", senha_hash="x", nome="Caio"),
                Usuario(id="u4", usuario="dani", usuario_norm="dani", senha_hash="x", nome="Dani"),
            ])
            cli = Cliente(idcentral="c1", cliente="Cliente A", estagio="ongoing")
            s.add(cli)
            s.commit()
            self.cli = cli.id
        self.client = app.app.test_client()
        self._como("u1", "Ana")

    def _como(self, uid, nome, perfil="analista"):
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = uid
            s["app_usuario_nome"] = nome
            s["app_usuario_perfil"] = perfil

    def _tarefa(self, **campos):
        dados = dict(titulo="Ligar", data_limite="2026-12-20", responsavel_id="u2", criado_por="u1", publica=False)
        dados.update(campos)
        with self.S() as s:
            t = Tarefa(**dados)
            s.add(t)
            s.commit()
            return t.id

    def _comentar(self, tid, texto="Oi", mencionados=None, status=200):
        r = self.client.post(f"/api/tarefas/{tid}/comentarios", json={"texto": texto, "mencionados": mencionados or []})
        self.assertEqual(r.status_code, status, r.get_json())
        return r.get_json()

    def _notificados(self):
        return [(c.args[0], c.args[1]) for c in self.notif.call_args_list]

    def test_comentar_notifica_criador_e_responsavel_menos_autor(self):
        tid = self._tarefa()
        self._como("u2", "Beto")  # responsável comenta: só a criadora é avisada
        c = self._comentar(tid, "Já liguei")["comentario"]
        self.assertEqual(self._notificados(), [("u1", "tarefa_comentario")])
        self.assertEqual((c["texto"], c["autor_nome"], c["pode_editar"], c["pode_excluir"]), ("Já liguei", "Beto", True, True))

    def test_privada_sem_vinculo_so_criador_responsavel_e_admin(self):
        tid = self._tarefa()
        self._como("u3", "Caio")
        self._comentar(tid, status=403)
        self.assertEqual(self.client.get(f"/api/tarefas/{tid}/comentarios").status_code, 403)
        self._como("u4", "Dani", perfil="adm")
        self._comentar(tid)

    def test_publica_ou_vinculada_qualquer_um_comenta(self):
        pub = self._tarefa(publica=True)
        vinc = self._tarefa(cliente_id=self.cli)
        self._como("u3", "Caio")
        self._comentar(pub)
        self._comentar(vinc)

    def test_tarefa_encerrada_aceita_comentario(self):
        tid = self._tarefa(concluida=True, resultado="concluida")
        self._comentar(tid)

    def test_mencao_em_privada_so_criador_e_responsavel(self):
        tid = self._tarefa()
        self._como("u2", "Beto")
        self._comentar(tid, "@Caio olha", mencionados=["u3", "u1"])
        # u3 não vê a tarefa privada: ignorado. u1 já recebe "comentou" (uma só).
        self.assertEqual(self._notificados(), [("u1", "tarefa_comentario")])

    def test_mencao_em_publica_notifica_quem_foi_marcado(self):
        tid = self._tarefa(publica=True)
        self._como("u2", "Beto")
        self._comentar(tid, "@Caio olha", mencionados=["u3", "u3", "nao-existe", "u2"])
        self.assertEqual(self._notificados(), [("u1", "tarefa_comentario"), ("u3", "tarefa_mencao")])

    def test_editar_so_autor_e_marca_editado(self):
        tid = self._tarefa(publica=True)
        cid = self._comentar(tid, "Primeira versão")["comentario"]["id"]
        self._como("u2", "Beto")
        self.assertEqual(self.client.put(f"/api/tarefas/comentarios/{cid}", json={"texto": "x"}).status_code, 403)
        self._como("u1", "Ana")
        r = self.client.put(f"/api/tarefas/comentarios/{cid}", json={"texto": "Segunda versão"})
        self.assertEqual(r.status_code, 200, r.get_json())
        c = r.get_json()["comentario"]
        self.assertEqual(c["texto"], "Segunda versão")
        self.assertIsNotNone(c["editado_em"])
        with self.S() as s:
            log = s.query(LogAuditoria).filter_by(acao="editar_comentario").one()
            self.assertEqual((log.mudancas[0].valor_de, log.mudancas[0].valor_para), ("Primeira versão", "Segunda versão"))

    def test_remover_logico_autor_ou_admin(self):
        tid = self._tarefa(publica=True)
        cid = self._comentar(tid, "Texto secreto")["comentario"]["id"]
        self._como("u3", "Caio")
        self.assertEqual(self.client.delete(f"/api/tarefas/comentarios/{cid}").status_code, 403)
        self._como("u4", "Dani", perfil="adm")
        r = self.client.delete(f"/api/tarefas/comentarios/{cid}")
        self.assertEqual(r.status_code, 200, r.get_json())
        lista = self.client.get(f"/api/tarefas/{tid}/comentarios").get_json()["comentarios"]
        self.assertEqual(len(lista), 1)
        c = lista[0]
        self.assertEqual((c["removido"], c["texto"], c["removido_por_nome"], c["pode_editar"], c["pode_excluir"]),
                         (True, "", "Dani", False, False))
        with self.S() as s:
            self.assertEqual(s.get(TarefaComentario, cid).texto, "Texto secreto")  # continua no banco
            log = s.query(LogAuditoria).filter_by(acao="remover_comentario").one()
            self.assertEqual(log.metadados["texto"], "Texto secreto")
        # Removido não edita nem remove de novo.
        self._como("u1", "Ana")
        self.assertEqual(self.client.put(f"/api/tarefas/comentarios/{cid}", json={"texto": "y"}).status_code, 409)

    def test_texto_vazio_ou_longo(self):
        tid = self._tarefa()
        self._comentar(tid, "   ", status=400)
        self._comentar(tid, "x" * 2001, status=400)

    def test_contador_agregado_ignora_removidos(self):
        a = self._tarefa()
        b = self._tarefa()
        self._comentar(a, "1")
        cid = self._comentar(a, "2")["comentario"]["id"]
        self._comentar(a, "3")
        self.client.delete(f"/api/tarefas/comentarios/{cid}")
        lista = self.client.get("/api/tarefas?minhas_e_criadas=1").get_json()["tarefas"]
        self.assertEqual({t["id"]: t["comentarios_qtd"] for t in lista}, {a: 2, b: 0})

    def test_excluir_tarefa_apaga_comentarios(self):
        tid = self._tarefa()
        self._comentar(tid)
        self.client.delete(f"/api/tarefas/{tid}")
        with self.S() as s:
            self.assertEqual(s.query(TarefaComentario).count(), 0)


if __name__ == "__main__":
    unittest.main()
