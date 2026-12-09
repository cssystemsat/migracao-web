"""Jobs longos e uploads temporários no banco (jobs_sql.py, uploads_sql.py,
2026-12-09): progresso em lote, logs limitados (erros + últimas 500 comuns),
"interrompido" depois de 2 min sem sinal de vida, heartbeat, exceção na
thread vira "erro", uploads de uso único por usuário com validade de 1h,
rotas de status no formato antigo com ?logs_desde, e a migração.

Os testes de banco rodam no SQLite e, se TESTE_POSTGRES_URL estiver definida
(um Postgres descartável — as tabelas jobs/uploads_temporarios são criadas e
apagadas lá), também no Postgres, onde o append de logs é `logs || novos`.
"""
import importlib.util
import io
import os
import pathlib
import shutil
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import openpyxl
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import db_sql
import jobs_sql
import uploads_sql
from models import Base, Job, UploadTemporario

CAMINHO_MIGRACAO = (pathlib.Path(__file__).resolve().parent.parent / "migrations" / "versions"
                    / "c7e2a9f4d1b8_cria_jobs_e_uploads_temporarios.py")


def _carregar_migracao():
    spec = importlib.util.spec_from_file_location("mig_jobs", CAMINHO_MIGRACAO)
    mig = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mig)
    return mig


def _rodar_migracao(engine, sentido):
    mig = _carregar_migracao()
    with engine.begin() as con:
        with patch.object(mig, "op", Operations(MigrationContext.configure(con))):
            getattr(mig, sentido)()


