"""Integração com o Radar (Treinamento) — 2026-12-14. Ver radar_sql.py.

- POST /api/integracoes/radar/webhook: sem login (liberado em
  app.exigir_login_app por WEBHOOK_PATH), autenticado pela assinatura
  HMAC-SHA256 do Radar (RADAR_WEBHOOK_SEGREDO).
- Rotas da Ficha (com login): situação + ocorrências do banco e registrar
  atualização numa ocorrência.
- Painel de Configurações → Integrações → Radar (área config-integracoes).
"""
import hashlib
import hmac
import json
import os
import threading
import time

from flask import Blueprint, current_app, jsonify, request, session

import clientes_sql
import jobs_sql
import radar_api
import radar_sql
from auditoria import registrar_acao
from permissoes import pode_area_config
from rotas.comum import _posso_operar, _usuario_atual_nome

bp = Blueprint("radar", __name__)

WEBHOOK_PATH = "/api/integracoes/radar/webhook"
URL_WEBHOOK_PRODUCAO = "https://migracao-web.onrender.com" + WEBHOOK_PATH
TOLERANCIA_ASSINATURA_SEGUNDOS = 300
TIPO_JOB = "radar_recuperar_eventos"
_INICIO_LOCK = threading.Lock()


def _segredo():
    return (os.environ.get("RADAR_WEBHOOK_SEGREDO") or "").strip()


def assinatura_valida(cabecalho, corpo, segredo, agora=None):
    """`X-Radar-Assinatura: t=<segundos>,v1=<hex>`, v1 = HMAC-SHA256 de
    "<t>.<corpo bruto>". Recusa t fora de ±300 s."""
    partes = {}
    for pedaco in str(cabecalho or "").split(","):
        chave, sep, valor = pedaco.strip().partition("=")
        if sep:
            partes[chave.strip()] = valor.strip()
    t, v1 = partes.get("t", ""), partes.get("v1", "")
    if not t.isdigit() or not v1:
        return False
    agora = time.time() if agora is None else agora
    if abs(agora - int(t)) > TOLERANCIA_ASSINATURA_SEGUNDOS:
        return False
    esperado = hmac.new(segredo.encode(), t.encode() + b"." + corpo, hashlib.sha256).hexdigest()
    return hmac.compare_digest(esperado, v1.lower())


@bp.route(WEBHOOK_PATH, methods=["POST"])
def webhook_radar():
    corpo = request.get_data()  # bruto, ANTES de qualquer parse
    segredo = _segredo()
    if not segredo:
        return jsonify(ok=False, error="Webhook do Radar não configurado."), 503
    if not assinatura_valida(request.headers.get("X-Radar-Assinatura"), corpo, segredo):
        return jsonify(ok=False, error="Assinatura inválida."), 401
    try:
        evento = json.loads(corpo or b"{}")
    except ValueError:
        return jsonify(ok=False, error="Corpo não é JSON."), 400
    if not isinstance(evento, dict):
        return jsonify(ok=False, error="Corpo inválido."), 400
    numero = radar_api.numero_do_evento(request.headers.get("X-Radar-Entrega") or evento.get("id"))
    if numero is None:
        return jsonify(ok=False, error="Evento sem id."), 400
    try:
        status = radar_sql.processar_evento(evento, origem="webhook", numero=numero)
    except Exception:
        current_app.logger.exception("Radar: falha ao processar o evento evt_%s", numero)
        return jsonify(ok=False, error="Falha ao processar; o Radar vai reenviar."), 500
    return jsonify(ok=True, status=status)


# --- Ficha ---

@bp.route("/api/clientes/<int:cliente_id>/radar", methods=["GET"])
def radar_do_cliente(cliente_id):
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    configurado = radar_api.configurado()
    tem_codigo = bool(radar_sql.codigo_radar(cliente))
    if configurado:
        radar_sql.disparar_recuperacao_em_segundo_plano()
        if tem_codigo:
            radar_sql.disparar_sync_ocorrencias_em_segundo_plano(cliente_id)
    return jsonify(ok=True, configurado=configurado, tem_codigo=tem_codigo, pode_registrar=_posso_operar(),
                   limite_descricao=radar_sql.LIMITE_DESCRICAO, **radar_sql.dados_do_cliente(cliente_id))


