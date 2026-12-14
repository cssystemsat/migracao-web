"""Urgência da tarefa (normal/alta/urgente, 2026-12-14): validação na API,
padrão, edição registrada no log e pontos na urgência da Carteira."""
import datetime as dt
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import meu_painel_sql as mp
import notificacoes_sql
from models import Base, Cliente, LogAuditoriaMudanca, Tarefa, Usuario


class TarefaUrgenciaApiTest(unittest.TestCase):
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
            c = Cliente(idcentral="c1", cliente="Cliente A", estagio="ongoing")
            s.add(c)
            s.commit()
            self.cli = c.id
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "analista"

    def _corpo(self, **extra):
        return {"titulo": "Ligar", "data_limite": "2026-12-20", "responsavel_id": "u1",
                "cliente_id": self.cli, **extra}

    def test_padrao_normal_e_valores_validos(self):
        r = self.client.post("/api/tarefas", json=self._corpo())
        self.assertEqual(r.get_json()["tarefa"]["urgencia"], "normal")
        r = self.client.post("/api/tarefas", json=self._corpo(urgencia="URGENTE"))
        self.assertEqual(r.get_json()["tarefa"]["urgencia"], "urgente")

    def test_valor_invalido_400(self):
        for valor in ("media", 5, "", None):
            r = self.client.post("/api/tarefas", json=self._corpo(urgencia=valor))
            self.assertEqual(r.status_code, 400, valor)
            self.assertIn("Urgência inválida", r.get_json()["error"])
        tid = self.client.post("/api/tarefas", json=self._corpo()).get_json()["tarefa"]["id"]
        r = self.client.put(f"/api/tarefas/{tid}", json=self._corpo(urgencia="9"))
        self.assertEqual(r.status_code, 400)

    def test_edicao_sem_campo_mantem_e_mudanca_vai_pro_log(self):
        tid = self.client.post("/api/tarefas", json=self._corpo(urgencia="alta")).get_json()["tarefa"]["id"]
        r = self.client.put(f"/api/tarefas/{tid}", json=self._corpo())
        self.assertEqual(r.get_json()["tarefa"]["urgencia"], "alta")
        r = self.client.put(f"/api/tarefas/{tid}", json=self._corpo(urgencia="urgente"))
        self.assertEqual(r.get_json()["tarefa"]["urgencia"], "urgente")
        with self.S() as s:
            m = s.query(LogAuditoriaMudanca).filter_by(campo="urgencia").one()
            self.assertEqual((m.rotulo, m.valor_de, m.valor_para), ("Urgência", "alta", "urgente"))


class UrgenciaCarteiraTest(unittest.TestCase):
    def test_tarefa_urgente_soma_10_alem_do_atraso_mesmo_com_black_flag(self):
        base = {"churn_pendente": "", "contato": None, "contato_vencido": False, "urs_pct": None, "health": None}
        self.assertEqual(mp.urgencia_carteira({**base, "flag": None, "tarefas": {"atrasadas": 1, "urgentes": 0}}), 20)
        self.assertEqual(mp.urgencia_carteira({**base, "flag": None, "tarefas": {"atrasadas": 1, "urgentes": 1}}), 30)
        # vence hoje (sem atraso): só os +10
        self.assertEqual(mp.urgencia_carteira({**base, "flag": None, "tarefas": {"atrasadas": 0, "urgentes": 1}}), 10)
        self.assertEqual(mp.urgencia_carteira({**base, "flag": {"nivel": "black"}, "tarefas": {"atrasadas": 1, "urgentes": 1}}), 55)

    def test_resumo_conta_urgentes_atrasadas_ou_de_hoje(self):
        hoje = dt.date(2026, 12, 14)
        ts = [Tarefa(data_limite="2026-12-13", urgencia="urgente"), Tarefa(data_limite="2026-12-14", urgencia="urgente"),
              Tarefa(data_limite="2026-12-15", urgencia="urgente"), Tarefa(data_limite="2026-12-10", urgencia="alta")]
        r = mp._resumo_tarefas(ts, hoje)
        self.assertEqual((r["urgentes"], r["atrasadas"], r["vencem_hoje"]), (2, 2, 1))


if __name__ == "__main__":
    unittest.main()