class _BancoJobs:
    """Mixin: as subclasses definem criar_engine() e as tabelas."""

    def setUp(self):
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        p.start()
        self.addCleanup(p.stop)
        with self.engine.begin() as con:
            con.execute(sa.text("DELETE FROM jobs"))
            con.execute(sa.text("DELETE FROM uploads_temporarios"))

    def _envelhecer(self, job_id, segundos):
        with db_sql.obter_sessao() as s:
            job = s.get(Job, job_id)
            job.atualizado_em = datetime.now(timezone.utc) - timedelta(seconds=segundos)

    # --- jobs ---

    def test_fluxo_completo_e_formato_do_status(self):
        job_id = jobs_sql.criar_job("deletar_veiculos", 3, "u1")
        progresso = jobs_sql.ProgressoJob(job_id, intervalo=999, lote=999)
        progresso.registrar(1, True, "Linha 1: ok")
        progresso.registrar(2, False, "Erro linha 2")
        progresso.registrar(3, True, "Linha 3: ok")
        self.assertEqual(jobs_sql.buscar(job_id)["atual"], 0)  # ainda não gravou (lote/intervalo)
        progresso.finalizar({"saldo": 42})

        job = jobs_sql.buscar(job_id)
        status = jobs_sql.montar_status(job)
        self.assertEqual(status["status"], "concluido")
        self.assertEqual((status["atual"], status["total"], status["sucessos"], status["erros"]), (3, 3, 2, 1))
        self.assertEqual(status["logs"], ["Linha 1: ok", "Erro linha 2", "Linha 3: ok"])
        self.assertEqual(status["logs_total"], 3)
        self.assertEqual(status["saldo"], 42)
        self.assertNotIn("erro", status)
        self.assertEqual(job["usuario_id"], "u1")
        self.assertIsNotNone(job["concluido_em"])

    def test_grava_a_cada_lote(self):
        job_id = jobs_sql.criar_job("import", 50)
        progresso = jobs_sql.ProgressoJob(job_id, intervalo=999, lote=20)
        for i in range(1, 46):
            progresso.registrar(i, True)
        self.assertEqual(jobs_sql.buscar(job_id)["atual"], 40)
        progresso.finalizar()
        self.assertEqual(jobs_sql.buscar(job_id)["atual"], 45)

    def test_append_preserva_ordem_entre_gravacoes(self):
        job_id = jobs_sql.criar_job("import", 0)
        progresso = jobs_sql.ProgressoJob(job_id, intervalo=999, lote=2)
        for i in range(1, 8):
            progresso.registrar(i, i % 3 != 0, f"m{i}")
        progresso.finalizar()
        status = jobs_sql.montar_status(jobs_sql.buscar(job_id))
        self.assertEqual(status["logs"], [f"m{i}" for i in range(1, 8)])

    def test_logs_desde_devolve_so_os_novos(self):
        job_id = jobs_sql.criar_job("import", 0)
        progresso = jobs_sql.ProgressoJob(job_id)
        for i in range(5):
            progresso.log(f"m{i}")
        progresso.gravar()
        job = jobs_sql.buscar(job_id)
        self.assertEqual(jobs_sql.montar_status(job, 3)["logs"], ["m3", "m4"])
        self.assertEqual(jobs_sql.montar_status(job, 3)["logs_total"], 5)
        self.assertEqual(jobs_sql.montar_status(job, 5)["logs"], [])
        self.assertEqual(len(jobs_sql.montar_status(job)["logs"]), 5)

    def test_limita_logs_a_erros_mais_ultimas_comuns(self):
        job_id = jobs_sql.criar_job("comando_massa", 0)
        progresso = jobs_sql.ProgressoJob(job_id, intervalo=999, lote=37)
        esperado = []
        for i in range(1, 1501):
            sucesso = i % 100 != 0
            progresso.registrar(i, sucesso, f"{'ok' if sucesso else 'ERRO'} {i}")
            esperado.append({"i": i - 1, "m": f"{'ok' if sucesso else 'ERRO'} {i}", **({} if sucesso else {"e": True})})
        progresso.finalizar()

        logs = jobs_sql.buscar(job_id)["logs"]
        comuns = [e for e in logs if not e.get("e")]
        erros = [e for e in logs if e.get("e")]
        self.assertEqual(len(erros), 15)  # todos os erros ficam, inclusive os antigos
        self.assertLessEqual(len(comuns), jobs_sql.LIMITE_LOGS_COMUNS + jobs_sql.FOLGA_COMPACTACAO)
        self.assertGreaterEqual(len(comuns), jobs_sql.LIMITE_LOGS_COMUNS)
        self.assertEqual(comuns[-1]["m"], "ok 1499")  # as mais recentes ficam (1500 é erro)
        self.assertEqual([e["i"] for e in logs], sorted(e["i"] for e in logs))  # ordem original
        # Mesmo resultado da regra em Python (no Postgres, o SQL faz a compactação):
        self.assertEqual(logs, jobs_sql.compactar_logs(esperado, len(comuns)))
        self.assertEqual(jobs_sql.montar_status(jobs_sql.buscar(job_id))["logs_total"], 1500)

    def test_sem_sinal_de_vida_vira_interrompido_e_preserva_logs(self):
        job_id = jobs_sql.criar_job("deletar_veiculos", 10)
        progresso = jobs_sql.ProgressoJob(job_id, intervalo=999, lote=1)
        progresso.registrar(1, True, "Linha 1: código A excluído.")
        progresso.registrar(2, False, "Erro linha 2")
        self._envelhecer(job_id, 119)
        self.assertEqual(jobs_sql.buscar(job_id)["status"], "rodando")

        self._envelhecer(job_id, 121)
        status = jobs_sql.montar_status(jobs_sql.buscar(job_id))
        self.assertEqual(status["status"], "interrompido")
        self.assertEqual(status["erro"], jobs_sql.MENSAGEM_INTERROMPIDO)
        self.assertEqual(status["logs"], ["Linha 1: código A excluído.", "Erro linha 2"])
        self.assertEqual(status["atual"], 2)

        # A thread (se ainda viva) não desfaz o "interrompido": para.
        self.assertFalse(jobs_sql.atualizar_progresso(job_id, 3, 2, 1, []))
        with self.assertRaises(jobs_sql.JobEncerrado):
            progresso.registrar(3, True, "Linha 3")
        self.assertFalse(jobs_sql.concluir(job_id))
        self.assertEqual(jobs_sql.buscar(job_id)["status"], "interrompido")

    def test_prazo_do_interrompido_e_configuravel(self):
        job_id = jobs_sql.criar_job("import", 1)
        self._envelhecer(job_id, 10)
        with patch.object(jobs_sql, "INTERROMPIDO_APOS", timedelta(seconds=5)):
            self.assertEqual(jobs_sql.buscar(job_id)["status"], "interrompido")

    def test_heartbeat_mantem_vivo(self):
        job_id = jobs_sql.criar_job("verificar_comunicacao_ssx")
        self._envelhecer(job_id, 500)
        jobs_sql.heartbeat(job_id)
        self.assertEqual(jobs_sql.buscar(job_id)["status"], "rodando")

    def test_buscar_confere_tipo(self):
        job_id = jobs_sql.criar_job("import", 1)
        self.assertIsNone(jobs_sql.buscar(job_id, tipo="deletar_veiculos"))
        self.assertIsNotNone(jobs_sql.buscar(job_id, tipo="import"))
        self.assertIsNone(jobs_sql.buscar("nao-existe"))

    def test_rodando_do_tipo_ignora_os_sem_sinal_de_vida(self):
        antigo = jobs_sql.criar_job("importacao_urs")
        self._envelhecer(antigo, 600)
        self.assertIsNone(jobs_sql.rodando_do_tipo("importacao_urs"))
        self.assertEqual(jobs_sql.buscar(antigo)["status"], "interrompido")
        novo = jobs_sql.criar_job("importacao_urs")
        self.assertEqual(jobs_sql.rodando_do_tipo("importacao_urs"), novo)

    def test_falhar(self):
        job_id = jobs_sql.criar_job("import", 1)
        jobs_sql.falhar(job_id, "Falha ao consultar a SSX: timeout")
        status = jobs_sql.montar_status(jobs_sql.buscar(job_id))
        self.assertEqual((status["status"], status["erro"]), ("erro", "Falha ao consultar a SSX: timeout"))

    def test_limpar_antigos(self):
        velho = jobs_sql.criar_job("import", 1)
        recente = jobs_sql.criar_job("import", 1)
        with db_sql.obter_sessao() as s:
            s.get(Job, velho).criado_em = datetime.now(timezone.utc) - timedelta(days=31)
        self.assertEqual(jobs_sql.limpar_antigos(), 1)
        self.assertIsNone(jobs_sql.buscar(velho))
        self.assertIsNotNone(jobs_sql.buscar(recente))

    def test_thread_excecao_vira_erro_e_heartbeat_roda(self):
        job_id = jobs_sql.criar_job("import", 1)
        liberar = threading.Event()

        def func(jid, valor):
            self.assertEqual((jid, valor), (job_id, "x"))
            liberar.wait(2)
            raise RuntimeError("quebrou")

        with patch.object(jobs_sql, "HEARTBEAT_SEGUNDOS", 0.05), \
                patch.object(jobs_sql, "heartbeat", wraps=jobs_sql.heartbeat) as hb:
            thread = jobs_sql.iniciar_job_em_thread(job_id, func, "x")
            time.sleep(0.3)
            liberar.set()
            thread.join(5)
            batidas = hb.call_count
            time.sleep(0.2)
            self.assertGreater(batidas, 0)
            self.assertEqual(hb.call_count, batidas)  # heartbeat parou junto com a função
        job = jobs_sql.buscar(job_id)
        self.assertEqual(job["status"], "erro")
        self.assertIn("quebrou", job["erro"])

    def test_thread_que_encontra_job_interrompido_para_em_silencio(self):
        job_id = jobs_sql.criar_job("import", 5)
        self._envelhecer(job_id, 500)
        jobs_sql.buscar(job_id)  # marca interrompido

        def func(jid):
            jobs_sql.ProgressoJob(jid, lote=1).registrar(1, True, "x")

        jobs_sql.iniciar_job_em_thread(job_id, func).join(5)
        job = jobs_sql.buscar(job_id)
        self.assertEqual(job["status"], "interrompido")
        self.assertEqual(job["logs"], [])

    # --- uploads ---

    def test_upload_consumido_uma_vez_e_so_pelo_dono(self):
        file_id = uploads_sql.guardar("deletar_veiculos", "u1", dados=["A", "B"])
        self.assertIsNone(uploads_sql.consumir(file_id, "deletar_veiculos", "u2"))
        self.assertIsNone(uploads_sql.consumir(file_id, "associar_rastreadores", "u1"))
        self.assertEqual(uploads_sql.consumir(file_id, "deletar_veiculos", "u1")["dados"], ["A", "B"])
        self.assertIsNone(uploads_sql.consumir(file_id, "deletar_veiculos", "u1"))

    def test_upload_bytes_e_ler_nao_apaga(self):
        file_id = uploads_sql.guardar("validador", "u1", conteudo=b"\x00\x01xlsx", dados={"nome": "a.xlsx"})
        self.assertEqual(uploads_sql.ler(file_id, "validador", "u1")["conteudo"], b"\x00\x01xlsx")
        self.assertEqual(uploads_sql.ler(file_id, "validador", "u1")["dados"], {"nome": "a.xlsx"})

    def test_upload_vencido_nao_volta_e_sai_na_limpeza(self):
        velho = uploads_sql.guardar("validador", "u1", conteudo=b"x", dados={"nome": "a.csv"})
        with db_sql.obter_sessao() as s:
            s.get(UploadTemporario, velho).criado_em = datetime.now(timezone.utc) - timedelta(minutes=61)
        self.assertIsNone(uploads_sql.ler(velho, "validador", "u1"))
        uploads_sql.guardar("comando_massa", "u1", conteudo=b"y")  # guardar dispara a limpeza
        with db_sql.obter_sessao_leitura() as s:
            self.assertIsNone(s.get(UploadTemporario, velho))


