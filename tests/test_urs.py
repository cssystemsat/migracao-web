"""URs por cliente (urs_sql.py): parse das abas, upsert idempotente,
incremental, base sem cliente guardada e ligada depois, última medição e
crescimento base x real."""
import unittest
from datetime import date
from unittest.mock import patch

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

import clientes_sql
import db_sql
import urs_sql
from models import Base, Cliente, UrBase, UrComunicacao

CAB_COM = ["Cliente", "DataAtual", "Atualizados 3 dias", "Atualizados hoje", "Diferença",
           "Variação (%)", "total", "Desatualizados", "DATA"]
CAB_BASE = ["Cliente", "Data", "Qtd7Dias", "Qtd1Dia", "QtdAtual", "Dif7Dias", "Dif1Dia",
            "Percent7Dias", "Percent1Dia"]


def com(base, data, a3, hoje, total_txt):
    return [base, data, a3, hoje, 0, "05.02", total_txt, "lixo", data]


def bas(base, data, q7, q1, qa):
    return [base, data, q7, q1, qa, 0, 0, "x", "y", "", "auxiliar"]


class ParseTest(unittest.TestCase):
    def test_comunicacao_separa_total_e_recalcula_pct(self):
        regs, inval = urs_sql.parse_comunicacao([CAB_COM, com("ssx_a ", "2026-12-01", 10, 9, "3046/16874")])
        r = regs[("SSX_A", date(2026, 12, 1))]
        self.assertEqual((r["desatualizadas"], r["total"]), (3046, 16874))
        self.assertEqual(float(r["pct_desatualizadas"]), 18.05)
        self.assertEqual(inval, 0)

    def test_desatualizadas_negativo_mantido_com_pct(self):
        regs, _ = urs_sql.parse_comunicacao([
            CAB_COM, com("SSX_A", "2026-12-01", 5, 603, "-239/364"), com("SSX_B", "2026-12-01", 5, 5, "-2000/1")])
        a, b = regs[("SSX_A", date(2026, 12, 1))], regs[("SSX_B", date(2026, 12, 1))]
        self.assertEqual((a["desatualizadas"], float(a["pct_desatualizadas"])), (-239, -65.66))
        self.assertIsNone(b["pct_desatualizadas"])  # não cabe em NUMERIC(5,2)

    def test_linha_invalida_contada(self):
        _, inval = urs_sql.parse_comunicacao([CAB_COM, com("SSX_A", "2026-12-01", 1, 1, "sem barra")])
        self.assertEqual(inval, 1)

    def test_base_ignora_colunas_depois_de_i(self):
        regs, _ = urs_sql.parse_base([CAB_BASE + ["Cliente"], bas("SSX_A", "01/12/2026", "1.000", 1005, 1010)])
        r = regs[("SSX_A", date(2026, 12, 1))]
        self.assertEqual((r["qtd_7d"], r["qtd_1d"], r["qtd_atual"]), (1000, 1005, 1010))

    def test_cabecalho_faltando_erro(self):
        with self.assertRaises(urs_sql.ErroPlanilhaUrs):
            urs_sql.parse_comunicacao([["Cliente", "DataAtual"], ["x", "2026-01-01"]])


class BancoTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with self.SessionLocal() as s:
            s.add(Cliente(idcentral="c1", cliente="A", base_ssx="SSX_A"))
            s.add(Cliente(idcentral="c2", cliente="B"))
            s.commit()
            self.id_a = s.scalar(select(Cliente.id).where(Cliente.idcentral == "c1"))
            self.id_b = s.scalar(select(Cliente.id).where(Cliente.idcentral == "c2"))

    def _importar(self, linhas_com, linhas_base=(), completo=False):
        return urs_sql.importar_urs(completo=completo, valores_comunicacao=[CAB_COM, *linhas_com],
                                    valores_base=[CAB_BASE, *linhas_base])

    def _contar(self, modelo):
        with self.SessionLocal() as s:
            return s.scalar(select(func.count()).select_from(modelo))

    def test_idempotente_e_base_sem_cliente_guardada(self):
        linhas = [com("SSX_A", "2026-12-01", 5, 5, "1/10"), com("SSX_X", "2026-12-01", 5, 5, "1/10")]
        r1 = self._importar(linhas, [bas("SSX_X", "2026-12-01", 1, 1, 1)])
        self._importar(linhas, completo=True)
        self.assertEqual(self._contar(UrComunicacao), 2)
        self.assertEqual(r1["sem_cliente"], [{"base_ssx": "SSX_X", "linhas": 2}])

    def test_incremental_so_datas_novas(self):
        self._importar([com("SSX_A", "2026-12-05", 5, 5, "1/10")])
        r = self._importar([com("SSX_A", "2026-12-01", 5, 5, "1/10"), com("SSX_A", "2026-12-05", 6, 6, "2/10")])
        self.assertEqual(r["comunicacao"]["gravadas"], 1)
        self.assertEqual(urs_sql.ultimas_urs_cliente(self.id_a)["comunicacao"]["desatualizadas"], 2)

    def test_preencher_base_liga_linhas_existentes(self):
        self._importar([com("SSX_B", "2026-12-01", 5, 5, "1/10")], [bas("SSX_B", "2026-12-02", 90, 99, 100)])
        self.assertIsNone(urs_sql.ultimas_urs_cliente(self.id_b)["comunicacao"])
        clientes_sql.atualizar_cliente(self.id_b, {"base_ssx": " ssx_b"})
        u = urs_sql.ultimas_urs_cliente(self.id_b)
        self.assertEqual(u["comunicacao"]["data"], "2026-12-01")
        self.assertEqual((u["base"]["dif_7d"], u["base"]["pct_7d"]), (10, 11.11))
        # Trocar a base solta as linhas antigas.
        clientes_sql.atualizar_cliente(self.id_b, {"base_ssx": ""})
        self.assertIsNone(urs_sql.ultimas_urs_cliente(self.id_b)["comunicacao"])

    def test_bases_sem_cliente_somam_tabelas_e_somem_ao_vincular(self):
        self._importar([com("SSX_X", "2026-12-01", 5, 5, "1/10")],
                       [bas("SSX_X", "2026-12-04", 1, 1, 1), bas("SSX_X", "2026-12-02", 1, 1, 1)])
        self.assertEqual(urs_sql.bases_sem_cliente(),
                         [{"base_ssx": "SSX_X", "linhas": 3, "ultima_data": "2026-12-04"}])
        clientes_sql.atualizar_cliente(self.id_b, {"base_ssx": "SSX_X"})
        self.assertEqual(urs_sql.bases_sem_cliente(), [])

    def test_base_repetida_recusada(self):
        with self.assertRaises(clientes_sql.BaseSsxEmUsoError):
            clientes_sql.atualizar_cliente(self.id_b, {"base_ssx": "ssx_a"})

    def test_ultimas_todos(self):
        self._importar([com("SSX_A", "2026-12-01", 5, 5, "1/10"), com("SSX_A", "2026-12-03", 5, 5, "4/10")])
        self.assertEqual(urs_sql.ultimas_urs_todos()[self.id_a]["comunicacao"]["data"], "2026-12-03")


class CrescimentoTest(unittest.TestCase):
    HOJE = date(2026, 12, 31)

    def calc(self, medicoes, dias=30):
        return urs_sql.calcular_crescimento(medicoes, dias=dias, hoje=self.HOJE)

    def test_insuficiente(self):
        self.assertEqual(self.calc([(date(2026, 12, 1), 10, 5)])["situacao"], "dados insuficientes")

    def test_crescimento_com_inicio_antes_da_janela(self):
        r = self.calc([(date(2026, 11, 1), 100, 80), (date(2026, 11, 20), 110, 85), (date(2026, 12, 30), 150, 105)])
        self.assertEqual(r["inicio_data"], "2026-11-20")
        self.assertTrue(r["inicio_antes_da_janela"])
        self.assertEqual((r["crescimento_base"], r["crescimento_real"], r["sem_comunicacao"]), (40, 20, 20))
        self.assertEqual((r["pct_real"], r["situacao"]), (50.0, "crescimento"))

    def test_inicio_dentro_da_janela_quando_nao_ha_anterior(self):
        r = self.calc([(date(2026, 12, 10), 100, 80), (date(2026, 12, 30), 100, 80)])
        self.assertEqual(r["inicio_data"], "2026-12-10")
        self.assertFalse(r["inicio_antes_da_janela"])
        self.assertEqual(r["situacao"], "sem variação relevante")

    def test_recuperacao_e_queda(self):
        self.assertEqual(self.calc([(date(2026, 12, 10), 100, 50), (date(2026, 12, 30), 100, 70)])["situacao"],
                         "recuperação")
        r = self.calc([(date(2026, 12, 10), 100, 70), (date(2026, 12, 30), 80, 50)])
        self.assertEqual((r["situacao"], r["pct_real"]), ("queda", None))


    def test_tudo_comeca_na_primeira_medicao(self):
        r = self.calc([(date(2025, 1, 1), 50, 40), (date(2026, 11, 1), 100, 80), (date(2026, 12, 30), 150, 105)],
                      dias=None)
        self.assertEqual((r["inicio_data"], r["crescimento_base"], r["crescimento_real"]), ("2025-01-01", 100, 65))


