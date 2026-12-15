"""Empresa fora do CRM (2026-12-15): migração sem cliente aparece no
Controle e no Dashboard de Migração, com ações próprias (etapa, finalizar,
cancelar) — e a importação do histórico pela planilha."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app
import db_sql
from models import Base, Cliente, ClienteEvento, Migracao, MigracaoVeiculo, Usuario
from rotas.comum import _CACHE_API, _CACHE_API_LOCK
from scripts.migracoes_unicas import importar_migracoes_planilha as imp


class _Base(unittest.TestCase):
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
            s.commit()
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True


class ForaDoCrmRotasTest(_Base):
    def setUp(self):
        super().setUp()
        with self.SessionLocal() as s:
            m = Migracao(cliente_id=None, nome_empresa="Antiga Rastreadores", status="em_andamento",
                         etapa="analise", data_inicio="2026-01-10", plataforma_origem="Getrak")
            s.add(m)
            s.commit()
            self.mid = m.id

    def test_aparece_no_controle_e_no_dashboard(self):
        lista = self.client.get("/api/migracao/clientes").get_json()["clientes"]
        item = next(c for c in lista if c["migracao_id"] == self.mid)
        self.assertTrue(item["fora_crm"])
        self.assertEqual((item["nome"], item["cliente_id"]), ("Antiga Rastreadores", None))
        dash = self.client.get("/api/migracao/dashboard").get_json()
        self.assertEqual(dash["contagens"]["em_andamento"], 1)
        self.assertTrue(dash["grupos"]["em_andamento"][0]["fora_crm"])

    def test_mover_paralisar_e_cancelar(self):
        r = self.client.post(f"/api/migracoes/{self.mid}/etapa", json={"etapa": "paralisada"})
        self.assertEqual(r.status_code, 400)
        r = self.client.post(f"/api/migracoes/{self.mid}/etapa", json={"etapa": "paralisada", "motivo": "Sem acesso"})
        self.assertTrue(r.get_json()["mudou"])
        r = self.client.post(f"/api/migracoes/{self.mid}/cancelar", json={"motivo": "Desistiu"})
        self.assertEqual(r.get_json()["status"], "cancelada")
        with self.SessionLocal() as s:
            self.assertEqual(s.query(ClienteEvento).count(), 0)
        r = self.client.post(f"/api/migracoes/{self.mid}/etapa", json={"etapa": "analise"})
        self.assertEqual(r.status_code, 400)

    def test_finalizar(self):
        r = self.client.post(f"/api/migracoes/{self.mid}/finalizar",
                             json={"resultado": "concluida", "resumo": "Tudo certo", "data_fim": "2026-02-01"})
        self.assertEqual(r.get_json()["status"], "concluida")
        dash = self.client.get("/api/migracao/dashboard").get_json()
        self.assertEqual(dash["contagens"]["finalizadas"], 1)

    def test_rota_fora_crm_nao_mexe_em_migracao_de_cliente(self):
        with self.SessionLocal() as s:
            c = Cliente(idcentral="SSX_X", cliente="X")
            s.add(c)
            s.flush()
            m = Migracao(cliente_id=c.id, status="em_andamento")
            s.add(m)
            s.commit()
            mid = m.id
        r = self.client.post(f"/api/migracoes/{mid}/cancelar", json={})
        self.assertEqual(r.status_code, 404)


def _linha(**kw):
    base = {
        "IdCentral": "", "Empresa": "", "Status": "Em andamento", "Etapa": None,
        "Motivo da paralisação": None, "Data de início": "01/02/2026", "Data de fim": None,
        "Plataforma de origem": "Getrak", "Link da planilha": None, "Qtd. de placas": None,
        "Qtd. de clientes": None, "Resultado / resumo": None, "Pendências": None,
        "Motivo do cancelamento": None, "Responsável pelo encerramento": None, "Observações": None,
    }
    base.update(kw)
    return base


class ImportacaoPlanilhaTest(_Base):
    def setUp(self):
        super().setUp()
        with self.SessionLocal() as s:
            for idc, cod, nome in [
                ("SSX_ACATREM", "808", "ACATREM"),
                ("SSX_WALLHOME", "829", "WALL HOME"),
                ("SSX_DGS", "829", "MÁXIMA SERVIÇOS"),
                ("churn-planilha-7", None, "ALPHA TECNOLOGIA"),
                ("SSX_TREMIX", "908", "TREMIX"),
                ("SSX_DPS", None, "DPS Control"),
            ]:
                s.add(Cliente(idcentral=idc, codigo_idcentral=cod, cliente=nome))
            s.flush()
            ids = {c.cliente: c.id for c in s.query(Cliente)}
            tremix = Migracao(cliente_id=ids["TREMIX"], status="em_andamento")
            dps = Migracao(cliente_id=ids["DPS Control"], status="em_andamento")
            s.add_all([tremix, dps])
            s.flush()
            s.add(MigracaoVeiculo(migracao_id=tremix.id, cliente="T", veiculo="AAA1111", status="Migrado"))
            s.add(ClienteEvento(cliente_id=ids["TREMIX"], setor="Migração", titulo="Migração iniciada",
                                origem_tipo="migracao", origem_id=str(tremix.id)))
            s.commit()
            self.ids, self.tremix_id, self.dps_id = ids, tremix.id, dps.id

    def _plano(self, linhas):
        clientes, migs = imp._carregar_banco()
        return imp.planejar(list(enumerate(linhas, start=2)), clientes, migs)

    def test_vinculos_e_validacoes(self):
        plano = self._plano([
            _linha(IdCentral="808", Empresa="Acatrem", Status="Finalizada", **{"Data de fim": "27/2/25", "Data de início": "10/10/2024"}),
            _linha(IdCentral="829", Empresa="Wall Home", Status="Cancelado", **{"Data de fim": "3/9/24", "Data de início": "28/08/2024"}),
            _linha(IdCentral="-", Empresa="ALPHA TECNOLOGIA ", Status="Finalizada", **{"Data de fim": "01/03/2026"}),
            _linha(Empresa="Empresa Sumida", Status="Paralisado", **{"Motivo da paralisação": "Trocando chips"}),
            _linha(Empresa="Sem Fim", Status="Cancelado"),
            _linha(IdCentral="999", Empresa="Não Existe"),
            _linha(IdCentral="1079", Empresa="TECPAV", Status=None, **{"Data de início": None}),
        ])
        por_linha = {i["linha"]: i for i in plano["itens"]}
        self.assertEqual(por_linha[2]["cliente_id"], self.ids["ACATREM"])
        self.assertEqual(por_linha[2]["campos"]["data_fim"], "2025-02-27")
        self.assertEqual(por_linha[3]["cliente_id"], self.ids["WALL HOME"])
        self.assertEqual((por_linha[4]["cliente_id"], por_linha[4]["vinculo"]), (self.ids["ALPHA TECNOLOGIA"], "nome"))
        fora = por_linha[5]
        self.assertIsNone(fora["cliente_id"])
        self.assertEqual((fora["campos"]["etapa"], fora["campos"]["motivo_paralisacao"]), ("paralisada", "Trocando chips"))
        erros = "\n".join(plano["erros"])
        self.assertIn("linha 6 (Sem Fim): encerrada sem data de fim", erros)
        self.assertIn("IdCentral 999 não existe", erros)
        self.assertIn("sem status", erros)
        self.assertEqual([m["id"] for m in plano["apagar"]], [self.tremix_id])
        self.assertEqual([m["id"] for m in plano["manter"]], [self.dps_id])

    def test_duas_ativas_no_mesmo_cliente_e_erro(self):
        plano = self._plano([_linha(IdCentral="808", Empresa="Acatrem"), _linha(IdCentral="808", Empresa="Acatrem")])
        self.assertTrue(any("mais de uma migração ativa" in e for e in plano["erros"]))

    def test_aplicar_apaga_o_resto_mantem_dps_e_cria_timeline(self):
        plano = self._plano([
            _linha(IdCentral="908", Empresa="Tremix", Status="Finalizada",
                   **{"Data de início": "25/06/2026", "Data de fim": "13/10/26", "Resultado / resumo": "ok"}),
            _linha(Empresa="Empresa Sumida", Status="Em andamento"),
        ])
        self.assertEqual(plano["erros"], [])
        apagadas, criadas = imp.aplicar(plano)
        self.assertEqual((apagadas, criadas), (1, 2))
        with self.SessionLocal() as s:
            migs = s.query(Migracao).order_by(Migracao.id).all()
            self.assertEqual(len(migs), 3)
            self.assertIsNone(s.get(Migracao, self.tremix_id))
            self.assertIsNotNone(s.get(Migracao, self.dps_id))
            self.assertEqual(s.query(MigracaoVeiculo).count(), 0)
            tremix = next(m for m in migs if m.cliente_id == self.ids["TREMIX"])
            self.assertEqual((tremix.status, tremix.resultado, tremix.data_fim), ("concluida", "concluida", "2026-10-13"))
            eventos = s.query(ClienteEvento).filter(ClienteEvento.cliente_id == self.ids["TREMIX"]).all()
            self.assertEqual(sorted((e.titulo, e.data) for e in eventos),
                             [("Migração finalizada", "2026-10-13"), ("Migração iniciada", "2026-06-25")])
            fora = next(m for m in migs if m.cliente_id is None)
            self.assertEqual((fora.nome_empresa, fora.status), ("Empresa Sumida", "em_andamento"))


if __name__ == "__main__":
    unittest.main()
