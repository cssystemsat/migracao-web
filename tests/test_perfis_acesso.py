"""Perfis de acesso por aba, etapa 1 (2026-12-09): resolução das abas
(permissoes.abas_efetivas), validação contra o catálogo, null x {} nas
permissões personalizadas, API de templates (409 ao excluir em uso), API de
usuários, redirect das rotas de página e URLs de Configurações → Templates.

Rodar com DATABASE_URL=sqlite explícito (db_sql lê o .env)."""
import importlib.util
import json
import pathlib
import unittest
from unittest.mock import patch

from alembic.migration import MigrationContext
from alembic.operations import Operations
import sqlalchemy as sa
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import permissoes
import perfis_acesso_sql
from models import Base, PerfilAcesso, Usuario


def dados_injetados(html, nome):
    """Valor `nome` do bloco <script id="dados-app"> do index.html (lido por
    frontend/src/dadosApp.ts; a lateral e a topbar se desenham a partir dele)."""
    marca = '<script id="dados-app" type="application/json">'
    inicio = html.index(marca) + len(marca)
    return json.loads(html[inicio:html.index("</script>", inicio)])[nome]

TODAS = set(permissoes.CHAVES_ABAS)
# Sem template nem personalização: tudo menos as áreas de Configurações.
PADRAO = TODAS - set(permissoes.ABAS_CONFIG)
CRM = {"clientes-crm": ["ver"], "churn-crm": ["ver"]}


class AbasEfetivasTest(unittest.TestCase):
    def test_adm_ve_tudo_mesmo_com_template_e_personalizado(self):
        self.assertEqual(permissoes.abas_efetivas("adm", {}, True, CRM), TODAS)
        self.assertEqual(permissoes.abas_efetivas("adm", None, False, None), TODAS)

    def test_personalizado_ganha_do_template(self):
        self.assertEqual(permissoes.abas_efetivas("analista", {"feed": ["ver"]}, True, CRM), {"feed"})

    def test_template(self):
        self.assertEqual(permissoes.abas_efetivas("analista", None, True, CRM), {"clientes-crm", "churn-crm"})

    def test_sem_template_nem_personalizado_ve_tudo_menos_configuracoes(self):
        self.assertEqual(permissoes.abas_efetivas("visualizacao", None, False, None), PADRAO)
        self.assertTrue(PADRAO)
        self.assertFalse(PADRAO & set(permissoes.ABAS_CONFIG))

    def test_null_e_vazio_sao_diferentes(self):
        # {} = personalizado SEM nenhuma aba; None = segue o template / padrão.
        self.assertEqual(permissoes.abas_efetivas("analista", {}, True, CRM), set())
        self.assertEqual(permissoes.abas_efetivas("analista", {}, False, None), set())
        self.assertEqual(permissoes.abas_efetivas("analista", None, False, None), PADRAO)

    def test_template_vazio_nao_libera_nada(self):
        self.assertEqual(permissoes.abas_efetivas("analista", None, True, {}), set())

    def test_chave_desconhecida_e_ignorada_ao_ler(self):
        perms = {"clientes-crm": ["ver"], "aba-que-nao-existe": ["ver"], "feed": ["voar"]}
        self.assertEqual(permissoes.abas_efetivas("analista", None, True, perms), {"clientes-crm"})

    def test_aba_nova_no_catalogo_nao_entra_em_template(self):
        nova = permissoes._aba("aba-nova", "Aba nova", None, "x")
        catalogo = permissoes.CATALOGO_ABAS + [nova]
        with patch.object(permissoes, "CATALOGO_ABAS", catalogo), \
             patch.object(permissoes, "CHAVES_ABAS", tuple(a["chave"] for a in catalogo)), \
             patch.dict(permissoes._ACOES_POR_ABA, {"aba-nova": {"ver"}}):
            self.assertNotIn("aba-nova", permissoes.abas_efetivas("analista", None, True, CRM))
            self.assertIn("aba-nova", permissoes.abas_efetivas("analista", None, False, None))


