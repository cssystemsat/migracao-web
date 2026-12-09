"""URs por cliente (ver urs_sql.py): importação manual (só admin) e leitura
pra Ficha. O comando `flask importar-urs` fica em app.py."""
import threading
import time
from datetime import datetime, timedelta, timezone

from flask import Blueprint, jsonify, request, session

import clientes_sql
import jobs_sql
import urs_sql
from auditoria import registrar_acao
from permissoes import pode_area_config

bp = Blueprint("urs", __name__)

PERIODOS_CRESCIMENTO = (7, 30, 90)


def periodo_urs_da_requisicao():
    """?dias=7|30|90|tudo -> 7/30/90 ou None ("Tudo"). Qualquer outro valor
    cai no padrão, 30. Mesmo seletor do card "URs" e do gráfico de evolução."""
    bruto = (request.args.get("dias") or "").strip().lower()
    if bruto == "tudo":
        return None
    return int(bruto) if bruto.isdigit() and int(bruto) in PERIODOS_CRESCIMENTO else 30


# A importação roda em segundo plano: a primeira traz ~100 mil linhas e passa
# do tempo limite de uma requisição no Render (gunicorn derruba em 30 s).
# Status no banco (jobs_sql, tipo "importacao_urs"), sem log linha a linha:
# o resumo no fim basta. O heartbeat do iniciar_job_em_thread mantém o job
# vivo durante a importação, que não grava andamento.
TIPO_JOB = "importacao_urs"
# Só evita duas importações no MESMO processo (cliques seguidos); entre
# workers vale a consulta ao banco em _iniciar_importacao.
_INICIO_LOCK = threading.Lock()


def _executar_importacao(job_id, completo, usuario, automatica):
    try:
        resumo = urs_sql.importar_urs(completo=completo)
    except Exception as e:  # planilha, rede ou banco: mostra na tela
        jobs_sql.falhar(job_id, str(e))
        return
    jobs_sql.concluir(job_id, {"resumo": resumo, "automatica": automatica})
    # A automática não vai pra auditoria (seriam ~4 registros por dia sem
    # ação de ninguém); a manual sim.
    if usuario.get("app_usuario_id"):
        # registrar_acao lê o usuário da sessão: recria um contexto de requisição.
        import app as _app
        with _app.app.test_request_context():
            session.update(usuario)
            registrar_acao(
                acao="importar", entidade_tipo="urs", entidade_id=0, entidade_nome="Planilha de URs",
                titulo=(f"URs importadas: {resumo['comunicacao']['gravadas']} de comunicação, "
                        f"{resumo['base']['gravadas']} de base"),
            )


def _iniciar_importacao(completo, usuario):
    """Inicia a importação em segundo plano (ou devolve a que já está
    rodando, em qualquer worker). -> (job_id, ja_rodando). Entre a consulta e
    a criação sobra uma corrida pequena entre workers; no pior caso rodam
    duas importações, e a importação é idempotente."""
    with _INICIO_LOCK:
        rodando = jobs_sql.rodando_do_tipo(TIPO_JOB)
        if rodando:
            return rodando, True
        automatica = usuario is None
        job_id = jobs_sql.criar_job(TIPO_JOB, 0, None if automatica else usuario.get("app_usuario_id"))
    usuario = usuario or {"app_usuario_nome": "Importação automática"}
    jobs_sql.iniciar_job_em_thread(job_id, _executar_importacao, completo, usuario, automatica)
    return job_id, False



# Importação automática (decisão de 2026-12-07): sem agendador, mesmo padrão
# da Wootric — abrir a Ficha dispara uma importação incremental em segundo
# plano se a última tem mais de INTERVALO_AUTOMATICO. ESPERA_APOS_TENTATIVA
# evita disparar a cada Ficha aberta quando a importação está falhando
# (planilha sem permissão, por exemplo).
INTERVALO_AUTOMATICO = timedelta(hours=6)
ESPERA_APOS_TENTATIVA = 30 * 60
_ultima_tentativa_automatica = 0.0


def _disparar_importacao_automatica_se_preciso():
    global _ultima_tentativa_automatica
    if time.time() - _ultima_tentativa_automatica < ESPERA_APOS_TENTATIVA:
        return
    try:
        ultima = urs_sql.ultima_importacao_em()
    except Exception:
        return
    if ultima is not None:
        if ultima.tzinfo is None:  # SQLite devolve sem fuso
            ultima = ultima.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - ultima < INTERVALO_AUTOMATICO:
            return
    _ultima_tentativa_automatica = time.time()
    _iniciar_importacao(False, None)


