"""Responsável pela migração (2026-12-15): quem opera a migração, separado do
CSM do cliente. Editado nas Configurações de Migração e mostrado no Controle."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app
import db_sql
from rotas.comum import _CACHE_API, _CACHE_API_LOCK
from models import Base, Cliente, Migracao, Usuario


class ResponsavelMigracaoTest(unittest.TestCase):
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
            c = Cliente(idcentral="10", cliente="Alfa", csm_nome="Bia")
            s.add(c)
            s.flush()
            self.cliente_id = c.id
            m = Migracao(cliente_id=c.id, status="em_andamento", etapa="analise", data_inicio="2026-12-01")
            fora = Migracao(cliente_id=None, nome_empresa="Antiga", status="em_andamento", etapa="analise",
                            responsavel_operacional="Duda")
            s.add_all([m, fora])
            s.commit()
            self.migracao_id = m.id
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True

    def _listar(self):
        with _CACHE_API_LOCK:
            _CACHE_API.clear()
        return {c["nome"]: c for c in self.client.get("/api/migracao/clientes").get_json()["clientes"]}

    def test_salva_e_aparece_no_controle(self):
        self.assertEqual(self._listar()["Alfa"]["responsavel_operacional"], "")
        r = self.client.put(f"/api/clientes/{self.cliente_id}/migracoes/{self.migracao_id}",
                            json={"responsavel_operacional": " João ", "plataforma_origem": "Omnilink"})
        self.assertTrue(r.get_json()["ok"])
        self.assertEqual(r.get_json()["dados"]["responsavel_operacional"], "João")
        lista = self._listar()
        self.assertEqual(lista["Alfa"]["responsavel_operacional"], "João")
        self.assertEqual(lista["Alfa"]["cs"], "Bia")  # o CSM continua separado
        self.assertEqual(lista["Antiga"]["responsavel_operacional"], "Duda")  # fora do CRM também

    def test_salvar_sem_o_campo_nao_apaga(self):
        self.client.put(f"/api/clientes/{self.cliente_id}/migracoes/{self.migracao_id}",
                        json={"responsavel_operacional": "Duda"})
        self.client.put(f"/api/clientes/{self.cliente_id}/migracoes/{self.migracao_id}",
                        json={"plataforma_origem": "Sascar"})
        self.assertEqual(self._listar()["Alfa"]["responsavel_operacional"], "Duda")


if __name__ == "__main__":
    unittest.main()
