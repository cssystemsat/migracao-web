"""Tarefas no Histórico > Detalhado da Ficha (2026-12-10): rota só de
leitura /api/clientes/<id>/historico-tarefas com os momentos criada,
concluída, cancelada (com motivo), reaberta, vinculada e desvinculada."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import notificacoes_sql
from models import Base, Cliente, HistoricoCliente, LogAuditoria, Usuario


class HistoricoTarefasClienteTest(unittest.TestCase):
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
        p.start()
        self.addCleanup(p.stop)
        with self.S() as s:
            s.add(Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"))
            a = Cliente(idcentral="c1", cliente="Cliente A", estagio="ongoing")
            b = Cliente(idcentral="c2", cliente="Cliente B", estagio="ongoing")
            s.add_all([a, b])
            s.commit()
            self.cli_a, self.cli_b = a.id, b.id
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "analista"

    def _criar(self, cliente_id=""):
        r = self.client.post("/api/tarefas", json={
            "titulo": "Ligar", "data_limite": "2026-12-20", "responsavel_id": "u1",
            "cliente_id": cliente_id, "publica": False,
        })
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["tarefa"]["id"]

    def _editar(self, tid, cliente_id, titulo="Ligar"):
        r = self.client.put(f"/api/tarefas/{tid}", json={
            "titulo": titulo, "data_limite": "2026-12-20", "responsavel_id": "u1", "cliente_id": cliente_id,
        })
        self.assertEqual(r.status_code, 200, r.get_json())

    def _historico(self, cliente_id):
        r = self.client.get(f"/api/clientes/{cliente_id}/historico-tarefas")
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["itens"]

    def test_momentos_com_motivo_e_sem_edicao(self):
        tid = self._criar(self.cli_a)
        self._editar(tid, self.cli_a, titulo="Ligar de novo")  # edição não aparece
        self.client.post(f"/api/tarefas/{tid}/concluir", json={"resultado": "concluida", "descricao": "Falei com o João"})
        self.client.post(f"/api/tarefas/{tid}/reabrir")
        self.client.post(f"/api/tarefas/{tid}/concluir", json={"resultado": "cancelada", "descricao": "Cliente desistiu"})
        itens = self._historico(self.cli_a)
        self.assertEqual([i["momento"] for i in itens], ["criada", "concluida", "reaberta", "cancelada"])
        self.assertEqual([i["descricao"] for i in itens], ["", "Falei com o João", "", "Cliente desistiu"])
        self.assertTrue(all(i["tarefa_id"] == tid and i["tarefa_existe"] for i in itens))
        # Título atual da tarefa, não o da época.
        self.assertEqual({i["titulo_tarefa"] for i in itens}, {"Ligar de novo"})
        self.assertEqual(itens[0]["autor_nome"], "Ana")
        self.assertTrue(itens[0]["criado_em"].endswith("+00:00"))

    def test_conclusao_sem_descricao_grava_vazio(self):
        tid = self._criar(self.cli_a)
        self.client.post(f"/api/tarefas/{tid}/concluir", json={"resultado": "concluida"})
        with self.S() as s:
            h = s.query(HistoricoCliente).filter_by(titulo="Tarefa concluída").one()
            self.assertIsNone(h.descricao)

    def test_vincular_desvincular_e_trocar(self):
        tid = self._criar("")
        self.assertEqual(self._historico(self.cli_a), [])
        self._editar(tid, self.cli_a)
        self.assertEqual([i["momento"] for i in self._historico(self.cli_a)], ["vinculada"])
        self._editar(tid, self.cli_b)
        self.assertEqual([i["momento"] for i in self._historico(self.cli_a)], ["vinculada", "desvinculada"])
        self.assertEqual([i["momento"] for i in self._historico(self.cli_b)], ["vinculada"])
        self._editar(tid, "")
        # Itens antigos ficam no Histórico do cliente depois de desvincular.
        self.assertEqual([i["momento"] for i in self._historico(self.cli_b)], ["vinculada", "desvinculada"])
        # Reenviar o mesmo cliente não grava nada.
        tid2 = self._criar(self.cli_a)
        self._editar(tid2, self.cli_a)
        self.assertEqual([i["momento"] for i in self._historico(self.cli_a) if i["tarefa_id"] == tid2], ["criada"])

    def test_tarefa_excluida_some_do_cliente_e_fica_na_auditoria(self):
        tid = self._criar(self.cli_a)
        self.client.delete(f"/api/tarefas/{tid}")
        self.assertEqual(self._historico(self.cli_a), [])
        with self.S() as s:
            acoes = [l.acao for l in s.query(LogAuditoria).filter_by(entidade_tipo="tarefa", entidade_id=str(tid))]
        self.assertEqual(acoes, ["criar", "excluir"])

    def test_sair_de_concluida_no_quadro_grava_reaberta(self):
        tid = self._criar(self.cli_a)
        self.client.post(f"/api/tarefas/{tid}/concluir", json={"resultado": "concluida"})
        r = self.client.post(f"/api/tarefas/{tid}/andamento", json={"em_andamento": True})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual([i["momento"] for i in self._historico(self.cli_a)], ["criada", "concluida", "reaberta"])

    def _como(self, usuario_id, nome):
        with self.client.session_transaction() as s:
            s["app_usuario_id"] = usuario_id
            s["app_usuario_nome"] = nome

    def test_tarefa_privada_desvinculada_fica_sem_acesso(self):
        with self.S() as s:
            s.add(Usuario(id="u2", usuario="beto", usuario_norm="beto", senha_hash="x", nome="Beto"))
            s.commit()
        tid = self._criar(self.cli_a)  # privada, criada e com responsável Ana
        self._como("u2", "Beto")
        self.assertTrue(all(i["pode_abrir"] for i in self._historico(self.cli_a)))  # vinculada a este cliente
        self._como("u1", "Ana")
        self._editar(tid, "")
        self._como("u2", "Beto")
        itens = self._historico(self.cli_a)
        self.assertEqual([i["momento"] for i in itens], ["criada", "desvinculada"])
        self.assertTrue(all(i["tarefa_existe"] and not i["pode_abrir"] for i in itens))
        # Quem criou continua abrindo.
        self._como("u1", "Ana")
        self.assertTrue(all(i["pode_abrir"] for i in self._historico(self.cli_a)))

    def test_publica_desvinculada_ou_em_outro_cliente_abre(self):
        with self.S() as s:
            s.add(Usuario(id="u2", usuario="beto", usuario_norm="beto", senha_hash="x", nome="Beto"))
            s.commit()
        tid = self._criar(self.cli_a)
        self.client.put(f"/api/tarefas/{tid}", json={
            "titulo": "Ligar", "data_limite": "2026-12-20", "responsavel_id": "u1",
            "cliente_id": self.cli_b, "publica": True,
        })
        self._como("u2", "Beto")
        self.assertTrue(all(i["pode_abrir"] for i in self._historico(self.cli_a)))

    def test_historico_completo_da_tarefa(self):
        tid = self._criar(self.cli_a)
        self._editar(tid, self.cli_a, titulo="Ligar de novo")
        self.client.post(f"/api/tarefas/{tid}/comentarios", json={"texto": "oi"})
        self.client.post(f"/api/tarefas/{tid}/concluir", json={"resultado": "concluida"})
        self.client.post(f"/api/tarefas/{tid}/reabrir")
        r = self.client.get(f"/api/tarefas/{tid}/historico")
        self.assertEqual(r.status_code, 200, r.get_json())
        itens = r.get_json()["itens"]
        # Edição entra com as mudanças; comentário fica de fora.
        self.assertEqual([i["acao"] for i in itens], ["criar", "editar", "concluir", "reabrir"])
        self.assertEqual(itens[1]["mudancas"], [{"rotulo": "Título", "valor_de": "Ligar", "valor_para": "Ligar de novo"}])
        self.assertEqual(self.client.get("/api/tarefas/999/historico").status_code, 404)

    def test_cliente_inexistente(self):
        r = self.client.get("/api/clientes/9999/historico-tarefas")
        self.assertEqual(r.status_code, 404)


if __name__ == "__main__":
    unittest.main()
