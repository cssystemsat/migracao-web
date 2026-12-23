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
from models import (Base, Cliente, ClienteChurn, ClienteHealthRegistro, ContatoAtivo, Flag, FlagEvento, Migracao,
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

    def test_red_flags_numero_listas_e_sem_mudanca_um_ponto_so(self):
        a, b, _, _, churn = self.ids
        utc = timezone.utc
        self._add(
            Flag(cliente_id=a, nivel="red", problema="x", responsavel_nome="Bia",
                 aberta_em=datetime(2026, 10, 1, 12, tzinfo=utc)),
            Flag(cliente_id=b, nivel="red", problema="x", aberta_em=datetime(2026, 11, 1, 12, tzinfo=utc),
                 encerrada_em=datetime(2026, 12, 10, 12, tzinfo=utc)),
            Flag(cliente_id=b, nivel="yellow", problema="x", aberta_em=datetime(2026, 12, 1, 12, tzinfo=utc)),
            Flag(cliente_id=churn, nivel="red", problema="x", aberta_em=datetime(2026, 10, 1, 12, tzinfo=utc)),
        )
        card = ind.card_red_flags(HOJE)
        self.assertEqual(card["valor"], 1)
        self.assertEqual(card["status"], "ok")
        self.assertEqual(card["complemento"], "")
        # Nada mudou desde o início do acompanhamento: um ponto só e 0%.
        self.assertEqual([p["valor"] for p in card["serie"]], [1])
        self.assertEqual(card["variacao"], 0.0)
        self.assertEqual(card["forma"], "degraus")
        self.assertEqual([(s["valor"], s["lista"]) for s in card["subs"]], [(1, "yellow"), (0, "black")])
        self.assertEqual([i["cliente"] for i in card["listas"]["red"]], ["C0"])
        self.assertEqual(card["listas"]["red"][0]["responsavel"], "Bia")
        self.assertEqual(card["listas"]["red"][0]["aberta_em"], "2026-10-01")
        self.assertEqual(card["listas"]["black"], [])

    def test_red_flags_serie_so_nas_mudancas_e_pct_contra_o_inicio(self):
        a, b, c, d, _ = self.ids
        utc = timezone.utc
        inicio = datetime(2026, 12, 10, 12, tzinfo=utc)
        antes = datetime(2026, 11, 1, 12, tzinfo=utc)
        f1 = Flag(cliente_id=a, nivel="red", problema="x", aberta_em=antes)
        f2 = Flag(cliente_id=b, nivel="red", problema="x", aberta_em=datetime(2026, 12, 12, 12, tzinfo=utc))
        f3 = Flag(cliente_id=c, nivel="red", problema="x", aberta_em=antes, encerrada_em=datetime(2026, 12, 13, 12, tzinfo=utc))
        f4 = Flag(cliente_id=c, nivel="yellow", problema="x", aberta_em=antes)  # era red até 14/12
        f5 = Flag(cliente_id=d, nivel="yellow", problema="x", aberta_em=datetime(2026, 12, 15, 12, tzinfo=utc))
        self._add(f1, f2, f3, f4, f5)
        self._add(
            FlagEvento(flag_id=f2.id, tipo="abertura", para="red", data=datetime(2026, 12, 12, 12, tzinfo=utc)),
            FlagEvento(flag_id=f3.id, tipo="encerramento", data=datetime(2026, 12, 13, 12, tzinfo=utc)),
            FlagEvento(flag_id=f4.id, tipo="mudou_nivel", de="red", para="yellow", data=datetime(2026, 12, 14, 12, tzinfo=utc)),
            FlagEvento(flag_id=f5.id, tipo="abertura", para="yellow", data=datetime(2026, 12, 15, 12, tzinfo=utc)),
            FlagEvento(flag_id=f1.id, tipo="nota", texto="não muda nada", data=datetime(2026, 12, 15, 13, tzinfo=utc)),
        )
        with patch.object(ind, "INICIO_HISTORICO_FLAGS", inicio):
            card = ind.card_red_flags(HOJE)
        # No início: f1, f3 e f4 red = 3. Abre f2 → 4; encerra f3 → 3; f4 vira yellow → 2.
        # A abertura da yellow f5 não mexe nas red: não vira ponto.
        self.assertEqual([p["valor"] for p in card["serie"]], [3, 4, 3, 2])
        self.assertEqual(card["serie"][1]["rotulo"], "12/12/2026 09:00")
        self.assertEqual(card["valor"], 2)
        self.assertEqual(card["variacao"], round((2 - 3) / 3 * 100, 1))
        yellow = card["subs"][0]
        self.assertEqual((yellow["valor"], yellow["variacao"]), (2, None))  # começou com 0 yellow: sem base

    def test_flags_abertas_em_volta_no_tempo(self):
        utc = timezone.utc
        eventos = [(datetime(2026, 12, 12, tzinfo=utc), 2, "abertura", ""),
                   (datetime(2026, 12, 13, tzinfo=utc), 3, "encerramento", ""),
                   (datetime(2026, 12, 14, tzinfo=utc), 1, "mudou_nivel", "black")]
        estado = ind.flags_abertas_em({1: "red", 2: "red"}, {1: "red", 2: "red", 3: "yellow"}, eventos,
                                      datetime(2026, 12, 11, tzinfo=utc))
        self.assertEqual(estado, {1: "black", 3: "yellow"})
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

    def test_ongoing_cobertura_so_da_fase(self):
        a, b, c, _, churn = self.ids
        with self.SessionLocal() as s:
            for cid in (a, b, churn):
                s.get(Cliente, cid).estagio = "ongoing"
            s.commit()
        self._add(
            ContatoAtivo(cliente_id=a, data=date(2026, 12, 2)),
            ContatoAtivo(cliente_id=b, data=date(2026, 12, 3), resultado="sem_resposta"),
            ContatoAtivo(cliente_id=c, data=date(2026, 12, 2)),  # outra fase
            ContatoAtivo(cliente_id=churn, data=date(2026, 12, 2)),  # cancelado
        )
        card = ind.card_cobertura(HOJE, "ongoing")
        self.assertEqual(card["valor"], 50.0)  # 1 de 2 ativos em Ongoing
        self.assertEqual((card["contatados"], card["total"]), (1, 2))
        self.assertIn("2 clientes ativos em Ongoing", card["detalhe"])

    def test_ongoing_health_so_da_fase_e_meta_da_fase(self):
        a, b, c, d, _ = self.ids
        self.assertIsNone(ind.card_health(HOJE, "ongoing")["valor"])  # sem registro nenhum
        self._add(*[ClienteHealthRegistro(cliente_id=cid, data=date(2026, 12, 15), score=score, fase=fase, fatores=[])
                    for cid, score, fase in [(a, 90, "ongoing"), (b, 10, "onboarding"), (c, 80, "ongoing"), (d, 10, "implantacao")]])
        self._add(ClienteHealthRegistro(cliente_id=a, data=HOJE, score=100, fase="ongoing", fatores=[]))  # dia incompleto
        card = ind.card_health(HOJE, "ongoing")
        self.assertEqual((card["valor"], card["meta"]["valor"], card["status"]), (85.0, 80, "ok"))
        self.assertEqual([(s["rotulo"], s["valor"]) for s in card["subs"]], [("Clientes medidos", 2)])
        cfg = {**ind.health_sql.ler_config(), "meta_ongoing": 88}
        with patch.object(ind.health_sql, "ler_config", return_value=cfg):
            card = ind.card_health(HOJE, "ongoing")
        self.assertEqual((card["meta"]["valor"], card["status"]), (88, "fora"))

    def test_ongoing_red_flags_so_da_fase_e_sem_meta(self):
        a, b, c, _, churn = self.ids
        with self.SessionLocal() as s:
            for cid in (a, c, churn):
                s.get(Cliente, cid).estagio = "ongoing"
            s.commit()
        antes = datetime(2026, 11, 1, 12, tzinfo=timezone.utc)
        self._add(*[Flag(cliente_id=cid, nivel=nivel, problema="x", aberta_em=antes)
                    for cid, nivel in [(a, "red"), (b, "red"), (churn, "red"), (c, "black")]])
        card = ind.card_red_flags(HOJE, fase="ongoing")
        self.assertEqual((card["valor"], card["meta"], card["status"]), (1, None, None))
        self.assertEqual([i["cliente"] for i in card["listas"]["red"]], ["C0"])
        self.assertEqual([s["valor"] for s in card["subs"]], [0, 1])  # yellow, black

    def test_rota_ongoing_devolve_os_cards(self):
        client = app.app.test_client()
        with client.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id="u1", app_usuario_nome="Ana", app_usuario_perfil="adm",
                     app_usuario_admin=True)
        data = client.get("/api/dashboard-ongoing").get_json()
        self.assertEqual([c["chave"] for c in data["cards"]], ["cobertura", "health", "red_flags"])
        self.assertFalse(any("erro" in c for c in data["cards"]))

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
