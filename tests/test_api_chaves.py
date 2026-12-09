"""Controle de chaves da API externa (Configurações → Integrações → API →
Chaves): criar devolve a chave uma única vez, listagem nunca devolve, chave
criada funciona e revogada para na hora, nome ativo único, só admin,
variável continua valendo na transição, último uso com intervalo de 5 min,
auditoria e migração."""
import hashlib
import importlib.util
import os
import pathlib
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import api_chaves_sql
import app
import db_sql
import rotas.api_externa
from models import ApiChave, Base, Cliente

URL_CHAVES = "/api/admin/api-externa/chaves"


class _Base(unittest.TestCase):
    VARIAVEL = ""

    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with self.SessionLocal() as s:
            s.add(Cliente(idcentral="c1", cliente="Central Um", estagio="ongoing", implantado=True))
            s.commit()
        p = patch.dict(os.environ, {"API_EXTERNA_CHAVES": self.VARIAVEL})
        p.start()
        self.addCleanup(p.stop)
        p = patch.object(rotas.api_externa, "registrar_acao")
        self.auditoria = p.start()
        self.addCleanup(p.stop)
        self.client = app.app.test_client()

    def logar(self, perfil="adm"):
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u-adm"
            s["app_usuario_nome"] = "Duda"
            s["app_usuario_perfil"] = perfil

    def sair(self):
        with self.client.session_transaction() as s:
            s.clear()

    def criar(self, nome):
        return self.client.post(URL_CHAVES, json={"nome": nome})

    def chamar_api(self, chave):
        # Cliente sem sessão: a API não usa login.
        return app.app.test_client().get("/api/externa/v1/clientes", headers={"Authorization": f"Bearer {chave}"})


class CriarEListarTest(_Base):
    def test_criar_devolve_a_chave_uma_vez_e_a_lista_nunca(self):
        self.logar()
        r = self.criar("Sistema Treinamento")
        self.assertEqual(r.status_code, 201)
        dados = r.get_json()
        chave = dados["chave"]
        self.assertGreaterEqual(len(chave), 40)
        self.assertEqual(dados["item"]["prefixo"], chave[:api_chaves_sql.TAMANHO_PREFIXO])
        self.assertEqual(dados["item"]["criada_por"], "Duda")
        self.assertNotIn("chave", dados["item"])

        corpo = self.client.get(URL_CHAVES).get_data(as_text=True)
        self.assertNotIn(chave, corpo)
        self.assertNotIn(hashlib.sha256(chave.encode()).hexdigest(), corpo)
        painel = self.client.get("/api/admin/api-externa").get_data(as_text=True)
        self.assertNotIn(chave, painel)

    def test_banco_guarda_so_hash_e_prefixo(self):
        self.logar()
        chave = self.criar("Sistema A").get_json()["chave"]
        with self.SessionLocal() as s:
            registro = s.query(ApiChave).one()
            valores = [str(v) for v in s.execute(sa.text("SELECT * FROM api_chaves")).one()]
        self.assertEqual(registro.hash_chave, hashlib.sha256(chave.encode()).hexdigest())
        self.assertEqual(registro.prefixo, chave[:6])
        self.assertNotIn(chave, valores)

    def test_nome_duplicado_entre_ativas_recusado(self):
        self.logar()
        self.assertEqual(self.criar("Sistema-X").status_code, 201)
        r = self.criar("  sistema-x ")
        self.assertEqual(r.status_code, 409)
        self.assertIn("ativa", r.get_json()["error"])
        # Depois de revogar, o nome fica livre de novo.
        chave_id = self.client.get(URL_CHAVES).get_json()["chaves"][0]["id"]
        self.client.post(f"{URL_CHAVES}/{chave_id}/revogar")
        self.assertEqual(self.criar("Sistema-X").status_code, 201)

    def test_nome_vazio_ou_longo(self):
        self.logar()
        self.assertEqual(self.criar("   ").status_code, 400)
        self.assertEqual(self.criar("x" * 61).status_code, 400)

    def test_revogada_continua_na_lista(self):
        self.logar()
        self.criar("Sistema A")
        chave_id = self.client.get(URL_CHAVES).get_json()["chaves"][0]["id"]
        self.client.post(f"{URL_CHAVES}/{chave_id}/revogar")
        item = self.client.get(URL_CHAVES).get_json()["chaves"][0]
        self.assertFalse(item["ativa"])
        self.assertEqual(item["revogada_por"], "Duda")
        self.assertIsNotNone(item["revogada_em"])

    def test_revogar_inexistente_404(self):
        self.logar()
        self.assertEqual(self.client.post(f"{URL_CHAVES}/999/revogar").status_code, 404)

    def test_auditoria_criar_e_revogar(self):
        self.logar()
        item = self.criar("Sistema A").get_json()["item"]
        self.client.post(f"{URL_CHAVES}/{item['id']}/revogar")
        self.client.post(f"{URL_CHAVES}/{item['id']}/revogar")  # 2ª vez não audita de novo
        acoes = [c.kwargs["acao"] for c in self.auditoria.call_args_list]
        self.assertEqual(acoes, ["criar", "revogar"])
        for c in self.auditoria.call_args_list:
            self.assertEqual(c.kwargs["entidade_tipo"], "api_chave")
            self.assertEqual(c.kwargs["entidade_nome"], "Sistema A")


