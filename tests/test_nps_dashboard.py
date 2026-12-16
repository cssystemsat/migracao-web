"""CRM → NPS (wootric_sql): faixas do sistema (0-5 detrator, 6-8 passivo,
9-10 promotor, desde 2026-12-16) e a aba Dashboard (evolução mensal e
clientes que nunca avaliaram)."""
import unittest
from datetime import datetime
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import db_sql
import wootric_sql
from models import Base, Cliente, ClienteChurn, WootricAvaliacao

AGORA = datetime(2026, 12, 16, 12, 0)  # UTC


class FaixasTest(unittest.TestCase):
    def test_faixas_0_5_6_8_9_10(self):
        m = wootric_sql._metricas_nps([0, 5, 6, 8, 9, 10])
        self.assertEqual((m["detratores"], m["passivos"], m["promotores"]), (2, 2, 2))
        self.assertEqual(m["nps"], 0)

    def test_sem_avaliacao(self):
        self.assertIsNone(wootric_sql._metricas_nps([])["nps"])


class DashboardTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.S = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.S)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with self.S() as s:
            avaliou = Cliente(idcentral="c1", codigo_idcentral="100", cliente="Avaliou", estagio="ongoing",
                              tem_implantacao=True, implantado=True, csm_nome="Bia")
            nunca = Cliente(idcentral="c2", codigo_idcentral="200", cliente="Nunca", estagio="onboarding",
                            tem_implantacao=True, implantado=False, implantador_nome="Caio", csm_nome="Bia")
            sem_codigo = Cliente(idcentral="", cliente="Sem código", estagio="ongoing")
            cancelado = Cliente(idcentral="c4", codigo_idcentral="400", cliente="Cancelado", estagio="ongoing")
            s.add_all([avaliou, nunca, sem_codigo, cancelado])
            s.flush()
            s.add(ClienteChurn(cliente_id=cancelado.id, data_saida="2026-10-01"))

            def av(wid, score, quando, idcentral="100"):
                return WootricAvaliacao(wootric_id=wid, idcentral=idcentral, score=score, criado_em_wootric=quando)

            s.add_all([
                av("a", 10, datetime(2026, 12, 10)),
                av("b", 3, datetime(2026, 12, 11)),
                av("c", 9, datetime(2026, 11, 5)),
                # 01/12 01:00 UTC = 30/11 22:00 em Brasília: conta em novembro
                av("d", 6, datetime(2026, 12, 1, 1, 0)),
                av("e", 10, datetime(2025, 1, 1)),  # fora dos 12 meses
            ])
            s.commit()

    def test_mensal(self):
        d = wootric_sql.dashboard_nps(agora=AGORA)
        meses = [m["mes"] for m in d["mensal"]]
        self.assertEqual(len(meses), 12)
        self.assertEqual((meses[0], meses[-1]), ("2026-01", "2026-12"))
        dez, nov = d["mensal"][-1], d["mensal"][-2]
        self.assertEqual((dez["total"], dez["nps"]), (2, 0))
        self.assertEqual((nov["total"], nov["promotores"], nov["passivos"]), (2, 1, 1))
        self.assertIsNone(d["mensal"][0]["nps"])

    def test_nunca_avaliaram(self):
        d = wootric_sql.dashboard_nps(agora=AGORA)
        self.assertEqual([c["nome"] for c in d["nunca_avaliaram"]], ["Nunca"])
        c = d["nunca_avaliaram"][0]
        self.assertEqual((c["codigo"], c["responsavel"], c["em_implantacao"]), ("200", "Caio", True))


if __name__ == "__main__":
    unittest.main()
