"""Perfil do usuário, fase 1 (2026-12-05): carteira (tem_carteira + fases de
CS) e supervisão por fase, validadas pela área; lista de responsável por
carteira; migração de dados a9d3f6c2e815 (upgrade/downgrade)."""
import importlib.util
import os
import pathlib
import unittest
from unittest.mock import patch

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, event, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import usuarios_sql
from models import Base, Cliente, ClienteChurn, LogAuditoria, LogAuditoriaMudanca, Usuario, UsuarioCarteiraFase, UsuarioSupervisaoFase
from usuarios_sql import AtribuicaoInvalida, validar_atribuicoes


class ValidarAtribuicoesTest(unittest.TestCase):
    def test_cs(self):
        r = validar_atribuicoes("CS", True, ["ongoing", "implantacao"], ["onboarding"], "Supervisor")
        self.assertEqual(r, {"tem_carteira": True, "carteira_fases": ["implantacao", "ongoing"],
                             "supervisiona": ["onboarding"]})
        with self.assertRaisesRegex(AtribuicaoInvalida, "pelo menos uma fase"):
            validar_atribuicoes("CS", True, [], [])
        # Carteira desligada descarta as fases; supervisão sem carteira vale.
        self.assertEqual(validar_atribuicoes("CS", False, ["ongoing"], ["ongoing"], "Supervisor")["carteira_fases"], [])
        with self.assertRaisesRegex(AtribuicaoInvalida, "Supervisor"):
            validar_atribuicoes("CS", True, ["ongoing"], ["ongoing"], "Analista")
        with self.assertRaisesRegex(AtribuicaoInvalida, "Fase inválida"):
            validar_atribuicoes("CS", True, ["xpto"], [])

    def test_comercial(self):
        self.assertEqual(validar_atribuicoes("Comercial", True, [], [])["tem_carteira"], True)
        with self.assertRaisesRegex(AtribuicaoInvalida, "só existem para a área CS"):
            validar_atribuicoes("Comercial", True, ["ongoing"], [])
        with self.assertRaisesRegex(AtribuicaoInvalida, "supervisionar"):
            validar_atribuicoes("Comercial", True, [], ["ongoing"])

    def test_outras_areas(self):
        for area in ("Suporte", "Treinamento", None):
            self.assertFalse(validar_atribuicoes(area, False, [], [])["tem_carteira"])
            with self.assertRaises(AtribuicaoInvalida):
                validar_atribuicoes(area, True, [], [])
            with self.assertRaises(AtribuicaoInvalida):
                validar_atribuicoes(area, False, [], ["onboarding"])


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
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "adm"
            s["app_usuario_nome"] = "adm"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True
        with self.SessionLocal() as s:
            s.add(Usuario(id="adm", usuario="adm", usuario_norm="adm", senha_hash="x", perfil="adm"))
            s.commit()

    def _criar(self, **dados):
        dados.setdefault("senha", "1234")
        return self.client.post("/api/app-usuarios", json=dados)

    def _fases(self, modelo, uid):
        with self.SessionLocal() as s:
            return sorted(s.scalars(select(modelo.fase).where(modelo.usuario_id == uid)))