class ApiComChaveDoBancoTest(_Base):
    def test_criada_funciona_e_revogada_da_401_na_hora(self):
        self.logar()
        self.criar("Sistema B")  # outra ativa: a API continua ligada
        dados = self.criar("Sistema A").get_json()
        self.assertEqual(self.chamar_api(dados["chave"]).status_code, 200)
        self.client.post(f"{URL_CHAVES}/{dados['item']['id']}/revogar")
        self.assertEqual(self.chamar_api(dados["chave"]).status_code, 401)

    def test_ligada_so_com_chave_do_banco(self):
        self.assertEqual(self.chamar_api("qualquer").status_code, 503)
        self.logar()
        self.assertFalse(self.client.get("/api/admin/api-externa").get_json()["ligada"])
        self.criar("Sistema A")
        self.assertEqual(self.chamar_api("errada").status_code, 401)
        painel = self.client.get("/api/admin/api-externa").get_json()
        self.assertTrue(painel["ligada"])
        self.assertEqual(painel["sistemas"], ["Sistema A"])

    def test_todas_revogadas_desliga(self):
        self.logar()
        item = self.criar("Sistema A").get_json()["item"]
        self.client.post(f"{URL_CHAVES}/{item['id']}/revogar")
        self.assertEqual(self.chamar_api("qualquer").status_code, 503)

    def test_compara_com_compare_digest(self):
        self.logar()
        chave = self.criar("Sistema A").get_json()["chave"]
        with patch.object(api_chaves_sql.hmac, "compare_digest", wraps=api_chaves_sql.hmac.compare_digest) as cmp:
            self.chamar_api(chave)
        self.assertTrue(cmp.called)

    def test_chave_nunca_no_log(self):
        self.logar()
        chave = self.criar("Sistema A").get_json()["chave"]
        with self.assertLogs(app.app.logger, level="INFO") as logs:
            self.chamar_api(chave)
        texto = " ".join(logs.output)
        self.assertIn("Sistema A", texto)
        self.assertNotIn(chave, texto)


class UltimoUsoTest(_Base):
    def test_nao_grava_a_cada_chamada(self):
        self.logar()
        chave = self.criar("Sistema A").get_json()["chave"]
        with patch.object(api_chaves_sql, "registrar_uso", wraps=api_chaves_sql.registrar_uso) as reg, \
                patch.object(api_chaves_sql, "obter_sessao", wraps=api_chaves_sql.obter_sessao) as escrita:
            for _ in range(5):
                self.assertEqual(self.chamar_api(chave).status_code, 200)
        self.assertEqual(reg.call_count, 5)
        self.assertEqual(escrita.call_count, 1, "só a 1ª chamada pode abrir sessão de escrita")
        ultimo = self.client.get(URL_CHAVES).get_json()["chaves"][0]["ultimo_uso_em"]
        self.assertIsNotNone(ultimo)

    def test_grava_de_novo_depois_de_5_minutos(self):
        self.logar()
        item = self.criar("Sistema A").get_json()["item"]
        agora = datetime.now(timezone.utc)
        self.assertTrue(api_chaves_sql.registrar_uso(item["id"], None, agora))
        # Outro worker que leu "nunca usada" antes: o UPDATE condicional barra.
        self.assertFalse(api_chaves_sql.registrar_uso(item["id"], None, agora + timedelta(minutes=4)))
        self.assertTrue(api_chaves_sql.registrar_uso(item["id"], agora, agora + timedelta(minutes=6)))


