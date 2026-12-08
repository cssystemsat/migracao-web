"""URs por cliente: importação da planilha de log de URs e consultas.

Fonte: planilha Google PLANILHA_URS_ID, duas abas que são LOGS DIÁRIOS e só
trazem a base que variou no dia — por isso guardamos tudo e a última medição
de cada base vale até chegar outra:
  - "atualizados" -> tabela ur_comunicacao (comunicação das URs)
  - "D" (só colunas A–I) -> tabela ur_base (tamanho da base)

Chave das duas tabelas: (base_ssx, data). A base é ligada ao cliente por
`clientes.base_ssx`; linha de base sem cliente fica com cliente_id NULL (não é
descartada) e é ligada quando o base_ssx do cliente for preenchido — ver
ligar_base_ao_cliente.

Leitura pela API do Sheets com a conta de serviço (mesmo padrão de
planilha_migracao.py). Disparo: `flask importar-urs` ou POST
/api/admin/urs/importar (só admin).
"""
import re
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select, update

from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, UrBase, UrComunicacao

PLANILHA_URS_ID = "1PYxRbfNVXWoOG9dJaQwb_GSqYhp8WgKF-KjUtYouuS4"
ABA_COMUNICACAO = "atualizados"
ABA_BASE = "D"
TAMANHO_LOTE = 1000

# Cabeçalhos usados de cada aba (comparados sem acento/maiúscula/espaço).
# As demais colunas são ignoradas de propósito: "Variação (%)" e
# "Desatualizados" vêm mal formatadas, "DATA" é duplicada, "Diferença" e os
# Dif/Percent da aba D são recalculados.
COLUNAS_COMUNICACAO = {
    "base": "cliente",
    "data": "dataatual",
    "atualizadas_3d": "atualizados3dias",
    "atualizadas_hoje": "atualizadoshoje",
    "total_texto": "total",
}
COLUNAS_BASE = {
    "base": "cliente",
    "data": "data",
    "qtd_7d": "qtd7dias",
    "qtd_1d": "qtd1dia",
    "qtd_atual": "qtdatual",
}


class ErroPlanilhaUrs(Exception):
    """Planilha inacessível ou fora do formato esperado."""


# --- normalização / parse -------------------------------------------------

def normalizar_base_ssx(valor):
    """"ssx_webtrac " -> "SSX_WEBTRAC"; vazio -> None. Toda gravação e toda
    comparação de base passa por aqui (é o que faz o UNIQUE ignorar
    maiúsculas/minúsculas)."""
    texto = str(valor or "").strip().upper()
    return texto or None


