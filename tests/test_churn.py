"""Registro de churn pela Ficha (2026-12-05): rotas /api/clientes/<id>/churn,
fase automática como "tipo", validação, edição sem perder o registro
original, auditoria só do que mudou, desfazer, permissão e ligação com a
flag aberta."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import app
import cliente_documentos_sql
import clientes_sql
import credenciais_sql
import db_sql
import flags_sql
import impedimentos_sql
import migracoes_sql
import objetivos_sql
import rotas.crm
from models import (Base, Cliente, ClienteChurn, ClienteObjetivo, ClienteObjetivoImpedimento, Migracao,
                    Usuario)

AUTOR = ("u1", "Ana")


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
            s.add(Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"))
            s.flush()
            # Em implantação (tem_implantacao padrão, não implantado).
            s.add(Cliente(idcentral="c1", cliente="Central Impl", estagio="onboarding"))
            s.add(Cliente(idcentral="c2", cliente="Central Onb", estagio="onboarding", implantado=True))
            s.add(Cliente(idcentral="c3", cliente="Central Ong", estagio="ongoing", implantado=True))
            s.commit()
            ids = {c.idcentral: c.id for c in s.scalars(select(Cliente))}
        self.impl, self.onb, self.ong = ids["c1"], ids["c2"], ids["c3"]

        self.client = app.app.test_client()
        self._login("analista")
        p = patch.object(rotas.crm, "registrar_acao")
        self.reg = p.start()
        self.addCleanup(p.stop)

    def _login(self, perfil):
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = perfil

    def _registrar(self, cid, **extra):
        corpo = {"data_saida": "2026-12-01", "motivo_cancelamento": "Fechamento da empresa", **extra}
        return self.client.put(f"/api/clientes/{cid}/churn", json=corpo)

    def _churn_bd(self, cid):
        with self.SessionLocal() as s:
            return s.get(ClienteChurn, cid)


class ChurnFaseTest(_Base):

    def test_fase_automatica_nos_tres_casos_e_tipo_do_corpo_ignorado(self):
        for cid, esperado in ((self.impl, "Implantação"), (self.onb, "Onboarding"), (self.ong, "Ongoing")):
            r = self._registrar(cid, tipo="Inventado")
            self.assertEqual(r.status_code, 200, r.get_json())
            self.assertTrue(r.get_json()["novo"])
            self.assertEqual(r.get_json()["churn"]["tipo"], esperado)
            self.assertEqual(self._churn_bd(cid).tipo, esperado)

    def test_get_traz_cliente_fase_e_churn(self):
        d = self.client.get(f"/api/clientes/{self.impl}/churn").get_json()
        self.assertEqual(d["cliente"], {"id": self.impl, "nome": "Central Impl", "idcentral": "c1"})
        self.assertEqual(d["fase"], "Implantação")
        self.assertIsNone(d["churn"])
        self.assertEqual(d["motivos"], list(clientes_sql.CHURN_MOTIVOS))
        self._registrar(self.impl)
        d = self.client.get(f"/api/clientes/{self.impl}/churn").get_json()
        self.assertEqual(d["churn"]["motivo_cancelamento"], "Fechamento da empresa")
        self.assertEqual(d["churn"]["registrado_por"], "Ana")
        self.assertEqual(self.client.get("/api/clientes/9999/churn").status_code, 404)

    def test_servico_devolve_none_pra_cliente_inexistente(self):
        self.assertIsNone(clientes_sql.registrar_churn(9999, {"data_saida": "2026-12-01"}))


class ChurnValidacaoTest(_Base):

    def test_obrigatorios_no_registro(self):
        r = self.client.put(f"/api/clientes/{self.impl}/churn", json={"motivo_cancelamento": "x"})
        self.assertEqual(r.status_code, 400)
        r = self.client.put(f"/api/clientes/{self.impl}/churn", json={"data_saida": "01/12/2026", "motivo_cancelamento": "x"})
        self.assertEqual(r.status_code, 400)
        r = self.client.put(f"/api/clientes/{self.impl}/churn", json={"data_saida": "2026-12-01", "motivo_cancelamento": "  "})
        self.assertEqual(r.status_code, 400)
        self.assertIsNone(self._churn_bd(self.impl))
        self.reg.assert_not_called()

    def test_boleto_invalido(self):
        for valor in ("abc", -1, "-0.5", "nan", "inf"):
            r = self._registrar(self.impl, boleto_valor=valor)
            self.assertEqual(r.status_code, 400, valor)
        self.assertIsNone(self._churn_bd(self.impl))
        r = self._registrar(self.impl, boleto_valor="199,90")
        self.assertEqual(r.get_json()["churn"]["boleto_valor"], 199.9)

    def test_motivo_nunca_vazio_na_edicao(self):
        self._registrar(self.impl)
        r = self.client.put(f"/api/clientes/{self.impl}/churn", json={"motivo_cancelamento": ""})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self._churn_bd(self.impl).motivo_cancelamento, "Fechamento da empresa")


class ChurnMotivoListaTest(_Base):
    """Motivo em lista fechada + detalhe em texto livre (2026-12-06)."""

    def test_motivo_fora_da_lista_recusado(self):
        r = self._registrar(self.impl, motivo_cancelamento="Fechou a empresa")
        self.assertEqual(r.status_code, 400)
        self.assertIn("lista", r.get_json()["error"])
        self.assertIsNone(self._churn_bd(self.impl))

    def test_todos_os_motivos_da_lista_aceitos(self):
        self.assertEqual(len(clientes_sql.CHURN_MOTIVOS), 12)
        for motivo in clientes_sql.CHURN_MOTIVOS:
            r = self._registrar(self.impl, motivo_cancelamento=motivo)
            self.assertEqual(r.status_code, 200, motivo)

    def test_detalhe_gravado_auditado_e_na_listagem(self):
        r = self._registrar(self.impl, motivo_detalhe="Cliente vendeu a frota")
        self.assertEqual(r.get_json()["churn"]["motivo_detalhe"], "Cliente vendeu a frota")
        self.reg.reset_mock()
        self.client.put(f"/api/clientes/{self.impl}/churn", json={"motivo_detalhe": "Vendeu metade da frota"})
        [m] = self.reg.call_args.kwargs["mudancas"]
        self.assertEqual((m["campo"], m["rotulo"]), ("motivo_detalhe", "Detalhe do motivo"))
        [linha] = clientes_sql.listar_churns()
        self.assertEqual((linha["motivo_cancelamento"], linha["motivo_detalhe"]),
                         ("Fechamento da empresa", "Vendeu metade da frota"))

    def test_sem_categoria_obriga_escolher_ao_editar_motivo(self):
        self._registrar(self.impl)
        with self.SessionLocal() as s:  # como fica um registro antigo depois da migração
            s.get(ClienteChurn, self.impl).motivo_cancelamento = ""
            s.commit()
        self.assertEqual(self.client.put(f"/api/clientes/{self.impl}/churn",
                                         json={"motivo_cancelamento": ""}).status_code, 400)
        self.assertEqual(self.client.put(f"/api/clientes/{self.impl}/churn",
                                         json={"boleto_valor": 10}).status_code, 200)
        self.assertEqual(self.client.put(f"/api/clientes/{self.impl}/churn",
                                         json={"motivo_cancelamento": "Falha interna"}).status_code, 200)

    def test_formulario_recebe_os_12_motivos(self):
        # O formulário é React desde 2026-12-16 (ModalRegistrarChurn.tsx):
        # as opções do select vêm do GET, não mais do template.
        self._login("adm")
        motivos = self.client.get(f"/api/clientes/{self.impl}/churn").get_json()["motivos"]
        self.assertEqual(len(motivos), 12)


class ChurnEdicaoTest(_Base):

    def test_edicao_mantem_tipo_e_registro_e_audita_so_o_que_mudou(self):
        self._registrar(self.impl, boleto_valor=100)
        original = self._churn_bd(self.impl)
        self.reg.reset_mock()
        # Cliente muda de fase depois do cancelamento: o tipo não acompanha.
        with self.SessionLocal() as s:
            s.get(Cliente, self.impl).estagio = "ongoing"
            s.commit()
        self._login("adm")
        with self.client.session_transaction() as s:
            s["app_usuario_nome"] = "Outra Pessoa"
        r = self.client.put(f"/api/clientes/{self.impl}/churn", json={
            "data_saida": "2026-12-03", "motivo_cancelamento": "Fechamento da empresa",
            "motivo_csm": "Sem contato", "boleto_valor": 100, "tipo": "Ongoing",
        })
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertFalse(r.get_json()["novo"])
        depois = self._churn_bd(self.impl)
        self.assertEqual(depois.tipo, "Implantação")
        self.assertEqual((depois.registrado_por, depois.registrado_em), (original.registrado_por, original.registrado_em))
        self.assertEqual(depois.motivo_cliente, "")  # ausente no corpo: fica como está

        self.reg.assert_called_once()
        kw = self.reg.call_args.kwargs
        self.assertEqual((kw["acao"], kw["entidade_tipo"], kw["titulo"], kw["cliente_id"]),
                         ("editar", "churn", "Cancelamento editado", self.impl))
        self.assertEqual(
            [(m["campo"], m["valor_de"], m["valor_para"]) for m in kw["mudancas"]],
            [("data_saida", "01/12/2026", "03/12/2026"), ("motivo_csm", "", "Sem contato")],
        )

    def test_edicao_sem_mudanca_nao_audita(self):
        self._registrar(self.impl)
        self.reg.reset_mock()
        self.assertEqual(self._registrar(self.impl).status_code, 200)
        self.reg.assert_not_called()

    def test_auditoria_do_registro_e_do_boleto_em_reais(self):
        self._registrar(self.impl)
        kw = self.reg.call_args.kwargs
        self.assertEqual((kw["acao"], kw["entidade_tipo"], kw["cliente_id"]), ("criar", "churn", self.impl))
        self.assertEqual(kw["titulo"], "Cancelamento registrado (saída em 01/12/2026)")
        self.client.put(f"/api/clientes/{self.impl}/churn", json={"boleto_valor": "1234.5"})
        [m] = self.reg.call_args.kwargs["mudancas"]
        self.assertEqual((m["valor_de"], m["valor_para"]), ("", "R$ 1.234,50"))


class ChurnDesfazerEPermissaoTest(_Base):

    def test_desfazer(self):
        self._registrar(self.impl)
        r = self.client.delete(f"/api/clientes/{self.impl}/churn")
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertIsNone(self._churn_bd(self.impl))
        self.assertEqual(self.reg.call_args.kwargs["titulo"], "Cancelamento desfeito — cliente voltou a ser ativo")
        self.assertEqual(self.client.delete(f"/api/clientes/{self.impl}/churn").status_code, 400)

    def test_visualizacao_le_mas_nao_altera(self):
        self._registrar(self.impl)
        self._login("visualizacao")
        self.assertEqual(self.client.get(f"/api/clientes/{self.impl}/churn").status_code, 200)
        self.assertEqual(self._registrar(self.onb).status_code, 403)
        self.assertEqual(self.client.delete(f"/api/clientes/{self.impl}/churn").status_code, 403)
        self.assertIsNone(self._churn_bd(self.onb))
        self.assertIsNotNone(self._churn_bd(self.impl))

    def test_registrar_encerra_flag_aberta_como_virou_churn(self):
        f = flags_sql.abrir(self.ong, "red", "Reclamação", AUTOR)
        self.assertEqual(self._registrar(self.ong).status_code, 200)
        enc = flags_sql.obter(f["id"])
        self.assertEqual(enc["desfecho"], "virou_churn")
        self.assertFalse(enc["aberta"])
        # desfazer não reabre
        self.client.delete(f"/api/clientes/{self.ong}/churn")
        self.assertIsNone(flags_sql.ocorrencia_aberta(self.ong))


class CanceladoForaDosDashboardsTest(_Base):
    """Cliente cancelado não fica atrasado nem conta na situação atual dos
    dashboards (2026-12-05); o que ele já concluiu segue no histórico."""

    def setUp(self):
        super().setUp()
        antigo = datetime.now(timezone.utc) - timedelta(days=90)
        with self.SessionLocal() as s:
            for cid in (self.impl, self.onb):
                atrasado = ClienteObjetivo(cliente_id=cid, nome="Telemetria", prazo_dias=10, criado_em=antigo)
                s.add_all([atrasado, ClienteObjetivo(cliente_id=cid, nome="Vídeo", feito=True,
                                                    concluido_em=antigo.date().isoformat(), criado_em=antigo)])
                s.flush()
                s.add(ClienteObjetivoImpedimento(
                    cliente_objetivo_id=atrasado.id, categoria="Infra",
                    responsabilidade=impedimentos_sql.RESPONSABILIDADES[0],
                    data_inicio=antigo.date().isoformat(), status="ativo"))
                s.add(Migracao(cliente_id=cid, status="em_andamento"))
            s.commit()
        self._registrar(self.impl)  # impl cancelado; onb segue ativo

    def test_objetivos_atrasados_e_pendentes_so_de_ativo(self):
        self.assertEqual([o["cliente_id"] for o in objetivos_sql.listar_objetivos_atrasados()], [self.onb])
        est = objetivos_sql.estatisticas_dashboard_implantacao()
        self.assertEqual(est["total_objetivos_atrasados"], 1)
        [tele] = [r for r in est["ranking_objetivos"] if r["nome"] == "Telemetria"]
        self.assertEqual((tele["atrasados"], tele["pendentes"], tele["usados"]), (1, 1, 2))  # uso = histórico
        [video] = [r for r in est["ranking_objetivos"] if r["nome"] == "Vídeo"]
        self.assertEqual(video["concluidos"], 2)  # concluído pelo cancelado continua
        por_nome = {c["cliente_id"]: c["atrasado"] for c in objetivos_sql.clientes_por_objetivo_nome("Telemetria")}
        self.assertEqual(por_nome, {self.impl: False, self.onb: True})

    def test_sem_objetivo_bate_com_drill_down(self):
        est = objetivos_sql.estatisticas_dashboard_implantacao()
        ids = {c["cliente_id"] for c in objetivos_sql.listar_clientes_sem_objetivo_especifico()}
        self.assertNotIn(self.impl, ids)
        self.assertEqual(est["clientes_sem_objetivo"], len(ids))

    def test_impedimentos_ativos_so_de_ativo(self):
        est = impedimentos_sql.estatisticas_dashboard_impedimentos()
        self.assertEqual(est["total_ativos"], 1)
        self.assertEqual([c["cliente_id"] for c in est["clientes_mais_atrasados"]], [self.onb])

        ativos = impedimentos_sql.listar_por_filtro(so_ativos=True)
        self.assertEqual([i["idcentral"] for i in ativos], ["c2"])  # a lista bate com o número
        self.assertEqual(len(impedimentos_sql.listar_por_filtro()), 2)

    def test_clientes_para_destravar_junta_atraso_e_impedimento(self):
        with self.SessionLocal() as s:
            so_impedido = ClienteObjetivo(cliente_id=self.ong, nome="App", criado_em=datetime.now(timezone.utc))
            s.add(so_impedido)
            s.flush()
            s.add(ClienteObjetivoImpedimento(cliente_objetivo_id=so_impedido.id, categoria="Outro",
                                             responsabilidade="terceiro", data_inicio="", status="ativo"))
            s.commit()
        est = self.client.get("/api/dashboard-implantacao").get_json()
        linhas = est["clientes_para_destravar"]
        self.assertEqual([c["cliente_id"] for c in linhas], [self.onb, self.ong])  # cancelado fora, atraso primeiro
        self.assertEqual((linhas[0]["atrasados"], linhas[0]["objetivo_mais_atrasado"]), (1, "Telemetria"))
        self.assertGreater(linhas[0]["maior_atraso_dias"], 70)
        self.assertEqual(linhas[0]["impedimentos"], [{"categoria": "Infra", "responsabilidade": "cliente"}])
        self.assertGreater(linhas[0]["dias_impedimento"], 80)
        self.assertEqual(linhas[0]["maior_impedimento"]["categoria"], "Infra")
        self.assertEqual((linhas[1]["atrasados"], linhas[1]["dias_impedimento"]), (0, 0))  # sem data ainda aparece

    def test_para_destravar_ordena_pelo_maior_entre_atraso_e_impedimento(self):
        hoje = datetime.now(timezone.utc)
        with self.SessionLocal() as s:
            o = ClienteObjetivo(cliente_id=self.ong, nome="App", criado_em=hoje)
            s.add(o)
            s.flush()
            for categoria, dias in (("Outro", 20), ("Falta de retorno", 200)):
                s.add(ClienteObjetivoImpedimento(
                    cliente_objetivo_id=o.id, categoria=categoria, responsabilidade="cliente", status="ativo",
                    data_inicio=(hoje - timedelta(days=dias)).date().isoformat()))
            s.commit()
        linhas = self.client.get("/api/dashboard-implantacao").get_json()["clientes_para_destravar"]
        self.assertEqual([c["cliente_id"] for c in linhas], [self.ong, self.onb])
        self.assertEqual(linhas[0]["maior_impedimento"]["categoria"], "Falta de retorno")

    def test_ttfv_conta_dentro_da_meta_e_lista_todos_os_objetivos(self):
        hoje = datetime.now(timezone.utc).date()
        with self.SessionLocal() as s:
            for cid, dias in ((self.onb, 10), (self.ong, 30)):
                s.get(Cliente, cid).data_entrada = (hoje - timedelta(days=100)).isoformat()
                s.add(ClienteObjetivo(cliente_id=cid, nome="Primeiro", feito=True,
                                      concluido_em=(hoje - timedelta(days=100 - dias)).isoformat()))
            s.add_all([ClienteObjetivo(cliente_id=self.ong, nome=f"Objetivo {i}") for i in range(12)])
            s.commit()
        est = objetivos_sql.estatisticas_dashboard_implantacao()
        self.assertEqual((est["ttfv_pct_dentro_meta"], est["ttfv_amostra"]), (50, 2))
        self.assertEqual(len(est["ranking_objetivos"]), 15)

    def test_migracoes_do_cancelado_nao_contam(self):
        por_status, total = migracoes_sql.contar_por_status(["em_andamento"], "em_andamento")
        self.assertEqual((por_status["em_andamento"], total), (1, 1))
        self.client.delete(f"/api/clientes/{self.impl}/churn")  # desfez: volta a contar
        self.assertEqual(migracoes_sql.contar_por_status(["em_andamento"], "em_andamento")[1], 2)


class FichaTrazChurnTest(_Base):

    def test_api_ficha_inclui_churn(self):
        with patch.object(credenciais_sql, "obter_credencial_cliente", return_value=None), \
             patch.object(cliente_documentos_sql, "listar_metadados", return_value=[]):
            d = self.client.get("/api/ficha/c3").get_json()
            self.assertIsNone(d["implantacao"]["churn"])
            self._registrar(self.ong)
            d = self.client.get("/api/ficha/c3").get_json()
        self.assertEqual(d["implantacao"]["churn"]["tipo"], "Ongoing")


if __name__ == "__main__":
    unittest.main()


class PlanilhaChurnPorCabecalhoTest(unittest.TestCase):
    """Aba CHURNS lida pelo texto do cabeçalho (2026-12-06): a coluna "ANO"
    não vira número do decisor e "Soma das perdas" não vira ID central."""

    CABECALHO = ["Cliente", "Tipo", "Persona", "Situação", "Decisor", "ANO", "Data de entrada",
                 "Data de saida", "Mêses", "Objetivo da contratação", "CSM", "Vendedor", "Motivo",
                 "Motivo declarado pelo cliente", "Motivo declarado pelo CSM",
                 "Motivo declarado pelo Financeiro", "Motivo declarado pelo Comercial",
                 "Ultimo boleto", "Soma das perdas por contrato (<12 mês)",
                 "Soma das perdas recorrentes (>12m)"]
    LINHA = ["Transportes X", "Ongoing", "Frotista", "Cancelado", "Fulano", "2026", "10/01/2024",
             "15/03/2026", "26", "Rastrear", "Bia", "Caio", "Falha interna", "cli", "csm", "fin",
             "com", "R$ 1.234,50", "4321", "999"]

    def _carregar(self, linhas):
        import pandas as pd
        with patch.object(rotas.crm, "_buscar_planilha_churn", return_value=pd.DataFrame(linhas)):
            return rotas.crm._carregar_churn_registros()

    def test_campos_pelo_cabecalho(self):
        [r] = self._carregar([self.CABECALHO, self.LINHA])
        self.assertEqual(r["nome"], "Transportes X")
        self.assertEqual(r["data_entrada"], "10/01/2024")
        self.assertEqual(r["data_saida_iso"], "2026-03-15")
        self.assertEqual(r["meses_casa"], 26)
        self.assertEqual(r["motivo_cancelamento"], "Falha interna")
        self.assertEqual(r["motivo_comercial"], "com")
        self.assertEqual(r["boleto_valor"], 1234.5)
        self.assertEqual(r["idcentral"], "")
        self.assertEqual(r["numero"], "")

    def test_colunas_em_outra_ordem_e_cabecalho_faltando(self):
        cab = list(reversed(self.CABECALHO))
        linha = list(reversed(self.LINHA))
        sem_motivo = [c for c in cab if c != "Motivo"]
        linha_sem = [v for c, v in zip(cab, linha) if c != "Motivo"]
        [r] = self._carregar([cab, linha])
        self.assertEqual((r["nome"], r["csm"], r["motivo_cancelamento"]), ("Transportes X", "Bia", "Falha interna"))
        [r] = self._carregar([sem_motivo, linha_sem])
        self.assertEqual((r["nome"], r["motivo_cancelamento"]), ("Transportes X", ""))

    def test_linha_sem_cliente_e_ignorada(self):
        vazia = [""] * len(self.CABECALHO)
        self.assertEqual(len(self._carregar([self.CABECALHO, vazia, self.LINHA])), 1)


class MigracaoMotivoDetalheTest(unittest.TestCase):
    """a4d9e2c7b318: texto livre vai pro detalhe; motivo da lista fica."""

    def test_upgrade_e_downgrade(self):
        import importlib.util
        import pathlib
        import sqlalchemy as sa
        from alembic.migration import MigrationContext
        from alembic.operations import Operations
        nome = "a4d9e2c7b318_churn_motivo_detalhe.py"
        caminho = pathlib.Path(__file__).resolve().parent.parent / "migrations" / "versions" / nome
        spec = importlib.util.spec_from_file_location(nome[:-3], caminho)
        mig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mig)
        self.assertEqual(mig.MOTIVOS, clientes_sql.CHURN_MOTIVOS)

        engine = create_engine("sqlite:///:memory:", future=True)
        self.addCleanup(engine.dispose)
        with engine.begin() as conn:
            conn.execute(sa.text("CREATE TABLE cliente_churn (cliente_id INTEGER PRIMARY KEY, "
                                 "motivo_cancelamento TEXT NOT NULL DEFAULT '')"))
            conn.execute(sa.text("INSERT INTO cliente_churn VALUES (1, 'Cliente vendeu a frota'), "
                                 "(2, 'Falha interna'), (3, '')"))
            with Operations.context(MigrationContext.configure(conn)):
                mig.upgrade()
            linhas = conn.execute(sa.text("SELECT cliente_id, motivo_cancelamento, motivo_detalhe "
                                          "FROM cliente_churn ORDER BY cliente_id")).all()
            self.assertEqual([tuple(x) for x in linhas],
                             [(1, "", "Cliente vendeu a frota"), (2, "Falha interna", ""), (3, "", "")])
            with Operations.context(MigrationContext.configure(conn)):
                mig.downgrade()
            linhas = conn.execute(sa.text("SELECT * FROM cliente_churn ORDER BY cliente_id")).all()
            self.assertEqual([tuple(x) for x in linhas],
                             [(1, "Cliente vendeu a frota"), (2, "Falha interna"), (3, "")])


class ChurnBaseMensalTest(_Base):
    """Base ativa no início de cada mês, para a taxa de churn (2026-12-06)."""

    def setUp(self):
        super().setUp()
        with self.SessionLocal() as s:
            # c1 sem entrada (conta desde sempre); c2 entra em 15/01/2025; c3 em 2024.
            s.get(Cliente, self.onb).data_entrada = "2025-01-15"
            s.get(Cliente, self.ong).data_entrada = "2024-06-10"
            s.add(Cliente(idcentral="c4", cliente="Saiu", estagio="ongoing", data_entrada="2024-01-01"))
            s.add(Cliente(idcentral="c5", cliente="Anunciado", estagio="ongoing", data_entrada="2024-01-01"))
            s.commit()
            c4 = s.scalars(select(Cliente.id).where(Cliente.idcentral == "c4")).one()
            c5 = s.scalars(select(Cliente.id).where(Cliente.idcentral == "c5")).one()
            s.add(ClienteChurn(cliente_id=c4, data_saida="2025-02-10", registrado_em="x", registrado_por="Importação da aba CHURNS"))
            s.add(ClienteChurn(cliente_id=c5, data_saida="2025-05-20", registrado_em="x", registrado_por="Ana"))
            s.commit()

    def test_base_por_mes(self):
        from datetime import date
        d = clientes_sql.base_ativa_mensal(hoje=date(2025, 4, 3))
        base = {m["mes"]: m["base"] for m in d["meses"]}
        # Começa no corte (jan/2025): o 1º cancelamento (fev) é depois dele.
        self.assertEqual(list(base), ["2025-01", "2025-02", "2025-03", "2025-04"])
        # jan: c1 (sem entrada), c3, c4, c5 = 4 (c2 entrou em 15/01, ainda não).
        # fev: + c2, c4 sai em fev mas ainda conta no início = 5. mar: sem c4 = 4.
        self.assertEqual(base, {"2025-01": 4, "2025-02": 5, "2025-03": 4, "2025-04": 4})
        self.assertEqual(d["mes_atual"], "2025-04")
        self.assertEqual(d["corte"], "2025-01")
        self.assertTrue(d["corte_confirmado"])
        # Só o c1 está sem entrada (e não cancelou).
        self.assertEqual(d["sem_entrada"], 1)

    def test_saida_anunciada_no_futuro_continua_na_base(self):
        from datetime import date
        d = clientes_sql.base_ativa_mensal(hoje=date(2025, 4, 3))
        # c5 sai em maio (depois de "hoje"): continua na base de abril, e o mês
        # de saída dele não puxa a lista pra frente.
        self.assertEqual(d["meses"][-1], {"mes": "2025-04", "base": 4})

    def test_comeca_no_primeiro_cancelamento_antes_do_corte(self):
        from datetime import date
        with self.SessionLocal() as s:
            s.add(ClienteChurn(cliente_id=self.ong, data_saida="2024-11-05", registrado_em="x", registrado_por="Ana"))
            s.commit()
        d = clientes_sql.base_ativa_mensal(hoje=date(2025, 1, 10))
        self.assertEqual([m["mes"] for m in d["meses"]], ["2024-11", "2024-12", "2025-01"])

    def test_rota_e_registrado_por_na_listagem(self):
        r = self.client.get("/api/churn/base-mensal")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.get_json()["ok"])
        self.assertIn("meses", r.get_json())
        por = {x["nome"]: x["registrado_por"] for x in self.client.get("/api/churn").get_json()["registros"]}
        self.assertEqual(por, {"Saiu": "Importação da aba CHURNS", "Anunciado": "Ana"})
