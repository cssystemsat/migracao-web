"""Integração com o Radar (rotas/radar.py + radar_sql.py): assinatura do
webhook, deduplicação, vínculo pelo IdCentral, avisos (acontecimento +
notificação), RadarCliente fora de ordem, recuperação pelo /eventos,
sincronização e atualização de ocorrências, painel."""
import hashlib
import hmac
import json
import os
import time
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

import app
import cliente_eventos_sql
import db_sql
import radar_api
import radar_sql
from models import (
    Base, Cliente, ClienteEvento, Notificacao, RadarAtualizacaoEnviada, RadarCliente, RadarEvento, RadarOcorrencia,
    Usuario,
)
from rotas import radar as rotas_radar

SEGREDO = "segredo-do-webhook"
URL = "/api/integracoes/radar/webhook"


def cliente_radar(idcentral="4521", radar_id="r1", atualizado="2026-12-14T12:00:00Z", **situacao):
    base = {"suspenso": False, "cancelado": False, "riscoChurn": False, "ongoing": False, "concluido": False,
            "dataSuspensao": None, "pendencia": None}
    base.update(situacao)
    return {"id": radar_id, "nome": f"Cliente {idcentral}", "idCentral": idcentral, "responsavel": "Treinador X",
            "csResponsavel": "CS", "tipoEsteira": "padrão", "produto": "SSX", "dataEntrada": "2026-11-01",
            "situacao": base, "atualizadoEm": atualizado}


def evento(numero, tipo="cliente.suspenso", idcentral="4521", criado="2026-12-14T02:30:00Z", **kw):
    return {"id": f"evt_{numero}", "tipo": tipo, "criadoEm": criado, "idCentral": idcentral,
            "dados": {"cliente": kw.get("cliente") or cliente_radar(idcentral)}}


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
        p = patch.dict(os.environ, {"RADAR_WEBHOOK_SEGREDO": SEGREDO, "RADAR_API_CHAVE": "chave"})
        p.start()
        self.addCleanup(p.stop)
        # Nada de thread de fundo nos testes (sync/recuperação automáticas).
        for alvo in ("disparar_recuperacao_em_segundo_plano", "disparar_sync_ocorrencias_em_segundo_plano"):
            p = patch.object(radar_sql, alvo)
            p.start()
            self.addCleanup(p.stop)
        with self.SessionLocal() as s:
            s.add_all([Usuario(id="csm", usuario="csm", usuario_norm="csm", senha_hash="x"),
                       Usuario(id="impl", usuario="impl", usuario_norm="impl", senha_hash="x")])
            s.commit()
            s.add(Cliente(idcentral="SSX_ALFA", codigo_idcentral="4521", cliente="Alfa", estagio="onboarding",
                          responsavel_usuario_id="csm", implantador_usuario_id="impl", implantado=False))
            s.add(Cliente(idcentral="7777", cliente="Beta", estagio="ongoing", implantado=True,
                          responsavel_usuario_id="csm", implantador_usuario_id="impl"))
            s.add(Cliente(idcentral="SSX_GAMA", cliente="Gama", estagio="ongoing"))
            s.commit()
            self.alfa = s.scalar(select(Cliente.id).where(Cliente.idcentral == "SSX_ALFA"))
            self.beta = s.scalar(select(Cliente.id).where(Cliente.idcentral == "7777"))
            self.gama = s.scalar(select(Cliente.id).where(Cliente.idcentral == "SSX_GAMA"))
        self.client = app.app.test_client()

    def postar(self, corpo_dict, t=None, segredo=SEGREDO, assinatura=None, entrega=None):
        corpo = json.dumps(corpo_dict).encode()
        t = int(time.time()) if t is None else t
        v1 = hmac.new(segredo.encode(), f"{t}.".encode() + corpo, hashlib.sha256).hexdigest()
        headers = {"Content-Type": "application/json", "X-Radar-Evento": corpo_dict.get("tipo", ""),
                   "X-Radar-Entrega": entrega or corpo_dict.get("id", ""), "X-Radar-Tentativa": "1",
                   "X-Radar-Assinatura": assinatura if assinatura is not None else f"t={t},v1={v1}"}
        return self.client.post(URL, data=corpo, headers=headers)

    def contar(self, modelo, *filtros):
        with self.SessionLocal() as s:
            return s.scalar(select(func.count()).select_from(modelo).where(*filtros))

    def eventos_cliente(self, cliente_id):
        with self.SessionLocal() as s:
            return s.scalars(select(ClienteEvento).where(ClienteEvento.cliente_id == cliente_id)).all()

    def notificacoes(self):
        with self.SessionLocal() as s:
            return s.scalars(select(Notificacao).order_by(Notificacao.usuario_id)).all()

    def logar(self, perfil="analista"):
        with self.client.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_id"] = "csm"
            s["app_usuario_nome"] = "csm"
            s["app_usuario_responsavel"] = "Duda CSM"
            s["app_usuario_perfil"] = perfil
            s["app_presenca_em"] = time.time()


