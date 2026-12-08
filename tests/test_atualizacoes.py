"""Últimas atualizações (rotas/atualizacoes.py + atualizacoes.json): o arquivo
real é válido, a ordem é da mais recente para a mais antiga e só admin lê."""
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

import app
from rotas import atualizacoes


class ArquivoRealTest(unittest.TestCase):
    def test_arquivo_valido_com_ids_unicos_e_datas_iso(self):
        brutas = json.loads(atualizacoes.ARQUIVO_ATUALIZACOES.read_text(encoding="utf-8"))["atualizacoes"]
        lidas = atualizacoes.ler_atualizacoes()
        self.assertEqual(len(lidas), len(brutas), "alguma entrada do arquivo está sem id/data/título")
        ids = [a["id"] for a in lidas]
        self.assertEqual(len(ids), len(set(ids)), "id repetido")
        for a in lidas:
            date.fromisoformat(a["data"])
            self.assertTrue(a["itens"], a["id"])


class OrdemTest(unittest.TestCase):
    def ler(self, entradas):
        with tempfile.TemporaryDirectory() as pasta:
            caminho = Path(pasta) / "a.json"
            caminho.write_text(json.dumps({"atualizacoes": entradas}), encoding="utf-8")
            return atualizacoes.ler_atualizacoes(caminho)

    def test_data_desc_e_mesmo_dia_na_ordem_do_arquivo(self):
        lidas = self.ler([
            {"id": "velha", "data": "2026-01-01", "titulo": "V", "itens": ["x"]},
            {"id": "b", "data": "2026-02-01", "titulo": "B", "itens": ["x"]},
            {"id": "c", "data": "2026-02-01", "titulo": "C", "itens": ["x"]},
        ])
        self.assertEqual([a["id"] for a in lidas], ["b", "c", "velha"])

    def test_ignora_entrada_incompleta_e_item_vazio(self):
        lidas = self.ler([
            {"id": "ok", "data": "2026-01-01", "titulo": "T", "itens": ["x", "  "]},
            {"id": "", "data": "2026-01-02", "titulo": "Sem id"},
            {"id": "sem-titulo", "data": "2026-01-03"},
        ])
        self.assertEqual(lidas, [{"id": "ok", "data": "2026-01-01", "titulo": "T", "itens": ["x"]}])


class RotaTest(unittest.TestCase):
    def cliente(self, perfil):
        c = app.app.test_client()
        with c.session_transaction() as s:
            s["app_ok"] = True
            s["app_usuario_perfil"] = perfil
        return c

    def test_admin_le(self):
        r = self.cliente("adm").get("/api/atualizacoes")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.get_json()["atualizacoes"])

    def test_nao_admin_barrado(self):
        self.assertEqual(self.cliente("analista").get("/api/atualizacoes").status_code, 403)


if __name__ == "__main__":
    unittest.main()
