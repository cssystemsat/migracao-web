"""Acesso SQL a Migração (tentativa de migração de um Cliente) + Veículos +
Modelos de comando locais por migração. Substitui clientes/<id>/migracoes/<id>
(+ subcoleções veiculos/modelos_comando) do Firestore.

`senha_acesso_origem` é cifrada (criptografia.py) — o dict devolvido pra
app.py sempre traz a senha em texto puro na mesma chave de antes, a rota não
precisa saber que existe criptografia.
"""
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, func, or_

import criptografia
import filtros_sql
from db_sql import obter_sessao, obter_sessao_leitura
import migracao_status
from models import Migracao, MigracaoModeloComando, MigracaoVeiculo


def _migracao_para_dict(m):
    return {
        "id": m.id,
        "cliente_id": m.cliente_id,
        "nome_empresa": m.nome_empresa or "",
        "responsavel_operacional": m.responsavel_operacional or "",
        "plataforma_origem": m.plataforma_origem,
        "link_planilha": m.link_planilha,
        "link_acesso_origem": m.link_acesso_origem,
        "login_acesso_origem": m.login_acesso_origem,
        "senha_acesso_origem": criptografia.decifrar(m.senha_acesso_origem_cifrada),
        "qtd_clientes": m.qtd_clientes,
        "qtd_placas": m.qtd_placas,
        "percentual_migracao": m.percentual_migracao,
        "percentual_atualizado_em": m.percentual_atualizado_em,
        "etapa": m.etapa,
        # UTC com fuso explícito, pro navegador converter (coluna sem fuso).
        "etapa_desde": m.etapa_desde.replace(tzinfo=timezone.utc).isoformat() if m.etapa_desde else None,
        "motivo_paralisacao": m.motivo_paralisacao or "",
        "status": m.status,
        "data_inicio": m.data_inicio,
        "data_fim": m.data_fim,
        "motivo": m.motivo,
        "resultado": m.resultado,
        "resumo": m.resumo,
        "pendencias": m.pendencias,
        "encerrado_por": m.encerrado_por,
        "snapshot_encerramento": m.snapshot_encerramento,
    }


def _veiculo_para_dict(v):
    return {
        "id": v.id, "cliente": v.cliente, "veiculo": v.veiculo,
        "equipamento": v.equipamento, "id_equipamento": v.id_equipamento,
        "apn": v.apn, "ls_apn": v.ls_apn, "numero_linha": v.numero_linha,
        "comando": v.comando, "ultima_comunicacao": v.ultima_comunicacao,
        "status": v.status,
        "codigo_integracao_veiculo_ssx": v.codigo_integracao_veiculo_ssx,
        "codigo_integracao_rastreador_ssx": v.codigo_integracao_rastreador_ssx,
        "cliente_ssx": v.cliente_ssx,
        "migracao_confirmada_ssx": v.migracao_confirmada_ssx,
        "migracao_confirmada_em": v.migracao_confirmada_em,
    }


def _modelo_para_dict(m):
    return {"id": m.id, "modelo": m.modelo, "porta": m.porta, "comando_template": m.comando_template}


# --- Migração ---

def listar_migracoes(cliente_id):
    with obter_sessao_leitura() as sessao:
        migs = sessao.query(Migracao).filter(Migracao.cliente_id == cliente_id).all()
        lista = [_migracao_para_dict(m) for m in migs]
    lista.sort(key=lambda m: m.get("data_inicio") or "", reverse=True)
    return lista


def listar_migracoes_todas_por_cliente():
    """Mesmo dado de `listar_migracoes`, mas pra TODOS os clientes de uma vez
    só (1 SELECT) — usado pela listagem da tela de Migração
    (`_carregar_clientes_migracao` em app.py), que senão faria 1 SELECT por
    cliente num loop em Python (N+1: lenta e escala mal com a base de
    clientes). Devolve {cliente_id: [migrações, mais recente primeiro]}."""
    with obter_sessao_leitura() as sessao:
        migs = sessao.query(Migracao).all()
        lista = [_migracao_para_dict(m) for m in migs]
    por_cliente = {}
    for m in lista:
        por_cliente.setdefault(m["cliente_id"], []).append(m)
    for migracoes in por_cliente.values():
        migracoes.sort(key=lambda m: m.get("data_inicio") or "", reverse=True)
    return por_cliente