class ApiAtribuicoesTest(_BaseSql):
    def test_criacao_usa_padrao_da_area(self):
        cs = self._criar(usuario="ana", area="CS", tem_carteira=True, carteira_fases=["onboarding"]).get_json()["usuario"]
        self.assertEqual((cs["tem_carteira"], cs["carteira_fases"]), (True, ["onboarding"]))
        com = self._criar(usuario="caio", area="Comercial").get_json()["usuario"]
        self.assertEqual((com["tem_carteira"], com["carteira_fases"]), (True, []))
        sup = self._criar(usuario="sara", area="Suporte").get_json()["usuario"]
        self.assertFalse(sup["tem_carteira"])

    def test_criacao_explicita_e_erros(self):
        r = self._criar(usuario="luiz", area="CS", tem_carteira=True, carteira_fases=["ongoing"],
                        supervisiona=["onboarding"], cargo="Supervisor")
        self.assertEqual(r.status_code, 200, r.get_json())
        uid = r.get_json()["usuario"]["id"]
        self.assertEqual(self._fases(UsuarioCarteiraFase, uid), ["ongoing"])
        self.assertEqual(self._fases(UsuarioSupervisaoFase, uid), ["onboarding"])
        r = self._criar(usuario="sara", area="Suporte", tem_carteira=True)
        self.assertEqual(r.status_code, 400)
        self.assertIsNone(usuarios_sql.buscar_usuario("sara"))  # nada criado

    def test_edicao_parcial_mantem_e_valida(self):
        uid = self._criar(usuario="ana", area="CS", tem_carteira=True, carteira_fases=["onboarding"]).get_json()["usuario"]["id"]
        r = self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "carteira_fases": ["onboarding", "implantacao"]})
        self.assertEqual(r.get_json()["usuario"]["carteira_fases"], ["implantacao", "onboarding"])
        # Payload sem os campos (modal antigo) não mexe.
        self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "cargo": "Analista"})
        self.assertEqual(self._fases(UsuarioCarteiraFase, uid), ["implantacao", "onboarding"])
        # Carteira ligada sem fase -> 400.
        r = self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "carteira_fases": []})
        self.assertEqual(r.status_code, 400)
        # Trocar a área pra uma sem carteira sem desligar a carteira -> 400.
        r = self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "area": "Suporte"})
        self.assertEqual(r.status_code, 400)
        r = self.client.put(f"/api/app-usuarios/{uid}", json={"usuario": "ana", "area": "Suporte", "tem_carteira": False})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self._fases(UsuarioCarteiraFase, uid), [])

    def test_lote_usa_padrao_da_area(self):
        r = self.client.post("/api/app-usuarios/lote", json={"nomes": ["Caio Lima"], "area": "Comercial"})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertTrue(usuarios_sql.buscar_usuario("caio.lima")["tem_carteira"])

    def test_excluir_usuario_apaga_fases(self):
        uid = self._criar(usuario="ana", area="CS", subarea="Onboarding", supervisiona=["onboarding"], cargo="Supervisor").get_json()["usuario"]["id"]
        usuarios_sql.excluir_usuario(uid)
        self.assertEqual(self._fases(UsuarioCarteiraFase, uid), [])
        self.assertEqual(self._fases(UsuarioSupervisaoFase, uid), [])

    def test_check_da_fase_no_banco(self):
        with self.assertRaises(IntegrityError), self.SessionLocal() as s:
            s.add(UsuarioCarteiraFase(usuario_id="adm", fase="xpto"))
            s.commit()


class OpcoesPorCarteiraTest(_BaseSql):
    def setUp(self):
        super().setUp()
        self._criar(usuario="ana", nome_responsavel="Ana", area="CS", tem_carteira=True, carteira_fases=["onboarding"])
        self._criar(usuario="luiz", nome_responsavel="Luiz", area="CS", tem_carteira=True,
                    carteira_fases=["ongoing"], supervisiona=["onboarding"], cargo="Supervisor")
        self._criar(usuario="ivo", nome_responsavel="Ivo", area="CS", tem_carteira=True, carteira_fases=["implantacao"])
        self._criar(usuario="sup", nome_responsavel="Sup", area="CS", tem_carteira=False, supervisiona=["ongoing"], cargo="Supervisor")
        self._criar(usuario="caio", nome_responsavel="Caio", area="Comercial")
        self._criar(usuario="sem", nome_responsavel="Sem", area="Comercial", tem_carteira=False)
        uid = self._criar(usuario="ex", nome_responsavel="Ex", area="CS", tem_carteira=True,
                          carteira_fases=["onboarding"]).get_json()["usuario"]["id"]
        self.client.put(f"/api/app-usuarios/{uid}/ativo", json={"ativo": False})

    def _nomes(self, qs):
        return [u["nome"] for u in self.client.get(f"/api/app-usuarios/opcoes?{qs}").get_json()["usuarios"]]

    def test_listas(self):
        self.assertEqual(self._nomes("carteira=CS&fase=onboarding"), ["Ana"])  # inativo fora
        self.assertEqual(self._nomes("carteira=CS&fase=ongoing"), ["Luiz"])  # supervisão não conta
        self.assertEqual(self._nomes("carteira=CS&fase=implantacao"), ["Ivo"])
        self.assertEqual(self._nomes("carteira=Comercial"), ["Caio"])
        self.assertEqual(self._nomes("carteira=Comercial&fase=ongoing"), ["Caio"])  # comercial ignora fase
        self.assertIn("Sup", self._nomes(""))  # sem filtro: todos os ativos (tarefas)