class ValidarPermissoesTest(unittest.TestCase):
    def test_valido_normaliza(self):
        self.assertEqual(permissoes.validar_permissoes({"churn-crm": ["ver", "ver"], "feed": ["ver"]}),
                         {"feed": ["ver"], "churn-crm": ["ver"]})
        self.assertEqual(permissoes.validar_permissoes({}), {})

    def test_rejeita(self):
        for ruim in ({"xpto": ["ver"]}, {"feed": ["excluir"]}, {"feed": []}, {"feed": "ver"}, ["feed"], None):
            with self.assertRaises(permissoes.PermissoesInvalidas, msg=repr(ruim)):
                permissoes.validar_permissoes(ruim)


class _BaseSql(unittest.TestCase):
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
            s.add(Usuario(id="adm", usuario="adm", usuario_norm="adm", senha_hash="x", perfil="adm"))
            s.commit()
        self.client = app.app.test_client()
        self.logar("adm", "adm")

    def logar(self, usuario_id, perfil):
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = usuario_id
            s["app_usuario_nome"] = usuario_id
            s["app_usuario_perfil"] = perfil
            s["app_usuario_admin"] = perfil == "adm"

    def criar_template(self, nome="CS - Ongoing", perms=None, area=None):
        r = self.client.post("/api/perfis-acesso", json={"nome": nome, "area": area, "permissoes": perms or CRM})
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["template"]

    def criar_usuario(self, usuario, perfil="analista", perfil_acesso_id=None, personalizadas=None):
        with self.SessionLocal() as s:
            s.add(Usuario(id=usuario, usuario=usuario, usuario_norm=usuario, senha_hash="x", perfil=perfil,
                          perfil_acesso_id=perfil_acesso_id, permissoes_personalizadas=personalizadas))
            s.commit()


