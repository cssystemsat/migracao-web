"""Regra única do responsável principal (responsavel_sql)."""
import unittest
from types import SimpleNamespace

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

import responsavel_sql as r
from models import Base, Cliente, Usuario

ANA = {"id": "ana", "nome": "Ana"}    # CS
BETO = {"id": "beto", "nome": "Beto"}  # implantador


def cli(**campos):
    base = dict(estagio="onboarding", tem_implantacao=True, implantado=False, responsavel_usuario_id="ana",
                csm_nome="Ana", implantador_usuario_id="beto", implantador_nome="Beto")
    return SimpleNamespace(**{**base, **campos})


class RegraTest(unittest.TestCase):
    def test_em_implantacao_e_o_implantador(self):
        self.assertTrue(r.em_implantacao(cli()))
        self.assertEqual(r.responsavel(cli()), ("beto", "Beto"))
        self.assertEqual(r.nome_exibido(cli()), "Beto")

    def test_sem_implantador_nunca_cai_no_cs(self):
        c = cli(implantador_usuario_id=None, implantador_nome=" ")
        self.assertEqual(r.responsavel(c), (None, ""))
        self.assertEqual(r.nome_exibido(c), "Sem implantador")

    def test_implantado_ou_sem_implantacao_ou_ongoing_e_o_cs(self):
        for campos in ({"implantado": True}, {"tem_implantacao": False}, {"estagio": "ongoing"}):
            self.assertFalse(r.em_implantacao(cli(**campos)), campos)
            self.assertEqual(r.responsavel(cli(**campos)), ("ana", "Ana"), campos)
        self.assertEqual(r.nome_exibido(cli(implantado=True, responsavel_usuario_id=None, csm_nome="")),
                         "Sem responsável")

    def test_ordem_poe_as_linhas_sem_ninguem_no_fim(self):
        self.assertEqual(sorted(["Sem responsável", "zeca", "Sem implantador", "Ana"], key=r.ordem_exibicao),
                         ["Ana", "zeca", "Sem implantador", "Sem responsável"])


class FiltroSqlTest(unittest.TestCase):
    """O filtro SQL dá o mesmo resultado da regra em Python, em todas as
    combinações de fase e de vínculo (id, só nome, vazio, id de outro)."""

    def test_sql_igual_a_regra(self):
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine, tables=[Usuario.__table__, Cliente.__table__])
        vinculos = lambda uid, nome: [(uid, nome), (None, nome), (None, ""), ("outro", nome)]
        with Session(engine) as s:
            n = 0
            for estagio in ("onboarding", "ongoing", "implantacao"):
                for tem in (True, False):
                    for implantado in (True, False):
                        for csm in vinculos("ana", "Ana"):
                            for impl in vinculos("beto", "Beto") + [("ana", "Ana")]:
                                n += 1
                                s.add(Cliente(idcentral=str(n), cliente=str(n), estagio=estagio, tem_implantacao=tem,
                                              implantado=implantado, responsavel_usuario_id=csm[0], csm_nome=csm[1],
                                              implantador_usuario_id=impl[0], implantador_nome=impl[1]))
            s.commit()
            todos = s.scalars(select(Cliente)).all()
            self.assertEqual({c.id for c in todos if r.em_implantacao(c)},
                             set(s.scalars(select(Cliente.id).where(r.sql_em_implantacao()))))
            donos = {}
            for u in (ANA, BETO):
                esperado = {c.id for c in todos if r.e_usuario(c, r.papel_principal(c), u)}
                self.assertEqual(esperado, set(s.scalars(select(Cliente.id).where(r.sql_sou_o_responsavel(u)))))
                self.assertTrue(esperado)
                donos[u["id"]] = esperado
            self.assertFalse(donos["ana"] & donos["beto"])  # cada cliente tem um responsável só


if __name__ == "__main__":
    unittest.main()
