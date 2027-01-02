"""Rotas do novo Dashboard de Implantação (2027-01-02):
/api/dashboard-implantacao/hoje e /resultados (dashboard_implantacao_sql)."""
import unittest
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import dashboard_implantacao_sql as dash
import db_sql
from models import Base, Cliente, ClienteChurn, ClienteObjetivo, ClienteObjetivoImpedimento, HistoricoCliente, Tarefa, Usuario
from rotas import comum

HOJE = date(2026, 12, 20)


def dia(n):
    """Data ISO de `n` dias atrás."""
    return (HOJE - timedelta(days=n)).isoformat()


class _Base(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.addCleanup(self.engine.dispose)
        self.SessionLocal = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        for p in (patch.object(db_sql, "SessionLocal", self.SessionLocal), patch.object(dash, "_hoje", lambda: HOJE)):
            p.start()
            self.addCleanup(p.stop)
        comum._CACHE_API.clear()
        self.addCleanup(comum._CACHE_API.clear)
        self.s = self.SessionLocal()
        self.addCleanup(self.s.close)
        self.n = 0

    def cliente(self, entrada=None, **campos):
        self.n += 1
        c = Cliente(idcentral=f"c{self.n}", cliente=f"Cliente {self.n}",
                    data_entrada="" if entrada is None else dia(entrada), **campos)
        self.s.add(c)
        self.s.commit()
        return c.id

    def objetivo(self, cliente_id, criado=0, nome="Telemetria", prazo=None, concluido=None, **campos):
        """`criado`/`concluido`: dias atrás. 15h UTC = mesmo dia em São Paulo."""
        momento = datetime.combine(HOJE - timedelta(days=criado), datetime.min.time(), timezone.utc) + timedelta(hours=15)
        if concluido is not None:
            campos.update(feito=True, concluido_em=dia(concluido))
        o = ClienteObjetivo(cliente_id=cliente_id, nome=nome, prazo_dias=prazo, criado_em=momento, **campos)
        self.s.add(o)
        self.s.commit()
        return o.id

    def impedimento(self, objetivo_id, inicio=None, resolvido=None, causa="Falta de retorno", resp="cliente", acao=""):
        imp = ClienteObjetivoImpedimento(
            cliente_objetivo_id=objetivo_id, categoria=causa, responsabilidade=resp,
            data_inicio="" if inicio is None else dia(inicio),
            status="ativo" if resolvido is None else "resolvido",
            data_resolucao="" if resolvido is None else dia(resolvido), proxima_acao=acao)
        self.s.add(imp)
        self.s.commit()
        return imp.id

    def churn(self, cliente_id, ha):
        self.s.add(ClienteChurn(cliente_id=cliente_id, data_saida=dia(ha)))
        self.s.commit()

    def hoje(self):
        return {c["id"]: c for c in dash.retrato_hoje()["clientes"]}


class HojeTest(_Base):
    def test_cada_situacao_com_motivo_e_soma_igual_ao_total(self):
        travado, vencido, sem_valor, ritmo, livre = (self.cliente(n) for n in (40, 40, 20, 14, 30))
        self.impedimento(self.objetivo(travado, 40), inicio=9)
        self.objetivo(vencido, 30, prazo=25, nome="Recente")
        self.objetivo(vencido, 30, prazo=10, nome="Antigo")
        self.objetivo(sem_valor, 20, prazo=60)
        self.objetivo(ritmo, 10, prazo=15, nome="Vídeo")
        self.objetivo(livre, 30, concluido=5)
        r = dash.retrato_hoje()
        c = {x["id"]: x for x in r["clientes"]}
        self.assertEqual([c[i]["situacao"] for i in (travado, vencido, sem_valor, ritmo, livre)],
                         ["travado", "vencido", "sem_valor", "no_ritmo", "no_ritmo"])
        self.assertEqual(r["por_situacao"], {"travado": 1, "vencido": 1, "sem_valor": 1, "no_ritmo": 2})
        self.assertEqual(sum(r["por_situacao"].values()), r["total"])
        self.assertEqual(r["total"], len(r["clientes"]))
        self.assertEqual(c[travado]["motivo"], {"causa": "Falta de retorno", "responsabilidade": "cliente",
                                                "objetivo": "Telemetria", "dias": 10})
        self.assertEqual(c[vencido]["motivo"], {"objetivo": "Antigo", "prazo": dia(20), "dias": 20})
        self.assertEqual(c[sem_valor]["motivo"], {"dias": 6})
        self.assertEqual(c[ritmo]["motivo"], {"objetivo": "Vídeo", "prazo": dia(-5), "dias": 5})
        self.assertIsNone(c[livre]["motivo"])
        self.assertEqual((c[livre]["objetivos_feitos"], c[livre]["objetivos_total"], c[livre]["dias"]), (1, 1, 30))

    def test_prioridade_travado_depois_vencido_depois_sem_valor(self):
        cid = self.cliente(40)
        oid = self.objetivo(cid, 40, prazo=10)
        self.assertEqual(self.hoje()[cid]["situacao"], "vencido")  # também é sem_valor
        self.impedimento(oid, inicio=3)
        self.assertEqual(self.hoje()[cid]["situacao"], "travado")

    def test_limites_da_meta_e_do_prazo(self):
        na_meta, passou, no_dia = self.cliente(14), self.cliente(15), self.cliente(10)
        self.objetivo(no_dia, 10, prazo=10)  # vence hoje: ainda não venceu
        c = self.hoje()
        self.assertEqual([c[i]["situacao"] for i in (na_meta, passou, no_dia)], ["no_ritmo", "sem_valor", "no_ritmo"])

    def test_universal_trava_mas_nao_conta_prazo_nem_valor(self):
        travado, outro = self.cliente(5), self.cliente(20)
        self.impedimento(self.objetivo(travado, 5, universal=True), inicio=1)
        self.objetivo(outro, 20, prazo=5, universal=True)
        c = self.hoje()
        self.assertEqual(c[travado]["situacao"], "travado")
        self.assertEqual((c[outro]["situacao"], c[outro]["objetivos_total"]), ("sem_valor", 0))

    def test_impedimento_resolvido_ou_em_objetivo_concluido_nao_trava(self):
        resolvido, concluido = self.cliente(10), self.cliente(10)
        self.impedimento(self.objetivo(resolvido, 10), inicio=8, resolvido=4)
        self.impedimento(self.objetivo(concluido, 10, concluido=2), inicio=6)
        c = self.hoje()
        self.assertEqual([c[i]["situacao"] for i in (resolvido, concluido)], ["no_ritmo", "no_ritmo"])
        # Entrada há 10 dias; parado do dia 2 ao 5, liberado no dia da resolução (6).
        self.assertEqual(c[resolvido]["trechos"], [["sem_valor", 0, 1], ["travado", 2, 5], ["sem_valor", 6, 10]])
        self.assertEqual(c[concluido]["trechos"], [["sem_valor", 0, 3], ["travado", 4, 7], ["com_valor", 8, 10]])

    def test_trechos_prioridade_por_dia_sem_buraco_nem_sobreposicao(self):
        cid = self.cliente(30)
        a = self.objetivo(cid, 30, prazo=10, nome="A")                  # vence no dia 10, vencido do 11 em diante
        b = self.objetivo(cid, 30, nome="B", concluido=25)              # valor no dia 5
        self.impedimento(a, inicio=23, resolvido=15)                    # dias 7 a 14
        self.impedimento(b, inicio=18, resolvido=12)                    # dias 12 a 17... B já concluído: ignora
        self.impedimento(a, inicio=17, resolvido=10, causa="Outro")     # dias 13 a 19, sobrepõe o primeiro
        trechos = self.hoje()[cid]["trechos"]
        self.assertEqual(trechos, [["sem_valor", 0, 4], ["com_valor", 5, 6], ["travado", 7, 19], ["vencido", 20, 30]])
        self.assertEqual([t[1] for t in trechos[1:]], [t[2] + 1 for t in trechos[:-1]])

    def test_cliente_sem_data_de_entrada(self):
        vazio, travado = self.cliente(), self.cliente()
        self.impedimento(self.objetivo(travado, 5), inicio=2)
        c = self.hoje()
        self.assertEqual((c[vazio]["dias"], c[vazio]["trechos"], c[vazio]["situacao"]), (None, [], "no_ritmo"))
        self.assertEqual((c[travado]["dias"], c[travado]["trechos"], c[travado]["situacao"]), (None, [], "travado"))

    def test_objetivo_concluido_sem_data_conta_e_sinaliza(self):
        cid = self.cliente(40)
        self.objetivo(cid, 40, prazo=5, feito=True, concluido_em="")
        c = self.hoje()[cid]
        self.assertEqual((c["objetivos_feitos"], c["situacao"], c["conclusao_sem_data"]), (1, "no_ritmo", True))
        self.assertEqual(c["trechos"], [["sem_valor", 0, 40]])  # não inventa valor nem atraso

    def test_impedimento_ativo_sem_data_de_inicio(self):
        sem, misto = self.cliente(10), self.cliente(10)
        self.impedimento(self.objetivo(sem, 10))
        oid = self.objetivo(misto, 10)
        self.impedimento(oid, causa="Outro")
        self.impedimento(oid, inicio=3)
        c = self.hoje()
        self.assertEqual((c[sem]["situacao"], c[sem]["motivo"]["dias"], c[sem]["impedimento_sem_data"]), ("travado", None, True))
        self.assertEqual(c[sem]["trechos"], [["sem_valor", 0, 10]])
        # Com outro datado, o motivo é o datado, mas o aviso continua.
        self.assertEqual((c[misto]["motivo"]["dias"], c[misto]["impedimento_sem_data"]), (4, True))

    def test_fora_cancelado_implantado_e_sem_implantacao(self):
        cancelado, dentro = self.cliente(40), self.cliente(1)
        self.cliente(40, implantado=True, implantado_em=dia(2))
        self.cliente(40, tem_implantacao=False)
        self.churn(cancelado, 1)
        self.assertEqual(list(self.hoje()), [dentro])
        self.assertFalse(self.hoje()[dentro]["impedimento_sem_data"])

    def test_criado_em_vale_o_dia_de_sao_paulo(self):
        # 01h UTC do dia 11 = 22h do dia 10 em São Paulo.
        self.assertEqual(dash._dia_local(datetime(2026, 12, 11, 1)), date(2026, 12, 10))


class ProximaAcaoTest(_Base):
    """Linha do cliente e tarefa marcada, pelas rotas de verdade."""

    def setUp(self):
        super().setUp()
        self.s.add_all([Usuario(id=i, usuario=i, usuario_norm=i, senha_hash="x", nome_responsavel=i.title(), ativo=ativo)
                        for i, ativo in (("ana", True), ("ivo", True), ("ex", False))])
        self.s.commit()
        self.client = app.app.test_client()
        self.entrar("ana")

    def entrar(self, usuario, perfil="analista"):
        with self.client.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id=usuario, app_usuario_nome=usuario, app_usuario_perfil=perfil)

    def criar(self, cliente_id, titulo="Cobrar", prazo=0, status=200, **campos):
        r = self.client.post("/api/tarefas", json={
            "titulo": titulo, "descricao": "Detalhe", "data_limite": dia(prazo), "responsavel_id": "ivo",
            "cliente_id": cliente_id, "publica": False, "proxima_acao": True, **campos})
        self.assertEqual(r.status_code, status, r.get_json())
        return r.get_json().get("tarefa", {})

    def linha(self, cliente_id):
        r = self.client.get("/api/dashboard-implantacao/hoje").get_json()
        return next(c for c in r["clientes"] if c["id"] == cliente_id)

    def tarefa(self, cliente_id):
        return (self.linha(cliente_id)["proxima_acao"]["tarefa"] or {}).get("titulo")

    def test_tres_estados_e_no_ritmo_sem_nada(self):
        com_tarefa, com_texto, sem_nada, ritmo = (self.cliente(40) for _ in range(4))
        i1 = self.impedimento(self.objetivo(com_tarefa, 40), inicio=9, acao="Texto antigo")
        i2 = self.impedimento(self.objetivo(com_texto, 40), inicio=9, acao=" Cobrar previsão ")
        vencido = self.objetivo(sem_nada, 40, prazo=10)
        self.objetivo(ritmo, 40, concluido=1)
        t = self.criar(com_tarefa, prazo=1, impedimento_id=i1)
        self.criar(ritmo)
        self.assertEqual(self.linha(com_tarefa)["proxima_acao"], {
            "tarefa": {"id": t["id"], "titulo": "Cobrar", "responsavel": "Ivo", "prazo": dia(1)},
            "texto": "Texto antigo", "ligada_a": "Falta de retorno", "impedimento_id": i1, "objetivo_id": None})
        self.assertEqual(self.linha(com_texto)["proxima_acao"], {
            "tarefa": None, "texto": "Cobrar previsão", "ligada_a": "Falta de retorno", "impedimento_id": i2, "objetivo_id": None})
        self.assertEqual(self.linha(sem_nada)["proxima_acao"], {
            "tarefa": None, "texto": "", "ligada_a": "Telemetria", "impedimento_id": None, "objetivo_id": vencido})
        self.assertIsNone(self.linha(ritmo)["proxima_acao"])

    def test_texto_de_outro_impedimento_ativo(self):
        cid = self.cliente(40)
        oid = self.objetivo(cid, 40)
        self.impedimento(oid, inicio=20, causa="Antigo")
        com_texto = self.impedimento(oid, inicio=5, causa="Novo", acao="Ligar")
        self.impedimento(oid, inicio=30, resolvido=25, acao="Já resolvido")
        linha = self.linha(cid)
        self.assertEqual(linha["motivo"]["causa"], "Antigo")
        self.assertEqual([linha["proxima_acao"][k] for k in ("texto", "ligada_a", "impedimento_id")], ["Ligar", "Novo", com_texto])

    def test_duas_marcadas_mostra_a_de_prazo_mais_proximo(self):
        cid = self.cliente(40)  # sem objetivo nenhum
        self.criar(cid, "Depois", prazo=-9)
        perto = self.criar(cid, "Antes", prazo=-2)
        self.criar(cid, "Comum", prazo=5, proxima_acao=False)
        self.assertEqual(self.tarefa(cid), "Antes")
        self.client.post(f"/api/tarefas/{perto['id']}/concluir", json={})
        self.assertEqual(self.tarefa(cid), "Depois")

    def test_concluir_cancelar_reabrir_e_excluir(self):
        cid = self.cliente(40)
        self.impedimento(self.objetivo(cid, 40), inicio=9, acao="Texto")
        tid = self.criar(cid)["id"]
        for corpo in ({"resultado": "concluida"}, {"resultado": "cancelada", "descricao": "Não deu"}):
            self.assertEqual(self.client.post(f"/api/tarefas/{tid}/concluir", json=corpo).status_code, 200)
            self.assertIsNone(self.tarefa(cid))
            self.assertEqual(self.linha(cid)["proxima_acao"]["texto"], "Texto")
            self.client.post(f"/api/tarefas/{tid}/reabrir", json={})
            self.assertEqual(self.tarefa(cid), "Cobrar")
        self.client.delete(f"/api/tarefas/{tid}")
        self.assertIsNone(self.tarefa(cid))

    def test_cliente_sem_objetivo_e_implantador(self):
        sem, ativo, inativo = (self.cliente(20, implantador_usuario_id=u, implantador_nome="Nome") for u in (None, "ivo", "ex"))
        self.assertEqual(self.linha(sem)["proxima_acao"], {
            "tarefa": None, "texto": "", "ligada_a": "", "impedimento_id": None, "objetivo_id": None})
        self.assertEqual([self.linha(c)["implantador_id"] for c in (sem, ativo, inativo)], [None, "ivo", None])
        self.criar(sem)
        self.assertEqual(self.tarefa(sem), "Cobrar")

    def test_excluir_impedimento_ou_objetivo_so_tira_a_ligacao(self):
        cid = self.cliente(40)
        a, b = self.objetivo(cid, 40, nome="A"), self.objetivo(cid, 40, nome="B")
        do_imp = self.criar(cid, impedimento_id=self.impedimento(a, inicio=3))["id"]
        do_obj = self.criar(cid, objetivo_id=b)["id"]
        for oid in (a, b):
            self.s.delete(self.s.get(ClienteObjetivo, oid))
        self.s.commit()
        for tid in (do_imp, do_obj):
            t = self.s.get(Tarefa, tid, populate_existing=True)
            self.assertEqual((t.proxima_acao, t.impedimento_id, t.objetivo_id), (True, None, None))

    def test_ligacao_tem_que_ser_do_cliente(self):
        cid, outro = self.cliente(40), self.cliente(40)
        o, do_outro = self.objetivo(cid, 40), self.objetivo(outro, 40)
        imp_outro = self.impedimento(do_outro, inicio=3)
        self.criar(cid, status=400, objetivo_id=do_outro)
        self.criar(cid, status=400, impedimento_id=imp_outro)
        self.criar(cid, status=400, objetivo_id=o, impedimento_id=imp_outro)
        self.criar(cid, status=400, objetivo_id="1")
        self.criar("", status=400)

    def test_editar_mantem_a_marca_e_trocar_de_cliente_desfaz(self):
        cid, outro = self.cliente(40), self.cliente(40)
        t = self.criar(cid, objetivo_id=self.objetivo(cid, 40))
        corpo = {"titulo": "Novo", "data_limite": dia(0), "cliente_id": cid}
        r = self.client.put(f"/api/tarefas/{t['id']}", json=corpo).get_json()["tarefa"]
        self.assertEqual((r["proxima_acao"], r["objetivo_id"]), (True, t["objetivo_id"]))
        r = self.client.put(f"/api/tarefas/{t['id']}", json={**corpo, "cliente_id": outro}).get_json()["tarefa"]
        self.assertEqual((r["proxima_acao"], r["objetivo_id"]), (False, None))

    def test_editar_impedimento_registra_quem_e_o_que_mudou(self):
        cid = self.cliente(40)
        imp = self.impedimento(self.objetivo(cid, 40), inicio=9, acao="Ligar")
        url = f"/api/impedimentos/{imp}"
        historico = lambda: self.s.query(HistoricoCliente).filter_by(cliente_id=cid, titulo="Impedimento atualizado").all()
        self.assertEqual(self.client.put(url, json={"proxima_acao": "Ligar"}).status_code, 200)
        self.assertEqual(historico(), [])  # nada mudou
        r = self.client.put(url, json={"proxima_acao": "Cobrar previsão", "data_inicio": "2026-12-01"})
        self.assertEqual(r.get_json()["impedimento"]["proxima_acao"], "Cobrar previsão")
        h, = historico()
        self.assertEqual(h.autor_nome, "ana")
        self.assertIn("Próxima ação: 'Ligar' → 'Cobrar previsão'", h.descricao)
        self.assertIn("→ '01/12/2026'", h.descricao)
        self.assertNotIn("Categoria", h.descricao)
        # Mesma permissão de registrar, resolver e reabrir.
        self.entrar("ivo", "visualizacao")
        oid = self.s.get(ClienteObjetivoImpedimento, imp).cliente_objetivo_id
        for resposta in (self.client.put(url, json={"proxima_acao": "X"}), self.client.put(f"{url}/resolver", json={}),
                         self.client.put(f"{url}/reabrir", json={}),
                         self.client.post(f"/api/clientes/{cid}/objetivos/{oid}/impedimentos", json={})):
            self.assertEqual(resposta.status_code, 403)

    def test_visualizacao_ve_a_linha_sem_os_detalhes_e_nao_cria(self):
        cid = self.cliente(40)
        self.criar(cid)
        self.entrar("ex", "visualizacao")
        self.assertEqual(set(self.linha(cid)["proxima_acao"]["tarefa"]), {"id", "titulo", "responsavel", "prazo"})
        self.criar(cid, status=403)


