"""Conversor de planilha: clientes (tela: frontend/src/telas/ferramentas/conversores/).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import threading
import uuid

import pandas as pd
import requests
from flask import Blueprint, Response, jsonify, request

import conversor_clientes

from rotas.ssx import (
    _ler_planilha_validador, LISTAGENS, requisicao_padrao, _token_para, guardar_df_para_importacao,
)

from rotas.conversores.estado import UploadsConversor  # noqa: E402

bp = Blueprint("conversores_clientes", __name__)


# Correspondência entre os campos do Conversor de Clientes (chave de
# validador_importacao/tipo_cliente.py CAMPOS_CLIENTE) e os aceitos pela API
# de importação (PARAMS["cliente"]) — usada só pra pré-selecionar o
# mapeamento quando "Importar via API" reaproveita os dados já carregados no
# Conversor (ver /api/conversor-clientes/usar-como-upload). É correspondência
# de SIGNIFICADO, não de nome parecido — "registro" = "IE / RG" e "perfil_acesso"
# = "Template de perfil de acesso" não têm nenhuma palavra em comum, por isso
# fica explícita aqui em vez de depender do auto-mapeamento por texto do
# modal genérico. Campo do Conversor sem entrada aqui (status, bloqueado,
# endereço, idioma, código integração pessoa, ...) não existe na API — fica
# de fora do mapeamento sugerido, a pessoa decide se usa API ou CSV.
CONVERSOR_CLIENTES_PARA_API = {
    "codigo_integracao": "ClientIntegrationCode",
    "template_cliente": "ClientTemplateIntegrationCode",
    "unidade_organizacional": "OrganizationalUnitIntegrationCode",
    "codigo": "Code",
    "cliente_tipo": "ClientType",
    "nome": "TradingName",
    "razao_social": "CompanyName",
    "cpf_cnpj": "DocumentNumber",
    "registro": "RegisterNumber",
    "procedimento_atendimento": "CustomerSupportProcedure",
    "nome_usuario": "UserName",
    "login": "Login",
    "senha": "Password",
    "perfil_acesso": "UserProfileTemplateIntegrationCode",
    "telefone": "PhoneNumber",
    "celular": "CellPhoneNumber",
}


# --- CONVERSOR DE PLANILHA DE CLIENTES (importação para a SSX) ---
# Fluxo completo (upload -> mapear colunas -> editar/transformar -> validar ->
# exportar) rodando no servidor, reaproveitando validador_importacao/ como
# única fonte de verdade das regras (ver conversor_clientes.py) e
# _ler_planilha_validador/_tentar_ler_csv já usados pelo Validador acima.
# Não chama a API da SSX nem grava nada — só lê o arquivo enviado e devolve
# planilha/arquivo pra download, por isso roda síncrono como o Validador.
CONVERSOR_CLIENTES_UPLOADS = UploadsConversor()  # limpa planilhas paradas há 3h (estado.py)
CONVERSOR_CLIENTES_LOCK = threading.Lock()


@bp.route("/api/conversor-clientes/campos")
def conversor_clientes_campos():
    campos = []
    for campo in conversor_clientes.CAMPOS_CLIENTE:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({
            "chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio,
            "tipo": campo.tipo, "tamanho_max": campo.tamanho_max,
        })
    return jsonify(ok=True, campos=campos)


@bp.route("/api/conversor-clientes/upload", methods=["POST"])
def conversor_clientes_upload():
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
    nome_base = os.path.splitext(arquivo.filename or "clientes")[0]
    with CONVERSOR_CLIENTES_LOCK:
        CONVERSOR_CLIENTES_UPLOADS[file_id] = {"df": df, "nome_base": nome_base, "registros": None}
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/conversor-clientes/mapear", methods=["POST"])
def conversor_clientes_mapear():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}  # {chave_destino: coluna_origem}

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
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

    with CONVERSOR_CLIENTES_LOCK:
        entry["registros"] = registros

    return jsonify(ok=True, total=len(registros), registros=registros)


@bp.route("/api/conversor-clientes/usar-como-upload", methods=["POST"])
def conversor_clientes_usar_como_upload():
    """Transforma os registros JÁ carregados/editados no Conversor de Clientes
    num "upload" do modal de importação genérico (uploads_sql tipo \"import\", o mesmo upload usado
    por /api/import/upload) — pro botão "Importar via API" não obrigar a
    pessoa a exportar e re-enviar o arquivo que ela já tem na tela. Colunas do
    DataFrame = rótulo oficial (CAMPOS_CLIENTE) de cada campo que entrou no
    mapeamento aplicado, só os que foram usados. Também devolve o mapeamento
    já pronto (CONVERSOR_CLIENTES_PARA_API) — não dá pra confiar só no
    auto-mapeamento por texto do modal genérico pra esses campos (ver
    comentário da constante). "Senha" vazia manda "0" — só nesse caminho da
    API, o .txt exportado continua em branco (mesmo ajuste de "Tolerance" em
    conversor_areas_usar_como_upload)."""
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Carregue e mapeie uma planilha no Conversor de Clientes antes."), 400

    registros = entry["registros"]
    rotulo_por_chave = {c.chave: c.rotulo for c in conversor_clientes.CAMPOS_CLIENTE}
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
        campo_api = CONVERSOR_CLIENTES_PARA_API.get(chave)
        if campo_api:
            mapeamento_sugerido[campo_api] = rotulo_por_chave.get(chave, chave)

    return jsonify(
        ok=True, file_id=novo_file_id, colunas=colunas, total_linhas=len(df),
        mapeamento_sugerido=mapeamento_sugerido,
    )


@bp.route("/api/conversor-clientes/editar", methods=["POST"])
def conversor_clientes_editar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")
    campo = body.get("campo")
    valor = body.get("valor", "")

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
    campos_validos = {c.chave for c in conversor_clientes.CAMPOS_CLIENTE}
    if campo not in campos_validos:
        return jsonify(ok=False, error="Campo desconhecido."), 400

    # Altera dentro do lock: com várias threads (gunicorn gthread), duas
    # edições/exclusões da mesma planilha não se atropelam.
    with CONVERSOR_CLIENTES_LOCK:
        registro = next((r for r in entry["registros"] if r["indice"] == indice), None)
        if registro is not None:
            registro["dados"][campo] = str(valor).strip()
    if registro is None:
        return jsonify(ok=False, error="Registro não encontrado."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-clientes/excluir-linha", methods=["POST"])
def conversor_clientes_excluir_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indice = body.get("indice")

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
        if entry is None or not entry.get("registros"):
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if r["indice"] != indice]
        if len(entry["registros"]) == tamanho_antes:
            return jsonify(ok=False, error="Linha não encontrada."), 404
    return jsonify(ok=True)


@bp.route("/api/conversor-clientes/adicionar-linha", methods=["POST"])
def conversor_clientes_adicionar_linha():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        proximo_indice = max((r["indice"] for r in registros), default=0) + 1
        # Copia as mesmas chaves (campos mapeados) de uma linha já existente,
        # todas vazias — não dá pra saber aqui quais campos foram mapeados
        # (isso só existe no JS/estado da tela), então usa o molde do que já
        # está em memória; planilha vazia (0 linhas) cai no CAMPOS_CLIENTE
        # inteiro como última alternativa.
        chaves = list(registros[0]["dados"].keys()) if registros else [c.chave for c in conversor_clientes.CAMPOS_CLIENTE]
        dados_vazios = {chave: "" for chave in chaves}
        novo = {"indice": proximo_indice, "original": dict(dados_vazios), "dados": dict(dados_vazios)}
        registros.append(novo)
    return jsonify(ok=True, registro=novo)


@bp.route("/api/conversor-clientes/limpar-vazias", methods=["POST"])
def conversor_clientes_limpar_vazias():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
        if entry is None or entry.get("registros") is None:
            return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400
        registros = entry["registros"]
        tamanho_antes = len(registros)
        entry["registros"] = [r for r in registros if any((v or "").strip() for v in r["dados"].values())]
        removidos = tamanho_antes - len(entry["registros"])
    return jsonify(ok=True, removidos=removidos)


@bp.route("/api/conversor-clientes/transformar", methods=["POST"])
def conversor_clientes_transformar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    acao = body.get("acao")
    params = body.get("params") or {}
    indices_alvo = body.get("indices")  # lista de int, ou None/omitido = todas as linhas

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]
    alterados = set()
    extra = {}

    if acao == "limpar_documentos":
        for r in alvo:
            anterior = r["dados"].get("cpf_cnpj", "")
            novo = conversor_clientes.limpar_cpf_cnpj(anterior)
            if novo != anterior:
                r["dados"]["cpf_cnpj"] = novo
                alterados.add(r["indice"])

    elif acao == "separar_endereco":
        extra = conversor_clientes.separar_endereco(alvo, alterados)

    elif acao == "ajustar_telefones":
        ddd_padrao = "".join(c for c in str(params.get("ddd_padrao") or "55") if c.isdigit()) or "55"
        if len(ddd_padrao) != 2:
            return jsonify(ok=False, error="Informe um DDD padrão com 2 dígitos."), 400
        extra = conversor_clientes.ajustar_telefones(alvo, alterados, ddd_padrao)

    elif acao == "repetir_nome_usuario":
        extra = conversor_clientes.repetir_campo(alvo, alterados, "nome", "nome_usuario")

    elif acao == "repetir_codigo_integracao_pessoa":
        extra = conversor_clientes.repetir_campo(alvo, alterados, "codigo_integracao", "codigo_integracao_pessoa")

    elif acao == "preencher_template_cliente":
        valor = (params.get("valor") or "").strip()
        if not valor:
            return jsonify(ok=False, error="Informe o template do cliente a ser preenchido."), 400
        extra = conversor_clientes.preencher_campo_todas_linhas(alvo, alterados, "template_cliente", valor)

    elif acao == "preencher_perfil_acesso":
        valor = (params.get("valor") or "").strip()
        if not valor:
            return jsonify(ok=False, error="Informe o perfil de acesso a ser preenchido."), 400
        extra = conversor_clientes.preencher_campo_todas_linhas(alvo, alterados, "perfil_acesso", valor)

    elif acao == "gerar_emails":
        dominio = (params.get("dominio") or "").strip()
        if not dominio:
            return jsonify(ok=False, error="Informe o domínio pra gerar os e-mails."), 400
        # "Login" é o campo usado como e-mail de acesso do cliente no manual da
        # SSX (não existe um campo "E-mail" separado) — só preenche quem está
        # vazio, nunca sobrescreve um login real já informado.
        usados = {r["dados"].get("login", "") for r in registros if r["dados"].get("login")}
        for r in alvo:
            if r["dados"].get("login"):
                continue
            novo = conversor_clientes.gerar_email(r["dados"].get("nome", ""), dominio, usados)
            r["dados"]["login"] = novo
            usados.add(novo)
            alterados.add(r["indice"])

    elif acao == "preencher_senhas":
        senha = params.get("senha") or ""
        sobrescrever = bool(params.get("sobrescrever"))
        if not senha:
            return jsonify(ok=False, error="Informe a senha a ser preenchida."), 400
        for r in alvo:
            anterior = r["dados"].get("senha", "")
            novo = conversor_clientes.preencher_senha(anterior, senha, sobrescrever)
            if novo != anterior:
                r["dados"]["senha"] = novo
                alterados.add(r["indice"])

    elif acao == "ajustar_tipo_pessoa":
        extra = conversor_clientes.ajustar_tipo_pessoa(alvo, alterados)

    else:
        return jsonify(ok=False, error="Ação de transformação desconhecida."), 400

    registros_alterados = [r for r in registros if r["indice"] in alterados]
    resposta = dict(ok=True, total_alterados=len(alterados), registros=registros_alterados)
    resposta.update(extra)
    return jsonify(**resposta)


@bp.route("/api/conversor-clientes/validar", methods=["POST"])
def conversor_clientes_validar():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    por_posicao = conversor_clientes.validar_registros(registros)
    # Duplicidade de Nome/CPF-CNPJ/Login dentro da PRÓPRIA planilha (não
    # contra a SSX — isso é o botão separado "Verificar na SSX") — por_posicao
    # é indexado por posição (erro.linha - 2), essa aqui por "indice" do
    # registro, então mescla na hora de montar a resposta, não dentro de
    # validar_registros.
    por_indice_interna = conversor_clientes.verificar_duplicidade_interna(registros)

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


# Verificação de duplicidade na SSX (opcional — exige login na própria API,
# diferente de "Validar planilha" acima, que é local/offline): reaproveita
# _token_para/requisicao_padrao/LISTAGENS["clientes"] já usados pela Área de
# Importação e Consulta, então login feito aqui ou lá vale nos dois lugares
# (mesma sessão avulsa). Só clientes ATIVOS entram na comparação — é o único
# filtro de listagem confirmado hoje (ver LISTAGENS["clientes"]).
@bp.route("/api/conversor-clientes/verificar-duplicidade", methods=["POST"])
def conversor_clientes_verificar_duplicidade():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    indices_alvo = body.get("indices")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    alvo = registros if not indices_alvo else [r for r in registros if r["indice"] in set(indices_alvo)]

    config = LISTAGENS["clientes"]
    try:
        clientes_ssx = requisicao_padrao(config["endpoint"], config["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar clientes na SSX: {e}"), 400

    por_indice = conversor_clientes.verificar_duplicidade_ssx(alvo, clientes_ssx)
    problemas = [{"indice": idx, "erros": p["erros"], "avisos": p["avisos"]} for idx, p in por_indice.items()]
    return jsonify(
        ok=True, total_verificados=len(alvo), total_duplicados=len(problemas), problemas=problemas,
    )


# Botão "Templates" (Conversor de Clientes): checklist do que a planilha usa
# de Template de cliente, Unidade organizacional e Perfil de acesso do
# usuário — cadastros que precisam existir na SSX ANTES da importação
# funcionar — com quem já está cadastrado e quem falta. Mesma sessão/token
# de "Verificar na SSX". Mesmo padrão de
# conversor_veiculos_listar_templates_apns.
@bp.route("/api/conversor-clientes/listar-templates-perfis", methods=["POST"])
def conversor_clientes_listar_templates_perfis():
    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    try:
        templates_ssx = requisicao_padrao(LISTAGENS["templates_cliente"]["endpoint"], LISTAGENS["templates_cliente"]["payload"], token)
        uos_ssx = requisicao_padrao(LISTAGENS["uos"]["endpoint"], LISTAGENS["uos"]["payload"], token)
        perfis_ssx = requisicao_padrao(LISTAGENS["perfis_acesso"]["endpoint"], LISTAGENS["perfis_acesso"]["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    resultado = conversor_clientes.listar_templates_uo_perfis(entry["registros"], templates_ssx, uos_ssx, perfis_ssx)
    return jsonify(ok=True, **resultado)


@bp.route("/api/conversor-clientes/exportar/<file_id>/<modo>")
def conversor_clientes_exportar(file_id, modo):
    if modo not in ("todos", "validos"):
        return jsonify(ok=False, error="Modo inválido."), 400

    with CONVERSOR_CLIENTES_LOCK:
        entry = CONVERSOR_CLIENTES_UPLOADS.get(file_id)
    if entry is None or not entry.get("registros"):
        return jsonify(ok=False, error="Planilha não encontrada ou ainda não mapeada."), 400

    registros = entry["registros"]
    if modo == "validos":
        por_posicao = conversor_clientes.validar_registros(registros)
        posicoes_com_erro = {pos for pos, p in por_posicao.items() if p["erros"]}
        registros_exportar = [r for i, r in enumerate(registros) if i not in posicoes_com_erro]
    else:
        registros_exportar = registros

    conteudo = conversor_clientes.gerar_arquivo_oficial(registros_exportar).encode("ascii", errors="ignore")
    nome_arquivo = f"{entry['nome_base']}_SSX_Clientes_{modo}.txt"
    return Response(
        conteudo,
        mimetype="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{nome_arquivo}"'},
    )
