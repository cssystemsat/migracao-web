"""API externa (rotas/api_externa.py): chave obrigatória, desligada sem
configuração, só leitura, contrato de campos e filtros fase/churn."""
import os
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import app
import clientes_sql
import db_sql
from models import Base, Cliente, ClienteChurn
from rotas import api_externa

CHAVES = "sistema-a:chave-a-123,sistema-b:chave-b-456"


class CarregarChavesTest(unittest.TestCase):
    def test_formato_e_pares_invalidos(self):
        self.assertEqual(api_externa.carregar_chaves(" a:x , :y, b: , c:z "), {"x": "a", "z": "c"})
        self.assertEqual(api_externa.carregar_chaves(""), {})


class _Base(unittest.TestCase):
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
            s.add(Cliente(idcentral="c1", cliente="Central Impl", estagio="onboarding", valor_contrato=999,
                          decisor_whatsapp="11999999999"))
            s.add(Cliente(idcentral="c2", cliente="Central Onb", estagio="onboarding", implantado=True))
            s.add(Cliente(idcentral="c3", cliente="Central Ong", estagio="ongoing", implantado=True))
            s.add(Cliente(idcentral="c4", cliente="Central Churn", estagio="ongoing", implantado=True))
            s.commit()
            c4 = s.scalar(select(Cliente).where(Cliente.idcentral == "c4"))
            s.add(ClienteChurn(cliente_id=c4.id, data_saida="2026-12-01"))
            s.commit()
        p = patch.dict(os.environ, {"API_EXTERNA_CHAVES": CHAVES})
        p.start()
        self.addCleanup(p.stop)
        self.client = app.app.test_client()

    def get(self, url, chave="chave-a-123", cabecalho="bearer"):
        headers = {}
        if chave is not None:
            headers = {"Authorization": f"Bearer {chave}"} if cabecalho == "bearer" else {"X-API-Key": chave}
        return self.client.get(url, headers=headers)


class AutenticacaoTest(_Base):
    def test_sem_chave_401_e_nao_redireciona_pro_login(self):
        r = self.get("/api/externa/v1/clientes", chave=None)
        self.assertEqual(r.status_code, 401)

    def test_chave_errada_401(self):
        self.assertEqual(self.get("/api/externa/v1/clientes", chave="chave-a-12").status_code, 401)

    def test_bearer_e_x_api_key(self):
        self.assertEqual(self.get("/api/externa/v1/clientes").status_code, 200)
        self.assertEqual(self.get("/api/externa/v1/clientes", chave="chave-b-456", cabecalho="x").status_code, 200)

    def test_sem_configuracao_503(self):
        with patch.dict(os.environ, {"API_EXTERNA_CHAVES": ""}):
            self.assertEqual(self.get("/api/externa/v1/clientes").status_code, 503)

    def test_somente_leitura(self):
        r = self.client.post("/api/externa/v1/clientes", headers={"Authorization": "Bearer chave-a-123"})
        self.assertEqual(r.status_code, 405)

    def test_sessao_de_usuario_nao_substitui_chave(self):
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_perfil"] = "adm"
        self.assertEqual(self.get("/api/externa/v1/clientes", chave=None).status_code, 401)

    def test_sem_cache(self):
        self.assertEqual(self.get("/api/externa/v1/clientes").headers["Cache-Control"], "no-store")


class ClientesTest(_Base):
    def test_lista_ativos_com_fase(self):
        dados = self.get("/api/externa/v1/clientes").get_json()
        fases = {c["idcentral"]: c["fase"] for c in dados["clientes"]}
        self.assertEqual(fases, {"c1": "implantacao", "c2": "onboarding", "c3": "ongoing"})
        self.assertEqual(dados["total"], 3)

    def test_contrato_nao_vaza_campos_sensiveis(self):
        cliente = self.get("/api/externa/v1/clientes/c1").get_json()["cliente"]
        for campo in ("valor_contrato", "decisor_whatsapp", "dados_planilha", "marcos_concluidos"):
            self.assertNotIn(campo, cliente)
        self.assertEqual(cliente["nome"], "Central Impl")
        self.assertEqual(cliente["fase_rotulo"], "Implantação")

    def test_incluir_churn(self):
        clientes = self.get("/api/externa/v1/clientes?incluir_churn=1").get_json()["clientes"]
        churn = {c["idcentral"]: c["em_churn"] for c in clientes}
        self.assertTrue(churn["c4"])
        self.assertFalse(churn["c1"])

    def test_filtro_fase(self):
        clientes = self.get("/api/externa/v1/clientes?fase=ongoing").get_json()["clientes"]
        self.assertEqual([c["idcentral"] for c in clientes], ["c3"])
        self.assertEqual(self.get("/api/externa/v1/clientes?fase=xyz").status_code, 400)

    def test_busca_por_idcentral(self):
        self.assertTrue(self.get("/api/externa/v1/clientes/c4").get_json()["cliente"]["em_churn"])
        self.assertEqual(self.get("/api/externa/v1/clientes/nao-existe").status_code, 404)


