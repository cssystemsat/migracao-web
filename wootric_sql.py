"""Acesso SQL às avaliações de NPS da Wootric persistidas localmente (ver
models.WootricAvaliacao / wootric_api.py). A Ficha lê só daqui — nunca
chama a API da Wootric na hora de abrir a tela; quem alimenta a tabela é a
sincronização incremental (ver sincronizar_avaliacoes_wootric em app.py)."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_

from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, WootricAvaliacao

FUSO_BR = ZoneInfo("America/Sao_Paulo")


def _avaliacao_para_dict(a):
    return {
        "wootric_id": a.wootric_id,
        "score": a.score,
        "text": a.texto,
        "email": a.email,
        "created_at": a.criado_em_wootric.isoformat() if a.criado_em_wootric else None,
    }


def listar_por_idcentral(idcentral):
    idcentral = (idcentral or "").strip()
    if not idcentral:
        return []
    with obter_sessao() as sessao:
        avaliacoes = (
            sessao.query(WootricAvaliacao)
            .filter(WootricAvaliacao.idcentral == idcentral)
            .order_by(WootricAvaliacao.criado_em_wootric.desc())
            .all()
        )
        return [_avaliacao_para_dict(a) for a in avaliacoes]


def data_mais_recente():
    """Timestamp (timezone-aware) da avaliação mais recente já salva, ou
    None se a tabela estiver vazia — usado como cursor da sincronização
    incremental."""
    with obter_sessao() as sessao:
        valor = sessao.query(func.max(WootricAvaliacao.criado_em_wootric)).scalar()
        if valor is None:
            return None
        return valor if valor.tzinfo else valor.replace(tzinfo=timezone.utc)


def upsert_respostas(respostas):
    """`respostas` = lista de dicts já normalizados por
    `wootric_api._normalizar_resposta` (wootric_id, idcentral, score, texto,
    email, criado_em_wootric). Ignora as sem idcentral (não dá pra achar o
    cliente — fica só fora da tabela, não é erro). Devolve
    (novas, atualizadas, sem_idcentral, novas_respostas) — a lista de
    respostas novas serve pra quem chama notificar o CSM do cliente (ver
    sincronizar_avaliacoes_wootric em app.py).

    Busca os existentes de uma vez só (1 SELECT com IN, não 1 por resposta)
    — na primeira sincronização (tabela vazia, até 1500 respostas de carga
    inicial) um SELECT por item deixaria isso lento de verdade contra um
    Postgres remoto (é round-trip de rede, não processamento)."""
    com_idcentral = [r for r in respostas if r["idcentral"]]
    sem_idcentral = len(respostas) - len(com_idcentral)
    if not com_idcentral:
        return 0, 0, sem_idcentral, []

    agora = datetime.now(timezone.utc)
    novas = atualizadas = 0
    novas_respostas = []
    with obter_sessao() as sessao:
        ids = [r["wootric_id"] for r in com_idcentral]
        existentes = {
            row.wootric_id: row
            for row in sessao.query(WootricAvaliacao).filter(WootricAvaliacao.wootric_id.in_(ids)).all()
        }
        for r in com_idcentral:
            existente = existentes.get(r["wootric_id"])
            if existente:
                existente.idcentral = r["idcentral"]
                existente.score = r["score"]
                existente.texto = r["texto"]
                existente.email = r["email"]
                existente.criado_em_wootric = r["criado_em_wootric"]
                existente.sincronizado_em = agora
                atualizadas += 1
            else:
                sessao.add(WootricAvaliacao(
                    wootric_id=r["wootric_id"],
                    idcentral=r["idcentral"],
                    score=r["score"],
                    texto=r["texto"],
                    email=r["email"],
                    criado_em_wootric=r["criado_em_wootric"],
                    sincronizado_em=agora,
                ))
                novas += 1
                novas_respostas.append(r)
    return novas, atualizadas, sem_idcentral, novas_respostas


# --- Painel de NPS (CRM → NPS) ---
# `criado_em_wootric` é gravado como timestamp sem fuso, em UTC (ver
# upsert_respostas) — por isso as comparações aqui usam "agora" em UTC sem
# fuso, e as datas saem com "Z" pro navegador converter pro horário local.

def _iso_utc(dt):
    return dt.replace(tzinfo=timezone.utc).isoformat() if dt else None


def _metricas_nps(scores):
    """Promotor 9-10, passivo 7-8, detrator 0-6. NPS = %promotores -
    %detratores, arredondado pra inteiro (escala -100 a 100)."""
    total = len(scores)
    promotores = sum(1 for s in scores if s >= 9)
    detratores = sum(1 for s in scores if s <= 6)
    passivos = total - promotores - detratores

    def pct(n):
        return round(n * 100 / total, 1) if total else 0.0

    return {
        "total": total,
        "nps": round((promotores - detratores) * 100 / total) if total else None,
        "promotores": promotores, "pct_promotores": pct(promotores),
        "passivos": passivos, "pct_passivos": pct(passivos),
        "detratores": detratores, "pct_detratores": pct(detratores),
    }


def _inicio_do_dia_br_em_utc(dia):
    """Meia-noite de `dia` (date) no horário de Brasília, em UTC sem fuso —
    o mesmo formato de `criado_em_wootric`."""
    local = datetime(dia.year, dia.month, dia.day, tzinfo=FUSO_BR)
    return local.astimezone(timezone.utc).replace(tzinfo=None)


def painel_nps(dias=30, agora=None, de=None, ate=None, tudo=False):
    """Avaliações do período (mais recentes primeiro) + métricas do período e
    do período anterior de mesmo tamanho (pras variações dos cartões). Cada
    avaliação vem com o cliente do app (nome, idcentral pra abrir a Ficha,
    CSM) e a avaliação anterior do mesmo e-mail, se houver.

    Período (2026-12-11): últimos `dias`; ou personalizado `de`..`ate`
    (datas do calendário de Brasília, os dois dias inclusive); ou `tudo`
    (todas as notas registradas — sem período anterior pra comparar).

    Poucas consultas no total (não 1 por avaliação): o banco de produção
    fica longe de quem testa local, e cada ida e volta pesa."""
    agora = agora or datetime.now(timezone.utc).replace(tzinfo=None)
    criado = WootricAvaliacao.criado_em_wootric
    if tudo:
        filtro_atual, filtro_anterior = [], None
    elif de and ate:
        inicio = _inicio_do_dia_br_em_utc(de)
        fim = _inicio_do_dia_br_em_utc(ate + timedelta(days=1))  # exclusivo
        filtro_atual = [criado >= inicio, criado < fim]
        filtro_anterior = [criado >= inicio - (fim - inicio), criado < inicio]
    else:
        inicio = agora - timedelta(days=dias)
        filtro_atual = [criado >= inicio, criado <= agora]
        filtro_anterior = [criado >= inicio - timedelta(days=dias), criado < inicio]
    with obter_sessao_leitura() as sessao:
        atuais = (
            sessao.query(WootricAvaliacao)
            .filter(*filtro_atual)
            .order_by(criado.desc())
            .all()
        )
        scores_anteriores = [
            score for (score,) in sessao.query(WootricAvaliacao.score).filter(*filtro_anterior)
        ] if filtro_anterior is not None else []

        # Histórico por e-mail (pra "avaliação anterior").
        emails = {a.email for a in atuais if a.email}
        historico = {}
        if emails:
            for email, criado, score in sessao.query(
                WootricAvaliacao.email, WootricAvaliacao.criado_em_wootric, WootricAvaliacao.score,
            ).filter(WootricAvaliacao.email.in_(emails)):
                historico.setdefault(email, []).append((criado, score))

        # Cliente do app: mesmo critério de buscar_cliente_por_idcentral_wootric
        # (codigo_idcentral primeiro, senão idcentral).
        codigos = {a.idcentral for a in atuais if a.idcentral}
        por_codigo, por_idcentral = {}, {}
        if codigos:
            for c in sessao.query(Cliente).filter(
                or_(Cliente.codigo_idcentral.in_(codigos), Cliente.idcentral.in_(codigos))
            ):
                if c.codigo_idcentral:
                    por_codigo.setdefault(c.codigo_idcentral, c)
                por_idcentral.setdefault(c.idcentral, c)

        avaliacoes = []
        for a in atuais:
            cliente = por_codigo.get(a.idcentral) or por_idcentral.get(a.idcentral)
            anteriores = [h for h in historico.get(a.email, []) if h[0] < a.criado_em_wootric]
            anterior = max(anteriores, key=lambda h: h[0]) if anteriores else None
            avaliacoes.append({
                "wootric_id": a.wootric_id,
                "score": a.score,
                "texto": a.texto or "",
                "email": a.email or "",
                "idcentral": a.idcentral,
                "criado_em": _iso_utc(a.criado_em_wootric),
                "cliente": {
                    "nome": cliente.cliente,
                    "idcentral": cliente.idcentral,
                    "csm": cliente.csm_nome or "",
                    "implantador": cliente.implantador_nome or "",
                    # pra regra "em implantação, o responsável é o implantador"
                    "tem_implantacao": cliente.tem_implantacao,
                    "implantado": cliente.implantado,
                } if cliente else None,
                "anterior": {"score": anterior[1], "criado_em": _iso_utc(anterior[0])} if anterior else None,
            })

    atual = _metricas_nps([a["score"] for a in avaliacoes])
    anterior = _metricas_nps(scores_anteriores) if filtro_anterior is not None else None
    return {
        "dias": None if (tudo or (de and ate)) else dias,
        "de": de.isoformat() if (de and ate and not tudo) else None,
        "ate": ate.isoformat() if (de and ate and not tudo) else None,
        "tudo": bool(tudo),
        "atual": atual, "anterior": anterior, "avaliacoes": avaliacoes,
    }

