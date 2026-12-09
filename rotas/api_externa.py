"""API externa (2026-12-09): leitura do cadastro de clientes por OUTROS
sistemas internos da Systemsat, sem login de usuário.

- Somente leitura (só GET). Nada aqui grava no banco.
- Autenticação por chave: cabeçalho `Authorization: Bearer <chave>` (ou
  `X-API-Key: <chave>`). Duas origens de chave, as duas valem:
  * banco (`api_chaves_sql`), criadas e revogadas em Configurações →
    Integrações → API → Chaves — o caminho definitivo;
  * variável `API_EXTERNA_CHAVES` (`nome:chave,nome2:chave2`) — só durante a
    transição, até as chaves dela serem recriadas na tela.
  O nome identifica o sistema no log. Sem nenhuma chave ativa (em nenhuma
  das duas origens), a API responde 503 (desligada).
- Contrato próprio e versionado (/api/externa/v1/...): os campos são
  escolhidos aqui, de propósito — mudar a tela ou o `_cliente_para_dict`
  interno não pode quebrar quem consome. Fora do contrato: valores
  financeiros, contato do decisor, dados crus da planilha de CS, marcos.
- O login de sessão (app.exigir_login_app) deixa /api/externa/ passar; a
  proteção é o `before_request` deste blueprint.
"""
import hmac
import os

from flask import Blueprint, current_app, g, jsonify, request, session

import api_chaves_sql
import clientes_sql
from auditoria import registrar_acao
from permissoes import pode_area_config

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


def api_ligada(chaves_variavel=None):
    """Ligada = pelo menos uma chave ativa, no banco ou na variável."""
    if chaves_variavel is None:
        chaves_variavel = carregar_chaves()
    return bool(chaves_variavel) or bool(api_chaves_sql.nomes_ativos())


def _identificar(recebida, chaves_variavel):
    """(nome, origem) do dono da chave, ou None. Banco primeiro (e registra o
    último uso, no máximo a cada 5 min); depois a variável."""
    achado = api_chaves_sql.consumidor_da_chave(recebida)
    if achado:
        chave_id, nome, ultimo_uso = achado
        try:
            api_chaves_sql.registrar_uso(chave_id, ultimo_uso)
        except Exception:
            # Último uso é só informativo: nunca derruba a chamada.
            current_app.logger.exception("api_externa: falha ao registrar último uso (%s)", nome)
        return nome, "banco"
    nome = _consumidor(recebida, chaves_variavel)
    return (nome, "variavel") if nome else None


@bp.before_request
def _autenticar():
    chaves_variavel = carregar_chaves()
    recebida = _chave_da_requisicao()
    identificado = _identificar(recebida, chaves_variavel) if recebida else None
    if not identificado:
        if not api_ligada(chaves_variavel):
            return jsonify(ok=False, error="API externa não configurada."), 503
        return jsonify(ok=False, error="Chave de API ausente ou inválida."), 401
    consumidor, origem = identificado
    g.api_consumidor = consumidor
    # Só o caminho (sem query string), o NOME do consumidor e a origem da
    # chave — nunca a chave.
    current_app.logger.info("api_externa: %s %s (%s, %s)", request.method, request.path, consumidor, origem)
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
    if not pode_area_config("config-integracoes"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    nomes = list(carregar_chaves().values()) + api_chaves_sql.nomes_ativos()
    sistemas = sorted({n.strip().lower(): n for n in nomes}.values(), key=str.lower)
    return jsonify(
        ok=True,
        ligada=bool(sistemas),
        sistemas=sistemas,
        base=BASE_V1,
        fases=list(FASES),
        campos=clientes_sql.campos_api_externa(),
    )


# --- Aba Chaves (Configurações → Integrações → API → Chaves) -----------------
# Só admin. Nenhuma destas rotas devolve chave, a não ser a resposta de
# criação (uma única vez). Criar e revogar vão para a auditoria.

def _somente_admin():
    if not pode_area_config("config-integracoes"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    return None


@bp_painel.route("/api/admin/api-externa/chaves", methods=["GET"])
def listar_chaves_api():
    barrado = _somente_admin()
    if barrado:
        return barrado
    variavel = carregar_chaves()
    nomes_variavel = {api_chaves_sql.normalizar_nome(n) for n in variavel.values()}
    chaves = []
    nomes_banco_ativos = set()
    for item in api_chaves_sql.listar_chaves():
        item["origem"] = "banco"
        item["tambem_na_variavel"] = item["ativa"] and api_chaves_sql.normalizar_nome(item["nome"]) in nomes_variavel
        if item["ativa"]:
            nomes_banco_ativos.add(api_chaves_sql.normalizar_nome(item["nome"]))
        chaves.append(item)
    da_variavel = []
    for chave, nome in variavel.items():
        da_variavel.append({
            "id": None, "nome": nome, "prefixo": chave[:api_chaves_sql.TAMANHO_PREFIXO],
            "criada_em": None, "criada_por": "", "revogada_em": None, "revogada_por": "",
            "ultimo_uso_em": None, "ativa": True, "origem": "variavel",
            "tambem_no_banco": api_chaves_sql.normalizar_nome(nome) in nomes_banco_ativos,
        })
    da_variavel.sort(key=lambda c: c["nome"].lower())
    resposta = jsonify(ok=True, chaves=chaves + da_variavel)
    resposta.headers["Cache-Control"] = "no-store"
    return resposta


@bp_painel.route("/api/admin/api-externa/chaves", methods=["POST"])
def criar_chave_api():
    barrado = _somente_admin()
    if barrado:
        return barrado
    nome = (request.get_json(silent=True) or {}).get("nome", "")
    try:
        item, chave = api_chaves_sql.criar_chave(
            nome, session.get("app_usuario_id", ""), session.get("app_usuario_nome", ""))
    except api_chaves_sql.NomeInvalidoError as e:
        return jsonify(ok=False, error=str(e)), 400
    except api_chaves_sql.NomeEmUsoError as e:
        return jsonify(ok=False, error=str(e)), 409
    registrar_acao(acao="criar", entidade_tipo="api_chave", entidade_id=str(item["id"]),
                   entidade_nome=item["nome"], titulo=f'Chave da API criada para "{item["nome"]}"',
                   metadados={"prefixo": item["prefixo"]})
    item["origem"] = "banco"
    resposta = jsonify(ok=True, chave=chave, item=item)
    resposta.headers["Cache-Control"] = "no-store"
    return resposta, 201


@bp_painel.route("/api/admin/api-externa/chaves/<int:chave_id>/revogar", methods=["POST"])
def revogar_chave_api(chave_id):
    barrado = _somente_admin()
    if barrado:
        return barrado
    item, revogou = api_chaves_sql.revogar_chave(
        chave_id, session.get("app_usuario_id", ""), session.get("app_usuario_nome", ""))
    if item is None:
        return jsonify(ok=False, error="Chave não encontrada."), 404
    if revogou:
        registrar_acao(acao="revogar", entidade_tipo="api_chave", entidade_id=str(chave_id),
                       entidade_nome=item["nome"], titulo=f'Chave da API revogada: "{item["nome"]}"',
                       metadados={"prefixo": item["prefixo"]})
    item["origem"] = "banco"
    return jsonify(ok=True, item=item)