def listar_migracoes_para_dashboard():
    """Todas as tentativas de migração, só com os campos do Dashboard de
    Migração (contagens por situação + lista no modal). Não decifra senha nem
    puxa snapshot — leve mesmo com muitas migrações."""
    with obter_sessao_leitura() as sessao:
        linhas = sessao.query(
            Migracao.id, Migracao.cliente_id, Migracao.nome_empresa, Migracao.status, Migracao.etapa,
            Migracao.etapa_desde, Migracao.motivo_paralisacao, Migracao.plataforma_origem,
            Migracao.data_inicio, Migracao.data_fim, Migracao.motivo, Migracao.resultado,
            Migracao.encerrado_por, Migracao.link_planilha, Migracao.qtd_placas,
        ).all()
    return [
        {
            "id": mid, "cliente_id": cid, "nome_empresa": nome_empresa or "", "status": status, "etapa": etapa,
            "etapa_desde": desde.replace(tzinfo=timezone.utc).isoformat() if desde else None,
            "motivo_paralisacao": motivo_par or "", "plataforma_origem": plataforma or "",
            "data_inicio": inicio or "", "data_fim": fim or "", "motivo": motivo or "",
            "resultado": resultado or "", "encerrado_por": encerrado_por or "",
            "link_planilha": link or "", "qtd_placas": qtd_placas or 0,
        }
        for (mid, cid, nome_empresa, status, etapa, desde, motivo_par, plataforma, inicio, fim,
             motivo, resultado, encerrado_por, link, qtd_placas) in linhas
    ]


def tem_migracao_em_andamento(cliente_id):
    with obter_sessao_leitura() as sessao:
        return sessao.query(Migracao.id).filter(
            Migracao.cliente_id == cliente_id, Migracao.status == "em_andamento"
        ).first() is not None


def iniciar_migracao(cliente_id, plataforma_origem, link_planilha, data_inicio):
    nova = Migracao(
        cliente_id=cliente_id, plataforma_origem=plataforma_origem,
        link_planilha=link_planilha, data_inicio=data_inicio,
        etapa_desde=_agora_utc(),
    )
    with obter_sessao() as sessao:
        sessao.add(nova)
        sessao.flush()
        return _migracao_para_dict(nova)


def buscar_migracao(migracao_id):
    with obter_sessao_leitura() as sessao:
        m = sessao.get(Migracao, migracao_id)
        return _migracao_para_dict(m) if m else None


def _agora_utc():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def mover_etapa(migracao_id, etapa, motivo_paralisacao=""):
    """Move a migração pra `etapa` (coluna do Kanban) e zera o relógio do
    "tempo na etapa". O motivo só é guardado em "paralisada" (sair dela
    limpa). Devolve (antes, depois) — dicts da migração — ou None se não
    existir."""
    with obter_sessao() as sessao:
        alvo = sessao.get(Migracao, migracao_id)
        if not alvo:
            return None
        antes = _migracao_para_dict(alvo)
        alvo.etapa = etapa
        alvo.etapa_desde = _agora_utc()
        alvo.motivo_paralisacao = motivo_paralisacao if etapa == "paralisada" else ""
        return antes, _migracao_para_dict(alvo)


def contar_placas_migracoes(migracao_ids):
    """{migracao_id: {"migradas": n, "total": n}} numa consulta só — barra de
    progresso dos cards do Kanban. Mesma regra de recalcular_e_persistir_progresso:
    "Sem rastreador" e "Cancelado" ficam fora; migrada = status "Migrado"."""
    ids = list(migracao_ids)
    if not ids:
        return {}
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(
                MigracaoVeiculo.migracao_id,
                func.count(MigracaoVeiculo.id),
                func.sum(case((MigracaoVeiculo.status == "Migrado", 1), else_=0)),
            )
            .filter(
                MigracaoVeiculo.migracao_id.in_(ids),
                MigracaoVeiculo.status.notin_(list(migracao_status.STATUS_VEICULO_FORA_DA_CONTAGEM)),
            )
            .group_by(MigracaoVeiculo.migracao_id)
            .all()
        )
    return {mid: {"migradas": int(migradas or 0), "total": int(total or 0)} for mid, total, migradas in linhas}


