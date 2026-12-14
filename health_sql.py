"""Health Score do cliente calculado pelo sistema (2026-12-08) — substitui a
coluna "Saude" da planilha de CS.

Modelo: começa em 100, cada fator desconta pontos, mínimo 0. Fatores:
  1. Perda de URs — queda do TOTAL da base em 30 dias (ur_comunicacao, mesma
     janela de urs_sql.calcular_crescimento).
  2. URs desatualizadas — % de desatualizadas da última medição.
  3. Consumo x mínimo — consumo = total de URs (última medição) × valor
     unitário por UR (cadastro); razão = consumo / valor mínimo.
  4. Chamados abertos — última contagem guardada (cliente_chamados_contagem).
  5. Flags — ocorrências abertas (aberta_em) nos últimos 12 meses, em
     qualquer status.
  6. Marcos atrasados — marcos vencidos e não concluídos
     (marcos_implantacao.marcos_vencidos).
Fator sem dado NÃO desconta e volta marcado `sem_dados`.

Faixas (limites inclusivos onde o pedido diz "5–10%"):
  - queda/desatualizadas: valor >= faixa1 e <= faixa2 -> desconto1;
    valor > faixa2 -> desconto2.
  - consumo: razão < faixa2 (70%) -> desconto2; razão < faixa1 (100%) ->
    desconto1.
Tudo configurável em Configurações > Health Score (CONFIG_PADRAO = padrões).

Escrita isolada: só registrar_health / importar_saude_da_planilha gravam em
cliente_health_registro; só salvar_contagem_chamados grava contagem. Nada
aqui depende de tela. O valor mínimo vem do registro mensal
(cliente_financeiro_mensal); a linha da planilha de CS é só reserva enquanto
ainda não houver registro (valor_minimo_do_cliente).
"""
import logging
import threading
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

import contatos_sql
import filtros_sql
import marcos_implantacao
import meu_painel_sql
import urs_sql
from db_sql import obter_sessao, obter_sessao_leitura
from models import (
    Cliente, ClienteChamadosContagem, ClienteChurn, ClienteFinanceiroMensal, ClienteHealthRegistro, Flag,
    HealthConfig, UrComunicacao,
)

log = logging.getLogger(__name__)

SCORE_INICIAL = 100
JANELA_QUEDA_URS_DIAS = 30
JANELA_FLAGS_DIAS = 365
FASES = ("implantacao", "onboarding", "ongoing")
ROTULO_FASE = {"implantacao": "Implantação", "onboarding": "Onboarding", "ongoing": "Ongoing"}

CONFIG_PADRAO = {
    "urs_queda_faixa1": 5, "urs_queda_faixa2": 10, "urs_queda_desconto1": 10, "urs_queda_desconto2": 20,
    "urs_desat_faixa1": 20, "urs_desat_faixa2": 40, "urs_desat_desconto1": 10, "urs_desat_desconto2": 20,
    "consumo_faixa1": 100, "consumo_faixa2": 70, "consumo_desconto1": 10, "consumo_desconto2": 20,
    "chamados_desconto": 3, "chamados_maximo": 15,
    "flags_desconto": 5, "flags_maximo": 15,
    "marcos_desconto": 10, "marcos_maximo": 20,
    # Cor do score na Ficha: >= verde_min verde; >= ambar_min âmbar; abaixo, vermelho.
    "cor_verde_min": 80, "cor_ambar_min": 60,
    # Meta por fase (linha tracejada do gráfico). Vazio = sem meta.
    "meta_implantacao": None, "meta_onboarding": None, "meta_ongoing": None,
}
CHAVES_OPCIONAIS = {"meta_implantacao", "meta_onboarding", "meta_ongoing"}


class HealthErro(Exception):
    """Erro de regra (vira 400 na rota)."""


# --- utilidades -------------------------------------------------------------

def _num(valor):
    if valor is None:
        return None
    valor = Decimal(valor)
    return int(valor) if valor == valor.to_integral_value() else float(valor)


def valor_brl(texto):
    """"R$ 1.000,00" / "1000,5" / 1000 -> float; vazio/"-"/inválido -> None."""
    if texto is None:
        return None
    if isinstance(texto, (int, float, Decimal)):
        return float(texto)
    t = str(texto).replace("R$", "").replace("\xa0", "").replace(" ", "").strip()
    if not t or t == "-":
        return None
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    try:
        return float(Decimal(t))
    except InvalidOperation:
        return None


