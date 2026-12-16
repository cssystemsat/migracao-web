"""Indicadores do Dashboard inicial (2026-12-16): regras de cada card
(indicadores_dashboard) e a rota /api/dashboard/indicadores."""
import unittest
from datetime import date, datetime, timezone
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import indicadores_dashboard as ind
from models import (Base, Cliente, ClienteChurn, ClienteHealthRegistro, ContatoAtivo, Flag, Migracao,
                    MigracaoVeiculo, Usuario)
from rotas.comum import _CACHE_API, _CACHE_API_LOCK

HOJE = date(2026, 12, 16)


class UtilidadesTest(unittest.TestCase):
    def test_variacao(self):
        self.assertEqual(ind.variacao_pct(110, 100), 10.0)
        self.assertEqual(ind.variacao_pct(90, 100), -10.0)
        self.assertIsNone(ind.variacao_pct(5, 0))
        self.assertIsNone(ind.variacao_pct(None, 3))

    def test_media_na_janela_ignora_fora_dos_12_meses(self):
        itens = [(date(2025, 12, 16), 500), (date(2025, 12, 17), 10), (date(2026, 12, 16), 20), (date(2026, 12, 17), 900)]
        self.assertEqual(ind.media_na_janela(itens, HOJE), 15.0)

    def test_pontos_mensais(self):
        pontos = ind.pontos_mensais(HOJE)
        self.assertEqual(len(pontos), 13)
        self.assertEqual(pontos[0], date(2025, 12, 31))
        self.assertEqual(pontos[-2], date(2026, 11, 30))
        self.assertEqual(pontos[-1], HOJE)

    def test_mesmo_dia_mes_anterior(self):
        self.assertEqual(ind.mesmo_dia_mes_anterior(date(2026, 3, 31)), date(2026, 2, 28))
        self.assertEqual(ind.mesmo_dia_mes_anterior(date(2026, 1, 10)), date(2025, 12, 10))

    def test_abertos_no_dia(self):
        intervalos = [(date(2026, 12, 1), None), (date(2026, 12, 1), date(2026, 12, 10)), (date(2026, 12, 20), None)]
        self.assertEqual(ind.abertos_no_dia(intervalos, date(2026, 12, 9)), 2)
        self.assertEqual(ind.abertos_no_dia(intervalos, date(2026, 12, 10)), 1)  # encerrada no dia não conta

    def test_status_da_meta(self):
        menor = ind._card("x", "X", valor=12, unidade="", meta={"valor": 10, "texto": "<10"}, melhor="menor",
                          serie=[], subs=[])
        maior = ind._card("y", "Y", valor=85, unidade="", meta={"valor": 80, "texto": "80"}, melhor="maior",
                          serie=[], subs=[])
        self.assertEqual((menor["status"], maior["status"]), ("fora", "ok"))