def editar_migracao(migracao_id, campos):
    campos = dict(campos)
    if "senha_acesso_origem" in campos:
        campos["senha_acesso_origem_cifrada"] = criptografia.cifrar(campos.pop("senha_acesso_origem"))
    with obter_sessao() as sessao:
        alvo = sessao.get(Migracao, migracao_id)
        if not alvo:
            return None
        for campo, valor in campos.items():
            setattr(alvo, campo, valor)
        return _migracao_para_dict(alvo)


def snapshot_encerramento(migracao_id):
    """Números da migração congelados no momento do encerramento (finalizar/
    cancelar) — o Histórico mostra isso, não a contagem ao vivo, pra não
    mudar depois. "comunicando" = veículos que já comunicaram pela primeira
    vez na SSX (migracao_confirmada_ssx, marcado pela Verificação de
    comunicação). Cancelado/Sem rastreador ficam fora do total válido, mesma
    regra do progresso (ver _recalcular_e_persistir_progresso_na_sessao)."""
    fora = ["Cancelado", "Sem rastreador"]
    with obter_sessao_leitura() as sessao:
        por_status = dict(
            sessao.query(MigracaoVeiculo.status, func.count())
            .filter(MigracaoVeiculo.migracao_id == migracao_id)
            .group_by(MigracaoVeiculo.status)
            .all()
        )
        comunicando = (
            sessao.query(func.count())
            .filter(
                MigracaoVeiculo.migracao_id == migracao_id,
                MigracaoVeiculo.status.notin_(fora),
                MigracaoVeiculo.migracao_confirmada_ssx.is_(True),
            )
            .scalar()
        ) or 0
        alvo = sessao.get(Migracao, migracao_id)
        percentual = alvo.percentual_migracao if alvo else 0
    total = sum(por_status.values())
    validos = total - sum(por_status.get(s, 0) for s in fora)
    return {
        "total_veiculos": total,
        "veiculos_validos": validos,
        "comunicando": int(comunicando),
        "nao_comunicando": max(validos - int(comunicando), 0),
        "sem_rastreador": por_status.get("Sem rastreador", 0),
        "cancelados": por_status.get("Cancelado", 0),
        "por_status": por_status,
        "percentual_migracao": percentual,
    }


def _encerrar_migracao(migracao_id, status, data_fim, campos):
    with obter_sessao() as sessao:
        alvo = sessao.get(Migracao, migracao_id)
        if not alvo:
            return None
        alvo.status = status
        alvo.data_fim = data_fim
        for campo, valor in campos.items():
            setattr(alvo, campo, valor)
        return _migracao_para_dict(alvo)


def finalizar_migracao(migracao_id, data_fim, resultado="concluida", resumo="", pendencias="",
                       encerrado_por="", snapshot=None):
    return _encerrar_migracao(migracao_id, "concluida", data_fim, {
        "resultado": resultado, "resumo": resumo, "pendencias": pendencias,
        "encerrado_por": encerrado_por, "snapshot_encerramento": snapshot,
    })


def cancelar_migracao(migracao_id, data_fim, motivo, encerrado_por="", snapshot=None):
    return _encerrar_migracao(migracao_id, "cancelada", data_fim, {
        "motivo": motivo, "encerrado_por": encerrado_por, "snapshot_encerramento": snapshot,
    })


def atualizar_link_planilha(migracao_id, link):
    with obter_sessao() as sessao:
        alvo = sessao.get(Migracao, migracao_id)
        if alvo:
            alvo.link_planilha = link


def atualizar_contagens(migracao_id, qtd_clientes=None, qtd_placas=None, percentual_migracao=None):
    with obter_sessao() as sessao:
        alvo = sessao.get(Migracao, migracao_id)
        if not alvo:
            return None
        if qtd_clientes is not None:
            alvo.qtd_clientes = qtd_clientes
        if qtd_placas is not None:
            alvo.qtd_placas = qtd_placas
        if percentual_migracao is not None:
            alvo.percentual_migracao = percentual_migracao
        return _migracao_para_dict(alvo)


