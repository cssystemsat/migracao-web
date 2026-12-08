"""App Personalizado (app_personalizado_sql.py): validação do export CSV de
app_kanban_cards e importação idempotente pelo id."""
import os
import tempfile
import unittest
from datetime import datetime
from unittest.mock import patch

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

import app_personalizado_sql as app_sql
import db_sql
from models import AppKanbanCard, Base, Cliente, ClienteEvento

CABECALHO = ",".join(app_sql.COLUNAS)
IOS = ("3150001,ELITE RASTREIO,-,Aline,2026-02-27 00:00:00,app_entregue,0,0,,system,"
       "2026-09-29 16:49:57,2026-12-02 12:19:14,,0,0,,,1,2026-12-02 12:19:14,ios,3150001,0,1,"
       "https://apps.apple.com/br/app/x/id1,2026-09-29 17:29:08,,")
ANDROID = ("3480001,ELITE RASTREIO,-,Aline,2026-02-27 00:00:00,app_entregue,1,0,,platform-split,"
           "2026-09-29 16:49:57,2026-12-02 12:16:55,,0,0,,,1,2026-12-02 12:16:56,android,3150001,0,1,"
           "https://play.google.com/store/apps/details?id=a,2026-09-29 17:29:08,,")
FORMULARIO = ('3150020,RSATCAR,Duda,Aline,2026-07-02 00:00:00,formulario,0,0,"Motivo, com vírgula",system,'
              "2026-09-29 16:49:57,2026-10-29 14:29:21,,0,0,,,0,,,,0,0,,2026-10-02 18:37:06,,")


class LerCsvTest(unittest.TestCase):
    def _csv(self, *linhas, cabecalho=CABECALHO):
        f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8", newline="")
        f.write("\n".join([cabecalho, *linhas]) + "\n")
        f.close()
        self.addCleanup(os.unlink, f.name)
        return f.name

    def test_converte_tipos(self):
        lido = app_sql.ler_csv(self._csv(IOS, FORMULARIO))
        self.assertEqual(lido["erros"], [])
        ios, form = lido["cards"]
        self.assertEqual(ios["id"], 3150001)
        self.assertEqual(ios["csm"], "-")  # "-" fica como veio
        self.assertTrue(ios["key_turned"])
        self.assertFalse(ios["ios_rejected"])
        self.assertEqual(ios["start_date"], datetime(2026, 2, 27))
        self.assertIsNone(ios["delivered_at"])  # vazio -> NULL
        self.assertIsNone(form["platform"])
        self.assertIsNone(form["platform_group_id"])
        self.assertEqual(form["refusal_reason"], "Motivo, com vírgula")

    def test_erros_bloqueiam_a_linha(self):
        ruim = IOS.replace("app_entregue", "etapa_x").replace(",ios,", ",windows,")
        lido = app_sql.ler_csv(self._csv(ruim, IOS))
        mensagens = [m for _, _, m in lido["erros"]]
        self.assertTrue(any("stage" in m for m in mensagens))
        self.assertTrue(any("platform" in m for m in mensagens))
        self.assertTrue(any("repetido" in m for m in mensagens))
        self.assertEqual(lido["cards"], [])

    def test_avisos_nao_bloqueiam(self):
        sem_url = IOS.replace("https://apps.apple.com/br/app/x/id1", "")
        lido = app_sql.ler_csv(self._csv(sem_url))
        self.assertEqual(len(lido["cards"]), 1)
        self.assertTrue(any("sem storeUrl" in m for _, _, m in lido["avisos"]))

    def test_cabecalho_diferente(self):
        with self.assertRaises(ValueError):
            app_sql.ler_csv(self._csv(IOS, cabecalho=CABECALHO.replace("companyName", "empresa")))


def _ler(*linhas):
    arquivo = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8", newline="")
    arquivo.write("\n".join([CABECALHO, *linhas]) + "\n")
    arquivo.close()
    try:
        return app_sql.ler_csv(arquivo.name)["cards"]
    finally:
        os.unlink(arquivo.name)


