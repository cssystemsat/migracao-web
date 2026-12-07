"""Importação única da aba CHURNS (scripts/migracoes_unicas/importar_churns_planilha.py):
classificação da prévia, motivo da planilha -> lista, e gravação."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import clientes_sql
import db_sql
import rotas.crm
from models import Base, Cliente, ClienteChurn
from scripts.migracoes_unicas import importar_churns_planilha as imp


def _linha(nome, **extra):
    r = {
        "nome": nome, "tipo": "Ongoing", "persona": "Frotista", "situacao": "Cancelado", "decisor": "Fulano",
        "data_entrada": "10/01/2024", "data_saida": "15/03/2026", "data_saida_iso": "2026-03-15",
        "objetivo": "", "csm": "Bia", "vendedor": "Caio", "motivo_cancelamento": "Falha interna",
        "motivo_cliente": "cli", "motivo_csm": "", "motivo_financeiro": "", "motivo_comercial": "",
        "boleto_valor": 99.9,
    }
    r.update(extra)
    return r


def _cad(id_, nome, cancelado=False, idcentral=None):
    return {"id": id_, "idcentral": idcentral or f"c{id_}", "nome": nome, "cancelado": cancelado,
            "norm": imp.normalizar_nome(nome)}


class NormalizacaoTest(unittest.TestCase):

    def test_nome(self):
        self.assertEqual(imp.normalizar_nome("Transportes Ação LTDA."), "transportes acao")
        self.assertEqual(imp.normalizar_nome("RG-Track ME"), "rg track")

    def test_motivo_da_planilha(self):
        self.assertEqual(imp.mapear_motivo("Sem contato e se torna inadiplente"),
                         ("Sem contato e se torna inadimplente", True))
        self.assertEqual(imp.mapear_motivo("Discordancia contratual técnica"),
                         ("Discordância contratual (técnica)", True))
        self.assertEqual(imp.mapear_motivo("Migração para sistema proprio"), ("Migração para sistema próprio", True))
        self.assertEqual(imp.mapear_motivo("  "), ("", True))
        self.assertEqual(imp.mapear_motivo("Outra coisa"), ("", False))
        for motivo in clientes_sql.CHURN_MOTIVOS:
            self.assertEqual(imp.mapear_motivo(motivo), (motivo, True))


class ClassificarTest(unittest.TestCase):

    def _um(self, linha, cadastro=()):
        [item] = imp.classificar([(2, linha)], list(cadastro))
        return item

    def test_novo(self):
        item = self._um(_linha("Transportes X"), [_cad(1, "Outra Empresa")])
        self.assertEqual((item["situacao_import"], item["decisao"], item["duvida"]), ("novo", "criar", ""))

    def test_nome_igual_a_cliente_ativo_e_duvidoso(self):
        item = self._um(_linha("Transportes X Ltda"), [_cad(7, "TRANSPORTES X")])
        self.assertEqual((item["situacao_import"], item["decisao"]), ("duvidoso", ""))
        self.assertIn("ATIVO", item["duvida"])
        self.assertIn("7 · c7 · TRANSPORTES X", item["candidatos"])

    def test_nome_igual_a_cliente_cancelado_pula(self):
        item = self._um(_linha("Transportes X"), [_cad(7, "Transportes X", cancelado=True)])
        self.assertEqual((item["situacao_import"], item["decisao"]), ("ja_cancelado", "pular"))

    def test_parecido_protestado_sem_data_e_motivo_desconhecido(self):
        item = self._um(_linha("Transportes Xis", situacao="Protestado", data_saida_iso="",
                               motivo_cancelamento="Outra coisa"), [_cad(1, "Transportes Xi")])
        self.assertEqual(item["situacao_import"], "duvidoso")
        for trecho in ("parecido", "Protestado", "data de saída", "motivo fora da lista"):
            self.assertIn(trecho, item["duvida"])

    def test_repetido_na_planilha(self):
        itens = imp.classificar([(2, _linha("Transportes X")), (3, _linha("TRANSPORTES X."))], [])
        self.assertTrue(all("repetido" in i["duvida"] for i in itens))

    def test_ja_importado(self):
        item = self._um(_linha("Transportes X"), [_cad(9, "Transportes X", True, "churn-planilha-2")])
        self.assertEqual(item["situacao_import"], "ja_importado")


class AplicarTest(unittest.TestCase):

    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        for alvo in (patch.object(db_sql, "SessionLocal", self.Session), patch.object(rotas.crm, "registrar_acao")):
            self.mock = alvo.start()
            self.addCleanup(alvo.stop)
        self.addCleanup(self.engine.dispose)
        with self.Session() as s:
            s.add(Cliente(idcentral="c1", cliente="Ativa Transportes", estagio="ongoing"))
            s.commit()
            self.ativo_id = s.query(Cliente).filter_by(idcentral="c1").one().id

    def _aplicar(self, linhas, decisoes, detalhes=None):
        itens = imp.classificar(linhas, imp.ler_cadastro())
        arquivo = {i["linha"]: {"nome": i["nome"], "decisao": decisoes.get(i["linha"], i["decisao"]),
                                "detalhe": (detalhes or {}).get(i["linha"], "")} for i in itens}
        imp.aplicar(itens, arquivo)

    def test_cria_liga_e_pula(self):
        linhas = [
            (2, _linha("Nova Empresa", tipo="Onboarding", motivo_cancelamento="Sem contato e se torna inadiplente")),
            (3, _linha("Ativa Transportes LTDA")),
            (4, _linha("Pulada", situacao="Protestado")),
        ]
        self._aplicar(linhas, {3: f"ligar:{self.ativo_id}", 4: "pular"})
        with self.Session() as s:
            nova = s.query(Cliente).filter_by(idcentral="churn-planilha-2").one()
            self.assertEqual((nova.cliente, nova.estagio, nova.fase_entrada, nova.tem_implantacao, nova.data_entrada),
                             ("Nova Empresa", "onboarding", "onboarding", False, "2024-01-10"))
            churn = s.get(ClienteChurn, nova.id)
            self.assertEqual((churn.data_saida, churn.tipo, churn.motivo_cancelamento, churn.registrado_por),
                             ("2026-03-15", "Onboarding", "Sem contato e se torna inadimplente", imp.REGISTRADO_POR))
            self.assertEqual(float(churn.boleto_valor), 99.9)
            ligado = s.get(ClienteChurn, self.ativo_id)
            self.assertEqual((ligado.tipo, ligado.motivo_cancelamento), ("Ongoing", "Falha interna"))
            self.assertEqual(s.query(Cliente).count(), 2)  # a "Pulada" não entrou
        self.assertEqual(self.mock.call_count, 2)  # histórico dos dois

    def test_recusa_sem_decisao_e_nao_grava(self):
        with self.assertRaises(SystemExit):
            self._aplicar([(2, _linha("Nova Empresa")), (3, _linha("Ativa Transportes"))], {})
        with self.Session() as s:
            self.assertEqual(s.query(ClienteChurn).count(), 0)
            self.assertEqual(s.query(Cliente).count(), 1)

    def test_rodar_de_novo_nao_duplica(self):
        self._aplicar([(2, _linha("Nova Empresa"))], {})
        self._aplicar([(2, _linha("Nova Empresa"))], {})
        with self.Session() as s:
            self.assertEqual(s.query(Cliente).filter_by(idcentral="churn-planilha-2").count(), 1)

    def test_motivo_desconhecido_vai_pro_detalhe(self):
        self._aplicar([(2, _linha("Nova Empresa", motivo_cancelamento="Outra coisa"))], {2: "criar"})
        with self.Session() as s:
            churn = s.query(ClienteChurn).one()
            self.assertEqual((churn.motivo_cancelamento, churn.motivo_detalhe), ("", "Outra coisa"))

    def test_detalhe_do_arquivo_de_decisoes(self):
        self._aplicar([(2, _linha("Nova Empresa")), (3, _linha("Outra Empresa", motivo_cancelamento="Outra coisa"))],
                      {3: "criar"}, {2: "Cliente voltou depois: ver cadastro 272", 3: "extra"})
        with self.Session() as s:
            por_nome = {c.cliente: s.get(ClienteChurn, c.id) for c in s.query(Cliente).filter(Cliente.idcentral.like("churn-planilha-%"))}
            self.assertEqual((por_nome["Nova Empresa"].motivo_cancelamento, por_nome["Nova Empresa"].motivo_detalhe),
                             ("Falha interna", "Cliente voltou depois: ver cadastro 272"))
            self.assertEqual(por_nome["Outra Empresa"].motivo_detalhe, "Outra coisa\nextra")
