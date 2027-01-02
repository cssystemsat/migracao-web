"""Dados do novo Dashboard de Implantação (2027-01-02): o retrato de hoje e os
resultados de uma janela corrida. Só leitura.

Cada rota faz um número fixo de consultas (nada por cliente) e o cálculo fica
em Python, em cima das linhas já carregadas. Regras e porquês:
docs/HISTORICO_DECISOES.md, "Dashboard de Implantação: rotas hoje e resultados".

Dias e intervalos: o dia da resolução (ou da conclusão) já conta como liberado;
impedimento ou atraso ainda aberto conta até hoje, inclusive.
"""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import and_

import db_sql
import filtros_sql
from impedimentos_sql import _data_iso
from models import Cliente, ClienteChurn, ClienteObjetivo, ClienteObjetivoImpedimento, Tarefa, Usuario
from objetivos_sql import TTFV_META_DIAS, _ttfv_itens

_FUSO_BR = ZoneInfo("America/Sao_Paulo")

# Na ordem de prioridade: vale a primeira que se aplica.
SITUACOES = ("travado", "vencido", "sem_valor", "no_ritmo")
JANELAS_DIAS = (30, 90, 365)
JANELA_PADRAO = 90

# Clientes marcados como implantados em lote em 2026-12-01: `implantado_em` é
# o dia do ajuste, não o da implantação. Reconhecidos só por este texto — quem
# foi implantado de verdade nesse dia continua contando.
IMPLANTADO_POR_AJUSTE = "Ajuste em massa (Ana/Lucas)"

_ROTULO_RESPONSABILIDADE = {"cliente": "Cliente", "systemsat": "Systemsat", "terceiro": "Terceiro"}


def _hoje():
    return datetime.now(_FUSO_BR).date()


def _dia_local(momento):
    """Data em São Paulo de um `criado_em` (gravado em UTC, às vezes sem fuso)."""
    if momento is None:
        return None
    if momento.tzinfo is None:
        momento = momento.replace(tzinfo=timezone.utc)
    return momento.astimezone(_FUSO_BR).date()


def _previsto(objetivo):
    criado = _dia_local(objetivo.criado_em)
    return criado + timedelta(days=objetivo.prazo_dias) if criado and objetivo.prazo_dias else None


def _media(valores):
    return round(sum(valores) / len(valores)) if valores else None


def _plural(n, singular, plural=None):
    return f"{n} {singular if n == 1 else plural or singular + 's'}"


def _intervalo_parado(imp, objetivo, hoje, saida=None, saiu=False):
    """(primeiro dia parado, primeiro dia liberado) ou None se não dá pra medir.
    Para no que vier primeiro: resolução, conclusão do objetivo ou `saida` do
    cliente (implantação/cancelamento). Encerrado sem data nenhuma fica de fora."""
    inicio = _data_iso(imp.data_inicio)
    if inicio is None:
        return None
    fins = [saida] if saida else []
    if imp.status == "resolvido":
        resolucao = _data_iso(imp.data_resolucao)
        if resolucao is None:
            return None
        fins.append(resolucao)
    if objetivo.feito and (conclusao := _data_iso(objetivo.concluido_em)):
        fins.append(conclusao)
    if not fins and (objetivo.feito or saiu):
        return None
    return inicio, min([*fins, hoje + timedelta(days=1)])


def _por_chave(linhas, atributo):
    grupos = {}
    for linha in linhas:
        grupos.setdefault(getattr(linha, atributo), []).append(linha)
    return grupos


# --- Hoje ----------------------------------------------------------------------

def _trechos(entrada, hoje, objetivos, impedimentos):
    """[[estado, dia_inicio, dia_fim]]: dias contados da entrada (dia 0), as
    duas pontas incluídas, sem buraco nem sobreposição; o último acaba hoje."""
    parados = [i for imp, o in impedimentos if (i := _intervalo_parado(imp, o, hoje))]
    vencidos, conclusoes = [], []
    for o in objetivos:
        conclusao = _data_iso(o.concluido_em) if o.feito else None
        if conclusao:
            conclusoes.append(conclusao)
        if o.feito and not conclusao:
            continue  # não se sabe quando acabou: não inventa atraso nem valor
        if previsto := _previsto(o):
            vencidos.append((previsto + timedelta(days=1), conclusao or hoje + timedelta(days=1)))
    primeiro_valor = min(conclusoes, default=None)

    def estado(dia):
        if any(ini <= dia < fim for ini, fim in parados):
            return "travado"
        if any(ini <= dia < fim for ini, fim in vencidos):
            return "vencido"
        return "com_valor" if primeiro_valor and dia >= primeiro_valor else "sem_valor"

    trechos = []
    for n in range((hoje - entrada).days + 1):
        atual = estado(entrada + timedelta(days=n))
        if trechos and trechos[-1][0] == atual:
            trechos[-1][2] = n
        else:
            trechos.append([atual, n, n])
    return trechos