@bp.route("/api/clientes/<int:cliente_id>/radar/ocorrencias/<ocorrencia_id>/atualizacoes", methods=["POST"])
def registrar_atualizacao_radar(cliente_id, ocorrencia_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode registrar atualização."), 403
    if not radar_api.configurado():
        return jsonify(ok=False, error="Integração com o Radar não configurada."), 503
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    data = request.get_json(silent=True) or {}
    try:
        envio, criada = radar_sql.registrar_atualizacao(
            cliente_id, ocorrencia_id, data.get("descricao"),
            autor_id=session.get("app_usuario_id", ""), autor_nome=_usuario_atual_nome(),
            id_externo=str(data.get("id_externo") or "").strip() or None,
        )
    except radar_sql.AtualizacaoInvalida as err:
        return jsonify(ok=False, error=str(err)), 400
    except radar_api.RadarErro as err:
        return jsonify(ok=False, error=f"O Radar não recebeu a atualização: {err}. Ela ficou guardada pra tentar de novo.",
                       pendente=True), 502
    registrar_acao(
        acao="radar_atualizacao", entidade_tipo="radar_ocorrencia", entidade_id=0,
        entidade_nome=f"Ocorrência {ocorrencia_id}",
        titulo="Registrou atualização numa ocorrência do Radar",
        descricao=envio["descricao"], cliente_id=cliente_id, idcentral=cliente.get("idcentral", ""),
        cliente_nome=cliente.get("cliente", ""),
        metadados={"ocorrencia_id": str(ocorrencia_id), "id_externo": envio["id_externo"], "criada": criada},
    )
    return jsonify(ok=True, envio=envio, criada=criada, **radar_sql.dados_do_cliente(cliente_id))


# --- Configurações → Integrações → Radar ---

def _pode_painel():
    return pode_area_config("config-integracoes")


@bp.route("/api/admin/radar", methods=["GET"])
def painel_radar():
    if not _pode_painel():
        return jsonify(ok=False, error="Apenas administradores."), 403
    return jsonify(
        ok=True, chave_configurada=radar_api.configurado(), segredo_configurado=bool(_segredo()),
        url_api=radar_api.url_base(), url_webhook=URL_WEBHOOK_PRODUCAO,
        job_rodando=jobs_sql.rodando_do_tipo(TIPO_JOB), **radar_sql.resumo_painel(),
    )


def _executar_recuperacao(job_id, usuario):
    try:
        resumo = radar_sql.recuperar_eventos(
            progresso=lambda r: jobs_sql.atualizar_progresso(job_id, atual=r["recebidos"]))
    except radar_api.RadarErro as err:
        jobs_sql.falhar(job_id, str(err))
        return
    jobs_sql.concluir(job_id, {"resumo": resumo})
    import app as _app
    with _app.app.test_request_context():
        session.update(usuario)
        registrar_acao(acao="radar_recuperar_eventos", entidade_tipo="radar", entidade_id=0,
                       entidade_nome="Radar", titulo=f"Buscou eventos perdidos do Radar: {resumo['recebidos']} recebidos",
                       metadados=resumo)


@bp.route("/api/admin/radar/recuperar", methods=["POST"])
def recuperar_eventos_radar():
    if not _pode_painel():
        return jsonify(ok=False, error="Apenas administradores."), 403
    if not radar_api.configurado():
        return jsonify(ok=False, error="Integração com o Radar não configurada (RADAR_API_CHAVE)."), 400
    usuario = {k: session.get(k) for k in ("app_usuario_id", "app_usuario_nome", "app_usuario_perfil")}
    with _INICIO_LOCK:
        rodando = jobs_sql.rodando_do_tipo(TIPO_JOB)
        if rodando:
            return jsonify(ok=True, job_id=rodando, ja_rodando=True)
        job_id = jobs_sql.criar_job(TIPO_JOB, 0, usuario.get("app_usuario_id"))
    jobs_sql.iniciar_job_em_thread(job_id, _executar_recuperacao, usuario)
    return jsonify(ok=True, job_id=job_id, ja_rodando=False)


@bp.route("/api/admin/radar/recuperar/<job_id>", methods=["GET"])
def status_recuperacao_radar(job_id):
    if not _pode_painel():
        return jsonify(ok=False, error="Apenas administradores."), 403
    job = jobs_sql.buscar(job_id, tipo=TIPO_JOB)
    if not job:
        return jsonify(ok=False, error="Busca não encontrada."), 404
    return jsonify(ok=True, status=job["status"], erro=job.get("erro"), **(job.get("resultado") or {}))
