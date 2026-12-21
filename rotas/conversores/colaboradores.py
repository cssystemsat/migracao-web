"""Conversor de planilha: colaboradores
(tela: frontend/src/telas/ferramentas/conversores/).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import threading
import uuid

import pandas as pd
import requests
from flask import Blueprint, Response, jsonify, request

import conversor_colaboradores

from rotas.ssx import (
    _ler_planilha_validador, LISTAGENS, requisicao_padrao, _token_para, guardar_df_para_importacao,
)

from rotas.conversores.estado import UploadsConversor  # noqa: E402

bp = Blueprint("conversores_colaboradores", __name__)


# Idem, mas pro Conversor de Colaboradores: chave de
# validador_importacao/tipo_colaborador.py CAMPOS_COLABORADOR -> campo
# aceito por PARAMS["colaborador"] (Person/InsertPerson). "is_passageiro"
# fica de fora (API não tem esse campo, só existe no layout de arquivo).
CONVERSOR_COLABORADORES_PARA_API = {
    "codigo_integracao": "PersonIntegrationCode",
    "unidade_organizacional": "OrganizationUnitIntegrationCode",
    "nome": "Name",
    "email": "Email",
    "ddi": "CountryCode",
    "ddd": "AreaCode",
    "celular": "CellPhoneNumber",
    "telefone": "PhoneNumber",
    "identidade": "IDCard",
    "cpf": "CPF",
    "data_nascimento": "DateOfBirth",
    "sexo": "Gender",
    "tipo_identificador": "IdentifierType",
    "tipo_codigo_acesso": "AccessCodeType",
    "codigo_acesso": "AccessCode",
    "gmt": "TimeZone",
    "horario_verao": "DaylightSaving",
    "idioma": "Language",
    "pais": "Country",
    "cargo": "PersonRoleIntegrationCode",
    "escala": "WorkScheduleIntegrationCode",
    "tipo_consolidacao_jornada": "ConsolidationType",
    "matricula": "Registration",
    "cnh": "LicenseDriver",
    "data_validade_cnh": "ExpirationDateLicenseDriver",
    "data_emissao_cnh": "EmissionDateLicenseDriver",
    "data_primeira_habilitacao": "FirstDateLicenseDriver",
    "categoria_cnh": "LicenseRegistrationType",
    "perfil_acesso": "UserProfileTemplateIntegrationCode",
    "login": "Login",
    "senha": "Password",
}


# --- CONVERSOR DE PLANILHA DE COLABORADORES (importação para a SSX) ---
# Mesmo fluxo e mesmo molde dos blocos acima, reaproveitando
# validador_importacao/ (TIPO_COLABORADOR) como única fonte de verdade das
# regras (ver conversor_colaboradores.py). Mesmo molde de "CONVERSOR DE
# PLANILHA DE CLIENTES" — vários botões/ações são diretamente análogos aos
# de lá (ver comentário de conversor_colaboradores.py).
CONVERSOR_COLABORADORES_UPLOADS = UploadsConversor()  # limpa planilhas paradas há 3h (estado.py)
CONVERSOR_COLABORADORES_LOCK = threading.Lock()

# Campos liberados pra "preencher pra todas as linhas" — Cargo/Perfil de
# acesso/Unidade organizacional normalmente valem o mesmo pra toda uma leva
# de colaboradores importada de uma vez (mesmo padrão de Template do
# cliente/Perfil de acesso em conversor_clientes). Checado no servidor pra
# não aceitar um "campo" qualquer vindo do corpo da requisição.
CONVERSOR_COLABORADORES_CAMPOS_PREENCHIVEIS = {"cargo", "perfil_acesso", "unidade_organizacional"}


@bp.route("/api/conversor-colaboradores/campos")
def conversor_colaboradores_campos():
    campos = []
    for campo in conversor_colaboradores.CAMPOS_COLABORADOR:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({
            "chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio,
            "tipo": campo.tipo, "tamanho_max": campo.tamanho_max,
        })
    return jsonify(ok=True, campos=campos)


@bp.route("/api/conversor-colaboradores/upload", methods=["POST"])
def conversor_colaboradores_upload():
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
    nome_base = os.path.splitext(arquivo.filename or "colaboradores")[0]
    with CONVERSOR_COLABORADORES_LOCK:
        CONVERSOR_COLABORADORES_UPLOADS[file_id] = {"df": df, "nome_base": nome_base, "registros": None}
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/conversor-colaboradores/mapear", methods=["POST"])
def conversor_colaboradores_mapear():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}  # {chave_destino: coluna_origem}

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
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

    with CONVERSOR_COLABORADORES_LOCK:
        entry["registros"] = registros

    return jsonify(ok=True, total=len(registros), registros=registros)


@bp.route("/api/conversor-colaboradores/usar-como-upload", methods=["POST"])
def conversor_colaboradores_usar_como_upload():
    """Transforma os registros JÁ carregados/editados no Conversor de
    Colaboradores num "upload" do modal de importação genérico (uploads_sql tipo \"import\",
    o mesmo upload usado por /api/import/upload) — pro botão "Importar via API"
    não obrigar a pessoa a exportar e re-enviar o arquivo que ela já tem na
    tela. Mesmo padrão de conversor_clientes_usar_como_upload — inclusive o
    ajuste de "Senha" vazia virar "0" (só nesse caminho da API, o .txt
    exportado continua em branco)."""
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Carregue e mapeie uma planilha no Conversor de Colaboradores antes."), 400

    registros = entry["registros"]
    rotulo_por_chave = {c.chave: c.rotulo for c in conversor_colaboradores.CAMPOS_COLABORADOR}
    chaves = list(registros[0]["dados"].keys())
    colunas = [rotulo_por_chave.get(chave, chave) for chave in chaves]

    linhas = []
    for r in registros:
        dados = dict(r["dados"])
        if "senha" in dados and not str(dados.get("senha", "")).strip():
            dados["senha"] = "0"
        linhas.append({rotulo_por_chave.get(chave, chave): dados.get(chave, "") for chave in chaves})
    df = pd.DataFrame(linhas, columns=colunas, dtype=str)

    novo_file_id = guardar_df_para_importacao(df)

    mapeamento_sugerido = {}
    for chave in chaves:
        campo_api = CONVERSOR_COLABORADORES_PARA_API.get(chave)
        if campo_api:
            mapeamento_sugerido[campo_api] = rotulo_por_chave.get(chave, chave)

    return jsonify(
        ok=True, file_id=novo_file_id, colunas=colunas, total_linhas=len(df),
        mapeamento_sugerido=mapeamento_sugerido,
    )


@bp.route("/api/conversor-colaboradores/editar", methods=["POST"])
def conversor_colaboradores_editar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")
    campo = body.get("campo")
    valor = body.get("valor", "")

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
    campos_validos = {c.chave for c in conversor_colaboradores.CAMPOS_COLABORADOR}
    if campo not in campos_validos:
        return jsonify(ok=False, error="Campo desconhecido."), 400

    # Altera dentro do lock: com várias threads (gunicorn gthread), duas
    # edições/exclusões da mesma planilha não se atropelam.
    with CONVERSOR_COLABORADORES_LOCK:
        registro = next((r for r in entry["registros"] if r["indice"] == indice), None)
        if registro is not None:
            registro["dados"][campo] = str(valor).strip()
    if registro is None:
        return jsonify(ok=False, error="Registro não encontrado."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-colaboradores/excluir-linha", methods=["POST"])
def conversor_colaboradores_excluir_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
        if entry is None or not entry.get("registros"):
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if r["indice"] != indice]
        if len(entry["registros"]) == tamanho_antes:
            return jsonify(ok=False, error="Linha não encontrada."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-colaboradores/adicionar-linha", methods=["POST"])
def conversor_colaboradores_adicionar_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        proximo_indice = max((r["indice"] for r in registros), default=0) + 1
        chaves = list(registros[0]["dados"].keys()) if registros else [c.chave for c in conversor_colaboradores.CAMPOS_COLABORADOR]
        dados_vazios = {chave: "" for chave in chaves}
        novo = {"indice": proximo_indice, "original": dict(dados_vazios), "dados": dict(dados_vazios)}
        registros.append(novo)
    return jsonify(ok=True, registro=novo)


@bp.route("/api/conversor-colaboradores/limpar-vazias", methods=["POST"])
def conversor_colaboradores_limpar_vazias():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if any((v or "").strip() for v in r["dados"].values())]
        removidos = tamanho_antes - len(entry["registros"])
    return jsonify(ok=True, removidos=removidos)


@bp.route("/api/conversor-colaboradores/transformar", methods=["POST"])
def conversor_colaboradores_transformar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    acao = body.get("acao")
    params = body.get("params") or {}
    indices_alvo = body.get("indices")  # lista de int, ou None/omitido = todas as linhas

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]
    alterados = set()
    extra = {}

    if acao == "limpar_cpf":
        for r in alvo:
            anterior = r["dados"].get("cpf", "")
            novo = conversor_colaboradores.limpar_cpf(anterior)
            if novo != anterior:
                r["dados"]["cpf"] = novo
                alterados.add(r["indice"])

    elif acao == "ajustar_telefone":
        ddd_padrao = "".join(c for c in str(params.get("ddd_padrao") or "55") if c.isdigit()) or "55"
        if len(ddd_padrao) != 2:
            return jsonify(ok=False, error="Informe um DDD padrão com 2 dígitos."), 400
        extra = conversor_colaboradores.ajustar_telefone(alvo, alterados, ddd_padrao)

    elif acao == "preencher_campo":
        campo = params.get("campo")
        valor = (params.get("valor") or "").strip()
        if campo not in CONVERSOR_COLABORADORES_CAMPOS_PREENCHIVEIS:
            return jsonify(ok=False, error="Campo inválido para preenchimento em massa."), 400
        if not valor:
            return jsonify(ok=False, error="Informe o valor a ser preenchido."), 400
        extra = conversor_colaboradores.preencher_campo_todas_linhas(alvo, alterados, campo, valor)

    elif acao == "preencher_senhas":
        senha = params.get("senha") or ""
        sobrescrever = bool(params.get("sobrescrever"))
        if not senha:
            return jsonify(ok=False, error="Informe a senha a ser preenchida."), 400
        for r in alvo:
            anterior = r["dados"].get("senha", "")
            novo = conversor_colaboradores.preencher_senha(anterior, senha, sobrescrever)
            if novo != anterior:
                r["dados"]["senha"] = novo
                alterados.add(r["indice"])

    else:
        return jsonify(ok=False, error="Ação de transformação desconhecida."), 400

    registros_alterados = [r for r in registros if r["indice"] in alterados]
    resposta = dict(ok=True, total_alterados=len(alterados), registros=registros_alterados)
    resposta.update(extra)
    return jsonify(**resposta)


@bp.route("/api/conversor-colaboradores/validar", methods=["POST"])
def conversor_colaboradores_validar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    por_posicao = conversor_colaboradores.validar_registros(registros)
    por_indice_interna = conversor_colaboradores.verificar_duplicidade_interna(registros)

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


# Verificação na SSX (opcional — exige login na própria API): duas
# checagens na mesma sessão/token — mesmo padrão de
# conversor_uo_verificar_duplicidade. 1) Duplicidade
# (verificar_duplicidade_ssx): código/CPF/login que NÃO deveriam já
# existir. 2) Referências (verificar_referencias_ssx): Unidade
# organizacional e Perfil de acesso que DEVERIAM já existir — senão a API
# rejeita a linha na importação de verdade.
@bp.route("/api/conversor-colaboradores/verificar-duplicidade", methods=["POST"])
def conversor_colaboradores_verificar_duplicidade():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indices_alvo = body.get("indices")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]

    try:
        pessoas_ssx = requisicao_padrao(LISTAGENS["pessoas"]["endpoint"], LISTAGENS["pessoas"]["payload"], token)
        uos_ssx = requisicao_padrao(LISTAGENS["uos"]["endpoint"], LISTAGENS["uos"]["payload"], token)
        perfis_ssx = requisicao_padrao(LISTAGENS["perfis_acesso"]["endpoint"], LISTAGENS["perfis_acesso"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    por_indice_dup = conversor_colaboradores.verificar_duplicidade_ssx(alvo, pessoas_ssx)
    por_indice_ref = conversor_colaboradores.verificar_referencias_ssx(alvo, uos_ssx, perfis_ssx)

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


@bp.route("/api/conversor-colaboradores/exportar/<file_id>/<modo>")
def conversor_colaboradores_exportar(file_id, modo):
    if modo not in ("todos", "validos"):
        return jsonify(ok=False, error="Modo inválido."), 400

    with CONVERSOR_COLABORADORES_LOCK:
        entry = CONVERSOR_COLABORADORES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    if modo == "validos":
        por_posicao = conversor_colaboradores.validar_registros(registros)
        posicoes_com_erro = {pos for pos, p in por_posicao.items() if p["erros"]}
        registros_exportar = [r for i, r in enumerate(registros) if i not in posicoes_com_erro]
    else:
        registros_exportar = registros

    conteudo = conversor_colaboradores.gerar_arquivo_oficial(registros_exportar).encode("ascii", errors="ignore")
    nome_arquivo = f"{entry['nome_base']}_SSX_Colaboradores_{modo}.txt"
    return Response(
        conteudo,
        mimetype="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{nome_arquivo}"'},
    )
