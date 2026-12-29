"""Clientes de exemplo para ver os dashboards preenchidos no SERVIDOR LOCAL
(SQLite em %LOCALAPPDATA%\\migracao-web-teste\\local.db). Nunca toca a produção.

    .venv/Scripts/python.exe -m scripts.dev.exemplos_dashboards            # cria (ou recria)
    .venv/Scripts/python.exe -m scripts.dev.exemplos_dashboards --remover  # só apaga os exemplos

Cria 64 clientes com IdCentral "EX-001" em diante, com objetivos,
impedimentos, migrações, contatos, flags e Health. Rodar de novo apaga e
recria SÓ os clientes "EX-" (com datas contadas a partir de hoje); os outros
não são tocados. Depois, reinicie o servidor local (cache de 5 min).
"""
import os
import random
import sys
from datetime import datetime, time, timedelta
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

from sqlalchemy import delete, select  # noqa: E402

from impedimentos_sql import CATEGORIAS  # noqa: E402
from marcos_implantacao import IMPLANTACAO_MARCO_PRAZOS, IMPLANTACAO_MARCOS  # noqa: E402
from models import (  # noqa: E402
    Cliente, ClienteHealthRegistro, ClienteObjetivo, ClienteObjetivoImpedimento, ClienteObjetivoItem, ContatoAtivo,
    Flag, FlagEvento, Migracao, Usuario,
)
from objetivos_sql import ITEM_CHECKLIST_PRIMEIRO_VALOR  # noqa: E402

PREFIXO = "EX-"
FUSO = ZoneInfo("America/Sao_Paulo")
agora = datetime.now(FUSO)
hoje = agora.date()
r = random.Random(2026)  # mesma semente: rodar de novo dá os mesmos clientes

NOMES_A = ["Rota", "Via", "Sentinela", "Horizonte", "Cometa", "Litoral", "Planalto", "Aurora", "Trilha", "Bússola",
           "Farol", "Serrana", "Pantanal", "Atlas", "Órbita", "Guará"]
NOMES_B = ["Rastreamento", "Sat", "Frotas", "Monitoramento"]
ESTADOS = ["SP"] * 9 + ["MG"] * 5 + ["PR"] * 4 + ["RJ"] * 3 + ["SC"] * 3 + ["RS"] * 3 + ["GO"] * 2 + ["BA"] * 2 + ["PE", "CE", "MT", "ES"]
OBJETIVOS = ["Telemetria configurada", "Treinamento da equipe", "Integração financeira", "App personalizado publicado",
             "Relatórios automáticos", "Cercas e alertas", "Bloqueio remoto", "Jornada do motorista"]
PLATAFORMAS = ["Getrak"] * 6 + ["Traquimi"] * 4 + ["Rastrosat"] * 3 + ["Softruck"] * 2 + ["Planilha própria", "Outra plataforma"]
MOTIVOS_ATRASO = ["nao_responde", "sem_estrutura", "problema_tecnico", "nao_executa"]
PROBLEMAS = ["Instabilidade na comunicação dos equipamentos", "Cliente reclama do prazo de suporte",
             "Queda no uso da plataforma", "Dúvida sobre cobrança"]


def dia(d):
    return d.isoformat()


def remover(s):
    ids = list(s.scalars(select(Cliente.id).where(Cliente.idcentral.like(f"{PREFIXO}%"))))
    objetivos = select(ClienteObjetivo.id).where(ClienteObjetivo.cliente_id.in_(ids))
    flags = select(Flag.id).where(Flag.cliente_id.in_(ids))
    s.execute(delete(ClienteObjetivoItem).where(ClienteObjetivoItem.cliente_objetivo_id.in_(objetivos)))
    s.execute(delete(ClienteObjetivoImpedimento).where(ClienteObjetivoImpedimento.cliente_objetivo_id.in_(objetivos)))
    s.execute(delete(FlagEvento).where(FlagEvento.flag_id.in_(flags)))
    for modelo in (ClienteObjetivo, Flag, Migracao, ContatoAtivo, ClienteHealthRegistro):
        s.execute(delete(modelo).where(modelo.cliente_id.in_(ids)))
    s.execute(delete(Cliente).where(Cliente.id.in_(ids)))
    return len(ids)


