"""Progresso pela planilha (Kanban de Migração): uma planilha por vez, numa
fila (2026-12-15). Antes eram dezenas de threads em paralelo, que estouravam
a memória do Render depois da importação do histórico."""
import threading
import time
import unittest
from unittest.mock import patch

import tests  # noqa: F401 — ambiente de teste
from rotas import migracao as rm


class FilaPercentualTest(unittest.TestCase):
    def setUp(self):
        p = patch.object(rm, "PERCENTUAL_AUTOMATICO_LIGADO", True)
        p.start()
        self.addCleanup(p.stop)
        with rm._PERCENTUAL_LOCK:
            rm._PERCENTUAL_EM_ATUALIZACAO.clear()
            rm._PERCENTUAL_TENTATIVA.clear()

    def test_uma_por_vez_e_sem_reler_falha(self):
        ativas = {"agora": 0, "max": 0}
        trava = threading.Lock()
        chamadas = []

        def ler(link):
            with trava:
                ativas["agora"] += 1
                ativas["max"] = max(ativas["max"], ativas["agora"])
            time.sleep(0.01)
            chamadas.append(link)
            with trava:
                ativas["agora"] -= 1
            raise RuntimeError("planilha sem a aba Migração")

        with patch.object(rm.planilha_migracao, "calcular_progresso_migracao", side_effect=ler), \
                patch.object(rm.migracoes_sql, "atualizar_percentual"):
            for mid in range(900001, 900011):
                rm._percentual_migracao_para_lista(None, mid, f"https://x/{mid}", 0, None)
            rm._PERCENTUAL_FILA.join()
            self.assertEqual(len(chamadas), 10)
            self.assertEqual(ativas["max"], 1)
            # Falhou há pouco: não entra na fila de novo.
            for mid in range(900001, 900011):
                rm._percentual_migracao_para_lista(None, mid, f"https://x/{mid}", 0, None)
            rm._PERCENTUAL_FILA.join()
            self.assertEqual(len(chamadas), 10)


class PercentualDesligadoTest(unittest.TestCase):
    def test_desligado_nao_le_planilha(self):
        with patch.object(rm.planilha_migracao, "calcular_progresso_migracao") as ler:
            self.assertEqual(rm._percentual_migracao_para_lista(None, 1, "https://x", 42, None), 42)
            rm._PERCENTUAL_FILA.join()
            ler.assert_not_called()


if __name__ == "__main__":
    unittest.main()