class VariavelNaTransicaoTest(_Base):
    VARIAVEL = "sistema-antigo:chave-antiga-123,sistema-b:chave-b-456"

    def test_chave_da_variavel_continua_funcionando(self):
        self.assertEqual(self.chamar_api("chave-antiga-123").status_code, 200)
        self.assertEqual(self.chamar_api("errada").status_code, 401)

    def test_lista_mostra_variavel_somente_leitura_sem_a_chave(self):
        self.logar()
        corpo = self.client.get(URL_CHAVES).get_data(as_text=True)
        self.assertNotIn("chave-antiga-123", corpo)
        chaves = self.client.get(URL_CHAVES).get_json()["chaves"]
        da_variavel = [c for c in chaves if c["origem"] == "variavel"]
        self.assertEqual([c["nome"] for c in da_variavel], ["sistema-antigo", "sistema-b"])
        self.assertTrue(all(c["id"] is None and c["ativa"] for c in da_variavel))
        self.assertEqual(da_variavel[0]["prefixo"], "chave-")

    def test_mesmo_nome_no_banco_e_na_variavel_as_duas_valem_e_a_tela_avisa(self):
        self.logar()
        nova = self.criar("Sistema-Antigo").get_json()["chave"]
        self.assertEqual(self.chamar_api(nova).status_code, 200)
        self.assertEqual(self.chamar_api("chave-antiga-123").status_code, 200)
        chaves = self.client.get(URL_CHAVES).get_json()["chaves"]
        banco = next(c for c in chaves if c["origem"] == "banco")
        variavel = next(c for c in chaves if c["origem"] == "variavel" and c["nome"] == "sistema-antigo")
        self.assertTrue(banco["tambem_na_variavel"])
        self.assertTrue(variavel["tambem_no_banco"])
        # O painel lista o sistema uma vez só.
        sistemas = self.client.get("/api/admin/api-externa").get_json()["sistemas"]
        self.assertEqual(len([s for s in sistemas if s.lower() == "sistema-antigo"]), 1)


class PermissaoTest(_Base):
    def test_nao_admin_barrado_nos_endpoints(self):
        self.logar()
        item = self.criar("Sistema A").get_json()["item"]
        self.logar("analista")
        self.assertEqual(self.client.get(URL_CHAVES).status_code, 403)
        self.assertEqual(self.criar("Outro").status_code, 403)
        self.assertEqual(self.client.post(f"{URL_CHAVES}/{item['id']}/revogar").status_code, 403)
        self.logar("adm")
        self.assertTrue(self.client.get(URL_CHAVES).get_json()["chaves"][0]["ativa"])

    def test_sem_login_nem_com_chave_da_api(self):
        self.logar()
        chave = self.criar("Sistema A").get_json()["chave"]
        self.sair()
        r = self.client.get(URL_CHAVES, headers={"Authorization": f"Bearer {chave}"})
        self.assertEqual(r.status_code, 302)
        r = self.client.post(URL_CHAVES, json={"nome": "x"}, headers={"Authorization": f"Bearer {chave}"})
        self.assertEqual(r.status_code, 302)


class TelasAbasTest(_Base):
    def test_api_sem_aba_cai_em_documentacao(self):
        self.logar()
        for url in ("/configuracoes/integracoes/api", "/configuracoes/integracoes/api/xyz"):
            r = self.client.get(url)
            self.assertEqual(r.status_code, 302, url)
            self.assertTrue(r.headers["Location"].endswith("/configuracoes/integracoes/api/documentacao"), url)

    def test_abas_abrem_para_admin(self):
        self.logar()
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in ("/configuracoes/integracoes/api/documentacao", "/configuracoes/integracoes/api/chaves"):
                self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_abas_barradas_para_nao_admin(self):
        self.logar("analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in ("/configuracoes/integracoes/api/documentacao", "/configuracoes/integracoes/api/chaves"):
                r = self.client.get(url)
                self.assertEqual(r.status_code, 302, url)
                self.assertNotIn("/configuracoes", r.headers["Location"])

    def test_terceiro_nivel_so_existe_na_area_api(self):
        self.logar()
        for url in ("/configuracoes/templates/objetivos/x", "/configuracoes/integracoes/urs/x"):
            self.assertEqual(self.client.get(url).status_code, 404, url)


class MigracaoTest(unittest.TestCase):
    def test_upgrade_downgrade_e_nome_ativo_unico(self):
        caminho = pathlib.Path(__file__).resolve().parent.parent / "migrations" / "versions" / "b5d9e2a7c4f1_cria_api_chaves.py"
        spec = importlib.util.spec_from_file_location("mig_api_chaves", caminho)
        mig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mig)
        engine = create_engine("sqlite:///:memory:", future=True)
        inserir = sa.text("INSERT INTO api_chaves (nome, nome_norm, hash_chave, prefixo, criada_em, criada_por_id, "
                          "criada_por_nome, revogada_em) VALUES ('A', 'a', :h, 'p', '2026-12-09', '', '', :r)")
        with engine.begin() as con:
            with patch.object(mig, "op", Operations(MigrationContext.configure(con))):
                mig.upgrade()
            self.assertIn("api_chaves", sa.inspect(con).get_table_names())
            con.execute(inserir, {"h": "h1", "r": "2026-12-09"})   # revogada
            con.execute(inserir, {"h": "h2", "r": None})           # ativa com o mesmo nome: ok
            with self.assertRaises(sa.exc.IntegrityError):
                with con.begin_nested():
                    con.execute(inserir, {"h": "h3", "r": None})   # 2ª ativa: barrada
            with patch.object(mig, "op", Operations(MigrationContext.configure(con))):
                mig.downgrade()
            self.assertNotIn("api_chaves", sa.inspect(con).get_table_names())


if __name__ == "__main__":
    unittest.main()