class IndicadoresBancoTest(unittest.TestCase):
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
            ids = []
            for i in range(5):
                c = Cliente(idcentral=str(i + 1), cliente=f"C{i}", csm_nome="Bia")
                s.add(c)
                s.flush()
                ids.append(c.id)
            self.ids = ids
            s.add(ClienteChurn(cliente_id=ids[4], data_saida="2026-11-01"))
            s.commit()

    def _add(self, *objs):
        with self.SessionLocal() as s:
            s.add_all(objs)
            s.commit()

    def test_cobertura_conta_so_falei_de_ativos_no_mes(self):
        a, b, c, _, churn = self.ids
        self._add(
            ContatoAtivo(cliente_id=a, data=date(2026, 12, 2)),
            ContatoAtivo(cliente_id=a, data=date(2026, 12, 16)),  # mesmo cliente conta 1 vez
            ContatoAtivo(cliente_id=b, data=date(2026, 12, 16), resultado="sem_resposta"),
            ContatoAtivo(cliente_id=c, data=date(2026, 11, 30)),  # mês passado
            ContatoAtivo(cliente_id=churn, data=date(2026, 12, 5)),  # cancelado fica fora
            ContatoAtivo(cliente_id=c, data=date(2026, 11, 10)),
        )
        card = ind.card_cobertura(HOJE)
        self.assertEqual(card["valor"], 25.0)  # 1 de 4 ativos
        self.assertEqual(card["serie"][0]["valor"], 0.0)
        self.assertEqual(card["serie"][1]["valor"], 25.0)
        self.assertEqual(len(card["serie"]), 16)
        # Mês anterior até o dia 16: só o contato de 10/11 → 25% → variação 0.
        self.assertEqual(card["variacao"], 0.0)
        self.assertEqual(card["subs"][0]["valor"], 25.0)  # hoje

    def test_red_flags_abertas_por_dia(self):
        a, b, _, _, churn = self.ids
        utc = timezone.utc
        self._add(
            Flag(cliente_id=a, nivel="red", problema="x", aberta_em=datetime(2026, 10, 1, 12, tzinfo=utc)),
            Flag(cliente_id=b, nivel="red", problema="x", aberta_em=datetime(2026, 11, 1, 12, tzinfo=utc),
                 encerrada_em=datetime(2026, 12, 10, 12, tzinfo=utc)),
            Flag(cliente_id=b, nivel="yellow", problema="x", aberta_em=datetime(2026, 12, 1, 12, tzinfo=utc)),
            Flag(cliente_id=churn, nivel="red", problema="x", aberta_em=datetime(2026, 10, 1, 12, tzinfo=utc)),
        )
        card = ind.card_red_flags(HOJE)
        self.assertEqual(card["valor"], 1)
        self.assertEqual(card["complemento"], "25% da base")
        self.assertEqual(card["variacao"], -50.0)  # 16/11 tinha 2
        self.assertEqual(card["status"], "ok")
        self.assertEqual(card["subs"][0]["valor"], 1)  # yellow
        self.assertEqual(len(card["serie"]), 91)

    def test_health_ignora_dia_incompleto(self):
        a, b, c, d, _ = self.ids
        regs = []
        for cid, score, fase in [(a, 90, "ongoing"), (b, 70, "onboarding"), (c, 80, "ongoing"), (d, 60, "implantacao")]:
            regs.append(ClienteHealthRegistro(cliente_id=cid, data=date(2026, 12, 15), score=score, fase=fase, fatores=[]))
        # Hoje só uma ficha aberta: não pode virar o "valor do dia".
        regs.append(ClienteHealthRegistro(cliente_id=a, data=HOJE, score=100, fase="ongoing", fatores=[]))
        self._add(*regs)
        card = ind.card_health(HOJE)
        self.assertEqual(card["valor"], 75.0)
        subs = {s["rotulo"].split(" ·")[0]: s["valor"] for s in card["subs"]}
        self.assertEqual(subs, {"Implantação": 60.0, "Onboarding": 70.0, "Ongoing": 85.0})
        self.assertEqual(card["status"], "fora")  # meta = verde (80)

    def test_tempo_migracao_e_veiculos(self):
        a = self.ids[0]
        m = Migracao(cliente_id=a, status="concluida", data_inicio="2026-09-01", data_fim="2026-11-30")
        self._add(m, Migracao(cliente_id=a, status="concluida", data_inicio="2026-12-01", data_fim="2026-12-11"),
                  Migracao(cliente_id=a, status="cancelada", data_inicio="2026-01-01", data_fim="2026-12-01"))
        veiculos = [MigracaoVeiculo(migracao_id=m.id, cliente="x", veiculo=f"P{i}", migracao_confirmada_ssx=True,
                                    migracao_confirmada_em=em)
                    for i, em in enumerate(["2026-12-16 10:00:00", "2026-12-02 09:00:00", "2026-03-01", "2025-05-01"])]
        self._add(*veiculos)
        card = ind.card_tempo_migracao(HOJE)
        self.assertEqual(card["valor"], 50.0)  # (90 + 10) / 2
        self.assertEqual([s["valor"] for s in card["subs"]], [1, 2, 3])
        self.assertEqual(card["serie"][-1]["rotulo"], "hoje")

    def test_rota_devolve_os_seis_cards_mesmo_com_um_quebrado(self):
        client = app.app.test_client()
        with client.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id="u1", app_usuario_nome="Ana", app_usuario_perfil="adm",
                     app_usuario_admin=True)
        with patch.object(ind, "CARDS", ind.CARDS[:-1] + [("tempo_implantacao", "Tempo de implantação",
                                                          lambda hoje: 1 / 0)]):
            data = client.get("/api/dashboard/indicadores").get_json()
        self.assertTrue(data["ok"])
        self.assertEqual([c["chave"] for c in data["cards"]],
                         ["cobertura", "ttfv", "health", "red_flags", "tempo_migracao", "tempo_implantacao"])
        self.assertIn("erro", data["cards"][-1])
        self.assertNotIn("erro", data["cards"][0])


if __name__ == "__main__":
    unittest.main()
