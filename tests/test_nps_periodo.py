"""CRM → NPS: período personalizado (De/Até em datas de Brasília) e todo o
histórico (2026-12-11), além dos últimos N dias que já existiam."""
import unittest
from datetime import date, datetime
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import rotas.crm
import wootric_sql
from models import Base, Usuario, WootricAvaliacao

# criado_em_wootric é UTC sem fuso; Brasília = UTC-3.
NOTAS = [
    ("w1", 10, datetime(2025, 3, 13, 12, 0)),   # bem antiga
    ("w2", 9, datetime(2026, 11, 1, 2, 59)),    # 31/10 23:59 em Brasília
    ("w3", 3, datetime(2026, 11, 1, 3, 0)),     # 01/11 00:00 em Brasília
    ("w4", 8, datetime(2026, 11, 30, 15, 0)),   # 30/11 12:00
    ("w5", 10, datetime(2026, 12, 1, 3, 0)),    # 01/12 00:00
    ("w6", 6, datetime(2026, 12, 10, 12, 0)),   # 10/12
]


class NpsPeriodoTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with self.SessionLocal() as s:
            s.add(Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"))
            for wid, score, criado in NOTAS:
                s.add(WootricAvaliacao(wootric_id=wid, idcentral="", score=score, texto="",
                                       email="", criado_em_wootric=criado))
            s.commit()

    def _ids(self, painel):
        return [a["wootric_id"] for a in painel["avaliacoes"]]

    def test_personalizado_usa_dias_de_brasilia_inclusivos(self):
        painel = wootric_sql.painel_nps(de=date(2026, 11, 1), ate=date(2026, 11, 30))
        self.assertEqual(self._ids(painel), ["w4", "w3"])
        self.assertEqual((painel["de"], painel["ate"], painel["dias"]), ("2026-11-01", "2026-11-30", None))
        # Período anterior de mesmo tamanho (02/10..31/10): pega só a w2.
        self.assertEqual(painel["anterior"]["total"], 1)
        self.assertEqual(painel["atual"]["nps"], -50)  # 1 detrator, 1 passivo

    def test_personalizado_de_um_dia_so(self):
        painel = wootric_sql.painel_nps(de=date(2026, 12, 1), ate=date(2026, 12, 1))
        self.assertEqual(self._ids(painel), ["w5"])

    def test_todo_o_historico_traz_todas_sem_comparacao(self):
        painel = wootric_sql.painel_nps(tudo=True)
        self.assertEqual(self._ids(painel), ["w6", "w5", "w4", "w3", "w2", "w1"])
        self.assertIsNone(painel["anterior"])
        self.assertTrue(painel["tudo"])
        self.assertEqual(painel["atual"]["total"], 6)

    def test_ultimos_dias_continua_igual(self):
        painel = wootric_sql.painel_nps(30, agora=datetime(2026, 12, 11, 12, 0))
        self.assertEqual(self._ids(painel), ["w6", "w5", "w4"])
        self.assertEqual(painel["dias"], 30)
        self.assertEqual(painel["anterior"]["total"], 2)  # w3 e w2


class NpsPeriodoRotaTest(NpsPeriodoTest):
    def setUp(self):
        super().setUp()
        p = patch.object(rotas.crm, "_disparar_sync_wootric_em_segundo_plano", lambda: None)
        p.start()
        self.addCleanup(p.stop)
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True

    def test_rota_tudo(self):
        r = self.client.get("/api/nps?periodo=tudo").get_json()
        self.assertTrue(r["ok"])
        self.assertEqual(len(r["avaliacoes"]), 6)
        self.assertIsNone(r["anterior"])

    def test_rota_personalizado(self):
        r = self.client.get("/api/nps?de=2026-11-01&ate=2026-11-30").get_json()
        self.assertEqual([a["wootric_id"] for a in r["avaliacoes"]], ["w4", "w3"])

    def test_rota_personalizado_invalido(self):
        self.assertEqual(self.client.get("/api/nps?de=2026-12-10&ate=2026-12-01").status_code, 400)
        self.assertEqual(self.client.get("/api/nps?de=2026-12-10").status_code, 400)
        self.assertEqual(self.client.get("/api/nps?de=xx&ate=2026-12-01").status_code, 400)


if __name__ == "__main__":
    unittest.main()
