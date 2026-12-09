"""URs por cliente (ver urs_sql.py): importação manual (só admin) e leitura
pra Ficha. O comando `flask importar-urs` fica em app.py."""
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone

from flask import Blueprint, jsonify, request, session

import clientes_sql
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
# Status em memória, mesmo padrão de IMPORT_JOBS em rotas/ferramentas.py.
IMPORTACAO_URS_JOBS = {}
IMPORTACAO_URS_LOCK = threading.Lock()


def _executar_importacao(job_id, completo, usuario):
    try:
        resumo = urs_sql.importar_urs(completo=completo)
        estado = {"status": "concluido", "resumo": resumo}
    except Exception as e:  # planilha, rede ou banco: mostra na tela
        estado = {"status": "erro", "error": str(e)}
    with IMPORTACAO_URS_LOCK:
        IMPORTACAO_URS_JOBS[job_id].update(estado, fim=time.time())
    # A automática não vai pra auditoria (seriam ~4 registros por dia sem
    # ação de ninguém); a manual sim.
    if estado["status"] == "concluido" and usuario.get("app_usuario_id"):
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
    rodando). -> (job_id, ja_rodando)."""
    with IMPORTACAO_URS_LOCK:
        rodando = next((jid for jid, j in IMPORTACAO_URS_JOBS.items() if j["status"] == "rodando"), None)
        if rodando:
            return rodando, True
        job_id = uuid.uuid4().hex
        IMPORTACAO_URS_JOBS[job_id] = {"status": "rodando", "inicio": time.time(), "automatica": usuario is None}
    usuario = usuario or {"app_usuario_nome": "Importação automática"}
    threading.Thread(target=_executar_importacao, args=(job_id, completo, usuario), daemon=True).start()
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
    with IMPORTACAO_URS_LOCK:
        job = IMPORTACAO_URS_JOBS.get(job_id)
        if not job:
            return jsonify(ok=False, error="Importação não encontrada (o servidor pode ter reiniciado)."), 404
        return jsonify(ok=True, **job)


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