class ApiTemplatesTest(_BaseSql):
    def test_crud_e_contagem(self):
        t = self.criar_template(area="CS")
        self.assertEqual((t["n_abas"], t["area"]), (2, "CS"))
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        lista = self.client.get("/api/perfis-acesso").get_json()
        self.assertEqual(lista["templates"][0]["n_usuarios"], 1)
        self.assertIn("abas", lista["catalogo"])
        r = self.client.put(f"/api/perfis-acesso/{t['id']}", json={"nome": "CS", "permissoes": {"feed": ["ver"]}})
        self.assertEqual(r.get_json()["template"]["permissoes"], {"feed": ["ver"]})
        self.assertIsNone(r.get_json()["template"]["area"])  # área opcional

    def test_validacoes(self):
        self.criar_template()
        casos = [
            {"nome": "", "permissoes": {}},
            {"nome": "cs - ongoing", "permissoes": {}},  # repetido (sem diferenciar maiúscula)
            {"nome": "X", "area": "Marte", "permissoes": {}},
            {"nome": "Y", "permissoes": {"aba-inexistente": ["ver"]}},
        ]
        for payload in casos:
            self.assertEqual(self.client.post("/api/perfis-acesso", json=payload).status_code, 400, payload)

    def test_excluir_em_uso_da_409_com_quem_usa(self):
        t = self.criar_template()
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        self.criar_usuario("bia", perfil_acesso_id=t["id"], personalizadas={})  # personalizado "baseado em" também conta
        r = self.client.delete(f"/api/perfis-acesso/{t['id']}")
        self.assertEqual(r.status_code, 409)
        self.assertEqual(sorted(u["id"] for u in r.get_json()["usuarios"]), ["ana", "bia"])
        self.assertIsNotNone(perfis_acesso_sql.obter(t["id"]))
        with self.SessionLocal() as s:
            s.get(Usuario, "ana").perfil_acesso_id = None
            s.get(Usuario, "bia").perfil_acesso_id = None
            s.commit()
        self.assertEqual(self.client.delete(f"/api/perfis-acesso/{t['id']}").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/perfis-acesso/{t['id']}").status_code, 404)

    def test_so_admin(self):
        self.criar_usuario("ana")
        self.logar("ana", "analista")
        self.assertEqual(self.client.get("/api/perfis-acesso").status_code, 403)
        self.assertEqual(self.client.post("/api/perfis-acesso", json={"nome": "X"}).status_code, 403)


class ApiUsuariosAcessoTest(_BaseSql):
    def _ler(self, uid):
        with self.SessionLocal() as s:
            u = s.get(Usuario, uid)
            return u.perfil_acesso_id, u.permissoes_personalizadas

    def test_criar_e_editar_com_null_e_vazio(self):
        t = self.criar_template()
        r = self.client.post("/api/app-usuarios", json={"usuario": "ana", "senha": "1234", "perfil_acesso_id": t["id"]})
        self.assertEqual(r.status_code, 200, r.get_json())
        uid = r.get_json()["usuario"]["id"]
        self.assertEqual(self._ler(uid), (t["id"], None))
        self.assertIsNone(r.get_json()["usuario"]["permissoes_personalizadas"])

        # Desmarcar tudo no modal grava {} (personalizado sem aba) — não vira null.
        r = self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "permissoes_personalizadas": {}})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self._ler(uid), (t["id"], {}))
        self.assertEqual(r.get_json()["usuario"]["permissoes_personalizadas"], {})
        with self.SessionLocal() as s:  # NULL de verdade x JSON {} no banco
            self.assertEqual(s.query(Usuario).filter(Usuario.permissoes_personalizadas.is_(None)).count(), 1)  # só o adm

        # Payload sem os campos (modal antigo) não mexe.
        self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "cargo": "Analista"})
        self.assertEqual(self._ler(uid), (t["id"], {}))

        # "Voltar a seguir o template" grava null.
        self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "permissoes_personalizadas": None})
        self.assertEqual(self._ler(uid), (t["id"], None))

    def test_validacao_contra_o_catalogo(self):
        r = self.client.post("/api/app-usuarios", json={"usuario": "ana", "senha": "1234",
                                                        "permissoes_personalizadas": {"xpto": ["ver"]}})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.get_json()["painel"], "acesso")
        r = self.client.post("/api/app-usuarios", json={"usuario": "ana", "senha": "1234", "perfil_acesso_id": 999})
        self.assertEqual(r.status_code, 400)


