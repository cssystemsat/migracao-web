"""Meu painel: fila "Fazer hoje" (fontes tarefas, flags e pendências)."""
import unittest
from datetime import date, datetime, timedelta
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import db_sql
import meu_painel_sql as mp
from models import Base, Cliente, ClienteChurn, Flag, Tarefa, Usuario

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
                Cliente(idcentral="a", cliente="Meu por id", responsavel_usuario_id="u1", csm_nome="Ana"),
                Cliente(idcentral="b", cliente="Meu por nome", csm_nome="Ana"),
                Cliente(idcentral="c", cliente="Do Beto", responsavel_usuario_id="u2", csm_nome="Beto"),
                Cliente(idcentral="d", cliente="Cancelado meu", responsavel_usuario_id="u1", csm_nome="Ana",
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
        self._tarefa("Futura", HOJE + timedelta(days=1))
        self._tarefa("De outro", HOJE - timedelta(days=9), resp="u2")
        self._tarefa("Feita", HOJE - timedelta(days=9), concluida=True)
        itens = mp.fila_fazer_hoje(EU, hoje=HOJE)
        self.assertEqual([(i["texto"], i["nivel"], i["rotulo_tempo"]) for i in itens],
                         [("Atrasada", "urgente", "atrasada há 3 dias"), ("Hoje", "prioridade", "vence hoje")])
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


if __name__ == "__main__":
    unittest.main()
