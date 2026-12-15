"""Dashboard de Migração (2026-12-15): quantidades por situação (em
andamento, paralisadas, canceladas, finalizadas) e a lista de empresas de
cada uma, que o modal mostra ao clicar no card."""
import unittest
from datetime import datetime
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import rotas.migracao
from rotas.comum import _CACHE_API, _CACHE_API_LOCK
from models import Base, Cliente, Migracao, Usuario


class DashboardMigracaoTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with _CACHE_API_LOCK:
            _CACHE_API.clear()
        with self.SessionLocal() as s:
            s.add(Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"))
            clientes = {}
            for idc, nome in [("1", "Alfa"), ("2", "Beta"), ("3", "Gama"), ("4", "Delta")]:
                c = Cliente(idcentral=idc, cliente=nome, csm_nome="Bia")
                s.add(c)
                s.flush()
                clientes[nome] = c.id
            s.add_all([
                Migracao(cliente_id=clientes["Alfa"], status="em_andamento", etapa="comando_enviado",
                         plataforma_origem="Omnilink", data_inicio="2026-12-01"),
                # Etapa antiga ("comandos") continua contando como em andamento.
                Migracao(cliente_id=clientes["Delta"], status="em_andamento", etapa="comandos",
                         data_inicio="2026-11-01"),
                Migracao(cliente_id=clientes["Beta"], status="em_andamento", etapa="paralisada",
                         motivo_paralisacao="Aguardando cliente", data_inicio="2026-11-20"),
                Migracao(cliente_id=clientes["Gama"], status="cancelada", motivo="Desistiu",
                         data_inicio="2026-10-01", data_fim="2026-10-15"),
                Migracao(cliente_id=clientes["Gama"], status="concluida", resultado="concluida_pendencias",
                         data_inicio="2026-10-20", data_fim="2026-11-30"),
            ])
            s.commit()
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True

    def test_contagens_e_grupos(self):
        data = self.client.get("/api/migracao/dashboard").get_json()
        self.assertTrue(data["ok"])
        self.assertEqual(
            data["contagens"],
            {"em_andamento": 2, "paralisadas": 1, "canceladas": 1, "finalizadas": 1},
        )
        grupos = data["grupos"]
        self.assertEqual([c["nome"] for c in grupos["em_andamento"]], ["Alfa", "Delta"])
        delta = grupos["em_andamento"][1]
        self.assertEqual((delta["etapa"], delta["etapa_rotulo"]), ("comando_enviado", "Comando enviado"))
        self.assertEqual(grupos["paralisadas"][0]["motivo_paralisacao"], "Aguardando cliente")
        self.assertEqual(grupos["canceladas"][0]["motivo"], "Desistiu")
        finalizada = grupos["finalizadas"][0]
        self.assertEqual((finalizada["idcentral"], finalizada["resultado"]), ("3", "Concluída com pendências"))

    def test_tempo_medio_do_ano(self):
        class Dez2026(datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime(2026, 12, 15)

        with self.SessionLocal() as s:
            alfa = s.query(Cliente).filter_by(cliente="Alfa").one().id
            s.add_all([
                # 2026-03-01 -> 2026-03-20 = 19 dias (e Gama do setUp: 41 dias).
                Migracao(cliente_id=alfa, status="concluida", data_inicio="2026-03-01", data_fim="2026-03-20"),
                # Finalizada em 2025: fora da conta de 2026.
                Migracao(cliente_id=alfa, status="concluida", data_inicio="2025-01-01", data_fim="2025-12-31"),
                # Sem data inicial: fora da média, contada em sem_datas.
                Migracao(cliente_id=alfa, status="concluida", data_inicio="", data_fim="2026-05-05"),
                # Cancelada não conta, mesmo com datas em 2026.
                Migracao(cliente_id=alfa, status="cancelada", data_inicio="2026-01-01", data_fim="2026-06-01"),
            ])
            s.commit()
        with patch.object(rotas.migracao, "datetime", Dez2026):
            data = self.client.get("/api/migracao/dashboard").get_json()
        self.assertEqual(data["tempo_medio"], {"ano": 2026, "dias": 30.0, "qtd": 2, "sem_datas": 1})
        self.assertEqual([c["dias"] for c in data["grupos"]["tempo_medio"]], [41, 19])
        self.assertEqual(data["contagens"]["finalizadas"], 4)
        self.assertNotIn("tempo_medio", data["contagens"])

    def test_tempo_medio_sem_finalizadas_no_ano(self):
        tempo, itens = rotas.migracao._tempo_medio_migracao(
            [{"nome": "X", "data_inicio": "2025-01-01", "data_fim": "2025-02-01"}], 2026)
        self.assertEqual(tempo, {"ano": 2026, "dias": None, "qtd": 0, "sem_datas": 0})
        self.assertEqual(itens, [])

    def test_nao_expoe_senha_de_acesso(self):
        texto = self.client.get("/api/migracao/dashboard").get_data(as_text=True)
        self.assertNotIn("senha", texto)


if __name__ == "__main__":
    unittest.main()