def _fmt(n, casas=1):
    texto = f"{n:,.{casas}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return texto[:-(casas + 1)] if casas and texto.endswith("," + "0" * casas) else texto


def _data_curta(d):
    return d.strftime("%d/%m")


def _agora():
    return datetime.now(timezone.utc)


# --- configuração -----------------------------------------------------------

def ler_config(sessao=None):
    def _ler(s):
        cfg = dict(CONFIG_PADRAO)
        for linha in s.scalars(select(HealthConfig)):
            if linha.chave in cfg:
                cfg[linha.chave] = _num(linha.valor)
        return cfg
    if sessao is not None:
        return _ler(sessao)
    with obter_sessao_leitura() as s:
        return _ler(s)


def validar_config(cfg):
    """Coerência entre chaves (config completa). Levanta HealthErro."""
    if cfg["urs_queda_faixa1"] > cfg["urs_queda_faixa2"]:
        raise HealthErro("Perda de URs: a 1ª faixa deve ser menor ou igual à 2ª.")
    if cfg["urs_desat_faixa1"] > cfg["urs_desat_faixa2"]:
        raise HealthErro("URs desatualizadas: a 1ª faixa deve ser menor ou igual à 2ª.")
    if cfg["consumo_faixa2"] > cfg["consumo_faixa1"]:
        raise HealthErro("Consumo x mínimo: a faixa mais grave (ex.: 70%) deve ser menor ou igual à outra (ex.: 100%).")
    if cfg["cor_ambar_min"] > cfg["cor_verde_min"]:
        raise HealthErro("Cores: o mínimo do âmbar deve ser menor ou igual ao do verde.")


def salvar_config(campos, autor=""):
    """Grava as chaves conhecidas (números >= 0; descontos, máximos, cores e
    metas até 100; faixas de % até 1000). Metas aceitam vazio. -> config."""
    novos = {}
    for chave, valor in (campos or {}).items():
        if chave not in CONFIG_PADRAO:
            continue
        if valor in (None, ""):
            if chave not in CHAVES_OPCIONAIS:
                raise HealthErro(f"Preencha {chave}.")
            novos[chave] = None
            continue
        try:
            numero = Decimal(str(valor).replace(",", "."))
        except InvalidOperation:
            raise HealthErro(f"Valor inválido em {chave}.")
        limite = 1000 if "faixa" in chave else 100
        if numero < 0 or numero > limite:
            raise HealthErro(f"{chave}: use um número entre 0 e {limite}.")
        novos[chave] = numero
    with obter_sessao() as sessao:
        completa = {**ler_config(sessao), **{k: _num(v) for k, v in novos.items()}}
        validar_config(completa)
        for chave, valor in novos.items():
            linha = sessao.get(HealthConfig, chave)
            if linha is None:
                sessao.add(HealthConfig(chave=chave, valor=valor, atualizado_por=autor))
            else:
                linha.valor = valor
                linha.atualizado_por = autor
    return ler_config()


def meta_da_fase(fase, cfg):
    return cfg.get(f"meta_{fase}")


# --- fatores (funções puras) -----------------------------------------------

def _fator(chave, nome, desconto=0, valor="", texto="", sem_dados=False):
    return {"chave": chave, "nome": nome, "valor": valor, "desconto": int(desconto),
            "sem_dados": sem_dados, "texto": texto}


def _por_faixa(valor, faixa1, faixa2, desconto1, desconto2):
    if valor > faixa2:
        return desconto2
    if valor >= faixa1:
        return desconto1
    return 0


def fator_queda_urs(medicoes, cfg, hoje):
    """`medicoes`: (data, total, atualizadas_hoje) da ur_comunicacao."""
    nome = "Perda de URs"
    c = urs_sql.calcular_crescimento(medicoes, dias=JANELA_QUEDA_URS_DIAS, hoje=hoje)
    if c["situacao"] == "dados insuficientes" or not c["inicio_total"]:
        return _fator("queda_urs", nome, sem_dados=True, texto="Perda de URs: menos de 2 medições")
    variacao = (c["fim_total"] - c["inicio_total"]) / c["inicio_total"] * 100
    queda = max(0.0, -variacao)
    desconto = _por_faixa(queda, cfg["urs_queda_faixa1"], cfg["urs_queda_faixa2"],
                          cfg["urs_queda_desconto1"], cfg["urs_queda_desconto2"])
    valor = f"{'−' if variacao < 0 else '+'}{_fmt(abs(variacao))}% em {JANELA_QUEDA_URS_DIAS} dias"
    return _fator("queda_urs", nome, desconto, valor, f"Perda de URs ({valor})")


