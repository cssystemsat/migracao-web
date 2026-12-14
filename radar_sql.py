"""Integração com o Radar (sistema do Treinamento) — 2026-12-14.

Ver docs/DOCUMENTACAO_TECNICA.md ("Integração com o Radar") e as decisões
de 2026-12-14 em docs/HISTORICO_DECISOES.md. Resumo:

- Eventos (webhook ou recuperação pelo GET /eventos) passam todos por
  `processar_evento`: guardam o log (RadarEvento, deduplicado pelo número
  do evt_<n>), atualizam a situação do cliente do Radar (RadarCliente) e,
  só nos 4 tipos de aviso, criam um acontecimento (setor Treinamento) na
  Ficha + notificação pra quem cuida do cliente. Nada mais é automático:
  o Radar não abre flag nem registra churn.
- Nunca cria cliente: IdCentral sem cliente nosso fica "sem vínculo".
- Ocorrências: cópia local (RadarOcorrencia), sincronizada em segundo
  plano ao abrir a Ficha; a Ficha lê só do banco.
- Atualização de ocorrência: grava o id_externo ANTES de enviar; reenviar
  com o mesmo id_externo não duplica no Radar.
"""
import logging
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

import clientes_sql
import radar_api
from cliente_eventos_sql import ORIGEM_RADAR
from db_sql import obter_sessao, obter_sessao_leitura
from models import (
    Cliente, ClienteEvento, Notificacao, RadarAtualizacaoEnviada, RadarCliente, RadarEvento, RadarOcorrencia,
)

_log = logging.getLogger(__name__)
FUSO_BR = ZoneInfo("America/Sao_Paulo")
SETOR = "Treinamento"
TIPO_TESTE = "integracao.teste"

# Decisão 1 (2026-12-14): só estes viram aviso. tipo -> (título, tag,
# tipo da notificação, texto da notificação com {cliente}).
AVISOS = {
    "cliente.suspenso": (
        "Suspenso na trilha de treinamento", "Treinamento", "radar_suspenso",
        "Radar: {cliente} foi suspenso na trilha de treinamento"),
    "cliente.suspensao_encerrada": (
        "Saiu da suspensão no treinamento", "Treinamento", "radar_suspensao_encerrada",
        "Radar: {cliente} saiu da suspensão no treinamento"),
    "cliente.risco_churn": (
        "Treinamento sinalizou risco de churn", "Risco de cancelamento", "radar_risco_churn",
        "Radar: o Treinamento sinalizou risco de churn em {cliente}"),
    "cliente.risco_churn_encerrado": (
        "Treinamento retirou o alerta de risco de churn", "Risco de cancelamento", "radar_risco_churn_encerrado",
        "Radar: o Treinamento retirou o alerta de risco de churn de {cliente}"),
}
# Decisão 2: cancelado/ongoing/esteira_concluida (e qualquer tipo novo) só
# ficam no log, como "ignorado".


def _agora():
    return datetime.now(timezone.utc)


