"""API externa (2026-12-09): leitura do cadastro de clientes por OUTROS
sistemas internos da Systemsat, sem login de usuário.

- Somente leitura (só GET). Nada aqui grava no banco.
- Autenticação por chave: cabeçalho `Authorization: Bearer <chave>` (ou
  `X-API-Key: <chave>`). As chaves vêm da variável de ambiente
  `API_EXTERNA_CHAVES`, no formato `nome:chave,nome2:chave2`. O nome
  identifica o sistema consumidor no log; revogar = tirar o par da variável.
  Sem a variável, a API responde 503 (desligada).
- Contrato próprio e versionado (/api/externa/v1/...): os campos são
  escolhidos aqui, de propósito — mudar a tela ou o `_cliente_para_dict`
  interno não pode quebrar quem consome. Fora do contrato: valores
  financeiros, contato do decisor, dados crus da planilha de CS, marcos.
- O login de sessão (app.exigir_login_app) deixa /api/externa/ passar; a
  proteção é o `before_request` deste blueprint.
"""
import hmac
import os

from flask import Blueprint, current_app, g, jsonify, request

import clientes_sql
from rotas.comum import _sou_admin

bp = Blueprint("api_externa", __name__, url_prefix="/api/externa/v1")
# Painel de documentação (Configurações → Integrações → API): rota INTERNA,
# com login de usuário e só admin — fora de /api/externa/ de propósito, para
# não herdar a liberação de login nem a autenticação por chave.
bp_painel = Blueprint("api_externa_painel", __name__)

PREFIXO = "/api/externa/"
BASE_V1 = "/api/externa/v1"
FASES = ("implantacao", "onboarding", "ongoing")


def carregar_chaves(valor=None):
    """{chave: nome do consumidor} a partir de API_EXTERNA_CHAVES. Par sem
    nome ou sem chave é ignorado."""
    if valor is None:
        valor = os.environ.get("API_EXTERNA_CHAVES", "")
    chaves = {}
    for par in valor.split(","):
        nome, _, chave = par.strip().partition(":")
        if nome.strip() and chave.strip():
            chaves[chave.strip()] = nome.strip()
    return chaves


def _chave_da_requisicao():
    auth = request.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.headers.get("X-API-Key", "").strip()


def _consumidor(chave_recebida, chaves):
    """Nome do consumidor dono da chave, ou None. Compara todas as chaves em
    tempo constante (não revela por tempo de resposta qual chave quase bateu)."""
    achado = None
    for chave, nome in chaves.items():
        if hmac.compare_digest(chave.encode(), chave_recebida.encode()):
            achado = nome
    return achado


@bp.before_request
def _autenticar():
    chaves = carregar_chaves()
    if not chaves:
        return jsonify(ok=False, error="API externa não configurada."), 503
    recebida = _chave_da_requisicao()
    consumidor = _consumidor(recebida, chaves) if recebida else None
    if not consumidor:
        return jsonify(ok=False, error="Chave de API ausente ou inválida."), 401
    g.api_consumidor = consumidor
    # Só o caminho (sem query string) e o NOME do consumidor — nunca a chave.
    current_app.logger.info("api_externa: %s %s (%s)", request.method, request.path, consumidor)
    return None


@bp.after_request
def _sem_cache(resposta):
    resposta.headers["Cache-Control"] = "no-store"
    return resposta


def _verdadeiro(valor):
    return (valor or "").strip().lower() in ("1", "true", "sim")


@bp.route("/clientes", methods=["GET"])
def listar_clientes():
    """Lista de clientes. Filtros (query string, todos opcionais):
    `fase` = implantacao|onboarding|ongoing; `incluir_churn` = 1 para trazer
    também os cancelados (padrão: só ativos, como o resto do sistema)."""
    fase = (request.args.get("fase") or "").strip().lower() or None
    if fase and fase not in FASES:
        return jsonify(ok=False, error=f"fase inválida — use uma de: {', '.join(FASES)}."), 400
    clientes = clientes_sql.listar_clientes_api_externa(
        incluir_churn=_verdadeiro(request.args.get("incluir_churn")), fase=fase,
    )
    return jsonify(ok=True, total=len(clientes), clientes=clientes)


@bp.route("/clientes/<idcentral>", methods=["GET"])
def buscar_cliente(idcentral):
    """Um cliente pelo ID Central (inclusive cancelado — vem com em_churn)."""
    cliente = clientes_sql.buscar_cliente_api_externa(idcentral.strip())
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, cliente=cliente)


@bp_painel.route("/api/admin/api-externa", methods=["GET"])
def painel_api_externa():
    """Status, NOMES dos sistemas com chave (nunca o valor das chaves) e os
    campos do contrato (mesma constante que a API usa)."""
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores."), 403
    sistemas = sorted(set(carregar_chaves().values()), key=str.lower)
    return jsonify(
        ok=True,
        ligada=bool(sistemas),
        sistemas=sistemas,
        base=BASE_V1,
        fases=list(FASES),
        campos=clientes_sql.campos_api_externa(),
    )