def fator_urs_desatualizadas(pct_desatualizadas, cfg):
    nome = "URs desatualizadas"
    if pct_desatualizadas is None:
        return _fator("urs_desatualizadas", nome, sem_dados=True, texto="URs desatualizadas: sem medição")
    pct = max(0.0, float(pct_desatualizadas))
    desconto = _por_faixa(pct, cfg["urs_desat_faixa1"], cfg["urs_desat_faixa2"],
                          cfg["urs_desat_desconto1"], cfg["urs_desat_desconto2"])
    valor = f"{_fmt(pct)}%"
    return _fator("urs_desatualizadas", nome, desconto, valor, f"URs desatualizadas ({valor})")


def fator_consumo(total_urs, valor_unitario, valor_minimo, cfg):
    nome = "Consumo x mínimo"
    faltando = [rotulo for rotulo, v in (("medição de URs", total_urs), ("valor unitário por UR", valor_unitario),
                                         ("valor mínimo", valor_minimo)) if v is None]
    if faltando or not valor_minimo or valor_minimo <= 0:
        return _fator("consumo", nome, sem_dados=True,
                      texto=f"Consumo x mínimo: sem {', '.join(faltando) or 'valor mínimo'}")
    razao = total_urs * float(valor_unitario) / float(valor_minimo) * 100
    if razao < cfg["consumo_faixa2"]:
        desconto = cfg["consumo_desconto2"]
    elif razao < cfg["consumo_faixa1"]:
        desconto = cfg["consumo_desconto1"]
    else:
        desconto = 0
    valor = f"{_fmt(razao)}% do mínimo"
    return _fator("consumo", nome, desconto, valor, f"Consumo abaixo do mínimo ({valor})")


def fator_chamados(abertos, contado_em, cfg):
    nome = "Chamados abertos"
    if abertos is None:
        return _fator("chamados", nome, sem_dados=True, texto="Chamados abertos: nunca contados")
    desconto = min(cfg["chamados_maximo"], abertos * cfg["chamados_desconto"])
    quando = f", contados em {_data_curta(contado_em)}" if contado_em else ""
    valor = f"{abertos}{quando}"
    return _fator("chamados", nome, desconto, valor, f"Chamados abertos ({valor})")


def fator_flags(qtd, cfg):
    nome = "Flags (12 meses)"
    desconto = min(cfg["flags_maximo"], qtd * cfg["flags_desconto"])
    return _fator("flags", nome, desconto, str(qtd), f"Flags em 12 meses ({qtd})")


def fator_marcos(vencidos, cfg, aplicavel=True, motivo=""):
    nome = "Marcos atrasados"
    if not aplicavel:
        return _fator("marcos", nome, valor=motivo, texto=f"Marcos atrasados: {motivo}")
    if vencidos is None:
        return _fator("marcos", nome, sem_dados=True, texto="Marcos atrasados: sem data de entrada")
    desconto = min(cfg["marcos_maximo"], len(vencidos) * cfg["marcos_desconto"])
    if not vencidos:
        return _fator("marcos", nome, 0, "nenhum", "Nenhum marco atrasado")
    lista = "; ".join(f"{v['nome']}, venceu {_data_curta(v['vencimento'])}" for v in vencidos)
    rotulo = "Marco atrasado" if len(vencidos) == 1 else "Marcos atrasados"
    return _fator("marcos", nome, desconto, str(len(vencidos)), f"{rotulo} ({lista})")


def somar_score(fatores):
    """100 menos os descontos, nunca abaixo de 0."""
    return max(0, SCORE_INICIAL - sum(f["desconto"] for f in fatores if not f["sem_dados"]))


# --- leitura do banco + cálculo ----------------------------------------------

def valor_minimo_do_cliente(cliente, sessao):
    """Valor mínimo do contrato: o do registro mensal mais recente
    (cliente_financeiro_mensal); sem registro, o da linha da planilha de CS
    (coluna "58- Minimo") — reserva até a planilha sair."""
    registrado = sessao.scalars(
        select(ClienteFinanceiroMensal.minimo)
        .where(ClienteFinanceiroMensal.cliente_id == cliente.id, ClienteFinanceiroMensal.minimo.is_not(None))
        .order_by(ClienteFinanceiroMensal.mes.desc()).limit(1)).first()
    if registrado is not None:
        return float(registrado)
    return valor_brl((cliente.dados_planilha or {}).get("58- Minimo"))


