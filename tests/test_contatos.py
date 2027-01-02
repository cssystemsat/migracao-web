"""Controle de contatos ativos (contatos_sql.py): status/cores, um
responsável por cliente, registro por pessoa por dia (canal/resultado/data),
"sem resposta", editar/excluir, métricas, foto da semana e importação
idempotente da planilha antiga."""
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

import contatos_sql as cs
import db_sql
from models import Base, Cliente, ClienteChurn, ContatoAtivo, ContatoCoberturaSemanal, Flag, UrComunicacao, Usuario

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

    def test_grupo_do_cliente(self):
        c = Cliente(estagio="onboarding", tem_implantacao=True, implantado=False,
                    csm_nome="Ana", implantador_nome="Beto")
        self.assertEqual(cs.grupo_do_cliente(c), "implantacao")
        c.implantado = True
        self.assertEqual(cs.grupo_do_cliente(c), "onboarding")
        c2 = Cliente(estagio="ongoing", tem_implantacao=True, implantado=False, csm_nome="")
        self.assertEqual(cs.grupo_do_cliente(c2), "ongoing")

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

    def _sem_ninguem(self):
        """Um cliente em implantação sem implantador e um implantado sem CS."""
        with self.S() as s:
            s.add_all([
                Cliente(idcentral="i2", cliente="Sem Impl", estagio="onboarding", tem_implantacao=True,
                        implantado=False, csm_nome="Ana"),
                Cliente(idcentral="g2", cliente="Sem CS", estagio="ongoing", implantado=True, implantador_nome="Beto"),
            ])
            s.commit()
            self.ids.update({c.idcentral: c.id for c in s.scalars(select(Cliente))})

    def _implantado(self, idc, valor):
        with self.S() as s:
            s.get(Cliente, self.ids[idc]).implantado = valor
            s.commit()

    def test_lista_so_ativos_ordenada_e_um_responsavel_por_cliente(self):
        self._add("o1", HOJE - timedelta(days=12))
        self._add("g1", HOJE - timedelta(days=2))
        itens = cs.listar(hoje=HOJE)
        self.assertEqual([i["idcentral"] for i in itens], ["i1", "o1", "g1"])  # Nunca, 1.2, 0.2
        self.assertEqual(itens[0]["status"], "critico")
        self.assertEqual(itens[1]["status"], "vermelho")
        self.assertEqual([i["idcentral"] for i in cs.listar(responsavel="Beto", hoje=HOJE)], ["i1"])
        self.assertEqual([i["idcentral"] for i in cs.listar(responsavel="Ana", hoje=HOJE)], ["o1", "g1"])
        # implantação concluída: passa do implantador para o CS; desfeita, volta
        self._implantado("i1", True)
        self.assertEqual(cs.listar(responsavel="Beto", hoje=HOJE), [])
        self.assertEqual(len(cs.listar(responsavel="Ana", hoje=HOJE)), 3)
        self._implantado("i1", False)
        self.assertEqual(len(cs.listar(responsavel="Beto", hoje=HOJE)), 1)
        self.assertEqual([i["idcentral"] for i in cs.listar(status="verde,amarelo", hoje=HOJE)], ["g1"])

    def test_sem_implantador_e_sem_responsavel(self):
        self._sem_ninguem()
        self.assertEqual([i["idcentral"] for i in cs.listar(responsavel="Sem implantador", hoje=HOJE)], ["i2"])
        self.assertEqual([i["idcentral"] for i in cs.listar(responsavel="Sem responsável", hoje=HOJE)], ["g2"])
        self.assertEqual(cs.responsaveis_existentes(), ["Ana", "Beto"])
        m = cs.cobertura(hoje=HOJE)
        self.assertEqual([l["responsavel"] for l in m["grupos"]["implantacao"]["linhas"]], ["Beto", "Sem implantador"])
        self.assertEqual([l["responsavel"] for l in m["grupos"]["ongoing"]["linhas"]], ["Ana", "Sem responsável"])
        for g in m["grupos"].values():  # ninguém conta duas vezes
            self.assertEqual(sum(l["carteira"] for l in g["linhas"]), g["total"]["carteira"])
        self.assertEqual(m["geral"]["carteira"], 5)

    def test_painel_do_responsavel(self):
        self._implantado("i1", True)  # os três são da Ana
        # i1 Nunca, o1 atrasado (12/10), g1 vencendo (8/10 = faltam 2)
        self._add("o1", HOJE - timedelta(days=12))
        self._add("g1", HOJE - timedelta(days=8))
        p = cs.painel_do_responsavel("Ana", hoje=HOJE)
        self.assertEqual([(i["idcentral"], i["fila"]) for i in p["fila"]],
                         [("i1", "nunca"), ("o1", "atrasado"), ("g1", "vencendo")])
        self.assertEqual(p["total_fila"], 3)
        self.assertEqual(p["contatados_hoje"], 0)
        self.assertEqual(p["proximo_vencimento"]["idcentral"], "g1")
        self.assertEqual(p["metricas"]["carteira"], 3)
        # contato hoje sai da fila e conta em "hoje"
        self._add("i1", HOJE)
        self._add("o1", HOJE - timedelta(days=1))
        self._add("g1", HOJE - timedelta(days=1))
        p = cs.painel_do_responsavel("Ana", hoje=HOJE)
        self.assertEqual(p["fila"], [])
        self.assertEqual(p["contatados_hoje"], 1)
        self.assertEqual(p["proximo_vencimento"]["dias_restantes"], 9)

    def test_urgencia_fatores_e_sem_dado(self):
        cfg = dict(cs.CONFIG_PADRAO)
        item = {"cliente_id": 1, "dias": 12, "prazo": 10}
        ctx = {"flags": {1: "red"}, "urs": {1: -15.0}, "health": {}}
        u = cs.urgencia_cliente(item, ctx, cfg)
        # tempo 0.6, URs 0.75, flag 0.7 -> (24 + 22.5 + 21) / 100
        self.assertEqual(u["nota"], 68)
        self.assertEqual([f["texto"] for f in u["fatores"]], ["12 dias (prazo 10)", "URs −15%", "Flag vermelha"])
        # sem medição de URs: sai do numerador e do denominador
        u = cs.urgencia_cliente({"cliente_id": 1, "dias": None, "prazo": 10}, {"flags": {}, "urs": {}, "health": {}}, cfg)
        self.assertEqual(u["nota"], round(40 / 70 * 100))
        self.assertEqual(u["fatores"][0]["texto"], "Nunca contatado")

    def test_urgencia_em_lote_com_flag_e_urs(self):
        with self.S() as s:
            s.add(Flag(cliente_id=self.ids["g1"], nivel="black", problema="x"))
            s.add_all([UrComunicacao(base_ssx="b", cliente_id=self.ids["o1"], data=HOJE - timedelta(days=40),
                                     total=100, atualizadas_hoje=100),
                       UrComunicacao(base_ssx="b", cliente_id=self.ids["o1"], data=HOJE - timedelta(days=1),
                                     total=100, atualizadas_hoje=80)])
            s.commit()
        self._add("o1", HOJE - timedelta(days=2))
        self._add("g1", HOJE - timedelta(days=2))
        itens = {i["idcentral"]: i for i in cs.listar(hoje=HOJE)}
        self.assertIn("URs −20%", [f["texto"] for f in itens["o1"]["urgencia"]["fatores"]])
        self.assertIn("Flag preta", [f["texto"] for f in itens["g1"]["urgencia"]["fatores"]])
        ordem = [i["idcentral"] for i in cs.listar(hoje=HOJE, ordem="urgencia")]
        self.assertEqual(ordem[0], "i1")  # Nunca: tempo 1.0
        # g1 sem URs: (4 + 30) / 70 = 49; o1: (4 + 30 + 0) / 100 = 34
        self.assertEqual(ordem[1:], ["g1", "o1"])

    def test_urs_em_queda_do_responsavel(self):
        def med(idc, dias_atras, atualizadas):
            return UrComunicacao(base_ssx=idc, cliente_id=self.ids[idc], data=HOJE - timedelta(days=dias_atras),
                                 total=200, atualizadas_hoje=atualizadas)
        with self.S() as s:
            s.add_all([med("o1", 40, 100), med("o1", 1, 70),     # −30%
                       med("g1", 40, 100), med("g1", 1, 90),     # −10%
                       med("i1", 40, 100), med("i1", 1, 120)])   # +20%: fora
            s.commit()
        r = cs.urs_em_queda_do_responsavel("Ana", hoje=HOJE)
        self.assertEqual([(c["idcentral"], c["pct"]) for c in r["clientes"]], [("o1", -30.0), ("g1", -10.0)])
        self.assertEqual((r["clientes"][0]["inicio"], r["clientes"][0]["fim"]), (100, 70))
        self.assertEqual(r["total"], 2)
        self.assertEqual(r["sem_medicao"], 0)
        self.assertEqual(cs.urs_em_queda_do_responsavel("Beto", hoje=HOJE)["clientes"], [])  # i1 subiu
        with self.S() as s:  # i1 em queda: é do implantador, não da CS
            s.query(UrComunicacao).filter_by(base_ssx="i1", data=HOJE - timedelta(days=1)).one().atualizadas_hoje = 50
            s.commit()
        self.assertEqual(cs.urs_em_queda_do_responsavel("Ana", hoje=HOJE)["total"], 2)
        self.assertEqual(cs.urs_em_queda_do_responsavel("Beto", hoje=HOJE)["total"], 1)

    def test_adiar_tira_da_fila_e_contato_encerra(self):
        cid = self.ids["i1"]
        with self.assertRaises(cs.ContatoErro):
            cs.adiar(cid, "u1", "Ana", HOJE + timedelta(days=3), "", hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.adiar(cid, "u1", "Ana", HOJE, "viajando", hoje=HOJE)
        cs.adiar(cid, "u1", "Ana", HOJE + timedelta(days=3), "viajando", hoje=HOJE)
        # Adiado pela CS, mas a carteira é a do implantador.
        p = cs.painel_do_responsavel("Beto", hoje=HOJE)
        self.assertEqual(p["fila"], [])
        self.assertEqual(p["adiados"], 1)
        self.assertEqual(p["metricas"]["carteira"], 1)  # continua nas métricas
        self.assertEqual([i["idcentral"] for i in cs.listar_adiados("Beto", hoje=HOJE)], ["i1"])
        self.assertEqual(cs.listar_adiados("Ana", hoje=HOJE), [])
        # volta sozinho no dia `ate`
        self.assertEqual(cs.listar_adiados("Beto", hoje=HOJE + timedelta(days=3)), [])
        # registrar contato encerra
        cs.registrar(cid, "u1", "Ana", hoje=HOJE)
        self.assertEqual(cs.listar_adiados("Beto", hoje=HOJE), [])
        cs.adiar(cid, "u1", "Ana", HOJE + timedelta(days=7), "férias", hoje=HOJE)
        self.assertTrue(cs.cancelar_adiamento(cid))
        self.assertEqual(cs.listar_adiados("Beto", hoje=HOJE), [])

    def test_registrar_upsert_editar_excluir(self):
        cid = self.ids["o1"]
        c, criado = cs.registrar(cid, "u1", "Ana", canal="whatsapp", nota="ligou", hoje=HOJE)
        self.assertTrue(criado)
        self.assertEqual((c["canal"], c["resultado"], c["data"]), ("whatsapp", "falei", HOJE.isoformat()))
        c2, criado = cs.registrar(cid, "u1", "Ana", canal="email", nota="de novo", hoje=HOJE)
        self.assertFalse(criado)
        self.assertEqual((c2["id"], c2["canal"], c2["nota"]), (c["id"], "email", "de novo"))
        estado = cs.estado_do_cliente(cid, hoje=HOJE, usuario_id="u1")
        self.assertEqual((estado["status"], estado["ultimo_canal"]), ("hoje", "email"))
        self.assertEqual(estado["meu_contato_hoje"]["id"], c["id"])
        self.assertEqual(estado["outros_hoje"], [])
        outro = cs.estado_do_cliente(cid, hoje=HOJE, usuario_id="u2")
        self.assertIsNone(outro["meu_contato_hoje"])
        self.assertEqual(outro["outros_hoje"], [{"usuario_nome": "Ana", "canal": "email", "resultado": "falei"}])
        # editar/excluir: só dono ou admin
        with self.assertRaises(cs.ContatoErro) as e:
            cs.editar(c["id"], "u2", "ligacao", "falei", HOJE, "x", hoje=HOJE)
        self.assertEqual(e.exception.status, 403)
        with self.assertRaises(cs.ContatoErro):
            cs.excluir(c["id"], "u2", hoje=HOJE)
        e1 = cs.editar(c["id"], "u1", "reuniao", "falei", HOJE - timedelta(days=1), "ontem", hoje=HOJE)
        self.assertEqual((e1["canal"], e1["data"]), ("reuniao", (HOJE - timedelta(days=1)).isoformat()))
        cs.editar(c["id"], "u2", "reuniao", "falei", HOJE, "admin", admin=True, hoje=HOJE)
        cs.excluir(c["id"], "u2", admin=True, hoje=HOJE)
        self.assertIsNone(cs.estado_do_cliente(cid, hoje=HOJE)["ultimo_contato"])
        # fora da janela não edita/exclui (nem o dono)
        self._add("o1", HOJE - timedelta(days=8), usuario_id="u1", usuario_nome="Ana")
        antigo = cs.historico(cid)[0]
        with self.assertRaises(cs.ContatoErro):
            cs.excluir(antigo["id"], "u1", hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.registrar(cid, "u1", "Ana", nota="x" * 281, hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.registrar(self.ids["x1"], "u1", "Ana", hoje=HOJE)

    def test_um_registro_por_pessoa_por_dia(self):
        cid = self.ids["i1"]  # implantação: carteira só do Beto
        cs.registrar(cid, "u1", "Ana", canal="ligacao", nota="CS", hoje=HOJE)
        cs.registrar(cid, "u2", "Beto", canal="whatsapp", nota="implantação", hoje=HOJE)
        hist = cs.historico(cid)
        self.assertEqual(len(hist), 2)
        self.assertEqual({h["usuario_nome"]: h["nota"] for h in hist}, {"Ana": "CS", "Beto": "implantação"})
        m = cs.cobertura(hoje=HOJE)
        self.assertEqual(m["grupos"]["implantacao"]["total"]["contatados_semana"], 1)
        self.assertEqual(m["geral"]["contatados_semana"], 1)
        nomes = {l["responsavel"]: l for l in m["grupos"]["implantacao"]["linhas"]}
        self.assertEqual({n: l["contatados_semana"] for n, l in nomes.items()}, {"Beto": 1})
        self.assertEqual(cs.painel_do_responsavel("Beto", hoje=HOJE)["contatados_hoje"], 1)
        item = next(i for i in cs.listar(hoje=HOJE) if i["cliente_id"] == cid)
        self.assertEqual((item["ultimo_por"], item["ultimo_canal"]), ("Beto", "whatsapp"))  # o mais recente

    def test_sem_resposta_so_no_historico(self):
        cid = self.ids["o1"]
        self._add("o1", HOJE - timedelta(days=12))
        cs.adiar(cid, "u1", "Ana", HOJE + timedelta(days=3), "viajando", hoje=HOJE)
        c, _ = cs.registrar(cid, "u1", "Ana", resultado="sem_resposta", canal="whatsapp", hoje=HOJE)
        estado = cs.estado_do_cliente(cid, hoje=HOJE, usuario_id="u1")
        self.assertEqual((estado["dias"], estado["status"]), (12, "vermelho"))  # prazo não zerou
        self.assertEqual(estado["meu_contato_hoje"]["resultado"], "sem_resposta")
        self.assertEqual(cs.cobertura(hoje=HOJE)["geral"]["contatados_semana"], 0)
        self.assertEqual(cs.painel_do_responsavel("Ana", hoje=HOJE)["contatados_hoje"], 0)
        self.assertEqual([i["idcentral"] for i in cs.listar_adiados("Ana", hoje=HOJE)], ["o1"])  # segue adiado
        self.assertEqual(cs.historico(cid)[0]["resultado"], "sem_resposta")
        # virar "falei" conta e encerra o adiamento
        cs.editar(c["id"], "u1", "whatsapp", "falei", HOJE, "", hoje=HOJE)
        self.assertEqual(cs.estado_do_cliente(cid, hoje=HOJE)["status"], "hoje")
        self.assertEqual(cs.listar_adiados("Ana", hoje=HOJE), [])

    def test_data_retroativa_e_validacoes(self):
        cid = self.ids["g1"]
        c, _ = cs.registrar(cid, "u1", "Ana", data=(HOJE - timedelta(days=7)).isoformat(), hoje=HOJE)
        self.assertEqual(cs.estado_do_cliente(cid, hoje=HOJE)["dias"], 7)
        for data in (HOJE - timedelta(days=8), HOJE + timedelta(days=1), "31/12/2026"):
            with self.assertRaises(cs.ContatoErro):
                cs.registrar(cid, "u1", "Ana", data=data, hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.registrar(cid, "u1", "Ana", canal="telegrama", hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.registrar(cid, "u1", "Ana", resultado="talvez", hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.editar(c["id"], "u1", "ligacao", "falei", HOJE + timedelta(days=1), "", hoje=HOJE)
        # mover para uma data em que a pessoa já registrou é recusado
        cs.registrar(cid, "u1", "Ana", hoje=HOJE)
        with self.assertRaises(cs.ContatoErro):
            cs.editar(c["id"], "u1", "ligacao", "falei", HOJE, "", hoje=HOJE)

    def test_cobertura_conta_cliente_distinto_no_total(self):
        self._add("i1", HOJE - timedelta(days=1), usuario_nome="Ana")  # terça, mesma semana
        m = cs.cobertura(hoje=HOJE)
        impl = m["grupos"]["implantacao"]
        nomes = {l["responsavel"]: l for l in impl["linhas"]}
        self.assertEqual(set(nomes), {"Beto"})
        self.assertEqual(nomes["Beto"]["contatados_semana"], 1)  # contato da CS conta pro implantador
        item = cs.listar(responsavel="Beto", hoje=HOJE)[0]
        self.assertEqual((item["dias"], item["ultimo_por"]), (1, "Ana"))  # e mostra quem fez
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

    def test_semana_fechada_mostra_so_as_linhas_da_foto(self):
        """Foto da regra antiga (implantador e CS com o mesmo cliente) não é
        refeita, e quem só existe na carteira de hoje não entra nela."""
        segunda = date(2026, 11, 30)
        with self.S() as s:
            for resp in ("Ana", "Caio", "TOTAL"):
                s.add(ContatoCoberturaSemanal(semana_inicio=segunda, responsavel=resp, grupo="implantacao",
                                              total_carteira=1, contatados=1, pct_em_dia_no_fechamento=100))
            s.commit()
        self._sem_ninguem()
        m = cs.cobertura(semana=segunda, hoje=HOJE)
        impl = m["grupos"]["implantacao"]
        self.assertEqual([(l["responsavel"], l["carteira"], l["contatados_semana"]) for l in impl["linhas"]],
                         [("Ana", 1, 1), ("Caio", 1, 1)])  # sem Beto nem "Sem implantador"
        self.assertEqual(impl["total"]["carteira"], 1)
        self.assertEqual((m["grupos"]["ongoing"]["linhas"], m["grupos"]["ongoing"]["total"]["carteira"]), ([], 0))
        self.assertTrue(m["regra_antiga"])
        cs.fechar_semanas_pendentes(hoje=HOJE)
        with self.S() as s:
            self.assertEqual(s.query(ContatoCoberturaSemanal).count(), 3)
        # semana atual e semana fechada sem foto: sem aviso
        self.assertFalse(cs.cobertura(hoje=HOJE).get("regra_antiga"))
        self.assertFalse(cs.cobertura(semana=segunda - timedelta(days=7), hoje=HOJE)["regra_antiga"])

    def test_foto_da_regra_nova_sem_aviso_e_sem_repetir_cliente(self):
        self._sem_ninguem()
        hoje = cs.PRIMEIRA_SEMANA_REGRA_NOVA + timedelta(days=8)
        cs.fechar_semanas_pendentes(hoje=hoje)
        m = cs.cobertura(semana=cs.PRIMEIRA_SEMANA_REGRA_NOVA, hoje=hoje)
        self.assertTrue(m["foto"])
        self.assertFalse(m["regra_antiga"])
        for g in m["grupos"].values():
            self.assertEqual(sum(l["carteira"] for l in g["linhas"]), g["total"]["carteira"])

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
            self.assertEqual((c.canal, c.resultado), ("ligacao", "falei"))
            self.assertEqual(s.scalar(select(func.count()).select_from(ContatoAtivo)), 1)
        # Cliente com registro de outra pessoa na mesma data: não duplica
        # (a UNIQUE com usuario_id NULL não barraria; a checagem é no código).
        self._add("o1", date(2026, 11, 5), usuario_id="u1", usuario_nome="Ana")
        r3 = cs.importar_ultimos_contatos([("Onboard SA", date(2026, 11, 5))])
        self.assertEqual((r3["criados"], r3["ja_existiam"]), (0, 1))
        self.assertEqual(cs.importar_ultimos_contatos(pares)["criados"], 0)

    def test_config(self):
        cfg = cs.salvar_config({"prazo_ongoing_dias": "30", "meta_em_dia": 80, "prazo_onboarding_dias": ""})
        self.assertEqual((cfg["prazo_ongoing_dias"], cfg["meta_em_dia"], cfg["prazo_onboarding_dias"]), (30, 80, None))
        with self.assertRaises(cs.ContatoErro):
            cs.salvar_config({"prazo_padrao_dias": ""})
        with self.assertRaises(cs.ContatoErro):
            cs.salvar_config({"meta_em_dia": 150})


if __name__ == "__main__":
    unittest.main()