class ResultadosTest(_Base):
    def test_ajuste_em_massa_sai_pelo_autor_e_nao_pela_data(self):
        self.cliente(50, implantado=True, implantado_em=dia(19), implantado_por="Ajuste em massa (Ana/Lucas)")
        self.cliente(50, implantado=True, implantado_em=dia(19), implantado_por="Ana")
        i = dash.resultados(90)["implantacoes"]
        self.assertEqual(i, {"iniciadas": 2, "concluidas": 1, "tempo_medio_dias": 31, "tempo_medio_amostra": 1,
                             "ajuste_em_massa": 1})
        with self.SessionLocal() as s:  # só leitura: o registro continua igual
            self.assertEqual(s.get(Cliente, 1).implantado_em, dia(19))

    def test_janela_corrida_inclui_as_pontas(self):
        for n in (0, 29, 30):
            self.cliente(n)
        r = dash.resultados(30)
        self.assertEqual((r["de"], r["ate"], r["implantacoes"]["iniciadas"]), (dia(29), dia(0), 2))
        self.assertEqual(dash.resultados(90)["implantacoes"]["iniciadas"], 3)

    def test_primeiro_valor_e_serie_com_quantidade(self):
        for entrada, concluido in ((20, 10), (40, 15), (200, 190)):  # 10, 25 e 10 dias
            self.objetivo(self.cliente(entrada), entrada, concluido=concluido)
        v = dash.resultados(30)["primeiro_valor"]
        self.assertEqual((v["media_dias"], v["clientes_na_meta"], v["amostra"], v["pct_na_meta"]), (18, 1, 2, 50))
        serie = {m["mes"]: m for m in v["serie"]}
        self.assertEqual((len(v["serie"]), v["serie"][0]["mes"], v["serie"][-1]["mes"]), (12, "2026-01", "2026-12"))
        self.assertEqual(serie["2026-12"], {"mes": "2026-12", "media_dias": 18, "clientes": 2, "na_meta": 1})
        self.assertEqual(serie["2026-06"]["clientes"], 1)  # fora da janela, mas na série
        self.assertEqual(serie["2026-03"], {"mes": "2026-03", "media_dias": None, "clientes": 0, "na_meta": 0})

    def test_sem_dados_e_null_e_nao_zero(self):
        r = dash.resultados(90)
        self.assertEqual((r["primeiro_valor"]["media_dias"], r["primeiro_valor"]["pct_na_meta"]), (None, None))
        self.assertIsNone(r["implantacoes"]["tempo_medio_dias"])
        self.assertEqual((r["ranking_objetivos"], r["causas_impedimento"]), ([], []))

    def test_pct_do_ranking_divide_pelos_objetivos_em_jogo(self):
        cid = self.cliente(300)
        for n in (200, 150, 120):
            self.objetivo(cid, 250, concluido=n)          # concluídos antes da janela: fora
        self.objetivo(cid, 30, concluido=10)              # dentro, 20 dias
        self.objetivo(cid, 200)                           # antigo e ainda aberto: em jogo
        self.objetivo(cid, 60, feito=True, concluido_em="")
        self.objetivo(cid, 60, universal=True, nome="Implantação")
        r = dash.resultados(30)
        self.assertEqual(r["ranking_objetivos"], [{"nome": "Telemetria", "usados": 2, "concluidos": 1,
                                                   "pct_conclusao": 50, "atrasados": 0, "tempo_medio_dias": 20}])
        self.assertEqual(r["sem_data"]["objetivos_concluidos"], 1)
        self.assertEqual(dash.resultados(365)["ranking_objetivos"][0]["pct_conclusao"], 80)  # 4 de 5

    def test_atrasado_so_de_cliente_em_implantacao(self):
        ativo, implantado, cancelado = self.cliente(60), self.cliente(60, implantado=True, implantado_em=dia(5)), self.cliente(60)
        for cid in (ativo, implantado, cancelado):
            self.objetivo(cid, 60, prazo=10)
        self.objetivo(cancelado, 60, concluido=20)
        self.churn(cancelado, 3)
        item = dash.resultados(90)["ranking_objetivos"][0]
        # Aberto do cancelado não entra; o que ele concluiu continua.
        self.assertEqual((item["usados"], item["concluidos"], item["atrasados"]), (3, 1, 1))

    def test_causa_cruza_a_janela_e_nao_conta_em_dobro(self):
        cid, outro = self.cliente(100), self.cliente(100)
        a, b = self.objetivo(cid, 100, nome="A"), self.objetivo(cid, 100, nome="B")
        self.impedimento(a, inicio=60, resolvido=20)      # na janela de 30: 29 a 21 dias atrás = 9 dias
        self.impedimento(b, inicio=25, resolvido=15)      # sobrepõe; soma 20 a 16 = +5
        self.impedimento(a, inicio=90, resolvido=40)      # todo antes da janela
        self.impedimento(self.objetivo(outro, 100), inicio=1)  # ativo: ontem e hoje
        self.impedimento(a, inicio=25, resolvido=24, causa="Outro", resp="terceiro")
        self.assertEqual(dash.resultados(30)["causas_impedimento"], [
            {"causa": "Falta de retorno", "responsabilidade": "cliente", "dias_parados": 16, "clientes": 2},
            {"causa": "Outro", "responsabilidade": "terceiro", "dias_parados": 1, "clientes": 1},
        ])

    def test_dias_por_responsavel_uma_vez_por_cliente_e_dia(self):
        cid, outro = self.cliente(100), self.cliente(100)
        a, b = self.objetivo(cid, 100, nome="A"), self.objetivo(cid, 100, nome="B")
        self.impedimento(a, inicio=10, resolvido=5, causa="X")                     # 5 dias do cliente
        self.impedimento(b, inicio=8, resolvido=3, causa="Y")                      # outra causa: +2 no total
        self.impedimento(b, inicio=10, resolvido=5, causa="Z", resp="systemsat")   # os mesmos dias, outro responsável
        self.impedimento(self.objetivo(outro, 100), inicio=10, resolvido=9, causa="X")
        r = dash.resultados(30)
        self.assertEqual(r["dias_por_responsavel"], {"cliente": 8, "systemsat": 5, "terceiro": 0})
        self.assertEqual({c["causa"]: c["dias_parados"] for c in r["causas_impedimento"]}, {"X": 6, "Y": 5, "Z": 5})

    def test_causa_para_na_conclusao_implantacao_ou_cancelamento(self):
        implantado, cancelado, concluido, sem_fim = (
            self.cliente(60, implantado=True, implantado_em=dia(5)), self.cliente(60), self.cliente(60), self.cliente(60))
        self.churn(cancelado, 6)
        self.impedimento(self.objetivo(implantado, 60), inicio=10, causa="Impl")
        self.impedimento(self.objetivo(cancelado, 60), inicio=10, causa="Canc")
        self.impedimento(self.objetivo(concluido, 60, concluido=7), inicio=10, causa="Conc")
        self.impedimento(self.objetivo(sem_fim, 60, feito=True, concluido_em=""), inicio=10, causa="Sem fim")
        r = dash.resultados(30)
        self.assertEqual({c["causa"]: c["dias_parados"] for c in r["causas_impedimento"]}, {"Impl": 5, "Canc": 4, "Conc": 3})
        self.assertEqual(r["sem_data"]["impedimentos"], 1)