def _dados_do_cliente(sessao, cliente, hoje):
    linhas = sessao.execute(
        select(UrComunicacao.data, UrComunicacao.total, UrComunicacao.atualizadas_hoje,
               UrComunicacao.pct_desatualizadas)
        .where(UrComunicacao.cliente_id == cliente.id)).all()
    medicoes = [(r.data, r.total, r.atualizadas_hoje) for r in linhas]
    ultima = max(linhas, key=lambda r: r.data) if linhas else None
    contagem = sessao.get(ClienteChamadosContagem, cliente.id)
    desde = _agora() - timedelta(days=JANELA_FLAGS_DIAS)
    qtd_flags = sessao.execute(
        select(func.count(Flag.id)).where(Flag.cliente_id == cliente.id, Flag.aberta_em >= desde)).scalar() or 0
    cancelado = sessao.get(ClienteChurn, cliente.id) is not None
    return {
        "medicoes": medicoes,
        "pct_desatualizadas": float(ultima.pct_desatualizadas) if ultima and ultima.pct_desatualizadas is not None
        else None,
        "total_urs": ultima.total if ultima else None,
        "valor_unitario": float(cliente.valor_unitario_ur) if cliente.valor_unitario_ur is not None else None,
        "valor_minimo": valor_minimo_do_cliente(cliente, sessao),
        "chamados": contagem.abertos if contagem else None,
        "chamados_em": contagem.contado_em if contagem else None,
        "qtd_flags": qtd_flags,
        "cancelado": cancelado,
    }


def _fator_marcos_do_cliente(cliente, cancelado, cfg, hoje):
    if not marcos_implantacao.cliente_usa_marcos(cliente.tem_implantacao, cliente.fase_entrada):
        return fator_marcos(None, cfg, aplicavel=False, motivo="cliente sem trilha de marcos")
    if cancelado:
        # Cancelado nunca está atrasado, em nenhum lugar do sistema (2026-12-05).
        return fator_marcos(None, cfg, aplicavel=False, motivo="cliente cancelado")
    if cliente.etapa == "concluido":
        return fator_marcos([], cfg)
    if not marcos_implantacao.data_entrada_valida(cliente.data_entrada):
        return fator_marcos(None, cfg)
    return fator_marcos(marcos_implantacao.marcos_vencidos(cliente.data_entrada, cliente.marcos_concluidos, hoje), cfg)


def calcular_fatores(dados, cliente, cfg, hoje):
    return [
        fator_queda_urs(dados["medicoes"], cfg, hoje),
        fator_urs_desatualizadas(dados["pct_desatualizadas"], cfg),
        fator_consumo(dados["total_urs"], dados["valor_unitario"], dados["valor_minimo"], cfg),
        fator_chamados(dados["chamados"], dados["chamados_em"], cfg),
        fator_flags(dados["qtd_flags"], cfg),
        _fator_marcos_do_cliente(cliente, dados["cancelado"], cfg, hoje),
    ]


def faixa_de_cor(score, cfg):
    if score >= cfg["cor_verde_min"]:
        return "verde"
    if score >= cfg["cor_ambar_min"]:
        return "ambar"
    return "vermelho"


def calcular_health(cliente_id, hoje=None, sessao=None):
    """-> {cliente_id, data, score, fase, fatores: [...]} ou None se o
    cliente não existe. Não grava nada."""
    hoje = hoje or contatos_sql.hoje_local()

    def _calc(s):
        cliente = s.get(Cliente, cliente_id)
        if not cliente:
            return None
        cfg = ler_config(s)
        fatores = calcular_fatores(_dados_do_cliente(s, cliente, hoje), cliente, cfg, hoje)
        return {"cliente_id": cliente_id, "data": hoje.isoformat(), "score": somar_score(fatores),
                "fase": contatos_sql.grupo_do_cliente(cliente), "fatores": fatores}

    if sessao is not None:
        return _calc(sessao)
    with obter_sessao_leitura() as s:
        return _calc(s)


# --- escrita ----------------------------------------------------------------

