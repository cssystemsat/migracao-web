"""Teste de fumaça: sobe o app com SQLite em memória, faz login de verdade
(POST /login-app) com um usuário de teste e chama todas as rotas GET sem
parâmetro na URL, conferindo que nenhuma devolve 500.

Sem rede: o Firestore (rotas.ferramentas.db) vira MagicMock; as integrações externas são
mockadas — SSX/SMS/planilhas CSV do Google Sheets (tudo via `requests`)
recebem uma resposta HTTP 200 vazia, a API do Google Sheets/Drive
(planilha_migracao), a Wootric e o SSX Desk viram MagicMock. Por garantia,
qualquer tentativa de abrir conexão (socket) é registrada e faz o teste
falhar, mesmo que o app trate a exceção.
Threads de segundo plano disparadas pelas rotas (sync Wootric, prazos de
tarefas) não são iniciadas.
"""
import os
import socket
import threading
import requests
import unittest
from unittest.mock import MagicMock, patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app
import rotas.ferramentas
import db_sql
import planilha_migracao
import ssxdesk_api
import usuarios_sql
import wootric_api
from models import Base

USUARIO, SENHA = "fumaca", "senha-fumaca"

# Rotas GET que encerram a sessão: rodam por último, pra não mascarar as outras.
_ROTAS_FINAIS = {"/logout-app"}


class _RedeProibida(AssertionError):
    pass


_TENTATIVAS_DE_REDE = []


def _sem_rede(*args, **kwargs):
    _TENTATIVAS_DE_REDE.append(repr(args))
    raise _RedeProibida(f"Tentativa de acesso à rede no teste de fumaça: {args!r}")


def _resposta_http_vazia(*args, **kwargs):
    resp = requests.Response()
    resp.status_code = 200
    resp._content = b""
    resp.url = str(kwargs.get("url") or (args[2] if len(args) > 2 else ""))
    return resp


class _ThreadInerte:
    """Substitui threading.Thread: as rotas que disparam trabalho em segundo
    plano continuam respondendo, mas o trabalho não roda."""

    def __init__(self, *args, **kwargs):
        pass

    def start(self):
        pass


def _rotas_get_sem_parametro():
    rotas = sorted(
        regra.rule for regra in app.app.url_map.iter_rules()
        if "GET" in regra.methods and not regra.arguments
    )
    return [r for r in rotas if r not in _ROTAS_FINAIS] + sorted(_ROTAS_FINAIS & set(rotas))


class FumacaTest(unittest.TestCase):
    def setUp(self):
        # StaticPool: uma conexão só, senão cada conexão do SQLite em memória
        # enxergaria um banco vazio diferente.
        self.engine = create_engine("sqlite:///:memory:", future=True,
                                    connect_args={"check_same_thread": False},
                                    poolclass=StaticPool)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        sessao_local = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        self.addCleanup(self.engine.dispose)

        firestore_falso = MagicMock(name="firestore")
        firestore_falso.collection.return_value.stream.return_value = iter(())
        mocks = [
            patch.object(db_sql, "SessionLocal", sessao_local),
            patch.object(rotas.ferramentas, "db", firestore_falso),
            patch.object(threading, "Thread", _ThreadInerte),
            # Integrações externas.
            patch.object(requests.sessions.Session, "request", _resposta_http_vazia),
            patch.object(planilha_migracao, "_servico_sheets", MagicMock(name="sheets")),
            patch.object(planilha_migracao, "_servico_drive", MagicMock(name="drive")),
            patch.object(wootric_api, "buscar_respostas_desde", MagicMock(return_value=[])),
            patch.object(ssxdesk_api, "listar_chamados_por_idcentral", MagicMock(return_value=[])),
            # API externa ligada (sem chave ela responde 503 de propósito).
            patch.dict(os.environ, {"API_EXTERNA_CHAVES": "fumaca:chave-fumaca"}),
            # Rede: qualquer conexão de verdade derruba o teste.
            patch.object(socket.socket, "connect", _sem_rede),
            patch.object(socket, "create_connection", _sem_rede),
            patch.object(socket, "getaddrinfo", _sem_rede),
        ]
        for m in mocks:
            m.start()
            self.addCleanup(m.stop)

        _TENTATIVAS_DE_REDE.clear()
        usuarios_sql.criar_usuario(USUARIO, SENHA, perfil="adm")
        self.client = app.app.test_client()
        resp = self.client.post("/login-app", data={"usuario": USUARIO, "senha": SENHA})
        self.assertEqual(resp.status_code, 302, "login de teste falhou")
        self.assertNotIn("login-app", resp.headers.get("Location", ""))

    def test_rotas_get_sem_parametro_nao_devolvem_500(self):
        rotas = _rotas_get_sem_parametro()
        self.assertGreater(len(rotas), 10)
        falhas = []
        for rota in rotas:
            with self.subTest(rota=rota):
                try:
                    resp = self.client.get(rota)
                except _RedeProibida as e:
                    falhas.append(f"{rota}: {e}")
                    continue
                if resp.status_code >= 500:
                    falhas.append(f"{rota}: HTTP {resp.status_code}")
        self.assertEqual(falhas, [], "\n" + "\n".join(falhas))


if __name__ == "__main__":
    unittest.main()
