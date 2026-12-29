"""Indicadores do Dashboard inicial (2026-12-16): seis cards no formato
"número grande + meta + linha de evolução + mini-indicadores", calculados só
com o que o sistema já guarda (nada novo é gravado aqui).

Cada card sai do mesmo formato (ver _card) e é calculado sozinho: um falhar
não derruba os outros (vira {"erro": ...} só naquele card).

Regras de cada indicador (detalhe em docs/DOCUMENTACAO_FUNCIONAL.md):
- Cobertura de base mensal: clientes ativos com contato "falei" no mês até
  hoje / clientes ativos (mesma regra do Controle de contatos).
- TTFV médio, Tempo de implantação e Tempo de migração: média dos que
  terminaram nos últimos 12 meses; a linha mostra essa mesma média no fim de
  cada mês (média móvel de 12 meses).
- Health score médio: média dos scores calculados pelo sistema no dia.
- Red flags: flags vermelhas abertas em cada dia (abertura/encerramento).
A variação (%) compara com 30 dias atrás, exceto a cobertura (mesmo dia do
mês anterior) e os mini-indicadores de período (período anterior igual)."""
import calendar
import logging
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import false, func, select

import clientes_sql
import contatos_sql
import filtros_sql
import health_sql
import migracoes_sql
import objetivos_sql
from db_sql import obter_sessao_leitura
from models import Cliente, ClienteHealthRegistro, ContatoAtivo, Flag, FlagEvento, MigracaoVeiculo

log = logging.getLogger(__name__)

# Metas sem configuração no sistema ainda (as outras vêm das Configurações).
META_RED_FLAGS = 10
META_TEMPO_MIGRACAO_DIAS = 90
META_TEMPO_IMPLANTACAO_DIAS = 60

JANELA_MEDIA_DIAS = 365
DIAS_SERIE_DIARIA = 90
COMPARAR_COM_DIAS = 30
MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


# --- utilidades puras ----------------------------------------------------------

def media(valores):
    valores = list(valores)
    return round(sum(valores) / len(valores), 1) if valores else None


def pct(parte, total):
    return round(parte * 100.0 / total, 1) if total else None


def variacao_pct(atual, anterior):
    """(atual - anterior) / anterior em %, ou None quando não dá pra comparar."""
    if atual is None or anterior is None or anterior == 0:
        return None
    return round((atual - anterior) * 100.0 / anterior, 1)


def media_na_janela(itens, ate, janela=JANELA_MEDIA_DIAS):
    """Média dos valores de [(data, valor)] com data em (ate - janela, ate]."""
    inicio = ate - timedelta(days=janela)
    return media(v for d, v in itens if inicio < d <= ate)


def fim_do_mes(ano, mes):
    return date(ano, mes, calendar.monthrange(ano, mes)[1])