class PrepararTest(unittest.TestCase):
    def test_traduz_etapas(self):
        cards, _ = app_sql.preparar(_ler(IOS, FORMULARIO.replace("formulario", "teste_liberacao")))
        self.assertEqual([c["stage"] for c in cards], ["app_entregue", "recusado_loja"])

    def test_card_unico_antes_de_em_desenvolvimento(self):
        # Caso ENG E TEC: já dividido mas ainda em revisao_dados (= Pronto p/ desenvolvimento).
        ios = IOS.replace("app_entregue", "revisao_dados")
        android = ANDROID.replace("app_entregue", "revisao_dados")
        cards, juntados = app_sql.preparar(_ler(ios, android))
        self.assertEqual([c["id"] for c in cards], [3150001])
        self.assertIsNone(cards[0]["platform"])
        self.assertEqual(cards[0]["stage"], "pronto_desenvolvimento")
        self.assertEqual([c["id"] for c in juntados], [3480001])

    def test_grupo_sempre_preenchido(self):
        cards, _ = app_sql.preparar(_ler(FORMULARIO))
        self.assertEqual(cards[0]["platform_group_id"], 3150020)


class ImportarTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        Base.metadata.create_all(self.engine)
        p = patch.object(db_sql, "SessionLocal", sessionmaker(bind=self.engine, future=True, expire_on_commit=False))
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with db_sql.SessionLocal() as s:
            s.add_all([
                Cliente(idcentral="c1", cliente="Elite  Rastreio"),  # espaço extra / caixa diferente
                Cliente(idcentral="c2", cliente="RSATCAR"),
                Cliente(idcentral="c3", cliente="Rsatcar"),  # ambíguo com o de cima
            ])
            s.commit()
            self.id_elite = s.scalar(select(Cliente.id).where(Cliente.idcentral == "c1"))
        self.cards, _ = app_sql.preparar(_ler(IOS, ANDROID, FORMULARIO))

    def test_previa_nao_grava(self):
        resumo = app_sql.importar(self.cards)
        self.assertEqual((resumo["criados"], resumo["atualizados"]), (3, 0))
        self.assertEqual(app_sql.contar_por(), 0)

    def test_liga_clientes_pelo_nome(self):
        resumo = app_sql.importar(self.cards, aplicar=True)
        self.assertEqual(resumo["ligados"], 2)  # iOS e Android da Elite
        self.assertEqual(resumo["ambiguos"], ["RSATCAR"])
        with db_sql.SessionLocal() as s:
            self.assertEqual(s.get(AppKanbanCard, 3480001).cliente_id, self.id_elite)
            self.assertIsNone(s.get(AppKanbanCard, 3150020).cliente_id)

    def test_reimportar_nao_duplica_nem_desfaz_ligacao_manual(self):
        app_sql.importar(self.cards, aplicar=True)
        with db_sql.SessionLocal() as s:
            s.get(AppKanbanCard, 3150020).cliente_id = self.id_elite  # ligado à mão
            s.commit()
        resumo = app_sql.importar(self.cards, aplicar=True)
        self.assertEqual((resumo["criados"], resumo["atualizados"]), (0, 3))
        self.assertEqual(app_sql.contar_por(), 3)
        with db_sql.SessionLocal() as s:
            self.assertEqual(s.get(AppKanbanCard, 3150020).cliente_id, self.id_elite)