def _normalizar_cabecalho(texto):
    import unicodedata
    texto = unicodedata.normalize("NFKD", str(texto or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", texto.lower())


def _para_int(valor):
    """Número da planilha -> int. Aceita int/float (UNFORMATTED_VALUE) e texto
    "16874", "16.874" (milhar pt-BR), "16874,0". Vazio/lixo -> None."""
    if valor is None or isinstance(valor, bool):
        return None
    if isinstance(valor, (int, float)):
        return int(round(valor))
    texto = str(valor).strip().replace(" ", "")
    if not texto:
        return None
    if re.fullmatch(r"-?\d{1,3}(\.\d{3})+", texto):
        texto = texto.replace(".", "")
    texto = texto.replace(",", ".")
    try:
        return int(round(float(texto)))
    except ValueError:
        return None


def _para_data(valor):
    """"2026-12-01", "01/12/2026" ou número serial do Sheets -> date."""
    if valor is None or valor == "":
        return None
    if isinstance(valor, (int, float)):
        return date(1899, 12, 30) + timedelta(days=int(valor))
    texto = str(valor).strip()[:10]
    for formato in ("%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(texto, formato).date()
        except ValueError:
            pass
    return None


def _separar_total(texto):
    """"3046/16874" -> (3046, 16874) = (desatualizadas, total)."""
    partes = str(texto or "").split("/")
    if len(partes) != 2:
        return None, None
    return _para_int(partes[0]), _para_int(partes[1])


def calcular_pct(parte, total):
    if not total or parte is None:
        return None
    return (Decimal(parte) * 100 / Decimal(total)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _pct_que_cabe(parte, total):
    pct = calcular_pct(parte, total)
    return pct if pct is not None and abs(pct) < 1000 else None


def _mapear(cabecalho, colunas, aba):
    posicao = {}
    for i, txt in enumerate(cabecalho):
        posicao.setdefault(_normalizar_cabecalho(txt), i)
    faltando = [rotulo for rotulo in colunas.values() if rotulo not in posicao]
    if faltando:
        raise ErroPlanilhaUrs(f"Aba '{aba}': coluna(s) não encontrada(s) no cabeçalho: {', '.join(faltando)}")
    return {campo: posicao[rotulo] for campo, rotulo in colunas.items()}


def _celula(linha, i):
    return linha[i] if i < len(linha) else None


def parse_comunicacao(valores):
    """Linhas cruas da aba "atualizados" (1ª = cabeçalho) -> dict
    {(base, data): registro}. Repetição da mesma (base, data) na planilha:
    fica a última. Linha sem base/data/total válido é contada em `invalidas`."""
    if not valores:
        return {}, 0
    mapa = _mapear(valores[0], COLUNAS_COMUNICACAO, ABA_COMUNICACAO)
    registros, invalidas = {}, 0
    for linha in valores[1:]:
        base = normalizar_base_ssx(_celula(linha, mapa["base"]))
        data = _para_data(_celula(linha, mapa["data"]))
        desatualizadas, total = _separar_total(_celula(linha, mapa["total_texto"]))
        if not base and not data:
            continue  # linha em branco
        if not base or not data or total is None or desatualizadas is None:
            invalidas += 1
            continue
        registros[(base, data)] = {
            "base_ssx": base,
            "data": data,
            "atualizadas_3d": _para_int(_celula(linha, mapa["atualizadas_3d"])) or 0,
            "atualizadas_hoje": _para_int(_celula(linha, mapa["atualizadas_hoje"])) or 0,
            "total": total,
            "desatualizadas": desatualizadas,
            # A planilha às vezes traz mais atualizadas que o total (desatualizadas
            # negativo — ex.: URs apagadas no dia, o total já sem elas). O negativo
            # é mantido e mostrado; só um % fora de NUMERIC(5,2) (total minúsculo)
            # fica vazio.
            "pct_desatualizadas": _pct_que_cabe(desatualizadas, total),
        }
    return registros, invalidas


def parse_base(valores):
    """Linhas cruas da aba "D" (só A–I lidas; 1ª = cabeçalho) -> dict
    {(base, data): registro}."""
    if not valores:
        return {}, 0
    mapa = _mapear(valores[0][:9], COLUNAS_BASE, ABA_BASE)
    registros, invalidas = {}, 0
    for linha in valores[1:]:
        base = normalizar_base_ssx(_celula(linha, mapa["base"]))
        data = _para_data(_celula(linha, mapa["data"]))
        qtd_atual = _para_int(_celula(linha, mapa["qtd_atual"]))
        if not base and not data:
            continue
        if not base or not data or qtd_atual is None:
            invalidas += 1
            continue
        registros[(base, data)] = {
            "base_ssx": base,
            "data": data,
            "qtd_atual": qtd_atual,
            "qtd_7d": _para_int(_celula(linha, mapa["qtd_7d"])),
            "qtd_1d": _para_int(_celula(linha, mapa["qtd_1d"])),
        }
    return registros, invalidas


# --- importação -----------------------------------------------------------

def _ler_aba(intervalo):
    # Import tardio: não exige credencial Google pra quem só consulta.
    from planilha_migracao import _servico_sheets
    try:
        resp = _servico_sheets().spreadsheets().values().get(
            spreadsheetId=PLANILHA_URS_ID, range=intervalo,
            valueRenderOption="UNFORMATTED_VALUE", dateTimeRenderOption="FORMATTED_STRING",
        ).execute()
    except Exception as e:  # HttpError, credencial ausente, rede
        raise ErroPlanilhaUrs(f"Não foi possível ler '{intervalo}' da planilha de URs: {e}") from e
    return resp.get("values", [])


def _dialeto(sessao):
    return sessao.get_bind().dialect.name


def _insert_upsert(sessao, modelo):
    if _dialeto(sessao) == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    else:
        from sqlalchemy.dialects.sqlite import insert
    return insert(modelo)


def _upsert(sessao, modelo, linhas):
    campos = [c for c in linhas[0] if c not in ("base_ssx", "data")]
    for i in range(0, len(linhas), TAMANHO_LOTE):
        stmt = _insert_upsert(sessao, modelo).values(linhas[i:i + TAMANHO_LOTE])
        stmt = stmt.on_conflict_do_update(
            index_elements=["base_ssx", "data"],
            set_={c: stmt.excluded[c] for c in campos},
        )
        sessao.execute(stmt)


def _gravar(modelo, registros, clientes_por_base, completo):
    """Upsert de `registros` em `modelo`. Sem `completo`, só datas >= a
    última já importada nessa tabela (as anteriores não mudam mais)."""
    with obter_sessao() as sessao:
        ultima = None if completo else sessao.execute(select(func.max(modelo.data))).scalar()
        agora = datetime.now(timezone.utc)
        linhas, sem_cliente = [], {}
        for (base, data), reg in registros.items():
            if ultima is not None and data < ultima:
                continue
            cliente_id = clientes_por_base.get(base)
            if cliente_id is None:
                sem_cliente[base] = sem_cliente.get(base, 0) + 1
            linhas.append({**reg, "cliente_id": cliente_id, "importado_em": agora})
        if linhas:
            _upsert(sessao, modelo, linhas)
    return {"gravadas": len(linhas), "desde": ultima.isoformat() if ultima else None, "sem_cliente": sem_cliente}


def importar_urs(completo=False, valores_comunicacao=None, valores_base=None):
    """Lê as duas abas e grava. Idempotente (upsert por base+data).
    Primeira vez (tabela vazia) já importa tudo; `completo=True` força
    reimportar o histórico inteiro. `valores_*` permitem testar sem a API.

    Devolve resumo com linhas gravadas por tabela e as bases sem cliente
    (aviso — as linhas delas FORAM gravadas, com cliente_id NULL)."""
    if valores_comunicacao is None:
        valores_comunicacao = _ler_aba(f"'{ABA_COMUNICACAO}'!A:I")
    if valores_base is None:
        valores_base = _ler_aba(f"'{ABA_BASE}'!A:I")
    comunicacao, invalidas_c = parse_comunicacao(valores_comunicacao)
    base, invalidas_b = parse_base(valores_base)

    with obter_sessao_leitura() as sessao:
        clientes_por_base = dict(
            sessao.execute(select(Cliente.base_ssx, Cliente.id).where(Cliente.base_ssx.is_not(None))).all())

    res_c = _gravar(UrComunicacao, comunicacao, clientes_por_base, completo)
    res_b = _gravar(UrBase, base, clientes_por_base, completo)

    # Fim da importação: recalcula o Health Score de quem tem URs (perda,
    # desatualizadas e consumo dependem da última medição). Import local:
    # health_sql depende deste módulo.
    import health_sql
    health_sql.registrar_health_em_lote(health_sql.ids_clientes_com_urs())

    sem_cliente = {}
    for origem in (res_c["sem_cliente"], res_b["sem_cliente"]):
        for b, n in origem.items():
            sem_cliente[b] = sem_cliente.get(b, 0) + n
    return {
        "comunicacao": {"gravadas": res_c["gravadas"], "desde": res_c["desde"], "invalidas": invalidas_c},
        "base": {"gravadas": res_b["gravadas"], "desde": res_b["desde"], "invalidas": invalidas_b},
        "sem_cliente": [{"base_ssx": b, "linhas": n} for b, n in sorted(sem_cliente.items())],
    }


def ligar_base_ao_cliente(cliente_id, base_ssx, sessao=None):
    """Depois de preencher/trocar o base_ssx de um cliente: solta as linhas
    que estavam ligadas a ele por outra base e liga todas as da base nova."""
    base_ssx = normalizar_base_ssx(base_ssx)

    def _aplicar(s):
        for modelo in (UrComunicacao, UrBase):
            soltar = update(modelo).where(modelo.cliente_id == cliente_id)
            if base_ssx:
                soltar = soltar.where(modelo.base_ssx != base_ssx)
            s.execute(soltar.values(cliente_id=None))
            if base_ssx:
                s.execute(update(modelo).where(modelo.base_ssx == base_ssx).values(cliente_id=cliente_id))

    if sessao is not None:
        _aplicar(sessao)
    else:
        with obter_sessao() as s:
            _aplicar(s)


def ultima_importacao_em():
    """Momento da última gravação de URs (None se nunca houve). Toda
    importação regrava ao menos as linhas da última data, então isto sempre
    avança quando uma importação termina bem."""
    with obter_sessao_leitura() as sessao:
        return sessao.execute(select(func.max(UrComunicacao.importado_em))).scalar()


# --- leitura --------------------------------------------------------------

def _comunicacao_para_dict(r):
    if r is None:
        return None
    return {
        "data": r.data.isoformat(),
        "atualizadas_3d": r.atualizadas_3d,
        "atualizadas_hoje": r.atualizadas_hoje,
        "total": r.total,
        "desatualizadas": r.desatualizadas,
        "pct_desatualizadas": float(r.pct_desatualizadas) if r.pct_desatualizadas is not None else None,
    }


def _base_para_dict(r):
    if r is None:
        return None
    dif_7d = r.qtd_atual - r.qtd_7d if r.qtd_7d is not None else None
    dif_1d = r.qtd_atual - r.qtd_1d if r.qtd_1d is not None else None
    pct_7d = calcular_pct(dif_7d, r.qtd_7d) if dif_7d is not None else None
    return {
        "data": r.data.isoformat(),
        "qtd_atual": r.qtd_atual,
        "qtd_7d": r.qtd_7d,
        "qtd_1d": r.qtd_1d,
        "dif_7d": dif_7d,
        "dif_1d": dif_1d,
        "pct_7d": float(pct_7d) if pct_7d is not None else None,
    }


def _ultimas_por_cliente(sessao, modelo):
    """Última linha de cada cliente (DISTINCT ON no Postgres; MAX+join no
    SQLite local, que não tem DISTINCT ON)."""
    if _dialeto(sessao) == "postgresql":
        consulta = (
            select(modelo).where(modelo.cliente_id.is_not(None))
            .distinct(modelo.cliente_id).order_by(modelo.cliente_id, modelo.data.desc())
        )
    else:
        ult = (
            select(modelo.cliente_id, func.max(modelo.data).label("data"))
            .where(modelo.cliente_id.is_not(None)).group_by(modelo.cliente_id).subquery()
        )
        consulta = select(modelo).join(ult, (modelo.cliente_id == ult.c.cliente_id) & (modelo.data == ult.c.data))
    return {r.cliente_id: r for r in sessao.scalars(consulta)}


def ultimas_urs_todos():
    """{cliente_id: {"comunicacao": {...}|None, "base": {...}|None}} — última
    medição de cada tabela (podem ter datas diferentes)."""
    with obter_sessao_leitura() as sessao:
        com = _ultimas_por_cliente(sessao, UrComunicacao)
        bas = _ultimas_por_cliente(sessao, UrBase)
    return {
        cid: {"comunicacao": _comunicacao_para_dict(com.get(cid)), "base": _base_para_dict(bas.get(cid))}
        for cid in set(com) | set(bas)
    }


def ultimas_urs_cliente(cliente_id):
    with obter_sessao_leitura() as sessao:
        com = sessao.scalars(
            select(UrComunicacao).where(UrComunicacao.cliente_id == cliente_id)
            .order_by(UrComunicacao.data.desc()).limit(1)).first()
        bas = sessao.scalars(
            select(UrBase).where(UrBase.cliente_id == cliente_id)
            .order_by(UrBase.data.desc()).limit(1)).first()
    return {"comunicacao": _comunicacao_para_dict(com), "base": _base_para_dict(bas)}


def historico_urs(cliente_id, desde=None):
    """Séries completas (ordem crescente de data) — pronta pro gráfico futuro."""
    with obter_sessao_leitura() as sessao:
        qc = select(UrComunicacao).where(UrComunicacao.cliente_id == cliente_id)
        qb = select(UrBase).where(UrBase.cliente_id == cliente_id)
        if desde:
            qc = qc.where(UrComunicacao.data >= desde)
            qb = qb.where(UrBase.data >= desde)
        com = sessao.scalars(qc.order_by(UrComunicacao.data)).all()
        bas = sessao.scalars(qb.order_by(UrBase.data)).all()
    return {
        "comunicacao": [_comunicacao_para_dict(r) for r in com],
        "base": [_base_para_dict(r) for r in bas],
    }


# --- crescimento da base x crescimento real --------------------------------

LIMIAR_VARIACAO_RELEVANTE = 5


def situacao_crescimento(qtd_medicoes, crescimento_base, crescimento_real):
    if qtd_medicoes < 2:
        return "dados insuficientes"
    if abs(crescimento_base) < LIMIAR_VARIACAO_RELEVANTE and abs(crescimento_real) < LIMIAR_VARIACAO_RELEVANTE:
        return "sem variação relevante"
    if crescimento_base > 0:
        return "crescimento"
    if crescimento_real > 0:
        return "recuperação"
    return "queda"


def calcular_crescimento(medicoes, dias=30, hoje=None):
    """Função pura (reutilizável pelo alerta futuro). `medicoes`: lista de
    (data, total, atualizadas_hoje), qualquer ordem, SÓ da ur_comunicacao.

    inicio = última medição com data <= hoje - dias; sem nenhuma, a primeira
    dentro da janela. fim = a mais recente. `dias=None` ("Tudo"): inicio = a
    primeira medição de todas."""
    hoje = hoje or date.today()
    medicoes = sorted(medicoes, key=lambda m: m[0])
    limite = hoje - timedelta(days=dias) if dias is not None else (medicoes[0][0] if medicoes else hoje)
    resultado = {
        "dias": dias, "janela_inicio": limite.isoformat(),
        "inicio_data": None, "fim_data": None, "inicio_antes_da_janela": False,
        "inicio_total": None, "fim_total": None,
        "crescimento_base": None, "crescimento_real": None, "sem_comunicacao": None,
        "pct_real": None, "situacao": "dados insuficientes",
    }
    if len(medicoes) < 2:
        return resultado
    anteriores = [m for m in medicoes if m[0] <= limite]
    inicio = anteriores[-1] if anteriores else medicoes[0]
    fim = medicoes[-1]
    crescimento_base = fim[1] - inicio[1]
    crescimento_real = fim[2] - inicio[2]
    resultado.update({
        "inicio_data": inicio[0].isoformat(),
        "fim_data": fim[0].isoformat(),
        "inicio_antes_da_janela": inicio[0] < limite,
        "inicio_total": inicio[1],
        "fim_total": fim[1],
        "crescimento_base": crescimento_base,
        "crescimento_real": crescimento_real,
        "sem_comunicacao": crescimento_base - crescimento_real,
        "pct_real": round(crescimento_real / crescimento_base * 100, 1) if crescimento_base > 0 else None,
        "situacao": situacao_crescimento(len(medicoes), crescimento_base, crescimento_real),
    })
    return resultado


def serie_evolucao_urs(medicoes, dias=30, hoje=None):
    """Função pura do gráfico "Evolução de URs" da Ficha. `medicoes`: lista de
    dicts de _comunicacao_para_dict (qualquer ordem). `dias=None` = "Tudo".

    A planilha só registra dias com variação, então o gráfico é em degrau: a
    última medição vale até a próxima. Por isso a série ganha até dois pontos
    que NÃO são medições (marcados com `medido_em` = data da medição real):
      - na abertura da janela, repetindo a última medição anterior a ela;
      - em `hoje`, repetindo a última medição (a linha chega até hoje).
    Cada ponto: data, total, atualizadas, sem_comunicacao e
    pct_desatualizadas — a MESMA conta do card de URs: atualizadas = total -
    desatualizadas (o "desatualizadas/total" da planilha). NÃO usa a coluna
    atualizadoshoje: ela não é contagem da base e passa do total (2026-12-08,
    gráfico saía com "Atualizadas" acima do total). Quando a planilha traz
    desatualizadas negativo (mais atualizadas que o total), o gráfico limita
    atualizadas ao total e sem comunicação a 0."""
    hoje = hoje or date.today()
    medicoes = sorted(medicoes, key=lambda m: m["data"])

    def ponto(m, data=None):
        sem_comunicacao = max(0, m["desatualizadas"] or 0)
        return {
            "data": data or m["data"],
            "total": m["total"],
            "atualizadas": m["total"] - sem_comunicacao,
            "sem_comunicacao": sem_comunicacao,
            "pct_desatualizadas": m["pct_desatualizadas"],
            "medido_em": m["data"],
        }

    if dias is None:
        dentro, anterior, inicio = medicoes, None, (medicoes[0]["data"] if medicoes else hoje.isoformat())
    else:
        inicio = (hoje - timedelta(days=dias)).isoformat()
        dentro = [m for m in medicoes if m["data"] >= inicio]
        antes = [m for m in medicoes if m["data"] < inicio]
        anterior = antes[-1] if antes else None
    pontos = []
    if anterior:
        pontos.append(ponto(anterior, inicio))
    pontos.extend(ponto(m) for m in dentro)
    if pontos and pontos[-1]["data"] < hoje.isoformat():
        pontos.append(ponto(dentro[-1] if dentro else anterior, hoje.isoformat()))
    return {"dias": dias, "inicio": inicio, "fim": hoje.isoformat(), "pontos": pontos,
            "medicoes": len(dentro)}


def evolucao_urs(cliente_id, dias=30, hoje=None):
    with obter_sessao_leitura() as sessao:
        linhas = sessao.scalars(select(UrComunicacao).where(UrComunicacao.cliente_id == cliente_id)).all()
        medicoes = [_comunicacao_para_dict(r) for r in linhas]
    return serie_evolucao_urs(medicoes, dias=dias, hoje=hoje)


def crescimento_urs(cliente_id, dias=30, hoje=None):
    with obter_sessao_leitura() as sessao:
        medicoes = sessao.execute(
            select(UrComunicacao.data, UrComunicacao.total, UrComunicacao.atualizadas_hoje)
            .where(UrComunicacao.cliente_id == cliente_id)).all()
    return calcular_crescimento([tuple(m) for m in medicoes], dias=dias, hoje=hoje)


# --- bases sem cliente (Configurações > Integrações) ----------------------

def bases_sem_cliente():
    """Bases das duas tabelas sem cliente vinculado: nº de linhas (somando as
    duas) e última data em que apareceram. Ordem: mais recente primeiro."""
    agregado = {}
    with obter_sessao_leitura() as sessao:
        for modelo in (UrComunicacao, UrBase):
            for base, n, ultima in sessao.execute(
                    select(modelo.base_ssx, func.count(), func.max(modelo.data))
                    .where(modelo.cliente_id.is_(None)).group_by(modelo.base_ssx)):
                atual = agregado.setdefault(base, {"base_ssx": base, "linhas": 0, "ultima_data": None})
                atual["linhas"] += n
                if atual["ultima_data"] is None or ultima > atual["ultima_data"]:
                    atual["ultima_data"] = ultima
    itens = sorted(agregado.values(), key=lambda i: (i["ultima_data"], i["base_ssx"]), reverse=True)
    return [{**i, "ultima_data": i["ultima_data"].isoformat()} for i in itens]
