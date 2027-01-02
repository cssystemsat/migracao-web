"""Cadastro de clientes, Ficha (dados, eventos, comentários, chamados, Wootric,
documentos) e localidades.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import base64
import time

import requests
from flask import Blueprint, Response, current_app, jsonify, request, session

from sqlalchemy.exc import SQLAlchemyError

import cliente_documentos_sql
import cliente_eventos_sql
import clientes_sql
import credenciais_sql
import documento_endereco
import flags_sql
import health_sql
import migracoes_sql
import municipios_sql
import objetivos_sql
import projetos_sql
import ssxdesk_api
import tarefas_sql
import usuarios_sql
import wootric_sql
import auditoria
import transferencia_sql
from auditoria import diff_campos, registrar_acao
from clientes_sql import ROTULOS_FASE

from rotas.comum import (
    _cache_api_obter, _dados_cliente, _disparar_sync_wootric_em_segundo_plano,
    ESTADOS_BRASIL, FASES_SEMPRE_IMPLANTADO, requer_operador, SIGLAS_ESTADOS_BRASIL,
    _sou_admin, _usuario_autor,
)
from rotas.implantacao import _sincronizar_eventos_marcos, _sincronizar_eventos_objetivos_pendentes

bp = Blueprint("clientes", __name__)


# --- CLIENTES EM IMPLANTAÇÃO (menu "Implantação") ---
# "NPS" segue o mesmo racional de "Suporte": setor normal (aparece no filtro
# e é selecionável num acontecimento manual), mas na prática é atribuído
# automaticamente aos eventos sintéticos de avaliação da Wootric — ver
# construirEventosSinteticosWootric em static/js/ficha-historico.js. Ordem precisa bater com
# IMPLANTACAO_SETORES em static/js/implantacao.js.
# "CS" (2026-12-01): acompanhamento do CS de onboarding/ongoing — era
# "CSM" na aba Fricção da planilha.
IMPLANTACAO_SETORES = ["Implantação", "CS", "Migração", "Suporte", "Comercial", "Treinamento", "Financeiro", "NPS"]
# Tag opcional do acontecimento — colore a bolinha na Timeline da Ficha
# (aba Histórico). Mesma lista/cores do "Acompanhamento de cliente" do
# kanban_dashboard_dev, replicada aqui pra manter o mesmo formato visual.
# "Suporte"/"NPS" NÃO entram aqui de propósito: são atribuídas
# automaticamente só aos eventos sintéticos (chamados do ssxdesk/avaliações
# da Wootric), nunca escolhidas à mão — ver construirEventosSinteticosChamados
# e construirEventosSinteticosWootric em static/js/ficha-historico.js.
EVENTO_TAGS = [
    "Operação", "Migração", "Fricção", "Sugestão de desenvolvimento", "Travamento", "Problema",
    "Comercial", "Treinamento", "Financeiro",
    # 2026-12-01 (vindas da aba Fricção da planilha)
    "Contato ativo", "Contato passivo", "Risco de cancelamento", "Novo projeto",
    # 2026-12-08: acontecimentos do kanban de App Personalizado (app_personalizado_sql)
    "App Personalizado",
]


def _dados_implantacao_evento(data):
    setor = str(data.get("setor", "")).strip()
    titulo = str(data.get("titulo", "")).strip()
    if not titulo or setor not in IMPLANTACAO_SETORES:
        return None
    tag = str(data.get("tag", "")).strip()
    if tag not in EVENTO_TAGS:
        tag = ""
    dados = {
        "setor": setor,
        "titulo": titulo,
        "descricao": str(data.get("descricao", "")).strip(),
        "data": str(data.get("data", "")).strip(),
        "responsavel": str(data.get("responsavel", "")).strip(),
        "tag": tag,
    }
    # Hora opcional (2026-12-15): instante ISO montado no navegador com a
    # data + hora do modal. null/"" = sem hora. Ausente = não mexe (criação
    # usa a hora atual; edição mantém a que tinha).
    if "registrado_em" in data:
        dados["registrado_em"] = _instante_iso(data.get("registrado_em"))
    return dados


def _instante_iso(valor):
    from datetime import datetime, timezone
    texto = str(valor or "").strip()
    if not texto:
        return None
    try:
        instante = datetime.fromisoformat(texto.replace("Z", "+00:00"))
    except ValueError:
        return None
    return instante if instante.tzinfo else instante.replace(tzinfo=timezone.utc)


# Rótulos amigáveis dos campos editáveis de cliente, usados só pro diff que
# vai pro histórico (auditoria.diff_campos) — etapa/marcos_concluidos ficam
# de fora porque editar_cliente sempre restaura o valor já salvo (só mudam
# pelo endpoint dedicado de marcos, que registra a própria ação).
ROTULOS_CLIENTE = {
    "idcentral": "IdCentral",
    "cliente": "Nome do cliente",
    "data_entrada": "Data de entrada",
    "objetivo": "Objetivo",
    "valor_contrato": "Valor do contrato",
    "csm": "CS de onboarding",
    "implantador": "Implantador",
    "estagio": "Fase de vida",
    "fase_entrada": "Fase de entrada",
    "momento": "Momento do cliente",
    # "flag" saiu daqui (2026-12-05): só flags_sql altera e audita.
    "vendedor": "Vendedor",
    "persona": "Persona",
    "decisor_nome": "Nome do decisor",
    "decisor_whatsapp": "WhatsApp do decisor",
    "estado": "Estado",
    "cidade": "Cidade",
    "codigo_idcentral": "Código IdCentral",
    "base_ssx": "Base SSX",
    "valor_unitario_ur": "Valor unitário por UR",
    **documento_endereco.ROTULOS,
}


def _valor_unitario_ur(bruto):
    """"" / None -> None (não informado); número >= 0 com até 2 casas.
    Levanta ValueError se inválido."""
    if bruto in (None, ""):
        return None
    valor = float(str(bruto).replace(",", "."))
    if valor < 0:
        raise ValueError
    return round(valor, 2)


@bp.route("/api/clientes", methods=["GET"])
def listar_clientes():
    return jsonify(ok=True, clientes=_cache_api_obter("clientes", clientes_sql.listar_clientes))


def _garantir_implantado_por_fase(cliente):
    if not cliente or cliente.get("estagio") not in FASES_SEMPRE_IMPLANTADO or cliente.get("implantado"):
        return cliente
    campos = {
        "implantado": True,
        "implantado_em": time.strftime("%Y-%m-%d"),
        "implantado_por": session.get("app_usuario_responsavel") or session.get("app_usuario_nome", ""),
    }
    atualizado = clientes_sql.atualizar_cliente(
        cliente["id"], campos, autor=_usuario_autor(), motivo="Cliente marcado como implantado")
    registrar_acao(
        acao="editar", entidade_tipo="cliente", entidade_id=cliente["id"],
        entidade_nome=cliente.get("cliente", ""),
        titulo=f"Cliente marcado como implantado (fase {ROTULOS_FASE.get(cliente['estagio'], cliente['estagio'])})",
        cliente_id=cliente["id"], idcentral=cliente.get("idcentral", ""),
        cliente_nome=cliente.get("cliente", ""),
    )
    return atualizado or {**cliente, **campos}


@bp.route("/api/clientes", methods=["POST"])
def criar_cliente():
    data = request.get_json(force=True) or {}
    dados = _dados_cliente(data)
    if dados is None:
        return jsonify(ok=False, error="Informe o IdCentral do cliente."), 400
    # Cliente que já nasce em Ongoing (cliente antigo) não passa por
    # Implantação: tem_implantacao=False tira ele do Controle/Dashboard e de
    # todos os KPIs de Implantação (que filtram por esse campo) e evita o
    # objetivo universal "IMPLANTAÇÃO" (ver clientes_sql.criar_cliente).
    # Em Onboarding a implantação corre em paralelo (tem_implantacao=True).
    if dados["estagio"] == "ongoing":
        dados["tem_implantacao"] = False
    # Fase de entrada = fase escolhida na criação; nunca mais muda (o PUT de
    # edição não mexe nela). Ver clientes_sql.fases_entrada_que_contam.
    dados["fase_entrada"] = dados["estagio"]
    try:
        cliente = clientes_sql.criar_cliente(dados)
    except clientes_sql.IdCentralEmUsoError:
        return jsonify(ok=False, error="Já existe um cliente com esse IdCentral."), 400
    registrar_acao(
        acao="criar", entidade_tipo="cliente", entidade_id=cliente["id"],
        entidade_nome=cliente["cliente"], titulo="Cliente criado",
        cliente_id=cliente["id"], idcentral=cliente["idcentral"], cliente_nome=cliente["cliente"],
    )
    cliente = _garantir_implantado_por_fase(cliente)
    return jsonify(ok=True, cliente=cliente)


@bp.route("/api/clientes/<int:cliente_id>", methods=["PUT"])
def editar_cliente(cliente_id):
    data = request.get_json(force=True) or {}
    dados = _dados_cliente(data)
    if dados is None:
        return jsonify(ok=False, error="Informe o IdCentral do cliente."), 400
    atual = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not atual:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if not _sou_admin():
        dados["idcentral"] = atual["idcentral"]
        # Código de associação externa (Suporte) — só admin grava (decisão
        # explícita da usuária).
        dados["codigo_idcentral"] = atual["codigo_idcentral"] or ""
    # Base SSX (chave das URs, ver urs_sql.py): mesma trava do Código
    # IdCentral — só admin grava, e só quando o payload manda o campo.
    if _sou_admin() and "base_ssx" in data:
        dados["base_ssx"] = str(data.get("base_ssx") or "").strip().upper() or None
    else:
        dados["base_ssx"] = atual.get("base_ssx")
    # Etapa/marcos só mudam pelo endpoint dedicado (PUT .../marcos) — o
    # formulário geral não manda mais esses campos, então sem isso qualquer
    # edição comum (nome, objetivo...) resetaria o progresso pro Marco 1.
    dados["etapa"] = atual["etapa"]
    dados["marcos_concluidos"] = atual["marcos_concluidos"]
    # Descrição da implantação só muda pelo endpoint dedicado (PUT
    # .../descricao-implantacao, na aba Implantação da Ficha) — o formulário
    # geral não manda esse campo, então sem isso qualquer edição comum
    # apagaria o texto.
    dados["descricao_implantacao"] = atual["descricao_implantacao"]
    # Fase de vida (estagio): só muda quando o payload manda o campo —
    # _dados_cliente() cai no padrão "onboarding" quando ele falta, e
    # qualquer cliente de outro lugar que não mande o campo devolveria um
    # cliente de Onboarding/Ongoing pra Implantação sem ninguém pedir.
    if "estagio" not in data:
        dados["estagio"] = atual["estagio"]
    # Mesma armadilha do estagio: _dados_cliente() assume True quando o campo
    # não vem, e nenhum formulário de edição manda — editar um cliente que
    # nasceu só pela Migração ou direto em Onboarding/Ongoing o colocaria na
    # Implantação (e nos KPIs dela) sem ninguém pedir.
    if "tem_implantacao" not in data:
        dados["tem_implantacao"] = atual["tem_implantacao"]
    # Implantador só muda quando o payload manda o campo (mesma armadilha).
    if "implantador" not in data:
        dados["implantador"] = atual.get("implantador", "")
    # Valor unitário por UR (Health Score): mesma armadilha — só muda quando
    # o payload manda o campo (o modal de cadastro não manda).
    if "valor_unitario_ur" in data:
        try:
            dados["valor_unitario_ur"] = _valor_unitario_ur(data.get("valor_unitario_ur"))
        except (TypeError, ValueError):
            return jsonify(ok=False, error="Valor unitário por UR inválido (use um número maior ou igual a zero)."), 400
    else:
        dados["valor_unitario_ur"] = atual.get("valor_unitario_ur")
    # CNPJ e endereços (ver documento_endereco.py): mesma regra — campo que
    # não vem no payload mantém o valor salvo.
    try:
        dados.update(documento_endereco.normalizar(data, atual, SIGLAS_ESTADOS_BRASIL))
    except documento_endereco.DocumentoEnderecoErro as erro:
        return jsonify(ok=False, error=str(erro)), 400
    mudancas = diff_campos(atual, dados, ROTULOS_CLIENTE)
    # Mudou de fase e o CSM não atende a fase nova: cliente fica sem CSM
    # (pendente), na mesma gravação (regra de 2026-12-05).
    mudou_fase = dados["estagio"] != atual["estagio"]
    motivo_fase = f"Cliente passou para {ROTULOS_FASE.get(dados['estagio'], dados['estagio'])}"
    liberados = []

    def _liberar_csm(sessao, alvo):
        liberados.extend(transferencia_sql.liberar_csm_fora_da_fase([alvo.id], _sessao=sessao))

    try:
        cliente = clientes_sql.atualizar_cliente(
            cliente_id, dados, autor=_usuario_autor(), motivo=motivo_fase if mudou_fase else "",
            depois_de_aplicar=_liberar_csm if mudou_fase else None)
    except clientes_sql.IdCentralEmUsoError:
        return jsonify(ok=False, error="Já existe um cliente com esse IdCentral."), 400
    except clientes_sql.BaseSsxEmUsoError:
        return jsonify(ok=False, error="Já existe um cliente com essa base SSX."), 400
    # Troca de responsável vira linha própria no histórico (função única).
    trocas = [m for m in mudancas if m["campo"] in auditoria.CAMPOS_RESPONSAVEL]
    mudancas = [m for m in mudancas if m["campo"] not in auditoria.CAMPOS_RESPONSAVEL]
    if mudancas:
        registrar_acao(
            acao="editar", entidade_tipo="cliente", entidade_id=cliente_id,
            entidade_nome=cliente["cliente"], mudancas=mudancas, titulo="Cliente editado",
            cliente_id=cliente_id, idcentral=cliente["idcentral"], cliente_nome=cliente["cliente"],
        )
    auditoria.registrar_trocas_responsavel(
        cliente_id=cliente_id, idcentral=cliente["idcentral"], cliente_nome=cliente["cliente"],
        trocas=[(m["campo"], m["valor_de"], m["valor_para"]) for m in trocas], origem="ficha")
    # A saída do CSM que não atende a fase nova vai pro histórico.
    for lib in liberados:
        auditoria.registrar_trocas_responsavel(
            cliente_id=cliente_id, idcentral=lib["idcentral"], cliente_nome=lib["cliente"],
            trocas=[("csm", lib["de"], "")], origem="mudanca_fase", motivo=motivo_fase)
    cliente = _garantir_implantado_por_fase(cliente)
    # Data de entrada, valor unitário, base SSX e fase mexem no Health Score.
    health_sql.registrar_health_seguro(cliente_id)
    return jsonify(ok=True, cliente=cliente)


@bp.route("/api/clientes/<int:cliente_id>", methods=["DELETE"])
def excluir_cliente(cliente_id):
    doc_atual_dict = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not doc_atual_dict:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    # Eventos/migrações(+veículos/modelos)/credencial somem sozinhos via ON
    # DELETE CASCADE. Tarefas também têm CASCADE no banco, mas isso não gera
    # log nenhum sozinho — lê a lista ANTES de excluir só pra registrar a
    # auditoria de cada uma (mesmo comportamento de antes).
    for tarefa in tarefas_sql.listar_por_cliente(cliente_id):
        registrar_acao(
            acao="excluir", entidade_tipo="tarefa", entidade_id=tarefa["id"],
            entidade_nome=tarefa.get("titulo", ""), titulo="Tarefa excluída (cliente removido)",
            cliente_id=cliente_id, idcentral=doc_atual_dict.get("idcentral", ""),
            cliente_nome=doc_atual_dict.get("cliente", ""), tipo_historico="tarefa", tarefa_id=tarefa["id"],
        )
    clientes_sql.excluir_cliente(cliente_id)
    registrar_acao(
        acao="excluir", entidade_tipo="cliente", entidade_id=cliente_id,
        entidade_nome=doc_atual_dict.get("cliente", ""), titulo="Cliente excluído",
        cliente_id=cliente_id, idcentral=doc_atual_dict.get("idcentral", ""),
        cliente_nome=doc_atual_dict.get("cliente", ""),
    )
    return jsonify(ok=True)


# --- LOCALIDADES (Estado/Cidade do Decisor) ---
# Estado é lista fixa (nunca muda). Município vem da API de Localidades do
# IBGE, mas essa rota NUNCA chama o IBGE direto — lê só do cache em banco
# (ver models.MunicipioIbge/municipios_sql.py). Quem alimenta a tabela é
# sincronizar_municipios_ibge.py (seed inicial) ou a rota de sincronizar
# abaixo (quando o IBGE incluir/alterar algum município) — nunca a cada
# Ficha/tela aberta, que era o que sobrecarregava a instância antes.


@bp.route("/api/localidades/estados")
def listar_estados_brasil():
    return jsonify(ok=True, estados=ESTADOS_BRASIL)


@bp.route("/api/localidades/municipios/<uf>")
def listar_municipios_ibge(uf):
    uf = uf.strip().upper()
    if uf not in SIGLAS_ESTADOS_BRASIL:
        return jsonify(ok=False, error="UF inválida."), 400
    return jsonify(ok=True, municipios=municipios_sql.listar_por_uf(uf))


@bp.route("/api/localidades/municipios/<uf>/sincronizar", methods=["POST"])
@requer_operador
def sincronizar_municipios_ibge(uf):
    """Única rota que bate na API do IBGE — usada só quando o IBGE incluir/
    alterar um município e precisar atualizar o cache em banco antes do
    próximo seed manual. Não é chamada automaticamente em nenhum fluxo."""
    uf = uf.strip().upper()
    if uf not in SIGLAS_ESTADOS_BRASIL:
        return jsonify(ok=False, error="UF inválida."), 400
    try:
        r = requests.get(
            f"https://servicodados.ibge.gov.br/api/v1/localidades/estados/{uf}/municipios",
            timeout=10,
        )
        r.raise_for_status()
        municipios = sorted(m["nome"] for m in r.json())
    except (requests.exceptions.RequestException, ValueError, KeyError):
        return jsonify(ok=False, error="Não foi possível atualizar os municípios agora. Tente novamente."), 502
    municipios_sql.substituir_municipios_uf(uf, municipios)
    return jsonify(ok=True, municipios=municipios)


@bp.route("/api/clientes/<int:cliente_id>/eventos", methods=["GET"])
def listar_eventos_cliente(cliente_id):
    if not cliente_eventos_sql.cliente_existe(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, eventos=cliente_eventos_sql.listar_eventos(cliente_id))


@bp.route("/api/clientes/<int:cliente_id>/historico-tarefas", methods=["GET"])
def listar_historico_tarefas_cliente(cliente_id):
    """Só leitura: momentos das tarefas do cliente (criada, concluída,
    cancelada, reaberta, vinculada, desvinculada) para o Histórico >
    Detalhado da Ficha. Não entram na Timeline nem são editáveis."""
    if not cliente_eventos_sql.cliente_existe(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, itens=tarefas_sql.listar_historico_cliente(
        cliente_id, session.get("app_usuario_id", ""),
    ))


@bp.route("/api/clientes/<int:cliente_id>/eventos", methods=["POST"])
@requer_operador
def criar_evento_cliente(cliente_id):
    if not cliente_eventos_sql.cliente_existe(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    data = request.get_json(force=True) or {}
    dados = _dados_implantacao_evento(data)
    if dados is None:
        return jsonify(ok=False, error="Informe o setor e o título."), 400
    evento = cliente_eventos_sql.criar_evento(cliente_id, dados)
    cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
    return jsonify(ok=True, evento=evento)


@bp.route("/api/clientes/<int:cliente_id>/eventos/<int:evento_id>", methods=["PUT"])
@requer_operador
def editar_evento_cliente(cliente_id, evento_id):
    data = request.get_json(force=True) or {}
    dados = _dados_implantacao_evento(data)
    if dados is None:
        return jsonify(ok=False, error="Informe o setor e o título."), 400
    evento = cliente_eventos_sql.editar_evento(
        cliente_id, evento_id, dados, editado_por=session.get("app_usuario_nome", "") or "Usuário",
    )
    if not evento:
        return jsonify(ok=False, error="Acontecimento não encontrado."), 404
    cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
    return jsonify(ok=True, evento=evento)


@bp.route("/api/clientes/<int:cliente_id>/eventos/<int:evento_id>", methods=["DELETE"])
@requer_operador
def excluir_evento_cliente(cliente_id, evento_id):
    if not cliente_eventos_sql.excluir_evento(cliente_id, evento_id):
        return jsonify(ok=False, error="Acontecimento não encontrado."), 404
    cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
    return jsonify(ok=True)


# --- Comentários do Histórico → Detalhado ---
# Diferente de acontecimento (/eventos): comentário é anotação interna, não
# entra na Timeline, nas abas por setor nem em ultima_acao do cliente — por
# isso mora em tabela própria e NÃO chama recalcular_ultima_acao.
COMENTARIO_CLIENTE_MAX = 4000


def _comentario_cliente_pode_excluir(autor_id):
    return session.get("app_usuario_id", "") == autor_id or session.get("app_usuario_perfil") == "adm"


@bp.route("/api/clientes/<int:cliente_id>/comentarios", methods=["GET"])
def listar_comentarios_cliente(cliente_id):
    if not cliente_eventos_sql.cliente_existe(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    comentarios = cliente_eventos_sql.listar_comentarios(cliente_id)
    for c in comentarios:
        c["pode_excluir"] = c.get("origem") != "contato" and _comentario_cliente_pode_excluir(c["autor_id"])
    return jsonify(ok=True, comentarios=comentarios)


@bp.route("/api/clientes/<int:cliente_id>/comentarios", methods=["POST"])
@requer_operador
def criar_comentario_cliente(cliente_id):
    if not cliente_eventos_sql.cliente_existe(cliente_id):
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    data = request.get_json(force=True) or {}
    texto = str(data.get("texto", "")).strip()
    if not texto or len(texto) > COMENTARIO_CLIENTE_MAX:
        return jsonify(ok=False, error=f"Escreva o comentário (até {COMENTARIO_CLIENTE_MAX} caracteres)."), 400
    comentario = cliente_eventos_sql.criar_comentario(
        cliente_id, texto, session.get("app_usuario_id", ""), session.get("app_usuario_nome", "")
    )
    comentario["pode_excluir"] = True
    return jsonify(ok=True, comentario=comentario)


@bp.route("/api/clientes/<int:cliente_id>/comentarios/<int:comentario_id>", methods=["DELETE"])
@requer_operador
def excluir_comentario_cliente(cliente_id, comentario_id):
    comentario = cliente_eventos_sql.buscar_comentario(cliente_id, comentario_id)
    if not comentario:
        return jsonify(ok=False, error="Comentário não encontrado."), 404
    if not _comentario_cliente_pode_excluir(comentario["autor_id"]):
        return jsonify(ok=False, error="Só quem comentou (ou um admin) pode excluir."), 403
    cliente_eventos_sql.excluir_comentario(cliente_id, comentario_id)
    return jsonify(ok=True)


@bp.route("/api/clientes/<int:cliente_id>/comentarios/<int:comentario_id>", methods=["PUT"])
@requer_operador
def editar_comentario_cliente(cliente_id, comentario_id):
    comentario = cliente_eventos_sql.buscar_comentario(cliente_id, comentario_id)
    if not comentario:
        return jsonify(ok=False, error="Nota não encontrada."), 404
    if not _comentario_cliente_pode_excluir(comentario["autor_id"]):
        return jsonify(ok=False, error="Só quem escreveu (ou um admin) pode editar."), 403
    data = request.get_json(force=True) or {}
    texto = str(data.get("texto", "")).strip()
    if not texto or len(texto) > COMENTARIO_CLIENTE_MAX:
        return jsonify(ok=False, error=f"Escreva a nota (até {COMENTARIO_CLIENTE_MAX} caracteres)."), 400
    editado = cliente_eventos_sql.editar_comentario(
        cliente_id, comentario_id, texto, session.get("app_usuario_nome", "") or "Usuário",
    )
    editado["pode_excluir"] = True
    return jsonify(ok=True, comentario=editado)


@bp.route("/api/clientes/<int:cliente_id>/comentarios/<int:comentario_id>/transformar", methods=["POST"])
@requer_operador
def transformar_comentario_cliente(cliente_id, comentario_id):
    """Nota -> acontecimento sem duplicar: o evento é criado e a nota fica
    ligada a ele (some da lista de notas), na mesma transação."""
    data = request.get_json(force=True) or {}
    dados = _dados_implantacao_evento(data)
    if dados is None:
        return jsonify(ok=False, error="Informe o setor e o título."), 400
    try:
        evento = cliente_eventos_sql.transformar_comentario(cliente_id, comentario_id, dados)
    except cliente_eventos_sql.NotaJaTransformada:
        return jsonify(ok=False, error="Esta nota já virou acontecimento."), 409
    if evento is None:
        return jsonify(ok=False, error="Nota não encontrada."), 404
    cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
    return jsonify(ok=True, evento=evento)


@bp.route("/api/clientes/<int:cliente_id>/eventos/<int:evento_id>/voltar-nota", methods=["POST"])
@requer_operador
def voltar_evento_a_nota_cliente(cliente_id, evento_id):
    nota = cliente_eventos_sql.voltar_evento_a_nota(cliente_id, evento_id)
    if nota is None:
        return jsonify(ok=False, error="Acontecimento não encontrado ou não veio de uma nota."), 404
    nota["pode_excluir"] = _comentario_cliente_pode_excluir(nota["autor_id"])
    return jsonify(ok=True, comentario=nota)


_CAMPOS_CHAMADO_RESUMO = (
    "id", "ticketNumber", "title", "description", "status", "priority", "category", "createdAt", "updatedAt",
)


@bp.route("/api/clientes/<int:cliente_id>/chamados", methods=["GET"])
def listar_chamados_cliente(cliente_id):
    """Chamados de suporte do ssxdesk pro cliente — "abertos" alimenta o
    bloco de pendências da Visão Geral da Ficha, "concluidos" a sub-aba
    Suporte do Histórico. Carregado pelo front em segundo plano, DEPOIS da
    Ficha já estar aberta — uma falha ou demora aqui nunca deve travar o
    resto da Ficha.

    Busca pelo `codigo_idcentral` quando o cliente tiver um preenchido —
    é exatamente pra isso que esse campo existe ("código de associação
    usado por sistemas externos (ex. Suporte) que não têm API pra resolver
    isso a partir do idcentral", ver models.py) — e cai pro `idcentral`
    normal quando não tiver (a maioria dos clientes bate direto por ali)."""
    try:
        cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    except SQLAlchemyError:
        current_app.logger.exception("Falha ao buscar cliente %s para consultar chamados do ssxdesk", cliente_id)
        return jsonify(
            ok=False,
            error="Não foi possível consultar os dados do cliente no banco agora. Tente novamente em instantes.",
        ), 503
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    idcentral_busca = cliente.get("codigo_idcentral") or cliente["idcentral"]
    try:
        chamados = ssxdesk_api.listar_chamados_por_idcentral(idcentral_busca)
    except ssxdesk_api.SsxDeskApiError as err:
        return jsonify(ok=False, error=str(err)), 502
    abertos, concluidos = ssxdesk_api.separar_abertos_e_concluidos(chamados)
    # Contagem guardada para o fator "Chamados abertos" do Health Score.
    try:
        health_sql.salvar_contagem_chamados(cliente_id, len(abertos))
    except SQLAlchemyError:
        current_app.logger.exception("Falha ao guardar a contagem de chamados do cliente %s", cliente_id)
    resumir = lambda c: {campo: c.get(campo) for campo in _CAMPOS_CHAMADO_RESUMO}
    return jsonify(ok=True, abertos=[resumir(c) for c in abertos], concluidos=[resumir(c) for c in concluidos])


@bp.route("/api/clientes/<int:cliente_id>/identificacao", methods=["GET"])
def identificacao_cliente(cliente_id):
    """IdCentral + nome a partir do id — usado pelo clique de notificação
    com entidade "cliente" (NPS, avisos do Radar) pra abrir a Ficha, que é
    aberta por IdCentral."""
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, id=cliente["id"], idcentral=cliente["idcentral"], cliente=cliente.get("cliente", ""))


@bp.route("/api/clientes/<int:cliente_id>/wootric", methods=["GET"])
def listar_avaliacoes_wootric_cliente(cliente_id):
    """Avaliações de NPS (Wootric) do cliente — bloco "Avaliações NPS" da
    Visão Geral da Ficha. Lê só da tabela local (wootric_avaliacoes, ver
    wootric_sql.py) — nunca chama a API da Wootric na hora de abrir a Ficha,
    só dispara (em segundo plano, sem esperar) uma sincronização incremental
    se já faz tempo que não roda uma. Usa o mesmo fallback
    codigo_idcentral -> idcentral da integração ssxdesk, porque é o mesmo
    "código de associação usado por sistemas externos" (ver models.py) — é o
    código que aparece no e-mail do end_user na Wootric."""
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    idcentral_busca = cliente.get("codigo_idcentral") or cliente["idcentral"]
    _disparar_sync_wootric_em_segundo_plano()
    avaliacoes = wootric_sql.listar_por_idcentral(idcentral_busca)
    return jsonify(ok=True, avaliacoes=avaliacoes)


def _migracao_atual(migracoes):
    """A migração ATIVA (em_andamento) do cliente, ou None. Só existe uma por
    vez; as encerradas (concluída/cancelada) ficam no Histórico da aba
    Migração da Ficha (lista completa em "migracoes") — não contam mais como
    "atual" (antes caía na mais recente encerrada)."""
    return next((m for m in migracoes if m.get("status") == "em_andamento"), None)


@bp.route("/api/ficha/<idcentral>")
def obter_ficha_cliente(idcentral):
    """Busca o cliente único por IdCentral, junto com o histórico de
    tentativas de migração dele. Mantém a chave "implantacao" (nome de antes
    da reestruturação) e uma "migracao" (singular = tentativa atual/mais
    recente) pra não precisar reescrever toda a Ficha de uma vez; "migracoes"
    (plural) é a lista completa, pro histórico."""
    implantacao = clientes_sql.buscar_cliente_por_idcentral(idcentral)
    if not implantacao:
        return jsonify(ok=False, error="Nenhum cliente encontrado com esse IdCentral."), 404
    objetivos = objetivos_sql.listar_objetivos(implantacao["id"])
    eventos_objetivos_removidos = _sincronizar_eventos_objetivos_pendentes(implantacao["id"], objetivos)
    eventos_marcos_removidos = _sincronizar_eventos_marcos(
        implantacao["id"],
        implantacao.get("marcos_concluidos") or [],
        implantacao.get("etapa") == "concluido",
    )
    if eventos_objetivos_removidos or eventos_marcos_removidos:
        cliente_eventos_sql.recalcular_ultima_acao(implantacao["id"])
    implantacao["objetivos_implantacao_detalhados"] = objetivos
    implantacao.update(clientes_sql.autoria_descricao_implantacao(implantacao["id"]))

    # WhatsApp do CS e do Comercial: usa a FK quando resolvida (sem precisar
    # casar por nome); cai pro casamento por nome só quando não tem FK (CS
    # sem login, ou carga antiga da planilha). `telefones` só é buscado (1
    # SELECT de toda a tabela usuarios) se pelo menos um dos dois precisar —
    # e no máximo uma vez, nunca 1x por prefixo.
    telefones = None
    for prefixo, usuario_id_campo in (("csm", "responsavel_usuario_id"), ("vendedor", "vendedor_usuario_id")):
        usuario_id = implantacao.get(usuario_id_campo)
        usuario = usuarios_sql.buscar_usuario_por_id(usuario_id) if usuario_id else None
        if usuario:
            implantacao[f"{prefixo}_whatsapp"] = usuario.get("telefone_profissional", "")
        else:
            if telefones is None:
                telefones = usuarios_sql.telefones_profissionais_por_nome()
            implantacao[f"{prefixo}_whatsapp"] = telefones.get(implantacao.get(prefixo) or "", "")

    migracoes = migracoes_sql.listar_migracoes(implantacao["id"])
    migracao_atual = _migracao_atual(migracoes)
    projetos = projetos_sql.listar_projetos_cliente(implantacao["id"])
    implantacao["projetos_ativos"] = sum(1 for p in projetos if p["ativo"])
    # Ocorrências de flag (aberta + histórico, mais recente primeiro) — tag
    # do cabeçalho com dias, painel da Visão Geral e modal (fase 4).
    implantacao["flags"] = flags_sql.listar_do_cliente(implantacao["id"])
    # Churn (dict ou None) — tag "Cancelado em …" do cabeçalho sem fetch extra.
    implantacao["churn"] = clientes_sql.obter_churn(implantacao["id"])

    dados_cred = credenciais_sql.obter_credencial_cliente(implantacao["id"])
    credencial_configurada = bool(dados_cred and dados_cred.get("login") and dados_cred.get("senha"))
    documentos = cliente_documentos_sql.listar_metadados(implantacao["id"])
    resposta = dict(
        ok=True,
        idcentral=idcentral,
        implantacao=implantacao,
        migracao=migracao_atual,
        migracoes=migracoes,
        projetos=projetos,
        dias_sem_movimentacao_projeto=projetos_sql.DIAS_SEM_MOVIMENTACAO,
        credencial_configurada=credencial_configurada,
        documentos=documentos,
    )
    # O login em si só aparece pra admin (é quem cadastra/edita); pro resto dos
    # perfis, só o booleano "configurada" — o suficiente pra habilitar o botão
    # Autenticar sem expor a credencial.
    if _sou_admin() and dados_cred:
        resposta["credencial_login"] = dados_cred.get("login", "")
    return jsonify(**resposta)


# --- DOCUMENTOS DA FICHA (ficha de entrada assinada, contrato) ---
# PDF anexado ao cadastro do cliente, guardado em base64 no Postgres (mesmo
# padrão de UsuarioFoto) — sem servidor de arquivo próprio, nada a provisionar
# a mais no Render. Teto de tamanho generoso (PDF não passa pelo redimensionamento
# que a foto de perfil tem no navegador): 12MB de arquivo cru vira ~16M
# caracteres em base64.
TIPOS_DOCUMENTO_CLIENTE = {"ficha_entrada": "Ficha de entrada", "contrato": "Contrato"}
DOCUMENTO_CLIENTE_MAX_CHARS = 16_000_000


def _validar_documento_cliente(tipo, nome_arquivo, conteudo):
    if tipo not in TIPOS_DOCUMENTO_CLIENTE:
        return "Tipo de documento inválido."
    if not nome_arquivo:
        return "Informe o nome do arquivo."
    if not conteudo or not conteudo.startswith("data:application/pdf"):
        return "O arquivo precisa ser um PDF."
    if len(conteudo) > DOCUMENTO_CLIENTE_MAX_CHARS:
        return "Arquivo muito grande — tente um PDF menor (até 12MB)."
    return None


@bp.route("/api/clientes/<int:cliente_id>/documentos/<tipo>", methods=["POST"])
@requer_operador
def salvar_documento_cliente(cliente_id, tipo):
    atual = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not atual:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    data = request.get_json(force=True) or {}
    nome_arquivo = str(data.get("nome_arquivo", "")).strip()
    conteudo = str(data.get("conteudo", ""))
    erro = _validar_documento_cliente(tipo, nome_arquivo, conteudo)
    if erro:
        return jsonify(ok=False, error=erro), 400
    # Tamanho real do arquivo (bytes) vem do front (File.size) — só cai pro
    # tamanho do base64 (~33% maior) se por algum motivo não vier.
    tamanho = int(data.get("tamanho") or 0) or len(conteudo)
    enviado_por = session.get("app_usuario_responsavel") or session.get("app_usuario_nome", "")
    meta = cliente_documentos_sql.salvar_documento(
        cliente_id, tipo, nome_arquivo, conteudo, tamanho,
        time.strftime("%Y-%m-%d"), enviado_por,
    )
    registrar_acao(
        acao="editar", entidade_tipo="cliente", entidade_id=cliente_id,
        entidade_nome=atual.get("cliente", ""),
        titulo=f"Documento anexado: {TIPOS_DOCUMENTO_CLIENTE[tipo]}",
        cliente_id=cliente_id, idcentral=atual.get("idcentral", ""), cliente_nome=atual.get("cliente", ""),
    )
    return jsonify(ok=True, documento=meta)


@bp.route("/api/clientes/<int:cliente_id>/documentos/<tipo>", methods=["DELETE"])
@requer_operador
def excluir_documento_cliente(cliente_id, tipo):
    atual = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not atual:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if tipo not in TIPOS_DOCUMENTO_CLIENTE:
        return jsonify(ok=False, error="Tipo de documento inválido."), 400
    if not cliente_documentos_sql.excluir_documento(cliente_id, tipo):
        return jsonify(ok=False, error="Documento não encontrado."), 404
    registrar_acao(
        acao="editar", entidade_tipo="cliente", entidade_id=cliente_id,
        entidade_nome=atual.get("cliente", ""),
        titulo=f"Documento removido: {TIPOS_DOCUMENTO_CLIENTE[tipo]}",
        cliente_id=cliente_id, idcentral=atual.get("idcentral", ""), cliente_nome=atual.get("cliente", ""),
    )
    return jsonify(ok=True)


@bp.route("/api/clientes/<int:cliente_id>/documentos/<tipo>/arquivo", methods=["GET"])
def servir_documento_cliente(cliente_id, tipo):
    if tipo not in TIPOS_DOCUMENTO_CLIENTE:
        return jsonify(ok=False, error="Tipo de documento inválido."), 400
    doc = cliente_documentos_sql.obter_arquivo(cliente_id, tipo)
    if not doc or not doc["conteudo"].startswith("data:"):
        return jsonify(ok=False, error="Documento não encontrado."), 404
    _, _, b64 = doc["conteudo"].partition(",")
    resposta = Response(base64.b64decode(b64), mimetype="application/pdf")
    nome = (doc["nome_arquivo"] or f"{tipo}.pdf").replace('"', "'")
    resposta.headers["Content-Disposition"] = f'inline; filename="{nome}"'
    return resposta