@bp.route("/api/admin/urs/importar", methods=["POST"])
def importar_urs():
    if not pode_area_config("config-integracoes"):
        return jsonify(ok=False, error="Apenas administradores podem importar URs."), 403
    completo = bool((request.get_json(silent=True) or {}).get("completo"))
    usuario = {k: session.get(k) for k in ("app_usuario_id", "app_usuario_nome", "app_usuario_perfil")}
    job_id, ja_rodando = _iniciar_importacao(completo, usuario)
    return jsonify(ok=True, job_id=job_id, ja_rodando=ja_rodando)


@bp.route("/api/admin/urs/importar/<job_id>", methods=["GET"])
def status_importacao_urs(job_id):
    if not pode_area_config("config-integracoes"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    job = jobs_sql.buscar(job_id, tipo=TIPO_JOB)
    if not job:
        return jsonify(ok=False, error="Importação não encontrada."), 404
    # Mesmo formato de antes: inicio/fim em segundos (epoch), erro em "error".
    corpo = {"status": job["status"], "inicio": _epoch(job["criado_em"]), **(job["resultado"] or {})}
    if job["concluido_em"]:
        corpo["fim"] = _epoch(job["concluido_em"])
    if job["erro"]:
        corpo["error"] = job["erro"]
    return jsonify(ok=True, **corpo)


def _epoch(momento):
    if momento.tzinfo is None:  # SQLite devolve sem fuso (gravado em UTC)
        momento = momento.replace(tzinfo=timezone.utc)
    return momento.timestamp()


@bp.route("/api/urs/ultimas", methods=["GET"])
def ultimas_urs_todos():
    return jsonify(ok=True, urs={str(k): v for k, v in urs_sql.ultimas_urs_todos().items()})


def _cliente_ou_404(cliente_id):
    return clientes_sql.buscar_cliente_por_id(cliente_id)


@bp.route("/api/clientes/<int:cliente_id>/urs", methods=["GET"])
def urs_cliente(cliente_id):
    if not _cliente_ou_404(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    _disparar_importacao_automatica_se_preciso()
    return jsonify(ok=True, **urs_sql.ultimas_urs_cliente(cliente_id))


@bp.route("/api/clientes/<int:cliente_id>/urs/crescimento", methods=["GET"])
def crescimento_urs_cliente(cliente_id):
    if not _cliente_ou_404(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, crescimento=urs_sql.crescimento_urs(cliente_id, dias=periodo_urs_da_requisicao()))


@bp.route("/api/clientes/<int:cliente_id>/urs/historico", methods=["GET"])
def historico_urs_cliente(cliente_id):
    if not _cliente_ou_404(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, **urs_sql.historico_urs(cliente_id, desde=urs_sql._para_data(request.args.get("desde"))))


@bp.route("/api/admin/urs/sem-cliente", methods=["GET"])
def bases_sem_cliente():
    if not pode_area_config("config-integracoes"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    return jsonify(ok=True, bases=urs_sql.bases_sem_cliente())


@bp.route("/api/admin/urs/vincular", methods=["POST"])
def vincular_base():
    """Preenche o base_ssx de um cliente EXISTENTE e liga as linhas da base.
    Nunca cria cliente. Cliente que já tem outra base é recusado (trocar a
    base de um cliente é na Ficha, de propósito)."""
    if not pode_area_config("config-integracoes"):
        return jsonify(ok=False, error="Apenas administradores podem vincular bases."), 403
    data = request.get_json(silent=True) or {}
    base = urs_sql.normalizar_base_ssx(data.get("base_ssx"))
    cliente_id = data.get("cliente_id")
    if not base or not isinstance(cliente_id, int):
        return jsonify(ok=False, error="Informe a base e o cliente."), 400
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if cliente.get("base_ssx") and cliente["base_ssx"] != base:
        return jsonify(ok=False, error=(
            f"{cliente['cliente']} já está vinculado à base {cliente['base_ssx']}. "
            "Para trocar, edite o campo Base SSX na Ficha.")), 400
    try:
        clientes_sql.atualizar_cliente(cliente_id, {"base_ssx": base})
    except clientes_sql.BaseSsxEmUsoError:
        return jsonify(ok=False, error="Essa base já está vinculada a outro cliente."), 400
    registrar_acao(
        acao="editar", entidade_tipo="cliente", entidade_id=cliente_id, entidade_nome=cliente["cliente"],
        mudancas=[{"campo": "base_ssx", "rotulo": "Base SSX", "valor_de": cliente.get("base_ssx") or "",
                   "valor_para": base}],
        titulo="Base SSX vinculada (URs)", cliente_id=cliente_id, idcentral=cliente["idcentral"],
        cliente_nome=cliente["cliente"],
    )
    return jsonify(ok=True)