class AssinaturaTest(_Base):
    def test_valida(self):
        r = self.postar(evento(1))
        self.assertEqual(r.status_code, 200, r.get_json())

    def test_invalida_nao_grava(self):
        r = self.postar(evento(1), segredo="outro")
        self.assertEqual(r.status_code, 401)
        self.assertEqual(self.contar(RadarEvento), 0)

    def test_t_vencido(self):
        r = self.postar(evento(1), t=int(time.time()) - 301)
        self.assertEqual(r.status_code, 401)
        self.assertEqual(self.contar(RadarEvento), 0)

    def test_cabecalho_malformado(self):
        for cab in ("", "lixo", "t=abc,v1=00", "v1=00", f"t={int(time.time())}"):
            self.assertEqual(self.postar(evento(1), assinatura=cab).status_code, 401, cab)
        self.assertEqual(self.contar(RadarEvento), 0)

    def test_segredo_ausente_503(self):
        with patch.dict(os.environ, {"RADAR_WEBHOOK_SEGREDO": ""}):
            self.assertEqual(self.postar(evento(1)).status_code, 503)

    def test_nao_exige_login_e_nao_abre_outras_rotas(self):
        r = self.postar(evento(1))
        self.assertEqual(r.status_code, 200)
        r = self.client.get("/api/clientes/1/radar")
        self.assertEqual(r.status_code, 302)  # rota interna continua pedindo login

    def test_teste_de_integracao(self):
        r = self.postar({"id": "evt_9", "tipo": "integracao.teste", "criadoEm": "2026-12-14T10:00:00Z",
                         "idCentral": None, "dados": {}})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.contar(RadarEvento, RadarEvento.numero == 9), 1)


class DeduplicacaoTest(_Base):
    def test_mesmo_evento_duas_vezes_um_acontecimento(self):
        self.postar(evento(5))
        r = self.postar(evento(5))
        self.assertEqual(r.get_json()["status"], "duplicado")
        self.assertEqual(len(self.eventos_cliente(self.alfa)), 1)
        self.assertEqual(len(self.notificacoes()), 2)  # CSM + implantador, uma vez só

    def test_evento_com_erro_reprocessa_no_reenvio(self):
        with patch.object(radar_sql, "_aplicar_evento", side_effect=RuntimeError("falhou")):
            r = self.postar(evento(6))
        self.assertEqual(r.status_code, 500)
        with self.SessionLocal() as s:
            reg = s.scalar(select(RadarEvento).where(RadarEvento.numero == 6))
            self.assertEqual((reg.status, "falhou" in reg.erro), ("erro", True))
        r = self.postar(evento(6))
        self.assertEqual(r.get_json()["status"], "processado")
        self.assertEqual(len(self.eventos_cliente(self.alfa)), 1)


class VinculoTest(_Base):
    def test_por_codigo_idcentral(self):
        self.postar(evento(1, idcentral="4521"))
        self.assertEqual(len(self.eventos_cliente(self.alfa)), 1)

    def test_fallback_por_idcentral(self):
        self.postar(evento(2, idcentral="7777"))
        self.assertEqual(len(self.eventos_cliente(self.beta)), 1)

    def test_sem_vinculo_nao_cria_cliente(self):
        r = self.postar(evento(3, idcentral="9999"))
        self.assertEqual(r.get_json()["status"], "sem_vinculo")
        self.assertEqual(self.contar(Cliente), 3)
        with self.SessionLocal() as s:
            rc = s.get(RadarCliente, "r1")
            self.assertEqual((rc.idcentral, rc.cliente_id), ("9999", None))


