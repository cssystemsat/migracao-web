"""Controle de contatos ativos (contatos_sql.py): status/cores, carteira
dupla na implantação, upsert do dia, desfazer, métricas, foto da semana e
importação idempotente da planilha antiga."""
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

import contatos_sql as cs
import db_sql
from models import Base, Cliente, ClienteChurn, ContatoAtivo, ContatoCoberturaSemanal, Usuario

HOJE = date(2026, 12, 9)  # quarta


class RegrasTest(unittest.TestCase):
    def test_status(self):
        self.assertEqual(cs.status_do_contato(None, 10), "critico")
        self.assertEqual(cs.status_do_contato(0, 10), "hoje")
        self.assertEqual(cs.status_do_contato(6, 10), "verde")
        self.assertEqual(cs.status_do_contato(7, 10), "amarelo")
        self.assertEqual(cs.status_do_contato(10, 10), "amarelo")
        self.assertEqual(cs.status_do_contato(11, 10), "vermelho")
        self.assertEqual(cs.status_do_contato(30, 10), "vermelho")
        self.assertEqual(cs.status_do_contato(31, 10), "critico")

    def test_grupo_e_responsaveis(self):
        c = Cliente(estagio="onboarding", tem_implantacao=True, implantado=False,
                    csm_nome="Ana", implantador_nome="Beto")
        self.assertEqual(cs.grupo_do_cliente(c), "implantacao")
        self.assertEqual(cs.responsaveis_do_cliente(c, "implantacao"), ["Beto", "Ana"])
        c.implantado = True
        self.assertEqual(cs.grupo_do_cliente(c), "onboarding")
        self.assertEqual(cs.responsaveis_do_cliente(c, "onboarding"), ["Ana"])
        c2 = Cliente(estagio="ongoing", tem_implantacao=True, implantado=False, csm_nome="")
        self.assertEqual(cs.grupo_do_cliente(c2), "ongoing")
        self.assertEqual(cs.responsaveis_do_cliente(c2, "ongoing"), [cs.SEM_RESPONSAVEL])

    def test_prazo_da_fase_ou_padrao(self):
        cfg = dict(cs.CONFIG_PADRAO, prazo_ongoing_dias=30)
        self.assertEqual(cs.prazo_do_grupo("ongoing", cfg), 30)
        self.assertEqual(cs.prazo_do_grupo("onboarding", cfg), 10)


