"""Evolução financeira do cliente (2026-12-08): boleto mensal e valor mínimo.

Duas fontes, nesta ordem de prioridade por mês:
  1. Registro real (cliente_financeiro_mensal): gravado a partir de agora, um
     por cliente por mês, só por registrar_financeiro_mensal. Hoje quem chama
     é o Sincronizar Planilha (mês corrente), mas a tabela não depende da
     planilha de CS — quando ela sair, basta outra fonte chamar a mesma função.
  2. Estimado pelo mês de contrato: colunas "43 - 1" … "54 - 12" (aba
     Onboarding) ou "1" … "12" (aba ongoing) da linha da planilha
     (dados_planilha) = boleto do 1º ao 12º mês de contrato; o mês do
     calendário vem da data de entrada (Nº mês = mês da entrada + N − 1).
     Só boleto (a planilha não tem mínimo por mês). Marcado como estimado.
Nada é inventado: mês sem nenhuma das duas fica vazio.
"""
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

import contatos_sql
import marcos_implantacao
from db_sql import obter_sessao, obter_sessao_leitura
import health_sql
from health_sql import valor_brl
from models import Cliente, ClienteFinanceiroMensal

MESES_NO_GRAFICO = 12
COLUNA_ULTIMO_BOLETO = "6 - Ultimo boleto"
COLUNA_MINIMO = "58- Minimo"


def primeiro_dia(d):
    return date(d.year, d.month, 1)


def somar_meses(d, n):
    indice = d.year * 12 + (d.month - 1) + n
    return date(indice // 12, indice % 12 + 1, 1)


def _dec(valor):
    return None if valor is None else Decimal(str(round(float(valor), 2)))


def registrar_financeiro_mensal(cliente_id, boleto=None, minimo=None, mes=None):
    """Grava/atualiza o mês (padrão: mês corrente, horário de Brasília).
    Valor None não apaga o que já estava. Sem nenhum valor, não grava.
    -> True se gravou."""
    return registrar_financeiro_em_lote([(cliente_id, boleto, minimo)], mes=mes) == 1


def registrar_financeiro_em_lote(valores, mes=None):
    """Mesma regra de registrar_financeiro_mensal para vários clientes do
    mesmo mês, numa transação só (o sync manda a planilha inteira).
    `valores`: [(cliente_id, boleto, minimo)]. -> quantos gravou."""
    mes = primeiro_dia(mes or contatos_sql.hoje_local())
    valores = [(cid, b, m) for cid, b, m in valores if b is not None or m is not None]
    if not valores:
        return 0
    for tentativa in range(2):
        try:
            with obter_sessao() as sessao:
                existentes = {r.cliente_id: r for r in sessao.scalars(select(ClienteFinanceiroMensal).where(
                    ClienteFinanceiroMensal.mes == mes,
                    ClienteFinanceiroMensal.cliente_id.in_([cid for cid, _, _ in valores])))}
                agora = datetime.now(timezone.utc)
                for cliente_id, boleto, minimo in valores:
                    linha = existentes.get(cliente_id)
                    if linha is None:
                        linha = existentes[cliente_id] = ClienteFinanceiroMensal(cliente_id=cliente_id, mes=mes)
                        sessao.add(linha)
                    if boleto is not None:
                        linha.boleto = _dec(boleto)
                    if minimo is not None:
                        linha.minimo = _dec(minimo)
                    linha.atualizado_em = agora
            return len(valores)
        except IntegrityError:  # outro processo criou o mesmo mês no meio: a 2ª vez atualiza
            if tentativa:
                raise
    return 0


def valores_da_linha_planilha(linha):
    """(boleto, mínimo) da linha crua da planilha de CS."""
    linha = linha or {}
    return valor_brl(linha.get(COLUNA_ULTIMO_BOLETO)), valor_brl(linha.get(COLUNA_MINIMO))


def boletos_por_mes_de_contrato(dados_planilha, data_entrada):
    """{date(mês do calendário): (valor, Nº do mês de contrato)} a partir das
    colunas do 1º ao 12º mês. Sem data de entrada válida -> {}."""
    entrada = marcos_implantacao.data_entrada_valida(data_entrada)
    if not entrada:
        return {}
    dados = dados_planilha or {}
    meses = {}
    for n in range(1, 13):
        valor = valor_brl(dados.get(f"{42 + n} - {n}"))
        if valor is None:
            valor = valor_brl(dados.get(str(n)))
        if valor is not None:
            meses[somar_meses(primeiro_dia(entrada), n - 1)] = (valor, n)
    return meses


def montar_serie_financeira(registros, estimados, hoje):
    """Função pura. `registros`: {date(mês): (boleto, minimo)};
    `estimados`: {date(mês): (boleto, nº do mês de contrato)}. -> 12 meses
    terminando no mês de `hoje`, cada um {mes "AAAA-MM", boleto, minimo,
    origem "registro"|"estimado"|None, mes_contrato}. Registro real vale mais
    que o estimado (para o boleto; o mínimo só existe em registro)."""
    fim = primeiro_dia(hoje)
    serie = []
    for i in range(MESES_NO_GRAFICO - 1, -1, -1):
        mes = somar_meses(fim, -i)
        boleto, minimo, origem, mes_contrato = None, None, None, None
        if mes in registros:
            boleto, minimo = registros[mes]
            origem = "registro" if boleto is not None else None
        if boleto is None and mes in estimados:
            boleto, mes_contrato = estimados[mes]
            origem = "estimado"
        serie.append({"mes": mes.strftime("%Y-%m"), "boleto": boleto, "minimo": minimo,
                      "origem": origem, "mes_contrato": mes_contrato})
    return serie


def evolucao_financeira(cliente_id, hoje=None):
    hoje = hoje or contatos_sql.hoje_local()
    with obter_sessao_leitura() as sessao:
        cliente = sessao.get(Cliente, cliente_id)
        linhas = sessao.scalars(select(ClienteFinanceiroMensal)
                                .where(ClienteFinanceiroMensal.cliente_id == cliente_id)).all()
        registros = {r.mes: (float(r.boleto) if r.boleto is not None else None,
                             float(r.minimo) if r.minimo is not None else None) for r in linhas}
        estimados = boletos_por_mes_de_contrato(cliente.dados_planilha, cliente.data_entrada) if cliente else {}
        # Mesmo valor que o Health Score usa (registro mais recente; planilha de reserva).
        minimo_atual = health_sql.valor_minimo_do_cliente(cliente, sessao) if cliente else None
    serie = montar_serie_financeira(registros, estimados, hoje)
    return {"meses": serie, "minimo_atual": float(minimo_atual) if minimo_atual is not None else None,
            "tem_dados": any(m["boleto"] is not None or m["minimo"] is not None for m in serie)}
