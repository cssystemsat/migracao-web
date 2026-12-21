"""Conversor de planilha: uo (tela: frontend/src/telas/ferramentas/conversores/).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import threading
import uuid

import pandas as pd
import requests
from flask import Blueprint, jsonify, request

import conversor_uo

from rotas.ssx import (
    _ler_planilha_validador, LISTAGENS, requisicao_padrao, _token_para, guardar_df_para_importacao,
)

from rotas.conversores.estado import UploadsConversor  # noqa: E402

bp = Blueprint("conversores_uo", __name__)


# Idem, mas pro Conversor de Unidades Organizacionais: chave de
# validador_importacao/tipo_uo.py CAMPOS_UO -> campo aceito por PARAMS["uo"]
# (OrganizationalUnit/Insert). Cobertura completa (6/6) — mesma situação de
# Rastreador/SIM Card, diferente de Veículo.
CONVERSOR_UO_PARA_API = {
    "codigo_integracao": "OrganizationalUnitIntegrationCode",
    "nome": "Name",
    "tipo": "TypeOrganizationalUnit",
    "unidade_pai": "ParentOrganizationalUnitIntegrationCode",
    "codigo_integracao_cliente": "ClientIntegrationCode",
    "descricao": "Description",
}


# --- CONVERSOR DE PLANILHA DE UNIDADES ORGANIZACIONAIS (importação para a SSX) ---
# Mesmo fluxo e mesmo molde dos blocos acima, reaproveitando
# validador_importacao/ (TIPO_UO) como única fonte de verdade das regras
# (ver conversor_uo.py). ÚNICO dos 5 conversores SEM rota de "exportar": a
# SSX não tem layout de arquivo pra Unidade Organizacional, só a API
# (`OrganizationalUnit/Insert`, confirmado no Swagger) — por isso "Importar
# via API" é a única forma de concluir aqui, nunca "Baixar arquivo".
CONVERSOR_UO_UPLOADS = UploadsConversor()  # limpa planilhas paradas há 3h (estado.py)
CONVERSOR_UO_LOCK = threading.Lock()

# Campos liberados pra "preencher pra todas as linhas" — Tipo, Cliente e
# Unidade pai normalmente valem o mesmo pra toda uma leva de UOs importada
# de uma vez (mesmo cliente/hierarquia). Checado no servidor pra não
# aceitar um "campo" qualquer vindo do corpo da requisição.
CONVERSOR_UO_CAMPOS_PREENCHIVEIS = {"tipo", "codigo_integracao_cliente", "unidade_pai"}


@bp.route("/api/conversor-uo/campos")
def conversor_uo_campos():
    campos = []
    for campo in conversor_uo.CAMPOS_UO:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({
            "chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio,
            "tipo": campo.tipo, "tamanho_max": campo.tamanho_max,
        })
    return jsonify(ok=True, campos=campos)


@bp.route("/api/conversor-uo/upload", methods=["POST"])
def conversor_uo_upload():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    arquivo = request.files["arquivo"]
    try:
        df = _ler_planilha_validador(arquivo)
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao ler o arquivo: {e}"), 400
    if df.empty:
        return jsonify(ok=False, error="A planilha está vazia."), 400

    file_id = uuid.uuid4().hex
    nome_base = os.path.splitext(arquivo.filename or "unidades_organizacionais")[0]
    with CONVERSOR_UO_LOCK:
        CONVERSOR_UO_UPLOADS[file_id] = {"df": df, "nome_base": nome_base, "registros": None}
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/conversor-uo/mapear", methods=["POST"])
def conversor_uo_mapear():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}  # {chave_destino: coluna_origem}

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
    if entry is None:
        return jsonify(ok=False, error="Arquivo não encontrado. Envie novamente."), 400
    if not mapping:
        return jsonify(ok=False, error="Mapeie ao menos uma coluna antes de continuar."), 400

    df = entry["df"]
    colunas_validas = set(df.columns)
    mapping_valido = {chave: col for chave, col in mapping.items() if col in colunas_validas}

    registros = []
    for pos, row in enumerate(df.itertuples(index=False), start=1):
        row_dict = dict(zip(df.columns, row))
        dados = {}
        for chave, col in mapping_valido.items():
            valor = row_dict.get(col)
            dados[chave] = "" if (valor is None or str(valor).strip().lower() == "nan") else str(valor).strip()
        registros.append({"indice": pos, "original": dict(dados), "dados": dict(dados)})

    with CONVERSOR_UO_LOCK:
        entry["registros"] = registros

    return jsonify(ok=True, total=len(registros), registros=registros)


@bp.route("/api/conversor-uo/usar-como-upload", methods=["POST"])
def conversor_uo_usar_como_upload():
    """Transforma os registros JÁ carregados/editados no Conversor de UO
    num "upload" do modal de importação genérico (uploads_sql tipo \"import\", o mesmo upload
    usado por /api/import/upload) — pro botão "Importar via API" não
    obrigar a pessoa a exportar e re-enviar o arquivo que ela já tem na
    tela. Mesmo padrão de conversor_rastreadores_usar_como_upload (sem
    nenhum ajuste de valor, diferente de Áreas: todo campo de PARAMS["uo"]
    já nasce no formato que a API espera)."""
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Carregue e mapeie uma planilha no Conversor de Unidades Organizacionais antes."), 400

    registros = entry["registros"]
    rotulo_por_chave = {c.chave: c.rotulo for c in conversor_uo.CAMPOS_UO}
    chaves = list(registros[0]["dados"].keys())
    colunas = [rotulo_por_chave.get(chave, chave) for chave in chaves]

    linhas = [
        {rotulo_por_chave.get(chave, chave): r["dados"].get(chave, "") for chave in chaves}
        for r in registros
    ]
    df = pd.DataFrame(linhas, columns=colunas, dtype=str)

    novo_file_id = guardar_df_para_importacao(df)

    mapeamento_sugerido = {}
    for chave in chaves:
        campo_api = CONVERSOR_UO_PARA_API.get(chave)
        if campo_api:
            mapeamento_sugerido[campo_api] = rotulo_por_chave.get(chave, chave)

    return jsonify(
        ok=True, file_id=novo_file_id, colunas=colunas, total_linhas=len(df),
        mapeamento_sugerido=mapeamento_sugerido,
    )


@bp.route("/api/conversor-uo/editar", methods=["POST"])
def conversor_uo_editar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")
    campo = body.get("campo")
    valor = body.get("valor", "")

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
    campos_validos = {c.chave for c in conversor_uo.CAMPOS_UO}
    if campo not in campos_validos:
        return jsonify(ok=False, error="Campo desconhecido."), 400

    # Altera dentro do lock: com várias threads (gunicorn gthread), duas
    # edições/exclusões da mesma planilha não se atropelam.
    with CONVERSOR_UO_LOCK:
        registro = next((r for r in entry["registros"] if r["indice"] == indice), None)
        if registro is not None:
            registro["dados"][campo] = str(valor).strip()
    if registro is None:
        return jsonify(ok=False, error="Registro não encontrado."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-uo/excluir-linha", methods=["POST"])
def conversor_uo_excluir_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
        if entry is None or not entry.get("registros"):
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if r["indice"] != indice]
        if len(entry["registros"]) == tamanho_antes:
            return jsonify(ok=False, error="Linha não encontrada."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-uo/adicionar-linha", methods=["POST"])
def conversor_uo_adicionar_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        proximo_indice = max((r["indice"] for r in registros), default=0) + 1
        chaves = list(registros[0]["dados"].keys()) if registros else [c.chave for c in conversor_uo.CAMPOS_UO]
        dados_vazios = {chave: "" for chave in chaves}
        novo = {"indice": proximo_indice, "original": dict(dados_vazios), "dados": dict(dados_vazios)}
        registros.append(novo)
    return jsonify(ok=True, registro=novo)


@bp.route("/api/conversor-uo/limpar-vazias", methods=["POST"])
def conversor_uo_limpar_vazias():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if any((v or "").strip() for v in r["dados"].values())]
        removidos = tamanho_antes - len(entry["registros"])
    return jsonify(ok=True, removidos=removidos)


@bp.route("/api/conversor-uo/transformar", methods=["POST"])
def conversor_uo_transformar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    acao = body.get("acao")
    params = body.get("params") or {}
    indices_alvo = body.get("indices")  # lista de int, ou None/omitido = todas as linhas

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]
    alterados = set()
    extra = {}

    if acao == "preencher_campo":
        campo = params.get("campo")
        valor = (params.get("valor") or "").strip()
        if campo not in CONVERSOR_UO_CAMPOS_PREENCHIVEIS:
            return jsonify(ok=False, error="Campo inválido para preenchimento em massa."), 400
        if not valor:
            return jsonify(ok=False, error="Informe o valor a ser preenchido."), 400
        extra = conversor_uo.preencher_campo_todas_linhas(alvo, alterados, campo, valor)

    else:
        return jsonify(ok=False, error="Ação de transformação desconhecida."), 400

    registros_alterados = [r for r in registros if r["indice"] in alterados]
    resposta = dict(ok=True, total_alterados=len(alterados), registros=registros_alterados)
    resposta.update(extra)
    return jsonify(**resposta)


@bp.route("/api/conversor-uo/validar", methods=["POST"])
def conversor_uo_validar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    por_posicao = conversor_uo.validar_registros(registros)

    problemas = []
    n_erro = 0
    for pos, registro in enumerate(registros):
        problema = por_posicao.get(pos, {"erros": [], "avisos": []})
        erros = list(problema["erros"])
        avisos = list(problema["avisos"])
        if not erros and not avisos:
            continue
        if erros:
            n_erro += 1
        problemas.append({"indice": registro["indice"], "erros": erros, "avisos": avisos})

    return jsonify(ok=True, total=len(registros), n_ok=len(registros) - n_erro, n_erro=n_erro, problemas=problemas)


# Verificação na SSX (opcional — exige login na própria API): duas
# checagens na mesma sessão/token — mesmo padrão de
# conversor_rastreadores_verificar_duplicidade. 1) Duplicidade
# (verificar_duplicidade_ssx): código que NÃO deveria já existir. 2)
# Referências (verificar_referencias_ssx): Unidade pai e cliente que
# DEVERIAM já existir — senão a API rejeita a linha na importação de
# verdade ("Tipo" fica de fora: o próprio Swagger documenta criação
# automática, ver conversor_uo.verificar_referencias_ssx).
@bp.route("/api/conversor-uo/verificar-duplicidade", methods=["POST"])
def conversor_uo_verificar_duplicidade():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indices_alvo = body.get("indices")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_UO_LOCK:
        entry = CONVERSOR_UO_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]

    try:
        uos_ssx = requisicao_padrao(LISTAGENS["uos"]["endpoint"], LISTAGENS["uos"]["payload"], token)
        clientes_ssx = requisicao_padrao(LISTAGENS["clientes"]["endpoint"], LISTAGENS["clientes"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    por_indice_dup = conversor_uo.verificar_duplicidade_ssx(alvo, uos_ssx)
    por_indice_ref = conversor_uo.verificar_referencias_ssx(alvo, uos_ssx, clientes_ssx)

    por_indice = {}
    for origem in (por_indice_dup, por_indice_ref):
        for idx, p in origem.items():
            entrada = por_indice.setdefault(idx, {"erros": [], "avisos": []})
            entrada["erros"].extend(p["erros"])
            entrada["avisos"].extend(p["avisos"])

    problemas = [{"indice": idx, "erros": p["erros"], "avisos": p["avisos"]} for idx, p in por_indice.items()]
    return jsonify(
        ok=True, total_verificados=len(alvo), total_duplicados=len(problemas), problemas=problemas,
    )
