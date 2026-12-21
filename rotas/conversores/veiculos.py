"""Conversor de planilha: veiculos (tela: frontend/src/telas/ferramentas/conversores/).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import threading
import uuid

import pandas as pd
import requests
from flask import Blueprint, Response, jsonify, request

import conversor_veiculos

from rotas.ssx import (
    _ler_planilha_validador, LISTAGENS, requisicao_padrao, _token_para, guardar_df_para_importacao,
)

from rotas.conversores.estado import UploadsConversor  # noqa: E402

bp = Blueprint("conversores_veiculos", __name__)


# Mesma ideia de CONVERSOR_CLIENTES_PARA_API, mas pro Conversor de Veículos:
# chave de validador_importacao/tipo_veiculo.py CAMPOS_VEICULO -> campo
# aceito pela API de importação (PARAMS["veiculo"]). A API só aceita o
# Rastreador 1 com 1 SIM card (Tracker1.Simcard1.*) — sem os campos de status
# do mapa (têm default fixo no Insert), responsável, motorista, rastreador 2
# nem o 2º SIM card do rastreador 1: esses ficam de fora do mapeamento
# sugerido, só saem pelo arquivo .txt (que leva o layout completo).
CONVERSOR_VEICULOS_PARA_API = {
    "codigo_integracao_veiculo": "VehicleIntegrationCode",
    "codigo_integracao_cliente": "ClientIntegrationCode",
    "identificacao": "Identification",
    "placa": "LicensePlate",
    "chassi": "ChassiNumber",
    "renavam": "RenavamNumber",
    "cor": "Color",
    "uf": "FederalState",
    "cidade": "City",
    "ano_modelo": "ModelYear",
    "ano_fabricacao": "FabricationYear",
    "combustivel": "Fuel",
    "qr_code": "QRCode",
    "codigo_fipe": "FipeCode",
    "icone_mapa": "IdMapIcon",
    "cor_icone_mapa": "IdMapIconColor",
    "veiculo_cliente": "ClientVehicleIntegrationCode",
    "rastreador1_codigo_integracao": "Tracker1.TrackerIntegrationCode",
    "rastreador1_identificacao": "Tracker1.IdTracker",
    "rastreador1_template": "Tracker1.TrackerTemplateIntegrationCode",
    "rastreador1_imei": "Tracker1.TrackerIMEI",
    "rastreador1_iccid1": "Tracker1.Simcard1.ICCID",
    "rastreador1_apn1": "Tracker1.Simcard1.APN",
    "rastreador1_ddi1": "Tracker1.Simcard1.CountryCode",
    "rastreador1_ddd1": "Tracker1.Simcard1.AreaCode",
    "rastreador1_telefone1": "Tracker1.Simcard1.PhoneNumber",
}


# --- CONVERSOR DE PLANILHA DE VEÍCULOS (importação para a SSX) ---
# Mesmo fluxo e mesmo molde do bloco "CONVERSOR DE PLANILHA DE CLIENTES"
# acima (upload -> mapear colunas -> editar/transformar -> validar ->
# exportar), reaproveitando validador_importacao/ (TIPO_VEICULO) como única
# fonte de verdade das regras (ver conversor_veiculos.py). Não chama a API da
# SSX nem grava nada — só lê o arquivo enviado e devolve planilha/arquivo pra
# download, por isso roda síncrono, igual o Conversor de Clientes.
CONVERSOR_VEICULOS_UPLOADS = UploadsConversor()  # limpa planilhas paradas há 3h (estado.py)
CONVERSOR_VEICULOS_LOCK = threading.Lock()

# Campos liberados pra "preencher pra todas as linhas" (ícone/cor do mapa —
# a frota inteira costuma usar o mesmo). Checado no servidor pra não aceitar
# um "campo" qualquer vindo do corpo da requisição.
CONVERSOR_VEICULOS_CAMPOS_PREENCHIVEIS = {"icone_mapa", "cor_icone_mapa"}
# Pares liberados pra "repetir campo" — mesma ideia (lista fechada em vez de
# aceitar origem/destino livres do corpo da requisição).
CONVERSOR_VEICULOS_PARES_REPETIVEIS = {
    ("codigo_integracao_veiculo", "veiculo_cliente"),
    ("placa", "identificacao"),
    ("placa", "codigo_integracao_veiculo"),
    ("rastreador1_identificacao", "rastreador1_codigo_integracao"),
}


@bp.route("/api/conversor-veiculos/campos")
def conversor_veiculos_campos():
    campos = []
    for campo in conversor_veiculos.CAMPOS_VEICULO:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({
            "chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio,
            "tipo": campo.tipo, "tamanho_max": campo.tamanho_max,
        })
    return jsonify(ok=True, campos=campos)


@bp.route("/api/conversor-veiculos/upload", methods=["POST"])
def conversor_veiculos_upload():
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
    nome_base = os.path.splitext(arquivo.filename or "veiculos")[0]
    with CONVERSOR_VEICULOS_LOCK:
        CONVERSOR_VEICULOS_UPLOADS[file_id] = {"df": df, "nome_base": nome_base, "registros": None}
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/conversor-veiculos/mapear", methods=["POST"])
def conversor_veiculos_mapear():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}  # {chave_destino: coluna_origem}

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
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

    with CONVERSOR_VEICULOS_LOCK:
        entry["registros"] = registros

    return jsonify(ok=True, total=len(registros), registros=registros)


@bp.route("/api/conversor-veiculos/usar-como-upload", methods=["POST"])
def conversor_veiculos_usar_como_upload():
    """Transforma os registros JÁ carregados/editados no Conversor de
    Veículos num "upload" do modal de importação genérico (uploads_sql tipo \"import\", o mesmo
    upload usado por /api/import/upload) — pro botão "Importar via API" não
    obrigar a pessoa a exportar e re-enviar o arquivo que ela já tem na tela.
    Mesmo padrão de conversor_clientes_usar_como_upload (ver esse pro
    contexto completo)."""
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Carregue e mapeie uma planilha no Conversor de Veículos antes."), 400

    registros = entry["registros"]
    rotulo_por_chave = {c.chave: c.rotulo for c in conversor_veiculos.CAMPOS_VEICULO}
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
        campo_api = CONVERSOR_VEICULOS_PARA_API.get(chave)
        if campo_api:
            mapeamento_sugerido[campo_api] = rotulo_por_chave.get(chave, chave)

    return jsonify(
        ok=True, file_id=novo_file_id, colunas=colunas, total_linhas=len(df),
        mapeamento_sugerido=mapeamento_sugerido,
    )


@bp.route("/api/conversor-veiculos/editar", methods=["POST"])
def conversor_veiculos_editar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")
    campo = body.get("campo")
    valor = body.get("valor", "")

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
    campos_validos = {c.chave for c in conversor_veiculos.CAMPOS_VEICULO}
    if campo not in campos_validos:
        return jsonify(ok=False, error="Campo desconhecido."), 400

    # Altera dentro do lock: com várias threads (gunicorn gthread), duas
    # edições/exclusões da mesma planilha não se atropelam.
    with CONVERSOR_VEICULOS_LOCK:
        registro = next((r for r in entry["registros"] if r["indice"] == indice), None)
        if registro is not None:
            registro["dados"][campo] = str(valor).strip()
    if registro is None:
        return jsonify(ok=False, error="Registro não encontrado."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-veiculos/excluir-linha", methods=["POST"])
def conversor_veiculos_excluir_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
        if entry is None or not entry.get("registros"):
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if r["indice"] != indice]
        if len(entry["registros"]) == tamanho_antes:
            return jsonify(ok=False, error="Linha não encontrada."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-veiculos/adicionar-linha", methods=["POST"])
def conversor_veiculos_adicionar_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        proximo_indice = max((r["indice"] for r in registros), default=0) + 1
        chaves = list(registros[0]["dados"].keys()) if registros else [c.chave for c in conversor_veiculos.CAMPOS_VEICULO]
        dados_vazios = {chave: "" for chave in chaves}
        novo = {"indice": proximo_indice, "original": dict(dados_vazios), "dados": dict(dados_vazios)}
        registros.append(novo)
    return jsonify(ok=True, registro=novo)


@bp.route("/api/conversor-veiculos/limpar-vazias", methods=["POST"])
def conversor_veiculos_limpar_vazias():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if any((v or "").strip() for v in r["dados"].values())]
        removidos = tamanho_antes - len(entry["registros"])
    return jsonify(ok=True, removidos=removidos)


@bp.route("/api/conversor-veiculos/transformar", methods=["POST"])
def conversor_veiculos_transformar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    acao = body.get("acao")
    params = body.get("params") or {}
    indices_alvo = body.get("indices")  # lista de int, ou None/omitido = todas as linhas

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]
    alterados = set()
    extra = {}

    if acao == "limpar_campo":
        campo = params.get("campo")
        if campo not in conversor_veiculos._CAMPOS_ALFANUMERICOS_LIMPAVEIS:
            return jsonify(ok=False, error="Campo inválido para limpeza."), 400
        extra = conversor_veiculos.limpar_campo_alfanumerico(alvo, alterados, campo)

    elif acao == "ajustar_chips":
        ddd_padrao = "".join(c for c in str(params.get("ddd_padrao") or "55") if c.isdigit()) or "55"
        if len(ddd_padrao) != 2:
            return jsonify(ok=False, error="Informe um DDD padrão com 2 dígitos."), 400
        extra = conversor_veiculos.ajustar_chips(alvo, alterados, ddd_padrao)

    elif acao == "repetir_campo":
        origem, destino = params.get("origem"), params.get("destino")
        if (origem, destino) not in CONVERSOR_VEICULOS_PARES_REPETIVEIS:
            return jsonify(ok=False, error="Par de campos inválido para repetição."), 400
        extra = conversor_veiculos.repetir_campo(alvo, alterados, origem, destino)

    elif acao == "preencher_campo":
        campo = params.get("campo")
        valor = (params.get("valor") or "").strip()
        if campo not in CONVERSOR_VEICULOS_CAMPOS_PREENCHIVEIS:
            return jsonify(ok=False, error="Campo inválido para preenchimento em massa."), 400
        if not valor:
            return jsonify(ok=False, error="Informe o valor a ser preenchido."), 400
        extra = conversor_veiculos.preencher_campo_todas_linhas(alvo, alterados, campo, valor)

    elif acao == "preencher_status":
        # Sem nenhum campo marcado, preenche os 4 com "0" — ver
        # conversor_veiculos.preencher_status_mapa (lista vazia não é erro,
        # só significa "nenhum marcado", e o próprio helper cobre esse caso).
        campos = params.get("campos") or []
        campos_validos = [c for c in campos if c in conversor_veiculos.CAMPOS_STATUS_MAPA]
        extra = conversor_veiculos.preencher_status_mapa(alvo, alterados, campos_validos)

    elif acao == "aplicar_gt06":
        templates = [t for t in (params.get("templates") or []) if isinstance(t, str) and t.strip()]
        if not templates:
            return jsonify(ok=False, error="Selecione ao menos um template antes de aplicar o padrão GT06."), 400
        extra = conversor_veiculos.aplicar_padrao_gt06(alvo, alterados, templates)

    elif acao == "limpar_gt06":
        # Lista vazia = TODOS os templates (ver limpar_padrao_gt06) — a
        # confirmação pra esse caso já acontece no front antes de chamar
        # esta rota, não bloqueia aqui.
        templates = [t for t in (params.get("templates") or []) if isinstance(t, str) and t.strip()]
        extra = conversor_veiculos.limpar_padrao_gt06(alvo, alterados, templates)

    else:
        return jsonify(ok=False, error="Ação de transformação desconhecida."), 400

    registros_alterados = [r for r in registros if r["indice"] in alterados]
    resposta = dict(ok=True, total_alterados=len(alterados), registros=registros_alterados)
    resposta.update(extra)
    return jsonify(**resposta)


@bp.route("/api/conversor-veiculos/validar", methods=["POST"])
def conversor_veiculos_validar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    por_posicao = conversor_veiculos.validar_registros(registros)
    por_indice_interna = conversor_veiculos.verificar_duplicidade_interna(registros)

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
# conversor_clientes_verificar_duplicidade (ver esse pro contexto completo).
# 1) Duplicidade (verificar_duplicidade_ssx): código/placa que NÃO deveriam
#    já existir. 2) Referências (verificar_referencias_ssx): cliente,
#    template de rastreador, APN e responsável que DEVERIAM já existir —
#    senão a SSX rejeita a linha na importação de verdade.
@bp.route("/api/conversor-veiculos/verificar-duplicidade", methods=["POST"])
def conversor_veiculos_verificar_duplicidade():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indices_alvo = body.get("indices")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]

    try:
        veiculos_ssx = requisicao_padrao(LISTAGENS["veiculos"]["endpoint"], LISTAGENS["veiculos"]["payload"], token)
        clientes_ssx = requisicao_padrao(LISTAGENS["clientes"]["endpoint"], LISTAGENS["clientes"]["payload"], token)
        templates_ssx = requisicao_padrao(LISTAGENS["templates_rastreador"]["endpoint"], LISTAGENS["templates_rastreador"]["payload"], token)
        simcards_ssx = requisicao_padrao(LISTAGENS["simcards"]["endpoint"], LISTAGENS["simcards"]["payload"], token)
        pessoas_ssx = requisicao_padrao(LISTAGENS["pessoas"]["endpoint"], LISTAGENS["pessoas"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    por_indice_dup = conversor_veiculos.verificar_duplicidade_ssx(alvo, veiculos_ssx)
    por_indice_ref = conversor_veiculos.verificar_referencias_ssx(alvo, clientes_ssx, templates_ssx, simcards_ssx, pessoas_ssx)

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


# Botão "Templates": checklist do que a planilha usa de Template de
# rastreador/APN — os 2 cadastros que precisam existir na SSX ANTES da
# importação funcionar — com quem já está cadastrado e quem falta. Mesma
# sessão/token de "Verificar na SSX", mas não roda a checagem pesada de
# duplicidade/referência linha a linha, só compara as listas distintas.
@bp.route("/api/conversor-veiculos/listar-templates-apns", methods=["POST"])
def conversor_veiculos_listar_templates_apns():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    try:
        templates_ssx = requisicao_padrao(LISTAGENS["templates_rastreador"]["endpoint"], LISTAGENS["templates_rastreador"]["payload"], token)
        simcards_ssx = requisicao_padrao(LISTAGENS["simcards"]["endpoint"], LISTAGENS["simcards"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    resultado = conversor_veiculos.listar_templates_e_apns(entry["registros"], templates_ssx, simcards_ssx)
    return jsonify(ok=True, **resultado)


@bp.route("/api/conversor-veiculos/exportar/<file_id>/<modo>")
def conversor_veiculos_exportar(file_id, modo):
    if modo not in ("todos", "validos"):
        return jsonify(ok=False, error="Modo inválido."), 400

    with CONVERSOR_VEICULOS_LOCK:
        entry = CONVERSOR_VEICULOS_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    if modo == "validos":
        por_posicao = conversor_veiculos.validar_registros(registros)
        posicoes_com_erro = {pos for pos, p in por_posicao.items() if p["erros"]}
        registros_exportar = [r for i, r in enumerate(registros) if i not in posicoes_com_erro]
    else:
        registros_exportar = registros

    conteudo = conversor_veiculos.gerar_arquivo_oficial(registros_exportar).encode("ascii", errors="ignore")
    nome_arquivo = f"{entry['nome_base']}_SSX_Veiculos_{modo}.txt"
    return Response(
        conteudo,
        mimetype="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{nome_arquivo}"'},
    )