def atualizar_percentual(migracao_id, percentual, atualizado_em):
    with obter_sessao() as sessao:
        alvo = sessao.get(Migracao, migracao_id)
        if alvo:
            alvo.percentual_migracao = percentual
            alvo.percentual_atualizado_em = atualizado_em


# --- Veículos ---

def listar_veiculos(migracao_id):
    with obter_sessao_leitura() as sessao:
        veiculos = (
            sessao.query(MigracaoVeiculo)
            .filter(MigracaoVeiculo.migracao_id == migracao_id)
            .order_by(MigracaoVeiculo.cliente, MigracaoVeiculo.veiculo)
            .all()
        )
        return [_veiculo_para_dict(v) for v in veiculos]


# Campo pedido pela tela (ordenação de coluna) -> coluna real do model. Só os
# campos que a tabela da tela deixa clicar pra ordenar (ver
# COLUNAS em frontend/src/telas/migracao/veiculos/dadosVeiculos.ts) entram aqui.
_COLUNAS_ORDENACAO_VEICULOS = {
    "status": MigracaoVeiculo.status,
    "migracao_confirmada_ssx": MigracaoVeiculo.migracao_confirmada_ssx,
    "cliente": MigracaoVeiculo.cliente,
    "veiculo": MigracaoVeiculo.veiculo,
    "equipamento": MigracaoVeiculo.equipamento,
    "id_equipamento": MigracaoVeiculo.id_equipamento,
    "apn": MigracaoVeiculo.apn,
    "ls_apn": MigracaoVeiculo.ls_apn,
    "numero_linha": MigracaoVeiculo.numero_linha,
    "comando": MigracaoVeiculo.comando,
    "ultima_comunicacao": MigracaoVeiculo.ultima_comunicacao,
}


# Colunas de texto com caixa de filtro "contém" própria embaixo do cabeçalho
# (estilo Excel) — ver COLUNAS em frontend/src/telas/migracao/veiculos/dadosVeiculos.ts. Fora daqui: "status" (já tem
# os chips) e "migracao_confirmada_ssx" (booleano, sem texto pra conter).
_COLUNAS_FILTRAVEIS_POR_COLUNA = {
    "cliente": MigracaoVeiculo.cliente,
    "veiculo": MigracaoVeiculo.veiculo,
    "equipamento": MigracaoVeiculo.equipamento,
    "id_equipamento": MigracaoVeiculo.id_equipamento,
    "apn": MigracaoVeiculo.apn,
    "ls_apn": MigracaoVeiculo.ls_apn,
    "numero_linha": MigracaoVeiculo.numero_linha,
    "comando": MigracaoVeiculo.comando,
    "ultima_comunicacao": MigracaoVeiculo.ultima_comunicacao,
}


def listar_veiculos_pagina(
    migracao_id, pagina=0, tamanho=100, busca="", status="", ordenar_por=None, ordem_asc=True, filtros_coluna=None,
):
    """Igual a `listar_veiculos`, mas filtra/ordena/pagina no banco em vez de
    trazer tudo pra memória — essencial pra central grande (ex. Cartracking),
    onde buscar e ordenar a lista inteira no front travava a tela. Devolve
    (itens_da_pagina, total_depois_do_filtro).

    `filtros_coluna` é {campo: texto} (uma caixa de filtro por coluna, estilo
    Excel — ver COLUNAS em frontend/src/telas/migracao/veiculos/dadosVeiculos.ts), combinado em E com `busca` (busca
    geral) e `status` (chip)."""
    with obter_sessao_leitura() as sessao:
        query = sessao.query(MigracaoVeiculo).filter(MigracaoVeiculo.migracao_id == migracao_id)
        if status:
            query = query.filter(MigracaoVeiculo.status == status)
        if busca:
            padrao = f"%{busca}%"
            query = query.filter(
                (MigracaoVeiculo.cliente.ilike(padrao))
                | (MigracaoVeiculo.veiculo.ilike(padrao))
                | (MigracaoVeiculo.equipamento.ilike(padrao))
            )
        for campo, texto in (filtros_coluna or {}).items():
            coluna_filtro = _COLUNAS_FILTRAVEIS_POR_COLUNA.get(campo)
            if coluna_filtro is not None and texto:
                query = query.filter(coluna_filtro.ilike(f"%{texto}%"))
        total = query.count()
        coluna = _COLUNAS_ORDENACAO_VEICULOS.get(ordenar_por, MigracaoVeiculo.cliente)
        query = query.order_by(
            coluna.asc() if ordem_asc else coluna.desc(),
            MigracaoVeiculo.cliente.asc(), MigracaoVeiculo.veiculo.asc(),
        )
        itens = query.offset(pagina * tamanho).limit(tamanho).all()
        return [_veiculo_para_dict(v) for v in itens], total