def criar_cliente(s, n, fase, pessoas):
    entrada = hoje - timedelta(days={"implantacao": r.randint(4, 75), "onboarding": r.randint(45, 185),
                                     "ongoing": r.randint(200, 600)}[fase])
    # Data em que cada marco foi concluído: perto do prazo, às vezes depois.
    concluidos = {}
    for marco in IMPLANTACAO_MARCOS:
        fim = entrada + timedelta(days=round(IMPLANTACAO_MARCO_PRAZOS[marco] * r.uniform(0.7, 1.25)))
        if fim > hoje:
            break
        concluidos[marco] = dia(fim)
    etapa = next((m for m in IMPLANTACAO_MARCOS if m not in concluidos), "concluido")
    atrasado = etapa != "concluido" and (hoje - entrada).days > IMPLANTACAO_MARCO_PRAZOS[etapa]
    implantado = fase != "implantacao"
    csm = pessoas["ana"] if fase != "ongoing" else r.choice([pessoas["luiz"], pessoas["rafa"], pessoas["rafa"]])
    comercial = r.choice([pessoas["caio"], pessoas["caio"], pessoas["vera"]])
    ultima = max(entrada, hoje - timedelta(days=r.choice([1, 2, 4, 6, 9, 12, 14, 18, 24, 31])))
    c = Cliente(
        idcentral=f"{PREFIXO}{n:03d}", cliente=f"{NOMES_A[n % 16]} {NOMES_B[(n // 16) % 4]}",
        estagio="ongoing" if fase == "ongoing" else "onboarding", tem_implantacao=True, data_entrada=dia(entrada),
        valor_contrato=r.randint(8, 95) * 100, estado=r.choice(ESTADOS),
        responsavel_usuario_id=csm.id if n % 13 else None, csm_nome=csm.nome_responsavel if n % 13 else "",
        vendedor_usuario_id=comercial.id, vendedor_nome=comercial.nome_responsavel,
        implantador_usuario_id=pessoas["ivo"].id, implantador_nome=pessoas["ivo"].nome_responsavel,
        implantado=implantado, implantado_em=dia(entrada + timedelta(days=r.randint(24, 44))) if implantado else "",
        etapa=etapa, marcos_concluidos=list(concluidos), marcos_concluidos_em=concluidos,
        marcos_atualizado_em=max(concluidos.values(), default=""),
        concluido_em=concluidos.get("marco-5", ""),
        motivo_atraso={"marco": etapa, "motivo": r.choice(MOTIVOS_ATRASO)} if atrasado and r.random() < 0.7 else None,
        ultima_acao="Contato de acompanhamento", ultima_acao_data=dia(ultima),
    )
    s.add(c)
    s.flush()
    return c, entrada


def criar_objetivos(s, c, entrada, fase):
    criado = datetime.combine(entrada, time(12))
    idade = (hoje - entrada).days
    fim = r.randint(22, 58)
    universal = ClienteObjetivo(cliente_id=c.id, nome="Implantação", universal=True, prazo_dias=45, criado_em=criado,
                                feito=fase != "implantacao", concluido_em=dia(entrada + timedelta(days=fim)) if fase != "implantacao" else "")
    valor = r.randint(6, 24)
    percebeu = valor <= idade and (fase != "implantacao" or r.random() < 0.6)
    universal.itens = [ClienteObjetivoItem(texto=ITEM_CHECKLIST_PRIMEIRO_VALOR, feito=percebeu,
                                           concluido_em=dia(entrada + timedelta(days=valor)) if percebeu else "")]
    s.add(universal)
    chance = {"implantacao": 0.45, "onboarding": 0.8, "ongoing": 0.97}[fase]
    for i, nome in enumerate(r.sample(OBJETIVOS, r.randint(2, 4))):
        dias = r.randint(5, 20) if i == 0 else r.randint(14, 60)
        feito = dias <= idade and r.random() < chance
        o = ClienteObjetivo(cliente_id=c.id, nome=nome, ordem=i + 1, prazo_dias=r.choice([20, 30, 45, 60]), criado_em=criado,
                            feito=feito, concluido_em=dia(entrada + timedelta(days=dias)) if feito else "")
        s.add(o)
        s.flush()
        # Impedimento resolvido em parte dos concluídos; ativo em parte dos abertos.
        if r.random() < (0.18 if feito else 0.45):
            resp = r.choice(["cliente", "cliente", "cliente", "systemsat", "systemsat", "terceiro"])
            inicio = entrada + timedelta(days=1) if feito else max(entrada, hoje - timedelta(days=r.randint(3, 40)))
            s.add(ClienteObjetivoImpedimento(
                cliente_objetivo_id=o.id, responsabilidade=resp, categoria=r.choice(CATEGORIAS[resp][:4]),
                descricao="Impedimento de exemplo", data_inicio=dia(inicio), status="resolvido" if feito else "ativo",
                data_resolucao=dia(entrada + timedelta(days=dias)) if feito else ""))