class RotasDePaginaTest(_BaseSql):
    def test_redirect_sem_a_aba(self):
        t = self.criar_template(perms={"clientes-crm": ["ver"], "quadro-tarefas": ["ver"]})
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        self.logar("ana", "analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            self.assertEqual(self.client.get("/crm/clientes").status_code, 200)
            self.assertEqual(self.client.get("/equipe/tarefas").status_code, 200)
            for url in ("/crm/churn", "/dashboard", "/equipe", "/equipe/abc", "/ferramentas/comandos",
                        "/onboarding", "/feed"):
                r = self.client.get(url)
                self.assertEqual(r.status_code, 302, url)
                self.assertEqual(r.headers["Location"], "/", url)
            # Sempre liberadas.
            for url in ("/", "/minha-conta", "/notificacoes"):
                self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_personalizado_vazio_so_ve_as_sempre_liberadas(self):
        t = self.criar_template()
        self.criar_usuario("ana", perfil_acesso_id=t["id"], personalizadas={})
        self.logar("ana", "analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            self.assertEqual(self.client.get("/crm/clientes").status_code, 302)
            self.assertEqual(self.client.get("/").status_code, 200)

    def test_mudar_template_vale_no_proximo_carregamento(self):
        t = self.criar_template(perms={"feed": ["ver"]})
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        self.logar("ana", "analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            self.assertEqual(self.client.get("/crm/clientes").status_code, 302)
            perfis_acesso_sql.editar(t["id"], t["nome"], "", None, {"clientes-crm": ["ver"]}, [])
            self.assertEqual(self.client.get("/crm/clientes").status_code, 200)

    def test_sidebar_esconde_item_e_grupo_vazio(self):
        # A lateral (casca React) mostra só as abas liberadas e os grupos
        # que o servidor marca como visíveis.
        t = self.criar_template(perms={"clientes-crm": ["ver"]})
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        self.logar("ana", "analista")
        html = self.client.get("/").get_data(as_text=True)
        self.assertEqual(dados_injetados(html, "abasLiberadas"), ["clientes-crm"])
        casca = dados_injetados(html, "casca")
        self.assertEqual((casca["usuario"]["nome"], casca["usuario"]["perfil"]), ("ana", "analista"))
        self.assertTrue(casca["versao"])
        self.assertTrue(casca["sair"].startswith("/"))
        grupos = casca["gruposVisiveis"]
        self.assertTrue(grupos["crm"])
        self.assertFalse(grupos["migracao"])
        self.assertFalse(grupos["equipe"])

    def test_ferramentas_por_pagina(self):
        t = self.criar_template(perms={"ferramentas-quebra-string": ["ver"]})
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        self.logar("ana", "analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in ("/ferramentas", "/ferramentas/quebra-string"):
                self.assertEqual(self.client.get(url).status_code, 200, url)
            for url in ("/ferramentas/comandos", "/ferramentas/central-importacao",
                        "/ferramentas/conversor-clientes", "/ferramentas/importacao-consulta"):
                self.assertEqual(self.client.get(url).status_code, 302, url)
        html = self.client.get("/").get_data(as_text=True)
        # Lateral e cards de Ferramentas são React e seguem as abas liberadas
        # injetadas na página.
        self.assertTrue(dados_injetados(html, "casca")["gruposVisiveis"]["ferramentas"])
        self.assertEqual(dados_injetados(html, "abasLiberadas"), ["ferramentas-quebra-string"])

    def test_sem_nenhuma_ferramenta_some_o_grupo(self):
        t = self.criar_template(perms={"feed": ["ver"]})
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        self.logar("ana", "analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            self.assertEqual(self.client.get("/ferramentas").status_code, 302)
        html = self.client.get("/").get_data(as_text=True)
        self.assertFalse(dados_injetados(html, "casca")["gruposVisiveis"]["ferramentas"])

    def test_configuracoes_templates_urls(self):
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in ("/configuracoes/templates", "/configuracoes/templates/objetivos",
                        "/configuracoes/templates/perfis-acesso"):
                self.assertEqual(self.client.get(url).status_code, 200, url)
            self.criar_usuario("ana")
            self.logar("ana", "analista")
            for url in ("/configuracoes/templates", "/configuracoes/templates/perfis-acesso"):
                self.assertEqual(self.client.get(url).status_code, 302, url)


class ConfiguracoesPorAreaTest(_BaseSql):
    """Áreas de Configurações no perfil de acesso (2026-12-09): quem não é adm
    entra só nas marcadas; Usuários e Perfis de acesso seguem só do adm."""

    def _ana_com(self, perms):
        t = self.criar_template(nome="Config", perms=perms)
        self.criar_usuario("ana", perfil_acesso_id=t["id"])
        self.logar("ana", "analista")

    def test_sem_template_nao_entra_em_configuracoes(self):
        self.criar_usuario("ana")
        self.logar("ana", "analista")
        with patch("rotas.paginas.render_template", return_value="ok"):
            r = self.client.get("/configuracoes")
            self.assertEqual((r.status_code, r.headers["Location"]), (302, "/"))
        self.assertEqual(self.client.get("/api/health/config").status_code, 403)
        html = self.client.get("/").get_data(as_text=True)
        # "Configurações" no menu do usuário só com CONFIG_PODE.inicio.
        self.assertFalse(dados_injetados(html, "configPode")["inicio"])

    def test_area_marcada_entra_e_as_outras_voltam_pra_escolha(self):
        self._ana_com({"config-health": ["ver"], "config-templates-objetivos": ["ver"]})
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in ("/configuracoes", "/configuracoes/health", "/configuracoes/templates",
                        "/configuracoes/templates/objetivos"):
                self.assertEqual(self.client.get(url).status_code, 200, url)
            for url in ("/configuracoes/admin", "/configuracoes/contatos", "/configuracoes/integracoes",
                        "/configuracoes/integracoes/api/chaves", "/configuracoes/templates/perfis-acesso"):
                r = self.client.get(url)
                self.assertEqual((r.status_code, r.headers["Location"]), (302, "/configuracoes"), url)
        pode = dados_injetados(self.client.get("/").get_data(as_text=True), "configPode")
        self.assertTrue(pode["inicio"])
        self.assertTrue(pode["health"])
        self.assertFalse(pode["admin"])

    def test_apis_da_area(self):
        self._ana_com({"config-health": ["ver"], "config-templates-objetivos": ["ver"]})
        self.assertEqual(self.client.get("/api/health/config").status_code, 200)
        self.assertEqual(self.client.get("/api/contatos/config").status_code, 403)
        self.assertEqual(self.client.get("/api/atualizacoes").status_code, 403)
        self.assertEqual(self.client.get("/api/admin/api-externa/chaves").status_code, 403)
        self.assertEqual(self.client.get("/api/admin/urs/sem-cliente").status_code, 403)
        self.assertNotEqual(self.client.put("/api/objetivos-templates/999", json={}).status_code, 403)
        # Usuários e Perfis de acesso: nunca por aba.
        self.assertEqual(self.client.get("/api/app-usuarios").status_code, 403)
        self.assertEqual(self.client.get("/api/perfis-acesso").status_code, 403)

    def test_usuarios_e_perfis_nao_sao_marcaveis(self):
        for chave in ("config-usuarios", "config-perfis-acesso", "configuracoes"):
            with self.assertRaises(permissoes.PermissoesInvalidas):
                permissoes.validar_permissoes({chave: ["ver"]})

    def test_adm_continua_com_tudo(self):
        with patch("rotas.paginas.render_template", return_value="ok"):
            for url in ("/configuracoes/admin", "/configuracoes/templates/perfis-acesso",
                        "/configuracoes/integracoes/api/chaves"):
                self.assertEqual(self.client.get(url).status_code, 200, url)
        self.assertEqual(self.client.get("/api/health/config").status_code, 200)


class MigracaoTest(unittest.TestCase):
    def test_upgrade_downgrade(self):
        caminho = pathlib.Path(__file__).resolve().parent.parent / "migrations" / "versions" / "a3f8c1d6b247_cria_perfis_acesso.py"
        spec = importlib.util.spec_from_file_location("mig_perfis_acesso", caminho)
        mig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mig)
        engine = create_engine("sqlite:///:memory:", future=True)
        with engine.begin() as con:
            con.execute(sa.text("CREATE TABLE usuarios (id VARCHAR PRIMARY KEY, usuario VARCHAR)"))
            con.execute(sa.text("INSERT INTO usuarios VALUES ('a', 'ana')"))
            with patch.object(mig, "op", Operations(MigrationContext.configure(con))):
                mig.upgrade()
            colunas = {c["name"] for c in sa.inspect(con).get_columns("usuarios")}
            self.assertTrue({"perfil_acesso_id", "permissoes_personalizadas"} <= colunas)
            self.assertIsNone(con.execute(sa.text("SELECT permissoes_personalizadas FROM usuarios")).scalar())
            with patch.object(mig, "op", Operations(MigrationContext.configure(con))):
                mig.downgrade()
            colunas = {c["name"] for c in sa.inspect(con).get_columns("usuarios")}
            self.assertNotIn("perfil_acesso_id", colunas)
            self.assertNotIn("perfis_acesso", sa.inspect(con).get_table_names())


if __name__ == "__main__":
    unittest.main()
