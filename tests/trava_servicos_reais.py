"""Trava de testes: nenhum teste chega a serviço real (2026-12-09).

Bloqueia, para toda a suíte, qualquer conexão de rede para fora da máquina —
Google Sheets/Drive (httplib2), SSX, SMS Market, Wootric (requests), qualquer
outro HTTP — e a criação de um client real do Firestore (gRPC não passa pelo
socket do Python). Localhost continua liberado (Postgres descartável dos
testes, servidor de teste local).

A chamada bloqueada levanta ChamadaRealBloqueada ("chamada real bloqueada em
teste"); o Firestore vira o fake de scripts/dev/firestore_fake. Se o código testado engolir o erro (except Exception), o teste
falha mesmo assim: cada tentativa fica registrada e o TestCase que a fez
recebe uma falha no fim. Teste que precisa simular serviço usa mock
explícito (patch de requests/build/_token_para etc.) — com mock, a chamada
nem chega ao socket.

Instalada em tests/__init__.py (python -m unittest tests.test_x) e em
tests/test_000_trava_servicos_reais.py (discover importa esse módulo antes
de rodar qualquer teste). Projeto usa unittest, não pytest: um conftest.py
não seria carregado.
"""
import os
import socket
import sys
import unittest

MENSAGEM = "chamada real bloqueada em teste"
TENTATIVAS = []  # (descrição) de cada chamada bloqueada, na ordem


class ChamadaRealBloqueada(RuntimeError):
    pass


def _local(host):
    if isinstance(host, bytes):
        host = host.decode(errors="ignore")
    host = (host or "").strip("[]").lower()
    return host in ("", "localhost", "::1", "0.0.0.0") or host.startswith("127.")


def _bloquear(alvo):
    TENTATIVAS.append(alvo)
    print(f"\n[trava] {MENSAGEM}: {alvo}", file=sys.__stderr__)
    raise ChamadaRealBloqueada(f"{MENSAGEM}: {alvo} — use mock explícito no teste")


def instalar():
    if getattr(socket, "_trava_teste_instalada", False):
        return
    socket._trava_teste_instalada = True

    getaddrinfo_original = socket.getaddrinfo

    def getaddrinfo(host, *args, **kwargs):
        if host is not None and not _local(host):
            _bloquear(f"DNS {host}")
        return getaddrinfo_original(host, *args, **kwargs)

    socket.getaddrinfo = getaddrinfo

    for metodo in ("connect", "connect_ex"):
        original = getattr(socket.socket, metodo)

        def conectar(self, endereco, _original=original):
            if self.family in (socket.AF_INET, socket.AF_INET6) and not _local(endereco[0]):
                _bloquear(f"conexão {endereco[0]}:{endereco[1]}")
            return _original(self, endereco)

        setattr(socket.socket, metodo, conectar)

    # Firestore: o app inteiro passa a usar o fake do servidor local (em
    # memória, sem arquivo) — com ou sem FIREBASE_CREDENTIALS_JSON no ambiente.
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if raiz not in sys.path:
        sys.path.insert(0, raiz)
    from scripts.dev.firestore_fake import instalar as instalar_firestore_fake
    instalar_firestore_fake()

    try:  # e se algo ainda tentar criar o Client real (gRPC não passa pelo socket)
        from google.cloud.firestore_v1 import client as firestore_client

        def client_bloqueado(self, *args, **kwargs):
            _bloquear("Firestore real (google.cloud.firestore Client)")

        firestore_client.Client.__init__ = client_bloqueado
    except ImportError:
        pass

    run_original = unittest.TestCase.run

    def run(self, result=None):
        antes = len(TENTATIVAS)
        retorno = run_original(self, result)
        novas = TENTATIVAS[antes:]
        if novas and result is not None and not getattr(self, "espera_chamada_bloqueada", False):
            try:
                raise AssertionError(f"{MENSAGEM}: o teste tentou {novas} (o código engoliu o erro) — use mock explícito")
            except AssertionError:
                result.addFailure(self, sys.exc_info())
        return retorno

    unittest.TestCase.run = run
