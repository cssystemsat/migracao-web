"""Projetos do cliente: etapas padrão, progresso, vários ativos, trava de
encerrado, reabrir, rastro na Timeline e no log de auditoria."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import app
import clientes_sql
import db_sql
import projetos_sql
from models import Base, Cliente, ClienteEvento, ClienteProjeto, LogAuditoria


class ProjetosTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(
            self.engine,
            "connect",
            lambda conexao, _: conexao.execute("PRAGMA foreign_keys=ON"),
        )
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        self.patcher = patch.object(db_sql, "SessionLocal", self.SessionLocal)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.addCleanup(self.engine.dispose)
        with self.SessionLocal() as sessao:
            sessao.add(Cliente(idcentral="proj-1", cliente="Central A"))
            sessao.commit()
            self.cliente_id = sessao.scalar(select(Cliente).where(Cliente.idcentral == "proj-1")).id
        self.client = app.app.test_client()
        self._login()

    def _login(self, usuario_id="u1", nome="Ana", perfil="analista"):
        with self.client.session_transaction() as sessao:
            sessao["app_ok"] = True
            sessao["app_usuario_id"] = usuario_id
            sessao["app_usuario_nome"] = nome
            sessao["app_usuario_perfil"] = perfil

    @property
    def base(self):
        return f"/api/clientes/{self.cliente_id}/projetos"

    def _criar(self, **dados):
        r = self.client.post(self.base, json={"titulo": "Espelhamento GR", **dados})
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["projeto"]

    def _eventos(self):
        with self.SessionLocal() as sessao:
            return sessao.scalars(
                select(ClienteEvento).where(ClienteEvento.cliente_id == self.cliente_id).order_by(ClienteEvento.id)
            ).all()

    # ── criação e progresso ──────────────────────────────────────────────
    def test_cria_com_etapas_padrao_e_progresso_zero(self):
        p = self._criar(qtd_placas="120", hardware="J16", prazo="2027-01-31")
        self.assertEqual(p["status"], "planejado")
        self.assertEqual([e["nome"] for e in p["etapas"]], list(projetos_sql.ETAPAS_PADRAO))
        self.assertEqual(p["progresso"], 0)
        self.assertEqual(p["qtd_placas"], 120)
        self.assertEqual(p["criado_por_nome"], "Ana")
        self.assertTrue(p["data_inicio"])

    def test_titulo_obrigatorio_e_visualizacao_barrada(self):
        r = self.client.post(self.base, json={"titulo": "  "})
        self.assertEqual(r.status_code, 400)
        self._login(perfil="visualizacao")
        r = self.client.post(self.base, json={"titulo": "X"})
        self.assertEqual(r.status_code, 403)

    def test_progresso_calculado_pelas_etapas(self):
        p = self._criar()
        e1 = p["etapas"][0]["id"]
        r = self.client.put(f"{self.base}/{p['id']}/etapas/{e1}", json={"estado": "concluido"})
        self.assertEqual(r.status_code, 200)
        projeto = r.get_json()["projeto"]
        self.assertEqual(projeto["etapas_concluidas"], 1)
        self.assertEqual(projeto["progresso"], 33)
        self.assertTrue(r.get_json()["etapa"]["concluida_em"])

        r = self.client.post(f"{self.base}/{p['id']}/etapas", json={"nome": "Go-live", "data": "2027-02-10"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["projeto"]["progresso"], 25)

    def test_varios_ativos_no_mesmo_cliente(self):
        self._criar(titulo="Projeto 1")
        self._criar(titulo="Projeto 2", status="em_andamento")
        lista = self.client.get(self.base).get_json()["projetos"]
        self.assertEqual(len(lista), 2)
        self.assertTrue(all(p["ativo"] for p in lista))
        clientes = clientes_sql.listar_clientes()
        self.assertEqual(clientes[0]["projetos_ativos"], 2)

        todos = self.client.get("/api/projetos").get_json()
        self.assertEqual(len(todos["projetos"]), 2)
        self.assertEqual(todos["projetos"][0]["cliente"]["idcentral"], "proj-1")
        self.assertEqual(todos["dias_sem_movimentacao"], 15)

    # ── status ───────────────────────────────────────────────────────────
    def test_paralisado_sem_motivo_e_400(self):
        p = self._criar()
        r = self.client.put(f"{self.base}/{p['id']}", json={"status": "paralisado"})
        self.assertEqual(r.status_code, 400)
        r = self.client.post(self.base, json={"titulo": "Y", "status": "paralisado"})
        self.assertEqual(r.status_code, 400)
        r = self.client.put(f"{self.base}/{p['id']}", json={"status": "paralisado", "motivo_parado": "Cliente sem retorno"})
        self.assertEqual(r.status_code, 200)

    def test_put_nao_encerra(self):
        p = self._criar()
        r = self.client.put(f"{self.base}/{p['id']}", json={"status": "concluido"})
        self.assertEqual(r.status_code, 400)

    def test_trava_de_encerrado_e_reabrir(self):
        p = self._criar()
        r = self.client.post(f"{self.base}/{p['id']}/encerrar", json={"status": "concluido"})
        self.assertEqual(r.status_code, 200)
        encerrado = r.get_json()["projeto"]
        self.assertFalse(encerrado["ativo"])
        self.assertTrue(encerrado["data_fim"])

        etapa = p["etapas"][0]["id"]
        for metodo, url, corpo in (
            ("put", f"{self.base}/{p['id']}", {"titulo": "Outro"}),
            ("post", f"{self.base}/{p['id']}/etapas", {"nome": "Nova"}),
            ("put", f"{self.base}/{p['id']}/etapas/{etapa}", {"estado": "concluido"}),
            ("delete", f"{self.base}/{p['id']}/etapas/{etapa}", None),
            ("post", f"{self.base}/{p['id']}/encerrar", {"status": "cancelado"}),
        ):
            r = getattr(self.client, metodo)(url, json=corpo)
            self.assertEqual(r.status_code, 400, (metodo, url))

        r = self.client.post(f"{self.base}/{p['id']}/reabrir")
        self.assertEqual(r.status_code, 200)
        reaberto = r.get_json()["projeto"]
        self.assertEqual(reaberto["status"], "em_andamento")
        self.assertEqual(reaberto["data_fim"], "")
        r = self.client.put(f"{self.base}/{p['id']}", json={"titulo": "Outro"})
        self.assertEqual(r.status_code, 200)

    def test_excluir_so_adm(self):
        p = self._criar()
        r = self.client.delete(f"{self.base}/{p['id']}")
        self.assertEqual(r.status_code, 403)
        self._login(perfil="adm")
        r = self.client.delete(f"{self.base}/{p['id']}")
        self.assertEqual(r.status_code, 200)
        with self.SessionLocal() as sessao:
            self.assertIsNone(sessao.get(ClienteProjeto, p["id"]))

    def test_projeto_de_outro_cliente_e_404(self):
        p = self._criar()
        with self.SessionLocal() as sessao:
            outro = Cliente(idcentral="proj-2", cliente="Central B")
            sessao.add(outro)
            sessao.commit()
            outro_id = outro.id
        r = self.client.put(f"/api/clientes/{outro_id}/projetos/{p['id']}", json={"titulo": "X"})
        self.assertEqual(r.status_code, 404)

    # ── rastreabilidade ─────────────────────────────────────────────────
    def test_eventos_na_timeline_do_cliente(self):
        p = self._criar()
        url = f"{self.base}/{p['id']}"
        self.client.put(url, json={"status": "em_andamento"})
        self.client.put(url, json={"status": "paralisado", "motivo_parado": "Aguardando API da GR"})
        self.client.put(url, json={"status": "em_andamento"})
        self.client.post(f"{url}/encerrar", json={"status": "cancelado"})
        self.client.post(f"{url}/reabrir")
        self.client.post(f"{url}/encerrar", json={"status": "concluido"})

        eventos = self._eventos()
        self.assertEqual([e.titulo.split(":")[0] for e in eventos], [
            "Novo projeto", "Projeto iniciado", "Projeto paralisado", "Projeto retomado",
            "Projeto cancelado", "Projeto reaberto", "Projeto concluído",
        ])
        self.assertTrue(all(e.setor == "CS" and e.origem_tipo == "projeto" for e in eventos))
        self.assertTrue(all(e.origem_id == str(p["id"]) for e in eventos))
        self.assertEqual(eventos[0].tag, "Novo projeto")
        self.assertIn("Aguardando API da GR", eventos[2].descricao)
        with self.SessionLocal() as sessao:
            self.assertTrue(sessao.get(Cliente, self.cliente_id).ultima_acao.startswith("[CS] Projeto"))

    def test_log_de_auditoria_e_historico_do_projeto(self):
        p = self._criar()
        url = f"{self.base}/{p['id']}"
        self.client.put(url, json={"hardware": "J16"})
        etapa = p["etapas"][1]["id"]
        self.client.put(f"{url}/etapas/{etapa}", json={"estado": "concluido", "observacao": "ok"})

        with self.SessionLocal() as sessao:
            logs = sessao.scalars(select(LogAuditoria).where(
                LogAuditoria.entidade_tipo == "projeto", LogAuditoria.entidade_id == str(p["id"]),
            )).all()
        self.assertEqual([l.acao for l in logs], ["criar", "editar", "editar_etapa"])

        historico = self.client.get(f"{url}/historico").get_json()["historico"]
        self.assertEqual(historico[0]["titulo"], "Etapa concluída: Configuração do projeto")
        rotulos = {m["rotulo"]: (m["valor_de"], m["valor_para"]) for m in historico[0]["mudancas"]}
        self.assertEqual(rotulos["Configuração do projeto — Estado"], ("Pendente", "Concluído"))
        self.assertEqual(historico[1]["mudancas"][0]["rotulo"], "Hardware")
        self.assertEqual(historico[1]["mudancas"][0]["valor_para"], "J16")
        self.assertEqual(historico[1]["usuario_nome"], "Ana")

    def test_edicao_sem_mudanca_nao_registra(self):
        p = self._criar(hardware="J16")
        self.client.put(f"{self.base}/{p['id']}", json={"hardware": "J16"})
        historico = self.client.get(f"{self.base}/{p['id']}/historico").get_json()["historico"]
        self.assertEqual(len(historico), 1)

    def test_atualizado_em_carimbado_pela_etapa_e_sem_movimentacao(self):
        p = self._criar()
        velho = (datetime.now(timezone.utc) - timedelta(days=20)).isoformat(timespec="seconds")
        with self.SessionLocal() as sessao:
            sessao.get(ClienteProjeto, p["id"]).atualizado_em = velho
            sessao.commit()
        projeto = self.client.get(self.base).get_json()["projetos"][0]
        self.assertTrue(projeto["sem_movimentacao"])
        self.assertEqual(projeto["dias_sem_movimentacao"], 20)

        r = self.client.put(f"{self.base}/{p['id']}/etapas/{p['etapas'][0]['id']}", json={"observacao": "liguei"})
        projeto = r.get_json()["projeto"]
        self.assertGreater(projeto["atualizado_em"], velho)
        self.assertFalse(projeto["sem_movimentacao"])


if __name__ == "__main__":
    unittest.main()
