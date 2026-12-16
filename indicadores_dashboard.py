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

from sqlalchemy import func, select

import clientes_sql
import contatos_sql
import filtros_sql
import health_sql
import migracoes_sql
import objetivos_sql
from db_sql import obter_sessao_leitura
from models import Cliente, ClienteHealthRegistro, ContatoAtivo, Flag, MigracaoVeiculo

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

def card_cobertura(hoje):
    with obter_sessao_leitura() as s:
        cfg = contatos_sql.ler_config(s)
        carteira = set(s.scalars(select(Cliente.id).where(filtros_sql.cliente_ativo())))
        inicio = mesmo_dia_mes_anterior(hoje).replace(day=1)
        contatos = s.execute(
            select(ContatoAtivo.cliente_id, ContatoAtivo.data)
            .where(contatos_sql.FALEI, ContatoAtivo.data >= inicio, ContatoAtivo.data <= hoje)
            .distinct()).all()

    def cobertura_entre(de, ate):
        return pct(len({cid for cid, d in contatos if de <= d <= ate and cid in carteira}), len(carteira))

    mes_inicio = hoje.replace(day=1)
    anterior_dia = mesmo_dia_mes_anterior(hoje)
    semana = contatos_sql.inicio_semana(hoje)
    semana_ant = semana - timedelta(days=7)
    ontem = hoje - timedelta(days=1)
    meta_mes = cfg.get("meta_cobertura_mensal")
    meta_sem = cfg.get("meta_cobertura_semanal")
    dias = [mes_inicio + timedelta(days=i) for i in range((hoje - mes_inicio).days + 1)]
    return _card(
        "cobertura", "Cobertura de base mensal", valor=cobertura_entre(mes_inicio, hoje) or 0.0,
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
        detalhe=f"{len(carteira)} clientes ativos · contato \"falei\" no mês · comparação com o mesmo dia do mês anterior",
    )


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


def card_health(hoje):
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
    for dia, fase, soma, qtd in linhas:
        total = por_dia.setdefault(dia, {"soma": 0, "qtd": 0, "fases": {}})
        total["soma"] += soma or 0
        total["qtd"] += qtd
        total["fases"][fase or ""] = (soma or 0) / qtd if qtd else None
    # Dia em que a rotina diária não rodou inteira (só fichas abertas) puxa a
    # média pra um punhado de clientes: entra só dia com pelo menos metade do
    # maior volume do período.
    maior = max((t["qtd"] for t in por_dia.values()), default=0)
    dias = sorted(d for d, t in por_dia.items() if t["qtd"] >= maior / 2)
    media_dia = {d: round(por_dia[d]["soma"] / por_dia[d]["qtd"], 1) for d in dias}

    def perto_de(alvo):
        anteriores = [d for d in dias if d <= alvo]
        return anteriores[-1] if anteriores else None

    ref = dias[-1] if dias else None
    comparar = perto_de(ref - timedelta(days=COMPARAR_COM_DIAS)) if ref else None
    corte = hoje - timedelta(days=DIAS_SERIE_DIARIA)
    subs = []
    for fase in health_sql.FASES:
        atual = por_dia[ref]["fases"].get(fase) if ref else None
        antes = por_dia[comparar]["fases"].get(fase) if comparar else None
        meta_fase = health_sql.meta_da_fase(fase, cfg)
        rotulo = health_sql.ROTULO_FASE[fase] + (f" · meta {meta_fase:g}" if meta_fase is not None else "")
        subs.append(_sub(rotulo, round(atual, 1) if atual is not None else None, "pts",
                         variacao_pct(atual, antes)))
    meta = cfg["cor_verde_min"]
    return _card(
        "health", "Health score médio", valor=media_dia.get(ref), unidade="pts", melhor="maior",
        meta={"valor": meta, "texto": f"≥{meta:g} pts"},
        anterior=media_dia.get(comparar),
        serie=[{"rotulo": rotulo_dia(d), "valor": media_dia[d]} for d in dias if d > corte],
        subs=subs,
        detalhe=(f"Média dos {por_dia[ref]['qtd']} scores calculados em {rotulo_dia(ref)}" if ref
                 else "Nenhum score calculado nos últimos 90 dias"),
    )


def card_red_flags(hoje):
    with obter_sessao_leitura() as s:
        ativos = s.scalar(select(func.count()).select_from(Cliente).where(filtros_sql.cliente_ativo())) or 0
        linhas = s.execute(select(Flag.nivel, Flag.aberta_em, Flag.encerrada_em)
                           .where(filtros_sql.cliente_ativo(Flag.cliente_id))).all()
    por_nivel = {"yellow": [], "red": [], "black": []}
    for nivel, aberta, encerrada in linhas:
        if nivel in por_nivel:
            por_nivel[nivel].append((data_local(aberta), data_local(encerrada)))
    antes = hoje - timedelta(days=COMPARAR_COM_DIAS)
    red = abertos_no_dia(por_nivel["red"], hoje)
    dias = [hoje - timedelta(days=i) for i in range(DIAS_SERIE_DIARIA, -1, -1)]
    pct_base = pct(red, ativos)
    return _card(
        "red_flags", "Red flags", valor=red, unidade="red flags", melhor="menor",
        meta={"valor": META_RED_FLAGS, "texto": f"<{META_RED_FLAGS}"},
        anterior=abertos_no_dia(por_nivel["red"], antes),
        complemento=f"{pct_base:g}% da base" if pct_base is not None else "",
        serie=[{"rotulo": rotulo_dia(d), "valor": abertos_no_dia(por_nivel["red"], d)} for d in dias],
        subs=[
            _sub("Yellow abertas", abertos_no_dia(por_nivel["yellow"], hoje), "",
                 variacao_pct(abertos_no_dia(por_nivel["yellow"], hoje), abertos_no_dia(por_nivel["yellow"], antes)),
                 "menor"),
            _sub("Black abertas", abertos_no_dia(por_nivel["black"], hoje), "",
                 variacao_pct(abertos_no_dia(por_nivel["black"], hoje), abertos_no_dia(por_nivel["black"], antes)),
                 "menor"),
        ],
        detalhe=f"Flags vermelhas abertas · {ativos} clientes ativos · últimos 90 dias",
    )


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


def calcular_indicadores(hoje=None):
    hoje = hoje or contatos_sql.hoje_local()
    cards = []
    for chave, titulo, funcao in CARDS:
        try:
            cards.append(funcao(hoje))
        except Exception:  # noqa: BLE001 — um card quebrado não derruba os outros
            log.exception("Falha ao calcular o indicador %s", chave)
            cards.append({"chave": chave, "titulo": titulo, "erro": "Não foi possível calcular agora."})
    return {"ok": True, "hoje": hoje.isoformat(), "cards": cards}
