"""Dados de exemplo do Meu painel no SERVIDOR LOCAL (SQLite em
%LOCALAPPDATA%\\migracao-web-teste\\local.db). Nunca toca a produção.

    .venv/Scripts/python.exe -m scripts.dev.exemplos_meu_painel

Para a usuária "ana" (senha 123456), cria:
- tarefa atrasada há 4 dias (cliente Alfa) e tarefa que vence hoje (sem
  cliente) — e uma futura, que NÃO deve aparecer na fila;
- flag aberta há 10 dias (Alfa, urgente) e há 3 dias (Beta, prioridade);
- cliente "Ômega (churn de exemplo)" cancelado sem motivo e sem boleto.

Pode rodar de novo: o que já existe não é duplicado. Rode com o servidor
local já criado pelo menos uma vez (scripts.dev.servidor_local).
"""
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parents[2]
BANCO = Path(os.environ["LOCALAPPDATA"]) / "migracao-web-teste" / "local.db"
if not BANCO.exists():
    raise SystemExit("Banco local não existe: suba o servidor local uma vez (scripts.dev.servidor_local).")

# Isolamento ANTES de importar db_sql (que lê o .env).
os.environ["DATABASE_URL"] = f"sqlite:///{BANCO.as_posix()}"
os.chdir(RAIZ)
sys.path.insert(0, str(RAIZ))

import db_sql  # noqa: E402

if not db_sql.DATABASE_URL.startswith("sqlite:///") or "local.db" not in db_sql.DATABASE_URL:
    raise SystemExit(f"Abortado: DATABASE_URL não é o SQLite local ({db_sql.DATABASE_URL!r}).")

from sqlalchemy import select  # noqa: E402

from models import Cliente, ClienteChurn, Flag, Tarefa, Usuario  # noqa: E402

FUSO = ZoneInfo("America/Sao_Paulo")
agora = datetime.now(FUSO)
hoje = agora.date()
criados = []

with db_sql.obter_sessao() as s:
    ana = s.scalar(select(Usuario).where(Usuario.usuario_norm == "ana"))
    if ana is None:
        raise SystemExit("Usuária 'ana' não encontrada no banco local.")
    nome = ana.nome_responsavel or "Ana CS"
    alfa = s.scalar(select(Cliente).where(Cliente.idcentral == "3001"))
    beta = s.scalar(select(Cliente).where(Cliente.idcentral == "3002"))

    def tarefa(titulo, prazo, cliente=None):
        if s.scalar(select(Tarefa.id).where(Tarefa.titulo == titulo, Tarefa.responsavel_id == ana.id)):
            return
        s.add(Tarefa(titulo=titulo, data_limite=prazo.isoformat(), responsavel_id=ana.id, responsavel_nome=nome,
                     cliente_id=cliente.id if cliente else None, idcentral=cliente.idcentral if cliente else "",
                     cliente_nome=cliente.cliente if cliente else "", criado_por=ana.id, criado_por_nome=nome,
                     criado_em=hoje.isoformat(), publica=True))
        criados.append(f"tarefa: {titulo}")

    tarefa("[exemplo] Enviar proposta de renovação", hoje - timedelta(days=4), alfa)
    tarefa("[exemplo] Revisar contrato", hoje)
    tarefa("[exemplo] Tarefa futura (não aparece na fila)", hoje + timedelta(days=5))

    def flag(cliente, nivel, dias):
        if cliente is None or s.scalar(select(Flag.id).where(Flag.cliente_id == cliente.id, Flag.encerrada_em.is_(None))):
            return
        s.add(Flag(cliente_id=cliente.id, nivel=nivel, problema="[exemplo] Cliente reclamou de instabilidade",
                   aberta_em=agora - timedelta(days=dias), status_desde=agora - timedelta(days=dias),
                   aberta_por_id=ana.id, aberta_por_nome=nome,
                   responsavel_usuario_id=ana.id, responsavel_nome=nome))
        # Espelho usado pelas telas antigas (normalmente mantido por flags_sql).
        cliente.flag = {"yellow": "Yellow Flag", "red": "Red Flag", "black": "Black Flag"}[nivel]
        criados.append(f"flag {nivel} há {dias} dias: {cliente.cliente}")

    flag(alfa, "red", 10)
    flag(beta, "yellow", 3)

    if not s.scalar(select(Cliente.id).where(Cliente.idcentral == "3099")):
        omega = Cliente(idcentral="3099", cliente="Ômega (churn de exemplo)", estagio="ongoing", implantado=True,
                        responsavel_usuario_id=ana.id, csm_nome=nome)
        s.add(omega)
        s.flush()
        s.add(ClienteChurn(cliente_id=omega.id, data_saida=(hoje - timedelta(days=6)).isoformat(), tipo="Ongoing",
                           registrado_em=hoje.isoformat()))
        criados.append("cliente cancelado sem motivo e sem boleto: Ômega")

print("\n".join(criados) if criados else "Nada novo: os exemplos já existiam.")
print("Entre em http://127.0.0.1:5052 com ana / 123456.")