def _gravar_registro(cliente_id, data, origem, score, fase, fatores):
    """Upsert por (cliente, data, origem)."""
    for tentativa in range(2):
        try:
            with obter_sessao() as sessao:
                linha = sessao.scalars(select(ClienteHealthRegistro).where(
                    ClienteHealthRegistro.cliente_id == cliente_id, ClienteHealthRegistro.data == data,
                    ClienteHealthRegistro.origem == origem)).first()
                if linha is None:
                    sessao.add(ClienteHealthRegistro(cliente_id=cliente_id, data=data, origem=origem, score=score,
                                                     fase=fase, fatores=fatores, calculado_em=_agora()))
                else:
                    linha.score, linha.fase, linha.fatores, linha.calculado_em = score, fase, fatores, _agora()
            return
        except IntegrityError:
            if tentativa:  # outro processo gravou o mesmo dia no meio: a 2ª vez atualiza
                raise


def registrar_health(cliente_id, hoje=None):
    """Calcula e grava o registro do dia (origem "sistema"). -> resultado de
    calcular_health (None se o cliente não existe)."""
    hoje = hoje or contatos_sql.hoje_local()
    resultado = calcular_health(cliente_id, hoje=hoje)
    if resultado is None:
        return None
    _gravar_registro(cliente_id, hoje, "sistema", resultado["score"], resultado["fase"], resultado["fatores"])
    return resultado


def registrar_health_seguro(cliente_id, hoje=None):
    """registrar_health que nunca derruba quem chamou (gancho de flag/marco/
    cadastro: o recálculo é efeito colateral, não a operação principal)."""
    try:
        return registrar_health(cliente_id, hoje=hoje)
    except Exception:
        log.exception("Falha ao recalcular o Health Score do cliente %s", cliente_id)
        return None


def registrar_health_em_lote(cliente_ids, hoje=None):
    """-> quantos foram gravados. Erro num cliente não para os outros."""
    hoje = hoje or contatos_sql.hoje_local()
    return sum(1 for cid in cliente_ids if registrar_health_seguro(cid, hoje=hoje) is not None)


def recalcular_em_segundo_plano(cliente_ids):
    """Para ganchos que rodam dentro de uma requisição com muitos clientes
    (sync da planilha): o recálculo não pode estourar o tempo limite."""
    ids = list(dict.fromkeys(cliente_ids))
    if ids:
        threading.Thread(target=registrar_health_em_lote, args=(ids,), daemon=True).start()


def ids_clientes_ativos():
    """Clientes sem churn registrado."""
    with obter_sessao_leitura() as sessao:
        churn = select(ClienteChurn.cliente_id)
        return [cid for (cid,) in sessao.execute(select(Cliente.id).where(Cliente.id.not_in(churn)))]


def ids_clientes_com_urs():
    with obter_sessao_leitura() as sessao:
        return [cid for (cid,) in sessao.execute(
            select(UrComunicacao.cliente_id).where(UrComunicacao.cliente_id.is_not(None)).distinct())]


# --- chamados ---------------------------------------------------------------

def salvar_contagem_chamados(cliente_id, abertos):
    """Grava a contagem (sempre atualiza contado_em). Se o número mudou,
    recalcula o score do dia. -> True se mudou."""
    with obter_sessao() as sessao:
        linha = sessao.get(ClienteChamadosContagem, cliente_id)
        mudou = linha is None or linha.abertos != abertos
        if linha is None:
            sessao.add(ClienteChamadosContagem(cliente_id=cliente_id, abertos=abertos, contado_em=_agora()))
        else:
            linha.abertos, linha.contado_em = abertos, _agora()
    if mudou:
        registrar_health_seguro(cliente_id)
    return mudou


# --- Saude da planilha (histórico anterior) ---------------------------------

COLUNAS_SAUDE_PLANILHA = ("28 - Saude", "Saude")


def saude_da_planilha(dados_planilha):
    """"96,84%" -> 97 (pontos, arredondado); vazio/inválido -> None."""
    for coluna in COLUNAS_SAUDE_PLANILHA:
        bruto = str((dados_planilha or {}).get(coluna) or "").replace("%", "").strip()
        valor = valor_brl(bruto)
        if valor is not None:
            return max(0, min(100, round(valor)))
    return None


