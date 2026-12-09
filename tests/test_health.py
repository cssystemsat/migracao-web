"""Health Score (health_sql.py): cada fator dentro/fora de cada faixa,
limites, máximos, sem dados; score nunca abaixo de 0; registro único por
cliente+dia+origem; Saude da planilha; config."""
import unittest
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

import db_sql
import health_sql
import marcos_implantacao
from models import Base, Cliente, ClienteChamadosContagem, ClienteChurn, ClienteHealthRegistro, Flag, UrComunicacao

CFG = dict(health_sql.CONFIG_PADRAO)
HOJE = date(2026, 12, 8)


class QuedaUrsTest(unittest.TestCase):
    def queda(self, inicio, fim):
        # início 40 dias atrás (antes da janela de 30), fim ontem
        return health_sql.fator_queda_urs([(HOJE - timedelta(days=40), inicio, 0), (HOJE - timedelta(days=1), fim, 0)],
                                          CFG, HOJE)

    def test_faixas(self):
        self.assertEqual(self.queda(100, 96)["desconto"], 0)     # 4%
        self.assertEqual(self.queda(100, 95)["desconto"], 10)    # 5% (limite inclusivo)
        self.assertEqual(self.queda(100, 90)["desconto"], 10)    # 10% (limite inclusivo)
        self.assertEqual(self.queda(1000, 899)["desconto"], 20)  # 10,1%
        self.assertEqual(self.queda(100, 50)["desconto"], 20)

    def test_crescimento_nao_desconta(self):
        f = self.queda(100, 130)
        self.assertEqual((f["desconto"], f["sem_dados"]), (0, False))
        self.assertIn("+30%", f["valor"])

    def test_sem_dados_com_menos_de_2_medicoes(self):
        f = health_sql.fator_queda_urs([(HOJE, 100, 90)], CFG, HOJE)
        self.assertTrue(f["sem_dados"])
        self.assertEqual(f["desconto"], 0)

    def test_total_inicial_zero_e_sem_dados(self):
        self.assertTrue(self.queda(0, 10)["sem_dados"])


class DesatualizadasTest(unittest.TestCase):
    def d(self, pct):
        return health_sql.fator_urs_desatualizadas(pct, CFG)["desconto"]

    def test_faixas(self):
        self.assertEqual(self.d(19.99), 0)
        self.assertEqual(self.d(20), 10)
        self.assertEqual(self.d(40), 10)
        self.assertEqual(self.d(40.01), 20)
        self.assertEqual(self.d(-5), 0)  # negativo (URs apagadas no dia) conta como 0

    def test_sem_dados(self):
        f = health_sql.fator_urs_desatualizadas(None, CFG)
        self.assertEqual((f["sem_dados"], f["desconto"]), (True, 0))


class ConsumoTest(unittest.TestCase):
    def c(self, urs, unit=10.0, minimo=1000.0):
        return health_sql.fator_consumo(urs, unit, minimo, CFG)

    def test_faixas(self):
        self.assertEqual(self.c(100)["desconto"], 0)   # 100%
        self.assertEqual(self.c(150)["desconto"], 0)
        self.assertEqual(self.c(99)["desconto"], 10)   # 99%
        self.assertEqual(self.c(70)["desconto"], 10)   # 70% (não é < 70)
        self.assertEqual(self.c(69)["desconto"], 20)   # 69%
        self.assertEqual(self.c(0)["desconto"], 20)

    def test_sem_dados(self):
        self.assertTrue(self.c(None)["sem_dados"])
        self.assertTrue(self.c(100, unit=None)["sem_dados"])
        self.assertTrue(self.c(100, minimo=None)["sem_dados"])
        self.assertTrue(self.c(100, minimo=0)["sem_dados"])
        self.assertIn("valor unitário", self.c(100, unit=None)["texto"])