class VinculosClientesTest(_BaseSql):
    """Contagem na tabela e bloqueio 409 (Fase 2)."""

    def setUp(self):
        super().setUp()
        j = lambda r: r.get_json()["usuario"]["id"]
        self.ana = j(self._criar(usuario="ana", nome_responsavel="Ana", area="CS", tem_carteira=True,
                                 carteira_fases=["implantacao", "onboarding", "ongoing"]))
        self.caio = j(self._criar(usuario="caio", nome_responsavel="Caio", area="Comercial"))
        self.sara = j(self._criar(usuario="sara", area="Suporte"))
        with self.SessionLocal() as s:
            s.add_all([
                Cliente(idcentral="a", cliente="A", estagio="onboarding", tem_implantacao=True, implantado=False,
                        responsavel_usuario_id=self.ana, implantador_usuario_id=self.ana, vendedor_usuario_id=self.caio),
                Cliente(idcentral="b", cliente="B", estagio="ongoing", responsavel_usuario_id=self.ana,
                        implantador_usuario_id=self.ana, implantado=True),  # implantação encerrada: não conta
                Cliente(idcentral="c", cliente="C", estagio="ongoing", responsavel_usuario_id=self.ana,
                        vendedor_usuario_id=self.caio),
            ])
            s.flush()
            churn = s.scalar(select(Cliente.id).where(Cliente.idcentral == "c"))
            s.add(ClienteChurn(cliente_id=churn, data_saida="2026-11-01"))  # churn: fora de tudo
            s.commit()

    def _put(self, uid, **dados):
        dados.setdefault("usuario", usuarios_sql.buscar_usuario_por_id(uid)["usuario"])
        return self.client.put(f"/api/app-usuarios/{uid}", json=dados)

    def test_contagem_na_lista(self):
        lista = {u["id"]: u for u in self.client.get("/api/app-usuarios").get_json()["usuarios"]}
        self.assertEqual(lista[self.ana]["clientes"], {"csm": 2, "implantador": 1, "comercial": 0})
        self.assertEqual(lista[self.caio]["clientes"], {"csm": 0, "implantador": 0, "comercial": 1})
        self.assertEqual(lista[self.sara]["clientes"], {"csm": 0, "implantador": 0, "comercial": 0})

    def test_desmarcar_fase_com_clientes_bloqueia(self):
        r = self._put(self.ana, carteira_fases=["onboarding", "ongoing"])  # tira implantacao (cliente A)
        self.assertEqual(r.status_code, 409)
        d = r.get_json()
        self.assertEqual(d["codigo"], "clientes_pendentes")
        self.assertEqual([(c["idcentral"], c["vinculo"]) for c in d["clientes"]], [("a", "implantador")])
        self.assertEqual(self._fases(UsuarioCarteiraFase, self.ana), ["implantacao", "onboarding", "ongoing"])
        r = self._put(self.ana, carteira_fases=["implantacao", "onboarding"])  # tira ongoing (cliente B)
        self.assertEqual([c["idcentral"] for c in r.get_json()["clientes"]], ["b"])
        # Fase sem cliente pode sair: tira o B do ongoing e tenta de novo.
        with self.SessionLocal() as s:
            s.get(Cliente, s.scalar(select(Cliente.id).where(Cliente.idcentral == "b"))).responsavel_usuario_id = None
            s.commit()
        self.assertEqual(self._put(self.ana, carteira_fases=["implantacao", "onboarding"]).status_code, 200)

    def test_desligar_carteira_e_trocar_area_bloqueiam(self):
        self.assertEqual(self._put(self.caio, tem_carteira=False).status_code, 409)
        self.assertEqual(self._put(self.caio, area="Suporte", tem_carteira=False).status_code, 409)
        self.assertEqual(self._put(self.ana, area="Comercial", tem_carteira=True, carteira_fases=[]).status_code, 409)
        # Editar outra coisa não bloqueia.
        self.assertEqual(self._put(self.caio, cargo="Gestor").status_code, 200)

    def test_desativar_com_clientes_bloqueia(self):
        r = self.client.put(f"/api/app-usuarios/{self.caio}/ativo", json={"ativo": False})
        self.assertEqual(r.status_code, 409)
        self.assertTrue(usuarios_sql.buscar_usuario_por_id(self.caio)["ativo"])
        self.assertEqual(self.client.put(f"/api/app-usuarios/{self.sara}/ativo", json={"ativo": False}).status_code, 200)

    def test_vinculo_ja_descoberto_nao_bloqueia(self):
        # Dado antigo: Sara (sem carteira) é CSM do cliente A. Editar a Sara
        # não pode travar por isso — só perda de cobertura bloqueia.
        with self.SessionLocal() as s:
            s.get(Cliente, s.scalar(select(Cliente.id).where(Cliente.idcentral == "a"))).responsavel_usuario_id = self.sara
            s.commit()
        self.assertEqual(self._put(self.sara, cargo="Analista").status_code, 200)


