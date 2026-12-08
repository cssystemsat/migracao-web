"""Evolução financeira (financeiro_sql.py): registro mensal único por
cliente+mês, estimativa pelos meses de contrato, prioridade do registro real,
12 meses no eixo e o mínimo usado pelo Health Score."""
import unittest
from datetime import date
from unittest.mock import patch

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

import db_sql
import financeiro_sql
import health_sql
from models import Base, Cliente, ClienteFinanceiroMensal

HOJE = date(2026, 12, 8)


class SerieTest(unittest.TestCase):
    def test_estimado_pelo_mes_de_contrato(self):
        dados = {"43 - 1": "R$ 500,00", "44 - 2": "R$ 1.000,00", "54 - 12": "-"}
        meses = financeiro_sql.boletos_por_mes_de_contrato(dados, "2026-11-20")
        self.assertEqual(meses, {date(2026, 11, 1): (500.0, 1), date(2026, 12, 1): (1000.0, 2)})

    def test_aba_ongoing_e_sem_entrada(self):
        self.assertEqual(financeiro_sql.boletos_por_mes_de_contrato({"1": "R$ 10,00"}, "2025-12-31"),
                         {date(2025, 12, 1): (10.0, 1)})
        self.assertEqual(financeiro_sql.boletos_por_mes_de_contrato({"1": "R$ 10,00"}, ""), {})

    def test_doze_meses_com_vazios_e_registro_vale_mais(self):
        registros = {date(2026, 12, 1): (1200.0, 1000.0), date(2026, 10, 1): (None, 900.0)}
        estimados = {date(2026, 12, 1): (999.0, 3), date(2026, 10, 1): (800.0, 1)}
        serie = financeiro_sql.montar_serie_financeira(registros, estimados, HOJE)
        self.assertEqual(len(serie), 12)
        self.assertEqual((serie[0]["mes"], serie[-1]["mes"]), ("2026-01", "2026-12"))
        self.assertEqual(serie[-1], {"mes": "2026-12", "boleto": 1200.0, "minimo": 1000.0, "origem": "registro",
                                     "mes_contrato": None})
        # registro só com mínimo: boleto vem do estimado, mínimo do registro
        self.assertEqual(serie[-3], {"mes": "2026-10", "boleto": 800.0, "minimo": 900.0, "origem": "estimado",
                                     "mes_contrato": 1})
        self.assertEqual(serie[0], {"mes": "2026-01", "boleto": None, "minimo": None, "origem": None,
                                    "mes_contrato": None})

    def test_somar_meses_vira_o_ano(self):
        self.assertEqual(financeiro_sql.somar_meses(date(2026, 11, 1), 2), date(2027, 1, 1))
        self.assertEqual(financeiro_sql.somar_meses(date(2026, 1, 1), -1), date(2025, 12, 1))


class BancoTest(unittest.TestCase):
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
            c = Cliente(idcentral="c1", cliente="A", data_entrada="2026-11-20",
                        dados_planilha={"43 - 1": "R$ 500,00", "58- Minimo": "R$ 700,00"})
            s.add(c)
            s.commit()
            self.cid = c.id

    def test_um_registro_por_mes_e_none_nao_apaga(self):
        financeiro_sql.registrar_financeiro_mensal(self.cid, 1000, 800, mes=HOJE)
        financeiro_sql.registrar_financeiro_mensal(self.cid, 1100, None, mes=date(2026, 12, 20))
        self.assertFalse(financeiro_sql.registrar_financeiro_mensal(self.cid, None, None, mes=HOJE))
        with self.S() as s:
            linhas = s.scalars(select(ClienteFinanceiroMensal)).all()
        self.assertEqual(len(linhas), 1)
        self.assertEqual((linhas[0].mes, float(linhas[0].boleto), float(linhas[0].minimo)),
                         (date(2026, 12, 1), 1100.0, 800.0))

    def test_lote(self):
        n = financeiro_sql.registrar_financeiro_em_lote([(self.cid, 10, None), (self.cid, 20, 5)], mes=HOJE)
        self.assertEqual(n, 2)
        with self.S() as s:
            self.assertEqual(s.scalar(select(func.count()).select_from(ClienteFinanceiroMensal)), 1)

    def test_evolucao_e_minimo_do_health(self):
        # Sem registro: mínimo da planilha (reserva).
        ev = financeiro_sql.evolucao_financeira(self.cid, hoje=HOJE)
        self.assertEqual(ev["minimo_atual"], 700.0)
        self.assertEqual(ev["meses"][-2]["origem"], "estimado")  # nov/26 = 1º mês de contrato
        # Com registro: o registro vale (Health Score usa o mesmo).
        financeiro_sql.registrar_financeiro_mensal(self.cid, 900, 1000, mes=HOJE)
        self.assertEqual(financeiro_sql.evolucao_financeira(self.cid, hoje=HOJE)["minimo_atual"], 1000.0)
        with self.S() as s:
            self.assertEqual(health_sql.valor_minimo_do_cliente(s.get(Cliente, self.cid), s), 1000.0)

    def test_linha_da_planilha(self):
        self.assertEqual(financeiro_sql.valores_da_linha_planilha({"6 - Ultimo boleto": "R$ 1.500,00"}), (1500.0, None))


if __name__ == "__main__":
    unittest.main()
