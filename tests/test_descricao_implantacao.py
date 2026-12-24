"""Descrição da implantação (resumo do kickoff, aba Implantação da Ficha):
texto igual não registra nada, texto alterado guarda o anterior na auditoria,
e o PUT e /api/ficha devolvem quem mudou por último e o dia em Brasília."""
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import cliente_documentos_sql
import credenciais_sql
import db_sql
from models import Base, Cliente, HistoricoCliente, LogAuditoria, LogAuditoriaMudanca, Usuario


class DescricaoImplantacaoTest(unittest.TestCase):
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
            s.add(Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana",
                          nome_responsavel="Ana Souza"))
            a = Cliente(idcentral="c1", cliente="Cliente A", descricao_implantacao="Frota leve")
            b = Cliente(idcentral="c2", cliente="Cliente B")
            s.add_all([a, b])
            s.commit()
            self.cli, self.outro = a.id, b.id
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "ana"
            s["app_usuario_perfil"] = "analista"

    def _salvar(self, texto):
        r = self.client.put(f"/api/clientes/{self.cli}/descricao-implantacao", json={"descricao_implantacao": texto})
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()

    def _ficha(self, idcentral="c1"):
        with patch.object(credenciais_sql, "obter_credencial_cliente", return_value=None), \
             patch.object(cliente_documentos_sql, "listar_metadados", return_value=[]):
            return self.client.get(f"/api/ficha/{idcentral}").get_json()["implantacao"]

    def _historico(self, cliente_id, autor, quando):
        with self.S() as s:
            s.add(HistoricoCliente(cliente_id=str(cliente_id), tipo="auditoria", autor_nome=autor, criado_em=quando,
                                   titulo="Descrição da implantação atualizada"))
            s.commit()

    def test_texto_igual_nao_grava_nem_registra(self):
        d = self._salvar("  Frota leve\n")
        self.assertEqual(d["descricao_implantacao"], "Frota leve")
        self.assertEqual((d["descricao_implantacao_por"], d["descricao_implantacao_em"]), ("", ""))
        with self.S() as s:
            self.assertEqual(s.query(LogAuditoria).count(), 0)
            self.assertEqual(s.query(HistoricoCliente).count(), 0)

    def test_texto_alterado_guarda_o_anterior_so_na_auditoria(self):
        d = self._salvar("Frota pesada\n\n- Reduzir custo")
        self.assertEqual(d["descricao_implantacao"], "Frota pesada\n\n- Reduzir custo")
        # Nome do cadastro, não o login que fica no histórico.
        self.assertEqual(d["descricao_implantacao_por"], "Ana Souza")
        self.assertRegex(d["descricao_implantacao_em"], r"^\d{4}-\d{2}-\d{2}$")
        with self.S() as s:
            m = s.query(LogAuditoriaMudanca).one()
            self.assertEqual((m.campo, m.valor_de, m.valor_para),
                             ("descricao_implantacao", "Frota leve", "Frota pesada\n\n- Reduzir custo"))
            h = s.query(HistoricoCliente).one()
            self.assertEqual((h.cliente_id, h.descricao), (str(self.cli), ""))
            self.assertEqual(s.get(Cliente, self.cli).descricao_implantacao, "Frota pesada\n\n- Reduzir custo")

    def test_ficha_traz_o_ultimo_autor_e_o_dia_em_brasilia(self):
        self._historico(self.cli, "Bia", datetime(2026, 12, 10, 15, 0, tzinfo=timezone.utc))
        # 01:30 UTC do dia 21 ainda é dia 20 em Brasília.
        self._historico(self.cli, "Caio", datetime(2026, 12, 21, 1, 30, tzinfo=timezone.utc))
        self._historico(self.outro, "Duda", datetime(2026, 12, 22, 15, 0, tzinfo=timezone.utc))
        f = self._ficha()
        self.assertEqual((f["descricao_implantacao_por"], f["descricao_implantacao_em"]), ("Caio", "2026-12-20"))

    def test_ficha_sem_registro_vem_sem_autor_nem_data(self):
        f = self._ficha()
        self.assertEqual(f["descricao_implantacao"], "Frota leve")
        self.assertEqual((f["descricao_implantacao_por"], f["descricao_implantacao_em"]), ("", ""))


if __name__ == "__main__":
    unittest.main()