class ChamadosFlagsMarcosTest(unittest.TestCase):
    def test_chamados_por_unidade_e_maximo(self):
        quando = datetime(2026, 12, 7, tzinfo=timezone.utc)
        self.assertEqual(health_sql.fator_chamados(0, quando, CFG)["desconto"], 0)
        self.assertEqual(health_sql.fator_chamados(2, quando, CFG)["desconto"], 6)
        self.assertEqual(health_sql.fator_chamados(5, quando, CFG)["desconto"], 15)
        self.assertEqual(health_sql.fator_chamados(9, quando, CFG)["desconto"], 15)
        self.assertEqual(health_sql.fator_chamados(2, quando, CFG)["texto"], "Chamados abertos (2, contados em 07/12)")

    def test_chamados_nunca_contados(self):
        f = health_sql.fator_chamados(None, None, CFG)
        self.assertEqual((f["sem_dados"], f["desconto"]), (True, 0))

    def test_flags(self):
        self.assertEqual(health_sql.fator_flags(0, CFG)["desconto"], 0)
        self.assertEqual(health_sql.fator_flags(2, CFG)["desconto"], 10)
        self.assertEqual(health_sql.fator_flags(3, CFG)["desconto"], 15)
        self.assertEqual(health_sql.fator_flags(7, CFG)["desconto"], 15)

    def test_marcos(self):
        v = [{"nome": "A", "vencimento": date(2026, 12, 2)}]
        self.assertEqual(health_sql.fator_marcos([], CFG)["desconto"], 0)
        f = health_sql.fator_marcos(v, CFG)
        self.assertEqual(f["desconto"], 10)
        self.assertEqual(f["texto"], "Marco atrasado (A, venceu 02/12)")
        self.assertEqual(health_sql.fator_marcos(v * 3, CFG)["desconto"], 20)
        self.assertTrue(health_sql.fator_marcos(None, CFG)["sem_dados"])
        nao = health_sql.fator_marcos(None, CFG, aplicavel=False, motivo="cliente cancelado")
        self.assertEqual((nao["sem_dados"], nao["desconto"]), (False, 0))

    def test_marcos_vencidos_regra_do_front(self):
        entrada = "2026-11-01"
        # marco-1 vence com > 7 dias; marco-2 com > 21 dias
        self.assertEqual(marcos_implantacao.marcos_vencidos(entrada, [], date(2026, 11, 8)), [])
        v = marcos_implantacao.marcos_vencidos(entrada, [], date(2026, 11, 23))
        self.assertEqual([m["marco"] for m in v], ["marco-1", "marco-2"])
        self.assertEqual(v[0]["vencimento"], date(2026, 11, 8))
        self.assertEqual(marcos_implantacao.marcos_vencidos(entrada, ["marco-1"], date(2026, 11, 23))[0]["marco"],
                         "marco-2")
        self.assertEqual(marcos_implantacao.marcos_vencidos("", [], HOJE), [])