def calcular_resumo_veiculos(migracao_id):
    """Contagens agregadas (chips de status + "migrado/total" por cliente)
    calculadas no banco — usadas pela tela em vez de somar a lista inteira em
    memória, que é o que ficava lento em central grande."""
    with obter_sessao_leitura() as sessao:
        por_status = dict(
            sessao.query(MigracaoVeiculo.status, func.count())
            .filter(MigracaoVeiculo.migracao_id == migracao_id)
            .group_by(MigracaoVeiculo.status)
            .all()
        )
        linhas_cliente = (
            sessao.query(
                MigracaoVeiculo.cliente,
                func.count(),
                func.sum(case((MigracaoVeiculo.status == "Migrado", 1), else_=0)),
            )
            .filter(
                MigracaoVeiculo.migracao_id == migracao_id,
                MigracaoVeiculo.status.notin_(["Cancelado", "Sem rastreador"]),
            )
            .group_by(MigracaoVeiculo.cliente)
            .all()
        )
    por_cliente = {
        cliente: {"total": total, "migrado": int(migrado or 0)}
        for cliente, total, migrado in linhas_cliente
        if cliente
    }
    return {"por_status": por_status, "total": sum(por_status.values()), "por_cliente": por_cliente}


def atualizar_veiculo(veiculo_id, campos):
    with obter_sessao() as sessao:
        alvo = sessao.get(MigracaoVeiculo, veiculo_id)
        if not alvo:
            return None
        for campo, valor in campos.items():
            setattr(alvo, campo, valor)
        alvo.status = migracao_status.normalizar_status_veiculo(alvo.status, alvo.id_equipamento)
        return _veiculo_para_dict(alvo)