def criar_migracao(s, c, n, entrada, fase):
    if fase == "ongoing" and n % 4 == 0:
        return
    m = Migracao(cliente_id=c.id, plataforma_origem=r.choice(PLATAFORMAS), qtd_placas=r.randint(40, 900))
    if fase == "ongoing":
        inicio = hoje - timedelta(days=r.randint(75, 330))
        fim = inicio + timedelta(days=r.randint(15, 70))
        m.data_inicio, m.data_fim = dia(inicio), dia(fim)
        if n % 6 == 1:
            m.status, m.motivo = "cancelada", r.choice(["Cliente desistiu de migrar", "Vai cadastrar a base do zero"])
        else:
            m.status, m.resultado = "concluida", r.choice(["concluida", "concluida", "concluida_pendencias"])
    else:
        m.data_inicio = dia(max(entrada, hoje - timedelta(days=r.randint(5, 60))))
        m.etapa = r.choice(["analise", "aguardando_comandos", "comando_enviado", "conferencia", "paralisada"])
        m.etapa_desde = datetime.combine(hoje - timedelta(days=r.randint(0, 4)), time(12))
        if m.etapa == "paralisada":
            m.motivo_paralisacao = "Aguardando a planilha da plataforma de origem"
    s.add(m)


def criar_contatos(s, c, entrada):
    if r.random() > 0.72:
        return
    for atras in {r.randint(0, 27), r.randint(28, 58)}:
        data = hoje - timedelta(days=atras)
        if data >= entrada:
            s.add(ContatoAtivo(cliente_id=c.id, data=data, usuario_id=c.responsavel_usuario_id, usuario_nome=c.csm_nome,
                               nota="Contato de exemplo", canal=r.choice(["ligacao", "whatsapp", "reuniao"]), resultado="falei"))


def criar_flag(s, c, nivel):
    abertura = agora - timedelta(days=r.randint(1, 20), hours=r.randint(1, 8))
    f = Flag(cliente_id=c.id, nivel=nivel, problema=r.choice(PROBLEMAS), status=r.choice(["nova", "plano", "tratativa"]),
             aberta_em=abertura, status_desde=abertura, responsavel_usuario_id=c.responsavel_usuario_id,
             responsavel_nome=c.csm_nome, aberta_por_nome=c.csm_nome, caminho=nivel)
    s.add(f)
    s.flush()
    s.add(FlagEvento(flag_id=f.id, tipo="abertura", para=nivel, data=abertura, autor_nome=c.csm_nome))
    c.flag = {"yellow": "Yellow Flag", "red": "Red Flag", "black": "Black Flag"}[nivel]


def criar_health(s, c, entrada, fase, nivel):
    base = {"red": 52, "black": 40, "yellow": 68}.get(nivel) or r.randint(76, 96)
    for atras in range(89, -1, -1):
        data = hoje - timedelta(days=atras)
        if data < entrada:
            continue
        # Queda suave no meio do período e recuperação no fim.
        curva = -9 * max(0, 1 - abs(atras - 45) / 35)
        score = max(0, min(100, round(base + curva + r.uniform(-2, 2))))
        s.add(ClienteHealthRegistro(cliente_id=c.id, data=data, score=score, origem="sistema", fase=fase, fatores=[{
            "chave": "flags", "nome": "Flags", "valor": "", "desconto": 100 - score, "sem_dados": False,
            "detalhe": "Dado de exemplo"}]))


def main():
    with db_sql.obter_sessao() as s:
        apagados = remover(s)
        if "--remover" in sys.argv:
            print(f"{apagados} clientes de exemplo apagados.")
            return
        pessoas = {u.usuario_norm: u for u in s.scalars(select(Usuario))}
        faltam = {"ana", "luiz", "rafa", "ivo", "caio", "vera"} - set(pessoas)
        if faltam:
            raise SystemExit(f"Usuários de exemplo não encontrados: {', '.join(sorted(faltam))}.")
        fases = ["implantacao"] * 14 + ["onboarding"] * 18 + ["ongoing"] * 32
        niveis = {3: "yellow", 20: "red", 27: "yellow", 34: "red", 37: "yellow", 41: "red", 44: "yellow", 48: "red",
                  50: "black", 53: "yellow", 57: "red", 61: "yellow"}
        for n, fase in enumerate(fases, start=1):
            c, entrada = criar_cliente(s, n, fase, pessoas)
            criar_objetivos(s, c, entrada, fase)
            criar_migracao(s, c, n, entrada, fase)
            criar_contatos(s, c, entrada)
            if n in niveis:
                criar_flag(s, c, niveis[n])
            criar_health(s, c, entrada, fase, niveis.get(n))
        print(f"{len(fases)} clientes de exemplo criados ({apagados} antigos substituídos).")
    print("Reinicie o servidor local e abra http://127.0.0.1:5052 (admin / admin123).")


if __name__ == "__main__":
    main()
