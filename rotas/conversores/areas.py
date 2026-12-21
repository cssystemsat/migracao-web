"""Conversor de planilha: areas (tela: frontend/src/telas/ferramentas/conversores/).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import threading
import uuid

import pandas as pd
import requests
from flask import Blueprint, Response, jsonify, request

import conversor_areas

from rotas.ssx import (
    _ler_planilha_validador, LISTAGENS, requisicao_padrao, _token_para, guardar_df_para_importacao,
)

from rotas.conversores.estado import UploadsConversor  # noqa: E402

bp = Blueprint("conversores_areas", __name__)


# Idem, mas pro Conversor de Áreas: chave de
# validador_importacao/tipo_area.py CAMPOS_AREA -> campo aceito por
# PARAMS["area"] (Geography/Insert). "Cor" fica de fora (API não aceita);
# "Tipo" precisa virar código (1/2/3) e "Tolerância" precisa de um default
# quando vazia — os dois ajustes acontecem em
# conversor_areas_usar_como_upload, não aqui (este dict só mapeia NOMES de
# campo, não transforma valores).
CONVERSOR_AREAS_PARA_API = {
    "codigo_integracao": "GeographyIntegrationCode",
    "nome": "Name",
    "descricao": "Description",
    "tipo": "Type",
    "coordenadas": "Area",
    "tolerancia": "Tolerance",
    "grupo": "GroupIntegrationCode",
    "categoria": "ListCategoryIntegrationCode",
}


# --- CONVERSOR DE PLANILHA DE ÁREAS (importação para a SSX) ---
# Mesmo fluxo e mesmo molde dos blocos acima, reaproveitando
# validador_importacao/ (TIPO_AREA) como única fonte de verdade das regras
# (ver conversor_areas.py). Caminho "via planilha" — complementa o
# Conversor KML -> SSX (conversorkml.py, 100% client-side), que cobre o
# caminho "via arquivo de mapa"; os dois exportam o mesmo layout de arquivo.
# Sem rota de duplicidade de verdade contra a SSX: não existe
# "Geography/List" no Swagger (só Insert/Update/Delete/ListCategories/
# ListGroups) — só dá pra conferir se Categoria/Grupo já estão cadastrados
# (verificar_referencias_ssx), não se a própria área já existe.
CONVERSOR_AREAS_UPLOADS = UploadsConversor()  # limpa planilhas paradas há 3h (estado.py)
CONVERSOR_AREAS_LOCK = threading.Lock()

# Campos liberados pra "preencher pra todas as linhas" (Categoria/Grupo/Cor
# costumam valer o mesmo pra toda uma leva de áreas importada de uma vez).
# Checado no servidor pra não aceitar um "campo" qualquer vindo do corpo da
# requisição.
CONVERSOR_AREAS_CAMPOS_PREENCHIVEIS = {"categoria", "grupo", "cor", "tolerancia"}


@bp.route("/api/conversor-areas/campos")
def conversor_areas_campos():
    campos = []
    for campo in conversor_areas.CAMPOS_AREA:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({
            "chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio,
            "tipo": campo.tipo, "tamanho_max": campo.tamanho_max,
        })
    return jsonify(ok=True, campos=campos)


@bp.route("/api/conversor-areas/upload", methods=["POST"])
def conversor_areas_upload():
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
    nome_base = os.path.splitext(arquivo.filename or "areas")[0]
    with CONVERSOR_AREAS_LOCK:
        CONVERSOR_AREAS_UPLOADS[file_id] = {"df": df, "nome_base": nome_base, "registros": None}
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/conversor-areas/mapear", methods=["POST"])
def conversor_areas_mapear():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}  # {chave_destino: coluna_origem}

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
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

    with CONVERSOR_AREAS_LOCK:
        entry["registros"] = registros

    return jsonify(ok=True, total=len(registros), registros=registros)


@bp.route("/api/conversor-areas/usar-como-upload", methods=["POST"])
def conversor_areas_usar_como_upload():
    """Transforma os registros JÁ carregados/editados no Conversor de Áreas
    num "upload" do modal de importação genérico (uploads_sql tipo \"import\", o mesmo upload
    usado por /api/import/upload) — pro botão "Importar via API" não
    obrigar a pessoa a exportar e re-enviar o arquivo que ela já tem na
    tela. Mesmo padrão de conversor_simcards_usar_como_upload, mais dois
    ajustes só deste domínio: a API (Geography/Insert) espera "Type" como
    código (1/2/3), não o rótulo "Área"/"Rota"/"Ponto" editado na tela; e
    exige "Tolerance" sempre, mesmo quando o manual de arquivo só pede pra
    Ponto — linha sem tolerância preenchida manda 0."""
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Carregue e mapeie uma planilha no Conversor de Áreas antes."), 400

    registros = entry["registros"]
    rotulo_por_chave = {c.chave: c.rotulo for c in conversor_areas.CAMPOS_AREA}
    chaves = list(registros[0]["dados"].keys())
    colunas = [rotulo_por_chave.get(chave, chave) for chave in chaves]

    linhas = []
    for r in registros:
        dados = dict(r["dados"])
        dados["tipo"] = conversor_areas._TIPO_PARA_CODIGO.get(dados.get("tipo", ""), dados.get("tipo", ""))
        if not str(dados.get("tolerancia", "")).strip():
            dados["tolerancia"] = "0"
        linhas.append({rotulo_por_chave.get(chave, chave): dados.get(chave, "") for chave in chaves})
    df = pd.DataFrame(linhas, columns=colunas, dtype=str)

    novo_file_id = guardar_df_para_importacao(df)

    mapeamento_sugerido = {}
    for chave in chaves:
        campo_api = CONVERSOR_AREAS_PARA_API.get(chave)
        if campo_api:
            mapeamento_sugerido[campo_api] = rotulo_por_chave.get(chave, chave)

    return jsonify(
        ok=True, file_id=novo_file_id, colunas=colunas, total_linhas=len(df),
        mapeamento_sugerido=mapeamento_sugerido,
    )


@bp.route("/api/conversor-areas/editar", methods=["POST"])
def conversor_areas_editar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")
    campo = body.get("campo")
    valor = body.get("valor", "")

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
    campos_validos = {c.chave for c in conversor_areas.CAMPOS_AREA}
    if campo not in campos_validos:
        return jsonify(ok=False, error="Campo desconhecido."), 400

    # Altera dentro do lock: com várias threads (gunicorn gthread), duas
    # edições/exclusões da mesma planilha não se atropelam.
    with CONVERSOR_AREAS_LOCK:
        registro = next((r for r in entry["registros"] if r["indice"] == indice), None)
        if registro is not None:
            registro["dados"][campo] = str(valor).strip()
    if registro is None:
        return jsonify(ok=False, error="Registro não encontrado."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-areas/excluir-linha", methods=["POST"])
def conversor_areas_excluir_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
        if entry is None or not entry.get("registros"):
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if r["indice"] != indice]
        if len(entry["registros"]) == tamanho_antes:
            return jsonify(ok=False, error="Linha não encontrada."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-areas/adicionar-linha", methods=["POST"])
def conversor_areas_adicionar_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        proximo_indice = max((r["indice"] for r in registros), default=0) + 1
        chaves = list(registros[0]["dados"].keys()) if registros else [c.chave for c in conversor_areas.CAMPOS_AREA]
        dados_vazios = {chave: "" for chave in chaves}
        novo = {"indice": proximo_indice, "original": dict(dados_vazios), "dados": dict(dados_vazios)}
        registros.append(novo)
    return jsonify(ok=True, registro=novo)


@bp.route("/api/conversor-areas/limpar-vazias", methods=["POST"])
def conversor_areas_limpar_vazias():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if any((v or "").strip() for v in r["dados"].values())]
        removidos = tamanho_antes - len(entry["registros"])
    return jsonify(ok=True, removidos=removidos)


@bp.route("/api/conversor-areas/transformar", methods=["POST"])
def conversor_areas_transformar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    acao = body.get("acao")
    params = body.get("params") or {}
    indices_alvo = body.get("indices")  # lista de int, ou None/omitido = todas as linhas

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]
    alterados = set()
    extra = {}

    if acao == "preencher_campo":
        campo = params.get("campo")
        valor = (params.get("valor") or "").strip()
        if campo not in CONVERSOR_AREAS_CAMPOS_PREENCHIVEIS:
            return jsonify(ok=False, error="Campo inválido para preenchimento em massa."), 400
        # "tolerancia" é o único campo onde valor vazio é uma ação válida
        # (limpa a tolerância de todas as linhas) — pedido explícito da
        # usuária, já que Tolerância deixa de ser obrigatória quando o
        # Tipo muda de Ponto pra Área/Rota. Categoria/Grupo/Cor continuam
        # exigindo valor, pra não disparar uma limpeza em massa por engano.
        if not valor and campo != "tolerancia":
            return jsonify(ok=False, error="Informe o valor a ser preenchido."), 400
        extra = conversor_areas.preencher_campo_todas_linhas(alvo, alterados, campo, valor)

    elif acao == "fechar_anel":
        extra = conversor_areas.fechar_anel(alvo, alterados)

    elif acao == "padronizar_coordenadas":
        extra = conversor_areas.padronizar_coordenadas(alvo, alterados)

    elif acao == "inverter_lat_long":
        extra = conversor_areas.inverter_lat_long(alvo, alterados)

    else:
        return jsonify(ok=False, error="Ação de transformação desconhecida."), 400

    registros_alterados = [r for r in registros if r["indice"] in alterados]
    resposta = dict(ok=True, total_alterados=len(alterados), registros=registros_alterados)
    resposta.update(extra)
    return jsonify(**resposta)


@bp.route("/api/conversor-areas/validar", methods=["POST"])
def conversor_areas_validar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    por_posicao = conversor_areas.validar_registros(registros)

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


# Verificação na SSX (opcional — exige login na própria API): só referências
# de Categoria/Grupo (ver conversor_areas.py pra por que não tem checagem de
# duplicidade aqui — não existe Geography/List no Swagger). Mesmo padrão de
# conversor_rastreadores_verificar_duplicidade.
@bp.route("/api/conversor-areas/verificar-duplicidade", methods=["POST"])
def conversor_areas_verificar_duplicidade():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indices_alvo = body.get("indices")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]

    try:
        categorias_ssx = requisicao_padrao(LISTAGENS["categorias_area"]["endpoint"], LISTAGENS["categorias_area"]["payload"], token)
        grupos_ssx = requisicao_padrao(LISTAGENS["grupos_area"]["endpoint"], LISTAGENS["grupos_area"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    por_indice = conversor_areas.verificar_referencias_ssx(alvo, categorias_ssx, grupos_ssx)
    problemas = [{"indice": idx, "erros": p["erros"], "avisos": p["avisos"]} for idx, p in por_indice.items()]
    return jsonify(
        ok=True, total_verificados=len(alvo), total_duplicados=len(problemas), problemas=problemas,
    )


# Botão "Categorias/Grupos": checklist do que a planilha usa — os 2
# cadastros que precisam existir na SSX ANTES da importação funcionar —
# com quem já está cadastrado e quem falta. Mesma sessão/token de
# "Verificar na SSX". Mesmo padrão de
# conversor_rastreadores_listar_templates_status.
@bp.route("/api/conversor-areas/listar-categorias-grupos", methods=["POST"])
def conversor_areas_listar_categorias_grupos():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    try:
        categorias_ssx = requisicao_padrao(LISTAGENS["categorias_area"]["endpoint"], LISTAGENS["categorias_area"]["payload"], token)
        grupos_ssx = requisicao_padrao(LISTAGENS["grupos_area"]["endpoint"], LISTAGENS["grupos_area"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    resultado = conversor_areas.listar_categorias_e_grupos(entry["registros"], categorias_ssx, grupos_ssx)
    return jsonify(ok=True, **resultado)


@bp.route("/api/conversor-areas/exportar/<file_id>/<modo>")
def conversor_areas_exportar(file_id, modo):
    if modo not in ("todos", "validos"):
        return jsonify(ok=False, error="Modo inválido."), 400

    with CONVERSOR_AREAS_LOCK:
        entry = CONVERSOR_AREAS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    if modo == "validos":
        por_posicao = conversor_areas.validar_registros(registros)
        posicoes_com_erro = {pos for pos, p in por_posicao.items() if p["erros"]}
        registros_exportar = [r for i, r in enumerate(registros) if i not in posicoes_com_erro]
    else:
        registros_exportar = registros

    conteudo = conversor_areas.gerar_arquivo_oficial(registros_exportar).encode("ascii", errors="ignore")
    nome_arquivo = f"{entry['nome_base']}_SSX_Areas_{modo}.csv"
    return Response(
        conteudo,
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{nome_arquivo}"'},
    )