def excluir_veiculo(veiculo_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(MigracaoVeiculo, veiculo_id)
        if not alvo:
            return False
        sessao.delete(alvo)
        return True


CAMPOS_VEICULO_ITEM = [
    "equipamento", "id_equipamento", "apn", "ls_apn", "numero_linha", "comando", "ultima_comunicacao",
]


def salvar_item_veiculo(migracao_id, item):
    """Upsert de 1 veículo por (migracao_id, cliente, veiculo) — substitui o
    hash determinístico do Firestore. `item.get("id")` de um registro
    existente (não "novo-...") permite renomear cliente/veículo preservando
    o `status` já salvo; senão casa pela unique constraint ou cria."""
    cliente = str(item.get("cliente", "")).strip()
    veiculo = str(item.get("veiculo", "")).strip()
    if not cliente or not veiculo:
        return None
    campos = {c: str(item.get(c, "")) for c in CAMPOS_VEICULO_ITEM}
    antigo_id = item.get("id")

    with obter_sessao() as sessao:
        alvo = None
        if antigo_id and not str(antigo_id).startswith("novo-"):
            candidato = sessao.get(MigracaoVeiculo, antigo_id)
            if candidato and candidato.migracao_id == migracao_id:
                alvo = candidato
        if alvo:
            alvo.cliente = cliente
            alvo.veiculo = veiculo
            for campo, valor in campos.items():
                setattr(alvo, campo, valor)
        else:
            existente = sessao.query(MigracaoVeiculo).filter_by(
                migracao_id=migracao_id, cliente=cliente, veiculo=veiculo
            ).first()
            if existente:
                for campo, valor in campos.items():
                    setattr(existente, campo, valor)
                alvo = existente
            else:
                alvo = MigracaoVeiculo(
                    migracao_id=migracao_id, cliente=cliente, veiculo=veiculo,
                    status="Aguardando", **campos,
                )
                sessao.add(alvo)
        alvo.status = migracao_status.normalizar_status_veiculo(alvo.status, alvo.id_equipamento)
        sessao.flush()
        return _veiculo_para_dict(alvo)


def importar_veiculos_planilha(migracao_id, veiculos):
    """Upsert em massa — diferente de salvar_item_veiculo, o `status` SEMPRE
    vem da planilha (nunca preserva o anterior), já que é lá que o time
    marca Aguardando/Enviar/Enviado/Migrado.

    Carrega TODOS os veículos já cadastrados dessa migração numa única
    consulta (em vez de 1 SELECT por linha da planilha dentro do loop, que
    em frota grande virava centenas/milhares de ida-e-volta ao banco) e
    decide em memória o que é update e o que é insert."""
    with obter_sessao() as sessao:
        existentes = {
            (v.cliente, v.veiculo): v
            for v in sessao.query(MigracaoVeiculo).filter(MigracaoVeiculo.migracao_id == migracao_id).all()
        }
        for v in veiculos:
            cliente, veiculo = v["cliente"], v["veiculo"]
            campos = {c: str(v.get(c, "")) for c in CAMPOS_VEICULO_ITEM}
            campos["status"] = migracao_status.normalizar_status_veiculo(
                v.get("status", "Aguardando"),
                campos.get("id_equipamento"),
            )
            existente = existentes.get((cliente, veiculo))
            if existente:
                for campo, valor in campos.items():
                    setattr(existente, campo, valor)
            else:
                novo = MigracaoVeiculo(migracao_id=migracao_id, cliente=cliente, veiculo=veiculo, **campos)
                sessao.add(novo)
                existentes[(cliente, veiculo)] = novo


def calcular_resumo_modelos_local(migracao_id):
    """Mesmo formato de `planilha_migracao.ler_resumo_modelos_planilha_migracao`
    (lista de dicts modelo/percentual/aguardando/enviar/enviado/comunicou/total
    + uma linha "Total"), mas calculado em cima de `migracao_veiculos` —
    pedido do usuário pra não depender mais da planilha do Google, já que a
    tabela agora é alimentada pela própria API da SSX. "Migrado" é a coluna
    que conta como "Comunicou" (não existe um status literal "Comunicou" no
    banco, ver STATUS_VEICULO_VALIDOS em app.py)."""
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(MigracaoVeiculo.equipamento, MigracaoVeiculo.status)
            .filter(MigracaoVeiculo.migracao_id == migracao_id)
            .all()
        )

    return migracao_status.calcular_resumo_modelos(linhas)


def recalcular_e_persistir_progresso(migracao_id):
    """Normaliza status e atualiza contagens/progresso, sem incluir cancelados
    nem veículos sem rastreador."""
    with obter_sessao() as sessao:
        return _recalcular_e_persistir_progresso_na_sessao(sessao, migracao_id)


def _sem_id_equipamento(coluna):
    return or_(coluna.is_(None), coluna == "")