def importar_saude_da_planilha(hoje=None):
    """Importação ÚNICA da coluna "Saude" como registro origem "planilha",
    datado de `hoje`. Cliente que já tem algum registro de planilha é pulado
    (idempotente). -> {"importados": n, "sem_saude": n, "ja_tinham": n}."""
    hoje = hoje or contatos_sql.hoje_local()
    with obter_sessao_leitura() as sessao:
        ja_tem = {cid for (cid,) in sessao.execute(
            select(ClienteHealthRegistro.cliente_id).where(ClienteHealthRegistro.origem == "planilha"))}
        clientes = [(c.id, c.dados_planilha, contatos_sql.grupo_do_cliente(c))
                    for c in sessao.scalars(select(Cliente))]
    resumo = {"importados": 0, "sem_saude": 0, "ja_tinham": 0}
    for cid, dados, fase in clientes:
        if cid in ja_tem:
            resumo["ja_tinham"] += 1
            continue
        score = saude_da_planilha(dados)
        if score is None:
            resumo["sem_saude"] += 1
            continue
        _gravar_registro(cid, hoje, "planilha", score, fase, [])
        resumo["importados"] += 1
    return resumo


# --- rotina diária ------------------------------------------------------------
# Sem agendador no Render (mesmo racional da importação de URs): abrir uma
# Ficha dispara a rotina em segundo plano se ainda não rodou hoje. Ela conta os
# chamados de cada cliente ativo (se a chave do SSX Desk estiver configurada)
# e grava o score do dia de todos.

_rotina_lock = threading.Lock()
_rotina_rodando = False
_rotina_ultima_tentativa = None  # data da última vez que esta instância disparou


def _rotina_ja_rodou_hoje(hoje):
    with obter_sessao_leitura() as sessao:
        feitos = sessao.execute(select(func.count(ClienteHealthRegistro.id)).where(
            ClienteHealthRegistro.data == hoje, ClienteHealthRegistro.origem == "sistema")).scalar() or 0
        ativos = sessao.execute(select(func.count(Cliente.id)).where(
            Cliente.id.not_in(select(ClienteChurn.cliente_id)))).scalar() or 0
    return feitos >= ativos


def contar_chamados_do_cliente(cliente_id, contar):
    """`contar(cliente)` -> nº de abertos (levanta em falha). Falha = mantém
    a última contagem. -> True se contou."""
    with obter_sessao_leitura() as sessao:
        cliente = sessao.get(Cliente, cliente_id)
        if not cliente:
            return False
        alvo = {"idcentral": cliente.idcentral, "codigo_idcentral": cliente.codigo_idcentral}
    try:
        abertos = contar(alvo)
    except Exception:
        log.warning("Contagem de chamados falhou para o cliente %s; mantida a anterior.", cliente_id)
        return False
    salvar_contagem_chamados(cliente_id, abertos)
    return True


def executar_rotina_diaria(contar=None, hoje=None):
    """`contar` = função de contagem de chamados (None = não conta). ->
    {"clientes": n, "chamados_contados": n, "scores": n}."""
    hoje = hoje or contatos_sql.hoje_local()
    ids = ids_clientes_ativos()
    contados = sum(1 for cid in ids if contar and contar_chamados_do_cliente(cid, contar))
    scores = registrar_health_em_lote(ids, hoje=hoje)
    return {"clientes": len(ids), "chamados_contados": contados, "scores": scores}


def disparar_rotina_diaria_se_preciso(contar=None):
    """Chamado ao abrir a Ficha. No máximo uma tentativa por dia por
    processo; e só roda se ainda faltar score de hoje."""
    global _rotina_rodando, _rotina_ultima_tentativa
    hoje = contatos_sql.hoje_local()
    with _rotina_lock:
        if _rotina_rodando or _rotina_ultima_tentativa == hoje:
            return False
        _rotina_ultima_tentativa = hoje
    try:
        if _rotina_ja_rodou_hoje(hoje):
            return False
    except Exception:
        return False

    def _rodar():
        global _rotina_rodando
        with _rotina_lock:
            _rotina_rodando = True
        try:
            executar_rotina_diaria(contar=contar, hoje=hoje)
        except Exception:
            log.exception("Rotina diária do Health Score falhou")
        finally:
            with _rotina_lock:
                _rotina_rodando = False

    threading.Thread(target=_rodar, daemon=True).start()
    return True


# --- leitura para o Meu painel ------------------------------------------------