def pontos_mensais(hoje, meses=12):
    """Fim de cada um dos `meses` meses anteriores + hoje, em ordem."""
    pontos = []
    for k in range(meses, 0, -1):
        total = hoje.year * 12 + (hoje.month - 1) - k
        pontos.append(fim_do_mes(total // 12, total % 12 + 1))
    return pontos + [hoje]


def rotulo_dia(d):
    return f"{d.day:02d}/{d.month:02d}/{d.year}"


def rotulo_mes(d, hoje):
    return "hoje" if d == hoje else f"{MESES_ABREV[d.month - 1]}/{d.year % 100:02d}"


def mesmo_dia_mes_anterior(d):
    total = d.year * 12 + (d.month - 1) - 1
    ano, mes = total // 12, total % 12 + 1
    return date(ano, mes, min(d.day, calendar.monthrange(ano, mes)[1]))


def data_local(momento):
    """Data no fuso de Brasília de um datetime do banco (SQLite devolve sem
    fuso: é UTC, como gravado por models._agora)."""
    if momento is None:
        return None
    if momento.tzinfo is None:
        momento = momento.replace(tzinfo=timezone.utc)
    return momento.astimezone(contatos_sql.FUSO_BR).date()


def abertos_no_dia(intervalos, dia):
    """Quantos [(aberto_em, encerrado_em|None)] (datas) estavam abertos no fim do dia."""
    return sum(1 for ini, fim in intervalos if ini and ini <= dia and (fim is None or fim > dia))


def _sub(rotulo, valor, unidade="", variacao=None, melhor="maior"):
    return {"rotulo": rotulo, "valor": valor, "unidade": unidade, "variacao": variacao, "melhor": melhor}


def _card(chave, titulo, *, valor, unidade, meta, melhor, serie, subs, anterior=None,
          complemento="", detalhe="", variacao=None):
    """meta = {"valor": n, "texto": "<14 dias"} ou None; melhor = "maior"|"menor";
    serie = [{"rotulo", "valor"}]. status: "ok" bate a meta, "fora" não bate."""
    status = None
    if meta and meta.get("valor") is not None and valor is not None:
        bate = valor >= meta["valor"] if melhor == "maior" else valor <= meta["valor"]
        status = "ok" if bate else "fora"
    return {
        "chave": chave, "titulo": titulo, "valor": valor, "unidade": unidade, "meta": meta,
        "melhor": melhor, "status": status,
        "variacao": variacao if variacao is not None else variacao_pct(valor, anterior),
        "complemento": complemento, "detalhe": detalhe, "serie": serie, "subs": subs,
    }


def _card_tempo_medio(chave, titulo, itens, hoje, meta_valor, subs, detalhe):
    """Card de "tempo médio até terminar" (TTFV, implantação, migração)."""
    pontos = pontos_mensais(hoje)
    valor = media_na_janela(itens, hoje)
    return _card(
        chave, titulo, valor=valor, unidade="dias", melhor="menor",
        meta={"valor": meta_valor, "texto": f"<{meta_valor} dias"},
        anterior=media_na_janela(itens, hoje - timedelta(days=COMPARAR_COM_DIAS)),
        serie=[{"rotulo": rotulo_mes(p, hoje), "valor": media_na_janela(itens, p)} for p in pontos],
        subs=subs, detalhe=detalhe,
    )


# --- cada indicador ---------------------------------------------------------------

def card_cobertura(hoje, fase=None):
    """fase="ongoing": só a base de Ongoing (Dashboard de Ongoing)."""
    filtros = [filtros_sql.cliente_ativo()]
    if fase:
        filtros.append(Cliente.estagio == fase)
    with obter_sessao_leitura() as s:
        cfg = contatos_sql.ler_config(s)
        carteira = set(s.scalars(select(Cliente.id).where(*filtros)))
        inicio = mesmo_dia_mes_anterior(hoje).replace(day=1)
        contatos = s.execute(
            select(ContatoAtivo.cliente_id, ContatoAtivo.data)
            .where(contatos_sql.FALEI, ContatoAtivo.data >= inicio, ContatoAtivo.data <= hoje)
            .distinct()).all()

    def contatados_entre(de, ate):
        return len({cid for cid, d in contatos if de <= d <= ate and cid in carteira})

    def cobertura_entre(de, ate):
        return pct(contatados_entre(de, ate), len(carteira))

    mes_inicio = hoje.replace(day=1)
    anterior_dia = mesmo_dia_mes_anterior(hoje)
    semana = contatos_sql.inicio_semana(hoje)
    semana_ant = semana - timedelta(days=7)
    ontem = hoje - timedelta(days=1)
    meta_mes = cfg.get("meta_cobertura_mensal")
    meta_sem = cfg.get("meta_cobertura_semanal")
    dias = [mes_inicio + timedelta(days=i) for i in range((hoje - mes_inicio).days + 1)]
    card = _card(
        "cobertura", "Cobertura de base total" if fase else "Cobertura de base mensal", valor=cobertura_entre(mes_inicio, hoje) or 0.0,
        unidade="%", melhor="maior",
        meta={"valor": meta_mes, "texto": f"{meta_mes:g}%"} if meta_mes is not None else None,
        anterior=cobertura_entre(anterior_dia.replace(day=1), anterior_dia),
        serie=[{"rotulo": rotulo_dia(d), "valor": cobertura_entre(mes_inicio, d)} for d in dias],
        subs=[
            _sub("Hoje", cobertura_entre(hoje, hoje), "%",
                 variacao_pct(cobertura_entre(hoje, hoje), cobertura_entre(ontem, ontem))),
            _sub(f"Semana · meta {meta_sem:g}%" if meta_sem is not None else "Semana",
                 cobertura_entre(semana, hoje), "%",
                 variacao_pct(cobertura_entre(semana, hoje),
                              cobertura_entre(semana_ant, semana_ant + (hoje - semana)))),
        ],
        detalhe=f"{len(carteira)} clientes ativos{' em ' + health_sql.ROTULO_FASE[fase] if fase else ''} · contato \"falei\" no mês · comparação com o mesmo dia do mês anterior",
    )
    card.update(contatados=contatados_entre(mes_inicio, hoje), total=len(carteira))
    return card


def card_ttfv(hoje):
    itens = objetivos_sql.tempos_ttfv()
    inicio = hoje - timedelta(days=JANELA_MEDIA_DIAS)
    na_janela = [d for data_, d in itens if inicio < data_ <= hoje]
    meta = objetivos_sql.TTFV_META_DIAS
    return _card_tempo_medio(
        "ttfv", "TTFV médio", itens, hoje, meta,
        subs=[
            _sub("Dentro da meta", pct(sum(1 for d in na_janela if d <= meta), len(na_janela)), "%"),
            _sub("Clientes medidos", len(na_janela)),
        ],
        detalhe="Entrada até o 1º objetivo específico concluído · últimos 12 meses",
    )


def card_health(hoje, fase=None):
    """fase="ongoing": média só dos scores dessa fase (Dashboard de Ongoing).
    Os dias válidos são os mesmos do card geral, para os números baterem."""
    cfg = health_sql.ler_config()
    inicio = hoje - timedelta(days=DIAS_SERIE_DIARIA + COMPARAR_COM_DIAS)
    with obter_sessao_leitura() as s:
        linhas = s.execute(
            select(ClienteHealthRegistro.data, ClienteHealthRegistro.fase,
                   func.sum(ClienteHealthRegistro.score), func.count())
            .where(ClienteHealthRegistro.origem == "sistema", ClienteHealthRegistro.data >= inicio,
                   ClienteHealthRegistro.data <= hoje)
            .group_by(ClienteHealthRegistro.data, ClienteHealthRegistro.fase)).all()
    por_dia = {}
    for dia, fase_dia, soma, qtd in linhas:
        total = por_dia.setdefault(dia, {"soma": 0, "qtd": 0, "fases": {}})
        total["soma"] += soma or 0
        total["qtd"] += qtd
        total["fases"][fase_dia or ""] = ((soma or 0) / qtd if qtd else None, qtd)
    # Dia em que a rotina diária não rodou inteira (só fichas abertas) puxa a
    # média pra um punhado de clientes: entra só dia com pelo menos metade do
    # maior volume do período.
    maior = max((t["qtd"] for t in por_dia.values()), default=0)
    dias = sorted(d for d, t in por_dia.items() if t["qtd"] >= maior / 2)
    if fase:
        dias = [d for d in dias if fase in por_dia[d]["fases"]]
        media_dia = {d: round(por_dia[d]["fases"][fase][0], 1) for d in dias}
    else:
        media_dia = {d: round(por_dia[d]["soma"] / por_dia[d]["qtd"], 1) for d in dias}

    def perto_de(alvo):
        anteriores = [d for d in dias if d <= alvo]
        return anteriores[-1] if anteriores else None

    ref = dias[-1] if dias else None
    comparar = perto_de(ref - timedelta(days=COMPARAR_COM_DIAS)) if ref else None
    corte = hoje - timedelta(days=DIAS_SERIE_DIARIA)

    def da_fase(dia, f):
        return por_dia[dia]["fases"].get(f, (None, 0))[0] if dia else None

    qtd_ref = 0
    if ref:
        qtd_ref = por_dia[ref]["fases"][fase][1] if fase else por_dia[ref]["qtd"]
    subs = [_sub("Clientes medidos", qtd_ref)] if fase else []
    for f in () if fase else health_sql.FASES:
        atual, antes = da_fase(ref, f), da_fase(comparar, f)
        meta_fase = health_sql.meta_da_fase(f, cfg)
        rotulo = health_sql.ROTULO_FASE[f] + (f" · meta {meta_fase:g}" if meta_fase is not None else "")
        subs.append(_sub(rotulo, round(atual, 1) if atual is not None else None, "pts",
                         variacao_pct(atual, antes)))
    meta = health_sql.meta_da_fase(fase, cfg) if fase else None
    if meta is None:
        meta = cfg["cor_verde_min"]
    return _card(
        "health", "Health score médio", valor=media_dia.get(ref), unidade="pts", melhor="maior",
        meta={"valor": meta, "texto": f"≥{meta:g} pts"},
        anterior=media_dia.get(comparar),
        serie=[{"rotulo": rotulo_dia(d), "valor": media_dia[d]} for d in dias if d > corte],
        subs=subs,
        detalhe=(f"Média dos {qtd_ref} scores calculados em {rotulo_dia(ref)}" if ref
                 else "Nenhum score calculado nos últimos 90 dias"),
    )


# --- Red flags (regras do João, 2026-12-16) ------------------------------------
# Número = red flags abertas agora (clientes ativos). A linha só ganha ponto
# quando o total de red flags MUDA (abriu, encerrou ou mudou de nível) — nada
# de um ponto por dia repetindo o mesmo valor. Começa em INICIO_HISTORICO_FLAGS
# (o "reset": antes disso não aparece). A % compara com o início do mês (ou
# com o reset, no mês em que ele aconteceu). Tudo sai dos eventos das flags
# (flag_eventos: abertura, mudou_nivel, encerramento), que guardam data e hora;
# flag nunca é apagada, então dá pra voltar no tempo a partir do estado de agora.
INICIO_HISTORICO_FLAGS = datetime(2026, 12, 16, 14, 45, tzinfo=contatos_sql.FUSO_BR)
NIVEIS_FLAG = ("red", "yellow", "black")


def _utc(momento):
    return momento.replace(tzinfo=timezone.utc) if momento.tzinfo is None else momento


def flags_abertas_em(abertas_agora, niveis_agora, eventos, momento):
    """{flag_id: nível} das flags abertas em `momento`, voltando no tempo a
    partir de agora: desfaz, do mais novo pro mais antigo, cada evento depois
    de `momento`. abertas_agora = {flag_id: nível}; niveis_agora = {flag_id:
    nível atual} de todas as flags; eventos = [(data, flag_id, tipo, de)]."""
    estado = dict(abertas_agora)
    nivel = dict(niveis_agora)
    for data_, flag_id, tipo, de in sorted(eventos, key=lambda e: _utc(e[0]), reverse=True):
        if _utc(data_) <= momento:
            break
        if tipo == "abertura":
            estado.pop(flag_id, None)
        elif tipo == "encerramento":
            if flag_id in nivel:
                estado[flag_id] = nivel[flag_id]
        elif tipo == "mudou_nivel" and de:
            nivel[flag_id] = de
            if flag_id in estado:
                estado[flag_id] = de
    return estado


def contar_niveis(estado):
    contagem = {n: 0 for n in NIVEIS_FLAG}
    for n in estado.values():
        if n in contagem:
            contagem[n] += 1
    return contagem


def _flags_lista(s, ids, agora):
    """Linhas da lista rápida (modal): cliente, aberta em, dias, responsável."""
    if not ids:
        return []
    hoje = data_local(agora)
    linhas = s.execute(
        select(Flag.id, Flag.aberta_em, Flag.responsavel_nome, Flag.status, Flag.problema,
               Cliente.idcentral, Cliente.cliente)
        .join(Cliente, Cliente.id == Flag.cliente_id).where(Flag.id.in_(list(ids)))).all()
    itens = [{
        "flag_id": fid, "idcentral": idc or "", "cliente": nome or "(sem nome)",
        "aberta_em": data_local(aberta).isoformat() if aberta else "",
        "dias": max(0, (hoje - data_local(aberta)).days) if aberta else None,
        "responsavel": resp or "", "status": status or "", "problema": (problema or "")[:140],
    } for fid, aberta, resp, status, problema, idc, nome in linhas]
    itens.sort(key=lambda i: (-(i["dias"] or 0), i["cliente"].casefold()))
    return itens


def card_red_flags(hoje, agora=None, fase=None):
    """fase="ongoing": só flags de clientes que hoje estão nessa fase, sem
    meta (META_RED_FLAGS vale para a base inteira)."""
    agora = agora or datetime.now(timezone.utc)
    filtros = [filtros_sql.cliente_ativo(Flag.cliente_id)]
    if fase:
        filtros.append(Flag.cliente_id.in_(select(Cliente.id).where(Cliente.estagio == fase)))
    with obter_sessao_leitura() as s:
        flags = s.execute(select(Flag.id, Flag.nivel, Flag.encerrada_em)
                          .where(*filtros)).all()
        niveis_agora = {fid: nivel for fid, nivel, _ in flags}
        abertas_agora = {fid: nivel for fid, nivel, enc in flags if enc is None}
        inicio_mes = datetime(hoje.year, hoje.month, 1, tzinfo=contatos_sql.FUSO_BR)
        base_momento = max(inicio_mes, INICIO_HISTORICO_FLAGS)
        desde = min(base_momento, INICIO_HISTORICO_FLAGS)
        eventos = s.execute(
            select(FlagEvento.data, FlagEvento.flag_id, FlagEvento.tipo, FlagEvento.de, FlagEvento.para)
            .where(FlagEvento.tipo.in_(("abertura", "encerramento", "mudou_nivel")),
                   FlagEvento.flag_id.in_(list(niveis_agora)) if niveis_agora else false(),
                   FlagEvento.data > desde)).all()
        listas = {n: _flags_lista(s, [fid for fid, nv in abertas_agora.items() if nv == n], agora) for n in NIVEIS_FLAG}

    eventos_rb = [(d, fid, tipo, de) for d, fid, tipo, de, _para in eventos]
    atual = contar_niveis(abertas_agora)
    base = contar_niveis(flags_abertas_em(abertas_agora, niveis_agora, eventos_rb, base_momento))
    pontos = serie_red_flags(abertas_agora, niveis_agora, eventos, INICIO_HISTORICO_FLAGS)
    fmt = lambda m: m.astimezone(contatos_sql.FUSO_BR).strftime("%d/%m/%Y %H:%M")  # noqa: E731
    rotulo_base = "início do mês" if base_momento == inicio_mes else f"início do acompanhamento ({fmt(base_momento)})"

    def _var(n):
        return variacao_pct(atual[n], base[n])

    card = _card(
        "red_flags", "Red flags", valor=atual["red"], unidade="red flags", melhor="menor",
        meta=None if fase else {"valor": META_RED_FLAGS, "texto": f"<{META_RED_FLAGS}"},
        variacao=_var("red"),
        serie=[{"rotulo": fmt(m), "valor": v} for m, v in pontos],
        subs=[
            {**_sub("Yellow abertas", atual["yellow"], "", _var("yellow"), "menor"), "lista": "yellow"},
            {**_sub("Black abertas", atual["black"], "", _var("black"), "menor"), "lista": "black"},
        ],
        detalhe=f"Clique no número ou nos quadros para ver os clientes · % comparada com o {rotulo_base}",
    )
    card.update(forma="degraus", lista="red", listas=listas,
                variacao_titulo=f"Comparado com o {rotulo_base} ({base['red']})")
    return card


def serie_red_flags(abertas_agora, niveis_agora, eventos, inicio):
    """Pontos [(momento, red abertas)] desde `inicio`: o total no início e um
    ponto a cada evento que mudou esse total. eventos = [(data, flag_id, tipo,
    de, para)] — o "para" do mudou_nivel diz o nível novo."""
    eventos_rb = [(d, fid, tipo, de) for d, fid, tipo, de, _para in eventos]
    estado = flags_abertas_em(abertas_agora, niveis_agora, eventos_rb, inicio)
    # Nível de cada flag no início: desfaz os mudou_nivel depois dele.
    nivel = dict(niveis_agora)
    for d, fid, tipo, de, _para in sorted(eventos, key=lambda e: _utc(e[0]), reverse=True):
        if _utc(d) > inicio and tipo == "mudou_nivel" and de:
            nivel[fid] = de
    pontos = [(inicio, contar_niveis(estado)["red"])]
    for d, fid, tipo, _de, para in sorted(eventos, key=lambda e: _utc(e[0])):
        if _utc(d) <= inicio:
            continue
        if tipo == "abertura":
            estado[fid] = para or nivel.get(fid, "")
            nivel[fid] = estado[fid]
        elif tipo == "encerramento":
            estado.pop(fid, None)
        elif tipo == "mudou_nivel" and para:
            nivel[fid] = para
            if fid in estado:
                estado[fid] = para
        total = contar_niveis(estado)["red"]
        if total != pontos[-1][1]:
            pontos.append((_utc(d), total))
    return pontos


def _veiculos_migrados_por_dia(desde):
    """{data: veículos com migração confirmada no SSX nesse dia}."""
    with obter_sessao_leitura() as s:
        dia = func.substr(MigracaoVeiculo.migracao_confirmada_em, 1, 10)
        linhas = s.execute(select(dia, func.count()).where(
            MigracaoVeiculo.migracao_confirmada_ssx.is_(True),
            MigracaoVeiculo.migracao_confirmada_em >= desde.isoformat()).group_by(dia)).all()
    por_dia = {}
    for texto, qtd in linhas:
        try:
            por_dia[date.fromisoformat(texto)] = qtd
        except (TypeError, ValueError):
            continue
    return por_dia


def _migracoes_finalizadas():
    def _iso(texto):
        try:
            return datetime.strptime(str(texto or "")[:10], "%Y-%m-%d").date()
        except ValueError:
            return None
    itens = []
    for m in migracoes_sql.listar_migracoes_para_dashboard():
        if m["status"] != "concluida":
            continue
        inicio, fim = _iso(m["data_inicio"]), _iso(m["data_fim"])
        if inicio and fim and inicio <= fim:
            itens.append((fim, (fim - inicio).days))
    return itens


def card_tempo_migracao(hoje):
    ano_passado = date(hoje.year - 1, 1, 1)
    veiculos = _veiculos_migrados_por_dia(ano_passado)

    def somar(de, ate):
        return sum(q for d, q in veiculos.items() if de <= d <= ate)

    mes_ant = mesmo_dia_mes_anterior(hoje)
    try:
        ano_ant = hoje.replace(year=hoje.year - 1)
    except ValueError:  # 29/02
        ano_ant = hoje.replace(year=hoje.year - 1, day=28)
    ontem = hoje - timedelta(days=1)
    hoje_qtd, mes_qtd, ano_qtd = somar(hoje, hoje), somar(hoje.replace(day=1), hoje), somar(hoje.replace(month=1, day=1), hoje)
    return _card_tempo_medio(
        "tempo_migracao", "Tempo de migração", _migracoes_finalizadas(), hoje, META_TEMPO_MIGRACAO_DIAS,
        subs=[
            _sub("Migrados hoje", hoje_qtd, "", variacao_pct(hoje_qtd, somar(ontem, ontem))),
            _sub("Migrados no mês", mes_qtd, "", variacao_pct(mes_qtd, somar(mes_ant.replace(day=1), mes_ant))),
            _sub("Migrados no ano", ano_qtd, "", variacao_pct(ano_qtd, somar(ano_passado, ano_ant))),
        ],
        detalhe="Migrações finalizadas (fim - início) · últimos 12 meses · veículos = confirmados no SSX",
    )


def card_tempo_implantacao(hoje):
    itens = clientes_sql.tempos_implantacao()
    _, em_implantacao = clientes_sql.contar_clientes_implantacao()
    no_mes = sum(1 for d, _ in itens if d.year == hoje.year and d.month == hoje.month)
    no_ano = sum(1 for d, _ in itens if d.year == hoje.year)
    return _card_tempo_medio(
        "tempo_implantacao", "Tempo de implantação", itens, hoje, META_TEMPO_IMPLANTACAO_DIAS,
        subs=[
            _sub("Em implantação", em_implantacao),
            _sub("Implantados no mês", no_mes),
            _sub("Implantados no ano", no_ano),
        ],
        detalhe="Entrada até o switch \"Implantado\" · últimos 12 meses",
    )


CARDS = [
    ("cobertura", "Cobertura de base mensal", card_cobertura),
    ("ttfv", "TTFV médio", card_ttfv),
    ("health", "Health score médio", card_health),
    ("red_flags", "Red flags", card_red_flags),
    ("tempo_migracao", "Tempo de migração", card_tempo_migracao),
    ("tempo_implantacao", "Tempo de implantação", card_tempo_implantacao),
]

# Dashboard de Ongoing (/ongoing/dashboard): mesmas contas, só com a fase Ongoing.
CARDS_ONGOING = [
    ("cobertura", "Cobertura de base total", lambda hoje: card_cobertura(hoje, "ongoing")),
    ("health", "Health score médio", lambda hoje: card_health(hoje, "ongoing")),
    ("red_flags", "Red flags", lambda hoje: card_red_flags(hoje, fase="ongoing")),
]


def calcular_indicadores_ongoing(hoje=None):
    return calcular_indicadores(hoje, CARDS_ONGOING)


def calcular_indicadores(hoje=None, definicoes=None):
    hoje = hoje or contatos_sql.hoje_local()
    cards = []
    for chave, titulo, funcao in definicoes or CARDS:
        try:
            cards.append(funcao(hoje))
        except Exception:  # noqa: BLE001 — um card quebrado não derruba os outros
            log.exception("Falha ao calcular o indicador %s", chave)
            cards.append({"chave": chave, "titulo": titulo, "erro": "Não foi possível calcular agora."})
    return {"ok": True, "hoje": hoje.isoformat(), "cards": cards}