def _recalcular_e_persistir_progresso_na_sessao(sessao, migracao_id):
    """Normaliza status/confirmação em 3 UPDATEs em massa (só nas linhas que
    realmente precisam mudar — a imensa maioria já chega normalizada de quem
    grava, ver atualizar_veiculo/_aplicar_sincronizacao_ssx_na_sessao/
    aplicar_status_comunicacao_ssx) e calcula as contagens com agregação SQL.

    Antes carregava TODO veículo da migração pra um objeto Python e reatribuía
    status/confirmação um por um — mesmo sem mudar nada, cada linha entrava no
    UPDATE do commit. Isso roda a cada edição de UM campo de UM veículo (ver
    chamadas em app.py), então numa central grande (ex. Cartracking, milhares
    de linhas) toda edição disparava milhares de UPDATEs individuais — a causa
    real da demora/erro de timeout no painel de Migração em produção."""
    base = sessao.query(MigracaoVeiculo).filter(MigracaoVeiculo.migracao_id == migracao_id)

    # normalizar_status_veiculo: sem id_equipamento -> "Sem rastreador"
    # (Cancelado nunca muda); com id_equipamento, "Sem rastreador" -> "Aguardando".
    base.filter(
        MigracaoVeiculo.status.notin_(["Cancelado", "Sem rastreador"]),
        _sem_id_equipamento(MigracaoVeiculo.id_equipamento),
    ).update({"status": "Sem rastreador"}, synchronize_session=False)
    base.filter(
        MigracaoVeiculo.status == "Sem rastreador",
        MigracaoVeiculo.id_equipamento.isnot(None),
        MigracaoVeiculo.id_equipamento != "",
    ).update({"status": "Aguardando"}, synchronize_session=False)

    # normalizar_confirmacao_sem_rastreador: sem id_equipamento, a confirmação
    # não pode se sustentar — limpa; com id_equipamento, nunca é tocada aqui.
    base.filter(
        MigracaoVeiculo.migracao_confirmada_ssx.is_(True),
        _sem_id_equipamento(MigracaoVeiculo.id_equipamento),
    ).update({"migracao_confirmada_ssx": False, "migracao_confirmada_em": None}, synchronize_session=False)

    incluidos = base.filter(MigracaoVeiculo.status.notin_(["Cancelado", "Sem rastreador"]))
    total = incluidos.count()
    qtd_clientes = incluidos.with_entities(func.count(func.distinct(MigracaoVeiculo.cliente))).scalar() or 0
    qtd_placas = incluidos.with_entities(func.count(func.distinct(MigracaoVeiculo.veiculo))).scalar() or 0
    migrados = incluidos.filter(MigracaoVeiculo.status == "Migrado").count()
    percentual = round(100 * migrados / total) if total else 0

    migracao = sessao.get(Migracao, migracao_id)
    if migracao:
        migracao.qtd_clientes = qtd_clientes
        migracao.qtd_placas = qtd_placas
        migracao.percentual_migracao = percentual
    return {
        "qtd_clientes": qtd_clientes,
        "qtd_placas": qtd_placas,
        "percentual_migracao": percentual,
    }


def aplicar_status_comunicacao_ssx(resultados):
    """`migracao_confirmada_ssx`/`migracao_confirmada_em` são o marco (evento
    único — "já comunicou pela primeira vez") e só são gravados na PRIMEIRA
    vez que um veículo é confirmado; continuam gravados se a consulta futura
    não encontrar o equipamento, mas são limpos pela normalização quando o
    próprio ID do rastreador está vazio.

    Já `status = "Migrado"` (valor válido equivalente a "Comunicou" da
    planilha, ver STATUS_VEICULO_VALIDOS em app.py) é aplicado em TODO
    veículo confirmado nesta chamada, mesmo quem já estava confirmado de
    antes — toda vez que "Verificar comunicação" roda, não só na primeira
    confirmação (pedido explícito do usuário: sem isso, quem confirmou numa
    rodada anterior nunca teria o status corrigido/reafirmado depois)."""
    ids_confirmados = [veiculo_id for veiculo_id, r in resultados.items() if r.get("confirma_migracao")]
    if not ids_confirmados:
        return 0
    with obter_sessao() as sessao:
        confirmados = (
            sessao.query(MigracaoVeiculo).filter(MigracaoVeiculo.id.in_(ids_confirmados)).all()
        )
        agora = time.strftime("%Y-%m-%d %H:%M:%S")
        novos = 0
        for veiculo in confirmados:
            veiculo.status = migracao_status.normalizar_status_veiculo(veiculo.status, veiculo.id_equipamento)
            if not migracao_status.veiculo_conta_na_migracao(veiculo.status):
                continue
            (
                veiculo.migracao_confirmada_ssx,
                veiculo.migracao_confirmada_em,
            ) = migracao_status.normalizar_confirmacao_sem_rastreador(
                veiculo.migracao_confirmada_ssx,
                veiculo.migracao_confirmada_em,
                veiculo.id_equipamento,
            )
            if not veiculo.migracao_confirmada_ssx:
                veiculo.migracao_confirmada_ssx = True
                veiculo.migracao_confirmada_em = agora
                novos += 1
            veiculo.status = "Migrado"
        return novos


