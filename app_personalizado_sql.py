"""App Personalizado (2026-12-08): regras do kanban de apps e importação
única do export CSV do sistema antigo (que esta tela substitui).

Importação:
- `ler_csv` valida linha a linha e separa ERROS (impedem a importação: tipo
  errado, etapa/plataforma desconhecida, id repetido) de AVISOS (dado
  estranho mas válido, gravado como veio).
- `preparar` traduz as etapas do sistema antigo (ETAPA_DA_ORIGEM) e aplica a
  regra do card único: antes de "Em desenvolvimento" o cliente tem UM card,
  então o card android ('platform-split') de quem ainda está lá é descartado
  e o card original perde a plataforma.
- `importar` faz upsert pelo id e liga cada card a um cliente do cadastro
  pelo nome (sem acento/maiúscula/espaços extras). Nome sem cliente ou com
  mais de um fica sem ligação (listado). Ligação já feita não é desfeita.
"""
import csv
import re
import unicodedata
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select

import cliente_eventos_sql
import db_sql
from models import AppKanbanCard, AppKanbanDados, AppKanbanMovimento, Cliente, ClienteEvento

# Colunas do kanban, na ordem -> rótulo.
ETAPAS = {
    "formulario": "Formulário respondido",
    "pronto_desenvolvimento": "Pronto para desenvolvimento",
    "em_desenvolvimento": "Em desenvolvimento",
    "em_revisao": "Em revisão",
    "recusado_loja": "Recusado pela loja",
    "app_entregue": "App entregue",
}
# Até aqui o cliente tem card único; daqui em diante, um por plataforma.
ETAPAS_CARD_UNICO = ("formulario", "pronto_desenvolvimento")
# Etapa do sistema antigo -> etapa daqui. "Em revisão" não existia lá.
ETAPA_DA_ORIGEM = {
    "formulario": "formulario",
    "revisao_dados": "pronto_desenvolvimento",
    "desenvolvimento": "em_desenvolvimento",
    "teste_liberacao": "recusado_loja",
    "app_entregue": "app_entregue",
}
PLATAFORMAS = ("ios", "android")
CRIADORES = ("system", "platform-split")

# Cabeçalho do export, na ordem, -> coluna em app_kanban_cards.
COLUNAS = {
    "id": "id",
    "companyName": "company_name",
    "csm": "csm",
    "comercial": "comercial",
    "startDate": "start_date",
    "stage": "stage",
    "order": "order_index",
    "priority": "priority",
    "refusalReason": "refusal_reason",
    "createdBy": "created_by",
    "createdAt": "created_at",
    "updatedAt": "updated_at",
    "deliveredAt": "delivered_at",
    "iosRejected": "ios_rejected",
    "androidRejected": "android_rejected",
    "iosStoreUrl": "ios_store_url",
    "androidStoreUrl": "android_store_url",
    "keyTurned": "key_turned",
    "keyTurnedAt": "key_turned_at",
    "platform": "platform",
    "platformGroupId": "platform_group_id",
    "storeRejected": "store_rejected",
    "storePublished": "store_published",
    "storeUrl": "store_url",
    "stageEnteredAt": "stage_entered_at",
    "pendingComment": "pending_comment",
    "storePublishedAt": "store_published_at",
}

_INTEIROS = ("id", "order_index", "priority")
_INTEIROS_OPCIONAIS = ("platform_group_id",)
_BOOLEANOS = ("ios_rejected", "android_rejected", "key_turned", "store_rejected", "store_published")
_DATAS = ("start_date", "created_at", "updated_at", "delivered_at", "key_turned_at",
          "stage_entered_at", "store_published_at")
_FORMATO_DATA = "%Y-%m-%d %H:%M:%S"