class KanbanTest(unittest.TestCase):
    """Regras da tela: criar, mover (divide/junta), prioridade, editar, excluir."""

    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        Base.metadata.create_all(self.engine)
        p = patch.object(db_sql, "SessionLocal", sessionmaker(bind=self.engine, future=True, expire_on_commit=False))
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with db_sql.SessionLocal() as s:
            s.add_all([Cliente(idcentral=f"c{i}", cliente=f"Empresa {i}", csm_nome="Duda", vendedor_nome="Aline")
                       for i in (1, 2, 3)])
            s.commit()
            self.ids = list(s.scalars(select(Cliente.id).order_by(Cliente.id)))

    def _criar(self, i=0):
        return app_sql.criar(self.ids[i], None, "Teste")

    def _cards(self, grupo):
        return [c for c in app_sql.listar()["cards"] if c["grupo_id"] == grupo]

    def test_criar_card_unico_do_cadastro(self):
        card = self._criar()
        self.assertEqual((card["stage"], card["plataforma"], card["grupo_id"]), ("formulario", None, card["id"]))
        self.assertEqual((card["empresa"], card["csm"], card["comercial"]), ("Empresa 1", "Duda", "Aline"))
        self.assertEqual(app_sql.movimentos(card["id"])[0]["para"], "formulario")

    def test_divide_ao_entrar_em_desenvolvimento_e_junta_ao_voltar(self):
        card = self._criar()
        app_sql.mover(card["id"], "pronto_desenvolvimento", None, "Teste")
        self.assertEqual(len(self._cards(card["id"])), 1)
        app_sql.mover(card["id"], "em_desenvolvimento", None, "Teste")
        cards = self._cards(card["id"])
        self.assertEqual(sorted(c["plataforma"] for c in cards), ["android", "ios"])
        android = next(c for c in cards if c["plataforma"] == "android")
        # Cada plataforma anda sozinha entre etapas de plataforma...
        app_sql.mover(android["id"], "app_entregue", None, "Teste")
        etapas = {c["plataforma"]: c["stage"] for c in self._cards(card["id"])}
        self.assertEqual(etapas, {"ios": "em_desenvolvimento", "android": "app_entregue"})
        # ...e voltar pra antes de Em desenvolvimento junta, ficando o original.
        app_sql.mover(android["id"], "formulario", None, "Teste")
        cards = self._cards(card["id"])
        self.assertEqual([(c["id"], c["plataforma"], c["stage"]) for c in cards], [(card["id"], None, "formulario")])
        self.assertEqual(len(app_sql.movimentos(card["id"])), 5)

    def test_prioridade_por_cliente_troca_e_recompacta(self):
        a, b = self._criar(0), self._criar(1)
        for c in (a, b):
            app_sql.mover(c["id"], "em_desenvolvimento", None, "Teste")
        app_sql.definir_prioridade(a["id"], 1)
        app_sql.definir_prioridade(b["id"], 2)
        self.assertEqual({c["prioridade"] for c in self._cards(a["id"])}, {1})  # iOS e Android juntos
        app_sql.definir_prioridade(b["id"], 1)  # troca com A
        self.assertEqual(self._cards(a["id"])[0]["prioridade"], 2)
        with self.assertRaises(app_sql.AppErro):
            app_sql.definir_prioridade(a["id"], 3)  # só 2 clientes na etapa
        # B sai da etapa (os dois cards): A volta a ser a 1.
        for c in self._cards(b["id"]):
            app_sql.mover(c["id"], "em_revisao", None, "Teste")
        self.assertEqual({c["prioridade"] for c in self._cards(a["id"])}, {1})
        self.assertEqual({c["prioridade"] for c in self._cards(b["id"])}, {0})

    def test_editar_campos_do_cliente_valem_pro_grupo(self):
        card = self._criar()
        app_sql.mover(card["id"], "em_desenvolvimento", None, "Teste")
        cards = app_sql.editar(card["id"], {"comercial": "Karen", "cliente_id": self.ids[2]})
        self.assertEqual({(c["comercial"], c["empresa"]) for c in cards}, {("Karen", "Empresa 3")})
        with self.assertRaises(app_sql.AppErro):
            app_sql.editar(card["id"], {"stage": "app_entregue"})  # mudar coluna é pelo mover

    def test_chave_virada_e_publicado_gravam_data(self):
        card = self._criar()
        app_sql.mover(card["id"], "app_entregue", None, "Teste")
        ios = next(c for c in self._cards(card["id"]) if c["plataforma"] == "ios")
        self.assertIsNotNone(ios["entregue_em"])
        cards = app_sql.editar(ios["id"], {"key_turned": True, "store_published": True, "store_url": "https://x"})
        ios = next(c for c in cards if c["plataforma"] == "ios")
        android = next(c for c in cards if c["plataforma"] == "android")
        self.assertTrue(ios["chave_virada"] and ios["chave_virada_em"] and ios["publicado_em"])
        self.assertFalse(android["chave_virada"])  # cada plataforma tem o seu

    def test_dados_e_exclusao_do_ultimo_card_limpa_o_cliente(self):
        card = self._criar()
        dados = app_sql.salvar_dados(card["id"], {"logomarca": True, "qual_loja": " Play "}, "Teste")
        self.assertEqual((dados["concluidos"], dados["qual_loja"]), (1, "Play"))
        self.assertNotIn("Logomarca", dados["faltando"])
        app_sql.excluir(card["id"])
        self.assertEqual(app_sql.listar()["cards"], [])
        self.assertEqual(app_sql.movimentos(card["id"]), [])

    def _timeline(self, i=0):
        with db_sql.SessionLocal() as s:
            eventos = s.scalars(select(ClienteEvento).where(ClienteEvento.cliente_id == self.ids[i])
                                .order_by(ClienteEvento.id))
            return [(e.setor, e.titulo, e.descricao, e.responsavel, e.origem_tipo) for e in eventos]

    def test_movimentacoes_vao_pra_timeline_do_cliente(self):
        card = self._criar()
        app_sql.mover(card["id"], "em_desenvolvimento", None, "Duda")
        ios = next(c for c in self._cards(card["id"]) if c["plataforma"] == "ios")
        app_sql.mover(ios["id"], "app_entregue", None, "Duda")
        app_sql.editar(ios["id"], {"key_turned": True, "store_published": True, "store_url": "https://loja/x"}, "Duda")
        app_sql.editar(ios["id"], {"key_turned": True}, "Duda")  # sem mudança: não registra de novo
        app_sql.mover(ios["id"], "formulario", None, "Duda")
        titulos = [t for _, t, _, _, _ in self._timeline()]
        self.assertEqual(titulos, [
            "App Personalizado: entrou no kanban em Formulário respondido",
            "App Personalizado: Formulário respondido → Em desenvolvimento (dividido em iOS e Android)",
            "App Personalizado: Em desenvolvimento → App entregue (iOS)",
            "App Personalizado: chave virada (iOS)",
            "App Personalizado: publicado na loja (iOS)",
            "App Personalizado: App entregue → Formulário respondido (cards iOS e Android juntados)",
        ])
        setor, _, descricao, responsavel, origem = self._timeline()[4]
        self.assertEqual((setor, descricao, responsavel, origem), ("CS", "https://loja/x", "Duda", "app_personalizado"))
        with db_sql.SessionLocal() as s:
            self.assertTrue(s.get(Cliente, self.ids[0]).ultima_acao.startswith("[CS] App Personalizado:"))
            tags = set(s.scalars(select(ClienteEvento.tag).where(ClienteEvento.cliente_id == self.ids[0])))
        self.assertEqual(tags, {"App Personalizado"})
        from rotas.clientes import EVENTO_TAGS
        self.assertIn(app_sql.TAG_TIMELINE, EVENTO_TAGS)  # tag existe na lista validada do servidor

    def test_card_sem_cliente_nao_grava_e_ligar_registra(self):
        card = self._criar()
        with db_sql.SessionLocal() as s:
            s.get(AppKanbanCard, card["id"]).cliente_id = None
            s.commit()
        antes = len(self._timeline())
        app_sql.mover(card["id"], "pronto_desenvolvimento", None, "Duda")
        self.assertEqual(len(self._timeline()), antes)  # sem cliente: nada novo
        app_sql.editar(card["id"], {"cliente_id": self.ids[1]}, "Duda")
        self.assertEqual([t for _, t, _, _, _ in self._timeline(1)], ["App Personalizado: card ligado a este cliente"])

    def test_recusa_e_exclusao_vao_pra_timeline(self):
        card = self._criar()
        app_sql.mover(card["id"], "recusado_loja", None, "Duda")
        ios = next(c for c in self._cards(card["id"]) if c["plataforma"] == "ios")
        app_sql.editar(ios["id"], {"refusal_reason": "Falta política", "store_rejected": True}, "Duda")
        app_sql.excluir(ios["id"], "Duda")
        ultimos = self._timeline()[-2:]
        self.assertEqual([(t, d) for _, t, d, _, _ in ultimos], [
            ("App Personalizado: recusado pela loja (iOS)", "Falta política"),
            ("App Personalizado: card (iOS) excluído do kanban", "Estava em Recusado pela loja"),
        ])

    def test_exportacao_da_coluna(self):
        self._criar()
        cabecalho, linhas = app_sql.linhas_exportacao("formulario")
        self.assertEqual(len(linhas), 1)
        self.assertEqual(linhas[0][cabecalho.index("Empresa")], "Empresa 1")
        self.assertEqual(linhas[0][cabecalho.index("Requisitos (Dados)")], "0/6")


if __name__ == "__main__":
    unittest.main()
