"""Meu painel: fila "Fazer hoje" (fontes tarefas, flags e pendências) e
painel "Health Score da sua carteira"."""
import unittest
from datetime import date, datetime, timedelta
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import db_sql
import health_sql
import meu_painel_sql as mp
from models import Base, Cliente, ClienteChurn, ClienteHealthRegistro, Flag, Tarefa, Usuario

HOJE = date(2026, 12, 9)
EU = {"id": "u1", "nome": "Ana", "perfil": "analista"}


class FilaTest(unittest.TestCase):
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
            s.add_all([Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x"),
                       Usuario(id="u2", usuario="beto", usuario_norm="beto", senha_hash="x")])
            s.commit()
            s.add_all([
                Cliente(idcentral="a", cliente="Meu por id", implantado=True, responsavel_usuario_id="u1", csm_nome="Ana"),
                Cliente(idcentral="b", cliente="Meu por nome", implantado=True, csm_nome="Ana"),
                Cliente(idcentral="c", cliente="Do Beto", implantado=True, responsavel_usuario_id="u2", csm_nome="Beto"),
                Cliente(idcentral="d", cliente="Cancelado meu", implantado=True, responsavel_usuario_id="u1", csm_nome="Ana",
                        codigo_idcentral="1"),
            ])
            s.commit()
            self.ids = {c.idcentral: c.id for c in s.scalars(select(Cliente))}

    def _tarefa(self, titulo, prazo, resp="u1", concluida=False, cliente=None):
        with self.S() as s:
            s.add(Tarefa(titulo=titulo, data_limite=prazo.isoformat() if prazo else "", responsavel_id=resp,
                         concluida=concluida, cliente_id=self.ids.get(cliente), idcentral=cliente or ""))
            s.commit()

    def _flag(self, cliente, dias_atras):
        with self.S() as s:
            s.add(Flag(cliente_id=self.ids[cliente], nivel="red", problema="x",
                       aberta_em=datetime(HOJE.year, HOJE.month, HOJE.day, 12, tzinfo=mp.FUSO_BR) - timedelta(days=dias_atras)))
            s.commit()

    def test_tarefas_atrasada_hoje_futura(self):
        self._tarefa("Atrasada", HOJE - timedelta(days=3), cliente="a")
        self._tarefa("Hoje", HOJE)
        self._tarefa("Amanhã", HOJE + timedelta(days=1))
        self._tarefa("Semana", HOJE + timedelta(days=7))
        self._tarefa("Distante", HOJE + timedelta(days=8))
        self._tarefa("De outro", HOJE - timedelta(days=9), resp="u2")
        self._tarefa("Feita", HOJE - timedelta(days=9), concluida=True)
        itens = mp.fila_fazer_hoje(EU, hoje=HOJE)
        self.assertEqual([(i["texto"], i["nivel"], i["rotulo_tempo"]) for i in itens],
                         [("Atrasada", "urgente", "atrasada há 3 dias"), ("Hoje", "prioridade", "vence hoje"),
                          ("Amanhã", "pendencia", "vence amanhã"), ("Semana", "pendencia", "vence em 7 dias")])
        self.assertEqual(itens[0]["acao_url"], "/cliente/a")
        self.assertEqual(itens[1]["acao_url"], "/equipe/tarefas")

    def test_flags_dos_meus_clientes_e_limite(self):
        self._flag("a", 10)
        self._flag("b", 3)
        self._flag("c", 30)  # do Beto: fora
        itens = mp.fila_fazer_hoje(EU, hoje=HOJE)
        self.assertEqual([(i["cliente_nome"], i["nivel"], i["dias"]) for i in itens],
                         [("Meu por id", "urgente", 10), ("Meu por nome", "prioridade", 3)])
        self.assertEqual(itens[0]["texto"], "Flag aberta há 10 dias, ainda sem desfecho")

    def test_churn_incompleto_e_ordem_geral(self):
        with self.S() as s:
            s.add(ClienteChurn(cliente_id=self.ids["d"], data_saida=(HOJE - timedelta(days=5)).isoformat()))
            s.commit()
        self._flag("d", 20)  # cliente cancelado: flag não entra
        self._tarefa("Hoje", HOJE)
        itens = mp.fila_fazer_hoje(EU, hoje=HOJE)
        self.assertEqual([i["origem"] for i in itens], ["tarefa", "churn"])
        self.assertEqual(itens[1]["texto"], "Churn sem motivo e sem boleto")
        self.assertEqual(itens[1]["acao_url"], "/cliente/d/churn")

    def test_sem_codigo_idcentral_nao_entra(self):
        # Fora desta etapa (decisão 2026-12-08), mesmo para admin.
        self.assertEqual(mp.fila_fazer_hoje({**EU, "perfil": "adm"}, hoje=HOJE), [])


    def test_carteira_quem_entra(self):
        with self.S() as s:
            s.add_all([
                Cliente(idcentral="e", cliente="Implanto", responsavel_usuario_id="u2", implantador_usuario_id="u1"),
                Cliente(idcentral="f", cliente="Já implantado", responsavel_usuario_id="u2",
                        implantador_usuario_id="u1", implantado=True),
                ClienteChurn(cliente_id=self.ids["d"], data_saida=HOJE.isoformat()),
            ])
            s.commit()
        r = mp.carteira(EU, hoje=HOJE)
        por_nome = {l["cliente"]: l for l in r["clientes"]}
        self.assertEqual(sorted(por_nome), ["Cancelado meu", "Implanto", "Meu por id", "Meu por nome"])
        self.assertEqual(por_nome["Implanto"]["papel"], "implantador")
        self.assertEqual(por_nome["Meu por id"]["papel"], "csm")
        # cancelado só pela pendência de churn, sem contato
        self.assertTrue(por_nome["Cancelado meu"]["cancelado"])
        self.assertEqual(por_nome["Cancelado meu"]["churn_pendente"], "motivo e boleto")
        self.assertIsNone(por_nome["Cancelado meu"]["contato"])
        self.assertEqual(r["contadores"]["pendencias"], 1)

    def _nomes(self, usuario):
        return sorted(l["cliente"] for l in mp.carteira(usuario, hoje=HOJE)["clientes"])

    def test_em_implantacao_o_cliente_e_so_do_implantador(self):
        beto = {"id": "u2", "nome": "Beto", "perfil": "analista"}
        with self.S() as s:
            a = s.get(Cliente, self.ids["a"])  # CS: Ana
            a.implantado, a.implantador_usuario_id, a.implantador_nome = False, "u2", "Beto"
            s.get(Cliente, self.ids["b"]).implantado = False  # sem implantador
            s.commit()
        self._flag("a", 2)
        self._flag("b", 2)
        self._tarefa("Da CS", HOJE, cliente="a")
        self.assertEqual(self._nomes(EU), ["Cancelado meu"])
        self.assertEqual(self._nomes(beto), ["Do Beto", "Meu por id"])
        self.assertEqual([i["origem"] for i in mp.fila_fazer_hoje(EU, hoje=HOJE)], ["tarefa"])  # a tarefa segue dela
        self.assertEqual(mp.carteira(EU, hoje=HOJE)["contadores"]["tarefas_hoje"], 1)
        self.assertEqual([i["cliente_nome"] for i in mp.fila_fazer_hoje(beto, hoje=HOJE)], ["Meu por id"])
        # concluir a implantação devolve o cliente para a CS; desfazer volta
        for implantado, da_ana in ((True, True), (False, False)):
            with self.S() as s:
                s.get(Cliente, self.ids["a"]).implantado = implantado
                s.commit()
            self.assertEqual("Meu por id" in self._nomes(EU), da_ana)
            self.assertEqual("Meu por id" in self._nomes(beto), not da_ana)

    def test_cancelado_com_churn_incompleto_fica_com_o_responsavel_principal(self):
        beto = {"id": "u2", "nome": "Beto", "perfil": "analista"}
        with self.S() as s:
            s.add(ClienteChurn(cliente_id=self.ids["d"], data_saida=HOJE.isoformat()))
            s.commit()

        def mudar(**campos):
            with self.S() as s:
                for k, v in campos.items():
                    setattr(s.get(Cliente, self.ids["d"]), k, v)
                s.commit()

        def vejo(usuario):
            na_fila = any(i["origem"] == "churn" for i in mp.fila_fazer_hoje(usuario, hoje=HOJE))
            self.assertEqual("Cancelado meu" in self._nomes(usuario), na_fila)
            return na_fila

        mudar(implantado=False, implantador_usuario_id="u2", implantador_nome="Beto")
        self.assertEqual((vejo(EU), vejo(beto)), (False, True))   # com implantador: dele
        mudar(implantado=True)
        self.assertEqual((vejo(EU), vejo(beto)), (True, False))   # implantado: da CS
        mudar(implantado=False, implantador_usuario_id=None, implantador_nome="")
        self.assertEqual((vejo(EU), vejo(beto)), (False, False))  # sem implantador: só na página de Churn

    def test_carteira_tarefas_flag_contato(self):
        self._tarefa("Atrasada", HOJE - timedelta(days=4), cliente="a")
        self._tarefa("Longe", HOJE + timedelta(days=40), cliente="a")
        self._tarefa("Sem prazo", None, cliente="a")
        self._tarefa("Sem cliente", HOJE)
        self._tarefa("Cliente do Beto", HOJE + timedelta(days=1), cliente="c")
        self._tarefa("De outro", HOJE, resp="u2", cliente="a")
        self._flag("b", 3)
        r = mp.carteira(EU, hoje=HOJE)
        a = next(l for l in r["clientes"] if l["idcentral"] == "a")
        self.assertEqual(a["tarefas"], {"abertas": 3, "atrasadas": 1, "atraso_dias": 4, "vencem_hoje": 0, "urgentes": 0,
                                        "proxima": (HOJE + timedelta(days=40)).isoformat()})
        b = next(l for l in r["clientes"] if l["idcentral"] == "b")
        self.assertEqual((b["flag"]["nivel"], b["flag"]["dias"]), ("red", 3))
        self.assertTrue(a["contato_vencido"])  # nunca contatado
        self.assertLessEqual({"tarefas_hoje": 2, "tarefas_atrasadas": 1, "flags": 1, "sem_contato": 3,
                              "pendencias": 0, "contato_em_dia_pct": 0.0, "health_medio": None,
                              "queda_urs": 0}.items(), r["contadores"].items())
        self.assertTrue(a["atencao"] and b["atencao"])
        # tarefa atrasada 20 + contato nunca 25; flag vermelha 25 + contato 25
        self.assertEqual((a["urgencia"], b["urgencia"]), (45, 50))
        self.assertEqual(a["urgencia_fatores"], [{"texto": "tarefa atrasada", "pontos": 20},
                                                 {"texto": "contato vencido", "pontos": 25}])

    def test_health_so_com_fator_alem_de_flags(self):
        with self.S() as s:
            s.add_all([
                ClienteHealthRegistro(cliente_id=self.ids["a"], data=HOJE, origem="sistema", score=100, fase="onboarding",
                                      fatores=[{"chave": "flags", "sem_dados": False, "desconto": 0},
                                               {"chave": "consumo", "sem_dados": True, "desconto": 0}]),
                ClienteHealthRegistro(cliente_id=self.ids["b"], data=HOJE, origem="sistema", score=30, fase="onboarding",
                                      fatores=[{"chave": "flags", "sem_dados": False, "desconto": 0},
                                               {"chave": "consumo", "sem_dados": False, "desconto": 70}]),
            ])
            s.commit()
        r = mp.carteira(EU, hoje=HOJE)
        por = {l["idcentral"]: l for l in r["clientes"]}
        self.assertIsNone(por["a"]["health"])  # 100 por falta de dado -> sem score
        self.assertEqual(por["b"]["health"], {"score": 30, "cor": "vermelho"})
        self.assertEqual(r["contadores"]["health_medio"]["score"], 30)
        self.assertEqual(r["contadores"]["health_vermelho"], 1)

    def test_precisa_atencao(self):
        sem = {"tarefas": {"atrasadas": 0, "vencem_hoje": 0}, "flag": None, "churn_pendente": "",
               "health": {"score": 80, "cor": "verde"}, "urs_pct": -4.9, "contato_vencido": False}
        self.assertFalse(mp.precisa_atencao(sem))
        self.assertTrue(mp.precisa_atencao({**sem, "urs_pct": -5.0}))
        self.assertTrue(mp.precisa_atencao({**sem, "tarefas": {"atrasadas": 0, "vencem_hoje": 1}}))
        self.assertTrue(mp.precisa_atencao({**sem, "health": {"score": 20, "cor": "vermelho"}}))
        self.assertTrue(mp.precisa_atencao({**sem, "contato_vencido": True}))

    def test_urgencia_black_flag_nao_soma_contato_urs_health(self):
        base = {"tarefas": {"atrasadas": 1}, "churn_pendente": "", "contato": {"dias": None, "prazo": 10},
                "contato_vencido": True, "urs_pct": -30.0, "health": {"score": 20, "cor": "vermelho"}}
        self.assertEqual(mp.urgencia_carteira({**base, "flag": None}), 75)
        self.assertEqual(mp.urgencia_carteira({**base, "flag": {"nivel": "black"}}), 45)
        self.assertEqual(mp.urgencia_carteira({**base, "flag": {"nivel": "red"}}), 100)
        # queda abaixo de 5% não conta
        self.assertEqual(mp.urgencia_carteira({**base, "flag": None, "urs_pct": -4.0, "health": None}), 45)

    def test_fatores_urgencia_somam_a_nota(self):
        base = {"tarefas": {"atrasadas": 1}, "churn_pendente": "", "contato": {"dias": None, "prazo": 10},
                "contato_vencido": True, "urs_pct": -30.0, "health": {"score": 20, "cor": "vermelho"}}
        livre = mp.fatores_urgencia({**base, "flag": None})
        self.assertEqual([f["texto"] for f in livre],
                         ["tarefa atrasada", "contato vencido", "queda de URs", "health vermelho"])
        self.assertEqual(round(sum(f["pontos"] for f in livre)), 75)
        preta = mp.fatores_urgencia({**base, "flag": {"nivel": "black"}})
        self.assertEqual([(f["texto"], f["pontos"]) for f in preta], [("tarefa atrasada", 20), ("flag preta", 25)])


