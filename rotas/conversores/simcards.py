"""Conversor de planilha: simcards (tela: frontend/src/telas/ferramentas/conversores/).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import threading
import uuid

import pandas as pd
import requests
from flask import Blueprint, Response, jsonify, request

import conversor_simcards

from rotas.ssx import (
    _ler_planilha_validador, LISTAGENS, requisicao_padrao, _token_para, guardar_df_para_importacao,
)

from rotas.conversores.estado import UploadsConversor  # noqa: E402

bp = Blueprint("conversores_simcards", __name__)


# Idem, mas pro Conversor de SIM Cards: chave de
# validador_importacao/tipo_simcard.py CAMPOS_SIMCARD -> campo aceito por
# PARAMS["simcard"] (SimCard/Insert). Também cobre os 10 campos do layout
# oficial inteiro.
CONVERSOR_SIMCARDS_PARA_API = {
    "iccid": "ICCID",
    "apn_dominio": "APNDomain",
    "ddi": "CountryCallingCode",
    "ddd": "AreaCallingCode",
    "telefone": "PhoneNumber",
    "dia_corte": "BillingCylcleEndDay",
    "valor_plano": "Price",
    "limite_megabytes": "MegabyteLimit",
    "pin": "PIN",
    "puk": "PUK",
}


# --- CONVERSOR DE PLANILHA DE SIM CARDS (importação para a SSX) ---
# Mesmo fluxo e mesmo molde dos blocos acima, reaproveitando
# validador_importacao/ (TIPO_SIMCARD) como única fonte de verdade das
# regras (ver conversor_simcards.py). Domínio sem nenhum campo de
# "referência que deveria já existir" (ver conversor_simcards.py) — por
# isso não tem rota de "listar-templates" nem /verificar-duplicidade faz
# duas checagens, só uma (duplicidade de ICCID).
CONVERSOR_SIMCARDS_UPLOADS = UploadsConversor()  # limpa planilhas paradas há 3h (estado.py)
CONVERSOR_SIMCARDS_LOCK = threading.Lock()

# Campos liberados pra "preencher pra todas as linhas" (Domínio da APN/Dia
# de corte — uma leva de chips importada de uma vez costuma ser do mesmo
# plano/operadora). Checado no servidor pra não aceitar um "campo" qualquer
# vindo do corpo da requisição.
CONVERSOR_SIMCARDS_CAMPOS_PREENCHIVEIS = {"apn_dominio", "dia_corte"}


@bp.route("/api/conversor-simcards/campos")
def conversor_simcards_campos():
    campos = []
    for campo in conversor_simcards.CAMPOS_SIMCARD:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({
            "chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio,
            "tipo": campo.tipo, "tamanho_max": campo.tamanho_max,
        })
    return jsonify(ok=True, campos=campos)


@bp.route("/api/conversor-simcards/upload", methods=["POST"])
def conversor_simcards_upload():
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
    nome_base = os.path.splitext(arquivo.filename or "simcards")[0]
    with CONVERSOR_SIMCARDS_LOCK:
        CONVERSOR_SIMCARDS_UPLOADS[file_id] = {"df": df, "nome_base": nome_base, "registros": None}
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/conversor-simcards/mapear", methods=["POST"])
def conversor_simcards_mapear():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}  # {chave_destino: coluna_origem}

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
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

    with CONVERSOR_SIMCARDS_LOCK:
        entry["registros"] = registros

    return jsonify(ok=True, total=len(registros), registros=registros)


@bp.route("/api/conversor-simcards/usar-como-upload", methods=["POST"])
def conversor_simcards_usar_como_upload():
    """Transforma os registros JÁ carregados/editados no Conversor de SIM
    Cards num "upload" do modal de importação genérico (uploads_sql tipo \"import\", o mesmo
    upload usado por /api/import/upload) — pro botão "Importar via API" não
    obrigar a pessoa a exportar e re-enviar o arquivo que ela já tem na
    tela. Mesmo padrão de conversor_veiculos_usar_como_upload."""
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Carregue e mapeie uma planilha no Conversor de SIM Cards antes."), 400

    registros = entry["registros"]
    rotulo_por_chave = {c.chave: c.rotulo for c in conversor_simcards.CAMPOS_SIMCARD}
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
        campo_api = CONVERSOR_SIMCARDS_PARA_API.get(chave)
        if campo_api:
            mapeamento_sugerido[campo_api] = rotulo_por_chave.get(chave, chave)

    return jsonify(
        ok=True, file_id=novo_file_id, colunas=colunas, total_linhas=len(df),
        mapeamento_sugerido=mapeamento_sugerido,
    )


@bp.route("/api/conversor-simcards/editar", methods=["POST"])
def conversor_simcards_editar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")
    campo = body.get("campo")
    valor = body.get("valor", "")

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
    campos_validos = {c.chave for c in conversor_simcards.CAMPOS_SIMCARD}
    if campo not in campos_validos:
        return jsonify(ok=False, error="Campo desconhecido."), 400

    # Altera dentro do lock: com várias threads (gunicorn gthread), duas
    # edições/exclusões da mesma planilha não se atropelam.
    with CONVERSOR_SIMCARDS_LOCK:
        registro = next((r for r in entry["registros"] if r["indice"] == indice), None)
        if registro is not None:
            registro["dados"][campo] = str(valor).strip()
    if registro is None:
        return jsonify(ok=False, error="Registro não encontrado."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-simcards/excluir-linha", methods=["POST"])
def conversor_simcards_excluir_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
        if entry is None or not entry.get("registros"):
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if r["indice"] != indice]
        if len(entry["registros"]) == tamanho_antes:
            return jsonify(ok=False, error="Linha não encontrada."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-simcards/adicionar-linha", methods=["POST"])
def conversor_simcards_adicionar_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        proximo_indice = max((r["indice"] for r in registros), default=0) + 1
        chaves = list(registros[0]["dados"].keys()) if registros else [c.chave for c in conversor_simcards.CAMPOS_SIMCARD]
        dados_vazios = {chave: "" for chave in chaves}
        novo = {"indice": proximo_indice, "original": dict(dados_vazios), "dados": dict(dados_vazios)}
        registros.append(novo)
    return jsonify(ok=True, registro=novo)


@bp.route("/api/conversor-simcards/limpar-vazias", methods=["POST"])
def conversor_simcards_limpar_vazias():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if any((v or "").strip() for v in r["dados"].values())]
        removidos = tamanho_antes - len(entry["registros"])
    return jsonify(ok=True, removidos=removidos)


@bp.route("/api/conversor-simcards/transformar", methods=["POST"])
def conversor_simcards_transformar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    acao = body.get("acao")
    params = body.get("params") or {}
    indices_alvo = body.get("indices")  # lista de int, ou None/omitido = todas as linhas

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]
    alterados = set()
    extra = {}

    if acao == "limpar_campo":
        campo = params.get("campo")
        if campo != "iccid":
            return jsonify(ok=False, error="Campo inválido para limpeza."), 400
        extra = conversor_simcards.limpar_campo_iccid(alvo, alterados)

    elif acao == "ajustar_telefone":
        ddd_padrao = "".join(c for c in str(params.get("ddd_padrao") or "55") if c.isdigit()) or "55"
        if len(ddd_padrao) != 2:
            return jsonify(ok=False, error="Informe um DDD padrão com 2 dígitos."), 400
        extra = conversor_simcards.ajustar_telefone(alvo, alterados, ddd_padrao)

    elif acao == "preencher_campo":
        campo = params.get("campo")
        valor = (params.get("valor") or "").strip()
        if campo not in CONVERSOR_SIMCARDS_CAMPOS_PREENCHIVEIS:
            return jsonify(ok=False, error="Campo inválido para preenchimento em massa."), 400
        if not valor:
            return jsonify(ok=False, error="Informe o valor a ser preenchido."), 400
        extra = conversor_simcards.preencher_campo_todas_linhas(alvo, alterados, campo, valor)

    else:
        return jsonify(ok=False, error="Ação de transformação desconhecida."), 400

    registros_alterados = [r for r in registros if r["indice"] in alterados]
    resposta = dict(ok=True, total_alterados=len(alterados), registros=registros_alterados)
    resposta.update(extra)
    return jsonify(**resposta)


@bp.route("/api/conversor-simcards/validar", methods=["POST"])
def conversor_simcards_validar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    por_posicao = conversor_simcards.validar_registros(registros)
    por_indice_interna = conversor_simcards.verificar_duplicidade_interna(registros)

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


# Verificação na SSX (opcional — exige login na própria API): só duplicidade
# de ICCID (ver conversor_simcards.py pra por que não tem checagem de
# referências aqui, diferente de Veículo/Rastreador). Mesmo padrão de
# conversor_veiculos_verificar_duplicidade.
@bp.route("/api/conversor-simcards/verificar-duplicidade", methods=["POST"])
def conversor_simcards_verificar_duplicidade():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indices_alvo = body.get("indices")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]

    try:
        simcards_ssx = requisicao_padrao(LISTAGENS["simcards"]["endpoint"], LISTAGENS["simcards"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar SIM cards na SSX: {e}"), 400

    por_indice = conversor_simcards.verificar_duplicidade_ssx(alvo, simcards_ssx)
    problemas = [{"indice": idx, "erros": p["erros"], "avisos": p["avisos"]} for idx, p in por_indice.items()]
    return jsonify(
        ok=True, total_verificados=len(alvo), total_duplicados=len(problemas), problemas=problemas,
    )


@bp.route("/api/conversor-simcards/exportar/<file_id>/<modo>")
def conversor_simcards_exportar(file_id, modo):
    if modo not in ("todos", "validos"):
        return jsonify(ok=False, error="Modo inválido."), 400

    with CONVERSOR_SIMCARDS_LOCK:
        entry = CONVERSOR_SIMCARDS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    if modo == "validos":
        por_posicao = conversor_simcards.validar_registros(registros)
        posicoes_com_erro = {pos for pos, p in por_posicao.items() if p["erros"]}
        registros_exportar = [r for i, r in enumerate(registros) if i not in posicoes_com_erro]
    else:
        registros_exportar = registros

    conteudo = conversor_simcards.gerar_arquivo_oficial(registros_exportar).encode("ascii", errors="ignore")
    nome_arquivo = f"{entry['nome_base']}_SSX_SimCards_{modo}.txt"
    return Response(
        conteudo,
        mimetype="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{nome_arquivo}"'},
    )
