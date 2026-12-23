"""Projetos, migrações, modelos e veículos por migração e verificação de
comunicação SSX.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import logging
import queue
import re
import threading
import time
from datetime import datetime

import requests
from googleapiclient.errors import HttpError
from flask import Blueprint, current_app, jsonify, request

import cliente_eventos_sql
import clientes_sql
import credenciais_sql
import jobs_sql
import migracao_etapas
import migracoes_sql
import planilha_migracao
import projetos_sql
import ssx_veiculos_sync
from auditoria import diff_campos, registrar_acao

from rotas.comum import (
    _cache_api_obter, MIGRACAO_ETAPA_PADRAO, MIGRACAO_ETAPAS, _para_int, requer_operador,
    resposta_status_job, _sou_admin, STATUS_MIGRACAO_PADRAO, STATUS_VEICULO_VALIDOS,
    _usuario_atual_nome, _usuario_id_sessao,
)
from rotas.ssx import _autenticar_ssx, requisicao_padrao

bp = Blueprint("migracao", __name__)


def _token_para_cliente(cliente_id):
    """Autentica na SSX usando a credencial já salva no cliente
    (`CredencialCliente` — Ficha do Cliente > Credencial SSX), sem depender
    de sessão nem de um login manual avulso. Usado pelas rotas de
    Sincronização de Veículos/Verificação de Comunicação, que rodam dentro da
    Ficha de um cliente específico — diferente de `_token_para`, que serve
    Ferramentas Auxiliares (login avulso, sem cliente fixo).
    Retorna (token, None, None) se ok, ou (None, resposta_jsonify, status) se não."""
    cred = credenciais_sql.obter_credencial_cliente(cliente_id)
    if not cred or not cred.get("login") or not cred.get("senha"):
        return None, jsonify(
            ok=False,
            error="Esse cliente ainda não tem uma credencial SSX salva (Ficha do Cliente > Credencial SSX).",
        ), 400
    token, erro = _autenticar_ssx(cred["login"], cred["senha"])
    if erro:
        return None, jsonify(ok=False, error=f"Falha ao autenticar com a credencial salva: {erro}"), 502
    return token, None, None


CAMPOS_MIGRACAO_ATTEMPT_PADRAO = {
    "plataforma_origem": "",
    "link_planilha": "",
    # Acesso que o cliente passa pra gente exportar os dados dele da plataforma
    # de origem (ex.: outro rastreador) — usado no card de acesso rápido da
    # aba Migração da Ficha (botão "Abrir plataforma" + copiar login/senha).
    "link_acesso_origem": "",
    "login_acesso_origem": "",
    "senha_acesso_origem": "",
    "qtd_clientes": 0,
    "qtd_placas": 0,
    "percentual_migracao": 0,
    "etapa": MIGRACAO_ETAPA_PADRAO,
    "status": STATUS_MIGRACAO_PADRAO,
    "data_inicio": "",
    "data_fim": "",
    "motivo": "",
}


STATUS_PROJETO_ROTULOS = {
    "planejado": "Planejado", "em_andamento": "Em andamento", "paralisado": "Paralisado",
    "concluido": "Concluído", "cancelado": "Cancelado",
}
ESTADO_ETAPA_ROTULOS = {"pendente": "Pendente", "em_andamento": "Em andamento", "concluido": "Concluído"}
ROTULOS_PROJETO = {
    "titulo": "Título", "status": "Status", "qtd_placas": "Quantidade de placas",
    "hardware": "Hardware", "prazo": "Prazo", "o_que_falta": "O que falta",
    "motivo_parado": "Por que parou", "anotacoes": "Anotações gerais",
    "data_inicio": "Início", "data_fim": "Fim",
}
_RE_DATA_ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _projeto_do_cliente(cliente_id, projeto_id):
    projeto = projetos_sql.buscar_projeto(projeto_id)
    if not projeto or projeto["cliente_id"] != cliente_id:
        return None
    return projeto


def _validar_campos_projeto(data, atual=None):
    """Lê do JSON só os campos enviados e valida. Devolve (campos, erro)."""
    campos = {}
    for campo in ("titulo", "hardware", "o_que_falta", "motivo_parado", "anotacoes"):
        if campo in data:
            campos[campo] = str(data.get(campo) or "").strip()
    for campo in ("prazo", "data_inicio"):
        if campo in data:
            valor = str(data.get(campo) or "").strip()
            if valor and not _RE_DATA_ISO.match(valor):
                return None, "Data inválida (use AAAA-MM-DD)."
            campos[campo] = valor
    if "qtd_placas" in data:
        bruto = data.get("qtd_placas")
        if bruto in (None, ""):
            campos["qtd_placas"] = None
        else:
            try:
                campos["qtd_placas"] = max(0, int(float(bruto)))
            except (TypeError, ValueError):
                return None, "Quantidade de placas inválida."
    if "status" in data:
        status = str(data.get("status") or "").strip()
        if status in projetos_sql.STATUS_ENCERRADOS:
            return None, "Pra concluir ou cancelar, use Encerrar projeto."
        if status not in projetos_sql.STATUS_ATIVOS:
            return None, "Status inválido."
        campos["status"] = status

    final = {**(atual or {}), **campos}
    if not (final.get("titulo") or "").strip():
        return None, "Informe o título do projeto."
    if final.get("status") == "paralisado" and not (final.get("motivo_parado") or "").strip():
        return None, "Informe por que o projeto parou."
    return campos, None


def _valor_legivel_projeto(campo, valor):
    if campo == "status":
        return STATUS_PROJETO_ROTULOS.get(valor, valor)
    return valor


def _mudancas_projeto(antes, depois):
    legivel = lambda d: {c: _valor_legivel_projeto(c, d.get(c)) for c in ROTULOS_PROJETO}
    return diff_campos(legivel(antes), legivel(depois), ROTULOS_PROJETO)


def _auditar_projeto(cliente, projeto, acao, titulo, mudancas=None):
    registrar_acao(
        acao=acao, entidade_tipo="projeto", entidade_id=str(projeto["id"]),
        entidade_nome=projeto["titulo"], mudancas=mudancas, titulo=titulo,
        cliente_id=cliente["id"], idcentral=cliente.get("idcentral", ""),
        cliente_nome=cliente.get("cliente", ""), metadados={"titulo": titulo},
    )


def _evento_projeto(cliente_id, projeto, titulo, descricao="", tag=""):
    """Marco do projeto como acontecimento na Timeline do cliente (setor CS)."""
    cliente_eventos_sql.criar_evento(cliente_id, {
        "setor": "CS",
        "titulo": titulo,
        "descricao": descricao,
        "data": time.strftime("%Y-%m-%d"),
        "responsavel": _usuario_atual_nome(),
        "tag": tag,
        "origem_tipo": "projeto",
        "origem_id": str(projeto["id"]),
    })
    cliente_eventos_sql.recalcular_ultima_acao(cliente_id)


def _evento_mudanca_status(cliente_id, antes, depois):
    """Acontecimento de transição de status entre os ativos."""
    de, para = antes["status"], depois["status"]
    if de == para:
        return
    nome = depois["titulo"]
    if para == "paralisado":
        _evento_projeto(cliente_id, depois, f"Projeto paralisado: {nome}", f"Por que parou: {depois['motivo_parado']}")
    elif para == "em_andamento" and de == "paralisado":
        _evento_projeto(cliente_id, depois, f"Projeto retomado: {nome}")
    elif para == "em_andamento":
        _evento_projeto(cliente_id, depois, f"Projeto iniciado: {nome}")


@bp.route("/api/projetos", methods=["GET"])
def listar_todos_projetos():
    return jsonify(
        ok=True, projetos=projetos_sql.listar_todos_projetos(),
        dias_sem_movimentacao=projetos_sql.DIAS_SEM_MOVIMENTACAO,
    )


@bp.route("/api/clientes/<int:cliente_id>/projetos", methods=["GET"])
def listar_projetos_cliente(cliente_id):
    if not clientes_sql.buscar_cliente_por_id(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(
        ok=True, projetos=projetos_sql.listar_projetos_cliente(cliente_id),
        dias_sem_movimentacao=projetos_sql.DIAS_SEM_MOVIMENTACAO,
    )


@bp.route("/api/clientes/<int:cliente_id>/projetos", methods=["POST"])
@requer_operador
def criar_projeto_cliente(cliente_id):
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    data = request.get_json(silent=True) or {}
    campos, erro = _validar_campos_projeto(data, {"status": "planejado"})
    if erro:
        return jsonify(ok=False, error=erro), 400
    projeto = projetos_sql.criar_projeto(cliente_id, campos, _usuario_atual_nome())
    _auditar_projeto(
        cliente, projeto, "criar", f"Projeto criado: {projeto['titulo']}",
        _mudancas_projeto({}, projeto),
    )
    _evento_projeto(cliente_id, projeto, f"Novo projeto: {projeto['titulo']}", tag="Novo projeto")
    _evento_mudanca_status(cliente_id, {**projeto, "status": "planejado"}, projeto)
    return jsonify(ok=True, projeto=projeto)


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>", methods=["PUT"])
@requer_operador
def editar_projeto_cliente(cliente_id, projeto_id):
    antes = _projeto_do_cliente(cliente_id, projeto_id)
    if not antes:
        return jsonify(ok=False, error="Projeto não encontrado."), 404
    data = request.get_json(silent=True) or {}
    campos, erro = _validar_campos_projeto(data, antes)
    if erro:
        return jsonify(ok=False, error=erro), 400
    mudancas = _mudancas_projeto(antes, {**antes, **campos})
    if not mudancas:
        return jsonify(ok=True, projeto=antes)
    depois = projetos_sql.editar_projeto(projeto_id, campos, _usuario_atual_nome())
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    _auditar_projeto(cliente, depois, "editar", f"Projeto editado: {depois['titulo']}", mudancas)
    _evento_mudanca_status(cliente_id, antes, depois)
    return jsonify(ok=True, projeto=depois)


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>/encerrar", methods=["POST"])
@requer_operador
def encerrar_projeto_cliente(cliente_id, projeto_id):
    antes = _projeto_do_cliente(cliente_id, projeto_id)
    if not antes:
        return jsonify(ok=False, error="Projeto não encontrado."), 404
    data = request.get_json(silent=True) or {}
    status = str(data.get("status", "")).strip()
    if status not in projetos_sql.STATUS_ENCERRADOS:
        return jsonify(ok=False, error="Informe se o projeto foi concluído ou cancelado."), 400
    campos = {"status": status, "data_fim": time.strftime("%Y-%m-%d")}
    depois = projetos_sql.editar_projeto(projeto_id, campos, _usuario_atual_nome())
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    verbo = "concluído" if status == "concluido" else "cancelado"
    _auditar_projeto(
        cliente, depois, "concluir" if status == "concluido" else "cancelar",
        f"Projeto {verbo}: {depois['titulo']}", _mudancas_projeto(antes, depois),
    )
    motivo = str(data.get("motivo", "")).strip()
    _evento_projeto(cliente_id, depois, f"Projeto {verbo}: {depois['titulo']}", motivo)
    return jsonify(ok=True, projeto=depois)


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>/reabrir", methods=["POST"])
@requer_operador
def reabrir_projeto_cliente(cliente_id, projeto_id):
    antes = _projeto_do_cliente(cliente_id, projeto_id)
    if not antes:
        return jsonify(ok=False, error="Projeto não encontrado."), 404
    if antes["ativo"]:
        return jsonify(ok=False, error="Esse projeto já está ativo."), 400
    depois = projetos_sql.editar_projeto(
        projeto_id, {"status": "em_andamento", "data_fim": ""}, _usuario_atual_nome(),
    )
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    _auditar_projeto(cliente, depois, "reabrir", f"Projeto reaberto: {depois['titulo']}", _mudancas_projeto(antes, depois))
    _evento_projeto(cliente_id, depois, f"Projeto reaberto: {depois['titulo']}")
    return jsonify(ok=True, projeto=depois)


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>", methods=["DELETE"])
@requer_operador
def excluir_projeto_cliente(cliente_id, projeto_id):
    """Só adm — no uso normal, projeto não se apaga: cancela. O rastro no
    log_auditoria e os acontecimentos da Timeline ficam."""
    if not _sou_admin():
        return jsonify(ok=False, error="Só administrador pode excluir projeto. Use Cancelar."), 403
    projeto = _projeto_do_cliente(cliente_id, projeto_id)
    if not projeto:
        return jsonify(ok=False, error="Projeto não encontrado."), 404
    projetos_sql.excluir_projeto(projeto_id)
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    _auditar_projeto(cliente, projeto, "excluir", f"Projeto excluído: {projeto['titulo']}")
    return jsonify(ok=True)


def _validar_etapa(data, parcial):
    campos = {}
    if "nome" in data or not parcial:
        nome = str(data.get("nome") or "").strip()
        if not nome:
            return None, "Informe o nome da etapa."
        campos["nome"] = nome
    if "data" in data:
        valor = str(data.get("data") or "").strip()
        if valor and not _RE_DATA_ISO.match(valor):
            return None, "Data inválida (use AAAA-MM-DD)."
        campos["data"] = valor
    if "estado" in data:
        estado = str(data.get("estado") or "").strip()
        if estado not in projetos_sql.ESTADOS_ETAPA:
            return None, "Estado da etapa inválido."
        campos["estado"] = estado
    if "observacao" in data:
        campos["observacao"] = str(data.get("observacao") or "").strip()
    return campos, None


def _etapa_do_projeto(projeto, etapa_id):
    return next((e for e in projeto["etapas"] if e["id"] == etapa_id), None)


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>/etapas", methods=["POST"])
@requer_operador
def criar_etapa_projeto(cliente_id, projeto_id):
    projeto = _projeto_do_cliente(cliente_id, projeto_id)
    if not projeto:
        return jsonify(ok=False, error="Projeto não encontrado."), 404
    campos, erro = _validar_etapa(request.get_json(silent=True) or {}, parcial=False)
    if erro:
        return jsonify(ok=False, error=erro), 400
    etapa = projetos_sql.criar_etapa(projeto_id, campos["nome"], campos.get("data", ""), _usuario_atual_nome())
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    _auditar_projeto(
        cliente, projeto, "criar_etapa", f"Etapa adicionada: {etapa['nome']}",
        [{"campo": "etapa", "rotulo": "Etapa", "valor_de": "", "valor_para": etapa["nome"]}],
    )
    return jsonify(ok=True, etapa=etapa, projeto=projetos_sql.buscar_projeto(projeto_id))


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>/etapas/<int:etapa_id>", methods=["PUT"])
@requer_operador
def editar_etapa_projeto(cliente_id, projeto_id, etapa_id):
    projeto = _projeto_do_cliente(cliente_id, projeto_id)
    antes = projeto and _etapa_do_projeto(projeto, etapa_id)
    if not antes:
        return jsonify(ok=False, error="Etapa não encontrada."), 404
    campos, erro = _validar_etapa(request.get_json(silent=True) or {}, parcial=True)
    if erro:
        return jsonify(ok=False, error=erro), 400
    legivel = lambda e: {**e, "estado": ESTADO_ETAPA_ROTULOS.get(e["estado"], e["estado"])}
    rotulos = {"nome": "Nome", "estado": "Estado", "data": "Data", "observacao": "Observação"}
    mudancas = diff_campos(legivel(antes), legivel({**antes, **campos}), rotulos)
    if not mudancas:
        return jsonify(ok=True, etapa=antes, projeto=projeto)
    for m in mudancas:
        m["rotulo"] = f"{antes['nome']} — {m['rotulo']}"
    etapa = projetos_sql.editar_etapa(etapa_id, campos, _usuario_atual_nome())
    if etapa["estado"] == "concluido" and antes["estado"] != "concluido":
        titulo = f"Etapa concluída: {etapa['nome']}"
    else:
        titulo = f"Etapa alterada: {etapa['nome']}"
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    _auditar_projeto(cliente, projeto, "editar_etapa", titulo, mudancas)
    return jsonify(ok=True, etapa=etapa, projeto=projetos_sql.buscar_projeto(projeto_id))


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>/etapas/<int:etapa_id>", methods=["DELETE"])
@requer_operador
def excluir_etapa_projeto(cliente_id, projeto_id, etapa_id):
    projeto = _projeto_do_cliente(cliente_id, projeto_id)
    etapa = projeto and _etapa_do_projeto(projeto, etapa_id)
    if not etapa:
        return jsonify(ok=False, error="Etapa não encontrada."), 404
    projetos_sql.excluir_etapa(etapa_id, _usuario_atual_nome())
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    _auditar_projeto(
        cliente, projeto, "excluir_etapa", f"Etapa excluída: {etapa['nome']}",
        [{"campo": "etapa", "rotulo": "Etapa", "valor_de": etapa["nome"], "valor_para": ""}],
    )
    return jsonify(ok=True, projeto=projetos_sql.buscar_projeto(projeto_id))


@bp.route("/api/clientes/<int:cliente_id>/projetos/<int:projeto_id>/historico", methods=["GET"])
def historico_projeto_cliente(cliente_id, projeto_id):
    if not _projeto_do_cliente(cliente_id, projeto_id):
        return jsonify(ok=False, error="Projeto não encontrado."), 404
    return jsonify(ok=True, historico=projetos_sql.listar_historico_projeto(projeto_id))


RESULTADOS_MIGRACAO = {"concluida": "Concluída", "concluida_pendencias": "Concluída com pendências"}


def _evento_migracao(cliente_id, migracao_id, titulo, descricao=""):
    """Acontecimento de Migração na Timeline do cliente (2026-12-14): setor e
    tag "Migração" (verde-limão). Tudo que acontece com a migração passa por
    aqui — início, cada mudança de etapa no Kanban, paralisação (com o
    motivo), finalização e cancelamento."""
    cliente_eventos_sql.criar_evento(cliente_id, {
        "setor": "Migração",
        "titulo": titulo,
        "descricao": descricao,
        "data": time.strftime("%Y-%m-%d"),
        "responsavel": _usuario_atual_nome(),
        "tag": "Migração",
        "origem_tipo": "migracao",
        "origem_id": str(migracao_id),
    })
    cliente_eventos_sql.recalcular_ultima_acao(cliente_id)


@bp.route("/api/clientes/<int:cliente_id>/migracoes", methods=["GET"])
def listar_migracoes_cliente(cliente_id):
    if not clientes_sql.buscar_cliente_por_id(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, migracoes=migracoes_sql.listar_migracoes(cliente_id))


@bp.route("/api/clientes/<int:cliente_id>/migracoes", methods=["POST"])
def iniciar_migracao_cliente(cliente_id):
    """Cria a migração ATIVA de um cliente já cadastrado ("+ Adicionar
    migração" do Controle de Migração ou "Iniciar migração" da Ficha) — o
    resto (plataforma, planilha, acesso) é preenchido depois, na aba Migração
    da Ficha. Só uma ativa por vez: recusa se já existir uma em andamento."""
    if not clientes_sql.buscar_cliente_por_id(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if migracoes_sql.tem_migracao_em_andamento(cliente_id):
        return jsonify(ok=False, error="Esse cliente já tem uma migração em andamento."), 400
    data = request.get_json(force=True) or {}
    migracao = migracoes_sql.iniciar_migracao(
        cliente_id,
        str(data.get("plataforma_origem", "")).strip(),
        str(data.get("link_planilha", "")).strip(),
        time.strftime("%Y-%m-%d"),
    )
    _evento_migracao(
        cliente_id, migracao["id"], "Migração iniciada",
        f"Etapa: {migracao_etapas.rotulo_etapa(migracao['etapa'])}",
    )
    return jsonify(ok=True, migracao=migracao)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/etapa", methods=["POST"])
def mover_etapa_migracao(cliente_id, migracao_id):
    """Move o card no Kanban de Migração (manual, arrastando). Só migração
    ativa. "Paralisada" exige o motivo. Cada mudança vira acontecimento na
    Timeline do cliente; sair de Paralisada registra "retomada"."""
    atual = migracoes_sql.buscar_migracao(migracao_id)
    if not atual or atual["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    return _mover_etapa(atual)


def _migracao_fora_do_crm_ou_404(migracao_id):
    atual = migracoes_sql.buscar_migracao(migracao_id)
    if not atual or atual["cliente_id"] is not None:
        return None, (jsonify(ok=False, error="Migração não encontrada."), 404)
    if atual["status"] != "em_andamento":
        return None, (jsonify(ok=False, error="Essa migração já foi encerrada e está no histórico — não pode mais ser alterada."), 400)
    return atual, None


# Empresa FORA DO CRM (2026-12-15): migração sem cliente (histórico
# importado). Mesmas ações do Kanban/Controle, sem Timeline (não há cliente).
@bp.route("/api/migracoes/<int:migracao_id>/etapa", methods=["POST"])
def mover_etapa_migracao_fora_crm(migracao_id):
    atual, erro = _migracao_fora_do_crm_ou_404(migracao_id)
    return erro or _mover_etapa(atual)


@bp.route("/api/migracoes/<int:migracao_id>/finalizar", methods=["POST"])
def finalizar_migracao_fora_crm(migracao_id):
    atual, erro = _migracao_fora_do_crm_ou_404(migracao_id)
    return erro or _finalizar(atual)


@bp.route("/api/migracoes/<int:migracao_id>/cancelar", methods=["POST"])
def cancelar_migracao_fora_crm(migracao_id):
    atual, erro = _migracao_fora_do_crm_ou_404(migracao_id)
    return erro or _cancelar(atual)


def _evento_se_tem_cliente(atual, titulo, descricao=""):
    if atual.get("cliente_id"):
        _evento_migracao(atual["cliente_id"], atual["id"], titulo, descricao)


def _mover_etapa(atual):
    migracao_id = atual["id"]
    if atual["status"] != "em_andamento":
        return jsonify(ok=False, error="Essa migração já foi encerrada."), 400
    data = request.get_json(silent=True) or {}
    etapa = str(data.get("etapa", "")).strip()
    if etapa not in MIGRACAO_ETAPAS:
        return jsonify(ok=False, error="Etapa inválida."), 400
    motivo = str(data.get("motivo", "")).strip()
    paralisada = migracao_etapas.MIGRACAO_ETAPA_PARALISADA
    if etapa == paralisada and not motivo:
        return jsonify(ok=False, error="Informe por que a migração está paralisada."), 400
    etapa_antes = migracao_etapas.etapa_atual(atual["etapa"])
    if etapa == etapa_antes:
        return jsonify(ok=True, migracao=atual, mudou=False)

    _, depois = migracoes_sql.mover_etapa(migracao_id, etapa, motivo)
    de, para = migracao_etapas.rotulo_etapa(etapa_antes), migracao_etapas.rotulo_etapa(etapa)
    if etapa == paralisada:
        _evento_se_tem_cliente(atual, "Migração paralisada", f"Estava em: {de}\nMotivo: {motivo}")
    elif etapa_antes == paralisada:
        _evento_se_tem_cliente(atual, f"Migração retomada: {para}",
                               f"Motivo da paralisação: {atual.get('motivo_paralisacao') or '—'}")
    else:
        _evento_se_tem_cliente(atual, f"Migração: {para}", f"Etapa anterior: {de}")
    # (o cache de /api/migracao/clientes é limpo sozinho depois de qualquer
    # POST/PUT/DELETE em /api — ver _cache_api_invalidar em app.py)
    return jsonify(ok=True, migracao=depois, mudou=True)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>", methods=["PUT"])
def editar_migracao_cliente(cliente_id, migracao_id):
    atual = migracoes_sql.buscar_migracao(migracao_id)
    if not atual or atual["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    data = request.get_json(force=True) or {}
    atualizacoes = {
        "plataforma_origem": str(data.get("plataforma_origem", atual.get("plataforma_origem", ""))).strip(),
        "link_planilha": str(data.get("link_planilha", atual.get("link_planilha", ""))).strip(),
        "link_acesso_origem": str(data.get("link_acesso_origem", atual.get("link_acesso_origem", ""))).strip(),
        "login_acesso_origem": str(data.get("login_acesso_origem", atual.get("login_acesso_origem", ""))).strip(),
        "senha_acesso_origem": str(data.get("senha_acesso_origem", atual.get("senha_acesso_origem", ""))).strip(),
        "qtd_clientes": _para_int(data.get("qtd_clientes", atual.get("qtd_clientes", 0))),
        "qtd_placas": _para_int(data.get("qtd_placas", atual.get("qtd_placas", 0))),
        "percentual_migracao": _para_float(data.get("percentual_migracao", atual.get("percentual_migracao", 0))),
        "responsavel_operacional": str(data.get("responsavel_operacional", atual.get("responsavel_operacional", ""))).strip(),
    }
    # A etapa NÃO muda por aqui (2026-12-14): só arrastando o card no Kanban
    # (POST .../etapa), que valida o motivo da paralisação e registra na
    # Timeline. Um "etapa" no corpo é ignorado.
    migracao = migracoes_sql.editar_migracao(migracao_id, atualizacoes)
    return jsonify(ok=True, dados=migracao)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/finalizar", methods=["POST"])
def finalizar_migracao_cliente(cliente_id, migracao_id):
    """Ação simples de "terminou": marca concluída com a data de hoje. Se
    tiver planilha vinculada, também renomeia (" - FINALIZADA") e move ela
    pra Migrações/Finalizadas no Drive — mas isso é best-effort: se o Drive
    falhar (ex.: planilha apagada manualmente), a migração é finalizada do
    mesmo jeito, só sem mexer no arquivo."""
    atual = migracoes_sql.buscar_migracao(migracao_id)
    if not atual or atual["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    return _finalizar(atual)


def _finalizar(atual):
    migracao_id = atual["id"]
    # Formulário de finalização (vai pro Histórico da Ficha): resultado +
    # resumo + pendências + data de término; quem finalizou e os números de
    # veículos são automáticos (congelados agora).
    data = request.get_json(silent=True) or {}
    resultado = str(data.get("resultado", "")).strip()
    if resultado not in RESULTADOS_MIGRACAO:
        return jsonify(ok=False, error="Informe o resultado da migração."), 400
    resumo = str(data.get("resumo", "")).strip()
    if not resumo:
        return jsonify(ok=False, error="Descreva o que aconteceu na migração."), 400
    pendencias = str(data.get("pendencias", "")).strip()
    if resultado == "concluida_pendencias" and not pendencias:
        return jsonify(ok=False, error="Descreva as pendências encontradas."), 400
    data_fim = str(data.get("data_fim", "")).strip() or time.strftime("%Y-%m-%d")
    try:
        datetime.strptime(data_fim, "%Y-%m-%d")
    except ValueError:
        return jsonify(ok=False, error="Data de término inválida."), 400
    snapshot = dict(
        migracoes_sql.snapshot_encerramento(migracao_id),
        plataforma_origem=atual.get("plataforma_origem", ""),
        link_planilha=atual.get("link_planilha", ""),
        etapa=atual.get("etapa", ""),
    )
    migracao = migracoes_sql.finalizar_migracao(
        migracao_id, data_fim, resultado=resultado, resumo=resumo, pendencias=pendencias,
        encerrado_por=_usuario_atual_nome(), snapshot=snapshot,
    )
    descricao = f"Resultado: {RESULTADOS_MIGRACAO[resultado]}\n{resumo}"
    if pendencias:
        descricao += f"\nPendências: {pendencias}"
    _evento_se_tem_cliente(atual, "Migração finalizada", descricao)
    link_planilha = atual.get("link_planilha")
    aviso_planilha = None
    if link_planilha:
        try:
            planilha_migracao.finalizar_planilha_migracao(link_planilha)
        except Exception as err:
            aviso_planilha = f"Migração finalizada, mas não consegui mover/renomear a planilha no Drive: {err}"
    resposta = dict(ok=True, status=migracao["status"], data_fim=migracao["data_fim"])
    if aviso_planilha:
        resposta["aviso"] = aviso_planilha
    return jsonify(**resposta)


def _criar_planilha_migracao_ou_erro(nome_cliente):
    """Chama planilha_migracao.criar_planilha_migracao e traduz os erros
    possíveis (credencial não configurada, modelo não compartilhado com a
    conta de serviço, etc.) numa mensagem que dá pra mostrar na tela.
    Devolve (link, None) ou (None, mensagem_de_erro)."""
    try:
        resultado = planilha_migracao.criar_planilha_migracao(nome_cliente)
    except planilha_migracao.PlanilhaMigracaoError as err:
        return None, str(err)
    except HttpError as err:
        return None, f"Erro do Google Drive ao copiar a planilha-modelo: {err}"
    except Exception as err:
        # Credencial malformada/sem permissão, timeout, etc. — qualquer coisa
        # que não seja um erro já tratado acima, mas não deve derrubar o request.
        return None, f"Erro ao conectar com o Google Drive: {err}"
    return resultado.get("webViewLink", ""), None


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/criar-planilha", methods=["POST"])
def criar_planilha_migracao_cliente(cliente_id, migracao_id):
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    # Trava também no servidor (não só escondendo o botão no front) — evita
    # criar uma planilha nova (e duplicar no Drive) por causa de clique
    # repetido/retry. "substituir" é o que o botão "Liberar edição" manda.
    data = request.get_json(silent=True) or {}
    if migracao.get("link_planilha") and not data.get("substituir"):
        return jsonify(
            ok=False,
            error="Essa migração já tem uma planilha vinculada. Libere a edição antes de criar outra.",
        ), 409
    link, erro = _criar_planilha_migracao_ou_erro(cliente.get("cliente", ""))
    if erro:
        return jsonify(ok=False, error=erro), 502
    migracoes_sql.atualizar_link_planilha(migracao_id, link)
    return jsonify(ok=True, link=link)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/cancelar", methods=["POST"])
def cancelar_migracao_cliente(cliente_id, migracao_id):
    """Cancela uma migração em andamento — só existe esse caminho (pela Ficha,
    Configurações de Migração); o cadastro do cliente não deixa mais editar ou
    remover uma migração já ativa, só ver e iniciar quando não houver nenhuma."""
    atual = migracoes_sql.buscar_migracao(migracao_id)
    if not atual or atual["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    return _cancelar(atual)


def _cancelar(atual):
    migracao_id = atual["id"]
    # silent=True (não force=True): a tela de Controle de Migração chama essa
    # rota sem corpo nenhum pra cancelar rápido (sem motivo) — force=True
    # estourava 400 do próprio Flask ao tentar decodificar corpo vazio como
    # JSON, antes mesmo de chegar aqui.
    data = request.get_json(silent=True) or {}
    snapshot = dict(
        migracoes_sql.snapshot_encerramento(migracao_id),
        plataforma_origem=atual.get("plataforma_origem", ""),
        link_planilha=atual.get("link_planilha", ""),
        etapa=atual.get("etapa", ""),
    )
    migracao = migracoes_sql.cancelar_migracao(
        migracao_id, time.strftime("%Y-%m-%d"), str(data.get("motivo", "")).strip(),
        encerrado_por=_usuario_atual_nome(), snapshot=snapshot,
    )
    _evento_se_tem_cliente(atual, "Migração cancelada",
                           f"Motivo: {migracao['motivo']}" if migracao.get("motivo") else "")
    return jsonify(ok=True, status=migracao["status"], data_fim=migracao["data_fim"], motivo=migracao["motivo"])


def _para_float(valor):
    try:
        return float(valor)
    except (TypeError, ValueError):
        return 0.0


PERCENTUAL_AUTOMATICO_LIGADO = False
_PERCENTUAL_TTL_SEGUNDOS = 300
_PERCENTUAL_EM_ATUALIZACAO = set()
# Última TENTATIVA por migração (deu certo ou não): planilha sem a aba
# "Migração", sem acesso etc. não é relida a cada abertura do Kanban.
_PERCENTUAL_TENTATIVA = {}
_PERCENTUAL_LOCK = threading.Lock()
# UMA planilha por vez, numa fila com um único trabalhador (2026-12-15).
# Antes era uma thread por migração, todas ao mesmo tempo: com o histórico
# importado (dezenas de migrações ativas com link), dezenas de clientes do
# Google em paralelo estouravam a memória do Render e o processo era morto
# a cada abertura do Controle de Migração.
_PERCENTUAL_FILA = queue.Queue()
_PERCENTUAL_TRABALHADOR = None
_log = logging.getLogger(__name__)


def _atualizar_percentual_migracao(cliente_id, migracao_id, link_planilha):
    try:
        valor = planilha_migracao.calcular_progresso_migracao(link_planilha)
        if valor is not None:
            migracoes_sql.atualizar_percentual(migracao_id, valor, time.time())
    except Exception:
        # Thread fora do request: current_app não existe aqui.
        _log.exception("Falha ao atualizar progresso da migração %s pela planilha", migracao_id)
    finally:
        with _PERCENTUAL_LOCK:
            _PERCENTUAL_EM_ATUALIZACAO.discard(migracao_id)
            _PERCENTUAL_TENTATIVA[migracao_id] = time.time()


def _trabalhador_percentual():
    while True:
        args = _PERCENTUAL_FILA.get()
        try:
            _atualizar_percentual_migracao(*args)
        finally:
            _PERCENTUAL_FILA.task_done()


def _percentual_migracao_para_lista(cliente_id, migracao_id, link_planilha, guardado, atualizado_em):
    """Devolve o % guardado na hora e, se estiver velho, põe a atualização
    pela planilha na fila (segundo plano, uma por vez) — o Kanban nunca
    espera a planilha."""
    global _PERCENTUAL_TRABALHADOR
    # DESLIGADO (2026-12-15, incidente de memória no Render): o Kanban não lê
    # mais a planilha sozinho. O % atualiza pelo "Importar da planilha" da
    # Ficha. Religar só depois de medir a memória em produção.
    if not PERCENTUAL_AUTOMATICO_LIGADO or not link_planilha:
        return guardado
    agora = time.time()
    if atualizado_em and agora - atualizado_em < _PERCENTUAL_TTL_SEGUNDOS:
        return guardado
    with _PERCENTUAL_LOCK:
        if migracao_id in _PERCENTUAL_EM_ATUALIZACAO:
            return guardado
        if agora - _PERCENTUAL_TENTATIVA.get(migracao_id, 0) < _PERCENTUAL_TTL_SEGUNDOS:
            return guardado
        _PERCENTUAL_EM_ATUALIZACAO.add(migracao_id)
        if _PERCENTUAL_TRABALHADOR is None or not _PERCENTUAL_TRABALHADOR.is_alive():
            _PERCENTUAL_TRABALHADOR = threading.Thread(target=_trabalhador_percentual, daemon=True)
            _PERCENTUAL_TRABALHADOR.start()
    _PERCENTUAL_FILA.put((cliente_id, migracao_id, link_planilha))
    return guardado


@bp.route("/api/migracao/clientes", methods=["GET"])
def listar_clientes_migracao():
    return jsonify(ok=True, clientes=_cache_api_obter("migracao_clientes", _carregar_clientes_migracao))


def _carregar_clientes_migracao():
    """Um item por cliente que tem alguma tentativa de migração — a "atual"
    (em_andamento, senão a mais recente). Coleção legada (migracao_clientes)
    foi descontinuada (nunca mais recebia cliente novo de verdade — ver
    docs/HISTORICO_DECISOES.md).

    Busca as migrações de TODOS os clientes numa única consulta (ver
    `listar_migracoes_todas_por_cliente`) em vez de 1 SELECT por cliente
    dentro do loop — isso é o que fazia essa listagem ficar lenta em bases
    com muitos clientes."""
    lista = []
    migracoes_por_cliente = migracoes_sql.listar_migracoes_todas_por_cliente()
    # Placas migradas/total de todas as ativas numa consulta só (card do Kanban).
    placas = migracoes_sql.contar_placas_migracoes(
        m["id"] for migs in migracoes_por_cliente.values() for m in migs if m.get("status") == "em_andamento"
    )
    for cliente in clientes_sql.listar_clientes_resumo():
        # Um cliente com dado inesperado (migração órfã, campo em formato
        # errado etc.) não pode derrubar a listagem inteira pra todo mundo —
        # pula só esse cliente e loga, pra investigar sem tirar o painel do
        # ar pros outros.
        try:
            migracoes = migracoes_por_cliente.get(cliente["id"], [])
            # Só a migração ATIVA aparece no Controle (Kanban/lista) — as
            # encerradas ficam no Histórico da aba Migração da Ficha.
            m = next((x for x in migracoes if x.get("status") == "em_andamento"), None)
            if m is None:
                continue
            lista.append({
                "id": m["id"],
                # Mantido fixo (não há mais "legado") só pra não quebrar o front,
                # que usa c.origem === "unificado" pra habilitar funcionalidades
                # completas (IdCentral travado, editar veículos/modelos etc.).
                "origem": "unificado",
                "cliente_id": cliente["id"],
                "migracao_id": m["id"],
                "fora_crm": False,
                "nome": cliente["cliente"],
                "idcentral": cliente["idcentral"],
                "cs": cliente["csm"],
                "responsavel_operacional": m.get("responsavel_operacional", ""),
                "tem_implantacao": cliente["tem_implantacao"],
                # Etapa antiga (antes de 2026-12-14) cai na coluna equivalente.
                "etapa": migracao_etapas.etapa_atual(m.get("etapa")),
                # Sem registro (migração de antes da coluna): conta da data de início.
                "etapa_desde": m.get("etapa_desde") or m.get("data_inicio") or None,
                "motivo_paralisacao": m.get("motivo_paralisacao", ""),
                "placas_migradas": placas.get(m["id"], {}).get("migradas", 0),
                "placas_total": placas.get(m["id"], {}).get("total", 0),
                "plataforma_origem": m.get("plataforma_origem", ""),
                "link_planilha": m.get("link_planilha", ""),
                "link_acesso_origem": m.get("link_acesso_origem", ""),
                "login_acesso_origem": m.get("login_acesso_origem", ""),
                "senha_acesso_origem": m.get("senha_acesso_origem", ""),
                "qtd_clientes": m.get("qtd_clientes", 0),
                "qtd_placas": m.get("qtd_placas", 0),
                "percentual_migracao": _percentual_migracao_para_lista(
                    cliente["id"], m["id"], m.get("link_planilha", ""),
                    m.get("percentual_migracao", 0), m.get("percentual_atualizado_em"),
                ),
                "data_inicio": m.get("data_inicio", ""),
                "data_fim": m.get("data_fim", ""),
            })
        except Exception:
            current_app.logger.exception(
                "Falha ao montar item do painel de Migração pro cliente %s — pulado, não derruba a lista.",
                cliente.get("id"),
            )
    # Empresas FORA DO CRM (sem cliente): entram no Controle só com o que a
    # migração tem; o card avisa que a empresa não está no CRM.
    for m in migracoes_por_cliente.get(None, []):
        if m.get("status") != "em_andamento":
            continue
        lista.append({
            "id": m["id"],
            "origem": "fora_crm",
            "cliente_id": None,
            "migracao_id": m["id"],
            "fora_crm": True,
            "nome": m.get("nome_empresa") or "(sem nome)",
            "idcentral": "",
            "cs": "",
            "responsavel_operacional": m.get("responsavel_operacional", ""),
            "tem_implantacao": False,
            "etapa": migracao_etapas.etapa_atual(m.get("etapa")),
            "etapa_desde": m.get("etapa_desde") or m.get("data_inicio") or None,
            "motivo_paralisacao": m.get("motivo_paralisacao", ""),
            "placas_migradas": placas.get(m["id"], {}).get("migradas", 0),
            "placas_total": placas.get(m["id"], {}).get("total", 0),
            "plataforma_origem": m.get("plataforma_origem", ""),
            "link_planilha": m.get("link_planilha", ""),
            "qtd_clientes": m.get("qtd_clientes", 0),
            "qtd_placas": m.get("qtd_placas", 0),
            "percentual_migracao": m.get("percentual_migracao", 0),
            "data_inicio": m.get("data_inicio", ""),
            "data_fim": m.get("data_fim", ""),
        })
    lista.sort(key=lambda c: (c.get("nome") or "").lower())
    return lista


@bp.route("/api/migracao/dashboard", methods=["GET"])
def dashboard_migracao():
    return jsonify(ok=True, **_cache_api_obter("migracao_dashboard", _carregar_dashboard_migracao))


def _carregar_dashboard_migracao():
    """Dashboard de Migração: cada TENTATIVA de migração em um grupo —
    em andamento (ativa e fora de Paralisada), paralisada (ativa na coluna
    Paralisada), cancelada e finalizada. Um cliente que tentou duas vezes
    aparece nas duas situações (cada tentativa conta)."""
    clientes = {c["id"]: c for c in clientes_sql.listar_clientes_resumo()}
    grupos = {"em_andamento": [], "paralisadas": [], "canceladas": [], "finalizadas": []}
    for m in migracoes_sql.listar_migracoes_para_dashboard():
        cliente = clientes.get(m["cliente_id"])
        if m["cliente_id"] is not None and not cliente:
            continue
        etapa = migracao_etapas.etapa_atual(m["etapa"])
        if m["status"] == "em_andamento":
            grupo = "paralisadas" if etapa == migracao_etapas.MIGRACAO_ETAPA_PARALISADA else "em_andamento"
        elif m["status"] == "cancelada":
            grupo = "canceladas"
        elif m["status"] == "concluida":
            grupo = "finalizadas"
        else:
            continue
        grupos[grupo].append({
            "migracao_id": m["id"],
            "cliente_id": cliente["id"] if cliente else None,
            "fora_crm": cliente is None,
            "idcentral": cliente["idcentral"] if cliente else "",
            "nome": cliente["cliente"] if cliente else (m["nome_empresa"] or "(sem nome)"),
            "cs": (cliente["csm"] or "") if cliente else "",
            "plataforma_origem": m["plataforma_origem"],
            "etapa": etapa,
            "etapa_rotulo": migracao_etapas.rotulo_etapa(etapa),
            "etapa_desde": m["etapa_desde"] or m["data_inicio"] or None,
            "motivo_paralisacao": m["motivo_paralisacao"],
            "data_inicio": m["data_inicio"],
            "data_fim": m["data_fim"],
            "motivo": m["motivo"],
            "resultado": RESULTADOS_MIGRACAO.get(m["resultado"], ""),
            "encerrado_por": m["encerrado_por"],
            "link_planilha": m["link_planilha"],
            "qtd_placas": m["qtd_placas"],
        })
    for itens in grupos.values():
        itens.sort(key=lambda c: (c["nome"] or "").lower())
    contagens = {chave: len(itens) for chave, itens in grupos.items()}
    tempo_medio, grupos["tempo_medio"] = _tempo_medio_migracao(grupos["finalizadas"], datetime.now().year)
    return {"contagens": contagens, "grupos": grupos, "tempo_medio": tempo_medio}


def _data_iso(texto):
    try:
        return datetime.strptime(str(texto or "")[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _tempo_medio_migracao(finalizadas, ano):
    """Tempo médio de migração (2026-12-15): finalizadas cuja data final cai
    no ano, em dias corridos (data final - data inicial). Finalizada do ano
    sem data inicial válida (ou com início depois do fim) fica fora da
    média e é contada em sem_datas, pra ninguém achar que entrou."""
    itens, sem_datas = [], 0
    for c in finalizadas:
        fim = _data_iso(c["data_fim"])
        if not fim or fim.year != ano:
            continue
        inicio = _data_iso(c["data_inicio"])
        if not inicio or inicio > fim:
            sem_datas += 1
            continue
        itens.append({**c, "dias": (fim - inicio).days})
    itens.sort(key=lambda c: (-c["dias"], (c["nome"] or "").lower()))
    media = round(sum(c["dias"] for c in itens) / len(itens), 1) if itens else None
    return {"ano": ano, "dias": media, "qtd": len(itens), "sem_datas": sem_datas}, itens


# --- MODELOS DE RASTREADOR POR MIGRAÇÃO (padroniza o Comando pelo Equipamento) ---
# Cada tentativa de migração tem sua própria tabela de {modelo, porta, comando_template}.
# O comando_template usa o placeholder literal "{porta}", substituído pela porta
# cadastrada pra esse modelo nessa migração — ex.: "ip,200.152.62.20,{porta}" com
# porta "123456" vira "ip,200.152.62.20,123456".
def _dados_modelo_comando(data):
    modelo = str(data.get("modelo", "")).strip()
    if not modelo:
        return None
    return {
        "modelo": modelo,
        "porta": str(data.get("porta", "")).strip(),
        "comando_template": str(data.get("comando_template", "")).strip(),
    }


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/modelos", methods=["GET"])
def listar_modelos_comando_cliente(cliente_id, migracao_id):
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    return jsonify(ok=True, modelos=migracoes_sql.listar_modelos(migracao_id))


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/modelos", methods=["POST"])
def criar_modelo_comando_cliente(cliente_id, migracao_id):
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    dados = _dados_modelo_comando(request.get_json(force=True) or {})
    if dados is None:
        return jsonify(ok=False, error="Informe o modelo do rastreador."), 400
    modelo, atualizados = migracoes_sql.salvar_modelo(migracao_id, None, dados)
    return jsonify(ok=True, modelo=modelo, veiculos_atualizados=atualizados)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/modelos/<int:modelo_id>", methods=["PUT"])
def editar_modelo_comando_cliente(cliente_id, migracao_id, modelo_id):
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    dados = _dados_modelo_comando(request.get_json(force=True) or {})
    if dados is None:
        return jsonify(ok=False, error="Informe o modelo do rastreador."), 400
    resultado = migracoes_sql.salvar_modelo(migracao_id, modelo_id, dados)
    if resultado is None:
        return jsonify(ok=False, error="Modelo não encontrado."), 404
    modelo, atualizados = resultado
    return jsonify(ok=True, modelo=modelo, veiculos_atualizados=atualizados)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/modelos/<int:modelo_id>", methods=["DELETE"])
def excluir_modelo_comando_cliente(cliente_id, migracao_id, modelo_id):
    if not migracoes_sql.excluir_modelo(modelo_id):
        return jsonify(ok=False, error="Modelo não encontrado."), 404
    return jsonify(ok=True)


CAMPOS_VEICULO_ATUALIZAVEIS = [
    "comando", "apn", "ls_apn", "ultima_comunicacao", "equipamento", "id_equipamento", "numero_linha",
]


VEICULOS_POR_PAGINA_PADRAO = 100
VEICULOS_POR_PAGINA_MAXIMO = 500
# Mesma lista de migracoes_sql._COLUNAS_FILTRAVEIS_POR_COLUNA — cada uma vira
# um query param "col_<campo>" (caixa de filtro "contém" estilo Excel, ver
# COLUNAS em frontend/src/telas/migracao/veiculos/dadosVeiculos.ts).
VEICULOS_COLUNAS_FILTRAVEIS = [
    "cliente", "veiculo", "equipamento", "id_equipamento", "apn", "ls_apn",
    "numero_linha", "comando", "ultima_comunicacao",
]


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/veiculos", methods=["GET"])
def listar_veiculos_cliente(cliente_id, migracao_id):
    """Filtra/ordena/pagina no banco — a tela pedia a lista inteira da
    migração de uma vez (ok pra planilhas pequenas, mas travava a abertura em
    central grande como a Cartracking, com busca/ordenação feitas em memória
    no front sobre tudo). `resumo` traz as contagens agregadas (chips de
    status + "migrado/total" por cliente) que antes vinham de somar a lista
    inteira no JS."""
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    try:
        pagina = max(int(request.args.get("pagina", 0)), 0)
    except ValueError:
        pagina = 0
    try:
        tamanho = min(max(int(request.args.get("tamanho", VEICULOS_POR_PAGINA_PADRAO)), 1), VEICULOS_POR_PAGINA_MAXIMO)
    except ValueError:
        tamanho = VEICULOS_POR_PAGINA_PADRAO
    busca = request.args.get("busca", "").strip()
    status = request.args.get("status", "").strip()
    ordenar_por = request.args.get("ordenar_por") or None
    ordem_asc = request.args.get("ordem", "asc") != "desc"
    filtros_coluna = {
        campo: valor
        for campo in VEICULOS_COLUNAS_FILTRAVEIS
        if (valor := request.args.get(f"col_{campo}", "").strip())
    }
    veiculos, total = migracoes_sql.listar_veiculos_pagina(
        migracao_id, pagina=pagina, tamanho=tamanho, busca=busca, status=status,
        ordenar_por=ordenar_por, ordem_asc=ordem_asc, filtros_coluna=filtros_coluna,
    )
    resumo = migracoes_sql.calcular_resumo_veiculos(migracao_id)
    return jsonify(ok=True, veiculos=veiculos, total=total, pagina=pagina, tamanho=tamanho, resumo=resumo)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/veiculos/<int:veiculo_id>", methods=["PUT"])
def atualizar_veiculo_cliente(cliente_id, migracao_id, veiculo_id):
    data = request.get_json(force=True) or {}
    campos = {c: str(data.get(c, "")) for c in CAMPOS_VEICULO_ATUALIZAVEIS if c in data}
    if "status" in data:
        status = str(data.get("status", "")).strip()
        if status not in STATUS_VEICULO_VALIDOS:
            return jsonify(ok=False, error="Status inválido."), 400
        campos["status"] = status
    if not campos:
        return jsonify(ok=False, error="Nada para atualizar."), 400
    veiculo = migracoes_sql.atualizar_veiculo(veiculo_id, campos)
    if not veiculo:
        return jsonify(ok=False, error="Veículo não encontrado."), 404
    migracoes_sql.recalcular_e_persistir_progresso(migracao_id)
    return jsonify(ok=True, **veiculo)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/veiculos/<int:veiculo_id>", methods=["DELETE"])
def excluir_veiculo_cliente(cliente_id, migracao_id, veiculo_id):
    migracoes_sql.excluir_veiculo(veiculo_id)
    migracoes_sql.recalcular_e_persistir_progresso(migracao_id)
    return jsonify(ok=True)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/veiculos/item", methods=["POST"])
def salvar_item_veiculo_cliente(cliente_id, migracao_id):
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    resultado = migracoes_sql.salvar_item_veiculo(migracao_id, request.get_json(force=True) or {})
    if resultado is None:
        return jsonify(ok=False, error="Informe cliente e veículo."), 400
    migracoes_sql.recalcular_e_persistir_progresso(migracao_id)
    return jsonify(ok=True, veiculo=resultado)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/resumo-planilha", methods=["GET"])
def resumo_planilha_migracao_cliente(cliente_id, migracao_id):
    """Calcula o resumo por modelo e o % de progresso em cima de
    `migracao_veiculos`, normalizando status e contagens para a Ficha.
    (pedido do usuário — a tabela agora é alimentada pela API da SSX, não
    precisa mais ler a planilha do Google pra isso; `ler_resumo_modelos_planilha_migracao`
    ficou sem uso aqui, mas continua existindo pro fluxo de importação manual
    antigo). % vem da linha "Total" do resumo por modelo (Comunicou/Total)."""
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    migracoes_sql.recalcular_e_persistir_progresso(migracao_id)
    resumo_modelos = migracoes_sql.calcular_resumo_modelos_local(migracao_id)
    total_linha = next((r for r in resumo_modelos if r["modelo"].strip().lower() == "total"), None)
    percentual_migracao = None
    if total_linha:
        try:
            comunicou = float(total_linha.get("comunicou") or 0)
            total = float(total_linha.get("total") or 0)
            percentual_migracao = round(100 * comunicou / total) if total else 0
        except ValueError:
            percentual_migracao = None
    return jsonify(ok=True, resumo_modelos=resumo_modelos, percentual_migracao=percentual_migracao)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/importar-planilha", methods=["POST"])
def importar_veiculos_planilha_cliente(cliente_id, migracao_id):
    """Lê a aba "Migração" da planilha vinculada e faz upsert dos veículos por
    (cliente, veículo) — reimportar atualiza quem já existe em vez de
    duplicar. Diferente de salvar_item_veiculo (que preserva o status ao
    editar manualmente), aqui o status SEMPRE vem da planilha — é lá que o
    time marca Aguardando/Enviar/Enviado/Comunicou, então reimportar deve
    refletir isso."""
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    link_planilha = migracao.get("link_planilha")
    if not link_planilha:
        return jsonify(ok=False, error="Essa migração não tem planilha vinculada."), 400
    try:
        veiculos = planilha_migracao.ler_veiculos_planilha_migracao(link_planilha)
    except planilha_migracao.PlanilhaMigracaoError as err:
        return jsonify(ok=False, error=str(err)), 502
    except HttpError as err:
        return jsonify(ok=False, error=f"Erro do Google Sheets ao ler a planilha: {err}"), 502
    migracoes_sql.importar_veiculos_planilha(migracao_id, veiculos)
    contagens = migracoes_sql.recalcular_e_persistir_progresso(migracao_id)
    qtd_clientes = contagens["qtd_clientes"]
    qtd_placas = contagens["qtd_placas"]
    percentual_migracao = contagens["percentual_migracao"]
    resumo_modelos = migracoes_sql.calcular_resumo_modelos_local(migracao_id)
    return jsonify(
        ok=True, importados=len(veiculos), qtd_clientes=qtd_clientes, qtd_placas=qtd_placas,
        percentual_migracao=percentual_migracao, resumo_modelos=resumo_modelos,
    )


# --- Verificação de Comunicação SSX ---
# (A Sincronização de Veículos SSX — que puxava os veículos da plataforma pra
# migração — foi removida em 2026-11-26: veículos entram só pela planilha,
# ver docs/HISTORICO_DECISOES.md. A verificação só CONSULTA as listas de
# comunicação e marca os veículos da própria migração; não grava cadastro.)
# Mesmo padrão de job/thread/polling de deletar_veiculos_executar/
# _executar_deletar_veiculos (app.py, seção "DELETAR VEÍCULOS EM MASSA") —
# token resolvido na requisição, thread não depende de `session`. Ver plano
# aprovado "Sincronização de Veículos SSX" pro raciocínio completo. Estado no
# banco (jobs_sql, tipo "verificar_comunicacao_ssx"); o heartbeat do
# iniciar_job_em_thread mantém o job vivo durante as listagens de até 120 s.
SSX_LIST_TIMEOUT_SEGUNDOS = 120
SSX_LIST_RETRIES = 1


def _executar_verificar_comunicacao_ssx(job_id, migracao_id, token):
    try:
        veiculos_locais = migracoes_sql.listar_veiculos(migracao_id)
        monitorados = requisicao_padrao(
            "/Administration/Tracker/ListMonitoredTrackedUnits", None, token,
            timeout=SSX_LIST_TIMEOUT_SEGUNDOS, retries=SSX_LIST_RETRIES,
        ) or []
        desatualizados = requisicao_padrao(
            "/Administration/Tracker/ListOutdatedTrackedUnits", None, token,
            timeout=SSX_LIST_TIMEOUT_SEGUNDOS, retries=SSX_LIST_RETRIES,
        ) or []
        resultado = ssx_veiculos_sync.calcular_status_comunicacao(
            veiculos_locais,
            monitorados,
            desatualizados,
        )
        migracoes_sql.aplicar_status_comunicacao_ssx(resultado)
        migracoes_sql.recalcular_e_persistir_progresso(migracao_id)
        # Dado bruto da SSX (`detalhe`) não precisa ir pro front, que só
        # pinta status + mostra o marco já persistido no banco.
        status_por_veiculo = {vid: r["status"] for vid, r in resultado.items()}
        jobs_sql.concluir(job_id, {"status_por_veiculo": status_por_veiculo})
    except requests.exceptions.RequestException as e:
        jobs_sql.falhar(job_id, f"Falha ao consultar a SSX: {e}")
    # Qualquer outra exceção: iniciar_job_em_thread registra no log e marca
    # o job como erro.


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/veiculos/verificar-comunicacao", methods=["POST"])
@requer_operador
def verificar_comunicacao_ssx_iniciar(cliente_id, migracao_id):
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    token, erro_resp, status = _token_para_cliente(cliente_id)
    if erro_resp:
        return erro_resp, status

    job_id = jobs_sql.criar_job("verificar_comunicacao_ssx", 0, _usuario_id_sessao())
    jobs_sql.iniciar_job_em_thread(job_id, _executar_verificar_comunicacao_ssx, migracao_id, token)
    return jsonify(ok=True, job_id=job_id)


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>/veiculos/verificar-comunicacao/status/<job_id>")
def verificar_comunicacao_ssx_status(cliente_id, migracao_id, job_id):
    return resposta_status_job(job_id, "verificar_comunicacao_ssx")


@bp.route("/api/clientes/<int:cliente_id>/migracoes/<int:migracao_id>", methods=["PATCH"])
def atualizar_contagens_migracao_cliente(cliente_id, migracao_id):
    """Recalcula os totais no servidor após criação ou exclusão de um veículo."""
    migracao = migracoes_sql.buscar_migracao(migracao_id)
    if not migracao or migracao["cliente_id"] != cliente_id:
        return jsonify(ok=False, error="Migração não encontrada."), 404
    contagens = migracoes_sql.recalcular_e_persistir_progresso(migracao_id)
    return jsonify(ok=True, **contagens)


def _contar(query):
    """Contagem agregada do Firestore (count()) — custa 1 leitura a cada 1.000
    documentos contados, em vez de 1 leitura por documento como .stream()."""
    return int(query.count().get()[0][0].value)
