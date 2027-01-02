import unittest
from contextlib import contextmanager

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import clientes_sql
from models import Base, Cliente, ClienteChurn


class ContarClientesImplantacaoTest(unittest.TestCase):
    """Cobre contar_clientes_implantacao (ver clientes_sql.py), que substituiu
    a contagem do card "Implantação" do /api/dashboard, antes lida direto do
    Firestore (coleção legada, parada desde a virada pra Postgres)."""

    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        # cliente_churn também: as contagens de ativo excluem quem virou churn.
        Base.metadata.create_all(self.engine, tables=[Cliente.__table__, ClienteChurn.__table__])
        self.session_local = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)

        @contextmanager
        def sessao(escrita):
            db = self.session_local()
            try:
                yield db
                if escrita:
                    db.commit()
            except Exception:
                db.rollback()
                raise
            finally:
                db.close()

        self.patches = (clientes_sql.obter_sessao, clientes_sql.obter_sessao_leitura)
        clientes_sql.obter_sessao = lambda: sessao(True)
        clientes_sql.obter_sessao_leitura = lambda: sessao(False)

        with self.session_local() as db:
            db.add_all([
                Cliente(idcentral="1", cliente="Ana", tem_implantacao=True, etapa="marco-1"),
                # "Implantado" vem do switch, não dos marcos (2026-12-01):
                # Bruno tem marco pendente mas é implantado; Carla concluiu os
                # marcos mas o switch está desligado, então continua ativa.
                Cliente(idcentral="2", cliente="Bruno", tem_implantacao=True, etapa="marco-4", implantado=True),
                Cliente(idcentral="3", cliente="Carla", tem_implantacao=True, etapa="concluido", implantado=True),
                Cliente(idcentral="5", cliente="Eva", tem_implantacao=True, etapa="concluido", implantado=False),
                # Cliente só de migração (sem par em Implantação) nunca conta aqui.
                Cliente(idcentral="4", cliente="Daniel", tem_implantacao=False, etapa="marco-1"),
            ])
            db.commit()

    def tearDown(self):
        clientes_sql.obter_sessao, clientes_sql.obter_sessao_leitura = self.patches
        self.engine.dispose()

    def test_total_e_ativos_excluem_cliente_sem_implantacao(self):
        total, ativos = clientes_sql.contar_clientes_implantacao()
        self.assertEqual(total, 4)
        self.assertEqual(ativos, 2)

    def test_cliente_com_churn_nao_conta(self):
        with self.session_local() as db:
            ana = db.query(Cliente).filter_by(idcentral="1").one()
            db.add(ClienteChurn(cliente_id=ana.id, data_saida="2026-11-20"))
            db.commit()
        total, ativos = clientes_sql.contar_clientes_implantacao()
        self.assertEqual(total, 3)
        self.assertEqual(ativos, 1)


if __name__ == "__main__":
    unittest.main()



class EstatisticasDashboardCrmTest(unittest.TestCase):
    """por_csm_fase do /api/dashboard-crm: fase exibida (implantação em
    andamento = "implantacao") e nome = responsável principal (implantador
    durante a implantação), igual ao filtro "Responsável" da CRM → Clientes."""

    def setUp(self):
        ContarClientesImplantacaoTest.setUp(self)
        with self.session_local() as db:
            db.query(Cliente).delete()
            db.add_all([
                Cliente(idcentral="10", cliente="A", estagio="onboarding", csm_nome="Bia", vendedor_nome="Caio",
                        tem_implantacao=True, implantado=False, implantador_nome="Igor"),
                Cliente(idcentral="11", cliente="B", estagio="onboarding", csm_nome="Bia",
                        tem_implantacao=True, implantado=False),
                Cliente(idcentral="12", cliente="C", estagio="ongoing", csm_nome="Bia", vendedor_nome="Caio",
                        tem_implantacao=True, implantado=True, implantador_nome="Igor"),
                Cliente(idcentral="13", cliente="D", estagio="onboarding", csm_nome="", tem_implantacao=False),
            ])
            db.commit()

    def tearDown(self):
        ContarClientesImplantacaoTest.tearDown(self)

    def test_por_csm_fase_usa_fase_e_responsavel_exibidos(self):
        d = clientes_sql.estatisticas_dashboard_crm(["onboarding", "ongoing"], "onboarding")
        self.assertEqual(d["por_csm_fase"], {
            "Igor": {"implantacao": 1, "onboarding": 0, "ongoing": 0},
            "Sem implantador": {"implantacao": 1, "onboarding": 0, "ongoing": 0},
            "Bia": {"implantacao": 0, "onboarding": 0, "ongoing": 1},
        })
        # Chaves antigas continuam como eram (csm_nome; vazio = "Sem CS definido").
        self.assertEqual(d["por_csm"], {"Bia": 3, "Sem CS definido": 1})
        self.assertEqual(d["por_vendedor"], {"Caio": 2, "Sem comercial definido": 2})