def med(data, total, atualizadas, pct=None):
    # atualizadas_hoje propositalmente sem relação (a série não usa essa coluna).
    return {"data": data, "total": total, "desatualizadas": total - atualizadas,
            "atualizadas_hoje": 9999, "pct_desatualizadas": pct}


class SerieEvolucaoTest(unittest.TestCase):
    HOJE = date(2026, 12, 31)

    def serie(self, medicoes, dias=30):
        return urs_sql.serie_evolucao_urs(medicoes, dias=dias, hoje=self.HOJE)

    def test_sem_medicao_serie_vazia(self):
        self.assertEqual(self.serie([])["pontos"], [])

    def test_degrau_ancora_no_inicio_e_estende_ate_hoje(self):
        r = self.serie([med("2026-11-20", 100, 80, 20.0), med("2026-12-10", 120, 90, 25.0),
                        med("2026-10-01", 90, 90)])
        datas = [(p["data"], p["medido_em"]) for p in r["pontos"]]
        # Âncora em 01/12 com o valor de 20/11; medição real; extensão até hoje.
        self.assertEqual(datas, [("2026-12-01", "2026-11-20"), ("2026-12-10", "2026-12-10"),
                                 ("2026-12-31", "2026-12-10")])
        self.assertEqual(r["medicoes"], 1)
        p = r["pontos"][1]
        self.assertEqual((p["total"], p["atualizadas"], p["sem_comunicacao"], p["pct_desatualizadas"]),
                         (120, 90, 30, 25.0))

    def test_so_medicao_antiga_vira_linha_reta_na_janela(self):
        r = self.serie([med("2026-10-01", 90, 70)], dias=7)
        self.assertEqual([(p["data"], p["total"]) for p in r["pontos"]], [("2026-12-24", 90), ("2026-12-31", 90)])
        self.assertEqual(r["medicoes"], 0)

    def test_atualizadas_vem_de_total_menos_desatualizadas(self):
        p = self.serie([med("2026-12-30", 360, 340, 5.6)])["pontos"][0]
        self.assertEqual((p["total"], p["atualizadas"], p["sem_comunicacao"]), (360, 340, 20))

    def test_desatualizadas_negativo_limita_ao_total(self):
        p = self.serie([med("2026-12-30", 100, 110)])["pontos"][0]
        self.assertEqual((p["atualizadas"], p["sem_comunicacao"]), (100, 0))

    def test_tudo_sem_ancora(self):
        r = self.serie([med("2026-12-31", 10, 5), med("2026-01-01", 8, 8)], dias=None)
        self.assertEqual([p["data"] for p in r["pontos"]], ["2026-01-01", "2026-12-31"])
        self.assertEqual(r["inicio"], "2026-01-01")


class ImportacaoAutomaticaTest(unittest.TestCase):
    """Regra do disparo automático (rotas/urs.py), sem thread nem planilha."""

    def setUp(self):
        import rotas.urs as ru
        self.ru = ru
        ru._ultima_tentativa_automatica = 0.0
        p = patch.object(ru, "_iniciar_importacao")
        self.iniciar = p.start()
        self.addCleanup(p.stop)

    def _com_ultima(self, ultima):
        with patch.object(urs_sql, "ultima_importacao_em", return_value=ultima):
            self.ru._disparar_importacao_automatica_se_preciso()

    def test_dispara_quando_antiga_ou_nunca_importou(self):
        from datetime import datetime, timedelta, timezone
        self._com_ultima(datetime.now(timezone.utc) - timedelta(hours=7))
        self.assertEqual(self.iniciar.call_count, 1)
        self.ru._ultima_tentativa_automatica = 0.0
        self._com_ultima(None)
        self.assertEqual(self.iniciar.call_count, 2)

    def test_nao_dispara_quando_recente_nem_logo_apos_tentativa(self):
        from datetime import datetime, timedelta, timezone
        self._com_ultima(datetime.now() - timedelta(hours=1))  # sem fuso, como no SQLite
        self.assertEqual(self.iniciar.call_count, 0)
        self._com_ultima(None)
        self._com_ultima(None)  # 2ª dentro dos 30 min de espera
        self.assertEqual(self.iniciar.call_count, 1)


if __name__ == "__main__":
    unittest.main()
