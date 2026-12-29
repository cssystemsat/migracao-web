"""Flags como ocorrência (fase 1): serviço flags_sql mantém Cliente.flag
sincronizado, uma aberta por cliente, mudança de nível sem ocorrência nova,
encerramento, correção de data, acompanhantes sugeridos por fase, ganchos de
churn e o formulário/rota antiga sem gravar flag direto."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import flags_sql
import indicadores_dashboard
import meu_painel_sql
import notificacoes_sql
import objetivos_sql
import rotas.clientes
import rotas.crm
from models import Base, Cliente, ClienteChurn, Flag, FlagEvento, Usuario, UsuarioSupervisaoFase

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
            s.add_all([
                Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"),
                # Supervisor do Onboarding com carteira Ongoing: vale a
                # supervisão, não a subárea.
                Usuario(id="sup-on", usuario="luiz", usuario_norm="luiz", senha_hash="x", nome="Luiz",
                        area="CS", cargo="Supervisor"),
                Usuario(id="sup-og", usuario="rafa", usuario_norm="rafa", senha_hash="x", nome="Rafa",
                        area="CS", cargo="Supervisor"),
                Usuario(id="sup-inativo", usuario="x", usuario_norm="x", senha_hash="x", nome="X",
                        area="CS", ativo=False),
                Usuario(id="csm", usuario="bia", usuario_norm="bia", senha_hash="x", nome="Bia", area="CS"),
            ])
            s.flush()
            s.add_all([UsuarioSupervisaoFase(usuario_id="sup-on", fase="onboarding"),
                       UsuarioSupervisaoFase(usuario_id="sup-og", fase="ongoing"),
                       UsuarioSupervisaoFase(usuario_id="sup-inativo", fase="onboarding")])
            s.flush()
            s.add(Cliente(idcentral="c1", cliente="Central A", estagio="onboarding",
                          responsavel_usuario_id="csm", csm_nome="Bia"))
            s.add(Cliente(idcentral="c2", cliente="Central B", estagio="ongoing"))
            s.commit()
            self.c1 = s.scalar(select(Cliente).where(Cliente.idcentral == "c1")).id
            self.c2 = s.scalar(select(Cliente).where(Cliente.idcentral == "c2")).id

    def _cliente(self, cid):
        with self.SessionLocal() as s:
            return s.get(Cliente, cid)

    def _eventos(self, flag_id):
        with self.SessionLocal() as s:
            return [e.tipo for e in s.scalars(select(FlagEvento).where(FlagEvento.flag_id == flag_id).order_by(FlagEvento.id))]


class FlagsTest(_Base):

    def test_abrir_sincroniza_cliente_e_sugere_supervisor_da_fase(self):
        f = flags_sql.abrir(self.c1, "yellow", "Sem uso", AUTOR)
        self.assertEqual(self._cliente(self.c1).flag, "Yellow Flag")
        self.assertEqual(f["status"], "nova")
        self.assertEqual(f["responsavel_usuario_id"], "csm")
        self.assertEqual(f["responsavel_nome"], "Bia")
        self.assertEqual(sorted(a["id"] for a in f["acompanhantes"]), ["csm", "sup-on"])  # inativo fica fora
        self.assertEqual(f["caminho"], "yellow")
        self.assertEqual(self._eventos(f["id"]), ["abertura"])
        g = flags_sql.abrir(self.c2, "red", "Reclamação", AUTOR)
        self.assertEqual([a["id"] for a in g["acompanhantes"]], ["sup-og"])

    def test_listar_do_cliente_traz_eventos_em_ordem(self):
        f = flags_sql.abrir(self.c1, "yellow", "Sem uso", AUTOR)
        flags_sql.mudar_nivel(f["id"], "red", AUTOR)
        flags_sql.adicionar_nota(f["id"], "ligar amanhã", AUTOR)
        [item] = flags_sql.listar_do_cliente(self.c1)
        self.assertEqual([e["tipo"] for e in item["eventos"]], ["abertura", "mudou_nivel", "nota"])

    def test_sugestao_pela_fase_do_cliente(self):
        with self.SessionLocal() as s:
            s.add(Usuario(id="sup-impl", usuario="ivo", usuario_norm="ivo", senha_hash="x", area="CS"))
            s.flush()
            s.add(UsuarioSupervisaoFase(usuario_id="sup-impl", fase="implantacao"))
            s.commit()
            s.get(Cliente, self.c1).implantador_usuario_id = "u1"
            s.commit()
        # c1 em implantação: supervisor de Implantação + CSM + implantador.
        self.assertEqual(flags_sql.sugerir_para_cliente(self.c1), ["sup-impl", "csm", "u1"])
        with self.SessionLocal() as s:
            s.get(Cliente, self.c1).implantado = True
            s.commit()
        # Já implantado: Onboarding + CSM; implantador sai.
        self.assertEqual(flags_sql.sugerir_para_cliente(self.c1), ["sup-on", "csm"])
        # CSM que também é supervisor: sem repetição.
        with self.SessionLocal() as s:
            s.get(Cliente, self.c1).responsavel_usuario_id = "sup-on"
            s.commit()
        self.assertEqual(flags_sql.sugerir_para_cliente(self.c1), ["sup-on"])
        # Ongoing: supervisor do Ongoing + CSM.
        with self.SessionLocal() as s:
            c = s.get(Cliente, self.c1)
            c.estagio, c.responsavel_usuario_id = "ongoing", "csm"
            s.commit()
        self.assertEqual(flags_sql.sugerir_para_cliente(self.c1), ["sup-og", "csm"])

    def test_acompanhantes_manuais(self):
        f = flags_sql.abrir(self.c1, "red", "x", AUTOR, acompanhantes=["sup-og", "nao-existe"])
        self.assertEqual([a["id"] for a in f["acompanhantes"]], ["sup-og"])
        f = flags_sql.definir_acompanhantes(f["id"], [], AUTOR)
        self.assertEqual(f["acompanhantes"], [])

    def test_problema_obrigatorio_e_nivel_valido(self):
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.abrir(self.c1, "yellow", "   ", AUTOR)
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.abrir(self.c1, "verde", "x", AUTOR)
        self.assertEqual(self._cliente(self.c1).flag, "")

    def test_uma_aberta_por_cliente(self):
        flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.abrir(self.c1, "red", "y", AUTOR)
        # Índice único parcial também barra no banco.
        with self.assertRaises(IntegrityError):
            with self.SessionLocal() as s:
                s.add(Flag(cliente_id=self.c1, nivel="red", problema="z"))
                s.commit()

    def test_mudar_nivel_nao_cria_ocorrencia(self):
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        f = flags_sql.mudar_nivel(f["id"], "Red Flag", AUTOR)
        f = flags_sql.mudar_nivel(f["id"], "yellow", AUTOR)
        self.assertEqual(f["caminho"], "yellow>red>yellow")
        self.assertEqual(self._cliente(self.c1).flag, "Yellow Flag")
        self.assertEqual(len(flags_sql.listar_do_cliente(self.c1)), 1)
        self.assertEqual(self._eventos(f["id"]), ["abertura", "mudou_nivel", "mudou_nivel"])

    def test_mudar_status_e_resolvida_exige_encerrar(self):
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        f = flags_sql.mudar_status(f["id"], "tratativa", AUTOR)
        self.assertEqual(self._cliente(self.c1).flag_status, "tratativa")  # espelho legado
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.mudar_status(f["id"], "resolvida", AUTOR)

    def test_encerrar_limpa_cliente_e_guarda_historico(self):
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        flags_sql.mudar_nivel(f["id"], "red", AUTOR)
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.encerrar(f["id"], "", "resolvida", AUTOR)  # resolução obrigatória
        f = flags_sql.encerrar(f["id"], "Treinamento feito", "resolvida", AUTOR)
        c = self._cliente(self.c1)
        self.assertEqual((c.flag, c.flag_status, c.flag_problema), ("", "", ""))
        self.assertFalse(f["aberta"])
        self.assertEqual(f["caminho"], "yellow>red>resolvida")
        self.assertEqual(self._eventos(f["id"])[-1], "encerramento")
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.mudar_nivel(f["id"], "black", AUTOR)
        # Pode abrir outra depois de encerrar.
        flags_sql.abrir(self.c1, "black", "de novo", AUTOR)
        self.assertEqual(len(flags_sql.listar_do_cliente(self.c1)), 2)

    def test_dias_viram_a_meia_noite_de_sao_paulo(self):
        """Entre 21h e meia-noite já é o dia seguinte em UTC: a conta segue o
        dia de São Paulo e é a mesma na Ficha, na lista, no Meu painel e no
        Dashboard."""
        def sp(dia, hora, minuto=0):
            return datetime(2026, 12, dia, hora, minuto, tzinfo=flags_sql.FUSO_BR).astimezone(timezone.utc)

        fid = flags_sql.abrir(self.c1, "red", "x", AUTOR)["id"]
        usuario = {"id": "csm", "nome": "Bia"}
        casos = [
            (sp(20, 10), sp(22, 20, 59), 2),
            (sp(20, 10), sp(22, 21), 2),       # em UTC daria 3
            (sp(20, 10), sp(22, 23, 59), 2),
            (sp(20, 10), sp(23, 0), 3),        # meia-noite daqui: aí sim vira
            (sp(20, 23), sp(21, 10), 1),       # aberta às 23h: em UTC daria 0
            (sp(20, 22), sp(20, 23), 0),
        ]
        for aberta, agora, dias in casos:
            with self.subTest(aberta=aberta, agora=agora), patch.object(flags_sql, "_agora", return_value=agora):
                with self.SessionLocal() as s:
                    flag = s.get(Flag, fid)
                    flag.aberta_em = flag.status_desde = aberta
                    s.commit()
                hoje = agora.astimezone(flags_sql.FUSO_BR).date()
                ficha = flags_sql.listar_do_cliente(self.c1)[0]
                self.assertEqual((ficha["dias_em_flag"], ficha["dias_no_status"]), (dias, dias))
                self.assertEqual(flags_sql.resumo_abertas_por_cliente()[self.c1]["dias_em_flag"], dias)
                linha = next(c for c in meu_painel_sql.carteira(usuario, hoje)["clientes"] if c["flag"])
                self.assertEqual(linha["flag"]["dias"], dias)
                item = next(i for i in meu_painel_sql.fila_fazer_hoje(usuario, hoje) if i["origem"] == "flag")
                self.assertEqual(item["dias"], dias)
                with self.SessionLocal() as s:
                    self.assertEqual(indicadores_dashboard._flags_lista(s, [fid], agora)[0]["dias"], dias)

    def test_dias_da_flag_encerrada_a_noite(self):
        fid = flags_sql.abrir(self.c1, "red", "x", AUTOR)["id"]
        with self.SessionLocal() as s:
            flag = s.get(Flag, fid)
            flag.aberta_em = datetime(2026, 12, 20, 10, tzinfo=flags_sql.FUSO_BR).astimezone(timezone.utc)
            flag.encerrada_em = datetime(2026, 12, 22, 22, tzinfo=flags_sql.FUSO_BR).astimezone(timezone.utc)
            s.commit()
        self.assertEqual(flags_sql.listar_do_cliente(self.c1)[0]["dias_em_flag"], 2)

    def test_corrigir_data_e_dias(self):
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        with self.SessionLocal() as s:
            s.get(Flag, f["id"]).data_aproximada = True
            s.commit()
        dez_dias = (datetime.now(flags_sql.FUSO_BR) - timedelta(days=10)).date().isoformat()
        f = flags_sql.corrigir_data_abertura(f["id"], dez_dias, AUTOR)
        self.assertFalse(f["data_aproximada"])
        self.assertEqual(f["dias_em_flag"], 10)
        self.assertEqual(f["dias_no_status"], 0)  # status mudou hoje (abertura) — não recua
        self.assertIn("data_corrigida", self._eventos(f["id"]))
        amanha = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.corrigir_data_abertura(f["id"], amanha, AUTOR)

    def test_ganchos_churn(self):
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        flags_sql.mudar_nivel(f["id"], "red", AUTOR)
        enc = flags_sql.ao_registrar_churn(self.c1, AUTOR)
        self.assertEqual(enc["desfecho"], "virou_churn")
        self.assertEqual(enc["caminho"], "yellow>red>churn")
        self.assertEqual(self._cliente(self.c1).flag, "")
        self.assertIsNone(flags_sql.ao_registrar_churn(self.c1, AUTOR))  # nada aberto
        r = flags_sql.ao_desfazer_churn(self.c1, AUTOR)
        self.assertFalse(r["aberta"])  # não reabre
        self.assertEqual(self._eventos(f["id"])[-1], "churn_desfeito")

    def test_registro_de_churn_do_cliente_aciona_flag(self):
        import clientes_sql
        f = flags_sql.abrir(self.c1, "red", "x", AUTOR)
        self.assertTrue(clientes_sql.registrar_churn(self.c1, {"data_saida": "2026-12-01"}, "Ana", autor=AUTOR))
        enc = flags_sql.obter(f["id"])
        self.assertEqual(enc["desfecho"], "virou_churn")
        self.assertEqual(self._cliente(self.c1).flag, "")
        # registrar de novo (editar o churn) não duplica nada
        clientes_sql.registrar_churn(self.c1, {"data_saida": "2026-12-02"}, "Ana", autor=AUTOR)
        self.assertEqual(self._eventos(f["id"]).count("encerramento"), 1)
        # cliente em churn não abre flag nova
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.abrir(self.c1, "yellow", "y", AUTOR)
        # desfazer: não reabre, só anota; depois pode abrir flag de novo
        self.assertTrue(clientes_sql.remover_churn(self.c1, autor=AUTOR))
        self.assertIsNone(flags_sql.ocorrencia_aberta(self.c1))
        self.assertEqual(self._eventos(f["id"])[-1], "churn_desfeito")
        flags_sql.abrir(self.c1, "yellow", "y", AUTOR)
        # cliente sem flag: registrar churn não dá erro
        self.assertTrue(clientes_sql.registrar_churn(self.c2, {"data_saida": "2026-12-01"}))

    def test_churn_invalido_nao_encerra_flag(self):
        import clientes_sql
        flags_sql.abrir(self.c1, "red", "x", AUTOR)
        with self.assertRaises(ValueError):
            clientes_sql.registrar_churn(self.c1, {"data_saida": "ontem"}, autor=AUTOR)
        with patch.object(flags_sql, "_evento", side_effect=RuntimeError("falhou")):
            with self.assertRaises(RuntimeError):
                clientes_sql.registrar_churn(self.c1, {"data_saida": "2026-12-01"}, autor=AUTOR)
        self.assertIsNotNone(flags_sql.ocorrencia_aberta(self.c1))
        with self.SessionLocal() as s:
            self.assertIsNone(s.get(ClienteChurn, self.c1))  # rollback levou o churn junto

    def test_quadro_e_resumo(self):
        a = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        b = flags_sql.abrir(self.c2, "red", "y", AUTOR)
        flags_sql.encerrar(b["id"], "ok", "cancelada", AUTOR)
        with self.SessionLocal() as s:
            s.get(Flag, b["id"]).encerrada_em = datetime.now(timezone.utc) - timedelta(days=40)
            s.commit()
        quadro = flags_sql.listar_quadro()
        self.assertEqual([q["id"] for q in quadro], [a["id"]])  # encerrada há 40d fica fora
        self.assertEqual(quadro[0]["cliente"]["nome"], "Central A")
        self.assertEqual(set(flags_sql.resumo_abertas_por_cliente()), {self.c1})

    def test_resolvida_fica_7_dias_no_quadro_e_sempre_na_ficha(self):
        flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        b = flags_sql.abrir(self.c2, "red", "y", AUTOR)
        flags_sql.encerrar(b["id"], "ok", "resolvida", AUTOR)

        def encerrada_ha(dias):
            with self.SessionLocal() as s:
                s.get(Flag, b["id"]).encerrada_em = datetime.now(timezone.utc) - timedelta(days=dias)
                s.commit()
            return {q["id"] for q in flags_sql.listar_quadro()}

        self.assertIn(b["id"], encerrada_ha(6))
        self.assertNotIn(b["id"], encerrada_ha(8))
        # Some só do quadro: a Ficha continua com a flag e os eventos.
        [na_ficha] = flags_sql.listar_do_cliente(self.c2)
        self.assertEqual(na_ficha["id"], b["id"])
        self.assertEqual([e["tipo"] for e in na_ficha["eventos"]], ["abertura", "encerramento"])

    def test_retirar_do_quadro_antes_dos_7_dias(self):
        a = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        with self.assertRaises(flags_sql.FlagErro):
            flags_sql.retirar_do_quadro(a["id"], AUTOR)  # aberta não sai
        flags_sql.encerrar(a["id"], "ok", "resolvida", AUTOR)
        self.assertIn(a["id"], {q["id"] for q in flags_sql.listar_quadro()})
        r = flags_sql.retirar_do_quadro(a["id"], AUTOR)
        self.assertIsNotNone(r["retirada_quadro_em"])
        self.assertNotIn(a["id"], {q["id"] for q in flags_sql.listar_quadro()})
        flags_sql.retirar_do_quadro(a["id"], AUTOR)  # repetir não duplica evento
        [na_ficha] = flags_sql.listar_do_cliente(self.c1)
        self.assertEqual([e["tipo"] for e in na_ficha["eventos"]], ["abertura", "encerramento", "retirada_quadro"])

    def test_quadro_mostra_implantador_so_em_implantacao(self):
        flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        with self.SessionLocal() as s:
            c = s.get(Cliente, self.c1)
            c.implantador_nome = "Igor"
            c.estagio, c.tem_implantacao, c.implantado = "onboarding", True, False
            s.commit()
        self.assertEqual(flags_sql.listar_quadro()[0]["cliente"]["implantador"], "Igor")
        with self.SessionLocal() as s:
            s.get(Cliente, self.c1).implantado = True  # implantação concluída
            s.commit()
        self.assertEqual(flags_sql.listar_quadro()[0]["cliente"]["implantador"], "")

    def test_colunas_novas_e_antigas(self):
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        for status in ("plano", "tratativa", "comercial", "coordenacao_cs", "futuro_churn", "nova"):
            self.assertEqual(flags_sql.mudar_status(f["id"], status, AUTOR)["status"], status)
        for antigo in ("escalonar", "fora_setor"):
            with self.assertRaises(flags_sql.FlagErro):
                flags_sql.mudar_status(f["id"], antigo, AUTOR)
        self.assertEqual(set(rotas.crm.FLAG_ROTULO_STATUS) >= set(flags_sql.STATUS_TODOS), True)

    def test_migracao_leva_colunas_removidas_para_tratativa(self):
        import importlib.util
        import pathlib

        from alembic.migration import MigrationContext
        from alembic.operations import Operations

        nome = "e5b1c9d3a7f4_flags_novas_colunas.py"
        caminho = pathlib.Path(__file__).resolve().parent.parent / "migrations" / "versions" / nome
        spec = importlib.util.spec_from_file_location(nome[:-3], caminho)
        mig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mig)

        a = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        b = flags_sql.abrir(self.c2, "red", "y", AUTOR)
        with self.SessionLocal() as s:
            s.get(Flag, a["id"]).status = "escalonar"
            s.get(Cliente, self.c1).flag_status = "escalonar"
            s.get(Flag, b["id"]).status = "plano"
            s.commit()
        with self.engine.begin() as con, patch.object(mig, "op", Operations(MigrationContext.configure(con))):
            mig.upgrade()
        with self.SessionLocal() as s:
            self.assertEqual(s.get(Flag, a["id"]).status, "tratativa")
            self.assertEqual(s.get(Flag, b["id"]).status, "plano")  # coluna que ficou: intacta
            self.assertEqual(s.get(Cliente, self.c1).flag_status, "tratativa")
            ev = s.scalars(select(FlagEvento).where(FlagEvento.flag_id == a["id"], FlagEvento.tipo == "mudou_status")).one()
            self.assertEqual((ev.de, ev.para, ev.autor_nome), ("escalonar", "tratativa", "Sistema"))


class FlagsAppTest(_Base):
    """Formulário do cliente não grava mais flag; rota antiga usa o serviço."""

    def setUp(self):
        super().setUp()
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True

    def test_formulario_do_cliente_nao_mexe_na_flag(self):
        flags_sql.abrir(self.c1, "red", "x", AUTOR)
        with patch.object(rotas.clientes, "registrar_acao"):
            r = self.client.put(f"/api/clientes/{self.c1}", json={"idcentral": "c1", "cliente": "Central A", "flag": ""})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self._cliente(self.c1).flag, "Red Flag")
        self.assertIsNotNone(flags_sql.ocorrencia_aberta(self.c1))
        with patch.object(rotas.clientes, "registrar_acao"), patch.object(objetivos_sql, "criar_objetivo_universal_para_cliente"):
            r = self.client.post("/api/clientes", json={"idcentral": "c9", "cliente": "Nova", "flag": "Red Flag"})
        self.assertEqual(r.get_json()["cliente"]["flag"], "")

    def test_rota_antiga_removida(self):
        r = self.client.put(f"/api/clientes/{self.c1}/flag-tratativa", json={"status": "plano"})
        self.assertIn(r.status_code, (404, 405))


class FlagsApiTest(_Base):
    """Endpoints da fase 2: fluxo completo, erros de regra, permissão e auditoria."""

    def setUp(self):
        super().setUp()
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

    def test_rota_retirar_do_quadro(self):
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        self.assertEqual(self.client.post(f"/api/flags/{f['id']}/retirar-quadro").status_code, 400)  # aberta
        flags_sql.encerrar(f["id"], "ok", "resolvida", AUTOR)
        self._login("visualizacao")
        self.assertEqual(self.client.post(f"/api/flags/{f['id']}/retirar-quadro").status_code, 403)
        self._login("analista")
        r = self.client.post(f"/api/flags/{f['id']}/retirar-quadro")
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertNotIn(f["id"], [q["id"] for q in self.client.get("/api/flags").get_json()["flags"]])
        self.assertEqual(self.reg.call_args.kwargs["titulo"], "Flag retirada do quadro")

    def test_fluxo_completo(self):
        r = self.client.post("/api/flags", json={"cliente_id": self.c1, "nivel": "yellow", "problema": "Sem uso"})
        self.assertEqual(r.status_code, 200, r.get_json())
        f = r.get_json()["flag"]
        self.assertEqual(sorted(a["id"] for a in f["acompanhantes"]), ["csm", "sup-on"])
        self.assertEqual(self._cliente(self.c1).flag, "Yellow Flag")
        fid = f["id"]
        self.assertEqual(self.client.put(f"/api/flags/{fid}/status", json={"status": "plano"}).status_code, 200)
        self.assertEqual(self.client.put(f"/api/flags/{fid}/nivel", json={"nivel": "red"}).get_json()["flag"]["flag"], "Red Flag")
        r = self.client.put(f"/api/flags/{fid}", json={"plano_acao": "Visita", "prazo": "2027-01-10"})
        self.assertEqual(r.get_json()["flag"]["plano_acao"], "Visita")
        dia = (datetime.now(flags_sql.FUSO_BR) - timedelta(days=5)).date().isoformat()
        self.assertEqual(self.client.put(f"/api/flags/{fid}/data-abertura", json={"data": dia}).get_json()["flag"]["dias_em_flag"], 5)
        r = self.client.put(f"/api/flags/{fid}/acompanhantes", json={"usuario_ids": ["sup-og"]})
        self.assertEqual([a["id"] for a in r.get_json()["flag"]["acompanhantes"]], ["sup-og"])
        r = self.client.post(f"/api/flags/{fid}/notas", json={"texto": "Liguei"})
        self.assertEqual(r.get_json()["flag"]["eventos"][-1]["tipo"], "nota")
        q = self.client.get("/api/flags").get_json()
        self.assertEqual((q["usuario_id"], [x["id"] for x in q["flags"]]), ("u1", [fid]))
        r = self.client.post(f"/api/flags/{fid}/encerrar", json={"resolucao": "Ok", "desfecho": "virou_churn"})
        self.assertEqual(r.get_json()["flag"]["caminho"], "yellow>red>churn")
        self.assertEqual(self._cliente(self.c1).flag, "")
        hist = self.client.get(f"/api/clientes/{self.c1}/flags").get_json()["flags"]
        self.assertEqual(len(hist), 1)
        detalhe = self.client.get(f"/api/flags/{fid}").get_json()["flag"]
        self.assertEqual(detalhe["cliente"], {"id": self.c1, "nome": "Central A", "idcentral": "c1"})
        self.assertEqual([e["tipo"] for e in detalhe["eventos"]],
                         ["abertura", "mudou_status", "mudou_nivel", "data_corrigida", "nota", "encerramento"])
        titulos = [c.kwargs["titulo"] for c in self.reg.call_args_list]
        self.assertEqual(titulos[0], "Yellow Flag aberta")
        self.assertIn("Flag encerrada (Virou churn)", titulos)
        self.assertTrue(all(c.kwargs["entidade_tipo"] == "flag" for c in self.reg.call_args_list))

    def test_notificar(self):
        fid = self.client.post("/api/flags", json={"cliente_id": self.c1, "nivel": "red", "problema": "x"}).get_json()["flag"]["id"]
        with patch.object(notificacoes_sql, "criar_notificacao") as criar:
            r = self.client.post(f"/api/flags/{fid}/notificar",
                                 json={"usuario_ids": ["sup-on", "csm", "sup-inativo", "sup-on"], "mensagem": "Ligar hoje"})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual([c.args[0] for c in criar.call_args_list], ["sup-on", "csm"])  # inativo/duplicado fora
        self.assertEqual(criar.call_args.kwargs["entidade_tipo"], "flag")
        self.assertIn("Central A", criar.call_args.args[2])
        self.assertIn("Ligar hoje", criar.call_args.args[2])
        ev = r.get_json()["flag"]["eventos"][-1]
        self.assertEqual((ev["tipo"], ev["texto"]), ("notificacao", "Ligar hoje"))
        self.assertEqual(ev["para"], "luiz, bia")
        for corpo in ({"usuario_ids": [], "mensagem": "x"}, {"usuario_ids": ["csm"], "mensagem": ""},
                      {"usuario_ids": ["csm"], "mensagem": "x" * 301}):
            self.assertEqual(self.client.post(f"/api/flags/{fid}/notificar", json=corpo).status_code, 400)

    def test_erros_de_regra(self):
        self.assertEqual(self.client.post("/api/flags", json={"cliente_id": self.c1, "nivel": "red", "problema": ""}).status_code, 400)
        self.assertEqual(self.client.post("/api/flags", json={"nivel": "red", "problema": "x"}).status_code, 400)
        fid = self.client.post("/api/flags", json={"cliente_id": self.c1, "nivel": "red", "problema": "x"}).get_json()["flag"]["id"]
        r = self.client.post("/api/flags", json={"cliente_id": self.c1, "nivel": "black", "problema": "y"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("já tem uma flag aberta", r.get_json()["error"])
        self.assertEqual(self.client.put(f"/api/flags/{fid}/status", json={"status": "resolvida"}).status_code, 400)
        self.assertEqual(self.client.post(f"/api/flags/{fid}/encerrar", json={"desfecho": "resolvida"}).status_code, 400)
        self.assertEqual(self.client.get("/api/flags/9999").status_code, 404)
        sug = self.client.get(f"/api/clientes/{self.c2}/flags/sugestao-acompanhantes").get_json()
        self.assertEqual(sug["usuario_ids"], ["sup-og"])

    def test_visualizacao_nao_altera(self):
        self._login("visualizacao")
        r = self.client.post("/api/flags", json={"cliente_id": self.c1, "nivel": "red", "problema": "x"})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.client.get("/api/flags").status_code, 200)

class FlagAnexosTest(_Base):
    """Anexos (2026-12-15): tipos, tamanho, limite por flag, só flag aberta,
    remover = quem enviou ou adm, arquivo servido sem entrar no detalhe."""

    _login = FlagsApiTest._login

    def setUp(self):
        super().setUp()
        self.client = app.app.test_client()
        self._login("analista")
        p = patch.object(rotas.crm, "registrar_acao")
        self.reg = p.start()
        self.addCleanup(p.stop)

    PNG = "data:image/png;base64,iVBORw0KGgo="
    PDF = "data:application/pdf;base64,JVBERi0xLjQ="

    def _flag(self):
        return flags_sql.abrir(self.c1, "red", "Problema", AUTOR)["id"]

    def _anexar(self, fid, conteudo=None, nome="print.png"):
        return self.client.post(f"/api/flags/{fid}/anexos",
                                json={"nome_arquivo": nome, "conteudo": conteudo or self.PNG, "tamanho": 8})

    def test_anexar_listar_servir_e_remover(self):
        fid = self._flag()
        r = self._anexar(fid)
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self._anexar(fid, self.PDF, "C:\\pasta\\contrato.pdf").status_code, 200)
        det = self.client.get(f"/api/flags/{fid}").get_json()["flag"]
        anexos = det["anexos"]
        self.assertEqual([(a["nome_arquivo"], a["imagem"], a["pode_remover"]) for a in anexos],
                         [("print.png", True, True), ("contrato.pdf", False, True)])
        self.assertNotIn("conteudo", anexos[0])
        self.assertEqual([e["tipo"] for e in det["eventos"]][-2:], ["anexo", "anexo"])
        arq = self.client.get(f"/api/flags/anexos/{anexos[0]['id']}/arquivo")
        self.assertEqual((arq.status_code, arq.mimetype, arq.data[:4]), (200, "image/png", b"\x89PNG"))
        self.assertTrue(arq.headers["Content-Disposition"].startswith("inline"))
        self.assertEqual(arq.headers["X-Content-Type-Options"], "nosniff")
        baixar = self.client.get(f"/api/flags/anexos/{anexos[1]['id']}/arquivo?baixar=1")
        self.assertTrue(baixar.headers["Content-Disposition"].startswith("attachment"))
        self.assertEqual(self.client.delete(f"/api/flags/{fid}/anexos/{anexos[0]['id']}").status_code, 200)
        det = self.client.get(f"/api/flags/{fid}").get_json()["flag"]
        self.assertEqual(len(det["anexos"]), 1)
        self.assertEqual((det["eventos"][-1]["tipo"], det["eventos"][-1]["para"]), ("anexo_removido", "print.png"))
        self.assertEqual(self.client.get(f"/api/flags/anexos/{anexos[0]['id']}/arquivo").status_code, 404)
        self.assertIn("Anexo removido da flag", [c.kwargs["titulo"] for c in self.reg.call_args_list])

    def test_tipo_tamanho_e_limite(self):
        fid = self._flag()
        self.assertEqual(self._anexar(fid, "data:image/svg+xml;base64,PHN2Zz4=", "x.svg").status_code, 400)
        self.assertEqual(self._anexar(fid, "não é data url").status_code, 400)
        grande = "data:application/pdf;base64," + "A" * (flags_sql.ANEXO_MAX_CHARS)
        r = self._anexar(fid, grande, "grande.pdf")
        self.assertEqual(r.status_code, 400)
        self.assertIn("5 MB", r.get_json()["error"])
        for i in range(flags_sql.ANEXOS_MAX_POR_FLAG):
            self.assertEqual(self._anexar(fid, nome=f"p{i}.png").status_code, 200)
        r = self._anexar(fid, nome="mais.png")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Remova algum", r.get_json()["error"])

    def test_so_quem_enviou_ou_adm_remove(self):
        fid = self._flag()
        aid = self._anexar(fid).get_json()["anexo"]["id"]
        with self.client.session_transaction() as s:
            s["app_usuario_id"] = "csm"
        self.assertFalse(self.client.get(f"/api/flags/{fid}").get_json()["flag"]["anexos"][0]["pode_remover"])
        self.assertEqual(self.client.delete(f"/api/flags/{fid}/anexos/{aid}").status_code, 400)
        self._login("adm")
        with self.client.session_transaction() as s:
            s["app_usuario_id"] = "csm"
        self.assertTrue(self.client.get(f"/api/flags/{fid}").get_json()["flag"]["anexos"][0]["pode_remover"])
        self.assertEqual(self.client.delete(f"/api/flags/{fid}/anexos/{aid}").status_code, 200)

    def test_flag_encerrada_e_visualizacao_nao_mexem(self):
        fid = self._flag()
        aid = self._anexar(fid).get_json()["anexo"]["id"]
        self._login("visualizacao")
        self.assertEqual(self._anexar(fid).status_code, 403)
        self.assertFalse(self.client.get(f"/api/flags/{fid}").get_json()["flag"]["anexos"][0]["pode_remover"])
        self._login("analista")
        flags_sql.encerrar(fid, "ok", "resolvida", AUTOR)
        self.assertEqual(self._anexar(fid).status_code, 400)
        self.assertEqual(self.client.delete(f"/api/flags/{fid}/anexos/{aid}").status_code, 400)
        det = self.client.get(f"/api/flags/{fid}").get_json()["flag"]
        self.assertFalse(det["anexos"][0]["pode_remover"])
        self.assertEqual(self.client.get(f"/api/flags/anexos/{aid}/arquivo").status_code, 200)


class SupervisorFaseUsuarioTest(_Base):
    """Campo "Supervisor da fase" no cadastro de usuário (Configurações)."""

    def setUp(self):
        super().setUp()
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "u1"
            s["app_usuario_nome"] = "Ana"
            s["app_usuario_perfil"] = "adm"
            s["app_usuario_admin"] = True

    def _supervisiona(self, uid):
        with self.SessionLocal() as s:
            return sorted(s.scalars(select(UsuarioSupervisaoFase.fase).where(UsuarioSupervisaoFase.usuario_id == uid)))

    def test_supervisao_em_varias_fases_sugere_nas_duas(self):
        r = self.client.put("/api/app-usuarios/csm", json={"usuario": "bia", "cargo": "Supervisor", "supervisiona": ["onboarding", "ongoing"]})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertIn("csm", flags_sql.sugerir_acompanhantes("onboarding"))
        self.assertIn("csm", flags_sql.sugerir_acompanhantes("ongoing"))
        # Flag aberta num cliente de Onboarding nasce com os supervisores da
        # fase MENOS o próprio CSM (Bia é a CSM do c1) — regra de 2026-12-05.
        f = flags_sql.abrir(self.c1, "yellow", "x", AUTOR)
        self.assertEqual(sorted(a["id"] for a in f["acompanhantes"]), ["csm", "sup-on"])
        # Tirar a supervisão some da sugestão (a flag já aberta não muda).
        self.client.put("/api/app-usuarios/csm", json={"usuario": "bia", "supervisiona": []})
        self.assertNotIn("csm", flags_sql.sugerir_acompanhantes("onboarding"))

    def test_editar_supervisao(self):
        # Analista não supervisiona; Supervisor sim.
        r = self.client.put("/api/app-usuarios/csm", json={"usuario": "bia", "supervisiona": ["ongoing"]})
        self.assertEqual(r.status_code, 400)
        r = self.client.put("/api/app-usuarios/csm", json={"usuario": "bia", "cargo": "Supervisor", "supervisiona": ["ongoing"]})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self._supervisiona("csm"), ["ongoing"])
        self.assertIn("csm", flags_sql.sugerir_acompanhantes("ongoing"))
        # Sem o campo no payload, mantém.
        self.client.put("/api/app-usuarios/csm", json={"usuario": "bia"})
        self.assertEqual(self._supervisiona("csm"), ["ongoing"])
        # Fase inválida -> 400, nada muda.
        r = self.client.put("/api/app-usuarios/csm", json={"usuario": "bia", "supervisiona": ["xpto"]})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self._supervisiona("csm"), ["ongoing"])
        lista = self.client.get("/api/app-usuarios").get_json()["usuarios"]
        self.assertEqual({u["id"]: u["supervisiona"] for u in lista}["sup-on"], ["onboarding"])


if __name__ == "__main__":
    unittest.main()