def _situacao(dias, objetivos, impedimentos, hoje):
    """(situação, motivo, detalhe, ação) pela ordem de SITUACOES. `motivo` traz
    os dados; `detalhe`, a frase pronta; `ação`, a que a próxima ação se liga
    e o texto já escrito no impedimento (None no ritmo, que não mostra)."""
    ativos = [(imp, o) for imp, o in impedimentos if imp.status == "ativo" and not o.feito]
    if ativos:
        # O mais antigo; sem data de início só se não houver outro.
        ativos.sort(key=lambda x: (_data_iso(x[0].data_inicio) or date.max, x[0].id))
        imp, objetivo = ativos[0]
        # O texto pode estar em outro impedimento ativo: a tarefa se liga a ele.
        com_texto = next((i for i, _ in ativos if i.proxima_acao.strip()), imp)
        inicio = _data_iso(imp.data_inicio)
        parado = max((hoje - inicio).days + 1, 0) if inicio else None
        quem = _ROTULO_RESPONSABILIDADE.get(imp.responsabilidade, imp.responsabilidade)
        detalhe = f"{imp.categoria} ({quem}) em {objetivo.nome}: " + (
            f"parado há {_plural(parado, 'dia')}" if inicio else "sem data de início")
        if len(ativos) > 1:
            detalhe += f" (e mais {_plural(len(ativos) - 1, 'impedimento')})"
        return "travado", {"causa": imp.categoria, "responsabilidade": imp.responsabilidade,
                           "objetivo": objetivo.nome, "dias": parado}, detalhe, _acao(
            com_texto.proxima_acao.strip(), com_texto.categoria, impedimento_id=com_texto.id)

    prazos = sorted(((p, o.nome, o.id) for o in objetivos if not o.feito and (p := _previsto(o))))
    if prazos and prazos[0][0] < hoje:
        previsto, nome, objetivo_id = prazos[0]
        atraso = (hoje - previsto).days
        return "vencido", {"objetivo": nome, "prazo": previsto.isoformat(), "dias": atraso}, (
            f"{nome}: vencido há {_plural(atraso, 'dia')}"), _acao(ligada_a=nome, objetivo_id=objetivo_id)

    if dias is not None and dias > TTFV_META_DIAS and not any(o.feito for o in objetivos):
        alem = dias - TTFV_META_DIAS
        detalhe = f"Nenhum objetivo concluído: {_plural(alem, 'dia')} além da meta de {TTFV_META_DIAS}"
        if not objetivos:
            detalhe = f"Nenhum objetivo cadastrado: {_plural(alem, 'dia')} além da meta de {TTFV_META_DIAS}"
        return "sem_valor", {"dias": alem}, detalhe, _acao()

    if prazos:
        previsto, nome, _ = prazos[0]
        faltam = (previsto - hoje).days
        return "no_ritmo", {"objetivo": nome, "prazo": previsto.isoformat(), "dias": faltam}, (
            f"Próximo prazo: {nome}, " + (f"em {_plural(faltam, 'dia')}" if faltam else "hoje")), None
    return "no_ritmo", None, "Sem prazo próximo", None


def _acao(texto="", ligada_a="", impedimento_id=None, objetivo_id=None):
    return {"tarefa": None, "texto": texto, "ligada_a": ligada_a,
            "impedimento_id": impedimento_id, "objetivo_id": objetivo_id}


