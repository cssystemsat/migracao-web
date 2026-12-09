"""Garante que a trava de serviços reais está ativa (e a instala quando a
suíte roda com `discover tests`, que importa este módulo antes de rodar
qualquer teste — o nome 000 é para isso). Ver tests/trava_servicos_reais.py."""
import socket
import unittest

try:
    from tests.trava_servicos_reais import ChamadaRealBloqueada, instalar
except ImportError:  # discover com tests/ como raiz
    from trava_servicos_reais import ChamadaRealBloqueada, instalar

instalar()


class TravaServicosReaisTest(unittest.TestCase):
    espera_chamada_bloqueada = True  # estes testes provocam a trava de propósito

    def test_requests_para_fora_bloqueado(self):
        import requests
        for url in ("https://sheets.googleapis.com/v4/spreadsheets/x",
                    "https://api.ssxdesk.com.br/Administration/Vehicle/Delete",
                    "https://api.smsmarket.com.br/webservice-rest/send-single"):
            with self.assertRaisesRegex(ChamadaRealBloqueada, "chamada real bloqueada em teste"):
                requests.get(url, timeout=1)

    def test_google_api_client_bloqueado(self):
        import httplib2
        with self.assertRaisesRegex(ChamadaRealBloqueada, "chamada real bloqueada em teste"):
            httplib2.Http(timeout=1).request("https://www.googleapis.com/drive/v3/files")

    def test_socket_por_ip_bloqueado(self):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            with self.assertRaises(ChamadaRealBloqueada):
                s.connect(("8.8.8.8", 443))
        finally:
            s.close()

    def test_firestore_real_bloqueado(self):
        from google.cloud.firestore_v1.client import Client
        with self.assertRaises(ChamadaRealBloqueada):
            Client(project="x")

    def test_localhost_liberado(self):
        servidor = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        servidor.bind(("127.0.0.1", 0))
        servidor.listen(1)
        cliente = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            cliente.connect(servidor.getsockname())
        finally:
            cliente.close()
            servidor.close()


class TesteQueEngoleErroFalhaTest(unittest.TestCase):
    espera_chamada_bloqueada = True  # o teste interno é que deve falhar
    def test_tentativa_engolida_vira_falha(self):
        """Simula um teste cujo código faz `except Exception: pass` em volta
        de uma chamada real: a trava acrescenta a falha mesmo assim."""
        class Interno(unittest.TestCase):
            def runTest(self):
                try:
                    socket.getaddrinfo("exemplo-externo.com.br", 443)
                except Exception:
                    pass
        resultado = unittest.TestResult()
        Interno().run(resultado)
        self.assertEqual(len(resultado.failures), 1)
        self.assertIn("chamada real bloqueada em teste", resultado.failures[0][1])


if __name__ == "__main__":
    unittest.main()
