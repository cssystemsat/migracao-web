"""CNPJ e endereços do cliente (2026-12-08): validação pura
(documento_endereco.py) e gravação pelo PUT /api/clientes/<id>."""
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app
import db_sql
import documento_endereco as de
import rotas.clientes
from models import Base, Cliente, Usuario

UFS = {"SP", "PE"}
CNPJ_OK = "11222333000181"


class ValidacaoTest(unittest.TestCase):
    def test_cnpj_valido_e_invalido(self):
        self.assertTrue(de.cnpj_valido(CNPJ_OK))
        self.assertFalse(de.cnpj_valido("11222333000182"))
        self.assertFalse(de.cnpj_valido("11111111111111"))
        self.assertFalse(de.cnpj_valido("123"))

    def test_limpa_formatacao_e_espacos(self):
        r = de.normalizar({"cnpj": "11.222.333/0001-81", "endereco_cep": "01310-100",
                           "endereco_logradouro": "  Av.   Paulista ", "corresp_estado": "pe"}, {}, UFS)
        self.assertEqual(r["cnpj"], CNPJ_OK)
        self.assertEqual(r["endereco_cep"], "01310100")
        self.assertEqual(r["endereco_logradouro"], "Av. Paulista")
        self.assertEqual(r["corresp_estado"], "PE")

    def test_vazio_e_permitido(self):
        r = de.normalizar({"cnpj": "", "endereco_cep": ""}, {}, UFS)
        self.assertEqual((r["cnpj"], r["endereco_cep"]), ("", ""))

    def test_erros(self):
        for payload in ({"cnpj": "11.222.333/0001-82"}, {"endereco_cep": "123"},
                        {"corresp_cep": "1234567890"}, {"corresp_estado": "XX"}):
            with self.subTest(payload=payload), self.assertRaises(de.DocumentoEnderecoErro):
                de.normalizar(payload, {}, UFS)

    def test_campo_ausente_mantem_o_atual(self):
        r = de.normalizar({}, {"cnpj": CNPJ_OK, "corresp_cidade": "Recife"}, UFS)
        self.assertEqual(r["cnpj"], CNPJ_OK)
        self.assertEqual(r["corresp_cidade"], "Recife")
        self.assertEqual(r["endereco_bairro"], "")


class RotaTest(unittest.TestCase):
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
            c = Cliente(idcentral="c1", cliente="Central", estagio="ongoing", implantado=True)
            s.add(c)
            s.commit()
            self.cid = c.id
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id="u1", app_usuario_nome="Ana", app_usuario_perfil="adm")
        for alvo in ("registrar_acao",):
            p = patch.object(rotas.clientes, alvo)
            self.reg = p.start()
            self.addCleanup(p.stop)
        p = patch.object(rotas.clientes.health_sql, "registrar_health_seguro")
        p.start()
        self.addCleanup(p.stop)

    def _put(self, **extra):
        return self.client.put(f"/api/clientes/{self.cid}", json={"idcentral": "c1", "cliente": "Central",
                                                                  "estagio": "ongoing", **extra})

    def test_grava_cnpj_e_enderecos_e_audita(self):
        r = self._put(cnpj="11.222.333/0001-81", endereco_cep="01310-100", endereco_logradouro="Av. Paulista",
                      corresp_logradouro="Caixa Postal 10", corresp_cidade="Recife", corresp_estado="PE")
        self.assertEqual(r.status_code, 200, r.get_json())
        c = r.get_json()["cliente"]
        self.assertEqual(c["cnpj"], CNPJ_OK)
        self.assertEqual(c["endereco_cep"], "01310100")
        self.assertEqual(c["corresp_estado"], "PE")
        rotulos = {m["campo"] for m in self.reg.call_args.kwargs["mudancas"]}
        self.assertIn("cnpj", rotulos)
        self.assertIn("corresp_cidade", rotulos)

    def test_cnpj_invalido_400_sem_gravar(self):
        r = self._put(cnpj="11.222.333/0001-82")
        self.assertEqual(r.status_code, 400)
        self.assertIn("CNPJ", r.get_json()["error"])
        with self.SessionLocal() as s:
            self.assertEqual(s.get(Cliente, self.cid).cnpj, "")

    def test_email_grava_valida_e_nao_apaga(self):
        r = self._put(email=" contato@central.com.br ")
        self.assertEqual(r.get_json()["cliente"]["email"], "contato@central.com.br")
        self.assertIn("email", {m["campo"] for m in self.reg.call_args.kwargs["mudancas"]})
        for ruim in ("contato", "a@b", "a@b.com, c@d.com"):
            r = self._put(email=ruim)
            self.assertEqual(r.status_code, 400)
            self.assertIn("E-mail", r.get_json()["error"])
        # Formulário que não manda o campo (modal de cadastro) não apaga.
        self.assertEqual(self._put(objetivo="x").get_json()["cliente"]["email"], "contato@central.com.br")
        self.assertEqual(self._put(email="").get_json()["cliente"]["email"], "")

    def test_payload_sem_os_campos_nao_apaga(self):
        self._put(cnpj=CNPJ_OK, corresp_cidade="Recife")
        r = self._put(objetivo="x")
        self.assertEqual(r.get_json()["cliente"]["cnpj"], CNPJ_OK)
        self.assertEqual(r.get_json()["cliente"]["corresp_cidade"], "Recife")


if __name__ == "__main__":
    unittest.main()