def parse_iso(valor):
    """ISO 8601 (UTC, com ou sem "Z") -> datetime com fuso. None se inválido."""
    texto = str(valor or "").strip()
    if not texto:
        return None
    try:
        dt = datetime.fromisoformat(texto.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _utc(dt):
    """SQLite devolve datetime sem fuso: trata como UTC."""
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _iso(dt):
    dt = _utc(dt)
    return dt.isoformat().replace("+00:00", "Z") if dt else None


def _data_br(valor_iso):
    """Data (AAAA-MM-DD) do instante em horário de Brasília."""
    dt = parse_iso(valor_iso) or _agora()
    return dt.astimezone(FUSO_BR).strftime("%Y-%m-%d")


def _data_curta(aaaa_mm_dd):
    partes = str(aaaa_mm_dd or "").split("-")
    return f"{partes[2]}/{partes[1]}/{partes[0]}" if len(partes) == 3 else str(aaaa_mm_dd or "")


def descricao_aviso(tipo, cliente_radar):
    situacao = (cliente_radar or {}).get("situacao") or {}
    pendencia = str(situacao.get("pendencia") or "").strip()
    linhas = []
    if tipo == "cliente.suspenso":
        if pendencia:
            linhas.append(f"Pendência: {pendencia}")
        if situacao.get("dataSuspensao"):
            linhas.append(f"Suspenso desde {_data_curta(situacao['dataSuspensao'])}")
    elif tipo == "cliente.risco_churn" and pendencia:
        linhas.append(f"Pendência: {pendencia}")
    linhas.append("Aviso automático do Radar (Treinamento).")
    return "\n".join(linhas)


# --- Situação do cliente no Radar ---

def _upsert_radar_cliente(sessao, dados, cliente_id):
    """Grava a situação de um cliente do Radar. Só sobrescreve se o
    `atualizadoEm` recebido for mais novo que o guardado (eventos chegam
    fora de ordem). O vínculo (cliente_id) é sempre atualizado."""
    radar_id = str((dados or {}).get("id") or "").strip()
    if not radar_id:
        return None
    novo_em = parse_iso(dados.get("atualizadoEm"))
    atual = sessao.get(RadarCliente, radar_id)
    if atual is None:
        atual = RadarCliente(radar_id=radar_id)
        sessao.add(atual)
    elif atual.atualizado_em_radar and (novo_em is None or novo_em <= _utc(atual.atualizado_em_radar)):
        atual.cliente_id = cliente_id
        atual.sincronizado_em = _agora()
        return atual
    atual.cliente_id = cliente_id
    atual.idcentral = str(dados.get("idCentral") or atual.idcentral or "")
    atual.nome = str(dados.get("nome") or "")
    atual.situacao = dados.get("situacao") or {}
    atual.dados = dados
    atual.atualizado_em_radar = novo_em
    atual.sincronizado_em = _agora()
    return atual


def _destinatarios(cliente):
    """CSM sempre; implantador também enquanto o cliente não foi implantado
    (decisão 4)."""
    ids = []
    for uid in (cliente.get("responsavel_usuario_id"),
                None if cliente.get("implantado") else cliente.get("implantador_usuario_id")):
        if uid and uid not in ids:
            ids.append(uid)
    return ids


# --- Processamento de eventos (webhook e recuperação) ---

def _idcentral_do_evento(evento):
    cliente_radar = ((evento.get("dados") or {}).get("cliente")) or {}
    return str(evento.get("idCentral") or cliente_radar.get("idCentral") or "")


def _aplicar_evento(sessao, registro, evento, nosso):
    """`nosso`: o cliente vinculado (dict) ou None — buscado ANTES de abrir
    a sessão de escrita."""
    tipo = registro.tipo
    if tipo == TIPO_TESTE:
        return "processado"
    cliente_radar = ((evento.get("dados") or {}).get("cliente")) or {}
    registro.cliente_id = nosso["id"] if nosso else None
    if cliente_radar:
        _upsert_radar_cliente(sessao, cliente_radar, registro.cliente_id)
    if not nosso:
        return "sem_vinculo"
    if tipo not in AVISOS:
        return "ignorado"

    titulo, tag, tipo_notif, texto_notif = AVISOS[tipo]
    origem_id = str(registro.numero)
    ja_existe = sessao.scalar(select(ClienteEvento.id).where(
        ClienteEvento.cliente_id == nosso["id"], ClienteEvento.origem_tipo == ORIGEM_RADAR,
        ClienteEvento.origem_id == origem_id))
    if ja_existe:
        return "processado"
    sessao.add(ClienteEvento(
        cliente_id=nosso["id"], setor=SETOR, titulo=titulo, tag=tag,
        descricao=descricao_aviso(tipo, cliente_radar),
        data=_data_br(evento.get("criadoEm")),
        responsavel=str(cliente_radar.get("responsavel") or ""),
        origem_tipo=ORIGEM_RADAR, origem_id=origem_id,
    ))
    texto = texto_notif.format(cliente=nosso.get("cliente") or nosso.get("idcentral") or "cliente")
    for usuario_id in _destinatarios(nosso):
        sessao.add(Notificacao(usuario_id=usuario_id, tipo=tipo_notif, texto=texto,
                               entidade_tipo="cliente", entidade_id=nosso["id"]))
    # Não chama recalcular_ultima_acao: aviso do Radar não é ação do CS.
    return "processado"


def processar_evento(evento, origem="webhook", numero=None):
    """Processa um evento do Radar ({id, tipo, criadoEm, idCentral, dados}).
    -> status gravado, ou "duplicado" quando o número já tinha sido
    processado. Levanta a exceção original se o processamento falhar
    (o evento fica gravado com status "erro" e é reprocessado no reenvio)."""
    numero = numero if numero is not None else radar_api.numero_do_evento(evento.get("id"))
    if numero is None:
        raise ValueError("Evento do Radar sem id evt_<n> válido.")
    tipo = str(evento.get("tipo") or "")
    try:
        nosso = None if tipo == TIPO_TESTE else clientes_sql.buscar_cliente_por_codigo_central(_idcentral_do_evento(evento))
        with obter_sessao() as sessao:
            registro = sessao.scalar(select(RadarEvento).where(RadarEvento.numero == numero))
            if registro is not None and registro.status != "erro":
                return "duplicado"
            if registro is None:
                registro = RadarEvento(numero=numero)
                sessao.add(registro)
            registro.tipo = tipo
            registro.idcentral = _idcentral_do_evento(evento)
            registro.criado_em_radar = parse_iso(evento.get("criadoEm"))
            registro.recebido_em = _agora()
            registro.origem = origem
            registro.payload = evento
            registro.erro = None
            sessao.flush()
            registro.status = _aplicar_evento(sessao, registro, evento, nosso)
            return registro.status
    except IntegrityError:
        # Outro worker gravou o mesmo número ao mesmo tempo: é duplicado.
        return "duplicado"
    except Exception as err:
        _registrar_erro(numero, tipo, evento, origem, err)
        raise


def _registrar_erro(numero, tipo, evento, origem, err):
    try:
        with obter_sessao() as sessao:
            registro = sessao.scalar(select(RadarEvento).where(RadarEvento.numero == numero))
            if registro is None:
                registro = RadarEvento(numero=numero)
                sessao.add(registro)
            registro.tipo = tipo
            registro.idcentral = _idcentral_do_evento(evento)
            registro.criado_em_radar = parse_iso(evento.get("criadoEm"))
            registro.recebido_em = _agora()
            registro.origem = origem
            registro.payload = evento
            registro.status = "erro"
            registro.erro = f"{type(err).__name__}: {err}"[:2000]
    except Exception:
        _log.exception("Radar: falha ao gravar o erro do evento %s", numero)


# --- Recuperação de eventos perdidos (GET /eventos) ---

def maior_numero_gravado():
    with obter_sessao_leitura() as sessao:
        return sessao.scalar(select(func.max(RadarEvento.numero))) or 0


def recuperar_eventos(progresso=None):
    """Busca no Radar os eventos depois do maior número já gravado (o Radar
    guarda 30 dias) e passa cada um pelo mesmo processamento do webhook.
    -> resumo {status: quantidade}. `progresso(resumo)` é chamado a cada
    lote (job)."""
    cursor = maior_numero_gravado()
    resumo = {"recebidos": 0}
    while True:
        antes = cursor
        resposta = radar_api.listar_eventos(depois=cursor)
        eventos = resposta.get("eventos") or []
        for evento in eventos:
            numero = radar_api.numero_do_evento(evento.get("id"))
            if numero is None:
                continue
            try:
                status = processar_evento(evento, origem="recuperacao", numero=numero)
            except Exception:
                status = "erro"
            resumo["recebidos"] += 1
            resumo[status] = resumo.get(status, 0) + 1
            cursor = max(cursor, numero)
        if progresso:
            progresso(resumo)
        # `proximo` é o cursor pra próxima página (número do último evento).
        proximo = radar_api.numero_do_evento(resposta.get("proximo"))
        if proximo is not None:
            cursor = max(cursor, proximo)
        if not eventos or proximo is None or cursor <= antes:
            return resumo


# Disparo automático (sem agendador, mesmo padrão da Wootric): ao abrir a
# Ficha ou o Meu painel, no máximo a cada 15 min por processo.
INTERVALO_RECUPERACAO_SEGUNDOS = 15 * 60
_recuperacao_estado = {"ultima_vez": 0.0, "em_andamento": False}
_recuperacao_lock = threading.Lock()


def disparar_recuperacao_em_segundo_plano():
    if not radar_api.configurado():
        return

    def _rodar():
        try:
            recuperar_eventos()
        except radar_api.RadarErro:
            pass  # próxima tentativa tenta de novo sozinha
        except Exception:
            _log.exception("Radar: falha na recuperação automática de eventos")
        finally:
            with _recuperacao_lock:
                _recuperacao_estado["em_andamento"] = False
                _recuperacao_estado["ultima_vez"] = time.time()

    with _recuperacao_lock:
        if _recuperacao_estado["em_andamento"]:
            return
        if time.time() - _recuperacao_estado["ultima_vez"] < INTERVALO_RECUPERACAO_SEGUNDOS:
            return
        _recuperacao_estado["em_andamento"] = True
    threading.Thread(target=_rodar, daemon=True).start()


# --- Ocorrências ---

def _upsert_ocorrencia(sessao, ocorrencia, cliente_id, idcentral):
    oid = str((ocorrencia or {}).get("id") or "").strip()
    if not oid:
        return None
    atual = sessao.get(RadarOcorrencia, oid)
    if atual is None:
        atual = RadarOcorrencia(id=oid)
        sessao.add(atual)
    atual.cliente_id = cliente_id
    atual.idcentral = str(((ocorrencia.get("cliente") or {}).get("idCentral")) or idcentral or "")
    atual.numero = str(ocorrencia.get("numero") or "")
    atual.dados = ocorrencia
    atual.atualizada_em_radar = parse_iso(ocorrencia.get("atualizadaEm")) or parse_iso(ocorrencia.get("criadaEm"))
    atual.sincronizado_em = _agora()
    return atual


def codigo_radar(cliente):
    """IdCentral numérico usado pra consultar o Radar: o Código IdCentral.
    Vazio = não dá pra consultar (o `idcentral` é o nome SSX_, que o Radar
    não conhece)."""
    return str((cliente or {}).get("codigo_idcentral") or "").strip()


def sincronizar_ocorrencias_cliente(cliente_id):
    """Busca no Radar as ocorrências alteradas desde a mais recente já
    guardada (sync incremental) e a situação atual da central."""
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    codigo = codigo_radar(cliente)
    if not cliente or not codigo:
        return {"ocorrencias": 0}
    with obter_sessao_leitura() as sessao:
        ultima = sessao.scalar(select(func.max(RadarOcorrencia.atualizada_em_radar))
                               .where(RadarOcorrencia.cliente_id == cliente_id))
    central = radar_api.buscar_central(codigo)
    ocorrencias = radar_api.listar_ocorrencias(codigo, desde=_iso(ultima))
    with obter_sessao() as sessao:
        for dados in central.get("clientes") or []:
            _upsert_radar_cliente(sessao, dados, cliente_id)
        for ocorrencia in ocorrencias:
            _upsert_ocorrencia(sessao, ocorrencia, cliente_id, codigo)
    return {"ocorrencias": len(ocorrencias)}


# 5 min por cliente e por processo (e uma sync por cliente de cada vez):
# abrir a Ficha não pode estourar os 300 req/min do Radar.
INTERVALO_SYNC_CLIENTE_SEGUNDOS = 5 * 60
_sync_ultima_vez = {}
_sync_em_andamento = set()
_sync_lock = threading.Lock()


def disparar_sync_ocorrencias_em_segundo_plano(cliente_id):
    if not radar_api.configurado():
        return False

    def _rodar():
        try:
            sincronizar_ocorrencias_cliente(cliente_id)
        except radar_api.RadarErro as err:
            _log.info("Radar: sync de ocorrências do cliente %s falhou: %s", cliente_id, err)
        except Exception:
            _log.exception("Radar: falha na sync de ocorrências do cliente %s", cliente_id)
        finally:
            with _sync_lock:
                _sync_em_andamento.discard(cliente_id)
                _sync_ultima_vez[cliente_id] = time.time()

    with _sync_lock:
        if cliente_id in _sync_em_andamento:
            return False
        if time.time() - _sync_ultima_vez.get(cliente_id, 0.0) < INTERVALO_SYNC_CLIENTE_SEGUNDOS:
            return False
        _sync_em_andamento.add(cliente_id)
    threading.Thread(target=_rodar, daemon=True).start()
    return True


def _ocorrencia_ordem(o):
    return _utc(o.atualizada_em_radar) or datetime.min.replace(tzinfo=timezone.utc)


def _envio_para_dict(e):
    return {
        "id_externo": e.id_externo, "ocorrencia_id": e.ocorrencia_id, "descricao": e.descricao,
        "autor_nome": e.autor_nome, "criado_em": _iso(e.criado_em), "enviada_em": _iso(e.enviada_em),
        "erro": e.erro,
    }


def dados_do_cliente(cliente_id):
    """O que a Ficha mostra: situação no Radar, ocorrências (da cópia local,
    mais novas primeiro, pela data da ocorrência) e atualizações pendentes
    de envio."""
    with obter_sessao_leitura() as sessao:
        situacoes = sessao.scalars(select(RadarCliente).where(RadarCliente.cliente_id == cliente_id)).all()
        ocorrencias = sessao.scalars(select(RadarOcorrencia).where(RadarOcorrencia.cliente_id == cliente_id)).all()
        pendentes = sessao.scalars(select(RadarAtualizacaoEnviada).where(
            RadarAtualizacaoEnviada.cliente_id == cliente_id,
            RadarAtualizacaoEnviada.enviada_em.is_(None),
        ).order_by(RadarAtualizacaoEnviada.criado_em)).all()
        ocorrencias = sorted(
            ocorrencias,
            key=lambda o: ((o.dados or {}).get("dataOcorrencia") or (o.dados or {}).get("criadaEm") or "",
                           _ocorrencia_ordem(o)),
            reverse=True,
        )
        return {
            "situacoes": [{
                "radar_id": s.radar_id, "nome": s.nome, "idcentral": s.idcentral, "situacao": s.situacao or {},
                "responsavel": (s.dados or {}).get("responsavel") or "",
                "atualizado_em": _iso(s.atualizado_em_radar),
            } for s in situacoes],
            "ocorrencias": [o.dados or {} for o in ocorrencias],
            "pendentes": [_envio_para_dict(e) for e in pendentes],
        }


class AtualizacaoInvalida(Exception):
    """Pedido inválido (texto vazio/longo, ocorrência de outro cliente)."""


LIMITE_DESCRICAO = 2000


def registrar_atualizacao(cliente_id, ocorrencia_id, descricao, autor_id, autor_nome, id_externo=None):
    """Registra uma atualização na ocorrência do Radar.

    1. Confere que a ocorrência é desse cliente.
    2. Grava RadarAtualizacaoEnviada com o id_externo (novo, ou o pendente
       informado em `id_externo` pra tentar de novo) e faz commit.
    3. Só então envia. Sucesso: marca enviada e guarda a ocorrência devolvida.
       Falha: guarda o erro e levanta RadarErro (fica pendente).
    -> (envio dict, criada bool)."""
    descricao = str(descricao or "").strip()
    with obter_sessao() as sessao:
        ocorrencia = sessao.get(RadarOcorrencia, str(ocorrencia_id))
        if ocorrencia is None or ocorrencia.cliente_id != cliente_id:
            raise AtualizacaoInvalida("Ocorrência não encontrada para esse cliente.")
        if id_externo:
            envio = sessao.scalar(select(RadarAtualizacaoEnviada).where(
                RadarAtualizacaoEnviada.id_externo == id_externo))
            if envio is None or envio.ocorrencia_id != str(ocorrencia_id) or envio.cliente_id != cliente_id:
                raise AtualizacaoInvalida("Atualização pendente não encontrada.")
            if envio.enviada_em is not None:
                return _envio_para_dict(envio), False
        else:
            if not descricao:
                raise AtualizacaoInvalida("Escreva a atualização.")
            if len(descricao) > LIMITE_DESCRICAO:
                raise AtualizacaoInvalida(f"A atualização passa de {LIMITE_DESCRICAO} caracteres.")
            envio = RadarAtualizacaoEnviada(
                id_externo=f"crc-{uuid.uuid4()}", ocorrencia_id=str(ocorrencia_id), cliente_id=cliente_id,
                descricao=descricao, autor_id=str(autor_id or ""), autor_nome=str(autor_nome or ""),
            )
            sessao.add(envio)
        id_externo, texto, autor = envio.id_externo, envio.descricao, envio.autor_nome

    try:
        resposta = radar_api.registrar_atualizacao(ocorrencia_id, texto, autor=autor, id_externo=id_externo)
    except radar_api.RadarErro as err:
        with obter_sessao() as sessao:
            envio = sessao.scalar(select(RadarAtualizacaoEnviada).where(
                RadarAtualizacaoEnviada.id_externo == id_externo))
            envio.erro = str(err)[:2000]
        raise

    with obter_sessao() as sessao:
        envio = sessao.scalar(select(RadarAtualizacaoEnviada).where(RadarAtualizacaoEnviada.id_externo == id_externo))
        envio.enviada_em = _agora()
        envio.erro = None
        if resposta.get("ocorrencia"):
            _upsert_ocorrencia(sessao, resposta["ocorrencia"], cliente_id, ocorrencia_existente_idcentral(sessao, ocorrencia_id))
        return _envio_para_dict(envio), bool(resposta.get("criada"))


def ocorrencia_existente_idcentral(sessao, ocorrencia_id):
    o = sessao.get(RadarOcorrencia, str(ocorrencia_id))
    return o.idcentral if o else ""


# --- Painel de Configurações → Integrações ---

def resumo_painel(dias=14):
    desde = _agora() - timedelta(days=dias)
    with obter_sessao_leitura() as sessao:
        ultimo = sessao.scalars(select(RadarEvento).order_by(RadarEvento.recebido_em.desc()).limit(1)).first()
        contagem = dict(sessao.execute(
            select(RadarEvento.status, func.count()).where(RadarEvento.recebido_em >= desde)
            .group_by(RadarEvento.status)).all())
        sem_vinculo = sessao.scalars(select(RadarCliente).where(RadarCliente.cliente_id.is_(None))
                                     .order_by(RadarCliente.idcentral)).all()
        sem_vinculo = [{"idcentral": c.idcentral, "nome": c.nome, "radar_id": c.radar_id} for c in sem_vinculo]
        # Sem vínculo ainda? (o Código IdCentral pode ter sido preenchido depois)
        if sem_vinculo:
            codigos = {c["idcentral"] for c in sem_vinculo}
            vinculados = {v for (v,) in sessao.execute(select(Cliente.codigo_idcentral)
                                                       .where(Cliente.codigo_idcentral.in_(codigos))).all()}
            vinculados |= {v for (v,) in sessao.execute(select(Cliente.idcentral)
                                                        .where(Cliente.idcentral.in_(codigos))).all()}
            sem_vinculo = [c for c in sem_vinculo if c["idcentral"] not in vinculados]
        return {
            "ultimo_evento": {
                "numero": ultimo.numero, "tipo": ultimo.tipo, "status": ultimo.status,
                "recebido_em": _iso(ultimo.recebido_em), "origem": ultimo.origem,
            } if ultimo else None,
            "contagem": contagem,
            "dias": dias,
            "sem_vinculo": sem_vinculo,
        }