class AvisosTest(_Base):
    def test_cada_tipo_de_aviso(self):
        casos = [
            ("cliente.suspenso", "Suspenso na trilha de treinamento", "Treinamento", "radar_suspenso"),
            ("cliente.suspensao_encerrada", "Saiu da suspensão no treinamento", "Treinamento", "radar_suspensao_encerrada"),
            ("cliente.risco_churn", "Treinamento sinalizou risco de churn", "Risco de cancelamento", "radar_risco_churn"),
            ("cliente.risco_churn_encerrado", "Treinamento retirou o alerta de risco de churn", "Risco de cancelamento",
             "radar_risco_churn_encerrado"),
        ]
        for n, (tipo, titulo, tag, tipo_notif) in enumerate(casos, start=1):
            with self.subTest(tipo=tipo):
                r = self.postar(evento(n, tipo=tipo))
                self.assertEqual(r.get_json()["status"], "processado")
                ev = [e for e in self.eventos_cliente(self.alfa) if e.origem_id == str(n)][0]
                self.assertEqual((ev.setor, ev.titulo, ev.tag, ev.origem_tipo, ev.responsavel),
                                 ("Treinamento", titulo, tag, "radar_evento", "Treinador X"))
                notifs = [x for x in self.notificacoes() if x.tipo == tipo_notif]
                self.assertEqual(sorted(x.usuario_id for x in notifs), ["csm", "impl"])
                self.assertTrue(all(x.entidade_tipo == "cliente" and x.entidade_id == self.alfa for x in notifs))
                self.assertIn("Alfa", notifs[0].texto)

    def test_data_em_horario_de_brasilia_e_descricao(self):
        cli = cliente_radar(suspenso=True, pendencia="Falta a aula 3", dataSuspensao="2026-12-13")
        self.postar(evento(1, criado="2026-12-14T02:30:00Z", cliente=cli))
        ev = self.eventos_cliente(self.alfa)[0]
        self.assertEqual(ev.data, "2026-12-13")  # 23:30 do dia 13 em Brasília
        self.assertIn("Pendência: Falta a aula 3", ev.descricao)
        self.assertIn("Suspenso desde 13/12/2026", ev.descricao)

    def test_implantado_notifica_so_o_csm(self):
        self.postar(evento(1, idcentral="7777"))
        self.assertEqual([n.usuario_id for n in self.notificacoes()], ["csm"])

    def test_tipos_ignorados_nao_criam_nada(self):
        for n, tipo in enumerate(("cliente.cancelado", "cliente.ongoing", "cliente.ongoing_encerrado",
                                  "cliente.esteira_concluida"), start=1):
            r = self.postar(evento(n, tipo=tipo))
            self.assertEqual((r.status_code, r.get_json()["status"]), (200, "ignorado"))
        self.assertEqual(self.eventos_cliente(self.alfa), [])
        self.assertEqual(self.notificacoes(), [])
        self.assertEqual(self.contar(RadarEvento, RadarEvento.status == "ignorado"), 4)

    def test_aviso_nao_conta_como_ultima_acao(self):
        with self.SessionLocal() as s:
            s.add(ClienteEvento(cliente_id=self.alfa, setor="CS", titulo="Ligação", data="2026-12-01"))
            s.commit()
        self.postar(evento(1, criado="2026-12-14T15:00:00Z"))
        cliente_eventos_sql.recalcular_ultima_acao(self.alfa)
        with self.SessionLocal() as s:
            c = s.get(Cliente, self.alfa)
            self.assertEqual((c.ultima_acao, c.ultima_acao_data), ("[CS] Ligação", "2026-12-01"))

    def test_aparece_em_eventos_do_cliente(self):
        """Timeline e Histórico detalhado leem /api/clientes/<id>/eventos."""
        self.postar(evento(1))
        self.logar()
        r = self.client.get(f"/api/clientes/{self.alfa}/eventos")
        eventos = r.get_json()["eventos"]
        self.assertEqual([(e["setor"], e["tag"]) for e in eventos], [("Treinamento", "Treinamento")])


class RadarClienteForaDeOrdemTest(_Base):
    def test_evento_mais_velho_nao_sobrescreve(self):
        novo = cliente_radar(atualizado="2026-12-14T12:00:00Z", suspenso=True)
        velho = cliente_radar(atualizado="2026-12-14T09:00:00Z", suspenso=False)
        self.postar(evento(2, cliente=novo))
        self.postar(evento(1, tipo="cliente.suspensao_encerrada", cliente=velho))
        with self.SessionLocal() as s:
            self.assertTrue(s.get(RadarCliente, "r1").situacao["suspenso"])


