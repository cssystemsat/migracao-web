"""Implantação: marcos, descrição, motivo do atraso, objetivos, impedimentos,
diagnóstico de prontidão, implantado e importação por planilha.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import io
import re
import time
from datetime import datetime

import openpyxl
import pandas as pd
from flask import Blueprint, Response, jsonify, request, session

import cliente_eventos_sql
import clientes_sql
import diagnostico_sql
import health_sql
import impedimentos_sql
import objetivos_sql
import uploads_sql
from auditoria import diff_campos, registrar_acao
from clientes_sql import ROTULOS_FASE

from permissoes import pode_area_config
from rotas.comum import (
    _dados_cliente, ESTAGIO_CLIENTE_PADRAO, ESTAGIOS_CLIENTE, FASES_SEMPRE_IMPLANTADO,
    IMPLANTACAO_ETAPA_PADRAO, IMPLANTACAO_MARCOS, _posso_operar, requer_operador, _usuario_id_sessao,
)

bp = Blueprint("implantacao", __name__)


# Checklist padrão de cada marco — vale pra todo cliente. O "id" é o que fica
# salvo em marcos_itens_feitos, então NÃO mude o id de um item que já está em
# uso (só o texto); item novo = id novo. Cada cliente ainda pode ter itens
# extras só dele (marcos_itens_extras), editados pelo modal de Marcos.
# Itens tirados do "Plano de Sucesso do Cliente — Jornada de 180 Dias".
# Textos = "Definition of Done" do Playbook SSX (seção 16). Onde o sentido do
# item antigo continuou o mesmo, o id foi mantido (quem já marcou continua
# marcado); item com sentido novo ganhou id novo. Itens de passagem pro
# Onboarding saíram do Marco 3 de propósito (vão virar formulário próprio).
IMPLANTACAO_CHECKLIST_PADRAO = {
    "marco-1": [
        {"id": "m1-parametrizacao", "texto": "Base preparada"},
        {"id": "m1-acessos", "texto": "Acessos liberados"},
        {"id": "m1-ativacao", "texto": "Usuários-chave conseguiram acessar"},
        {"id": "m1-kickoff", "texto": "Boas-vindas/Kick-off realizado"},
        {"id": "m1-prioridades", "texto": "Expectativas, Quick Win e próximos passos alinhados"},
    ],
    "marco-2": [
        {"id": "m2-quickwin", "texto": "Quick Win definida"},
        {"id": "m2-mao-na-massa", "texto": "Treinamento “Mão na Massa” realizado"},
        {"id": "m2-execucao", "texto": "Cenário/ação executado pelo cliente"},
        {"id": "m2-valor", "texto": "Primeiro valor percebido e validado"},
        {"id": "m2-continuidade", "texto": "Continuidade definida"},
    ],
    "marco-3": [
        {"id": "m3-operacao", "texto": "Uso recorrente estabelecido"},
        {"id": "m3-alem-quickwin", "texto": "Funcionalidades além da Quick Win utilizadas"},
        {"id": "m3-cenarios", "texto": "Cenários adicionais aplicáveis à operação"},
        {"id": "m3-oportunidades", "texto": "Novas oportunidades de uso identificadas"},
        {"id": "m3-adocao", "texto": "Evolução da adoção evidenciada"},
    ],
    "marco-4": [
        {"id": "m4-proficiente", "texto": "Uso consolidado e proficiente"},
        {"id": "m4-qbr", "texto": "Business Review/QBR realizada"},
        {"id": "m4-otimizacoes", "texto": "Gargalos e oportunidades identificados"},
        {"id": "m4-ganhos", "texto": "Otimizações implementadas e/ou ganhos mensurados"},
        {"id": "m4-continuidade", "texto": "Plano de continuidade definido"},
    ],
    "marco-5": [
        {"id": "m5-autonomo", "texto": "Cliente autônomo"},
        {"id": "m5-roi", "texto": "Percepção de valor/ROI validada"},
        {"id": "m5-nps", "texto": "Satisfação avaliada"},
        {"id": "m5-estrategia", "texto": "Estratégia de longo prazo definida"},
        {"id": "m5-upsell", "texto": "Oportunidades de expansão e advocacy avaliadas"},
    ],
}

# Motivo do atraso — árvore de decisão do Playbook (seção 17, "Cliente não
# está avançando"). A ação sugerida mora no front (MOTIVOS_ATRASO).
MOTIVOS_ATRASO = ["nao_executa", "nao_entende", "sem_estrutura", "nao_responde", "problema_tecnico", "expectativa"]


def _etapa_a_partir_dos_marcos(marcos_concluidos):
    for marco in IMPLANTACAO_MARCOS:
        if marco not in marcos_concluidos:
            return marco
    return "concluido"


def _marcos_concluidos_derivados(itens_feitos, itens_extras, concluidos_manual):
    """Marco conclui sozinho quando todos os itens dele (padrão + extras do
    cliente) estão feitos, ou quando foi marcado como concluído manualmente."""
    feitos = set(itens_feitos)
    concluidos = []
    for marco in IMPLANTACAO_MARCOS:
        ids = [i["id"] for i in IMPLANTACAO_CHECKLIST_PADRAO.get(marco, [])]
        ids += [i["id"] for i in itens_extras.get(marco, [])]
        if marco in concluidos_manual or (ids and all(i in feitos for i in ids)):
            concluidos.append(marco)
    return concluidos


def _registrar_evento_automatico_cliente(cliente_id, titulo, origem_tipo=None, origem_id=None):
    """Cria um acontecimento na Timeline do cliente (aba Histórico) quando algo
    relevante é concluído automaticamente (objetivo de Implantação, marco).
    Diferente de registrar_acao (auditoria imutável), o acontecimento fica na
    Timeline. Eventos de objetivos guardam a origem para serem removidos ao
    reabrir o objetivo; eventos de marcos permanecem como histórico."""
    cliente_eventos_sql.criar_evento(cliente_id, {
        "setor": "Implantação",
        "titulo": titulo,
        "descricao": "",
        "data": time.strftime("%Y-%m-%d"),
        "responsavel": session.get("app_usuario_responsavel") or session.get("app_usuario_nome", ""),
        "tag": "",
        "origem_tipo": origem_tipo,
        "origem_id": str(origem_id) if origem_id is not None else None,
    })
    cliente_eventos_sql.recalcular_ultima_acao(cliente_id)


def _sincronizar_eventos_objetivos_pendentes(cliente_id, objetivos, titulos_legados=()):
    return cliente_eventos_sql.sincronizar_eventos_objetivos_pendentes(
        cliente_id,
        objetivos,
        titulos_legados=titulos_legados,
    )


def _sincronizar_eventos_marcos(cliente_id, marcos_concluidos, implantacao_concluida):
    return cliente_eventos_sql.sincronizar_eventos_marcos(
        cliente_id,
        marcos_concluidos,
        implantacao_concluida,
    )


@bp.route("/api/clientes/<int:cliente_id>/marcos", methods=["PUT"])
def salvar_marcos_cliente(cliente_id):
    data = request.get_json(force=True) or {}
    doc_atual_dict = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not doc_atual_dict:
        return jsonify(ok=False, error="Cliente não encontrado."), 404

    # Extras: só texto não vazio, id único; itens feitos: só ids que existem
    # (padrão ou extra) — evita lixo de id de item extra já removido.
    itens_extras = {}
    ids_extras = set()
    for marco in IMPLANTACAO_MARCOS:
        lista = []
        for item in (data.get("itens_extras") or {}).get(marco) or []:
            item_id = str((item or {}).get("id", "")).strip()
            texto = str((item or {}).get("texto", "")).strip()[:200]
            if item_id and texto and item_id not in ids_extras:
                ids_extras.add(item_id)
                lista.append({"id": item_id, "texto": texto})
        if lista:
            itens_extras[marco] = lista
    ids_validos = ids_extras | {i["id"] for itens in IMPLANTACAO_CHECKLIST_PADRAO.values() for i in itens}
    itens_feitos = [i for i in dict.fromkeys(data.get("itens_feitos") or []) if i in ids_validos]
    concluidos_manual = [m for m in IMPLANTACAO_MARCOS if m in (data.get("concluidos_manual") or [])]

    def _data_valida(valor):
        valor = str(valor or "").strip()
        try:
            datetime.strptime(valor, "%Y-%m-%d")
            return valor
        except ValueError:
            return None

    marcos_concluidos = _marcos_concluidos_derivados(itens_feitos, itens_extras, concluidos_manual)
    etapa = _etapa_a_partir_dos_marcos(marcos_concluidos)
    hoje = time.strftime("%Y-%m-%d")
    # Data em que cada marco ficou concluído (base do TTV e do tempo por
    # marco). Grava só na transição; reabrir apaga; marco que continua
    # concluído mantém a data original. Conclusões anteriores a isso não têm
    # data. A pessoa pode ajustar a data manualmente (ex.: lançar o checklist
    # atrasado) — a correção em "concluidos_em_manual" só vale pra marco que
    # continua concluído depois deste salvamento.
    concluidos_em = {
        m: d for m, d in (doc_atual_dict.get("marcos_concluidos_em") or {}).items()
        if m in marcos_concluidos
    }
    concluidos_antes = set(doc_atual_dict.get("marcos_concluidos") or [])
    for m in marcos_concluidos:
        if m not in concluidos_antes:
            concluidos_em[m] = hoje
    for m, d in (data.get("concluidos_em_manual") or {}).items():
        if m in concluidos_em:
            valida = _data_valida(d)
            if valida:
                concluidos_em[m] = valida
    # Mesma lógica por item do checklist: data de quando o item foi marcado
    # como feito, ajustável manualmente (itens_datas_manual).
    itens_datas = {
        i: d for i, d in (doc_atual_dict.get("marcos_itens_datas") or {}).items()
        if i in itens_feitos
    }
    itens_feitos_antes = set(doc_atual_dict.get("marcos_itens_feitos") or [])
    for i in itens_feitos:
        if i not in itens_feitos_antes:
            itens_datas[i] = hoje
    for i, d in (data.get("itens_datas_manual") or {}).items():
        if i in itens_datas:
            valida = _data_valida(d)
            if valida:
                itens_datas[i] = valida
    campos = {
        "marcos_itens_feitos": itens_feitos,
        "marcos_itens_extras": itens_extras,
        "marcos_itens_datas": itens_datas,
        "marcos_concluidos_manual": concluidos_manual,
        "marcos_concluidos": marcos_concluidos,
        "marcos_concluidos_em": concluidos_em,
        # Qualquer salvamento do checklist conta como atividade — junto com
        # ultima_acao_data (acontecimentos) define "implantação parada".
        "marcos_atualizado_em": hoje,
        "etapa": etapa,
    }
    # Data de implantação = quando os 5 marcos ficaram concluídos. Só grava na
    # transição (entrar em "concluido"); reabrir um marco apaga, e concluir de
    # novo grava a data nova. Clientes já concluídos antes disso ficam sem data.
    etapa_antes = doc_atual_dict.get("etapa") or IMPLANTACAO_ETAPA_PADRAO
    if etapa == "concluido" and etapa_antes != "concluido":
        campos["concluido_em"] = time.strftime("%Y-%m-%d")
        campos["concluido_por"] = session.get("app_usuario_responsavel") or session.get("app_usuario_nome", "")
    elif etapa != "concluido" and etapa_antes == "concluido":
        campos["concluido_em"] = ""
        campos["concluido_por"] = ""
    clientes_sql.atualizar_cliente(cliente_id, campos)

    antes = set(doc_atual_dict.get("marcos_concluidos") or [])
    depois = set(marcos_concluidos)
    marcos_recem_concluidos = [m for m in IMPLANTACAO_MARCOS if m in depois - antes]
    partes = [f"{m.replace('marco-', 'Marco ')} concluído" for m in marcos_recem_concluidos]
    partes += [f"{m.replace('marco-', 'Marco ')} reaberto" for m in IMPLANTACAO_MARCOS if m in antes - depois]
    if etapa == "concluido" and etapa_antes != "concluido":
        partes.append("Marcos concluídos (5 marcos)")
    eventos_removidos = _sincronizar_eventos_marcos(
        cliente_id,
        marcos_concluidos,
        etapa == "concluido",
    )
    # Marco que já estava concluído e continua concluído, mas teve a data de
    # finalização corrigida manualmente — reflete a correção no evento já
    # existente da Timeline (marco recém-concluído agora cria o dele com a
    # data certa, não precisa disso).
    datas_marco_originais = doc_atual_dict.get("marcos_concluidos_em") or {}
    marcos_data_alterada = {
        m: d for m, d in concluidos_em.items()
        if m in concluidos_antes and datas_marco_originais.get(m) != d
    }
    eventos_data_corrigida = cliente_eventos_sql.atualizar_datas_eventos_marcos(cliente_id, marcos_data_alterada)
    if eventos_removidos or eventos_data_corrigida:
        cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
    for m in marcos_recem_concluidos:
        _registrar_evento_automatico_cliente(
            cliente_id,
            f"{m.replace('marco-', 'Marco ')} concluído",
            origem_tipo="marco",
            origem_id=m,
        )
    if etapa == "concluido" and etapa_antes != "concluido":
        _registrar_evento_automatico_cliente(
            cliente_id,
            "Marcos concluídos (5 marcos)",
            origem_tipo="implantacao",
            origem_id="concluido",
        )
    registrar_acao(
        acao="marco_concluido", entidade_tipo="cliente", entidade_id=cliente_id,
        entidade_nome=doc_atual_dict.get("cliente", ""),
        titulo=", ".join(partes) if partes else "Checklist dos marcos atualizado",
        cliente_id=cliente_id, idcentral=doc_atual_dict.get("idcentral", ""),
        cliente_nome=doc_atual_dict.get("cliente", ""),
    )
    health_sql.registrar_health_seguro(cliente_id)  # fator "marcos atrasados"
    return jsonify(
        ok=True, marcos_concluidos=marcos_concluidos, etapa=etapa,
        marcos_itens_feitos=itens_feitos, marcos_itens_extras=itens_extras,
        marcos_concluidos_manual=concluidos_manual,
        concluido_em=campos.get("concluido_em", doc_atual_dict.get("concluido_em", "")),
        concluido_por=campos.get("concluido_por", doc_atual_dict.get("concluido_por", "")),
        marcos_concluidos_em=concluidos_em, marcos_itens_datas=itens_datas, marcos_atualizado_em=hoje,
    )


@bp.route("/api/clientes/<int:cliente_id>/descricao-implantacao", methods=["PUT"])
def salvar_descricao_implantacao_cliente(cliente_id):
    """Texto livre da aba Implantação da Ficha — resumo do kickoff: quem é o
    cliente e o que ele quer alcançar. Separado do formulário geral (ver
    editar_cliente) pra não ser sobrescrito por uma edição comum. Texto igual
    não grava nem registra ação."""
    data = request.get_json(force=True) or {}
    descricao = str(data.get("descricao_implantacao", "")).strip()[:4000]
    doc_atual_dict = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not doc_atual_dict:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    anterior = doc_atual_dict.get("descricao_implantacao") or ""
    if descricao != anterior:
        clientes_sql.atualizar_cliente(cliente_id, {"descricao_implantacao": descricao})
        registrar_acao(
            acao="editar", entidade_tipo="cliente", entidade_id=cliente_id,
            entidade_nome=doc_atual_dict.get("cliente", ""),
            # A versão anterior fica só na auditoria; descricao="" impede que o
            # texto inteiro (antigo e novo) apareça no Histórico da Ficha.
            mudancas=[{"campo": "descricao_implantacao", "rotulo": "Descrição da implantação",
                       "valor_de": anterior, "valor_para": descricao}],
            descricao="",
            titulo=clientes_sql.TITULO_DESCRICAO_IMPLANTACAO,
            cliente_id=cliente_id, idcentral=doc_atual_dict.get("idcentral", ""),
            cliente_nome=doc_atual_dict.get("cliente", ""),
        )
    return jsonify(ok=True, descricao_implantacao=descricao,
                   **clientes_sql.autoria_descricao_implantacao(cliente_id))


@bp.route("/api/clientes/<int:cliente_id>/motivo-atraso", methods=["PUT"])
def salvar_motivo_atraso_cliente(cliente_id):
    """Por que o cliente está atrasado no marco atual (árvore de decisão do
    Playbook). Fica preso ao marco em que foi registrado — quando o cliente
    avança, o motivo antigo deixa de valer (o front compara com a etapa)."""
    data = request.get_json(force=True) or {}
    motivo = str(data.get("motivo", "")).strip()
    if motivo not in MOTIVOS_ATRASO:
        return jsonify(ok=False, error="Motivo inválido."), 400
    doc_atual_dict = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not doc_atual_dict:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    motivo_atraso = {
        "marco": doc_atual_dict.get("etapa") or IMPLANTACAO_ETAPA_PADRAO,
        "motivo": motivo,
        "obs": str(data.get("obs", "")).strip()[:300],
        "em": time.strftime("%Y-%m-%d"),
        "por": session.get("app_usuario_responsavel") or session.get("app_usuario_nome", ""),
    }
    clientes_sql.atualizar_cliente(cliente_id, {"motivo_atraso": motivo_atraso})
    registrar_acao(
        acao="editar", entidade_tipo="cliente", entidade_id=cliente_id,
        entidade_nome=doc_atual_dict.get("cliente", ""),
        titulo="Motivo do atraso registrado",
        cliente_id=cliente_id, idcentral=doc_atual_dict.get("idcentral", ""),
        cliente_nome=doc_atual_dict.get("cliente", ""),
    )
    return jsonify(ok=True, motivo_atraso=motivo_atraso)


@bp.route("/api/clientes/<int:cliente_id>/objetivos-implantacao", methods=["PUT"])
def salvar_objetivos_implantacao_cliente(cliente_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode alterar objetivos."), 403
    data = request.get_json(force=True) or {}
    objetivos_recebidos = data.get("objetivos")
    if not isinstance(objetivos_recebidos, list) or len(objetivos_recebidos) > 100:
        return jsonify(ok=False, error="Informe uma lista válida de até 100 objetivos."), 400

    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if not cliente.get("tem_implantacao", True):
        return jsonify(ok=False, error="Esse cliente não possui Implantação."), 400

    objetivos = []
    ids = set()
    for item in objetivos_recebidos:
        if not isinstance(item, dict):
            return jsonify(ok=False, error="Cada objetivo precisa conter um identificador e uma descrição."), 400
        item_id = str(item.get("id", "")).strip()
        texto = str(item.get("texto", "")).strip()
        if not item_id or len(item_id) > 64 or not texto or len(texto) > 300 or item_id in ids:
            return jsonify(ok=False, error="Os objetivos precisam ter identificadores únicos e descrições de até 300 caracteres."), 400
        ids.add(item_id)
        objetivos.append({"id": item_id, "texto": texto, "feito": item.get("feito") is True})

    anteriores = cliente.get("objetivos_implantacao") or []
    if anteriores != objetivos:
        atualizado = clientes_sql.atualizar_cliente(cliente_id, {"objetivos_implantacao": objetivos})
        if not atualizado:
            return jsonify(ok=False, error="Cliente não encontrado."), 404
        registrar_acao(
            acao="editar",
            entidade_tipo="cliente",
            entidade_id=cliente_id,
            entidade_nome=cliente.get("cliente", ""),
            titulo="Objetivos de Implantação atualizados",
            cliente_id=cliente_id,
            idcentral=cliente.get("idcentral", ""),
            cliente_nome=cliente.get("cliente", ""),
        )
    return jsonify(ok=True, objetivos=objetivos)


class _PrazoInvalidoError(Exception):
    pass


def _validar_prazo_dias(valor):
    """Prazo em dias (objetivo ou template) — None = sem prazo definido.
    Levanta _PrazoInvalidoError com a mensagem pronta pra resposta 400."""
    if valor is None:
        return None
    if isinstance(valor, bool):
        raise _PrazoInvalidoError("Prazo inválido.")
    try:
        prazo = int(valor)
    except (TypeError, ValueError):
        raise _PrazoInvalidoError("Prazo inválido.")
    if prazo < 1 or prazo > 3650:
        raise _PrazoInvalidoError("O prazo precisa ser entre 1 e 3650 dias.")
    return prazo


def _validar_itens_objetivo(data):
    if not isinstance(data, list) or len(data) > 100:
        return None, "Informe uma lista válida de até 100 sub-atividades."
    itens = []
    identificadores = set()
    for item in data:
        if not isinstance(item, dict):
            return None, "Cada sub-atividade precisa ser um objeto válido."
        item_id = item.get("id")
        if item_id is not None:
            if isinstance(item_id, bool) or not isinstance(item_id, (int, str)):
                return None, "Identificador de sub-atividade inválido."
            item_id = str(item_id).strip()
            if not item_id or len(item_id) > 64 or item_id in identificadores:
                return None, "Os identificadores das sub-atividades precisam ser únicos."
            identificadores.add(item_id)
        texto = str(item.get("texto") or "").strip()
        if not texto or len(texto) > 300:
            return None, "As sub-atividades precisam ter descrições de até 300 caracteres."
        itens.append({
            "id": item_id,
            "texto": texto,
            "feito": item.get("feito") is True,
        })
    return itens, None


def _validar_objetivos_detalhados(data):
    if not isinstance(data, dict):
        return None, "Informe os dados dos objetivos."
    objetivos_recebidos = data.get("objetivos")
    if not isinstance(objetivos_recebidos, list) or len(objetivos_recebidos) > 100:
        return None, "Informe uma lista válida de até 100 objetivos."
    objetivos = []
    ids_objetivos = set()
    for item in objetivos_recebidos:
        if not isinstance(item, dict):
            return None, "Cada objetivo precisa ser um objeto válido."
        item_id = item.get("id")
        if item_id is not None:
            if isinstance(item_id, bool) or not isinstance(item_id, (int, str)):
                return None, "Identificador de objetivo inválido."
            item_id = str(item_id).strip()
            if not item_id or len(item_id) > 64 or item_id in ids_objetivos:
                return None, "Os identificadores dos objetivos precisam ser únicos."
            ids_objetivos.add(item_id)
        nome = str(item.get("nome") or "").strip()
        if not nome or len(nome) > 300:
            return None, "Os objetivos precisam ter nomes de até 300 caracteres."
        itens, erro = _validar_itens_objetivo(item.get("itens", []))
        if erro:
            return None, erro
        origem_template_id = item.get("origem_template_id")
        if origem_template_id is not None:
            if isinstance(origem_template_id, bool):
                return None, "Template de origem inválido."
            try:
                origem_template_id = int(origem_template_id)
            except (TypeError, ValueError):
                return None, "Template de origem inválido."
            if origem_template_id < 1:
                return None, "Template de origem inválido."
        try:
            prazo_dias = _validar_prazo_dias(item.get("prazo_dias"))
        except _PrazoInvalidoError as e:
            return None, str(e)
        concluido_em = str(item.get("concluido_em") or "").strip()
        if concluido_em:
            try:
                datetime.strptime(concluido_em, "%Y-%m-%d")
            except ValueError:
                return None, "Data de conclusão do objetivo inválida."
        objetivos.append({
            "id": item_id,
            "nome": nome,
            "feito": item.get("feito") is True,
            "origem_template_id": origem_template_id,
            "itens": itens,
            "prazo_dias": prazo_dias,
            "concluido_em": concluido_em,
        })
    return objetivos, None


@bp.route("/api/objetivos-templates", methods=["GET", "POST"])
def api_objetivos_templates():
    if request.method == "GET":
        return jsonify(ok=True, templates=objetivos_sql.listar_templates())
    if not pode_area_config("config-templates-objetivos"):
        return jsonify(ok=False, error="Apenas administradores podem gerenciar templates de objetivos."), 403
    data = request.get_json(force=True) or {}
    if not isinstance(data, dict):
        return jsonify(ok=False, error="Informe os dados do template."), 400
    nome = str(data.get("nome") or "").strip()
    itens, erro = _validar_itens_objetivo(data.get("itens", []))
    if not nome or len(nome) > 300 or erro:
        return jsonify(ok=False, error=erro or "Informe um nome de até 300 caracteres."), 400
    try:
        prazo_dias = _validar_prazo_dias(data.get("prazo_dias"))
    except _PrazoInvalidoError as e:
        return jsonify(ok=False, error=str(e)), 400
    try:
        template = objetivos_sql.salvar_template(nome, itens, prazo_dias=prazo_dias)
    except objetivos_sql.NomeDuplicadoError:
        return jsonify(ok=False, error="Já existe um template com esse nome."), 409
    except objetivos_sql.IdentificadorInvalidoError:
        return jsonify(ok=False, error="Sub-atividade inválida para um novo template."), 400
    registrar_acao(
        acao="criar",
        entidade_tipo="objetivo_template",
        entidade_id=template["id"],
        entidade_nome=template["nome"],
        titulo="Template de objetivo criado",
    )
    return jsonify(ok=True, template=template), 201


@bp.route("/api/objetivos-templates/<int:template_id>", methods=["PUT", "DELETE"])
def api_objetivos_template(template_id):
    if not pode_area_config("config-templates-objetivos"):
        return jsonify(ok=False, error="Apenas administradores podem gerenciar templates de objetivos."), 403
    if request.method == "DELETE":
        try:
            objetivos_sql.excluir_template(template_id)
        except objetivos_sql.RegistroNaoEncontradoError:
            return jsonify(ok=False, error="Template não encontrado."), 404
        except objetivos_sql.TemplateUniversalProtegidoError:
            return jsonify(ok=False, error="O template universal \"Implantação\" não pode ser excluído."), 400
        registrar_acao(
            acao="excluir",
            entidade_tipo="objetivo_template",
            entidade_id=template_id,
            titulo="Template de objetivo excluído",
        )
        return jsonify(ok=True)

    data = request.get_json(force=True) or {}
    if not isinstance(data, dict):
        return jsonify(ok=False, error="Informe os dados do template."), 400
    nome = str(data.get("nome") or "").strip()
    itens, erro = _validar_itens_objetivo(data.get("itens", []))
    if not nome or len(nome) > 300 or erro:
        return jsonify(ok=False, error=erro or "Informe um nome de até 300 caracteres."), 400
    try:
        prazo_dias = _validar_prazo_dias(data.get("prazo_dias"))
    except _PrazoInvalidoError as e:
        return jsonify(ok=False, error=str(e)), 400
    try:
        template = objetivos_sql.salvar_template(nome, itens, template_id=template_id, prazo_dias=prazo_dias)
    except objetivos_sql.RegistroNaoEncontradoError:
        return jsonify(ok=False, error="Template não encontrado."), 404
    except objetivos_sql.NomeDuplicadoError:
        return jsonify(ok=False, error="Já existe um template com esse nome."), 409
    except objetivos_sql.IdentificadorInvalidoError:
        return jsonify(ok=False, error="Uma sub-atividade informada não pertence a este template."), 400
    registrar_acao(
        acao="editar",
        entidade_tipo="objetivo_template",
        entidade_id=template["id"],
        entidade_nome=template["nome"],
        titulo="Template de objetivo atualizado",
    )
    return jsonify(ok=True, template=template)


@bp.route(
    "/api/clientes/<int:cliente_id>/objetivos-implantacao-detalhados",
    methods=["GET", "PUT"],
)
def api_objetivos_implantacao_detalhados(cliente_id):
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if not cliente.get("tem_implantacao", True):
        return jsonify(ok=False, error="Esse cliente não possui Implantação."), 400
    if request.method == "GET":
        # Backfill preguiçoso do objetivo universal: clientes cadastrados
        # antes da migração que o criou não o recebem em lote (decisão
        # explícita, ver docs/HISTORICO_DECISOES.md), mas a usuária pediu pra
        # ele sempre aparecer — então garante aqui, na primeira vez que a
        # ficha é aberta (idempotente, não-op se já existir).
        objetivos_sql.criar_objetivo_universal_para_cliente(cliente_id)
        objetivos = objetivos_sql.listar_objetivos(cliente_id)
        if _sincronizar_eventos_objetivos_pendentes(cliente_id, objetivos):
            cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
        return jsonify(ok=True, objetivos=objetivos)
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode alterar objetivos."), 403
    data = request.get_json(force=True) or {}
    objetivos, erro = _validar_objetivos_detalhados(data)
    if erro:
        return jsonify(ok=False, error=erro), 400
    objetivos_antes = {str(o["id"]): o for o in objetivos_sql.listar_objetivos(cliente_id)}
    try:
        salvos = objetivos_sql.salvar_objetivos(cliente_id, objetivos)
    except objetivos_sql.IdentificadorInvalidoError:
        return jsonify(ok=False, error="Um identificador informado não pertence a este objetivo."), 400
    objetivos_depois = {str(o["id"]): o for o in salvos}
    titulos_legados = [
        f"Objetivo concluído: {anterior['nome']}"
        for objetivo_id, anterior in objetivos_antes.items()
        if anterior["feito"]
        and (atual := objetivos_depois.get(objetivo_id)) is not None
        and not atual["feito"]
        and anterior["nome"] != atual["nome"]
    ]
    timeline_alterada = _sincronizar_eventos_objetivos_pendentes(
        cliente_id,
        salvos,
        titulos_legados=titulos_legados,
    )
    for objetivo in salvos:
        if objetivo["feito"] and not objetivos_antes.get(str(objetivo["id"]), {}).get("feito"):
            _registrar_evento_automatico_cliente(
                cliente_id,
                f"Objetivo concluído: {objetivo['nome']}",
                origem_tipo="objetivo",
                origem_id=objetivo["id"],
            )
    if timeline_alterada:
        cliente_eventos_sql.recalcular_ultima_acao(cliente_id)
    registrar_acao(
        acao="editar",
        entidade_tipo="cliente",
        entidade_id=cliente_id,
        entidade_nome=cliente.get("cliente", ""),
        titulo="Objetivos de Implantação atualizados",
        cliente_id=cliente_id,
        idcentral=cliente.get("idcentral", ""),
        cliente_nome=cliente.get("cliente", ""),
    )
    return jsonify(ok=True, objetivos=salvos)


@bp.route("/api/impedimentos/categorias", methods=["GET"])
def api_impedimentos_categorias():
    return jsonify(ok=True, categorias=impedimentos_sql.CATEGORIAS)


def _validar_impedimento(data, exigir_categoria_responsabilidade=True):
    if not isinstance(data, dict):
        return None, "Informe os dados do impedimento."
    dados = {}
    if exigir_categoria_responsabilidade or "responsabilidade" in data:
        responsabilidade = str(data.get("responsabilidade") or "").strip()
        if responsabilidade not in impedimentos_sql.RESPONSABILIDADES:
            return None, "Responsabilidade inválida."
        dados["responsabilidade"] = responsabilidade
    if exigir_categoria_responsabilidade or "categoria" in data:
        categoria = str(data.get("categoria") or "").strip()
        responsabilidade = dados.get("responsabilidade") or str(data.get("responsabilidade") or "").strip()
        categorias_validas = impedimentos_sql.CATEGORIAS.get(responsabilidade, [])
        if not categoria or categoria not in categorias_validas:
            return None, "Categoria inválida para a responsabilidade informada."
        dados["categoria"] = categoria
    for campo, limite in (("descricao", 2000), ("impacto", 1000), ("proxima_acao", 1000), ("responsavel", 200)):
        if campo in data:
            valor = str(data.get(campo) or "").strip()
            if len(valor) > limite:
                return None, f"O campo \"{campo}\" excedeu o tamanho máximo."
            dados[campo] = valor
    if "data_inicio" in data:
        data_inicio = str(data.get("data_inicio") or "").strip()
        if data_inicio and not re.match(r"^\d{4}-\d{2}-\d{2}$", data_inicio):
            return None, "Data de início inválida."
        dados["data_inicio"] = data_inicio
    return dados, None


@bp.route("/api/clientes/<int:cliente_id>/objetivos/<int:objetivo_id>/impedimentos", methods=["GET", "POST"])
def api_impedimentos_objetivo(cliente_id, objetivo_id):
    objetivo_nome = objetivos_sql.buscar_objetivo_do_cliente(objetivo_id, cliente_id)
    if objetivo_nome is None:
        return jsonify(ok=False, error="Objetivo não encontrado para este cliente."), 404
    if request.method == "GET":
        return jsonify(ok=True, impedimentos=impedimentos_sql.listar_impedimentos(objetivo_id))
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode registrar impedimentos."), 403
    data = request.get_json(force=True) or {}
    dados, erro = _validar_impedimento(data)
    if erro:
        return jsonify(ok=False, error=erro), 400
    impedimento = impedimentos_sql.criar_impedimento(objetivo_id, dados)
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    registrar_acao(
        acao="criar", entidade_tipo="impedimento", entidade_id=impedimento["id"],
        entidade_nome=f"{impedimento['categoria']} ({objetivo_nome})",
        titulo="Impedimento registrado", cliente_id=cliente_id,
        idcentral=cliente.get("idcentral", "") if cliente else "",
        cliente_nome=cliente.get("cliente", "") if cliente else "",
    )
    _registrar_evento_automatico_cliente(
        cliente_id, f"Impedimento registrado: {impedimento['categoria']} ({objetivo_nome})",
    )
    return jsonify(ok=True, impedimento=impedimento), 201


ROTULOS_IMPEDIMENTO = {
    "responsabilidade": "Responsabilidade", "categoria": "Categoria", "descricao": "Descrição",
    "proxima_acao": "Próxima ação", "data_inicio": "Data de início", "impacto": "Impacto", "responsavel": "Responsável",
}


def _impedimento_legivel(impedimento):
    """Valores como aparecem na Ficha, para o histórico."""
    data = impedimento["data_inicio"]
    return {
        **impedimento,
        "responsabilidade": impedimento["responsabilidade"].capitalize(),
        "data_inicio": "/".join(reversed(data.split("-"))) if data else "",
    }


@bp.route("/api/impedimentos/<int:impedimento_id>", methods=["PUT"])
def api_editar_impedimento(impedimento_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode editar impedimentos."), 403
    contexto = impedimentos_sql.buscar_contexto(impedimento_id)
    if contexto is None:
        return jsonify(ok=False, error="Impedimento não encontrado."), 404
    cliente_id, objetivo_nome = contexto
    data = request.get_json(force=True) or {}
    dados, erro = _validar_impedimento(data, exigir_categoria_responsabilidade=False)
    if erro:
        return jsonify(ok=False, error=erro), 400
    try:
        antes, impedimento = impedimentos_sql.atualizar_impedimento(impedimento_id, dados)
    except impedimentos_sql.RegistroNaoEncontradoError:
        return jsonify(ok=False, error="Impedimento não encontrado."), 404
    mudancas = diff_campos(_impedimento_legivel(antes), _impedimento_legivel(impedimento), ROTULOS_IMPEDIMENTO)
    if not mudancas:  # salvar sem mudar nada não vai para o histórico
        return jsonify(ok=True, impedimento=impedimento)
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    registrar_acao(
        acao="editar", entidade_tipo="impedimento", entidade_id=impedimento_id,
        entidade_nome=f"{impedimento['categoria']} ({objetivo_nome})", mudancas=mudancas,
        titulo="Impedimento atualizado", cliente_id=cliente_id,
        idcentral=cliente.get("idcentral", "") if cliente else "",
        cliente_nome=cliente.get("cliente", "") if cliente else "",
    )
    return jsonify(ok=True, impedimento=impedimento)


@bp.route("/api/impedimentos/<int:impedimento_id>/resolver", methods=["PUT"])
def api_resolver_impedimento(impedimento_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode resolver impedimentos."), 403
    contexto = impedimentos_sql.buscar_contexto(impedimento_id)
    if contexto is None:
        return jsonify(ok=False, error="Impedimento não encontrado."), 404
    cliente_id, objetivo_nome = contexto
    data = request.get_json(force=True) or {}
    data_resolucao = str(data.get("data_resolucao") or "").strip()
    if data_resolucao and not re.match(r"^\d{4}-\d{2}-\d{2}$", data_resolucao):
        return jsonify(ok=False, error="Data de resolução inválida."), 400
    try:
        impedimento = impedimentos_sql.resolver_impedimento(impedimento_id, data_resolucao or None)
    except impedimentos_sql.RegistroNaoEncontradoError:
        return jsonify(ok=False, error="Impedimento não encontrado."), 404
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    registrar_acao(
        acao="editar", entidade_tipo="impedimento", entidade_id=impedimento_id,
        entidade_nome=f"{impedimento['categoria']} ({objetivo_nome})",
        titulo="Impedimento resolvido", cliente_id=cliente_id,
        idcentral=cliente.get("idcentral", "") if cliente else "",
        cliente_nome=cliente.get("cliente", "") if cliente else "",
    )
    _registrar_evento_automatico_cliente(
        cliente_id, f"Impedimento resolvido: {impedimento['categoria']} ({objetivo_nome})",
    )
    return jsonify(ok=True, impedimento=impedimento)


@bp.route("/api/impedimentos/<int:impedimento_id>/reabrir", methods=["PUT"])
def api_reabrir_impedimento(impedimento_id):
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode reabrir impedimentos."), 403
    contexto = impedimentos_sql.buscar_contexto(impedimento_id)
    if contexto is None:
        return jsonify(ok=False, error="Impedimento não encontrado."), 404
    cliente_id, objetivo_nome = contexto
    try:
        impedimento = impedimentos_sql.reabrir_impedimento(impedimento_id)
    except impedimentos_sql.RegistroNaoEncontradoError:
        return jsonify(ok=False, error="Impedimento não encontrado."), 404
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    registrar_acao(
        acao="editar", entidade_tipo="impedimento", entidade_id=impedimento_id,
        entidade_nome=f"{impedimento['categoria']} ({objetivo_nome})",
        titulo="Impedimento reaberto", cliente_id=cliente_id,
        idcentral=cliente.get("idcentral", "") if cliente else "",
        cliente_nome=cliente.get("cliente", "") if cliente else "",
    )
    return jsonify(ok=True, impedimento=impedimento)


@bp.route("/api/clientes/<int:cliente_id>/diagnostico-prontidao", methods=["GET", "PUT"])
def api_diagnostico_prontidao(cliente_id):
    """Diagnóstico de prontidão (seção 7 do contexto de negócio) — avaliação
    das condições iniciais do cliente, pra antecipar problemas nos primeiros
    30 dias. Não é checklist de tarefas; cada campo é True/False/null (null
    = não avaliado ainda, diferente de "não possui"). Salvar sem mudança não
    grava nem registra ação."""
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if request.method == "GET":
        return jsonify(ok=True, diagnostico=diagnostico_sql.buscar(cliente_id))
    if not _posso_operar():
        return jsonify(ok=False, error="Perfil de visualização não pode alterar o diagnóstico de prontidão."), 403
    data = request.get_json(force=True) or {}
    if not isinstance(data, dict):
        return jsonify(ok=False, error="Informe os dados do diagnóstico."), 400
    dados = {}
    for campo in diagnostico_sql.CAMPOS:
        if campo in data:
            valor = data.get(campo)
            if valor is not None and not isinstance(valor, bool):
                return jsonify(ok=False, error=f"O campo \"{campo}\" precisa ser verdadeiro, falso ou vazio."), 400
            dados[campo] = valor
    if "observacoes" in data:
        observacoes = str(data.get("observacoes") or "").strip()
        if len(observacoes) > 2000:
            return jsonify(ok=False, error="Observações excederam o tamanho máximo."), 400
        dados["observacoes"] = observacoes
    usuario_nome = session.get("app_usuario_responsavel") or session.get("app_usuario_nome", "")
    try:
        diagnostico, mudancas = diagnostico_sql.salvar(cliente_id, dados, usuario_nome=usuario_nome)
    except diagnostico_sql.RegistroNaoEncontradoError:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if mudancas:
        registrar_acao(
            acao="editar", entidade_tipo="cliente", entidade_id=cliente_id,
            entidade_nome=cliente.get("cliente", ""),
            mudancas=mudancas,
            # Histórico da Ficha: só as respostas; o texto das observações fica
            # na auditoria.
            descricao="; ".join(f"{m['rotulo']}: {m['valor_de']} → {m['valor_para']}"
                                for m in mudancas if m["campo"] != "observacoes"),
            titulo="Diagnóstico de Implantação atualizado",
            cliente_id=cliente_id, idcentral=cliente.get("idcentral", ""),
            cliente_nome=cliente.get("cliente", ""),
        )
    return jsonify(ok=True, diagnostico=diagnostico)


@bp.route("/api/clientes/<int:cliente_id>/implantado", methods=["PUT"])
def salvar_implantado_cliente(cliente_id):
    """Switch "Implantado" — decisão da equipe, de propósito independente dos
    marcos (concluir um marco não liga o "Implantado" nem sugere ligar).
    Guarda quando e quem ligou; desligar limpa os dois."""
    data = request.get_json(force=True) or {}
    doc_atual_dict = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not doc_atual_dict:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    implantado = bool(data.get("implantado"))
    if not implantado and doc_atual_dict.get("estagio") in FASES_SEMPRE_IMPLANTADO:
        return jsonify(ok=False, error=(
            f"Cliente em {ROTULOS_FASE.get(doc_atual_dict['estagio'])} já é implantado — pra desmarcar, "
            "volte a fase de vida dele pra Onboarding."
        )), 400
    if implantado == bool(doc_atual_dict.get("implantado")):
        return jsonify(ok=True, implantado=implantado,
                       implantado_em=doc_atual_dict.get("implantado_em", ""),
                       implantado_por=doc_atual_dict.get("implantado_por", ""))
    campos = {
        "implantado": implantado,
        "implantado_em": time.strftime("%Y-%m-%d") if implantado else "",
        "implantado_por": (session.get("app_usuario_responsavel") or session.get("app_usuario_nome", "")) if implantado else "",
    }
    # Switch independente da fase (implantação é trilha paralela ao
    # onboarding desde 2026-12-01). Dado antigo ainda na fase legada
    # "implantacao" é normalizado pra Onboarding aqui.
    titulo = "Cliente marcado como implantado" if implantado else "Cliente desmarcado como implantado"
    if doc_atual_dict.get("estagio") not in ESTAGIOS_CLIENTE:
        campos["estagio"] = ESTAGIO_CLIENTE_PADRAO
    clientes_sql.atualizar_cliente(cliente_id, campos)
    registrar_acao(
        acao="editar", entidade_tipo="cliente", entidade_id=cliente_id,
        entidade_nome=doc_atual_dict.get("cliente", ""),
        titulo=titulo,
        cliente_id=cliente_id, idcentral=doc_atual_dict.get("idcentral", ""),
        cliente_nome=doc_atual_dict.get("cliente", ""),
    )
    return jsonify(ok=True, **campos)


# --- IMPORTAÇÃO DE CLIENTES POR PLANILHA (Implantação) ---
# Cadastro em massa direto no Firestore (sem chamada nenhuma pra SSX, ao
# contrário da Área de Importação de Ferramentas Auxiliares) — por isso não
# precisa da fila/polling em thread separada que aquela usa: grava tudo num
# único request, síncrono.
COLUNAS_IMPORT_CLIENTES = {
    "idcentral": "IdCentral",
    "cliente": "Cliente",
    "data_entrada": "Data de entrada",
    "etapa": "Etapa",
    "csm": "Responsável",
    "objetivo": "Objetivo",
    "valor_contrato": "Valor de contrato",
    "momento": "Momento do Cliente",
    "flag": "Flag",
    "vendedor": "Vendedor",
    "persona": "Persona",
    "decisor_nome": "Nome do Decisor",
    "decisor_whatsapp": "WhatsApp do Decisor",
    "estado": "Estado",
    "cidade": "Cidade",
}

# A prévia validada fica no banco (uploads_sql, tipo "import_clientes") entre
# o /preview e o /confirmar — sobrevive a restart e funciona com vários
# workers; o /confirmar consome (apaga).


def _planilha_clientes_para_linhas(df):
    """Converte o DataFrame lido do Excel numa lista de dicts no formato que
    _dados_cliente espera, casando os cabeçalhos da planilha por nome (sem
    diferenciar maiúsculas/minúsculas nem espaço nas pontas) — coluna
    desconhecida é ignorada, coluna esperada ausente vira vazio."""
    colunas_normalizadas = {str(c).strip().lower(): c for c in df.columns}
    linhas = []
    for _, row in df.iterrows():
        linha = {}
        for campo, rotulo in COLUNAS_IMPORT_CLIENTES.items():
            col_original = colunas_normalizadas.get(rotulo.lower())
            valor = row[col_original] if col_original is not None else ""
            linha[campo] = "" if pd.isna(valor) else str(valor).strip()
        linhas.append(linha)
    return linhas


@bp.route("/api/clientes/importar/modelo")
def modelo_import_clientes():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(list(COLUNAS_IMPORT_CLIENTES.values()))
    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return Response(
        buffer.getvalue(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="modelo_importacao_clientes.xlsx"'},
    )


@bp.route("/api/clientes/importar/preview", methods=["POST"])
@requer_operador
def preview_import_clientes():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    try:
        df = pd.read_excel(request.files["arquivo"], dtype=str)
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao ler Excel: {e}"), 400

    existentes = clientes_sql.idcentrals_existentes()
    vistos_no_arquivo = set()
    resultado = []
    for pos, linha in enumerate(_planilha_clientes_para_linhas(df)):
        dados = _dados_cliente(linha)
        if dados is None:
            erro = "IdCentral é obrigatório."
        elif dados["idcentral"] in vistos_no_arquivo:
            erro = "IdCentral repetido nesta planilha."
        elif dados["idcentral"] in existentes:
            erro = "Já existe um cliente cadastrado com esse IdCentral."
        else:
            erro = None
            vistos_no_arquivo.add(dados["idcentral"])
        # Linha 1 da planilha é o cabeçalho — "linha" aqui é o número que a
        # pessoa vê se abrir o arquivo no Excel.
        resultado.append({"linha": pos + 2, "dados": dados, "erro": erro})

    file_id = uploads_sql.guardar("import_clientes", _usuario_id_sessao(), dados=resultado)

    prontos = sum(1 for r in resultado if r["erro"] is None)
    return jsonify(
        ok=True, file_id=file_id, linhas=resultado,
        total=len(resultado), prontos=prontos, com_erro=len(resultado) - prontos,
    )


@bp.route("/api/clientes/importar/confirmar", methods=["POST"])
@requer_operador
def confirmar_import_clientes():
    body = request.get_json(force=True) or {}
    upload = uploads_sql.consumir(body.get("file_id"), "import_clientes", _usuario_id_sessao())
    resultado = upload["dados"] if upload else None
    if resultado is None:
        return jsonify(ok=False, error="Prévia não encontrada — suba o arquivo de novo."), 400

    sucessos, erros = _gravar_import_clientes(resultado)
    return jsonify(ok=True, sucessos=sucessos, erros=erros)


def _gravar_import_clientes(resultado):
    # Revalida os IdCentrals na hora de gravar (pode ter mudado desde o
    # preview — ex.: outra pessoa importando ao mesmo tempo).
    existentes = clientes_sql.idcentrals_existentes()
    vistos_no_arquivo = set()
    sucessos = 0
    erros = []
    for linha in resultado:
        dados = linha["dados"]
        if linha["erro"] or dados is None:
            erros.append({"linha": linha["linha"], "motivo": linha["erro"] or "IdCentral é obrigatório."})
            continue
        if dados["idcentral"] in vistos_no_arquivo or dados["idcentral"] in existentes:
            erros.append({"linha": linha["linha"], "motivo": "Já existe um cliente com esse IdCentral."})
            continue
        vistos_no_arquivo.add(dados["idcentral"])
        try:
            clientes_sql.criar_cliente(dados)
        except clientes_sql.IdCentralEmUsoError:
            erros.append({"linha": linha["linha"], "motivo": "Já existe um cliente com esse IdCentral."})
            continue
        sucessos += 1

    return sucessos, erros