# --- Modelos de comando (catálogo local por migração) ---

def listar_modelos(migracao_id):
    with obter_sessao_leitura() as sessao:
        modelos = sessao.query(MigracaoModeloComando).filter(MigracaoModeloComando.migracao_id == migracao_id).all()
        lista = [_modelo_para_dict(m) for m in modelos]
    lista.sort(key=lambda m: (m.get("modelo") or "").lower())
    return lista


def salvar_modelo(migracao_id, modelo_id, dados):
    """modelo_id=None cria; senão edita. Reaplica o comando resolvido nos
    veículos já cadastrados cujo "equipamento" bate (case-insensitive) com o
    modelo. Retorna (dados, veiculos_atualizados), ou None se modelo_id
    informado não existir nessa migração."""
    with obter_sessao() as sessao:
        if modelo_id:
            alvo = sessao.get(MigracaoModeloComando, modelo_id)
            if not alvo or alvo.migracao_id != migracao_id:
                return None
            alvo.modelo = dados["modelo"]
            alvo.porta = dados["porta"]
            alvo.comando_template = dados["comando_template"]
        else:
            alvo = MigracaoModeloComando(migracao_id=migracao_id, **dados)
            sessao.add(alvo)
            sessao.flush()

        comando_resolvido = (dados["comando_template"] or "").replace("{porta}", dados["porta"] or "")
        modelo_norm = dados["modelo"].strip().lower()
        atualizados = (
            sessao.query(MigracaoVeiculo)
            .filter(
                MigracaoVeiculo.migracao_id == migracao_id,
                func.lower(MigracaoVeiculo.equipamento) == modelo_norm,
            )
            .update({"comando": comando_resolvido}, synchronize_session=False)
        )
        return _modelo_para_dict(alvo), atualizados


def excluir_modelo(modelo_id):
    with obter_sessao() as sessao:
        alvo = sessao.get(MigracaoModeloComando, modelo_id)
        if not alvo:
            return False
        sessao.delete(alvo)
        return True


# --- Contagens agregadas (Dashboard) ---

def _contar_por_coluna(coluna, valores, padrao):
    # 1 SELECT só: `coluna` nunca é NULL (sempre tem default no model), então
    # o total é a soma dos grupos — não precisa de uma 2ª consulta repetindo
    # a mesma contagem só pra pegar o agregado total. Migração de cliente
    # cancelado (churn) não conta nos dashboards (2026-12-05).
    with obter_sessao_leitura() as sessao:
        linhas = dict(
            sessao.query(coluna, func.count(coluna))
            .filter(filtros_sql.cliente_ativo(Migracao.cliente_id))
            .group_by(coluna).all()
        )
    total = sum(linhas.values())
    contagem = {v: linhas.get(v, 0) for v in valores}
    contagem[padrao] = contagem.get(padrao, 0) + sum(c for v, c in linhas.items() if v not in valores)
    return contagem, total


def contar_por_etapa(valores, padrao):
    return _contar_por_coluna(Migracao.etapa, valores, padrao)


def contar_por_status(valores, padrao):
    return _contar_por_coluna(Migracao.status, valores, padrao)


def contar_veiculos_por_status(valores, padrao):
    with obter_sessao_leitura() as sessao:
        linhas = (
            sessao.query(MigracaoVeiculo.status, MigracaoVeiculo.id_equipamento, func.count(MigracaoVeiculo.id))
            .group_by(MigracaoVeiculo.status, MigracaoVeiculo.id_equipamento)
            .all()
        )
    contagem = {valor: 0 for valor in valores}
    total = 0
    for status, id_equipamento, quantidade in linhas:
        status = migracao_status.normalizar_status_veiculo(status, id_equipamento)
        if not migracao_status.veiculo_conta_na_migracao(status):
            continue
        contagem[status if status in contagem else padrao] += quantidade
        total += quantidade
    return contagem, total