class RecuperacaoTest(_Base):
    def test_cursor_e_sem_duplicar_o_que_veio_por_webhook(self):
        self.postar(evento(10))
        paginas = {
            10: {"eventos": [evento(10), evento(11, tipo="cliente.risco_churn")], "proximo": "evt_11"},
            11: {"eventos": [evento(12, tipo="cliente.cancelado")], "proximo": "evt_12"},
            12: {"eventos": [], "proximo": None},
        }
        chamadas = []

        def listar(depois=0, limite=500):
            chamadas.append(depois)
            return paginas[depois]

        with patch.object(radar_api, "listar_eventos", side_effect=listar):
            resumo = radar_sql.recuperar_eventos()
        self.assertEqual(chamadas, [10, 11, 12])
        self.assertEqual(resumo, {"recebidos": 3, "duplicado": 1, "processado": 1, "ignorado": 1})
        self.assertEqual(len(self.eventos_cliente(self.alfa)), 2)
        with self.SessionLocal() as s:
            self.assertEqual(s.scalar(select(RadarEvento.origem).where(RadarEvento.numero == 11)), "recuperacao")
            self.assertEqual(s.scalar(select(RadarEvento.origem).where(RadarEvento.numero == 10)), "webhook")


def ocorrencia(oid="o1", atualizada="2026-12-10T10:00:00Z", atualizacoes=None):
    return {"id": oid, "numero": 42, "cliente": {"id": "r1", "nome": "Alfa", "idCentral": "4521"},
            "tipo": "Dúvida", "departamento": "Treinamento", "descricao": "Cliente faltou",
            "responsavel": "Treinador X", "dataOcorrencia": "2026-12-10", "criadaEm": "2026-12-10T09:00:00Z",
            "atualizadaEm": atualizada, "atualizacoes": atualizacoes or []}


class OcorrenciasTest(_Base):
    def test_sync_incremental(self):
        with patch.object(radar_api, "buscar_central", return_value={"idCentral": "4521", "clientes": [cliente_radar()]}), \
             patch.object(radar_api, "listar_ocorrencias", return_value=[ocorrencia()]) as listar:
            radar_sql.sincronizar_ocorrencias_cliente(self.alfa)
            listar.assert_called_with("4521", desde=None)
            radar_sql.sincronizar_ocorrencias_cliente(self.alfa)
            listar.assert_called_with("4521", desde="2026-12-10T10:00:00Z")
        self.assertEqual(self.contar(RadarOcorrencia), 1)
        with self.SessionLocal() as s:
            self.assertEqual(s.get(RadarCliente, "r1").cliente_id, self.alfa)

    def test_sem_codigo_idcentral_nao_chama(self):
        with patch.object(radar_api, "buscar_central") as buscar:
            radar_sql.sincronizar_ocorrencias_cliente(self.gama)
        buscar.assert_not_called()

    def test_rota_da_ficha(self):
        with self.SessionLocal() as s:
            s.add(RadarOcorrencia(id="o1", cliente_id=self.alfa, idcentral="4521", numero="42", dados=ocorrencia()))
            s.commit()
        self.logar()
        dados = self.client.get(f"/api/clientes/{self.alfa}/radar").get_json()
        self.assertEqual((dados["configurado"], dados["tem_codigo"], len(dados["ocorrencias"])), (True, True, 1))
        dados = self.client.get(f"/api/clientes/{self.gama}/radar").get_json()
        self.assertFalse(dados["tem_codigo"])
        with patch.dict(os.environ, {"RADAR_API_CHAVE": ""}):
            self.assertFalse(self.client.get(f"/api/clientes/{self.alfa}/radar").get_json()["configurado"])


