"""Conversor de planilha: rastreadores (tela: frontend/src/telas/ferramentas/conversores/).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import threading
import uuid

import pandas as pd
import requests
from flask import Blueprint, Response, jsonify, request

import conversor_rastreadores

from rotas.ssx import (
    _ler_planilha_validador, LISTAGENS, requisicao_padrao, _token_para, guardar_df_para_importacao,
)

from rotas.conversores.estado import UploadsConversor  # noqa: E402

bp = Blueprint("conversores_rastreadores", __name__)


# Idem, mas pro Conversor de Rastreadores: chave de
# validador_importacao/tipo_rastreador.py CAMPOS_RASTREADOR -> campo aceito
# por PARAMS["rastreador"] (Tracker/Insert). Domínio pequeno o bastante pra
# mapear TODOS os 10 campos do layout oficial, diferente de Cliente/Veículo.
CONVERSOR_RASTREADORES_PARA_API = {
    "codigo_integracao": "TrackerIntegrationCode",
    "identificacao": "IdTracker",
    "identificacao_auxiliar": "AuxiliaryId",
    "template": "TrackerTemplateIntegrationCode",
    "status": "StatusIntegrationCode",
    "codigo_integracao_cliente": "ClientIntegrationCode",
    "data_aquisicao": "AcquisitionDate",
    "iccid1": "ICCID1",
    "iccid2": "ICCID2",
    "imei": "IMEI",
}


# --- CONVERSOR DE PLANILHA DE RASTREADORES (importação para a SSX) ---
# Mesmo fluxo e mesmo molde do bloco "CONVERSOR DE PLANILHA DE VEÍCULOS"
# acima (upload -> mapear colunas -> editar/transformar -> validar ->
# exportar), reaproveitando validador_importacao/ (TIPO_RASTREADOR) como
# única fonte de verdade das regras (ver conversor_rastreadores.py).
CONVERSOR_RASTREADORES_UPLOADS = UploadsConversor()  # limpa planilhas paradas há 3h (estado.py)
CONVERSOR_RASTREADORES_LOCK = threading.Lock()

# Campos liberados pra "preencher pra todas as linhas" (Template/Status/
# Cliente — uma leva de rastreadores importada de uma vez costuma usar o
# mesmo template e pertencer ao mesmo cliente). Checado no servidor pra não
# aceitar um "campo" qualquer vindo do corpo da requisição.
CONVERSOR_RASTREADORES_CAMPOS_PREENCHIVEIS = {"template", "status", "codigo_integracao_cliente"}
# Pares liberados pra "repetir campo" — mesma ideia (lista fechada em vez de
# aceitar origem/destino livres do corpo da requisição).
CONVERSOR_RASTREADORES_PARES_REPETIVEIS = {
    ("identificacao", "codigo_integracao"),
}


@bp.route("/api/conversor-rastreadores/campos")
def conversor_rastreadores_campos():
    campos = []
    for campo in conversor_rastreadores.CAMPOS_RASTREADOR:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({
            "chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio,
            "tipo": campo.tipo, "tamanho_max": campo.tamanho_max,
        })
    return jsonify(ok=True, campos=campos)


@bp.route("/api/conversor-rastreadores/upload", methods=["POST"])
def conversor_rastreadores_upload():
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
    nome_base = os.path.splitext(arquivo.filename or "rastreadores")[0]
    with CONVERSOR_RASTREADORES_LOCK:
        CONVERSOR_RASTREADORES_UPLOADS[file_id] = {"df": df, "nome_base": nome_base, "registros": None}
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/conversor-rastreadores/mapear", methods=["POST"])
def conversor_rastreadores_mapear():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}  # {chave_destino: coluna_origem}

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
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

    with CONVERSOR_RASTREADORES_LOCK:
        entry["registros"] = registros

    return jsonify(ok=True, total=len(registros), registros=registros)


@bp.route("/api/conversor-rastreadores/usar-como-upload", methods=["POST"])
def conversor_rastreadores_usar_como_upload():
    """Transforma os registros JÁ carregados/editados no Conversor de
    Rastreadores num "upload" do modal de importação genérico (uploads_sql tipo \"import\",
    o mesmo upload usado por /api/import/upload) — pro botão "Importar via API"
    não obrigar a pessoa a exportar e re-enviar o arquivo que ela já tem na
    tela. Mesmo padrão de conversor_veiculos_usar_como_upload."""
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Carregue e mapeie uma planilha no Conversor de Rastreadores antes."), 400

    registros = entry["registros"]
    rotulo_por_chave = {c.chave: c.rotulo for c in conversor_rastreadores.CAMPOS_RASTREADOR}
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
        campo_api = CONVERSOR_RASTREADORES_PARA_API.get(chave)
        if campo_api:
            mapeamento_sugerido[campo_api] = rotulo_por_chave.get(chave, chave)

    return jsonify(
        ok=True, file_id=novo_file_id, colunas=colunas, total_linhas=len(df),
        mapeamento_sugerido=mapeamento_sugerido,
    )


@bp.route("/api/conversor-rastreadores/editar", methods=["POST"])
def conversor_rastreadores_editar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")
    campo = body.get("campo")
    valor = body.get("valor", "")

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
    campos_validos = {c.chave for c in conversor_rastreadores.CAMPOS_RASTREADOR}
    if campo not in campos_validos:
        return jsonify(ok=False, error="Campo desconhecido."), 400

    # Altera dentro do lock: com várias threads (gunicorn gthread), duas
    # edições/exclusões da mesma planilha não se atropelam.
    with CONVERSOR_RASTREADORES_LOCK:
        registro = next((r for r in entry["registros"] if r["indice"] == indice), None)
        if registro is not None:
            registro["dados"][campo] = str(valor).strip()
    if registro is None:
        return jsonify(ok=False, error="Registro não encontrado."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-rastreadores/excluir-linha", methods=["POST"])
def conversor_rastreadores_excluir_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
        if entry is None or not entry.get("registros"):
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if r["indice"] != indice]
        if len(entry["registros"]) == tamanho_antes:
            return jsonify(ok=False, error="Linha não encontrada."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-rastreadores/adicionar-linha", methods=["POST"])
def conversor_rastreadores_adicionar_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        proximo_indice = max((r["indice"] for r in registros), default=0) + 1
        chaves = list(registros[0]["dados"].keys()) if registros else [c.chave for c in conversor_rastreadores.CAMPOS_RASTREADOR]
        dados_vazios = {chave: "" for chave in chaves}
        novo = {"indice": proximo_indice, "original": dict(dados_vazios), "dados": dict(dados_vazios)}
        registros.append(novo)
    return jsonify(ok=True, registro=novo)


@bp.route("/api/conversor-rastreadores/limpar-vazias", methods=["POST"])
def conversor_rastreadores_limpar_vazias():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if any((v or "").strip() for v in r["dados"].values())]
        removidos = tamanho_antes - len(entry["registros"])
    return jsonify(ok=True, removidos=removidos)


@bp.route("/api/conversor-rastreadores/transformar", methods=["POST"])
def conversor_rastreadores_transformar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    acao = body.get("acao")
    params = body.get("params") or {}
    indices_alvo = body.get("indices")  # lista de int, ou None/omitido = todas as linhas

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]
    alterados = set()
    extra = {}

    if acao == "limpar_campo":
        campo = params.get("campo")
        if campo not in conversor_rastreadores._CAMPOS_NUMERICOS_LIMPAVEIS:
            return jsonify(ok=False, error="Campo inválido para limpeza."), 400
        extra = conversor_rastreadores.limpar_campo_numerico(alvo, alterados, campo)

    elif acao == "repetir_campo":
        origem, destino = params.get("origem"), params.get("destino")
        if (origem, destino) not in CONVERSOR_RASTREADORES_PARES_REPETIVEIS:
            return jsonify(ok=False, error="Par de campos inválido para repetição."), 400
        extra = conversor_rastreadores.repetir_campo(alvo, alterados, origem, destino)

    elif acao == "preencher_campo":
        campo = params.get("campo")
        valor = (params.get("valor") or "").strip()
        if campo not in CONVERSOR_RASTREADORES_CAMPOS_PREENCHIVEIS:
            return jsonify(ok=False, error="Campo inválido para preenchimento em massa."), 400
        if not valor:
            return jsonify(ok=False, error="Informe o valor a ser preenchido."), 400
        extra = conversor_rastreadores.preencher_campo_todas_linhas(alvo, alterados, campo, valor)

    elif acao == "aplicar_gt06":
        templates = [t for t in (params.get("templates") or []) if isinstance(t, str) and t.strip()]
        if not templates:
            return jsonify(ok=False, error="Selecione ao menos um template antes de aplicar o padrão GT06."), 400
        extra = conversor_rastreadores.aplicar_padrao_gt06(alvo, alterados, templates)

    elif acao == "limpar_gt06":
        # Lista vazia = TODOS os templates (ver limpar_padrao_gt06) — a
        # confirmação pra esse caso já acontece no front antes de chamar
        # esta rota, não bloqueia aqui.
        templates = [t for t in (params.get("templates") or []) if isinstance(t, str) and t.strip()]
        extra = conversor_rastreadores.limpar_padrao_gt06(alvo, alterados, templates)

    else:
        return jsonify(ok=False, error="Ação de transformação desconhecida."), 400

    registros_alterados = [r for r in registros if r["indice"] in alterados]
    resposta = dict(ok=True, total_alterados=len(alterados), registros=registros_alterados)
    resposta.update(extra)
    return jsonify(**resposta)


@bp.route("/api/conversor-rastreadores/validar", methods=["POST"])
def conversor_rastreadores_validar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    por_posicao = conversor_rastreadores.validar_registros(registros)
    por_indice_interna = conversor_rastreadores.verificar_duplicidade_interna(registros)

    problemas = []
    n_erro = 0
    for pos, registro in enumerate(registros):
        problema = por_posicao.get(pos, {"erros": [], "avisos": []})
        extra = por_indice_interna.get(registro["indice"])
        erros = list(problema["erros"])
        avisos = list(problema["avisos"]) + (extra["avisos"] if extra else [])
        if not erros and not avisos:
            continue
        if erros:
            n_erro += 1
        problemas.append({"indice": registro["indice"], "erros": erros, "avisos": avisos})

    return jsonify(ok=True, total=len(registros), n_ok=len(registros) - n_erro, n_erro=n_erro, problemas=problemas)


# Verificação na SSX (opcional — exige login na própria API): duas checagens
# na mesma sessão/token — mesmo padrão de
# conversor_veiculos_verificar_duplicidade. 1) Duplicidade
# (verificar_duplicidade_ssx): código/identificação que NÃO deveriam já
# existir. 2) Referências (verificar_referencias_ssx): template, status,
# cliente e os dois ICCID que DEVERIAM já existir — senão a SSX rejeita a
# linha na importação de verdade.
@bp.route("/api/conversor-rastreadores/verificar-duplicidade", methods=["POST"])
def conversor_rastreadores_verificar_duplicidade():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indices_alvo = body.get("indices")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]

    try:
        rastreadores_ssx = requisicao_padrao(LISTAGENS["rastreadores"]["endpoint"], LISTAGENS["rastreadores"]["payload"], token)
        templates_ssx = requisicao_padrao(LISTAGENS["templates_rastreador"]["endpoint"], LISTAGENS["templates_rastreador"]["payload"], token)
        status_ssx = requisicao_padrao(LISTAGENS["status_rastreador"]["endpoint"], LISTAGENS["status_rastreador"]["payload"], token)
        clientes_ssx = requisicao_padrao(LISTAGENS["clientes"]["endpoint"], LISTAGENS["clientes"]["payload"], token)
        simcards_ssx = requisicao_padrao(LISTAGENS["simcards"]["endpoint"], LISTAGENS["simcards"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    por_indice_dup = conversor_rastreadores.verificar_duplicidade_ssx(alvo, rastreadores_ssx)
    por_indice_ref = conversor_rastreadores.verificar_referencias_ssx(alvo, templates_ssx, status_ssx, clientes_ssx, simcards_ssx)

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


# Botão "Templates": checklist do que a planilha usa de Template/Status de
# rastreador — os 2 cadastros que precisam existir na SSX ANTES da
# importação funcionar — com quem já está cadastrado e quem falta. Mesma
# sessão/token de "Verificar na SSX", mas não roda a checagem pesada de
# duplicidade/referência linha a linha, só compara as listas distintas.
@bp.route("/api/conversor-rastreadores/listar-templates-status", methods=["POST"])
def conversor_rastreadores_listar_templates_status():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    try:
        templates_ssx = requisicao_padrao(LISTAGENS["templates_rastreador"]["endpoint"], LISTAGENS["templates_rastreador"]["payload"], token)
        status_ssx = requisicao_padrao(LISTAGENS["status_rastreador"]["endpoint"], LISTAGENS["status_rastreador"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    resultado = conversor_rastreadores.listar_templates_e_status(entry["registros"], templates_ssx, status_ssx)
    return jsonify(ok=True, **resultado)


@bp.route("/api/conversor-rastreadores/exportar/<file_id>/<modo>")
def conversor_rastreadores_exportar(file_id, modo):
    if modo not in ("todos", "validos"):
        return jsonify(ok=False, error="Modo inválido."), 400

    with CONVERSOR_RASTREADORES_LOCK:
        entry = CONVERSOR_RASTREADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    if modo == "validos":
        por_posicao = conversor_rastreadores.validar_registros(registros)
        posicoes_com_erro = {pos for pos, p in por_posicao.items() if p["erros"]}
        registros_exportar = [r for i, r in enumerate(registros) if i not in posicoes_com_erro]
    else:
        registros_exportar = registros

    conteudo = conversor_rastreadores.gerar_arquivo_oficial(registros_exportar).encode("ascii", errors="ignore")
    nome_arquivo = f"{entry['nome_base']}_SSX_Rastreadores_{modo}.txt"
    return Response(
        conteudo,
        mimetype="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{nome_arquivo}"'},
    )