class FiltroResponsaveisTest(_BaseSql):
    """/api/responsaveis-filtro: carteira + responsáveis atuais + quem já foi."""

    def setUp(self):
        super().setUp()
        self._criar(usuario="ana", nome_responsavel="Ana", area="CS", tem_carteira=True, carteira_fases=["onboarding"])
        self._criar(usuario="caio", nome_responsavel="Caio", area="Comercial")
        self._criar(usuario="sara", nome_responsavel="Sara", area="Suporte")
        with self.SessionLocal() as s:
            s.add(Cliente(idcentral="a", cliente="A", csm_nome="Bia", implantador_nome="Ivo", vendedor_nome="Vera"))
            log = LogAuditoria(usuario_id="adm", acao="editar", entidade_tipo="cliente", entidade_id="1")
            log.mudancas = [
                LogAuditoriaMudanca(campo="csm", rotulo="CS", valor_de="Antigo CS", valor_para="Bia"),
                LogAuditoriaMudanca(campo="vendedor", rotulo="Vendedor", valor_de="Ex Vendedor", valor_para="Vera"),
                LogAuditoriaMudanca(campo="cliente", rotulo="Nome", valor_de="Nome velho", valor_para="A"),
            ]
            s.add(log)
            s.commit()

    def _nomes(self, tipo):
        r = self.client.get(f"/api/responsaveis-filtro?tipo={tipo}")
        return r.status_code, r.get_json()

    def test_cs(self):
        self.assertEqual(self._nomes("cs")[1]["nomes"], ["Ana", "Antigo CS", "Bia", "Ivo"])

    def test_comercial(self):
        self.assertEqual(self._nomes("comercial")[1]["nomes"], ["Caio", "Ex Vendedor", "Vera"])

    def test_tipo_invalido(self):
        self.assertEqual(self._nomes("xpto")[0], 400)