def normalizar_nome(nome):
    sem_acento = unicodedata.normalize("NFKD", str(nome or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", sem_acento).strip().lower()


# --- Leitura e validação do CSV -------------------------------------------

def _converter_linha(bruta):
    """Linha do CSV (cabeçalho da origem) -> (dict pronto pro model, erros).
    `stage` continua com o código da origem; quem traduz é `preparar`."""
    card, erros = {}, []
    for origem, coluna in COLUNAS.items():
        valor = (bruta.get(origem) or "").strip()
        if coluna in _INTEIROS or coluna in _INTEIROS_OPCIONAIS:
            if not valor and coluna in _INTEIROS_OPCIONAIS:
                card[coluna] = None
                continue
            try:
                card[coluna] = int(valor)
            except ValueError:
                erros.append(f"{origem}: número inválido {valor!r}")
        elif coluna in _BOOLEANOS:
            if valor not in ("0", "1"):
                erros.append(f"{origem}: esperado 0 ou 1, veio {valor!r}")
            card[coluna] = valor == "1"
        elif coluna in _DATAS:
            if not valor:
                card[coluna] = None
                continue
            try:
                card[coluna] = datetime.strptime(valor, _FORMATO_DATA)
            except ValueError:
                erros.append(f"{origem}: data inválida {valor!r}")
        else:
            card[coluna] = valor or None

    if not card.get("company_name"):
        erros.append("companyName vazio")
    if card.get("stage") not in ETAPA_DA_ORIGEM:
        erros.append(f"stage desconhecida {card.get('stage')!r}")
    if card.get("platform") not in (None, *PLATAFORMAS):
        erros.append(f"platform desconhecida {card.get('platform')!r}")
    return card, erros


def _avisos_do_card(card, ids):
    avisos = []
    if card["created_by"] not in CRIADORES:
        avisos.append(f"createdBy incomum {card['created_by']!r}")
    if card["platform_group_id"] is not None and card["platform_group_id"] not in ids:
        avisos.append(f"platformGroupId {card['platform_group_id']} não está no arquivo")
    if card["platform"] and card["platform_group_id"] is None:
        avisos.append("tem plataforma mas não tem platformGroupId")
    if card["store_published"] and not card["store_url"]:
        avisos.append("storePublished=1 mas sem storeUrl")
    for campo in ("store_url", "ios_store_url", "android_store_url"):
        if card[campo] and " " in card[campo]:
            avisos.append(f"{campo} com mais de uma URL")
    return avisos


def ler_csv(caminho):
    """Lê e valida o export. Devolve {cards, erros, avisos}; `erros` e
    `avisos` são listas de (linha_do_arquivo, id, mensagem)."""
    with open(caminho, encoding="utf-8-sig", newline="") as f:
        leitor = csv.DictReader(f)
        cabecalho = leitor.fieldnames or []
        if cabecalho != list(COLUNAS):
            faltando = [c for c in COLUNAS if c not in cabecalho]
            sobrando = [c for c in cabecalho if c not in COLUNAS]
            raise ValueError(f"Cabeçalho diferente do esperado. Faltando: {faltando}. Sobrando: {sobrando}.")
        linhas = list(enumerate(leitor, start=2))

    cards, erros, avisos, vistos = [], [], [], set()
    for numero, bruta in linhas:
        card, erros_linha = _converter_linha(bruta)
        ident = card.get("id")
        if ident in vistos:
            erros_linha.append("id repetido no arquivo")
        vistos.add(ident)
        erros.extend((numero, ident, e) for e in erros_linha)
        if not erros_linha:
            cards.append((numero, card))

    ids = {card["id"] for _, card in cards}
    for numero, card in cards:
        avisos.extend((numero, card["id"], a) for a in _avisos_do_card(card, ids))
    return {"cards": [c for _, c in cards], "erros": erros, "avisos": avisos}


# --- Regras do kanban na importação ----------------------------------------

def preparar(cards):
    """Traduz as etapas e aplica o card único antes de "Em desenvolvimento".
    Devolve (cards prontos, cards android descartados por junção)."""
    prontos, juntados = [], []
    for original in cards:
        card = dict(original, stage=ETAPA_DA_ORIGEM[original["stage"]])
        if card["platform_group_id"] is None:
            card["platform_group_id"] = card["id"]
        if card["stage"] in ETAPAS_CARD_UNICO:
            if card["id"] != card["platform_group_id"]:
                juntados.append(card)
                continue
            card["platform"] = None
        prontos.append(card)
    return prontos, juntados


def _ligar_clientes(sessao, cards):
    """Preenche cliente_id pelo nome. -> (nao_casados, ambiguos), por nome."""
    por_nome = {}
    for cid, nome in sessao.execute(select(Cliente.id, Cliente.cliente)):
        por_nome.setdefault(normalizar_nome(nome), []).append(cid)
    nao_casados, ambiguos = set(), set()
    for card in cards:
        ids = por_nome.get(normalizar_nome(card["company_name"]), [])
        card["cliente_id"] = ids[0] if len(ids) == 1 else None
        if not ids:
            nao_casados.add(card["company_name"])
        elif len(ids) > 1:
            ambiguos.add(card["company_name"])
    return sorted(nao_casados, key=str.lower), sorted(ambiguos, key=str.lower)


def importar(cards, aplicar=False):
    """Upsert pelo id (cards já passados por `preparar`). Ligação com cliente
    que já existe no banco é mantida. Com aplicar=False só conta o que faria.
    -> {criados, atualizados, ligados, nao_casados: [nomes], ambiguos: [nomes]}"""
    ids = [c["id"] for c in cards]
    with db_sql.obter_sessao() as sessao:
        existentes = dict(sessao.execute(
            select(AppKanbanCard.id, AppKanbanCard.cliente_id).where(AppKanbanCard.id.in_(ids))).all())
        nao_casados, ambiguos = _ligar_clientes(sessao, cards)
        for card in cards:
            if existentes.get(card["id"]):
                card["cliente_id"] = existentes[card["id"]]
        if aplicar:
            for card in cards:
                sessao.merge(AppKanbanCard(**card))
        else:
            sessao.rollback()
    return {
        "criados": len(set(ids) - set(existentes)),
        "atualizados": len(existentes),
        "ligados": sum(1 for c in cards if c["cliente_id"]),
        "nao_casados": nao_casados,
        "ambiguos": ambiguos,
    }


def contar_por(coluna=None):
    """Total de cards no banco, ou {valor: quantidade} agrupado por `coluna`."""
    with db_sql.obter_sessao_leitura() as sessao:
        if coluna is None:
            return sessao.scalar(select(func.count()).select_from(AppKanbanCard))
        campo = getattr(AppKanbanCard, coluna)
        return dict(sessao.execute(select(campo, func.count()).group_by(campo)).all())


# --- Kanban (tela) ----------------------------------------------------------

FUSO_BR = ZoneInfo("America/Sao_Paulo")
ETAPA_PRIORIDADE = "em_desenvolvimento"
# Itens do checklist "Dados" que contam no "x/6" (e entram nas pendências).
CHECKLIST = {
    "nome_app": "Nome do aplicativo",
    "logomarca": "Logomarca",
    "descricao_curta": "Descrição curta",
    "descricao_longa": "Descrição longa",
    "site_online": "Site online",
    "politica_privacidade": "Política de privacidade",
}
# Campos que o "Editar" e os controles do card podem mudar.
CAMPOS_EDITAVEIS = ("csm", "comercial", "start_date", "cliente_id", "pending_comment", "refusal_reason",
                    "key_turned", "store_published", "store_url", "store_rejected")


class AppErro(Exception):
    def __init__(self, mensagem, status=400):
        super().__init__(mensagem)
        self.status = status


def agora_br():
    """Agora em Brasília, sem fuso (as datas da tabela não guardam fuso)."""
    return datetime.now(FUSO_BR).replace(tzinfo=None, microsecond=0)


def _iso(valor):
    return valor.isoformat() if valor else None


def card_dict(card, cliente=None):
    return {
        "id": card.id,
        "grupo_id": card.platform_group_id,
        "cliente_id": card.cliente_id,
        "idcentral": cliente.idcentral if cliente else None,
        "cliente_cadastro": cliente.cliente if cliente else None,
        "empresa": card.company_name,
        "csm": card.csm or "",
        "comercial": card.comercial or "",
        "start_date": _iso(card.start_date),
        "stage": card.stage,
        "plataforma": card.platform,
        "prioridade": card.priority or 0,
        "motivo_recusa": card.refusal_reason or "",
        "comentario": card.pending_comment or "",
        "chave_virada": card.key_turned,
        "chave_virada_em": _iso(card.key_turned_at),
        "publicado": card.store_published,
        "publicado_em": _iso(card.store_published_at),
        "url_loja": card.store_url or "",
        "recusado_loja": card.store_rejected,
        "entregue_em": _iso(card.delivered_at),
        "etapa_desde": _iso(card.stage_entered_at),
        "criado_em": _iso(card.created_at),
        "atualizado_em": _iso(card.updated_at),
    }


def dados_dict(dados, grupo_id):
    itens = {campo: bool(getattr(dados, campo, False)) if dados else False for campo in CHECKLIST}
    return {
        "grupo_id": grupo_id,
        **itens,
        "loja_propria": bool(dados.loja_propria) if dados else False,
        "nome_app_loja": dados.nome_app_loja if dados else "",
        "qual_loja": dados.qual_loja if dados else "",
        "concluidos": sum(itens.values()),
        "total": len(CHECKLIST),
        "faltando": [rotulo for campo, rotulo in CHECKLIST.items() if not itens[campo]],
    }


def listar():
    """Tudo que a tela precisa de uma vez (são dezenas de cards):
    {cards, dados: {grupo_id: checklist}, etapas, comerciais, csms}."""
    with db_sql.obter_sessao_leitura() as s:
        linhas = s.execute(
            select(AppKanbanCard, Cliente).outerjoin(Cliente, Cliente.id == AppKanbanCard.cliente_id)
            .order_by(AppKanbanCard.priority, AppKanbanCard.start_date, AppKanbanCard.company_name)
        ).all()
        cards = [card_dict(c, cli) for c, cli in linhas]
        grupos = {c["grupo_id"] for c in cards}
        salvos = {d.grupo_id: d for d in s.scalars(select(AppKanbanDados))}
    return {
        "cards": cards,
        "dados": {str(g): dados_dict(salvos.get(g), g) for g in grupos},
        "etapas": [{"codigo": k, "rotulo": v} for k, v in ETAPAS.items()],
        "comerciais": sorted({c["comercial"] for c in cards if c["comercial"] and c["comercial"] != "-"},
                             key=normalizar_nome),
        "csms": sorted({c["csm"] for c in cards if c["csm"] and c["csm"] != "-"}, key=normalizar_nome),
    }


def clientes_do_cadastro():
    """Empresas pra escolher no "Adicionar Empresa" e no "Editar" (ligar)."""
    with db_sql.obter_sessao_leitura() as s:
        linhas = s.execute(select(Cliente.id, Cliente.cliente, Cliente.idcentral, Cliente.csm_nome,
                                  Cliente.vendedor_nome))
        return sorted(({"id": i, "nome": n, "idcentral": ic, "csm": csm or "", "comercial": vend or ""}
                       for i, n, ic, csm, vend in linhas), key=lambda c: normalizar_nome(c["nome"]))


def _card_ou_404(s, card_id):
    card = s.get(AppKanbanCard, card_id)
    if card is None:
        raise AppErro("Card não encontrado.", 404)
    return card


def _do_grupo(s, grupo_id):
    return list(s.scalars(select(AppKanbanCard).where(AppKanbanCard.platform_group_id == grupo_id)
                          .order_by(AppKanbanCard.id)))


def _registrar_movimento(s, grupo_id, plataforma, de, para, usuario_id, usuario_nome):
    s.add(AppKanbanMovimento(grupo_id=grupo_id, plataforma=plataforma, de_stage=de, para_stage=para,
                             usuario_id=usuario_id or None, usuario_nome=usuario_nome or ""))


# --- Timeline do cliente (Ficha) ----------------------------------------------
# Toda movimentação de card LIGADO a um cliente do cadastro vira acontecimento
# na Timeline da Ficha (cliente_eventos), setor CS — mesmo caminho dos
# Projetos. Card sem cliente_id não tem onde registrar (fica só no "Info").
SETOR_TIMELINE = "CS"
ORIGEM_TIMELINE = "app_personalizado"
PREFIXO_TIMELINE = "App Personalizado"
# Tag própria (rosa choque), definida em EVENTO_TAGS (rotas/clientes.py e
# frontend/src/telas/ficha/historicoDados.ts).
TAG_TIMELINE = "App Personalizado"


def _sufixo_plataforma(card):
    rotulo = {"ios": "iOS", "android": "Android"}.get(card.platform or "")
    return f" ({rotulo})" if rotulo else ""


def _evento_timeline(s, card, titulo, usuario_nome, descricao=""):
    """Adiciona o acontecimento na mesma transação. -> cliente_id (pra
    recalcular a "última ação" depois do commit) ou None."""
    if not card.cliente_id:
        return None
    s.add(ClienteEvento(
        cliente_id=card.cliente_id, setor=SETOR_TIMELINE, titulo=f"{PREFIXO_TIMELINE}: {titulo}",
        descricao=descricao or "", data=agora_br().strftime("%Y-%m-%d"), responsavel=usuario_nome or "",
        tag=TAG_TIMELINE, origem_tipo=ORIGEM_TIMELINE, origem_id=str(card.platform_group_id),
    ))
    return card.cliente_id


def _recalcular_ultima_acao(cliente_ids):
    for cid in {c for c in cliente_ids if c}:
        cliente_eventos_sql.recalcular_ultima_acao(cid)


def _recompactar_prioridades(s):
    """Prioridade é por cliente (grupo) e vai de 1 a N clientes em Em
    desenvolvimento. Mantém a ordem de quem já tinha número; quem não tinha
    fica sem (0). Cards fora da etapa ficam com 0."""
    s.flush()
    for card in s.scalars(select(AppKanbanCard).where(AppKanbanCard.stage != ETAPA_PRIORIDADE,
                                                      AppKanbanCard.priority != 0)):
        card.priority = 0
    na_etapa = list(s.scalars(select(AppKanbanCard).where(AppKanbanCard.stage == ETAPA_PRIORIDADE)))
    por_grupo = {}
    for card in na_etapa:
        por_grupo[card.platform_group_id] = max(por_grupo.get(card.platform_group_id, 0), card.priority or 0)
    com_numero = sorted((p, g) for g, p in por_grupo.items() if p > 0)
    novo = {g: i for i, (_, g) in enumerate(com_numero, start=1)}
    for card in na_etapa:
        card.priority = novo.get(card.platform_group_id, 0)


def criar(cliente_id, usuario_id, usuario_nome, csm=None, comercial=None, start_date=None):
    """"Adicionar Empresa": card único em Formulário respondido, a partir de
    um cliente do cadastro."""
    with db_sql.obter_sessao() as s:
        cliente = s.get(Cliente, cliente_id)
        if cliente is None:
            raise AppErro("Cliente não encontrado no cadastro.", 404)
        agora = agora_br()
        card = AppKanbanCard(
            cliente_id=cliente.id, company_name=cliente.cliente,
            csm=(csm if csm is not None else cliente.csm_nome) or None,
            comercial=(comercial if comercial is not None else cliente.vendedor_nome) or None,
            start_date=start_date or agora.replace(hour=0, minute=0, second=0),
            stage="formulario", created_by=usuario_nome or "app", created_at=agora, updated_at=agora,
            stage_entered_at=agora,
        )
        s.add(card)
        s.flush()
        card.platform_group_id = card.id
        _registrar_movimento(s, card.id, None, None, "formulario", usuario_id, usuario_nome)
        afetado = _evento_timeline(s, card, f"entrou no kanban em {ETAPAS['formulario']}", usuario_nome)
        resultado = card_dict(card, cliente)
    _recalcular_ultima_acao([afetado])
    return resultado


def _converter_edicao(campo, valor):
    if campo in ("key_turned", "store_published", "store_rejected"):
        return bool(valor)
    if campo == "start_date":
        if not valor:
            return None
        try:
            return datetime.fromisoformat(str(valor)[:19])
        except ValueError:
            raise AppErro("Data de início inválida.")
    if campo == "cliente_id":
        return int(valor) if valor not in (None, "") else None
    return (str(valor).strip() or None) if valor is not None else None


def editar(card_id, mudancas, usuario_nome=""):
    """Muda campos do card (só os de CAMPOS_EDITAVEIS). CSM, comercial, data
    de início e cliente são do cliente no kanban: valem pros dois cards do
    grupo. Chave virada / publicado gravam quando aconteceu. Chave virada,
    publicado, recusa e ligação com cliente vão pra Timeline da Ficha."""
    invalidos = set(mudancas) - set(CAMPOS_EDITAVEIS)
    if invalidos:
        raise AppErro(f"Campo não editável: {', '.join(sorted(invalidos))}.")
    afetados = []
    with db_sql.obter_sessao() as s:
        card = _card_ou_404(s, card_id)
        valores = {campo: _converter_edicao(campo, v) for campo, v in mudancas.items()}
        if valores.get("cliente_id") and s.get(Cliente, valores["cliente_id"]) is None:
            raise AppErro("Cliente não encontrado no cadastro.", 404)
        agora = agora_br()
        do_grupo = ("csm", "comercial", "start_date", "cliente_id")
        alvos_grupo = _do_grupo(s, card.platform_group_id)
        # Estado de antes, pra só registrar na Timeline o que mudou de fato.
        antes = {"key_turned": card.key_turned, "store_published": card.store_published,
                 "store_rejected": card.store_rejected, "cliente_id": card.cliente_id}
        for campo, valor in valores.items():
            for alvo in (alvos_grupo if campo in do_grupo else [card]):
                if campo == "key_turned" and valor and not alvo.key_turned:
                    alvo.key_turned_at = agora
                if campo == "store_published" and valor and not alvo.store_published:
                    alvo.store_published_at = agora
                if campo == "cliente_id" and valor:
                    alvo.company_name = s.get(Cliente, valor).cliente
                setattr(alvo, campo, valor)
                alvo.updated_at = agora
        s.flush()

        plat = _sufixo_plataforma(card)
        if "cliente_id" in valores and valores["cliente_id"] and valores["cliente_id"] != antes["cliente_id"]:
            etapas = ", ".join(sorted({ETAPAS.get(c.stage, c.stage) for c in alvos_grupo}))
            afetados.append(_evento_timeline(s, card, "card ligado a este cliente", usuario_nome,
                                             f"Etapa atual: {etapas}"))
        if "key_turned" in valores and valores["key_turned"] != antes["key_turned"]:
            titulo = "chave virada" if valores["key_turned"] else "chave virada desmarcada"
            afetados.append(_evento_timeline(s, card, titulo + plat, usuario_nome))
        if "store_published" in valores and valores["store_published"] != antes["store_published"]:
            titulo = "publicado na loja" if valores["store_published"] else "publicação na loja desmarcada"
            afetados.append(_evento_timeline(s, card, titulo + plat, usuario_nome, card.store_url or ""))
        if valores.get("store_rejected") and not antes["store_rejected"]:
            afetados.append(_evento_timeline(s, card, "recusado pela loja" + plat, usuario_nome,
                                             card.refusal_reason or ""))
        cliente = s.get(Cliente, card.cliente_id) if card.cliente_id else None
        resultado = [card_dict(c, cliente) for c in _do_grupo(s, card.platform_group_id)]
    _recalcular_ultima_acao(afetados)
    return resultado


def mover(card_id, para, usuario_id, usuario_nome):
    """Move pra outra coluna (livre). Card único entrando numa etapa de
    plataforma vira dois (ios + android); card dividido voltando pra etapa de
    card único junta (fica o card original, o outro é apagado). Entre etapas
    do mesmo tipo, só o card movido muda. -> cards do grupo depois."""
    if para not in ETAPAS:
        raise AppErro("Etapa desconhecida.")
    with db_sql.obter_sessao() as s:
        card = _card_ou_404(s, card_id)
        grupo = _do_grupo(s, card.platform_group_id)
        agora = agora_br()
        de = card.stage
        if de == para:
            raise AppErro("O card já está nessa coluna.")

        def entrar(alvo):
            alvo.stage = para
            alvo.stage_entered_at = agora
            alvo.updated_at = agora
            if para == "app_entregue" and not alvo.delivered_at:
                alvo.delivered_at = agora

        indo_para_unico = para in ETAPAS_CARD_UNICO
        caminho = f"{ETAPAS[de]} → {ETAPAS[para]}"
        if indo_para_unico and len(grupo) > 1:
            # Junta: fica o card original do grupo, sem plataforma.
            fica = next((c for c in grupo if c.id == card.platform_group_id), grupo[0])
            for outro in grupo:
                if outro is not fica:
                    s.delete(outro)
            fica.platform = None
            entrar(fica)
            _registrar_movimento(s, fica.platform_group_id, None, de, para, usuario_id, usuario_nome)
            afetado = _evento_timeline(s, fica, f"{caminho} (cards iOS e Android juntados)", usuario_nome)
        elif not indo_para_unico and card.platform is None:
            # Divide: o card vira iOS e nasce o Android, na mesma etapa.
            card.platform = "ios"
            entrar(card)
            android = AppKanbanCard(
                cliente_id=card.cliente_id, company_name=card.company_name, csm=card.csm,
                comercial=card.comercial, start_date=card.start_date, stage=para, platform="android",
                platform_group_id=card.platform_group_id, created_by="platform-split",
                created_at=agora, updated_at=agora, stage_entered_at=agora,
                delivered_at=agora if para == "app_entregue" else None,
            )
            s.add(android)
            _registrar_movimento(s, card.platform_group_id, None, de, para, usuario_id, usuario_nome)
            afetado = _evento_timeline(s, card, f"{caminho} (dividido em iOS e Android)", usuario_nome)
        else:
            entrar(card)
            _registrar_movimento(s, card.platform_group_id, card.platform, de, para, usuario_id, usuario_nome)
            afetado = _evento_timeline(s, card, caminho + _sufixo_plataforma(card), usuario_nome)
        _recompactar_prioridades(s)
        s.flush()
        cliente = s.get(Cliente, card.cliente_id) if card.cliente_id else None
        resultado = [card_dict(c, cliente) for c in _do_grupo(s, card.platform_group_id)]
    _recalcular_ultima_acao([afetado])
    return resultado


def definir_prioridade(grupo_id, prioridade):
    """Prioridade do cliente em Em desenvolvimento (1..N clientes na etapa;
    0 = sem prioridade). Se outro cliente já tinha esse número, os dois trocam."""
    with db_sql.obter_sessao() as s:
        na_etapa = list(s.scalars(select(AppKanbanCard).where(AppKanbanCard.stage == ETAPA_PRIORIDADE)))
        grupos = {c.platform_group_id for c in na_etapa}
        if grupo_id not in grupos:
            raise AppErro("Esse cliente não está em Em desenvolvimento.")
        if not 0 <= prioridade <= len(grupos):
            raise AppErro(f"Prioridade vai de 1 a {len(grupos)}.")
        atual = max((c.priority or 0) for c in na_etapa if c.platform_group_id == grupo_id)
        for c in na_etapa:
            if prioridade and c.platform_group_id != grupo_id and c.priority == prioridade:
                c.priority = atual
            elif c.platform_group_id == grupo_id:
                c.priority = prioridade
        _recompactar_prioridades(s)
        return {c.id: c.priority for c in s.scalars(select(AppKanbanCard).where(
            AppKanbanCard.stage == ETAPA_PRIORIDADE))}


def excluir(card_id, usuario_nome=""):
    """Apaga o card. Se era o último do cliente, apaga o checklist e o
    histórico do "Info" também (a Timeline da Ficha fica: registra a exclusão)."""
    with db_sql.obter_sessao() as s:
        card = _card_ou_404(s, card_id)
        grupo_id = card.platform_group_id
        afetado = _evento_timeline(s, card, f"card{_sufixo_plataforma(card)} excluído do kanban", usuario_nome,
                                   f"Estava em {ETAPAS.get(card.stage, card.stage)}")
        s.delete(card)
        s.flush()
        if not _do_grupo(s, grupo_id):
            dados = s.get(AppKanbanDados, grupo_id)
            if dados:
                s.delete(dados)
            for mov in s.scalars(select(AppKanbanMovimento).where(AppKanbanMovimento.grupo_id == grupo_id)):
                s.delete(mov)
        _recompactar_prioridades(s)
    _recalcular_ultima_acao([afetado])


def movimentos(grupo_id):
    with db_sql.obter_sessao_leitura() as s:
        linhas = s.scalars(select(AppKanbanMovimento).where(AppKanbanMovimento.grupo_id == grupo_id)
                           .order_by(AppKanbanMovimento.criado_em.desc(), AppKanbanMovimento.id.desc()))
        return [{
            "plataforma": m.plataforma, "de": m.de_stage, "para": m.para_stage,
            "de_rotulo": ETAPAS.get(m.de_stage, ""), "para_rotulo": ETAPAS.get(m.para_stage, m.para_stage),
            "usuario": m.usuario_nome, "quando": _iso(m.criado_em),
        } for m in linhas]


def salvar_dados(grupo_id, valores, usuario_nome):
    with db_sql.obter_sessao() as s:
        if not _do_grupo(s, grupo_id):
            raise AppErro("Cliente não encontrado no kanban.", 404)
        dados = s.get(AppKanbanDados, grupo_id) or AppKanbanDados(grupo_id=grupo_id)
        for campo in (*CHECKLIST, "loja_propria"):
            if campo in valores:
                setattr(dados, campo, bool(valores[campo]))
        for campo in ("nome_app_loja", "qual_loja"):
            if campo in valores:
                setattr(dados, campo, str(valores[campo] or "").strip())
        dados.atualizado_por = usuario_nome or ""
        s.add(dados)
        s.flush()
        return dados_dict(dados, grupo_id)


# Exportação XLSX de uma coluna: todos os campos do card.
COLUNAS_EXPORTACAO = [
    ("id", "ID"), ("empresa", "Empresa"), ("idcentral", "IdCentral"), ("plataforma", "Plataforma"),
    ("etapa", "Etapa"), ("csm", "CSM"), ("comercial", "Comercial"), ("start_date", "Início"),
    ("prioridade", "Prioridade"), ("comentario", "Comentário"), ("motivo_recusa", "Motivo da recusa"),
    ("recusado_loja", "Recusado pela loja"), ("chave_virada", "Chave virada"),
    ("chave_virada_em", "Chave virada em"), ("publicado", "Publicado na loja"),
    ("publicado_em", "Publicado em"), ("url_loja", "Link da loja"), ("entregue_em", "Entregue em"),
    ("etapa_desde", "Na etapa desde"), ("requisitos", "Requisitos (Dados)"), ("faltando", "Faltando nos Dados"),
    ("criado_em", "Criado em"), ("atualizado_em", "Atualizado em"),
]


def linhas_exportacao(stage):
    if stage not in ETAPAS:
        raise AppErro("Etapa desconhecida.")
    tudo = listar()
    linhas = []
    for c in tudo["cards"]:
        if c["stage"] != stage:
            continue
        d = tudo["dados"][str(c["grupo_id"])]
        linha = dict(c, etapa=ETAPAS[c["stage"]], plataforma={"ios": "iOS", "android": "Android"}.get(c["plataforma"], ""),
                     requisitos=f"{d['concluidos']}/{d['total']}", faltando=", ".join(d["faltando"]))
        for campo in ("recusado_loja", "chave_virada", "publicado"):
            linha[campo] = "Sim" if linha[campo] else "Não"
        linhas.append([linha.get(campo) if linha.get(campo) is not None else "" for campo, _ in COLUNAS_EXPORTACAO])
    return [rotulo for _, rotulo in COLUNAS_EXPORTACAO], linhas