class BancoTest(unittest.TestCase):
    def setUp(self):
        cs._semana_fechada_verificada = None
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.S = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.S)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with self.S() as s:
            s.add_all([Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x"),
                       Usuario(id="u2", usuario="beto", usuario_norm="beto", senha_hash="x")])
            s.add_all([
                Cliente(idcentral="i1", cliente="Implanta Ltda", estagio="onboarding", tem_implantacao=True,
                        implantado=False, csm_nome="Ana", implantador_nome="Beto"),
                Cliente(idcentral="o1", cliente="Onboard SA", estagio="onboarding", implantado=True, csm_nome="Ana"),
                Cliente(idcentral="g1", cliente="Ongoing ME", estagio="ongoing", implantado=True, csm_nome="Ana"),
                Cliente(idcentral="x1", cliente="Cancelado", estagio="ongoing", implantado=True, csm_nome="Ana"),
            ])
            s.commit()
            self.ids = {c.idcentral: c.id for c in s.scalars(select(Cliente))}
            s.add(ClienteChurn(cliente_id=self.ids["x1"], data_saida="2026-11-01"))
            s.commit()

    def _add(self, idc, dia, **kw):
        with self.S() as s:
            s.add(ContatoAtivo(cliente_id=self.ids[idc], data=dia, **kw))
            s.commit()

    def test_lista_so_ativos_ordenada_e_carteira_dupla(self):
        self._add("o1", HOJE - timedelta(days=12))
        self._add("g1", HOJE - timedelta(days=2))
        itens = cs.listar(hoje=HOJE)
        self.assertEqual([i["idcentral"] for i in itens], ["i1", "o1", "g1"])  # Nunca, 1.2, 0.2
        self.assertEqual(itens[0]["status"], "critico")
        self.assertEqual(itens[1]["status"], "vermelho")
        self.assertEqual([i["idcentral"] for i in cs.listar(responsavel="Beto", hoje=HOJE)], ["i1"])
        self.assertEqual(len(cs.listar(responsavel="Ana", hoje=HOJE)), 3)
        self.assertEqual([i["idcentral"] for i in cs.listar(status="verde,amarelo", hoje=HOJE)], ["g1"])

    def test_registrar_upsert_nota_e_desfazer(self):
        cid = self.ids["o1"]
        _, criado = cs.registrar_hoje(cid, "u1", "Ana", nota="ligou", hoje=HOJE)
        self.assertTrue(criado)
        c, criado = cs.registrar_hoje(cid, "u1", "Ana", nota="ligou de novo", hoje=HOJE)
        self.assertFalse(criado)
        self.assertEqual(c["nota"], "ligou de novo")
        # outra pessoa: registro fica, mas não edita nota nem desfaz
        c, _ = cs.registrar_hoje(cid, "u2", "Beto", hoje=HOJE)
        self.assertEqual(c["usuario_nome"], "Ana")
        with self.assertRaises(cs.ContatoErro):
            cs.registrar_hoje(cid, "u2", "Beto", nota="outra", hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.desfazer_hoje(cid, "u2", hoje=HOJE)
        self.assertEqual(cs.estado_do_cliente(cid, hoje=HOJE)["status"], "hoje")
        cs.desfazer_hoje(cid, "u2", admin=True, hoje=HOJE)
        self.assertIsNone(cs.estado_do_cliente(cid, hoje=HOJE)["ultimo_contato"])
        with self.assertRaises(cs.ContatoErro):
            cs.registrar_hoje(cid, "u1", "Ana", nota="x" * 281, hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.registrar_hoje(self.ids["x1"], "u1", "Ana", hoje=HOJE)

    def test_cobertura_conta_cliente_distinto_no_total(self):
        self._add("i1", HOJE - timedelta(days=1), usuario_nome="Beto")  # terça, mesma semana
        m = cs.cobertura(hoje=HOJE)
        impl = m["grupos"]["implantacao"]
        nomes = {l["responsavel"]: l for l in impl["linhas"]}
        self.assertEqual(set(nomes), {"Ana", "Beto"})
        self.assertEqual(nomes["Ana"]["contatados_semana"], 1)  # contato de Beto conta pra Ana
        self.assertEqual(impl["total"]["carteira"], 1)
        self.assertEqual(m["geral"]["carteira"], 3)
        self.assertEqual(m["geral"]["pct_semana"], 33.3)

    def test_foto_semana_fechada_idempotente(self):
        self._add("o1", date(2026, 12, 2))  # semana de 30/11
        self.assertEqual(cs.fechar_semanas_pendentes(hoje=HOJE), date(2026, 11, 30))
        cs._semana_fechada_verificada = None
        self.assertIsNone(cs.fechar_semanas_pendentes(hoje=HOJE))
        with self.S() as s:
            total = s.scalar(select(ContatoCoberturaSemanal).where(
                ContatoCoberturaSemanal.grupo == "onboarding", ContatoCoberturaSemanal.responsavel == "TOTAL"))
            self.assertEqual((total.total_carteira, total.contatados), (1, 1))
        m = cs.cobertura(semana=date(2026, 12, 3), hoje=HOJE)
        self.assertTrue(m["fechada"] and m["foto"])
        self.assertEqual(m["semana_inicio"], "2026-11-30")

    def test_importacao_idempotente(self):
        pares = [("implanta  ltda", date(2026, 11, 1)), ("IMPLANTA LTDA", date(2026, 11, 20)),
                 ("Quem?", date(2026, 11, 1)), ("Onboard SA", None), ("Cancelado", date(2026, 11, 1))]
        r = cs.importar_ultimos_contatos(pares)
        self.assertEqual(r["criados"], 1)
        self.assertEqual(r["sem_data"], 1)
        self.assertEqual(r["nao_casados"], ["Quem?", "Cancelado"])
        r2 = cs.importar_ultimos_contatos(pares)
        self.assertEqual(r2["criados"], 0)
        with self.S() as s:
            c = s.scalar(select(ContatoAtivo))
            self.assertEqual((c.data, c.origem, c.usuario_id), (date(2026, 11, 20), "importado_planilha", None))
            self.assertEqual(s.scalar(select(func.count()).select_from(ContatoAtivo)), 1)

    def test_config(self):
        cfg = cs.salvar_config({"prazo_ongoing_dias": "30", "meta_em_dia": 80, "prazo_onboarding_dias": ""})
        self.assertEqual((cfg["prazo_ongoing_dias"], cfg["meta_em_dia"], cfg["prazo_onboarding_dias"]), (30, 80, None))
        with self.assertRaises(cs.ContatoErro):
            cs.salvar_config({"prazo_padrao_dias": ""})
        with self.assertRaises(cs.ContatoErro):
            cs.salvar_config({"meta_em_dia": 150})


if __name__ == "__main__":
    unittest.main()