class TransferirCarteiraTest(_BaseSql):
    """Fase 4: transferência em massa, histórico, flag, notificação; exclusão."""

    def setUp(self):
        super().setUp()
        j = lambda r: r.get_json()["usuario"]["id"]
        self.ana = j(self._criar(usuario="ana", nome_responsavel="Ana", area="CS", tem_carteira=True,
                                 carteira_fases=["onboarding", "ongoing", "implantacao"]))
        self.bia = j(self._criar(usuario="bia", nome_responsavel="Bia", area="CS", tem_carteira=True,
                                 carteira_fases=["onboarding", "implantacao"]))
        self.sara = j(self._criar(usuario="sara", nome_responsavel="Sara", area="Suporte"))
        from models import Flag
        with self.SessionLocal() as s:
            on = Cliente(idcentral="on", cliente="On", estagio="onboarding", implantado=False,
                         responsavel_usuario_id=self.ana, csm_nome="Ana", implantador_usuario_id=self.ana)
            og = Cliente(idcentral="og", cliente="Og", estagio="ongoing", implantado=True,
                         responsavel_usuario_id=self.ana, csm_nome="Ana", implantador_usuario_id=self.ana)
            s.add_all([on, og])
            s.flush()
            from datetime import datetime, timezone
            agora = datetime.now(timezone.utc)
            s.add(Flag(cliente_id=on.id, nivel="red", status="nova", status_desde=agora, problema="x",
                       aberta_em=agora, responsavel_usuario_id=self.ana, responsavel_nome="Ana"))
            s.commit()
            self.on, self.og = on.id, og.id

    def _post(self, **d):
        return self.client.post("/api/clientes/transferir-responsavel", json=d)

    def test_simular_e_aplicar_csm(self):
        r = self._post(tipo="csm", origem_id=self.ana, destino_id=self.bia, simular=True).get_json()
        self.assertEqual([c["idcentral"] for c in r["transferiveis"]], ["on"])
        self.assertEqual([c["idcentral"] for c in r["inelegiveis"]], ["og"])  # Bia sem ongoing
        r = self._post(tipo="csm", origem_id=self.ana, destino_id=self.bia, motivo="Férias").get_json()
        self.assertEqual([t["cliente"] for t in r["transferidos"]], ["On"])
        from models import Flag, FlagEvento, HistoricoCliente, Notificacao
        with self.SessionLocal() as s:
            c = s.get(Cliente, self.on)
            self.assertEqual((c.responsavel_usuario_id, c.csm_nome), (self.bia, "Bia"))
            f = s.scalar(select(Flag))
            # Em implantação a flag é do implantador: transferir o CS não a leva.
            self.assertEqual(f.responsavel_nome, "Ana")
            self.assertEqual(s.scalars(select(FlagEvento)).all(), [])
            h = s.scalar(select(HistoricoCliente).where(HistoricoCliente.cliente_id == self.on))
            self.assertEqual((h.titulo, h.descricao, h.origem), ("CSM: Ana → Bia", "Férias", "Transferência em massa"))
            self.assertEqual(s.scalar(select(Notificacao.usuario_id)), self.bia)

    def test_implantador_so_implantacao_aberta(self):
        r = self._post(tipo="implantador", origem_id=self.ana, destino_id=self.bia).get_json()
        self.assertEqual([t["idcentral"] for t in r["transferidos"]], ["on"])
        from models import Flag, FlagEvento
        with self.SessionLocal() as s:  # e leva a flag aberta
            self.assertEqual(s.scalar(select(Flag.responsavel_usuario_id)), self.bia)
            ev = s.scalars(select(FlagEvento)).one()
            self.assertEqual((ev.tipo, ev.de, ev.para, ev.texto), ("responsavel", "Ana", "Bia", "Transferência de carteira"))

    def test_area_cs_so_para_cs(self):
        caio = self._criar(usuario="caio", nome_responsavel="Caio", area="Comercial").get_json()["usuario"]["id"]
        self.assertEqual(self._post(tipo="csm", origem_id=self.ana, destino_id=caio).status_code, 400)
        self.assertEqual(self._post(tipo="comercial", origem_id=self.ana, destino_id=caio).status_code, 400)

    def test_so_adm(self):
        with self.client.session_transaction() as s:
            s["app_usuario_perfil"] = "analista"
            s["app_usuario_admin"] = False
        self.assertEqual(self._post(tipo="csm", origem_id=self.ana, destino_id=self.bia).status_code, 403)

    def test_excluir_com_clientes_ou_historico_bloqueia(self):
        r = self.client.delete(f"/api/app-usuarios/{self.ana}")
        self.assertEqual((r.status_code, r.get_json()["codigo"]), (409, "usar_desativar"))
        self.assertEqual(self.client.delete(f"/api/app-usuarios/{self.sara}").status_code, 200)