def retrato_hoje(hoje=None):
    """Clientes em implantação agora, cada um com uma situação só."""
    hoje = hoje or _hoje()
    em_implantacao = (Cliente.tem_implantacao.is_(True), Cliente.implantado.is_(False), filtros_sql.cliente_ativo())
    with db_sql.obter_sessao_leitura() as sessao:
        clientes = (
            sessao.query(Cliente.id, Cliente.idcentral, Cliente.cliente, Cliente.implantador_nome, Cliente.data_entrada,
                         Usuario.id.label("implantador_id"))
            # Só usuário ativo: é quem a tarefa pode ter como responsável.
            .outerjoin(Usuario, and_(Usuario.id == Cliente.implantador_usuario_id, Usuario.ativo.is_(True)))
            .filter(*em_implantacao).all()
        )
        objetivos = (
            sessao.query(ClienteObjetivo.id, ClienteObjetivo.cliente_id, ClienteObjetivo.nome, ClienteObjetivo.universal,
                         ClienteObjetivo.feito, ClienteObjetivo.concluido_em, ClienteObjetivo.prazo_dias,
                         ClienteObjetivo.criado_em)
            .join(Cliente, Cliente.id == ClienteObjetivo.cliente_id).filter(*em_implantacao).all()
        )
        impedimentos = (
            sessao.query(ClienteObjetivoImpedimento)
            .join(ClienteObjetivo, ClienteObjetivo.id == ClienteObjetivoImpedimento.cliente_objetivo_id)
            .join(Cliente, Cliente.id == ClienteObjetivo.cliente_id).filter(*em_implantacao).all()
        )
        # Próximas ações abertas. De trás para frente: no dicionário abaixo
        # fica a de prazo mais próximo de cada cliente.
        tarefas = (
            sessao.query(Tarefa.id, Tarefa.cliente_id, Tarefa.titulo, Tarefa.responsavel_nome, Tarefa.data_limite)
            .join(Cliente, Cliente.id == Tarefa.cliente_id).filter(*em_implantacao)
            .filter(Tarefa.proxima_acao.is_(True), Tarefa.concluida.is_(False))
            .order_by(Tarefa.data_limite.desc(), Tarefa.id.desc()).all()
        )

    tarefa_por_cliente = {t.cliente_id: t for t in tarefas}
    objetivos_por_cliente = _por_chave(objetivos, "cliente_id")
    impedimentos_por_objetivo = _por_chave(impedimentos, "cliente_objetivo_id")
    resultado = []
    for c in clientes:
        todos = objetivos_por_cliente.get(c.id, [])
        especificos = [o for o in todos if not o.universal]
        # Impedimento do objetivo universal também trava.
        do_cliente = [(imp, o) for o in todos for imp in impedimentos_por_objetivo.get(o.id, [])]
        entrada = _data_iso(c.data_entrada)
        dias = max((hoje - entrada).days, 0) if entrada else None
        situacao, motivo, detalhe, acao = _situacao(dias, especificos, do_cliente, hoje)
        if acao and (t := tarefa_por_cliente.get(c.id)):
            # Só o que a linha mostra a todos; os detalhes ficam na tarefa.
            acao["tarefa"] = {"id": t.id, "titulo": t.titulo, "responsavel": t.responsavel_nome, "prazo": t.data_limite}
        resultado.append({
            "id": c.id,
            "idcentral": c.idcentral,
            "nome": c.cliente,
            "implantador": c.implantador_nome,
            "implantador_id": c.implantador_id,
            "objetivos_feitos": sum(1 for o in especificos if o.feito),
            "objetivos_total": len(especificos),
            "dias": dias,
            "situacao": situacao,
            "motivo": motivo,
            "detalhe": detalhe,
            "proxima_acao": acao,
            "trechos": _trechos(entrada, hoje, especificos, do_cliente) if entrada else [],
            # O que a barra não consegue mostrar por falta de data.
            "conclusao_sem_data": any(o.feito and not _data_iso(o.concluido_em) for o in especificos),
            "impedimento_sem_data": any(
                imp.status == "ativo" and not o.feito and not _data_iso(imp.data_inicio) for imp, o in do_cliente),
        })
    resultado.sort(key=lambda c: (SITUACOES.index(c["situacao"]), -(c["dias"] or 0), c["nome"]))
    return {
        "data": hoje.isoformat(),
        "meta_dias": TTFV_META_DIAS,
        "total": len(resultado),
        "por_situacao": {s: sum(1 for c in resultado if c["situacao"] == s) for s in SITUACOES},
        "clientes": resultado,
    }


# --- Resultados ----------------------------------------------------------------