def ultimos_scores(sessao, ids):
    """{cliente_id: ClienteHealthRegistro} com o registro MAIS RECENTE de
    origem "sistema" de cada cliente ("planilha" é só histórico antigo)."""
    if not ids:
        return {}
    ultima_data = (select(ClienteHealthRegistro.cliente_id, func.max(ClienteHealthRegistro.data).label("data"))
                   .where(ClienteHealthRegistro.origem == "sistema", ClienteHealthRegistro.cliente_id.in_(list(ids)))
                   .group_by(ClienteHealthRegistro.cliente_id).subquery())
    linhas = sessao.scalars(select(ClienteHealthRegistro).join(
        ultima_data, (ClienteHealthRegistro.cliente_id == ultima_data.c.cliente_id)
        & (ClienteHealthRegistro.data == ultima_data.c.data))
        .where(ClienteHealthRegistro.origem == "sistema")).all()
    return {r.cliente_id: r for r in linhas}


def score_tem_dados(registro):
    """O score parte de 100 e só desconta os fatores COM dado. O fator
    "flags" sempre tem valor (zero flags em 12 meses também é um número), então
    um cliente sem nenhuma outra medição sairia com 100 por falta de dado.
    Conta como score só quando há pelo menos um fator além de flags."""
    return any(not f.get("sem_dados") and f.get("chave") != "flags" for f in (registro.fatores or []))


def health_da_carteira(usuario, limite=5):
    """Painel "Health Score da sua carteira" (Meu painel, 2026-12-09). Só
    leitura. Carteira = clientes ATIVOS em que o usuário é o CSM atual (mesma
    regra de meu_painel_sql._meus_clientes). De cada um vale o registro MAIS
    RECENTE de origem "sistema" — "planilha" é só histórico antigo, não entra.
    Fase = a atual do cliente (a do registro pode ter mudado desde então).
    -> {media, cor_media, total_com_score, sem_score, piores, melhores, limites}."""
    cfg = ler_config()
    with obter_sessao_leitura() as sessao:
        clientes = sessao.scalars(select(Cliente).where(
            meu_painel_sql._meus_clientes(usuario), filtros_sql.cliente_ativo())).all()
        ultimos = ultimos_scores(sessao, [c.id for c in clientes])
        itens = []
        for c in clientes:
            r = ultimos.get(c.id)
            if r is None:
                continue
            fase = contatos_sql.grupo_do_cliente(c)
            itens.append({"cliente_id": c.id, "idcentral": c.idcentral, "cliente": c.cliente or "",
                          "fase": fase, "fase_rotulo": ROTULO_FASE.get(fase, fase), "score": r.score,
                          "cor": faixa_de_cor(r.score, cfg), "data": r.data.isoformat()})

    media = int(sum(i["score"] for i in itens) / len(itens) + 0.5) if itens else None
    nome = lambda i: (i["cliente"].casefold(), i["cliente_id"])  # noqa: E731
    return {
        "media": media,
        "cor_media": faixa_de_cor(media, cfg) if media is not None else None,
        "total_com_score": len(itens),
        "sem_score": len(clientes) - len(itens),
        "piores": sorted(itens, key=lambda i: (i["score"], *nome(i)))[:limite],
        "melhores": sorted(itens, key=lambda i: (-i["score"], *nome(i)))[:limite],
        "limites": {"verde_min": cfg["cor_verde_min"], "ambar_min": cfg["cor_ambar_min"]},
    }


# --- leitura para a Ficha -----------------------------------------------------

def evolucao_health(cliente_id):
    """Registros (sistema e planilha) em ordem de data + meta da fase atual."""
    cfg = ler_config()
    with obter_sessao_leitura() as sessao:
        cliente = sessao.get(Cliente, cliente_id)
        fase = contatos_sql.grupo_do_cliente(cliente) if cliente else "onboarding"
        linhas = sessao.scalars(select(ClienteHealthRegistro).where(ClienteHealthRegistro.cliente_id == cliente_id)
                                .order_by(ClienteHealthRegistro.data)).all()
        registros = [{"data": r.data.isoformat(), "score": r.score, "origem": r.origem, "fase": r.fase}
                     for r in linhas]
    return {
        "registros": registros,
        "fase": fase,
        "fase_rotulo": ROTULO_FASE.get(fase, fase),
        "meta": meta_da_fase(fase, cfg),
        "faixas": {"verde_min": cfg["cor_verde_min"], "ambar_min": cfg["cor_ambar_min"]},
    }