def _carregar_migracao(nome):
    caminho = pathlib.Path(__file__).resolve().parent.parent / "migrations" / "versions" / nome
    spec = importlib.util.spec_from_file_location(nome[:-3], caminho)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


class MigracaoDadosTest(unittest.TestCase):
    """Roda upgrade/downgrade da a9d3f6c2e815 com a tabela usuarios como
    estava antes dela — sempre em SQLite e, se TESTE_PG_URL apontar pra um
    banco Postgres DESCARTÁVEL (nunca o do Render), também nele."""

    def test_upgrade_downgrade_sqlite(self):
        self._rodar(create_engine("sqlite:///:memory:", future=True))

    @unittest.skipUnless(os.environ.get("TESTE_PG_URL"), "TESTE_PG_URL não definida")
    def test_upgrade_downgrade_postgres(self):
        engine = create_engine(os.environ["TESTE_PG_URL"], future=True)
        self.assertNotIn("render.com", str(engine.url))
        with engine.begin() as conn:
            for t in ("usuario_supervisao_fases", "usuario_carteira_fases", "usuarios"):
                conn.execute(sa.text(f"DROP TABLE IF EXISTS {t}"))
        try:
            self._rodar(engine)
        finally:
            with engine.begin() as conn:
                conn.execute(sa.text("DROP TABLE IF EXISTS usuarios"))
            engine.dispose()

    def _rodar(self, engine):
        mig = _carregar_migracao("a9d3f6c2e815_perfil_usuario_carteira_supervisao.py")
        with engine.begin() as conn:
            conn.execute(sa.text(
                "CREATE TABLE usuarios (id VARCHAR PRIMARY KEY, usuario VARCHAR, usuario_norm VARCHAR, "
                "area VARCHAR, subarea VARCHAR, cargo VARCHAR, ativo BOOLEAN)"))
            insert = "INSERT INTO usuarios VALUES (:i, :u, :u, :a, :s, :c, :t)"
            linhas = [
                ("1", "luiz.felipe", "CS", "Ongoing", "Supervisor"),
                ("2", "rafaela", "CS", "Ongoing", "Supervisor"),
                ("3", "bia", "CS", "Implantação", "Analista"),
                ("4", "gil", "CS", "Onboarding", "Supervisor"),
                ("5", "caio", "Comercial", None, None),
                ("6", "sara", "Suporte", "Hardware", None),
                ("7", "zeca", "CS", None, None),
            ]
            for uid, login, area, sub, cargo in linhas:
                conn.execute(sa.text(insert), {"i": uid, "u": login, "a": area, "s": sub, "c": cargo, "t": True})
            with Operations.context(MigrationContext.configure(conn)):
                mig.upgrade()
            tem = dict(conn.execute(sa.text("SELECT id, tem_carteira FROM usuarios")).fetchall())
            carteira = sorted(conn.execute(sa.text("SELECT usuario_id, fase FROM usuario_carteira_fases")).fetchall())
            supervisao = sorted(conn.execute(sa.text("SELECT usuario_id, fase FROM usuario_supervisao_fases")).fetchall())
            self.assertEqual({k: bool(v) for k, v in tem.items()},
                             {"1": True, "2": True, "3": True, "4": True, "5": True, "6": False, "7": False})
            self.assertEqual(carteira, [("1", "ongoing"), ("2", "ongoing"), ("3", "implantacao"), ("4", "onboarding")])
            self.assertEqual(supervisao, [("1", "onboarding"), ("2", "ongoing"), ("4", "onboarding")])
            with self.assertRaises(sa.exc.IntegrityError), conn.begin_nested():  # CHECK
                conn.execute(sa.text("INSERT INTO usuario_carteira_fases VALUES ('1', 'xpto')"))
            with self.assertRaises(sa.exc.IntegrityError), conn.begin_nested():  # PK composta
                conn.execute(sa.text("INSERT INTO usuario_carteira_fases VALUES ('1', 'ongoing')"))
            with Operations.context(MigrationContext.configure(conn)):
                mig.downgrade()
            tabelas = set(sa.inspect(conn).get_table_names())
            self.assertNotIn("usuario_carteira_fases", tabelas)
            self.assertNotIn("tem_carteira", {c["name"] for c in sa.inspect(conn).get_columns("usuarios")})
            self.assertEqual(conn.execute(sa.text("SELECT subarea FROM usuarios WHERE id='3'")).scalar(), "Implantação")