def _ultimos_meses(hoje, quantos=12):
    """["AAAA-MM", ...] do mais antigo até o mês atual."""
    atual = hoje.year * 12 + hoje.month - 1
    return [f"{n // 12}-{n % 12 + 1:02d}" for n in range(atual - quantos + 1, atual + 1)]


def _primeiro_valor(especificos, entradas, na_janela, hoje):
    itens = [(d, dias) for d, dias in _ttfv_itens(_por_chave(especificos, "cliente_id"), entradas) if d <= hoje]
    tempos = [dias for d, dias in itens if na_janela(d)]
    na_meta = sum(1 for dias in tempos if dias <= TTFV_META_DIAS)
    por_mes = {}
    for d, dias in itens:
        por_mes.setdefault(d.isoformat()[:7], []).append(dias)
    return {
        "meta_dias": TTFV_META_DIAS,
        "media_dias": _media(tempos),
        "clientes_na_meta": na_meta,
        "amostra": len(tempos),
        "pct_na_meta": round(na_meta / len(tempos) * 100) if tempos else None,
        # Média do próprio mês (o Dashboard inicial usa média móvel de 12 meses).
        # `clientes` vai junto: média de 1 ou 2 clientes engana.
        "serie": [{"mes": m, "media_dias": _media(por_mes.get(m)), "clientes": len(por_mes.get(m, [])),
                   "na_meta": sum(1 for dias in por_mes.get(m, []) if dias <= TTFV_META_DIAS)}
                  for m in _ultimos_meses(hoje)],
    }


def _implantacoes(clientes, na_janela):
    concluidas = [c for c in clientes if c.implantado and na_janela(_data_iso(c.implantado_em))]
    reais = [c for c in concluidas if c.implantado_por != IMPLANTADO_POR_AJUSTE]
    tempos = [(_data_iso(c.implantado_em) - entrada).days for c in reais if (entrada := _data_iso(c.data_entrada))]
    tempos = [t for t in tempos if t >= 0]
    return {
        "iniciadas": sum(1 for c in clientes if na_janela(_data_iso(c.data_entrada))),
        "concluidas": len(reais),
        "tempo_medio_dias": _media(tempos),
        "tempo_medio_amostra": len(tempos),
        "ajuste_em_massa": len(concluidas) - len(reais),
    }


def _ranking_objetivos(especificos, clientes_por_id, cancelados, na_janela, hoje):
    """`usados` = em jogo na janela: ainda abertos, ou concluídos dentro dela.
    Os concluídos antes ficam fora (senão o % cai conforme o histórico cresce)."""
    por_nome, sem_data = {}, 0
    for o in especificos:
        conclusao = _data_iso(o.concluido_em) if o.feito else None
        if o.feito and conclusao is None:
            sem_data += 1
            continue
        if o.feito and not na_janela(conclusao):
            continue
        if not o.feito and o.cliente_id in cancelados:
            continue
        item = por_nome.setdefault(o.nome, {"usados": 0, "concluidos": 0, "atrasados": 0, "tempos": []})
        item["usados"] += 1
        if o.feito:
            item["concluidos"] += 1
            criado = _dia_local(o.criado_em)
            if criado and conclusao >= criado:
                item["tempos"].append((conclusao - criado).days)
        elif not clientes_por_id[o.cliente_id].implantado and (p := _previsto(o)) and p < hoje:
            item["atrasados"] += 1
    ranking = [{
        "nome": nome, "usados": i["usados"], "concluidos": i["concluidos"],
        "pct_conclusao": round(i["concluidos"] / i["usados"] * 100),
        "atrasados": i["atrasados"], "tempo_medio_dias": _media(i["tempos"]),
    } for nome, i in por_nome.items()]
    ranking.sort(key=lambda i: (-i["usados"], i["nome"]))
    return ranking, sem_data


