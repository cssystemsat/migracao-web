"""Rota de concluir tarefa: notificação de quem criou ao encerrar e ao trocar
o desfecho de uma tarefa já encerrada (Concluída <-> Cancelada), só quando o
desfecho muda de verdade."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import notificacoes_sql
import rotas.equipe
from models import Base, Tarefa, Usuario


class DesfechoTarefaTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.S = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.S)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        p = patch.object(rotas.equipe, "registrar_acao")
        p.start()
        self.addCleanup(p.stop)
        with self.S() as s:
            s.add_all([
                Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"),
                Usuario(id="u2", usuario="beto", usuario_norm="beto", senha_hash="x", nome="Beto"),
            ])
            s.commit()
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u2"
            s["app_usuario_nome"] = "Beto"
            s["app_usuario_perfil"] = "analista"

    def _tarefa(self, **campos):
        with self.S() as s:
            t = Tarefa(titulo="Ligar", data_limite="2026-12-20", responsavel_id="u2", criado_por="u1", **campos)
            s.add(t)
            s.commit()
            return t.id

    def _concluir(self, tid, resultado, descricao=""):
        with patch.object(notificacoes_sql, "criar_notificacao") as criar:
            r = self.client.post(f"/api/tarefas/{tid}/concluir", json={"resultado": resultado, "descricao": descricao})
        self.assertEqual(r.status_code, 200, r.get_json())
        return [(c.args[0], c.args[1], c.args[2]) for c in criar.call_args_list]

    def test_encerrar_tarefa_aberta_continua_igual(self):
        tid = self._tarefa()
        self.assertEqual(self._concluir(tid, "concluida"),
                         [("u1", "tarefa_concluida", "Beto concluiu uma tarefa que você criou: “Ligar”")])

    def test_troca_concluida_para_cancelada(self):
        tid = self._tarefa(concluida=True, resultado="concluida")
        self.assertEqual(self._concluir(tid, "cancelada", "Cliente desistiu"),
                         [("u1", "tarefa_desfecho_trocado", "Tarefa “Ligar” mudou de Concluída para Cancelada por Beto")])
        with self.S() as s:
            t = s.get(Tarefa, tid)
            self.assertEqual((t.concluida, t.resultado, t.resultado_descricao), (True, "cancelada", "Cliente desistiu"))

    def test_troca_cancelada_para_concluida(self):
        tid = self._tarefa(concluida=True, resultado="cancelada", resultado_descricao="x")
        self.assertEqual(self._concluir(tid, "concluida"),
                         [("u1", "tarefa_desfecho_trocado", "Tarefa “Ligar” mudou de Cancelada para Concluída por Beto")])

    def test_mesmo_desfecho_nao_notifica(self):
        tid = self._tarefa(concluida=True, resultado="cancelada", resultado_descricao="x")
        self.assertEqual(self._concluir(tid, "cancelada", "outro motivo"), [])
        # Encerrada antes de existir "resultado" conta como concluída.
        antiga = self._tarefa(concluida=True, resultado="")
        self.assertEqual(self._concluir(antiga, "concluida"), [])
        self.assertEqual(self._concluir(antiga, "cancelada", "y")[0][2],
                         "Tarefa “Ligar” mudou de Concluída para Cancelada por Beto")


if __name__ == "__main__":
    unittest.main()
