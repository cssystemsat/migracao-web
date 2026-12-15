"""Cliente HTTP do Radar (radar_api.py): desligado sem chave, formato de
erro, 429 com Retry-After, 503 com nova tentativa, paginação."""
import os
import unittest
from unittest.mock import MagicMock, patch

import requests

import radar_api


def _resp(status, json=None, headers=None):
    r = MagicMock()
    r.status_code = status
    r.ok = 200 <= status < 300
    r.headers = headers or {}
    r.json.return_value = json if json is not None else {}
    return r


class _Base(unittest.TestCase):
    def setUp(self):
        p = patch.dict(os.environ, {"RADAR_API_CHAVE": "chave-secreta", "RADAR_API_URL": "https://radar.teste/v1/"})
        p.start()
        self.addCleanup(p.stop)
        p = patch.object(radar_api.time, "sleep")
        self.sleep = p.start()
        self.addCleanup(p.stop)

    def mock_request(self, *respostas):
        p = patch.object(radar_api.requests, "request", side_effect=list(respostas))
        m = p.start()
        self.addCleanup(p.stop)
        return m


class ConfiguracaoTest(_Base):
    def test_sem_chave_desligado(self):
        with patch.dict(os.environ, {"RADAR_API_CHAVE": ""}):
            self.assertFalse(radar_api.configurado())
            with self.assertRaises(radar_api.RadarErro) as ctx:
                radar_api.buscar_central("1")
            self.assertEqual(ctx.exception.codigo, "nao_configurado")

    def test_url_e_autenticacao(self):
        m = self.mock_request(_resp(200, {"idCentral": "4521", "clientes": []}))
        self.assertEqual(radar_api.buscar_central("4521")["idCentral"], "4521")
        args, kwargs = m.call_args
        self.assertEqual(args, ("GET", "https://radar.teste/v1/centrais/4521"))
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer chave-secreta")

    def test_numero_do_evento(self):
        self.assertEqual(radar_api.numero_do_evento("evt_381"), 381)
        self.assertEqual(radar_api.numero_do_evento(12), 12)
        self.assertIsNone(radar_api.numero_do_evento("abc"))


class ErrosTest(_Base):
    def test_formato_de_erro(self):
        self.mock_request(_resp(404, {"erro": {"codigo": "central_nao_encontrada", "mensagem": "Central não encontrada"}}))
        with self.assertRaises(radar_api.RadarErro) as ctx:
            radar_api.buscar_central("9")
        self.assertEqual((ctx.exception.status, ctx.exception.codigo, str(ctx.exception)),
                         (404, "central_nao_encontrada", "Central não encontrada"))

    def test_erro_sem_corpo_tem_mensagem_padrao(self):
        r = _resp(401)
        r.json.side_effect = ValueError
        self.mock_request(r)
        with self.assertRaises(radar_api.RadarErro) as ctx:
            radar_api.buscar_central("9")
        self.assertIn("Chave do Radar", str(ctx.exception))

    def test_429_respeita_retry_after_uma_vez(self):
        m = self.mock_request(_resp(429, headers={"Retry-After": "7"}), _resp(200, {"clientes": []}))
        radar_api.buscar_central("1")
        self.sleep.assert_called_once_with(7.0)
        self.assertEqual(m.call_count, 2)

    def test_429_duas_vezes_desiste(self):
        self.mock_request(_resp(429, headers={"Retry-After": "1"}), _resp(429, headers={"Retry-After": "1"}))
        with self.assertRaises(radar_api.RadarErro) as ctx:
            radar_api.buscar_central("1")
        self.assertEqual(ctx.exception.status, 429)

    def test_503_tenta_de_novo_uma_vez(self):
        m = self.mock_request(_resp(503), _resp(200, {"clientes": []}))
        radar_api.buscar_central("1")
        self.assertEqual(m.call_count, 2)
        self.mock_request(_resp(503), _resp(503))
        with self.assertRaises(radar_api.RadarErro) as ctx:
            radar_api.buscar_central("1")
        self.assertEqual(ctx.exception.status, 503)

    def test_falha_de_conexao_nao_vaza_chave(self):
        self.mock_request(requests.ConnectionError("https://radar.teste?x chave-secreta"))
        with self.assertRaises(radar_api.RadarErro) as ctx:
            radar_api.buscar_central("1")
        self.assertNotIn("chave-secreta", str(ctx.exception))


class EndpointsTest(_Base):
    def test_listar_ocorrencias_percorre_paginas(self):
        pagina1 = [{"id": f"o{i}"} for i in range(500)]
        m = self.mock_request(_resp(200, {"ocorrencias": pagina1, "total": 501}),
                              _resp(200, {"ocorrencias": [{"id": "o500"}], "total": 501}))
        ocorrencias = radar_api.listar_ocorrencias("4521", desde="2026-12-01T00:00:00Z")
        self.assertEqual(len(ocorrencias), 501)
        self.assertEqual(m.call_args_list[1].kwargs["params"],
                         {"pagina": 2, "limite": 500, "desde": "2026-12-01T00:00:00Z"})

    def test_registrar_atualizacao(self):
        m = self.mock_request(_resp(200, {"criada": False, "ocorrencia": {"id": "o1"}}))
        r = radar_api.registrar_atualizacao("o1", "texto", autor="Duda", id_externo="crc-1")
        self.assertFalse(r["criada"])
        self.assertEqual(m.call_args.kwargs["json"], {"descricao": "texto", "autor": "Duda", "idExterno": "crc-1"})

    def test_listar_eventos(self):
        m = self.mock_request(_resp(200, {"eventos": [], "proximo": None}))
        radar_api.listar_eventos(381)
        self.assertEqual(m.call_args.kwargs["params"], {"depois": 381, "limite": 500})


if __name__ == "__main__":
    unittest.main()
