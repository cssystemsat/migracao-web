"""Kanban de Migração (2026-12-14): colunas novas, movimentação manual pelo
POST .../etapa, motivo obrigatório na Paralisada, acontecimentos de Migração
na Timeline e os dados do card (tempo na etapa, placas migradas/total)."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import migracao_etapas
from models import Base, Cliente, ClienteEvento, Migracao, MigracaoVeiculo, Usuario


class MigracaoKanbanTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with self.SessionLocal() as s:
            s.add(Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"))
            s.add(Cliente(idcentral="900", cliente="Transportes X", csm_nome="Bia"))
            s.commit()
            self.cid = s.query(Cliente).one().id
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True
        r = self.client.post(f"/api/clientes/{self.cid}/migracoes", json={})
        self.mid = r.get_json()["migracao"]["id"]
        self.url = f"/api/clientes/{self.cid}/migracoes/{self.mid}"

    def _eventos(self):
        with self.SessionLocal() as s:
            return [(e.setor, e.tag, e.titulo, e.descricao)
                    for e in s.query(ClienteEvento).order_by(ClienteEvento.id).all()]

    def _migracao(self):
        with self.SessionLocal() as s:
            return s.get(Migracao, self.mid)

    def test_iniciar_registra_na_timeline_e_marca_etapa_desde(self):
        self.assertEqual(self._eventos()[0][:3], ("Migração", "Migração", "Migração iniciada"))
        self.assertIsNotNone(self._migracao().etapa_desde)

    def test_mover_etapa_registra_e_zera_relogio(self):
        r = self.client.post(f"{self.url}/etapa", json={"etapa": "aguardando_comandos"})
        self.assertTrue(r.get_json()["mudou"])
        m = self._migracao()
        self.assertEqual(m.etapa, "aguardando_comandos")
        ultimo = self._eventos()[-1]
        self.assertEqual(ultimo[:3], ("Migração", "Migração", "Migração: Aguardando envio de Comandos"))
        self.assertIn("Análise / Coleta de Dados", ultimo[3])

    def test_mesma_etapa_nao_gera_evento(self):
        antes = len(self._eventos())
        r = self.client.post(f"{self.url}/etapa", json={"etapa": "analise"})
        self.assertFalse(r.get_json()["mudou"])
        self.assertEqual(len(self._eventos()), antes)

    def test_paralisada_exige_motivo_e_retomar_limpa(self):
        r = self.client.post(f"{self.url}/etapa", json={"etapa": "paralisada"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self._migracao().etapa, "analise")

        r = self.client.post(f"{self.url}/etapa", json={"etapa": "paralisada", "motivo": "Cliente pediu pausa"})
        self.assertEqual(r.status_code, 200)
        m = self._migracao()
        self.assertEqual((m.etapa, m.motivo_paralisacao), ("paralisada", "Cliente pediu pausa"))
        titulo, descricao = self._eventos()[-1][2:]
        self.assertEqual(titulo, "Migração paralisada")
        self.assertIn("Cliente pediu pausa", descricao)

        self.client.post(f"{self.url}/etapa", json={"etapa": "comando_enviado"})
        m = self._migracao()
        self.assertEqual((m.etapa, m.motivo_paralisacao), ("comando_enviado", ""))
        titulo, descricao = self._eventos()[-1][2:]
        self.assertEqual(titulo, "Migração retomada: Comando enviado")
        self.assertIn("Cliente pediu pausa", descricao)

    def test_etapa_invalida_e_migracao_encerrada(self):
        self.assertEqual(self.client.post(f"{self.url}/etapa", json={"etapa": "concluido"}).status_code, 400)
        self.client.post(f"{self.url}/cancelar", json={"motivo": "desistiu"})
        self.assertEqual(self._eventos()[-1][2:], ("Migração cancelada", "Motivo: desistiu"))
        self.assertEqual(self.client.post(f"{self.url}/etapa", json={"etapa": "conferencia"}).status_code, 400)

    def test_put_nao_muda_mais_a_etapa(self):
        self.client.put(self.url, json={"etapa": "conferencia", "plataforma_origem": "iTrack"})
        m = self._migracao()
        self.assertEqual((m.etapa, m.plataforma_origem), ("analise", "iTrack"))

    def test_finalizar_registra_resultado(self):
        self.client.post(f"{self.url}/finalizar", json={"resultado": "concluida", "resumo": "Tudo migrado"})
        titulo, descricao = self._eventos()[-1][2:]
        self.assertEqual(titulo, "Migração finalizada")
        self.assertIn("Concluída", descricao)
        self.assertIn("Tudo migrado", descricao)

    def test_lista_traz_dados_do_card_e_le_etapa_antiga(self):
        with self.SessionLocal() as s:
            m = s.get(Migracao, self.mid)
            m.etapa = "comandos"  # etapa de antes de 2026-12-14
            for i, status in enumerate(["Migrado", "Migrado", "Enviado", "Aguardando", "Cancelado", "Sem rastreador"]):
                s.add(MigracaoVeiculo(migracao_id=self.mid, cliente="X", veiculo=f"P{i}",
                                      id_equipamento="" if status == "Sem rastreador" else f"E{i}", status=status))
            s.commit()
        item = self.client.get("/api/migracao/clientes").get_json()["clientes"][0]
        self.assertEqual(item["etapa"], "comando_enviado")
        self.assertEqual((item["placas_migradas"], item["placas_total"]), (2, 4))
        self.assertEqual(item["cs"], "Bia")
        self.assertTrue(item["etapa_desde"])

    def test_etapa_atual_e_rotulos(self):
        self.assertEqual(migracao_etapas.etapa_atual("importacao"), "aguardando_comandos")
        self.assertEqual(migracao_etapas.etapa_atual("concluido"), "conferencia")
        self.assertEqual(migracao_etapas.etapa_atual(""), "analise")
        self.assertEqual(migracao_etapas.rotulo_etapa("comandos"), "Envio de Comandos")


if __name__ == "__main__":
    unittest.main()