def _causas(impedimentos, objetivos_por_id, clientes_por_id, cancelados, inicio_janela, hoje):
    """Dias parados dentro da janela, por causa e por responsável. Dias do mesmo
    cliente que se sobrepõem contam uma vez em cada causa e uma vez em cada
    responsável (conjunto de dias); por isso a soma das causas pode passar do
    total do responsável."""
    dias_por_causa, sem_data = {}, 0
    por_responsavel = {r: {} for r in _ROTULO_RESPONSABILIDADE}
    for imp in impedimentos:
        objetivo = objetivos_por_id[imp.cliente_objetivo_id]
        cliente = clientes_por_id[objetivo.cliente_id]
        saidas = [_data_iso(cliente.implantado_em) if cliente.implantado else None, cancelados.get(cliente.id)]
        intervalo = _intervalo_parado(
            imp, objetivo, hoje, saida=min((d for d in saidas if d), default=None),
            saiu=cliente.implantado or cliente.id in cancelados)
        if intervalo is None:
            sem_data += 1
            continue
        inicio = max(intervalo[0], inicio_janela)
        dias = {inicio + timedelta(days=n) for n in range((intervalo[1] - inicio).days)}
        if dias:
            causa = dias_por_causa.setdefault((imp.categoria, imp.responsabilidade), {})
            causa.setdefault(cliente.id, set()).update(dias)
            por_responsavel.setdefault(imp.responsabilidade, {}).setdefault(cliente.id, set()).update(dias)
    causas = [{
        "causa": causa, "responsabilidade": responsabilidade,
        "dias_parados": sum(len(d) for d in por_cliente.values()), "clientes": len(por_cliente),
    } for (causa, responsabilidade), por_cliente in dias_por_causa.items()]
    causas.sort(key=lambda c: (-c["dias_parados"], c["causa"], c["responsabilidade"]))
    totais = {r: sum(len(d) for d in por_cliente.values()) for r, por_cliente in por_responsavel.items()}
    return causas, totais, sem_data


def resultados(dias=JANELA_PADRAO, hoje=None):
    """Resultados dos últimos `dias` dias corridos, hoje incluído. Cliente
    cancelado continua no histórico (concluídas, primeiro valor, iniciadas)."""
    hoje = hoje or _hoje()
    inicio = hoje - timedelta(days=dias - 1)
    com_implantacao = Cliente.tem_implantacao.is_(True)
    with db_sql.obter_sessao_leitura() as sessao:
        clientes = (
            sessao.query(Cliente.id, Cliente.data_entrada, Cliente.implantado, Cliente.implantado_em,
                         Cliente.implantado_por)
            .filter(com_implantacao).all()
        )
        objetivos = (
            sessao.query(ClienteObjetivo.id, ClienteObjetivo.cliente_id, ClienteObjetivo.nome, ClienteObjetivo.universal,
                         ClienteObjetivo.feito, ClienteObjetivo.concluido_em, ClienteObjetivo.prazo_dias,
                         ClienteObjetivo.criado_em)
            .join(Cliente, Cliente.id == ClienteObjetivo.cliente_id).filter(com_implantacao).all()
        )
        impedimentos = (
            sessao.query(ClienteObjetivoImpedimento)
            .join(ClienteObjetivo, ClienteObjetivo.id == ClienteObjetivoImpedimento.cliente_objetivo_id)
            .join(Cliente, Cliente.id == ClienteObjetivo.cliente_id).filter(com_implantacao).all()
        )
        cancelados = {cid: _data_iso(saida) for cid, saida in
                      sessao.query(ClienteChurn.cliente_id, ClienteChurn.data_saida)}

    def na_janela(data):
        return data is not None and inicio <= data <= hoje

    clientes_por_id = {c.id: c for c in clientes}
    especificos = [o for o in objetivos if not o.universal]
    ranking, objetivos_sem_data = _ranking_objetivos(especificos, clientes_por_id, cancelados, na_janela, hoje)
    causas, dias_por_responsavel, impedimentos_sem_data = _causas(
        impedimentos, {o.id: o for o in objetivos}, clientes_por_id, cancelados, inicio, hoje)
    return {
        "dias": dias,
        "de": inicio.isoformat(),
        "ate": hoje.isoformat(),
        "primeiro_valor": _primeiro_valor(especificos, {c.id: c.data_entrada for c in clientes}, na_janela, hoje),
        "implantacoes": _implantacoes(clientes, na_janela),
        "ranking_objetivos": ranking,
        "causas_impedimento": causas,
        "dias_por_responsavel": dias_por_responsavel,
        # Fora das contas acima por falta de data (qualquer época, não só a janela).
        "sem_data": {"objetivos_concluidos": objetivos_sem_data, "impedimentos": impedimentos_sem_data},
    }