class JobsSqliteTest(_BancoJobs, unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pasta = tempfile.mkdtemp()
        cls.engine = create_engine(f"sqlite:///{cls.pasta}/jobs.db", future=True)
        _rodar_migracao(cls.engine, "upgrade")

    @classmethod
    def tearDownClass(cls):
        cls.engine.dispose()
        shutil.rmtree(cls.pasta, ignore_errors=True)

    def test_migracao_sobe_e_desce(self):
        engine = create_engine("sqlite:///:memory:", future=True)
        _rodar_migracao(engine, "upgrade")
        with engine.connect() as con:
            tabelas = sa.inspect(con).get_table_names()
        self.assertIn("jobs", tabelas)
        self.assertIn("uploads_temporarios", tabelas)
        _rodar_migracao(engine, "downgrade")
        with engine.connect() as con:
            self.assertNotIn("jobs", sa.inspect(con).get_table_names())


URL_POSTGRES = os.environ.get("TESTE_POSTGRES_URL", "")


@unittest.skipUnless(URL_POSTGRES, "TESTE_POSTGRES_URL não definida (Postgres descartável de teste)")
class JobsPostgresTest(_BancoJobs, unittest.TestCase):
    """Mesmos testes no Postgres: aqui o append é `logs || novos` e a
    compactação é o SQL com WITH ORDINALITY. A tabela vem da migração."""

    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine(URL_POSTGRES, future=True)
        with cls.engine.connect() as con:
            if {"jobs", "uploads_temporarios"} & set(sa.inspect(con).get_table_names()):
                raise unittest.SkipTest("O banco de teste já tem jobs/uploads_temporarios — use um banco descartável.")
        _rodar_migracao(cls.engine, "upgrade")

    @classmethod
    def tearDownClass(cls):
        _rodar_migracao(cls.engine, "downgrade")
        cls.engine.dispose()

    def test_append_nao_regrava_a_lista(self):
        """O UPDATE comum usa `logs || CAST(:novos AS jsonb)` — confere o SQL
        enviado e que o tipo da coluna é jsonb."""
        job_id = jobs_sql.criar_job("import", 0)
        comandos = []

        def anotar(conn, cursor, sql, params, ctx, many):
            comandos.append(sql)

        sa.event.listen(self.engine, "before_cursor_execute", anotar)
        try:
            jobs_sql.atualizar_progresso(job_id, 1, 1, 0, [{"i": 0, "m": "x"}])
        finally:
            sa.event.remove(self.engine, "before_cursor_execute", anotar)
        updates = [c for c in comandos if c.lstrip().upper().startswith("UPDATE JOBS")]
        self.assertEqual(len(updates), 1)
        self.assertIn("logs || CAST(", updates[0])
        self.assertNotIn("jsonb_agg", updates[0])
        with self.engine.connect() as con:
            tipo = con.execute(sa.text(
                "SELECT data_type FROM information_schema.columns WHERE table_name='jobs' AND column_name='logs'")).scalar()
        self.assertEqual(tipo, "jsonb")


# --- Rotas (SQLite) -------------------------------------------------------

def _xlsx(linhas):
    wb = openpyxl.Workbook()
    for linha in linhas:
        wb.active.append(linha)
    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer


def _importar_app():
    """Sem credencial do Firebase no ambiente, usa o Firestore fake do
    servidor local (estas rotas não tocam o Firestore)."""
    import sys
    if "app" not in sys.modules and not os.environ.get("FIREBASE_CREDENTIALS_JSON"):
        from scripts.dev.firestore_fake import instalar
        instalar()
    import app
    return app


class RotasJobsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        _importar_app()
        cls.pasta = tempfile.mkdtemp()
        cls.engine = create_engine(f"sqlite:///{cls.pasta}/rotas.db", future=True)
        Base.metadata.create_all(cls.engine)  # schema inteiro: o app lê usuarios a cada requisição

    @classmethod
    def tearDownClass(cls):
        cls.engine.dispose()
        shutil.rmtree(cls.pasta, ignore_errors=True)

    def setUp(self):
        app = _importar_app()
        import rotas.ferramentas
        self.ferramentas = rotas.ferramentas
        p = patch.object(db_sql, "SessionLocal", sessionmaker(bind=self.engine, future=True, expire_on_commit=False))
        p.start()
        self.addCleanup(p.stop)
        self.client = app.app.test_client()
        self._logar("u1")

    def _logar(self, usuario_id):
        with self.client.session_transaction() as sessao:
            sessao["app_ok"] = True
            sessao["app_usuario_perfil"] = "analista"
            sessao["app_usuario_id"] = usuario_id

    def _esperar(self, url, limite=10):
        fim = time.time() + limite
        while time.time() < fim:
            dados = self.client.get(url).json
            if dados.get("status") != "rodando":
                return dados
            time.sleep(0.05)
        self.fail("job não terminou")

    def test_deletar_veiculos_fluxo_e_formato(self):
        resposta = self.client.post("/api/deletar-veiculos/upload", data={
            "arquivo": (_xlsx([["Código"], ["V1"], ["V2"], ["V3"]]), "codigos.xlsx")})
        self.assertEqual(resposta.json["total_linhas"], 3)
        file_id = resposta.json["file_id"]

        def post(url, json, headers, timeout):
            return MagicMock(status_code=500 if json == "V2" else 200, text="falhou")

        with patch.object(self.ferramentas, "_token_para", return_value=("tok", None, None)), \
                patch.object(self.ferramentas.requests, "post", side_effect=post):
            inicio = self.client.post("/api/deletar-veiculos/executar", json={"file_id": file_id, "idcentral": "1"}).json
            self.assertTrue(inicio["ok"])
            final = self._esperar(f"/api/deletar-veiculos/status/{inicio['job_id']}")
            # Arquivo já consumido: um segundo /executar não roda de novo.
            segunda = self.client.post("/api/deletar-veiculos/executar", json={"file_id": file_id, "idcentral": "1"})
        self.assertEqual(segunda.status_code, 400)

        self.assertEqual(final["status"], "concluido")
        self.assertEqual((final["atual"], final["total"], final["sucessos"], final["erros"]), (3, 3, 2, 1))
        self.assertEqual(final["logs"][0], "Linha 1: código V1 excluído.")
        self.assertTrue(final["logs"][1].startswith("Erro linha 2 (código V2): HTTP 500"))
        self.assertEqual(final["logs_total"], 3)
        so_novos = self.client.get(f"/api/deletar-veiculos/status/{inicio['job_id']}?logs_desde=2").json
        self.assertEqual(so_novos["logs"], ["Linha 3: código V3 excluído."])
        # Rota de outro tipo não enxerga o job.
        self.assertEqual(self.client.get(f"/api/associar-rastreadores/status/{inicio['job_id']}").status_code, 404)

    def test_upload_de_outro_usuario_nao_executa(self):
        file_id = self.client.post("/api/deletar-veiculos/upload", data={
            "arquivo": (_xlsx([["Código"], ["V1"]]), "c.xlsx")}).json["file_id"]
        self._logar("u2")
        with patch.object(self.ferramentas, "_token_para", return_value=("tok", None, None)):
            resposta = self.client.post("/api/deletar-veiculos/executar", json={"file_id": file_id, "idcentral": "1"})
        self.assertEqual(resposta.status_code, 400)

    def test_import_run_aceita_df_de_conversor(self):
        import pandas as pd
        app = _importar_app()
        from rotas.ssx import guardar_df_para_importacao
        with app.app.test_request_context():
            from flask import session
            session["app_usuario_id"] = "u1"
            file_id = guardar_df_para_importacao(pd.DataFrame([["Placa 1", None]], columns=["Placa", "Cor"], dtype=str))
        with patch.object(self.ferramentas, "_token_para", return_value=("tok", None, None)), \
                patch.object(self.ferramentas.requests, "post", return_value=MagicMock(status_code=200)):
            inicio = self.client.post("/api/import/run", json={
                "tipo": next(iter(self.ferramentas.PARAMS)), "file_id": file_id, "mapping": {"x": "Placa"}}).json
            final = self._esperar(f"/api/import/run/status/{inicio['job_id']}")
        self.assertEqual((final["status"], final["total"], final["sucessos"]), ("concluido", 1, 1))
        self.assertIsNone(final["planilha"])


if __name__ == "__main__":
    unittest.main()