if __name__ == "__main__":
    unittest.main()


class TestLiberarCsmForaDaFase(_BaseSql):
    def test_libera_so_quem_nao_cobre_a_fase(self):
        import transferencia_sql
        from db_sql import obter_sessao
        from models import Cliente
        with obter_sessao() as s:
            u = Usuario(id="u-fase", usuario="ufase", usuario_norm="ufase", senha_hash="x",
                        perfil="analista", area="CS", tem_carteira=True, nome_responsavel="Ufase")
            s.add(u)
            s.flush()
            s.add(UsuarioCarteiraFase(usuario_id="u-fase", fase="onboarding"))
            s.add_all([Cliente(idcentral="lf1", cliente="Fica", estagio="onboarding",
                               responsavel_usuario_id="u-fase", csm_nome="Ufase"),
                       Cliente(idcentral="lf2", cliente="Sai", estagio="ongoing",
                               responsavel_usuario_id="u-fase", csm_nome="Ufase")])
        lib = transferencia_sql.liberar_csm_fora_da_fase()
        self.assertEqual([l["idcentral"] for l in lib if l["idcentral"].startswith("lf")], ["lf2"])
        with obter_sessao() as s:
            sai = s.query(Cliente).filter_by(idcentral="lf2").one()
            self.assertIsNone(sai.responsavel_usuario_id)
            self.assertEqual(sai.csm_nome, "")


class NomeExibicaoMinhaContaTest(_BaseSql):
    """Responsável por código (2026-12-15): a própria pessoa edita o nome de
    exibição em Minha conta; os clientes ligados pelo código acompanham."""

    def setUp(self):
        super().setUp()
        j = lambda r: r.get_json()["usuario"]["id"]
        self.ana = j(self._criar(usuario="ana", nome_responsavel="Ana", area="CS", tem_carteira=True,
                                 carteira_fases=["implantacao", "onboarding", "ongoing"]))
        self._criar(usuario="bia", nome_responsavel="Bia", area="CS")
        with self.SessionLocal() as s:
            s.add(Cliente(idcentral="a", cliente="A", estagio="onboarding", csm_nome="Ana",
                          responsavel_usuario_id=self.ana))
            s.add(Cliente(idcentral="x", cliente="X", estagio="ongoing", csm_nome="Ex comercial"))
            s.commit()
        with self.client.session_transaction() as s:
            s["app_usuario_id"] = self.ana
            s["app_usuario_nome"] = "ana"

    def _put(self, **dados):
        return self.client.put("/api/app-usuario/perfil", json=dados)

    def _csm(self, idcentral):
        with self.SessionLocal() as s:
            return s.scalar(select(Cliente.csm_nome).where(Cliente.idcentral == idcentral))

    def test_troca_nome_propaga_aos_clientes(self):
        r = self._put(nome_responsavel="Ana Souza", nome="Ana", sobrenome="Souza")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["perfil"]["nome_responsavel"], "Ana Souza")
        self.assertEqual(self._csm("a"), "Ana Souza")
        self.assertEqual(self._csm("x"), "Ex comercial")  # sem código: intacto
        self.assertEqual(usuarios_sql.nome_exibicao_por_id(self.ana), "Ana Souza")
        with self.client.session_transaction() as s:
            self.assertEqual(s["app_usuario_responsavel"], "Ana Souza")

    def test_nome_repetido_bloqueia(self):
        r = self._put(nome_responsavel="bia")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self._csm("a"), "Ana")

    def test_nome_vazio_bloqueia(self):
        self.assertEqual(self._put(nome_responsavel="  ").status_code, 400)

    def test_sem_campo_mantem_nome(self):
        self.assertEqual(self._put(nome="Ana").status_code, 200)
        self.assertEqual(self._csm("a"), "Ana")
