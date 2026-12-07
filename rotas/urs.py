"""URs por cliente (ver urs_sql.py): importação manual (só admin) e leitura
pra Ficha. O comando `flask importar-urs` fica em app.py."""
from flask import Blueprint, jsonify, request

import clientes_sql
import urs_sql
from auditoria import registrar_acao
from rotas.comum import _sou_admin

bp = Blueprint("urs", __name__)

PERIODOS_CRESCIMENTO = (7, 30, 90)


@bp.route("/api/admin/urs/importar", methods=["POST"])
def importar_urs():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem importar URs."), 403
    completo = bool((request.get_json(silent=True) or {}).get("completo"))
    try:
        resumo = urs_sql.importar_urs(completo=completo)
    except urs_sql.ErroPlanilhaUrs as e:
        return jsonify(ok=False, error=str(e)), 502
    registrar_acao(
        acao="importar", entidade_tipo="urs", entidade_id=0, entidade_nome="Planilha de URs",
        titulo=(f"URs importadas: {resumo['comunicacao']['gravadas']} de comunicação, "
                f"{resumo['base']['gravadas']} de base"),
    )
    return jsonify(ok=True, resumo=resumo)


@bp.route("/api/urs/ultimas", methods=["GET"])
def ultimas_urs_todos():
    return jsonify(ok=True, urs={str(k): v for k, v in urs_sql.ultimas_urs_todos().items()})


def _cliente_ou_404(cliente_id):
    return clientes_sql.buscar_cliente_por_id(cliente_id)


@bp.route("/api/clientes/<int:cliente_id>/urs", methods=["GET"])
def urs_cliente(cliente_id):
    if not _cliente_ou_404(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, **urs_sql.ultimas_urs_cliente(cliente_id))


@bp.route("/api/clientes/<int:cliente_id>/urs/crescimento", methods=["GET"])
def crescimento_urs_cliente(cliente_id):
    if not _cliente_ou_404(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    dias = request.args.get("dias", 30, type=int)
    if dias not in PERIODOS_CRESCIMENTO:
        dias = 30
    return jsonify(ok=True, crescimento=urs_sql.crescimento_urs(cliente_id, dias=dias))


@bp.route("/api/clientes/<int:cliente_id>/urs/historico", methods=["GET"])
def historico_urs_cliente(cliente_id):
    if not _cliente_ou_404(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, **urs_sql.historico_urs(cliente_id, desde=urs_sql._para_data(request.args.get("desde"))))


@bp.route("/api/admin/urs/sem-cliente", methods=["GET"])
def bases_sem_cliente():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores."), 403
    return jsonify(ok=True, bases=urs_sql.bases_sem_cliente())


@bp.route("/api/admin/urs/vincular", methods=["POST"])
def vincular_base():
    """Preenche o base_ssx de um cliente EXISTENTE e liga as linhas da base.
    Nunca cria cliente. Cliente que já tem outra base é recusado (trocar a
    base de um cliente é na Ficha, de propósito)."""
    if not _sou_admin():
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