class AtualizacaoOcorrenciaTest(_Base):
    def setUp(self):
        super().setUp()
        with self.SessionLocal() as s:
            s.add(RadarOcorrencia(id="o1", cliente_id=self.alfa, idcentral="4521", numero="42", dados=ocorrencia()))
            s.commit()
        p = patch.object(rotas_radar, "registrar_acao")
        self.auditoria = p.start()
        self.addCleanup(p.stop)
        self.logar()

    def url(self, cliente_id=None, oid="o1"):
        return f"/api/clientes/{cliente_id or self.alfa}/radar/ocorrencias/{oid}/atualizacoes"

    def test_id_externo_gravado_antes_do_envio(self):
        visto = {}

        def enviar(oid, descricao, autor=None, id_externo=None):
            with self.SessionLocal() as s:
                reg = s.scalar(select(RadarAtualizacaoEnviada).where(RadarAtualizacaoEnviada.id_externo == id_externo))
                visto["gravado"] = reg is not None and reg.enviada_em is None
            visto["autor"] = autor
            return {"criada": True, "ocorrencia": ocorrencia(atualizada="2026-12-14T10:00:00Z",
                                                             atualizacoes=[{"descricao": descricao, "idExterno": id_externo}])}

        with patch.object(radar_api, "registrar_atualizacao", side_effect=enviar):
            r = self.client.post(self.url(), json={"descricao": "Liguei pro cliente"})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(visto, {"gravado": True, "autor": "Duda CSM"})
        self.assertTrue(r.get_json()["envio"]["id_externo"].startswith("crc-"))
        with self.SessionLocal() as s:
            self.assertEqual(len(s.get(RadarOcorrencia, "o1").dados["atualizacoes"]), 1)
        self.auditoria.assert_called_once()

    def test_200_criada_false_nao_duplica(self):
        with patch.object(radar_api, "registrar_atualizacao", return_value={"criada": False, "ocorrencia": ocorrencia()}):
            r = self.client.post(self.url(), json={"descricao": "texto"})
        self.assertEqual((r.status_code, r.get_json()["criada"]), (200, False))
        self.assertEqual(self.contar(RadarAtualizacaoEnviada), 1)

    def test_falha_fica_pendente_e_tenta_de_novo_com_mesmo_id(self):
        with patch.object(radar_api, "registrar_atualizacao", side_effect=radar_api.RadarErro("fora do ar", status=503)):
            r = self.client.post(self.url(), json={"descricao": "texto"})
        self.assertEqual(r.status_code, 502)
        pendentes = self.client.get(f"/api/clientes/{self.alfa}/radar").get_json()["pendentes"]
        self.assertEqual((len(pendentes), pendentes[0]["erro"]), (1, "fora do ar"))
        id_externo = pendentes[0]["id_externo"]
        with patch.object(radar_api, "registrar_atualizacao", return_value={"criada": True, "ocorrencia": ocorrencia()}) as enviar:
            r = self.client.post(self.url(), json={"id_externo": id_externo})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(enviar.call_args.kwargs["id_externo"], id_externo)
        self.assertEqual(self.contar(RadarAtualizacaoEnviada), 1)
        self.assertEqual(r.get_json()["pendentes"], [])

    def test_validacoes(self):
        with patch.object(radar_api, "registrar_atualizacao") as enviar:
            self.assertEqual(self.client.post(self.url(), json={"descricao": " "}).status_code, 400)
            self.assertEqual(self.client.post(self.url(), json={"descricao": "x" * 2001}).status_code, 400)
            self.assertEqual(self.client.post(self.url(cliente_id=self.beta), json={"descricao": "x"}).status_code, 400)
            self.logar(perfil="visualizacao")
            self.assertEqual(self.client.post(self.url(), json={"descricao": "x"}).status_code, 403)
        enviar.assert_not_called()


class PainelTest(_Base):
    def test_painel_admin(self):
        self.postar(evento(1, idcentral="9999"))
        self.postar(evento(2, tipo="cliente.cancelado", cliente=cliente_radar(radar_id="r2")))
        self.logar(perfil="adm")
        dados = self.client.get("/api/admin/radar").get_json()
        self.assertTrue(dados["chave_configurada"] and dados["segredo_configurado"])
        self.assertEqual(dados["contagem"], {"sem_vinculo": 1, "ignorado": 1})
        self.assertEqual([c["idcentral"] for c in dados["sem_vinculo"]], ["9999"])
        self.assertEqual(dados["ultimo_evento"]["numero"], 2)
        self.logar(perfil="analista")
        self.assertEqual(self.client.get("/api/admin/radar").status_code, 403)


if __name__ == "__main__":
    unittest.main()
