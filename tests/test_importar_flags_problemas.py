"""Importação única das flags do sistema antigo
(scripts/migracoes_unicas/importar_flags_problemas.py)."""
import csv
import os
import tempfile
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import db_sql
import flags_sql
from models import Base, Cliente, Flag, FlagAcompanhante, FlagEvento, Notificacao, Usuario, UsuarioSupervisaoFase
from scripts.migracoes_unicas import importar_flags_problemas as imp

CABECALHO = ["id", "clientKey", "clientName", "boleto", "comercial", "csm", "flag", "stage", "problem", "actionPlan",
             "dueDate", "responsible", "isActive", "updatedBy", "createdAt", "updatedAt", "persona", "status", "sector"]


def linha(**kw):
    base = {"id": "1", "clientKey": "central:100", "clientName": "Alfa", "boleto": "-", "comercial": "-", "csm": "Bia",
            "flag": "Red Flag", "stage": "em_tratativa", "problem": "Sumiu", "actionPlan": "", "dueDate": "",
            "responsible": "", "isActive": "1", "updatedBy": "", "createdAt": "2026-11-01T10:00:00.000Z",
            "updatedAt": "2026-11-05T10:00:00.000Z", "persona": "", "status": "", "sector": "Onboarding"}
    base.update(kw)
    return base


class ImportarFlagsTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.S = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.S)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        self.pasta = tempfile.mkdtemp()
        with self.S() as s:
            s.add_all([
                Usuario(id="u-luiz", usuario="luiz", usuario_norm="luiz", senha_hash="x", nome="Luiz", sobrenome="Felipe",
                        email="luiz.felipe@exemplo.com"),
                Usuario(id="u-bia", usuario="bia", usuario_norm="bia", senha_hash="x", nome="Bia"),
                Usuario(id="u-sup", usuario="sup", usuario_norm="sup", senha_hash="x", nome="Sup"),
            ])
            s.flush()
            s.add(UsuarioSupervisaoFase(usuario_id="u-sup", fase="ongoing"))
            s.add_all([
                Cliente(idcentral="100", cliente="Alfa", estagio="ongoing", responsavel_usuario_id="u-bia", csm_nome="Bia"),
                Cliente(idcentral="200", cliente="Beta Rastreamento", estagio="ongoing"),
                Cliente(idcentral="300", cliente="Gama", estagio="ongoing"),
            ])
            s.commit()
            self.ids = {c.idcentral: c.id for c in s.scalars(select(Cliente))}

    def _csv(self, linhas):
        caminho = os.path.join(self.pasta, "flags.csv")
        with open(caminho, "w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=CABECALHO)
            w.writeheader()
            w.writerows(linhas)
        return caminho

    def _importar(self, linhas):
        lido = imp.ler_csv(self._csv(linhas))
        self.assertEqual(lido["erros"], [])
        with self.S() as s:
            sem = imp.ligar_clientes(s, lido["linhas"])
            nao = imp.ligar_responsaveis(s, lido["linhas"])
        with self.S() as s:
            criadas = imp.gravar(s, lido["linhas"])
            s.commit()
        return lido["linhas"], sem, nao, criadas

    def test_etapas_antigas_viram_colunas_novas(self):
        lido = imp.ler_csv(self._csv([linha(stage="precisa_escalonar"), linha(id="2", stage="fora_do_setor"),
                                      linha(id="3", stage="nova_flag")]))
        self.assertEqual([imp.ETAPA_PARA_STATUS[x["etapa"]] for x in lido["linhas"]],
                         ["comercial", "coordenacao_cs", "nova"])

    def test_erros_de_validacao(self):
        lido = imp.ler_csv(self._csv([linha(stage="xyz"), linha(id="2", flag="Blue"), linha(id="3", stage="resolvida")]))
        self.assertEqual(lido["linhas"], [])
        self.assertEqual(len(lido["erros"]), 3)

    def test_reseta_e_grava_abertas_e_encerradas(self):
        antiga = flags_sql.abrir(self.ids["300"], "yellow", "flag velha", ("u-bia", "Bia"))
        with self.S() as s:
            s.add(Notificacao(usuario_id="u-bia", tipo="flag", texto="x", entidade_tipo="flag", entidade_id=antiga["id"]))
            s.commit()

        linhas, sem, nao, criadas = self._importar([
            linha(id="10", clientKey="ongoing:central:100", stage="fora_do_setor", responsible="Luiz",
                  updatedBy="luiz.felipe@exemplo.com", dueDate="2026-12-20", actionPlan="Ligar",
                  createdAt="2026-10-04T03:22:04.000Z"),
            linha(id="11", clientKey="nome:beta rastreamento", clientName="BETA RASTREAMENTO", stage="resolvida",
                  isActive="0", status="11 - Cancelado", flag="Black Flag"),
            linha(id="12", clientKey="central:999", clientName="Gama", stage="em_tratativa", isActive="0",
                  responsible="Comercial"),
        ])
        self.assertEqual(sem, [])
        self.assertEqual(nao, {"Comercial": 1})
        self.assertEqual(criadas, {"abertas": 1, "encerradas": 2})
        with self.S() as s:
            flags = {f.cliente_id: f for f in s.scalars(select(Flag))}
            self.assertEqual(len(flags), 3)  # a velha sumiu
            self.assertEqual(s.query(Notificacao).filter_by(entidade_tipo="flag").count(), 0)

            aberta = flags[self.ids["100"]]
            self.assertEqual((aberta.status, aberta.nivel, aberta.prazo, aberta.plano_acao), ("coordenacao_cs", "red", "2026-12-20", "Ligar"))
            self.assertIsNone(aberta.encerrada_em)
            self.assertTrue(aberta.data_aproximada)  # lote de carga do sistema antigo
            self.assertEqual((aberta.responsavel_usuario_id, aberta.aberta_por_id), ("u-luiz", "u-luiz"))
            self.assertEqual(s.get(Cliente, self.ids["100"]).flag, "Red Flag")
            self.assertEqual([a.usuario_id for a in s.scalars(select(FlagAcompanhante))], ["u-sup", "u-bia"])  # supervisor + CSM (regra de 2026-12-11)
            tipos = [e.tipo for e in s.scalars(select(FlagEvento).where(FlagEvento.flag_id == aberta.id).order_by(FlagEvento.data))]
            self.assertEqual(tipos, ["abertura", "nota"])

            churn = flags[self.ids["200"]]
            self.assertEqual((churn.status, churn.desfecho, churn.caminho), ("resolvida", "virou_churn", "black>churn"))
            self.assertIsNotNone(churn.encerrada_em)
            retirada = flags[self.ids["300"]]  # idcentral inexistente -> casou pelo nome
            self.assertEqual(retirada.desfecho, "cancelada")
            self.assertEqual(retirada.responsavel_usuario_id, None)  # "Comercial" -> CSM do cliente (vazio)
            self.assertEqual(s.get(Cliente, self.ids["300"]).flag, "")  # só a encerrada: cliente sem flag

        # Ficha continua vendo o histórico das encerradas.
        self.assertEqual(len(flags_sql.listar_do_cliente(self.ids["200"])), 1)
        self.assertEqual({q["cliente_id"] for q in flags_sql.listar_quadro() if q["aberta"]}, {self.ids["100"]})

    def test_responsavel_pelo_primeiro_nome_so_se_unico(self):
        with self.S() as s:
            s.add_all([
                Usuario(id="u-luiz2", usuario="lf", usuario_norm="lf", senha_hash="x", nome="Ana Paula"),
                Usuario(id="u-ana", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana", sobrenome="Modesto"),
            ])
            s.commit()
        lido = imp.ler_csv(self._csv([linha(responsible="Luiz Felipe Alves da Silva"), linha(id="2", responsible="Ana.")]))
        with self.S() as s:
            imp.ligar_clientes(s, lido["linhas"])
            nao = imp.ligar_responsaveis(s, lido["linhas"])
        self.assertEqual(lido["linhas"][0]["responsavel_id"], "u-luiz")  # "Luiz" é único
        self.assertEqual(lido["linhas"][1]["responsavel_id"], "u-bia")   # duas "Ana": fica o CSM
        self.assertEqual(nao, {"Ana.": 1})

    def test_sem_cliente_e_ativas_repetidas(self):
        lido = imp.ler_csv(self._csv([linha(clientKey="central:555", clientName="Ninguém"),
                                      linha(id="2"), linha(id="3", clientKey="ongoing:central:100")]))
        with self.S() as s:
            sem = imp.ligar_clientes(s, lido["linhas"])
        self.assertEqual([x["nome"] for x in sem], ["Ninguém"])
        [(cid, repetidas)] = imp.conferir_abertas(lido["linhas"])
        self.assertEqual((cid, len(repetidas)), (self.ids["100"], 2))

    def test_backup_grava_tudo_antes(self):
        flags_sql.abrir(self.ids["300"], "yellow", "flag velha", ("u-bia", "Bia"))
        with self.S() as s:
            caminho, qtd = imp.backup(s, pasta=self.pasta)
        self.assertTrue(os.path.exists(caminho))
        self.assertEqual(qtd["flags"], 1)
        self.assertEqual(qtd["flag_eventos"], 1)


if __name__ == "__main__":
    unittest.main()