class ScoreTest(unittest.TestCase):
    def test_nunca_abaixo_de_zero(self):
        fatores = [health_sql._fator("x", "x", 60), health_sql._fator("y", "y", 70)]
        self.assertEqual(health_sql.somar_score(fatores), 0)

    def test_sem_dados_nao_desconta(self):
        fatores = [health_sql._fator("x", "x", 20), {**health_sql._fator("y", "y", 50), "sem_dados": True}]
        self.assertEqual(health_sql.somar_score(fatores), 80)

    def test_pior_caso_padrao_fica_em_zero(self):
        pior = sum(CFG[k] for k in ("urs_queda_desconto2", "urs_desat_desconto2", "consumo_desconto2",
                                     "chamados_maximo", "flags_maximo", "marcos_maximo"))
        self.assertEqual(pior, 110)
        self.assertEqual(health_sql.somar_score([health_sql._fator("x", "x", pior)]), 0)

    def test_cor(self):
        self.assertEqual(health_sql.faixa_de_cor(80, CFG), "verde")
        self.assertEqual(health_sql.faixa_de_cor(79, CFG), "ambar")
        self.assertEqual(health_sql.faixa_de_cor(60, CFG), "ambar")
        self.assertEqual(health_sql.faixa_de_cor(59, CFG), "vermelho")

    def test_saude_da_planilha(self):
        self.assertEqual(health_sql.saude_da_planilha({"28 - Saude": "96,84%"}), 97)
        self.assertEqual(health_sql.saude_da_planilha({"Saude": "100,00%"}), 100)
        self.assertIsNone(health_sql.saude_da_planilha({"Saude": "-"}))
        self.assertIsNone(health_sql.saude_da_planilha(None))

    def test_valor_brl(self):
        self.assertEqual(health_sql.valor_brl("R$ 1.500,00"), 1500.0)
        self.assertEqual(health_sql.valor_brl("R$ 7,49"), 7.49)
        self.assertIsNone(health_sql.valor_brl("-"))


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
            c = Cliente(idcentral="c1", cliente="A", data_entrada="2026-11-01", estagio="onboarding",
                        tem_implantacao=True, implantado=False, valor_unitario_ur=10,
                        dados_planilha={"58- Minimo": "R$ 1.000,00", "28 - Saude": "83,33%"})
            s.add(c)
            s.flush()
            self.cid = c.id
            s.add_all([
                UrComunicacao(base_ssx="A", cliente_id=c.id, data=HOJE - timedelta(days=40), total=100,
                              atualizadas_hoje=90, desatualizadas=10, pct_desatualizadas=10),
                UrComunicacao(base_ssx="A", cliente_id=c.id, data=HOJE - timedelta(days=1), total=80,
                              atualizadas_hoje=40, desatualizadas=36, pct_desatualizadas=45),
                Flag(cliente_id=c.id, nivel="yellow", problema="x", aberta_em=datetime.now(timezone.utc)),
                ClienteChamadosContagem(cliente_id=c.id, abertos=2, contado_em=datetime.now(timezone.utc)),
            ])
            s.commit()

    def test_calcula_todos_os_fatores(self):
        r = health_sql.calcular_health(self.cid, hoje=HOJE)
        descontos = {f["chave"]: f["desconto"] for f in r["fatores"]}
        # queda 20% -> 20; desat 45% -> 20; consumo 80*10/1000 = 80% -> 10;
        # 2 chamados -> 6; 1 flag -> 5; marcos 1 e 2 vencidos (entrada 01/11) -> 20.
        self.assertEqual(descontos, {"queda_urs": 20, "urs_desatualizadas": 20, "consumo": 10,
                                     "chamados": 6, "flags": 5, "marcos": 20})
        self.assertEqual(r["score"], 19)
        self.assertEqual(r["fase"], "implantacao")

    def test_cancelado_nao_tem_marco_atrasado(self):
        with self.S() as s:
            s.add(ClienteChurn(cliente_id=self.cid, data_saida="2026-12-01"))
            s.commit()
        marcos = next(f for f in health_sql.calcular_health(self.cid, hoje=HOJE)["fatores"] if f["chave"] == "marcos")
        self.assertEqual((marcos["desconto"], marcos["sem_dados"]), (0, False))

    def test_registro_unico_por_dia_e_origem(self):
        health_sql.registrar_health(self.cid, hoje=HOJE)
        health_sql.registrar_health(self.cid, hoje=HOJE)
        health_sql.importar_saude_da_planilha(hoje=HOJE)
        health_sql.importar_saude_da_planilha(hoje=HOJE)  # idempotente
        with self.S() as s:
            linhas = s.execute(select(ClienteHealthRegistro.origem, ClienteHealthRegistro.score)
                               .order_by(ClienteHealthRegistro.origem)).all()
        self.assertEqual([tuple(l) for l in linhas], [("planilha", 83), ("sistema", 19)])

    def test_contagem_de_chamados_recalcula_quando_muda(self):
        with patch.object(health_sql, "registrar_health_seguro") as reg:
            self.assertFalse(health_sql.salvar_contagem_chamados(self.cid, 2))
            reg.assert_not_called()
            self.assertTrue(health_sql.salvar_contagem_chamados(self.cid, 0))
            reg.assert_called_once_with(self.cid)

    def test_falha_na_contagem_mantem_a_anterior(self):
        def falha(_cliente):
            raise RuntimeError("API fora")
        self.assertFalse(health_sql.contar_chamados_do_cliente(self.cid, falha))
        with self.S() as s:
            self.assertEqual(s.get(ClienteChamadosContagem, self.cid).abertos, 2)

    def test_config_salva_valida_e_metas_vazias(self):
        cfg = health_sql.salvar_config({"meta_onboarding": "80", "flags_desconto": "4"}, autor="t")
        self.assertEqual((cfg["meta_onboarding"], cfg["flags_desconto"], cfg["meta_ongoing"]), (80, 4, None))
        with self.assertRaises(health_sql.HealthErro):
            health_sql.salvar_config({"urs_desat_faixa1": "50"})  # > faixa2 (40)
        with self.assertRaises(health_sql.HealthErro):
            health_sql.salvar_config({"flags_desconto": ""})
        self.assertEqual(health_sql.ler_config()["flags_desconto"], 4)

    def test_evolucao_traz_meta_da_fase(self):
        health_sql.salvar_config({"meta_implantacao": "70"})
        health_sql.registrar_health(self.cid, hoje=HOJE)
        ev = health_sql.evolucao_health(self.cid)
        self.assertEqual((ev["meta"], ev["fase_rotulo"]), (70, "Implantação"))
        self.assertEqual(ev["registros"], [{"data": "2026-12-08", "score": 19, "origem": "sistema",
                                            "fase": "implantacao"}])

    def test_rotina_diaria(self):
        r = health_sql.executar_rotina_diaria(contar=lambda c: 7, hoje=HOJE)
        self.assertEqual(r, {"clientes": 1, "chamados_contados": 1, "scores": 1})
        with self.S() as s:
            self.assertEqual(s.get(ClienteChamadosContagem, self.cid).abertos, 7)
            # a contagem nova de chamados também recalcula o score na data
            # real (hoje_local); aqui só interessa o registro do dia da rotina
            self.assertEqual(s.scalar(select(func.count()).select_from(ClienteHealthRegistro)
                                      .where(ClienteHealthRegistro.data == HOJE)), 1)


if __name__ == "__main__":
    unittest.main()
