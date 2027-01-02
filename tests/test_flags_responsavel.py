"""A flag aberta acompanha o responsável principal do cliente em toda forma de
troca (flags_sql.alinhar_responsavel), com um evento por troca; e o script que
alinha as flags antigas."""
import contextlib
import io
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import app
import clientes_sql
import db_sql
import flags_sql
import transferencia_sql
import usuarios_sql
from models import Base, Cliente, Flag, FlagAcompanhante, FlagEvento, Usuario, UsuarioCarteiraFase
from rotas import ferramentas
from scripts.migracoes_unicas import alinhar_responsavel_flags as script

AUTOR = ("adm", "Adm")
TODAS = ("implantacao", "onboarding", "ongoing")


class FlagAcompanhaResponsavelTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        event.listen(self.engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.S = sessionmaker(bind=self.engine, future=True, expire_on_commit=False)
        p = patch.object(db_sql, "SessionLocal", self.S)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        pessoas = {"ana": TODAS, "bia": TODAS, "beto": TODAS, "caio": TODAS, "nova": ("implantacao", "onboarding")}
        with self.S() as s:
            s.add(Usuario(id="adm", usuario="adm", usuario_norm="adm", senha_hash="x"))
            for uid in pessoas:
                s.add(Usuario(id=uid, usuario=uid, usuario_norm=uid, senha_hash="x", nome_responsavel=uid.title(),
                              area="CS", tem_carteira=True))
            s.flush()
            s.add_all(UsuarioCarteiraFase(usuario_id=u, fase=f) for u, fases in pessoas.items() for f in fases)
            s.commit()
        self.client = app.app.test_client()
        with self.client.session_transaction() as s:
            s.update(app_ok=True, app_usuario_id="adm", app_usuario_nome="Adm", app_usuario_perfil="adm",
                     app_usuario_admin=True)

    def _cliente(self, csm="ana", implantador="beto", **campos):
        """Cliente em implantação com flag aberta. -> (cliente_id, flag_id)."""
        with self.S() as s:
            c = Cliente(**{"idcentral": "c1", "cliente": "Central", "estagio": "onboarding", "implantado": False,
                           "responsavel_usuario_id": csm, "csm_nome": (csm or "").title(),
                           "implantador_usuario_id": implantador, "implantador_nome": (implantador or "").title(),
                           **campos})
            s.add(c)
            s.commit()
            cid = c.id
        return cid, flags_sql.abrir(cid, "red", "x", AUTOR)["id"]

    def _dono(self, fid):
        with self.S() as s:
            f = s.get(Flag, fid)
            return f.responsavel_usuario_id, f.responsavel_nome

    def _trocas(self, fid):
        with self.S() as s:
            return [(e.de, e.para, e.texto) for e in s.scalars(
                select(FlagEvento).where(FlagEvento.flag_id == fid, FlagEvento.tipo == "responsavel").order_by(FlagEvento.id))]

    def _acompanhantes(self, fid):
        with self.S() as s:
            return set(s.scalars(select(FlagAcompanhante.usuario_id).where(FlagAcompanhante.flag_id == fid)))

    def _put(self, cid, **dados):
        r = self.client.put(f"/api/clientes/{cid}", json={"idcentral": "c1", "cliente": "Central", **dados})
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["cliente"]

    def test_abrir_grava_o_principal(self):
        _, fid = self._cliente()
        self.assertEqual(self._dono(fid), ("beto", "Beto"))

    def test_ligar_e_desligar_implantado(self):
        cid, fid = self._cliente()
        for ligado, dono in ((True, ("ana", "Ana")), (False, ("beto", "Beto"))):
            r = self.client.put(f"/api/clientes/{cid}/implantado", json={"implantado": ligado})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(self._dono(fid), dono)
        self.assertEqual(self._trocas(fid), [("Beto", "Ana", "Cliente marcado como implantado"),
                                             ("Ana", "Beto", "Cliente desmarcado como implantado")])
        with self.S() as s:
            autores = set(s.scalars(select(FlagEvento.autor_id).where(FlagEvento.tipo == "responsavel")))
        self.assertEqual(autores, {"adm"})
        self.assertEqual(self._acompanhantes(fid), {"ana", "beto"})  # ninguém sai

    def test_sem_implantador(self):
        cid, fid = self._cliente(implantador=None)
        self.assertEqual(self._dono(fid), (None, ""))
        self.assertEqual(flags_sql.obter(fid)["responsavel_nome"], "Sem implantador")
        self.client.put(f"/api/clientes/{cid}/implantado", json={"implantado": True})
        self.client.put(f"/api/clientes/{cid}/implantado", json={"implantado": False})
        self.assertEqual([t[:2] for t in self._trocas(fid)], [("Sem implantador", "Ana"), ("Ana", "Sem implantador")])

    def test_mudar_de_fase_gera_um_evento_so(self):
        cid, fid = self._cliente()
        self._put(cid, csm="Ana", estagio="ongoing")
        self.assertEqual(self._dono(fid), ("ana", "Ana"))
        self.assertEqual(self._trocas(fid), [("Beto", "Ana", "Cliente passou para Ongoing")])

    def test_mudar_de_fase_com_cs_que_nao_atende_gera_um_evento_so(self):
        cid, fid = self._cliente(csm="nova")
        cliente = self._put(cid, csm="Nova", estagio="ongoing")
        self.assertEqual((cliente["csm"], cliente["implantado"]), ("", True))
        self.assertEqual(self._dono(fid), (None, ""))
        self.assertEqual(self._trocas(fid), [("Beto", "Sem responsável", "Cliente passou para Ongoing")])

    def test_ficha_troca_implantador_leva_e_troca_cs_nao(self):
        cid, fid = self._cliente()
        self._put(cid, csm="Bia", implantador="Beto")
        self.assertEqual(self._dono(fid), ("beto", "Beto"))
        self.assertEqual(self._trocas(fid), [])
        self.assertEqual(self._acompanhantes(fid), {"ana", "beto", "bia"})  # CS novo acompanha
        self._put(cid, csm="Bia", implantador="Caio")
        self.assertEqual(self._dono(fid), ("caio", "Caio"))
        self._put(cid, csm="Bia", implantador="")
        self.assertEqual(self._trocas(fid), [("Beto", "Caio", ""), ("Caio", "Sem implantador", "")])

    def test_ficha_troca_cs_de_implantado_leva(self):
        cid, fid = self._cliente(implantado=True)
        self._put(cid, csm="Bia")
        self.assertEqual(self._dono(fid), ("bia", "Bia"))
        self.assertEqual(self._trocas(fid), [("Ana", "Bia", "")])

    def test_sincronizar_planilha(self):
        cid, fid = self._cliente()
        chaves = [c for c, _ in ferramentas.CAMPOS_SYNC_PLANILHA]
        novo = {**dict.fromkeys(chaves, ""), "idcentral": "c1", "cliente": "Central", "implantador": "Caio", "csm": "Bia",
                "_ausentes": {c for c in chaves if c not in ("implantador", "csm")}}
        item = {"acao": "atualizar", "cliente_id": cid, "novo": novo, "linha_raw": {}, "mudancas": []}
        with app.app.test_request_context():
            self.assertEqual(ferramentas._aplicar_itens_sync_planilha([item]), (0, 1, []))
        self.assertEqual(self._dono(fid), ("caio", "Caio"))
        self.assertEqual(self._trocas(fid), [("Beto", "Caio", "Sincronizar Planilha")])

    def test_transferir_csm_nao_toma_a_flag_em_implantacao(self):
        cid, fid = self._cliente()
        transferencia_sql.aplicar("csm", "bia", AUTOR, origem_id="ana")
        self.assertEqual(self._dono(fid), ("beto", "Beto"))
        self.assertEqual(self._trocas(fid), [])
        self.assertIn("bia", self._acompanhantes(fid))
        transferencia_sql.aplicar("implantador", "caio", AUTOR, origem_id="beto")
        self.assertEqual(self._dono(fid), ("caio", "Caio"))
        self.assertEqual(self._trocas(fid), [("Beto", "Caio", "Transferência de carteira")])
        with self.S() as s:
            s.get(Cliente, cid).implantado = True
            s.get(Flag, fid).responsavel_usuario_id, s.get(Flag, fid).responsavel_nome = "bia", "Bia"
            s.commit()
        transferencia_sql.aplicar("csm", "ana", AUTOR, origem_id="bia")
        self.assertEqual(self._dono(fid), ("ana", "Ana"))

    def test_liberar_csm_avulso(self):
        cid, fid = self._cliente(csm="nova", implantado=True, estagio="ongoing")
        transferencia_sql.liberar_csm_fora_da_fase(autor=AUTOR)
        self.assertEqual(self._dono(fid), (None, ""))
        self.assertEqual([t[:2] for t in self._trocas(fid)], [("Nova", "Sem responsável")])

    def test_trocar_o_nome_de_exibicao_nao_gera_evento(self):
        cid, fid = self._cliente()
        with self.S() as s:
            s.get(Usuario, "beto").nome_responsavel = "Beto Lima"
            usuarios_sql.sincronizar_nome_nos_clientes(s, s.get(Usuario, "beto"))
            s.commit()
        self.assertEqual(self._dono(fid), ("beto", "Beto Lima"))
        self.assertEqual(self._trocas(fid), [])

    def test_flag_encerrada_fica_com_o_da_epoca(self):
        cid, fid = self._cliente()
        flags_sql.encerrar(fid, "ok", "resolvida", AUTOR)
        self.client.put(f"/api/clientes/{cid}/implantado", json={"implantado": True})
        self.assertEqual(self._dono(fid), ("beto", "Beto"))
        self.assertEqual(flags_sql.obter(fid)["responsavel_nome"], "Beto")

    def test_edicao_que_nao_troca_responsavel_nao_mexe_na_flag_antiga(self):
        """Flag gravada com o CS antes da regra: só o script (ou uma troca de
        verdade) a corrige, para o evento não sair no nome de quem salvou outra coisa."""
        cid, fid = self._cliente()
        with self.S() as s:
            s.get(Flag, fid).responsavel_usuario_id, s.get(Flag, fid).responsavel_nome = "ana", "Ana"
            s.commit()
        clientes_sql.atualizar_cliente(cid, {"objetivo": "novo"}, autor=AUTOR)
        self.assertEqual(self._dono(fid), ("ana", "Ana"))
        self.assertEqual(flags_sql.listar_quadro()[0]["responsavel_nome"], "Beto")  # a tela já mostra o certo

    def test_script_simula_sem_gravar_e_aplica_uma_vez(self):
        cid, fid = self._cliente()
        with self.S() as s:
            s.get(Flag, fid).responsavel_usuario_id, s.get(Flag, fid).responsavel_nome = "ana", "Ana"
            s.commit()
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida):
            script.main([])
        self.assertIn("c1 | Central | red | em implantação | Ana -> Beto", saida.getvalue())
        self.assertIn("nada foi gravado", saida.getvalue())
        self.assertEqual(self._dono(fid), ("ana", "Ana"))
        with contextlib.redirect_stdout(saida):
            script.main(["--aplicar"])
        self.assertEqual(self._dono(fid), ("beto", "Beto"))
        self.assertEqual([t[:2] for t in self._trocas(fid)], [("Ana", "Beto")])
        self.assertEqual(script.aplicar(), 0)  # de novo: nada
        self.assertEqual(script.simular(), ([], 1))


if __name__ == "__main__":
    unittest.main()