class HealthCarteiraTest(unittest.TestCase):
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
            s.add_all([Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x"),
                       Usuario(id="u2", usuario="beto", usuario_norm="beto", senha_hash="x")])
            s.commit()
            nomes = ["Alfa", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"]
            s.add_all([Cliente(idcentral=n.lower(), cliente=n, responsavel_usuario_id="u1", csm_nome="Ana",
                               estagio="ongoing", implantado=True) for n in nomes])
            s.add_all([
                Cliente(idcentral="por-nome", cliente="Golf", csm_nome="Ana", estagio="ongoing", implantado=True),
                Cliente(idcentral="beto", cliente="Do Beto", implantado=True, responsavel_usuario_id="u2", csm_nome="Beto"),
                Cliente(idcentral="cancelado", cliente="Cancelado", implantado=True, responsavel_usuario_id="u1", csm_nome="Ana"),
                Cliente(idcentral="sem", cliente="Sem score", implantado=True, responsavel_usuario_id="u1", csm_nome="Ana"),
                Cliente(idcentral="so-planilha", cliente="Só planilha", implantado=True, responsavel_usuario_id="u1", csm_nome="Ana"),
            ])
            s.commit()
            self.ids = {c.idcentral: c.id for c in s.scalars(select(Cliente))}
            s.add(ClienteChurn(cliente_id=self.ids["cancelado"], data_saida=HOJE.isoformat()))
            s.commit()

    def _reg(self, idcentral, score, dias_atras=0, origem="sistema"):
        with self.S() as s:
            s.add(ClienteHealthRegistro(cliente_id=self.ids[idcentral], data=HOJE - timedelta(days=dias_atras),
                                        origem=origem, score=score, fase="ongoing", fatores=[]))
            s.commit()

    def test_carteira_vazia_media_none(self):
        r = health_sql.health_da_carteira({"id": "u9", "nome": "Ninguém"})
        self.assertIsNone(r["media"])
        self.assertIsNone(r["cor_media"])
        self.assertEqual((r["total_com_score"], r["sem_score"], r["piores"], r["melhores"]), (0, 0, [], []))

    def test_em_implantacao_entra_na_media_do_implantador(self):
        self._reg("alfa", 90)
        self._reg("bravo", 40)
        with self.S() as s:
            c = s.get(Cliente, self.ids["bravo"])
            c.estagio, c.implantado, c.implantador_usuario_id = "onboarding", False, "u2"
            s.commit()
        self.assertEqual(health_sql.health_da_carteira(EU)["media"], 90)
        self.assertEqual(health_sql.health_da_carteira({"id": "u2", "nome": "Beto"})["media"], 40)

    def test_media_ordem_e_filtros(self):
        self._reg("alfa", 90)
        self._reg("bravo", 40)
        self._reg("charlie", 40)
        self._reg("delta", 75)
        self._reg("echo", 20, dias_atras=1)
        self._reg("echo", 95)                         # o mais recente vale
        self._reg("foxtrot", 10, dias_atras=3)
        self._reg("foxtrot", 99, origem="planilha")   # planilha ignorada, mesmo mais nova
        self._reg("por-nome", 60)
        self._reg("beto", 1)                          # de outro CSM: fora
        self._reg("cancelado", 2)                     # cancelado: fora
        self._reg("so-planilha", 50, origem="planilha")  # só planilha = sem score

        r = health_sql.health_da_carteira(EU)
        # 90+40+40+75+95+10+60 = 410 / 7 = 58,57 -> 59
        self.assertEqual(r["media"], 59)
        self.assertEqual(r["cor_media"], health_sql.faixa_de_cor(59, health_sql.ler_config()))
        self.assertEqual(r["total_com_score"], 7)
        self.assertEqual(r["sem_score"], 2)  # "Sem score" e "Só planilha"
        self.assertEqual([(c["cliente"], c["score"]) for c in r["piores"]],
                         [("Foxtrot", 10), ("Bravo", 40), ("Charlie", 40), ("Golf", 60), ("Delta", 75)])
        self.assertEqual([c["cliente"] for c in r["melhores"]], ["Echo", "Alfa", "Delta", "Golf", "Bravo"])
        foxtrot = r["piores"][0]
        self.assertEqual(foxtrot["data"], (HOJE - timedelta(days=3)).isoformat())
        self.assertEqual((foxtrot["idcentral"], foxtrot["fase"], foxtrot["fase_rotulo"]),
                         ("foxtrot", "ongoing", "Ongoing"))
        self.assertEqual(foxtrot["cor"], "vermelho")
        self.assertEqual(set(r["limites"]), {"verde_min", "ambar_min"})
        self.assertEqual(len(health_sql.health_da_carteira(EU, limite=2)["piores"]), 2)


if __name__ == "__main__":
    unittest.main()