class SegurancaTest(_Base):
    def test_outros_metodos_405(self):
        cab = {"Authorization": "Bearer chave-a-123"}
        for url in ("/api/externa/v1/clientes", "/api/externa/v1/clientes/c1"):
            for metodo in ("post", "put", "patch", "delete"):
                r = getattr(self.client, metodo)(url, headers=cab)
                self.assertEqual(r.status_code, 405, f"{metodo} {url}")

    def test_compara_com_compare_digest(self):
        with patch.object(api_externa.hmac, "compare_digest", wraps=api_externa.hmac.compare_digest) as cmp:
            self.get("/api/externa/v1/clientes")
        self.assertTrue(cmp.called)

    def test_chave_nunca_no_log_nem_no_erro(self):
        with self.assertLogs(app.app.logger, level="INFO") as logs:
            self.get("/api/externa/v1/clientes?fase=ongoing")
        texto = " ".join(logs.output)
        self.assertIn("sistema-a", texto)
        self.assertNotIn("chave-a-123", texto)
        self.assertNotIn("fase=ongoing", texto)  # só o caminho, sem query string
        r = self.get("/api/externa/v1/clientes", chave="chave-vazada-xyz")
        self.assertNotIn("chave-vazada-xyz", r.get_data(as_text=True))

    def test_liberacao_de_login_so_no_prefixo_exato(self):
        # Sem a barra depois de "externa" não é a API: cai no login.
        for url in ("/api/externa", "/api/externaX/v1/clientes"):
            r = self.client.get(url, headers={"Authorization": "Bearer chave-a-123"})
            self.assertEqual(r.status_code, 302, url)
            self.assertIn("/login-app", r.headers["Location"])

    def test_toda_rota_do_prefixo_e_da_api_externa(self):
        # Nenhuma rota interna pode morar em /api/externa/ (lá não há login).
        for regra in app.app.url_map.iter_rules():
            if regra.rule.startswith(api_externa.PREFIXO):
                self.assertTrue(regra.endpoint.startswith("api_externa."), regra.rule)

    def test_contrato_igual_a_constante(self):
        cliente = self.get("/api/externa/v1/clientes/c1").get_json()["cliente"]
        self.assertEqual(set(cliente), {c[0] for c in clientes_sql.CAMPOS_API_EXTERNA})


class _Admin(_Base):
    def logar(self, perfil):
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u-teste"
            s["app_usuario_nome"] = "teste"
            s["app_usuario_perfil"] = perfil


class PainelApiTest(_Admin):
    def test_admin_ve_nomes_e_nunca_as_chaves(self):
        self.logar("adm")
        r = self.client.get("/api/admin/api-externa")
        self.assertEqual(r.status_code, 200)
        corpo = r.get_data(as_text=True)
        for chave in ("chave-a-123", "chave-b-456"):
            self.assertNotIn(chave, corpo)
        dados = r.get_json()
        self.assertTrue(dados["ligada"])
        self.assertEqual(dados["sistemas"], ["sistema-a", "sistema-b"])
        self.assertEqual([c["campo"] for c in dados["campos"]], [c[0] for c in clientes_sql.CAMPOS_API_EXTERNA])

    def test_desligada(self):
        self.logar("adm")
        with patch.dict(os.environ, {"API_EXTERNA_CHAVES": ""}):
            dados = self.client.get("/api/admin/api-externa").get_json()
        self.assertFalse(dados["ligada"])
        self.assertEqual(dados["sistemas"], [])

    def test_nao_admin_barrado(self):
        self.logar("analista")
        self.assertEqual(self.client.get("/api/admin/api-externa").status_code, 403)

    def test_sem_login_nao_abre_nem_com_chave(self):
        r = self.client.get("/api/admin/api-externa", headers={"Authorization": "Bearer chave-a-123"})
        self.assertEqual(r.status_code, 302)


class TelasIntegracoesTest(_Admin):
    URLS = ("/configuracoes/integracoes", "/configuracoes/integracoes/urs",
            "/configuracoes/integracoes/bases-sem-cliente", "/configuracoes/integracoes/api/documentacao",
            "/configuracoes/integracoes/api/chaves")

    def test_admin_abre_as_areas(self):
        self.logar("adm")
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in self.URLS:
                self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_nao_admin_barrado(self):
        self.logar("analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in self.URLS:
                r = self.client.get(url)
                self.assertEqual(r.status_code, 302, url)
                self.assertNotIn("/configuracoes", r.headers["Location"])

    def test_sub_invalido_volta_pra_escolha(self):
        self.logar("adm")
        r = self.client.get("/configuracoes/integracoes/nao-existe")
        self.assertEqual(r.status_code, 302)
        self.assertTrue(r.headers["Location"].endswith("/configuracoes/integracoes"))


if __name__ == "__main__":
    unittest.main()