class RotasTest(_Base):
    def setUp(self):
        super().setUp()
        self.s.add(Usuario(id="u1", usuario="ana", usuario_norm="ana", senha_hash="x", nome="Ana"))
        self.s.commit()
        self.client = app.app.test_client()

    def _login(self):
        with self.client.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id="u1", app_usuario_nome="Ana", app_usuario_perfil="analista")

    def test_exige_login_como_o_dashboard_atual(self):
        for rota in ("", "/hoje", "/resultados"):
            self.assertEqual(self.client.get(f"/api/dashboard-implantacao{rota}").status_code, 302)

    def test_respostas_periodo_padrao_e_invalido(self):
        self._login()
        self.cliente(3)
        r = self.client.get("/api/dashboard-implantacao/hoje").get_json()
        self.assertEqual((r["ok"], r["total"], r["data"]), (True, 1, HOJE.isoformat()))
        self.assertEqual(self.client.get("/api/dashboard-implantacao/resultados").get_json()["dias"], 90)
        for dias in (30, 365):
            self.assertEqual(self.client.get(f"/api/dashboard-implantacao/resultados?dias={dias}").get_json()["dias"], dias)
        for ruim in ("7", "abc", ""):
            self.assertEqual(self.client.get(f"/api/dashboard-implantacao/resultados?dias={ruim}").status_code, 400)

    def test_rota_atual_continua_com_os_mesmos_campos(self):
        self._login()
        r = self.client.get("/api/dashboard-implantacao").get_json()
        self.assertEqual(set(r), {
            "ok", "periodo_de", "periodo_ate", "total_implantacao", "implantacao_ativos", "implantacao_concluidos",
            "implantacoes_iniciadas_periodo", "tempo_medio_implantacao_dias", "tempo_medio_implantacao_amostra",
            "por_etapa", "clientes_atrasados", "total_clientes_implantacao", "clientes_com_objetivo",
            "clientes_sem_objetivo", "total_objetivos", "total_objetivos_concluidos", "total_objetivos_atrasados",
            "total_objetivos_sem_data_retroativa", "total_objetivos_iniciados_periodo", "progresso_medio_por_cliente",
            "tempo_medio_conclusao_objetivo_dias", "tempo_mediano_conclusao_objetivo_dias", "ranking_objetivos",
            "objetivos_maior_tempo", "implantacoes_concluidas_por_objetivos", "universal_total", "universal_concluidos",
            "universal_atrasados", "universal_tempo_medio_dias", "ttfv_meta_dias", "ttfv_tempo_medio_dias",
            "ttfv_amostra", "ttfv_pct_dentro_meta", "impedimentos", "ativacao"})

    def test_numero_de_consultas_nao_cresce_com_os_clientes(self):
        def popular(quantos):
            for _ in range(quantos):
                self.impedimento(self.objetivo(self.cliente(20), 20, prazo=5), inicio=3)

        def contar(f):
            sqls = []
            ouvinte = lambda *a: sqls.append(a[2])
            event.listen(self.engine, "before_cursor_execute", ouvinte)
            f()
            event.remove(self.engine, "before_cursor_execute", ouvinte)
            return len(sqls)

        popular(1)
        antes = contar(dash.retrato_hoje), contar(dash.resultados)
        popular(10)
        self.assertEqual((contar(dash.retrato_hoje), contar(dash.resultados)), antes)
        self.assertEqual(antes, (4, 4))


if __name__ == "__main__":
    unittest.main()
