"""Diagnóstico de Implantação: nota só com as 6 respostas, respostas anteriores
na auditoria, resumo curto no Histórico da Ficha e nada gravado sem mudança."""
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import diagnostico_sql
from diagnostico_sql import CAMPOS
from models import Base, Cliente, ClienteDiagnosticoProntidao, HistoricoCliente, LogAuditoria, LogAuditoriaMudanca


def _valores(*respostas):
    return dict(zip(CAMPOS, list(respostas) + [None] * (len(CAMPOS) - len(respostas))))


class NotaTest(unittest.TestCase):
    def _conferir(self, valores, classificacao, nota):
        self.assertEqual((diagnostico_sql._classificar(valores), diagnostico_sql._nota(valores)), (classificacao, nota))

    def test_sem_as_6_respostas_nao_ha_nota(self):
        self._conferir(_valores(), "nao_avaliado", None)
        self._conferir(_valores(True), "incompleto", None)
        self._conferir(_valores(False), "incompleto", None)
        self._conferir(_valores(True, True, False, True, True), "incompleto", None)

    def test_com_as_6_a_conta_continua_a_mesma(self):
        self._conferir(_valores(*[True] * 6), "pronto", 10.0)
        self._conferir(_valores(*[False] * 6), "nao_preparado", 0.0)
        self._conferir(_valores(True, True, True, True, False, False), "parcial", 6.7)


class RotaDiagnosticoTest(unittest.TestCase):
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
            c = Cliente(idcentral="c1", cliente="Cliente A")
            s.add(c)
            s.commit()
            self.cli = c.id
        self.client = app.app.test_client()
        self._entrar("analista", "Ana Souza")

    def _entrar(self, perfil, nome):
        with self.client.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id="u1", app_usuario_nome="ana", app_usuario_responsavel=nome,
                     app_usuario_perfil=perfil)

    @property
    def url(self):
        return f"/api/clientes/{self.cli}/diagnostico-prontidao"

    def _salvar(self, **dados):
        r = self.client.put(self.url, json=dados)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["diagnostico"]

    def _registros(self):
        with self.S() as s:
            return (s.query(LogAuditoria).count(),
                    [h.descricao for h in s.query(HistoricoCliente).order_by(HistoricoCliente.id)])

    def test_respostas_alteradas_vao_para_a_auditoria_e_o_historico(self):
        self._salvar(possui_equipamentos=True, possui_chips=False, observacoes="Texto antigo")
        d = self._salvar(possui_equipamentos=None, possui_chips=True, possui_operacao_definida=None,
                         observacoes="Texto novo")
        self.assertEqual((d["classificacao"], d["nota"], d["atualizado_por"]), ("incompleto", None, "Ana Souza"))
        with self.S() as s:
            ultimo = s.query(LogAuditoria).order_by(LogAuditoria.id.desc()).first()
            self.assertEqual(
                [(m.campo, m.rotulo, m.valor_de, m.valor_para) for m in
                 s.query(LogAuditoriaMudanca).filter_by(log_auditoria_id=ultimo.id).order_by(LogAuditoriaMudanca.id)],
                [("possui_equipamentos", "Equipamentos", "Sim", "Não avaliado"),
                 ("possui_chips", "Chips", "Não", "Sim"),
                 ("observacoes", "Observações", "Texto antigo", "Texto novo")])
        self.assertEqual(self._registros()[1], [
            "Equipamentos: Não avaliado → Sim; Chips: Não avaliado → Não",
            "Equipamentos: Sim → Não avaliado; Chips: Não → Sim",
        ])

    def test_so_observacoes_nao_leva_texto_ao_historico(self):
        self._salvar(observacoes="Segredo")
        self.assertEqual(self._registros(), (1, [""]))

    def test_nada_mudou_nao_grava_nem_registra(self):
        self._salvar(**{c: None for c in CAMPOS}, observacoes="  ")
        with self.S() as s:
            self.assertEqual(s.query(ClienteDiagnosticoProntidao).count(), 0)
        antes = self._salvar(possui_chips=True, observacoes="ok")
        self._entrar("analista", "Bia")
        self.assertEqual(self._salvar(possui_chips=True, observacoes=" ok "), antes)
        self.assertEqual(self._registros()[0], 1)

    def test_data_sai_com_fuso_utc(self):
        self._salvar(possui_chips=True)
        with self.S() as s:
            s.get(ClienteDiagnosticoProntidao, self.cli).atualizado_em = datetime(2026, 12, 21, 1, 30, tzinfo=timezone.utc)
            s.commit()
        d = self.client.get(self.url).get_json()["diagnostico"]
        self.assertEqual(d["atualizado_em"], "2026-12-21T01:30:00+00:00")

    def test_visualizacao_nao_salva(self):
        self._entrar("visualizacao", "Vera")
        self.assertEqual(self.client.put(self.url, json={"possui_chips": True}).status_code, 403)
        self.assertEqual(self._registros()[0], 0)


if __name__ == "__main__":
    unittest.main()
