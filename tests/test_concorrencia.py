"""Ajustes para o gunicorn gthread (várias threads num processo) —
2026-12-09: cliente Google por thread, foto semanal de contatos sem erro na
corrida, limpeza por tempo dos Conversores, prévia do sync e conversão KML no
banco (uploads_temporarios). Rodar sempre com DATABASE_URL=sqlite explícito."""
import datetime
import shutil
import tempfile
import threading
import unittest
from unittest.mock import MagicMock, patch

from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

import db_sql
from models import Base
from tests.test_jobs_sql import _importar_app


class ClienteGooglePorThreadTest(unittest.TestCase):
    def test_um_cliente_por_thread_e_reaproveitado_na_mesma(self):
        import planilha_migracao
        with patch.object(planilha_migracao, "_criar_credenciais", return_value="cred"), \
                patch.object(planilha_migracao, "build", side_effect=lambda *a, **k: object()):
            resultados = {}

            def pegar(nome):
                resultados[nome] = (planilha_migracao._servico_sheets(), planilha_migracao._servico_sheets(),
                                    planilha_migracao._servico_drive())

            threads = [threading.Thread(target=pegar, args=(n,)) for n in ("a", "b")]
            for t in threads:
                t.start()
            for t in threads:
                t.join()
        a, b = resultados["a"], resultados["b"]
        self.assertIs(a[0], a[1])           # mesma thread -> mesmo cliente
        self.assertIsNot(a[0], b[0])        # threads diferentes -> clientes diferentes
        self.assertIsNot(a[0], a[2])        # sheets e drive separados


class _ComBanco(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        _importar_app()
        cls.pasta = tempfile.mkdtemp()
        cls.engine = create_engine(f"sqlite:///{cls.pasta}/c.db", future=True)
        Base.metadata.create_all(cls.engine)

    @classmethod
    def tearDownClass(cls):
        cls.engine.dispose()
        shutil.rmtree(cls.pasta, ignore_errors=True)

    def setUp(self):
        p = patch.object(db_sql, "SessionLocal", sessionmaker(bind=self.engine, future=True, expire_on_commit=False))
        p.start()
        self.addCleanup(p.stop)


class FotoSemanalCorridaTest(_ComBanco):
    def test_integrity_error_vira_semana_ja_gravada(self):
        import contatos_sql
        contatos_sql._semana_fechada_verificada = None
        erro = IntegrityError("INSERT", {}, Exception("UNIQUE"))
        with patch.object(contatos_sql, "_gravar_foto_semana", side_effect=erro) as gravar:
            self.assertIsNone(contatos_sql.fechar_semanas_pendentes(datetime.date(2026, 12, 9)))
            self.assertIsNone(contatos_sql.fechar_semanas_pendentes(datetime.date(2026, 12, 9)))
        self.assertEqual(gravar.call_count, 1)  # marcou a semana como verificada
        contatos_sql._semana_fechada_verificada = None


class UploadsConversorTest(unittest.TestCase):
    def test_limpa_parados_ha_3h_ao_guardar_novo(self):
        from rotas.conversores import estado
        uploads = estado.UploadsConversor()
        with patch.object(estado.time, "monotonic", return_value=1000.0):
            uploads["velho"] = {"registros": []}
            uploads["usado"] = {"registros": []}
        with patch.object(estado.time, "monotonic", return_value=1000.0 + 2 * 3600):
            uploads.get("usado")                      # uso renova o horário
        with patch.object(estado.time, "monotonic", return_value=1000.0 + 3 * 3600 + 1):
            uploads["novo"] = {"registros": []}       # upload novo dispara a limpeza
        self.assertEqual(set(uploads), {"usado", "novo"})

    def test_os_7_conversores_usam_a_limpeza(self):
        import importlib
        from rotas.conversores.estado import UploadsConversor
        for nome in ("areas", "clientes", "colaboradores", "rastreadores", "simcards", "uo", "veiculos"):
            modulo = importlib.import_module(f"rotas.conversores.{nome}")
            self.assertIsInstance(getattr(modulo, f"CONVERSOR_{nome.upper()}_UPLOADS"), UploadsConversor, nome)


class _ComCliente(_ComBanco):
    def setUp(self):
        super().setUp()
        self.client = _importar_app().app.test_client()
        self._logar("u1")

    def _logar(self, usuario_id, perfil="adm"):
        with self.client.session_transaction() as sessao:
            sessao["app_ok"] = True
            sessao["app_usuario_perfil"] = perfil
            sessao["app_usuario_id"] = usuario_id


class SyncPlanilhaNoBancoTest(_ComCliente):
    def test_previa_vai_ao_banco_e_e_uso_unico(self):
        import rotas.ferramentas as f
        item = {"idcentral": "1", "acao": "criar", "linha_raw": {},
                "novo": {"data_entrada": datetime.date(2026, 1, 2), "_ausentes": {"cidade"}}}
        relatorio = {"itens": [item], "financeiro": [{"codigo": "1"}], "sem_idcentral": [],
                     "total_linhas": 1, "resumo": {}}
        with patch.object(f, "_montar_relatorio_sync_planilha", return_value=relatorio):
            previa = self.client.get("/api/clientes/sync-planilha/preview").json
        self.assertNotIn("novo", previa["itens"][0])
        sync_id = previa["sync_id"]

        self._logar("outro")  # outro usuário não aplica a prévia de u1
        self.assertEqual(self.client.post("/api/clientes/sync-planilha/aplicar", json={"sync_id": sync_id}).status_code, 400)
        self._logar("u1")
        with patch.object(f, "_aplicar_itens_sync_planilha", return_value=(1, 0, 0)) as aplicar, \
                patch.object(f, "_registrar_financeiro_do_sync", return_value=[]) as fin, \
                patch.object(f.health_sql, "recalcular_em_segundo_plano"):
            r = self.client.post("/api/clientes/sync-planilha/aplicar", json={"sync_id": sync_id})
        self.assertEqual(r.json, {"ok": True, "criados": 1, "atualizados": 0, "ignorados": 0})
        self.assertEqual(aplicar.call_args.args[0], [item])  # set/date sobrevivem
        self.assertEqual(fin.call_args.args[0], [{"codigo": "1"}])
        # uso único
        self.assertEqual(self.client.post("/api/clientes/sync-planilha/aplicar", json={"sync_id": sync_id}).status_code, 400)


KML = b"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
<Placemark><name>Patio</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
-46.6,-23.5,0 -46.5,-23.5,0 -46.5,-23.4,0 -46.6,-23.5,0
</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
</Document></kml>"""


class KmlNoBancoTest(_ComCliente):
    def test_conversao_no_banco_e_download_repetivel(self):
        import io
        r = self.client.post("/api/conversor/converter", data={"arquivo": (io.BytesIO(KML), "patio.kml"), "tipo": "areas",
                                                              "categoria": "CAT", "grupo": "GRP"})
        self.assertTrue(r.json["ok"], r.json)
        conv_id = r.json["conv_id"]
        for formato in ("kml", "csv", "kml"):  # pode baixar mais de uma vez
            d = self.client.get(f"/api/conversor/download/{conv_id}/{formato}/1")
            self.assertEqual(d.status_code, 200, formato)
            self.assertIn("patio_SSX_areas", d.headers["Content-Disposition"])
        self._logar("outro")
        self.assertEqual(self.client.get(f"/api/conversor/download/{conv_id}/kml/1").status_code, 404)


if __name__ == "__main__":
    unittest.main()
