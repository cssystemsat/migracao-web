"""Ferramentas: sessão SSX, credenciais, catálogo (fabricantes, modelos,
parâmetros e modelos de comando), listagens, exportação, importação,
validador, atalhos, comandos, operações em massa e sincronização com a
planilha.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import base64
import io
import json
import re
import threading
import time
import uuid

import openpyxl
import pandas as pd
import requests
from google.cloud.firestore_v1.base_query import FieldFilter
from flask import Blueprint, Response, jsonify, request, session

import cliente_eventos_sql
import clientes_sql
import credenciais_sql
import financeiro_sql
import health_sql
import validador_importacao
import auditoria

from rotas.comum import (
    _dados_cliente, db, IMPLANTACAO_ETAPA_PADRAO, IMPLANTACAO_MARCOS,
    MOMENTO_CLIENTE_OPCOES, _normalizar_texto_planilha, _para_int, _parse_data_planilha,
    _parse_valor_planilha, PERSONA_CLIENTE_OPCOES, requer_operador, SIGLAS_ESTADOS_BRASIL,
    _sou_admin,
)
from rotas.implantacao import _etapa_a_partir_dos_marcos, _sincronizar_eventos_marcos
from rotas.ssx import (
    _autenticar_ssx, BASE_URL, _ler_planilha_validador, LISTAGENS, PARAMS,
    requisicao_padrao, _token_para, UPLOADS, UPLOADS_LOCK,
)

bp = Blueprint("ferramentas", __name__)


# --- DEFINIÇÃO DE TIPOS CONFORME DOCUMENTAÇÃO SSX ---
# Comparado pelo caminho COMPLETO do parâmetro (com dot notation), não só pelo nome
# final, para não confundir campos com o mesmo nome em contextos diferentes
# (ex.: "PhoneNumber" do Cliente é texto, mas "Tracker1.Simcard1.PhoneNumber" é int32).
INT_FIELDS = [
    "ModelYear", "FabricationYear", "Fuel", "IdMapIcon", "IdMapIconColor",
    "IgnitionStatus", "OperationalStatus", "GPSStatus", "WarningStatus",
    "IdModelTracker", "TypeOrganizationalUnit", "Language", "Country", "TimeZone",
    "Tracker1.Simcard1.CountryCode", "Tracker1.Simcard1.AreaCode", "Tracker1.Simcard1.PhoneNumber",
    "Tracker1.Simcard2.CountryCode", "Tracker1.Simcard2.AreaCode", "Tracker1.Simcard2.PhoneNumber",
    "Tracker2.Simcard1.CountryCode", "Tracker2.Simcard1.AreaCode", "Tracker2.Simcard1.PhoneNumber",
    "Tracker2.Simcard2.CountryCode", "Tracker2.Simcard2.AreaCode", "Tracker2.Simcard2.PhoneNumber",
    "BillingCylcleEndDay",
    "Type", "Tolerance",
    "IdentifierType", "AccessCodeType", "ConsolidationType", "LicenseRegistrationType",
]
BOOL_FIELDS = ["Active", "ChangePasswordNextLogin", "SendPasswordEmail", "DaylightSaving"]
# Campos de ponto flutuante (number/double no Swagger) — só surgiram com
# SimCard/Insert (Price, MegabyteLimit); nenhum campo anterior precisava
# dessa coerção (os já existentes eram todos int ou bool).
FLOAT_FIELDS = ["Price", "MegabyteLimit"]


# Rótulos amigáveis exibidos para o usuário no mapeamento de colunas.
# A chamada da API sempre usa o nome interno (chave do PARAMS["campos"]);
# aqui só trocamos o texto mostrado na tela. Campo sem entrada aqui usa o nome interno.
LABELS = {
    "cliente": {
        "ClientIntegrationCode": "Código de integração do cliente",
        "ClientTemplateIntegrationCode": "Template do cliente",
        "OrganizationalUnitIntegrationCode": "Código da Unidade organizacional",
        "Code": "Código do cliente",
        "ClientType": "Tipo do cliente",
        "TradingName": "Nome do cliente",
        "CompanyName": "Razão Social",
        "DocumentNumber": "CPF/CNPJ",
        "RegisterNumber": "IE / RG",
        "CustomerSupportProcedure": "Procedimento de atendimento",
        "UserName": "Nome do Usuário master",
        "Login": "Login do Cliente",
        "Password": "Senha do Cliente",
        "UserProfileTemplateIntegrationCode": "Template de perfil de acesso",
        "PhoneNumber": "Telefone do Cliente",
        "CellPhoneNumber": "Celular do Cliente",
    },
    "veiculo": {
        "VehicleIntegrationCode": "Código de integração do veículo",
        "ClientIntegrationCode": "Código de integração do cliente",
        "Identification": "Identificação do Veículo",
        "LicensePlate": "Placa",
        "ChassiNumber": "Chassi",
        "RenavamNumber": "Renavam",
        "Color": "Cor",
        "FederalState": "Estado do veículo",
        "City": "Cidade",
        "ModelYear": "Ano do Modelo",
        "FabricationYear": "Ano de fabricação",
        "Fuel": "Combustível",
        "QRCode": "QRCode",
        "FipeCode": "Número da Fipe",
        "IdMapIcon": "Ícone do mapa",
        "IdMapIconColor": "Cor do Ícone",
        "ClientVehicleIntegrationCode": "Código de integração veículo do cliente",
        "Tracker1.TrackerIntegrationCode": "Código de integração Rastreador",
        "Tracker1.IdTracker": "ID do rastreador",
        "Tracker1.TrackerTemplateIntegrationCode": "Template do rastreador",
        "Tracker1.TrackerIMEI": "Imei do Rastreador",
        "Tracker1.Simcard1.ICCID": "ICCID do Chip",
        "Tracker1.Simcard1.APN": "APN do Chip",
        "Tracker1.Simcard1.CountryCode": "DDI",
        "Tracker1.Simcard1.AreaCode": "DDD",
        "Tracker1.Simcard1.PhoneNumber": "Número da linha",
    },
    "rastreador": {
        "TrackerIntegrationCode": "Código de integração",
        "IdTracker": "Identificação",
        "AuxiliaryId": "Identificação auxiliar",
        "TrackerTemplateIntegrationCode": "Template do rastreador",
        "StatusIntegrationCode": "Status do rastreador",
        "ClientIntegrationCode": "Código de integração do cliente",
        "AcquisitionDate": "Data de aquisição",
        "ICCID1": "ICCID 1",
        "ICCID2": "ICCID 2",
        "IMEI": "IMEI",
    },
    "simcard": {
        "ICCID": "ICCID",
        "APNDomain": "Domínio da APN",
        "CountryCallingCode": "DDI",
        "AreaCallingCode": "DDD",
        "PhoneNumber": "Telefone",
        "BillingCylcleEndDay": "Dia de corte",
        "Price": "Valor do plano",
        "MegabyteLimit": "Limite de megabytes",
        "PIN": "PIN",
        "PUK": "PUK",
    },
    "uo": {
        "OrganizationalUnitIntegrationCode": "Código de integração",
        "Name": "Nome",
        "TypeOrganizationalUnit": "Tipo da Unidade Organizacional",
        "ParentOrganizationalUnitIntegrationCode": "Código de integração da Unidade Organizacional pai",
        "ClientIntegrationCode": "Código de integração do cliente",
        "Description": "Descrição",
    },
    "usuario": {},
    "area": {
        "GeographyIntegrationCode": "Código de integração",
        "Name": "Nome",
        "Description": "Descrição",
        "Type": "Tipo",
        "Area": "Coordenadas",
        "Tolerance": "Tolerância",
        "GroupIntegrationCode": "Grupo",
        "ListCategoryIntegrationCode": "Categoria",
    },
    "colaborador": {
        "PersonIntegrationCode": "Código de integração",
        "OrganizationUnitIntegrationCode": "Código de integração da unidade organizacional",
        "Name": "Nome",
        "Email": "E-mail",
        "CountryCode": "DDI",
        "AreaCode": "DDD",
        "CellPhoneNumber": "Celular",
        "PhoneNumber": "Telefone",
        "IDCard": "Identidade",
        "CPF": "CPF",
        "DateOfBirth": "Data de nascimento",
        "Gender": "Sexo",
        "IdentifierType": "Tipo do identificador",
        "AccessCodeType": "Tipo de código do identificador",
        "AccessCode": "Código de acesso do identificador",
        "TimeZone": "GMT",
        "DaylightSaving": "Horário de verão",
        "Language": "Idioma",
        "Country": "País",
        "PersonRoleIntegrationCode": "Código de integração do cargo",
        "WorkScheduleIntegrationCode": "Código de integração da escala",
        "ConsolidationType": "Tipo de consolidação da jornada",
        "Registration": "Matrícula",
        "LicenseDriver": "CNH",
        "ExpirationDateLicenseDriver": "Validade da CNH",
        "EmissionDateLicenseDriver": "Emissão da CNH",
        "FirstDateLicenseDriver": "1ª Habilitação",
        "LicenseRegistrationType": "Categoria da CNH",
        "UserProfileTemplateIntegrationCode": "Perfil de acesso do usuário",
        "Login": "Login",
        "Password": "Senha",
    },
}


def tratar_valor(caminho_completo, valor):
    """Trata o valor de acordo com o tipo esperado pelo campo (caminho completo, dot notation)."""
    v_str = str(valor).strip()
    if v_str.lower() == "nan" or v_str == "":
        return None
    if caminho_completo in INT_FIELDS:
        try:
            return int(float(v_str))
        except ValueError:
            return 0
    if caminho_completo in BOOL_FIELDS:
        return v_str.lower() in ["true", "1", "sim", "yes", "ativo"]
    if caminho_completo in FLOAT_FIELDS:
        try:
            return float(v_str.replace(",", "."))
        except ValueError:
            return None
    return v_str


def set_nested_value(d, keys, value, caminho_completo):
    """Define valores em dicionários aninhados usando dot notation."""
    for key in keys[:-1]:
        d = d.setdefault(key, {})
    val_tratado = tratar_valor(caminho_completo, value)
    if val_tratado is not None:
        d[keys[-1]] = val_tratado


def montar_payload(tipo_config, mapping, row):
    payload = dict(tipo_config.get("defaults", {}))
    for param, col_excel in mapping.items():
        valor = row[col_excel]
        if "." in param:
            set_nested_value(payload, param.split("."), valor, param)
        else:
            val = tratar_valor(param, valor)
            if val is not None:
                payload[param] = val
    return payload


@bp.route("/api/status")
def status():
    return jsonify(authenticated=bool(session.get("token")), idcentral=session.get("token_idcentral"))


def _claims_do_token(token):
    """O endpoint `/Login` da SSX (confirmado no Swagger) só devolve
    AccessToken + ExpiresIn — nenhum campo de "nome da base/central" nem
    endpoint separado de "dados da conta atual". Mas o AccessToken é um JWT
    (3 partes separadas por "."), e o nome da base pode estar codificado
    ali dentro como claim — decodifica só a 2ª parte (payload), sem validar
    assinatura (não precisa: a gente só está LENDO um token que a própria
    SSX acabou de emitir pra essa sessão, não confiando nele pra autorizar
    nada). Devolve {} se não for um JWT ou não der pra decodificar — nunca
    levanta exceção."""
    try:
        partes = token.split(".")
        if len(partes) != 3:
            return {}
        payload = partes[1]
        payload += "=" * (-len(payload) % 4)  # padding do base64url
        return json.loads(base64.urlsafe_b64decode(payload))
    except Exception:
        return {}


@bp.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(force=True) or {}
    usuario = str(data.get("login", "")).strip()
    senha = str(data.get("senha", ""))
    if not usuario or not senha:
        return jsonify(ok=False, error="Informe login e senha."), 400
    token, erro = _autenticar_ssx(usuario, senha)
    if erro:
        return jsonify(ok=False, error=erro), 400
    session["token"] = token
    claims = _claims_do_token(token)
    # Login manual (avulso) nunca fica vinculado a um cliente específico —
    # mesmo que a sessão já estivesse vinculada a um antes.
    session.pop("token_idcentral", None)
    # "claims" só pra telas que queiram mostrar algo além do login digitado
    # (ex.: nome da base, se existir como claim no JWT) — ver
    # _claims_do_token. Pode vir {} se o token não for um JWT decodificável.
    return jsonify(ok=True, claims=claims)


@bp.route("/api/logout-avulso", methods=["POST"])
def logout_avulso():
    # Limpa só o token de login avulso (Área de Importação e Consulta), ao sair
    # da tela. Nunca mexe numa sessão vinculada a cliente (token_idcentral
    # setado, de um jeito que hoje nada mais seta), e diferente de /api/logout
    # (botão "Sair"), NÃO desloga da ferramenta em si.
    if not session.get("token_idcentral"):
        session.pop("token", None)
    return jsonify(ok=True)


@bp.route("/api/ficha/<idcentral>/credencial", methods=["PUT"])
def ficha_salvar_credencial(idcentral):
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem alterar a credencial da SSX do cliente."), 403
    cliente = clientes_sql.buscar_cliente_por_idcentral(idcentral)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    data = request.get_json(force=True) or {}
    login_novo = str(data.get("login", "")).strip()
    senha_nova = str(data.get("senha", ""))
    if not login_novo:
        return jsonify(ok=False, error="Informe o login."), 400
    dados_atuais = credenciais_sql.obter_credencial_cliente(cliente["id"]) or {}
    # Senha em branco = mantém a que já estava salva (mesmo padrão da senha de
    # usuário em "Gerenciar usuários" — não obriga redigitar pra só trocar o login).
    senha_final = senha_nova if senha_nova else dados_atuais.get("senha", "")
    if not senha_final:
        return jsonify(ok=False, error="Informe a senha."), 400
    credenciais_sql.salvar_credencial_cliente(cliente["id"], login_novo, senha_final)
    return jsonify(ok=True, login=login_novo, credencial_configurada=True)


@bp.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify(ok=True)


# --- LOGINS SALVOS (para trocar de cliente rapidamente) ---
# Guardados no Firestore (coleção "credenciais"), sobrevive a redeploys.
# Admin-only: são senhas em texto puro, e essa lista não é vinculada a um
# cliente/dono específico — restrito assim pra não expor senha de terceiros
# a qualquer perfil logado. A lista também inclui (origem="cliente") as
# credenciais cadastradas na configuração de cada cliente — ver
# credenciais_sql.listar_credenciais_clientes_para_logins_salvos; essas só
# podem ser editadas/excluídas pela Ficha, não pelos endpoints de edição abaixo.
@bp.route("/api/credenciais", methods=["GET"])
def listar_credenciais():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem ver os logins salvos."), 403
    lista = [dict(c, origem="manual") for c in credenciais_sql.listar_credenciais_manuais()]
    lista.extend(credenciais_sql.listar_credenciais_clientes_para_logins_salvos())
    lista.sort(key=lambda c: c.get("nome") or "")
    return jsonify(ok=True, credenciais=lista)


@bp.route("/api/credenciais", methods=["POST"])
def criar_credencial():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem cadastrar logins salvos."), 403
    data = request.get_json(force=True) or {}
    nome = str(data.get("nome", "")).strip()
    login = str(data.get("login", "")).strip()
    senha = str(data.get("senha", ""))
    if not nome or not login or not senha:
        return jsonify(ok=False, error="Informe nome, login e senha."), 400
    credencial = credenciais_sql.criar_credencial(nome, login, senha)
    return jsonify(ok=True, credencial=credencial)


@bp.route("/api/credenciais/<int:cred_id>", methods=["PUT"])
def editar_credencial(cred_id):
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem editar logins salvos."), 403
    data = request.get_json(force=True) or {}
    nome = str(data.get("nome", "")).strip()
    login = str(data.get("login", "")).strip()
    senha = str(data.get("senha", ""))
    if not nome or not login or not senha:
        return jsonify(ok=False, error="Informe nome, login e senha."), 400
    credencial = credenciais_sql.editar_credencial(cred_id, nome, login, senha)
    if not credencial:
        return jsonify(ok=False, error="Login não encontrado."), 404
    return jsonify(ok=True, credencial=credencial)


@bp.route("/api/credenciais/<int:cred_id>", methods=["DELETE"])
def excluir_credencial(cred_id):
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem excluir logins salvos."), 403
    if not credenciais_sql.excluir_credencial(cred_id):
        return jsonify(ok=False, error="Login não encontrado."), 404
    return jsonify(ok=True)


# --- CATÁLOGO DE COMANDOS DE RASTREADORES (Ferramentas > Envio de Comandos) ---
# 4 entidades, guardadas no Firestore:
#   Fabricantes -> Modelos de rastreador -> Modelos de comando (templates)
#   Parâmetros de comando (catálogo à parte, referenciado pelos templates)
# Um "modelo de comando" tem um `template` com placeholders tipo "{porta}" e uma
# lista `modelosRastreadorIds` — o mesmo comando pode se aplicar a vários
# modelos de rastreador de uma vez (evita recadastrar o mesmo template repetido
# pra cada modelo). Substitui o antigo par comando_modelos/comando_itens e as
# listas fixas MODELOS_RASTREADOR/COMANDOS_POR_MODELO que viviam no JS.
#
# ATENÇÃO — existe um sistema PARECIDO mas separado: cada cliente em migração
# já tem sua própria subcoleção "modelos_comando" (migracao_clientes/<id>/
# modelos_comando — ver _preencher_comandos_por_modelo mais abaixo), usada só
# pra preencher a coluna "Comando" da planilha batendo o "Equipamento" digitado
# com um modelo cadastrado NAQUELE cliente. É simples (só o placeholder
# "{porta}", via .replace(), sem catálogo de parâmetro nenhum) e funciona hoje.
# Esse catálogo GLOBAL aqui é o que a Duda pediu pra unificar Envio de Comando +
# Gerenciar modelos — os dois sistemas ficam separados por enquanto (não mexi
# no de migração), a ideia de um alimentar o outro é planejamento pra depois.
FABRICANTES_COLLECTION = "fabricantes"
MODELOS_RASTREADOR_COLLECTION = "modelos_rastreador"
PARAMETROS_COMANDO_COLLECTION = "parametros_comando"
MODELOS_COMANDO_COLLECTION = "catalogo_comandos"
TIPOS_PARAMETRO_COMANDO = ["texto", "select"]


def _parametros_do_template(template):
    """Extrai as chaves {chave} usadas num template, na ordem em que aparecem."""
    return re.findall(r"\{(\w+)\}", template or "")


def preencher_template_comando(template, valores):
    """Substitui {chave} do template pelos valores informados — chave sem valor
    vira string vazia (nunca estoura erro por faltar campo no formulário)."""
    valores_seguros = {chave: str(valores.get(chave) or "") for chave in _parametros_do_template(template)}
    try:
        return template.format(**valores_seguros)
    except (KeyError, ValueError, IndexError):
        return None


@bp.route("/api/fabricantes", methods=["GET"])
def listar_fabricantes():
    docs = db.collection(FABRICANTES_COLLECTION).stream()
    lista = [dict(d.to_dict(), id=d.id) for d in docs]
    return jsonify(ok=True, fabricantes=lista)


@bp.route("/api/fabricantes", methods=["POST"])
@requer_operador
def criar_fabricante():
    data = request.get_json(force=True) or {}
    nome = str(data.get("nome", "")).strip()
    if not nome:
        return jsonify(ok=False, error="Informe o nome do fabricante."), 400
    doc_ref = db.collection(FABRICANTES_COLLECTION).document()
    dados = {"nome": nome}
    doc_ref.set(dados)
    return jsonify(ok=True, fabricante=dict(dados, id=doc_ref.id))


@bp.route("/api/fabricantes/<fabricante_id>", methods=["PUT"])
@requer_operador
def editar_fabricante(fabricante_id):
    data = request.get_json(force=True) or {}
    nome = str(data.get("nome", "")).strip()
    if not nome:
        return jsonify(ok=False, error="Informe o nome do fabricante."), 400
    doc_ref = db.collection(FABRICANTES_COLLECTION).document(fabricante_id)
    if not doc_ref.get().exists:
        return jsonify(ok=False, error="Fabricante não encontrado."), 404
    dados = {"nome": nome}
    doc_ref.set(dados)
    return jsonify(ok=True, fabricante=dict(dados, id=fabricante_id))


@bp.route("/api/fabricantes/<fabricante_id>", methods=["DELETE"])
@requer_operador
def excluir_fabricante(fabricante_id):
    doc_ref = db.collection(FABRICANTES_COLLECTION).document(fabricante_id)
    if not doc_ref.get().exists:
        return jsonify(ok=False, error="Fabricante não encontrado."), 404
    # Não apaga os modelos de rastreador desse fabricante — só solta o vínculo,
    # pra nunca derrubar comandos já cadastrados por engano.
    modelos = db.collection(MODELOS_RASTREADOR_COLLECTION).where(
        filter=FieldFilter("fabricanteId", "==", fabricante_id)
    ).stream()
    for m in modelos:
        m.reference.update({"fabricanteId": None})
    doc_ref.delete()
    return jsonify(ok=True)


@bp.route("/api/modelos-rastreador", methods=["GET"])
def listar_modelos_rastreador():
    docs = db.collection(MODELOS_RASTREADOR_COLLECTION).stream()
    lista = [dict(d.to_dict(), id=d.id) for d in docs]
    return jsonify(ok=True, modelos=lista)


@bp.route("/api/modelos-rastreador", methods=["POST"])
@requer_operador
def criar_modelo_rastreador():
    data = request.get_json(force=True) or {}
    nome = str(data.get("nome", "")).strip()
    fabricante_id = str(data.get("fabricanteId") or "").strip() or None
    if not nome:
        return jsonify(ok=False, error="Informe o nome do modelo."), 400
    doc_ref = db.collection(MODELOS_RASTREADOR_COLLECTION).document()
    dados = {"nome": nome, "fabricanteId": fabricante_id}
    doc_ref.set(dados)
    return jsonify(ok=True, modelo=dict(dados, id=doc_ref.id))


@bp.route("/api/modelos-rastreador/<modelo_id>", methods=["PUT"])
@requer_operador
def editar_modelo_rastreador(modelo_id):
    data = request.get_json(force=True) or {}
    nome = str(data.get("nome", "")).strip()
    fabricante_id = str(data.get("fabricanteId") or "").strip() or None
    if not nome:
        return jsonify(ok=False, error="Informe o nome do modelo."), 400
    doc_ref = db.collection(MODELOS_RASTREADOR_COLLECTION).document(modelo_id)
    if not doc_ref.get().exists:
        return jsonify(ok=False, error="Modelo não encontrado."), 404
    dados = {"nome": nome, "fabricanteId": fabricante_id}
    doc_ref.set(dados)
    return jsonify(ok=True, modelo=dict(dados, id=modelo_id))


@bp.route("/api/modelos-rastreador/<modelo_id>", methods=["DELETE"])
@requer_operador
def excluir_modelo_rastreador(modelo_id):
    doc_ref = db.collection(MODELOS_RASTREADOR_COLLECTION).document(modelo_id)
    if not doc_ref.get().exists:
        return jsonify(ok=False, error="Modelo não encontrado."), 404
    # Tira esse modelo de qualquer "modelo de comando" que o referencie — sem
    # apagar o comando em si, que pode se aplicar a outros modelos também.
    comandos = db.collection(MODELOS_COMANDO_COLLECTION).where(
        filter=FieldFilter("modelosRastreadorIds", "array_contains", modelo_id)
    ).stream()
    for c in comandos:
        ids_restantes = [i for i in (c.to_dict() or {}).get("modelosRastreadorIds", []) if i != modelo_id]
        c.reference.update({"modelosRastreadorIds": ids_restantes})
    doc_ref.delete()
    return jsonify(ok=True)


@bp.route("/api/parametros-comando", methods=["GET"])
def listar_parametros_comando():
    docs = db.collection(PARAMETROS_COMANDO_COLLECTION).stream()
    lista = [dict(d.to_dict(), id=d.id) for d in docs]
    return jsonify(ok=True, parametros=lista)


def _validar_parametro_comando(data, chave_atual_id=None):
    chave = str(data.get("chave", "")).strip().lower()
    label = str(data.get("label", "")).strip()
    tipo = str(data.get("tipo", "")).strip()
    if not chave or not re.fullmatch(r"[a-z][a-z0-9_]*", chave):
        return None, "Chave inválida — use letras minúsculas, números e _ (ex.: apn, id_esn)."
    if not label:
        return None, "Informe o nome (label) do parâmetro."
    if tipo not in TIPOS_PARAMETRO_COMANDO:
        return None, "Tipo inválido — use 'texto' ou 'select'."
    opcoes = []
    if tipo == "select":
        for o in data.get("opcoes") or []:
            ol = str(o.get("label", "")).strip()
            ov = str(o.get("valor", "")).strip()
            if ol and ov:
                opcoes.append({"label": ol, "valor": ov})
        if not opcoes:
            return None, "Parâmetro do tipo 'select' precisa de pelo menos uma opção."
    outros = db.collection(PARAMETROS_COMANDO_COLLECTION).where(filter=FieldFilter("chave", "==", chave)).stream()
    if any(o.id != chave_atual_id for o in outros):
        return None, f"Já existe um parâmetro com a chave '{chave}'."
    return {"chave": chave, "label": label, "tipo": tipo, "opcoes": opcoes}, None


@bp.route("/api/parametros-comando", methods=["POST"])
@requer_operador
def criar_parametro_comando():
    dados, erro = _validar_parametro_comando(request.get_json(force=True) or {})
    if erro:
        return jsonify(ok=False, error=erro), 400
    doc_ref = db.collection(PARAMETROS_COMANDO_COLLECTION).document()
    doc_ref.set(dados)
    return jsonify(ok=True, parametro=dict(dados, id=doc_ref.id))


@bp.route("/api/parametros-comando/<parametro_id>", methods=["PUT"])
@requer_operador
def editar_parametro_comando(parametro_id):
    doc_ref = db.collection(PARAMETROS_COMANDO_COLLECTION).document(parametro_id)
    if not doc_ref.get().exists:
        return jsonify(ok=False, error="Parâmetro não encontrado."), 404
    dados, erro = _validar_parametro_comando(request.get_json(force=True) or {}, chave_atual_id=parametro_id)
    if erro:
        return jsonify(ok=False, error=erro), 400
    doc_ref.set(dados)
    return jsonify(ok=True, parametro=dict(dados, id=parametro_id))


@bp.route("/api/parametros-comando/<parametro_id>", methods=["DELETE"])
@requer_operador
def excluir_parametro_comando(parametro_id):
    doc_ref = db.collection(PARAMETROS_COMANDO_COLLECTION).document(parametro_id)
    doc = doc_ref.get()
    if not doc.exists:
        return jsonify(ok=False, error="Parâmetro não encontrado."), 404
    chave = (doc.to_dict() or {}).get("chave", "")
    # Barra a exclusão se algum template ainda usa essa chave — evita quebrar
    # comando já cadastrado sem avisar.
    em_uso = [
        c.to_dict().get("nome", "?")
        for c in db.collection(MODELOS_COMANDO_COLLECTION).stream()
        if chave in _parametros_do_template((c.to_dict() or {}).get("template", ""))
    ]
    if em_uso:
        return jsonify(ok=False, error=f"Parâmetro em uso nos comandos: {', '.join(em_uso)}."), 409
    doc_ref.delete()
    return jsonify(ok=True)


@bp.route("/api/modelos-comando", methods=["GET"])
def listar_modelos_comando():
    docs = db.collection(MODELOS_COMANDO_COLLECTION).stream()
    lista = [dict(d.to_dict(), id=d.id) for d in docs]
    return jsonify(ok=True, comandos=lista)


def _validar_modelo_comando(data):
    nome = str(data.get("nome", "")).strip()
    template = str(data.get("template", "")).strip()
    modelos_ids = [str(i).strip() for i in (data.get("modelosRastreadorIds") or []) if str(i).strip()]
    if not nome or not template:
        return None, "Informe nome e template do comando."
    return {"nome": nome, "template": template, "modelosRastreadorIds": modelos_ids}, None


@bp.route("/api/modelos-comando", methods=["POST"])
@requer_operador
def criar_modelo_comando():
    dados, erro = _validar_modelo_comando(request.get_json(force=True) or {})
    if erro:
        return jsonify(ok=False, error=erro), 400
    doc_ref = db.collection(MODELOS_COMANDO_COLLECTION).document()
    doc_ref.set(dados)
    return jsonify(ok=True, comando=dict(dados, id=doc_ref.id))


@bp.route("/api/modelos-comando/<comando_id>", methods=["PUT"])
@requer_operador
def editar_modelo_comando(comando_id):
    doc_ref = db.collection(MODELOS_COMANDO_COLLECTION).document(comando_id)
    if not doc_ref.get().exists:
        return jsonify(ok=False, error="Comando não encontrado."), 404
    dados, erro = _validar_modelo_comando(request.get_json(force=True) or {})
    if erro:
        return jsonify(ok=False, error=erro), 400
    doc_ref.set(dados)
    return jsonify(ok=True, comando=dict(dados, id=comando_id))


@bp.route("/api/modelos-comando/<comando_id>", methods=["DELETE"])
@requer_operador
def excluir_modelo_comando(comando_id):
    doc_ref = db.collection(MODELOS_COMANDO_COLLECTION).document(comando_id)
    if not doc_ref.get().exists:
        return jsonify(ok=False, error="Comando não encontrado."), 404
    doc_ref.delete()
    return jsonify(ok=True)


# --- SINCRONIZAÇÃO COM A PLANILHA DE CS (Google Sheets) ---
# A operação de CS ainda controla um monte de informação só na planilha
# (contato, saúde, consumo, etc.) — enquanto isso não migra de vez pro app,
# esse botão (Ferramentas Auxiliares > Sincronizar Planilha) puxa a planilha
# e ATUALIZA os campos que também existem no cadastro do cliente aqui.
# Fluxo pedido pelo usuário: "tudo que bater, a planilha manda" (sobrescreve
# o que tiver no app pros campos em comum, mesmo indo pra vazio) + botão
# manual com prévia antes de aplicar (mesmo padrão de preview/confirmar já
# usado em preview_import_clientes/confirmar_import_clientes, mais abaixo).
#
# Só lê a planilha (exportação CSV pública) — não escreve nada nela.
PLANILHA_CS_URL = (
    "https://docs.google.com/spreadsheets/d/1EJnd8R_3dSSBn9ERl3nRcYcBZWJJiI16tkuaT026Hhc"
    "/export?format=csv&gid=0"
)

# Nomes exatos das colunas na planilha real (cabeçalhos numerados e às vezes
# com typo — "Rasteadores", "clientee" — copiados como estão de lá; se a
# planilha for reorganizada e o TEXTO do cabeçalho mudar, o campo correspondente
# some do relatório de sincronização até alguém atualizar esse mapa aqui).
COLUNAS_PLANILHA_CS = {
    "cliente": "2 - Cliente",
    "csm": "3 - CS",
    "data_entrada": "4 - Entrada",
    "momento": "14 - Momento do cliente",
    "flag": "15 - Flag",
    "idcentral": "Id central",
    "vendedor": "24 - Vendedor atualizado",
    "persona": "25 - Persona real",
    "objetivo": "27 - Objetivos do cliente",
    "decisor_nome": "31 - Decisor",
    "decisor_whatsapp": "32 - Contato",
    "cidade": "35 - Cidade",
    "estado": "36 - Estado",
    "valor_contrato": "55 - Valor de contrato",
}

# Aba "ongoing" da mesma planilha (2026-12-01): clientes antigos, já em
# Ongoing. Cabeçalhos diferentes da aba Onboarding; campo que não existe
# nesta aba (momento, valor de contrato, marcos) fica de fora do mapa — o
# sync não mexe nele (nem cria, nem sobrescreve).
PLANILHA_CS_ONGOING_URL = (
    "https://docs.google.com/spreadsheets/d/1EJnd8R_3dSSBn9ERl3nRcYcBZWJJiI16tkuaT026Hhc"
    "/export?format=csv&gid=1152476970"
)
COLUNAS_PLANILHA_ONGOING = {
    "cliente": "2 - Cliente",
    "csm": "CS",
    "data_entrada": "4 - Entrada",
    "flag": "15 - Flag",
    "idcentral": "ID central",
    "vendedor": "vendedor",
    "persona": "Persona real",
    "objetivo": "Objetivos do cliente",
    "decisor_nome": "Decisor",
    "decisor_whatsapp": "Contato",
    "cidade": "Cidade",
    "estado": "Estado",
}
# (aba, url, mapa de colunas) — a Onboarding vem primeiro e tem prioridade:
# cliente que aparece nas duas fica com a linha da Onboarding.
ABAS_PLANILHA_CS = [
    ("onboarding", PLANILHA_CS_URL, COLUNAS_PLANILHA_CS),
    ("ongoing", PLANILHA_CS_ONGOING_URL, COLUNAS_PLANILHA_ONGOING),
]

# (campo, rótulo de exibição) — na ordem que aparece no relatório de mudanças.
CAMPOS_SYNC_PLANILHA = [
    ("cliente", "Cliente"),
    ("csm", "CS/Responsável"),
    ("data_entrada", "Data de entrada"),
    ("momento", "Momento do cliente"),
    # Sem flag (2026-12-05): controle de flag é só pelo sistema (flags_sql).
    ("vendedor", "Vendedor"),
    ("persona", "Persona"),
    ("objetivo", "Objetivo"),
    ("decisor_nome", "Decisor"),
    ("decisor_whatsapp", "WhatsApp do decisor"),
    ("cidade", "Cidade"),
    ("estado", "Estado"),
    ("valor_contrato", "Valor de contrato"),
    ("codigo_idcentral", "Código IdCentral"),
    ("implantador", "Implantador"),
]

# Na planilha, a coluna de CS traz o IMPLANTADOR enquanto o cliente está em
# implantação (Duda/João). Par fixo implantador -> CS de onboarding
# (decisão da usuária, 2026-12-01): o nome vai pro Implantador e o CS vira o
# par. Chave = nome em minúsculas, sem acento.
PAR_IMPLANTADOR_CS = {"duda": "Ana Modesto", "joao": "Lucas"}

# Marcos da aba Onboarding: "OK" = concluído; data ou vazio = pendente (a
# data é o prazo, não a conclusão). A planilha manda — mesmo racional dos
# demais campos —: marco sem "OK" é reaberto no app.
COLUNAS_PLANILHA_MARCOS = {
    "marco-1": "37 - Marco 1",
    "marco-2": "38 - Marco 2",
    "marco-3": "39 - Marco 3",
    "marco-4": "40 - Marco 4",
    "marco-5": "41 - Marco 5",
}


# (coluna, rótulo curto da prévia) — último boleto + boletos do 1º ao 12º mês.
COLUNAS_PLANILHA_BOLETOS = [("6 - Ultimo boleto", "último")] + [
    (f"{42 + n} - {n}", f"{n}º mês") for n in range(1, 13)
] + [
    (str(n), f"{n}º mês") for n in range(1, 13)  # aba ongoing: cabeçalho "1".."12"
]


def _marcos_da_linha_planilha(row):
    """Lista de marcos com "OK" na linha, ou None se a planilha não tiver as
    colunas de marco (aí o sync não mexe nos marcos)."""
    if not all(col in row.index for col in COLUNAS_PLANILHA_MARCOS.values()):
        return None
    return [m for m, col in COLUNAS_PLANILHA_MARCOS.items()
            if str(row.get(col, "")).strip().upper() == "OK"]


def _rotulo_marcos(marcos):
    nomes = [m.replace("marco-", "Marco ") for m in IMPLANTACAO_MARCOS if m in (marcos or [])]
    return ", ".join(nomes) if nomes else "Nenhum"


def _campos_marcos_da_planilha(atual, marcos_ok):
    """Campos do cliente a gravar quando a planilha muda os marcos. Marco
    concluído pela planilha fica sem data de conclusão (a planilha só tem
    "OK") — mesmo tratamento das conclusões antigas, pra não inflar TTV nem
    "implantados no mês" com a data do sync."""
    marcos = [m for m in IMPLANTACAO_MARCOS if m in marcos_ok]
    etapa = _etapa_a_partir_dos_marcos(marcos)
    campos = {
        "marcos_concluidos": marcos,
        "marcos_concluidos_manual": marcos,
        "marcos_concluidos_em": {
            m: d for m, d in (atual.get("marcos_concluidos_em") or {}).items() if m in marcos
        },
        "etapa": etapa,
    }
    if etapa != "concluido" and (atual.get("etapa") or IMPLANTACAO_ETAPA_PADRAO) == "concluido":
        campos["concluido_em"] = ""
        campos["concluido_por"] = ""
    return campos


SYNC_PLANILHA_CACHE = {}
SYNC_PLANILHA_FINANCEIRO = {}  # sync_id -> boleto/mínimo de todas as linhas
SYNC_PLANILHA_LOCK = threading.Lock()

# Só o "Travado por infra" precisa de apelido manual — as outras variações
# batem por normalização (sem acento/maiúscula) com MOMENTO_CLIENTE_OPCOES.
MOMENTO_ALIAS_PLANILHA = {
    "travado por infra": "Travado por Infraestrutura",
}


def _mapear_momento_planilha(txt):
    """"1 - Capacitação" -> "Capacitação". Rótulo que não bate com nenhuma opção
    conhecida (nem por apelido) volta "" — tratado como "não sincronizar esse
    campo" mais abaixo, pra um rótulo novo/desconhecido na planilha não apagar
    silenciosamente o Momento já cadastrado no cliente."""
    txt = re.sub(r"^\d+\s*-\s*", "", str(txt or "").strip())
    if not txt:
        return ""
    norm = _normalizar_texto_planilha(txt)
    if norm in MOMENTO_ALIAS_PLANILHA:
        return MOMENTO_ALIAS_PLANILHA[norm]
    for opcao in MOMENTO_CLIENTE_OPCOES:
        if _normalizar_texto_planilha(opcao) == norm:
            return opcao
    return ""


def _buscar_planilha_cs(url=PLANILHA_CS_URL):
    r = requests.get(url, timeout=20)
    r.raise_for_status()
    return pd.read_csv(io.BytesIO(r.content), dtype=str, keep_default_na=False)


def _linha_planilha_para_dados(row, colunas=None):
    """Já devolve os valores normalizados/validados do jeito que _dados_cliente()
    também validaria (mesma regra de enum pra flag/persona/estado) — se isso não
    for feito aqui, um valor inválido na planilha (ex.: UF "BH", que não é sigla
    de estado) bateria diferente na hora de CRIAR (passa por _dados_cliente, vira
    "") do que na hora de ATUALIZAR (ia direto pro Firestore, ficava "BH") e o
    item nunca saía do relatório de sincronização — sempre "mudou" de novo.

    `colunas` = mapa da aba (padrão: Onboarding). Campo sem coluna na aba vai
    em `_ausentes` e o sync não mexe nele."""
    colunas = colunas or COLUNAS_PLANILHA_CS

    def col(chave):
        nome = colunas.get(chave)
        return str(row.get(nome, "")).strip() if nome else ""

    vendedor = col("vendedor")
    persona = col("persona")
    if persona not in PERSONA_CLIENTE_OPCOES:
        persona = ""
    estado = col("estado").upper()
    if estado not in SIGLAS_ESTADOS_BRASIL:
        estado = ""

    # IdCentral = nome da central no padrão SSX_ (1ª coluna da planilha, sem
    # cabeçalho útil); o número da coluna "Id central" é o Código IdCentral
    # (usado por Wootric/SSXDesk). Até 2026-12-01 o número ia pro IdCentral.
    csm = col("csm")
    implantador = ""
    par = PAR_IMPLANTADOR_CS.get(_normalizar_texto_planilha(csm))
    if par:
        implantador, csm = csm, par

    return {
        "idcentral": str(row.iloc[0] if len(row) else "").strip(),
        "codigo_idcentral": col("idcentral"),
        "cliente": col("cliente"),
        "csm": csm,
        "implantador": implantador,
        "data_entrada": _parse_data_planilha(col("data_entrada")),
        "momento": _mapear_momento_planilha(col("momento")),
        "vendedor": vendedor,
        "persona": persona,
        "objetivo": col("objetivo"),
        "decisor_nome": col("decisor_nome"),
        "decisor_whatsapp": col("decisor_whatsapp"),
        "cidade": col("cidade"),
        "estado": estado,
        "valor_contrato": _parse_valor_planilha(col("valor_contrato")),
        "marcos_concluidos": _marcos_da_linha_planilha(row),
        # Implantador só é mexido quando a planilha traz um implantador na
        # coluna de CS — senão não apaga o que já está no app.
        "_ausentes": {c for c, _ in CAMPOS_SYNC_PLANILHA
                      if c not in ("codigo_idcentral", "implantador") and c not in colunas}
                     | (set() if implantador else {"implantador"}),
    }


def _montar_relatorio_sync_planilha():
    abas = [(aba, _buscar_planilha_cs(url), colunas) for aba, url, colunas in ABAS_PLANILHA_CS]

    todos_clientes = clientes_sql.listar_clientes()
    clientes_por_idcentral = {
        c["idcentral"]: (c["id"], c) for c in todos_clientes if c["idcentral"]
    }
    # Fallback pelo número (Código IdCentral) — evita criar ficha duplicada
    # quando o nome SSX_ do app difere do da planilha.
    clientes_por_codigo = {
        c["codigo_idcentral"]: (c["id"], c) for c in todos_clientes if c.get("codigo_idcentral")
    }

    itens = []
    sem_idcentral = []
    vistos = set()
    # Boleto/mínimo de TODAS as linhas (não só das que mudaram): o registro
    # mensal (financeiro_sql) é gravado para todos ao confirmar.
    financeiro = []
    linhas = [(aba, df, colunas, row) for aba, df, colunas in abas for _, row in df.iterrows()]
    for aba, df, colunas, row in linhas:
        primeira_coluna = df.columns[0] if len(df.columns) else None
        novo = _linha_planilha_para_dados(row, colunas)
        if not novo["idcentral"]:
            if novo["cliente"]:
                sem_idcentral.append(novo["cliente"])
            continue
        if novo["idcentral"] in vistos:
            continue  # já veio de outra linha/aba — fica a primeira (Onboarding tem prioridade)
        vistos.add(novo["idcentral"])

        linha_raw = {
            ("_chave_planilha" if col == primeira_coluna else col): str(valor)
            for col, valor in row.items()
        }
        financeiro.append({"idcentral": novo["idcentral"], "codigo_idcentral": novo["codigo_idcentral"],
                           "valores": financeiro_sql.valores_da_linha_planilha(linha_raw)})

        existente = clientes_por_idcentral.get(novo["idcentral"])
        if existente is None and novo["codigo_idcentral"]:
            existente = clientes_por_codigo.get(novo["codigo_idcentral"])
        if existente is None:
            mudancas = [
                {"campo": campo, "rotulo": rotulo, "de": "", "para": novo[campo]}
                for campo, rotulo in CAMPOS_SYNC_PLANILHA if novo[campo]
            ]
            if aba == "ongoing":
                mudancas.insert(0, {"campo": "estagio", "rotulo": "Fase de vida", "de": "", "para": "Ongoing"})
            if novo["marcos_concluidos"]:
                mudancas.append({"campo": "marcos_concluidos", "rotulo": "Marcos concluídos",
                                 "de": "", "para": _rotulo_marcos(novo["marcos_concluidos"])})
            itens.append({
                "idcentral": novo["idcentral"], "cliente": novo["cliente"], "cliente_id": None, "aba": aba,
                "acao": "criar", "mudancas": mudancas, "novo": novo, "linha_raw": linha_raw,
            })
            continue

        cliente_id, dados_atuais = existente
        if aba == "ongoing" and dados_atuais.get("estagio") != "ongoing":
            continue  # aba ongoing só atualiza quem já está em Ongoing no app
        mudancas = []
        for campo, rotulo in CAMPOS_SYNC_PLANILHA:
            if campo in novo["_ausentes"]:
                continue  # coluna não existe nesta aba — não mexe
            valor_novo = novo[campo]
            if campo == "momento" and not valor_novo:
                continue  # rótulo não reconhecido na planilha - não mexe no que já tá no app
            valor_atual = dados_atuais.get(campo, 0.0 if campo == "valor_contrato" else "")
            if campo == "valor_contrato" and not valor_novo and valor_atual:
                # Planilha zerada/vazia não apaga valor já cadastrado no app
                # (2026-12-01: vários "R$ 0,00" com boletos preenchidos).
                novo["_ausentes"].add("valor_contrato")
                continue
            if campo == "valor_contrato":
                diferente = round(float(valor_atual or 0), 2) != round(float(valor_novo or 0), 2)
            else:
                diferente = str(valor_atual or "").strip() != str(valor_novo or "").strip()
            if diferente:
                mudancas.append({"campo": campo, "rotulo": rotulo, "de": valor_atual, "para": valor_novo})

        marcos_novos = novo["marcos_concluidos"]
        marcos_atuais = dados_atuais.get("marcos_concluidos") or []
        if marcos_novos is not None and set(marcos_novos) != set(marcos_atuais):
            mudancas.append({"campo": "marcos_concluidos", "rotulo": "Marcos concluídos",
                             "de": _rotulo_marcos(marcos_atuais), "para": _rotulo_marcos(marcos_novos)})

        # Boletos e demais colunas só existem em dados_planilha (linha crua).
        # Antes, ela só era regravada se algum campo do cadastro mudasse —
        # boleto novo sozinho ficava velho no app.
        raw_atual = dados_atuais.get("dados_planilha") or {}
        boletos_mudados = [
            rotulo for col, rotulo in COLUNAS_PLANILHA_BOLETOS
            if str(raw_atual.get(col, "")).strip() != str(linha_raw.get(col, "")).strip()
        ]
        if boletos_mudados:
            mudancas.append({"campo": "boletos", "rotulo": "Boletos",
                             "de": "", "para": "Atualizado: " + ", ".join(boletos_mudados)})
        elif not mudancas and raw_atual != linha_raw:
            mudancas.append({"campo": "dados_planilha", "rotulo": "Indicadores da planilha",
                             "de": "", "para": "Atualizados"})

        if mudancas:
            itens.append({
                "idcentral": novo["idcentral"], "cliente": novo["cliente"], "cliente_id": cliente_id, "aba": aba,
                "acao": "atualizar", "mudancas": mudancas, "novo": novo, "linha_raw": linha_raw,
            })

    return {
        "itens": itens,
        "financeiro": financeiro,
        "sem_idcentral": sem_idcentral,
        "total_linhas": int(sum(len(df) for _, df, _ in abas)),
        "resumo": {
            "criar": sum(1 for i in itens if i["acao"] == "criar"),
            "atualizar": sum(1 for i in itens if i["acao"] == "atualizar"),
            "sem_idcentral": len(sem_idcentral),
        },
    }


@bp.route("/api/clientes/sync-planilha/preview", methods=["GET"])
def preview_sync_planilha():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem sincronizar com a planilha."), 403
    try:
        relatorio = _montar_relatorio_sync_planilha()
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Não foi possível acessar a planilha: {e}"), 502
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao processar a planilha: {e}"), 400

    sync_id = uuid.uuid4().hex
    with SYNC_PLANILHA_LOCK:
        SYNC_PLANILHA_CACHE[sync_id] = relatorio["itens"]
        SYNC_PLANILHA_FINANCEIRO[sync_id] = relatorio["financeiro"]

    return jsonify(
        ok=True,
        sync_id=sync_id,
        itens=[
            {k: v for k, v in item.items() if k not in ("novo", "linha_raw")}
            for item in relatorio["itens"]
        ],
        sem_idcentral=relatorio["sem_idcentral"],
        total_linhas=relatorio["total_linhas"],
        resumo=relatorio["resumo"],
    )


@bp.route("/api/clientes/sync-planilha/aplicar", methods=["POST"])
def aplicar_sync_planilha():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem sincronizar com a planilha."), 403
    body = request.get_json(force=True) or {}
    with SYNC_PLANILHA_LOCK:
        itens = SYNC_PLANILHA_CACHE.pop(body.get("sync_id"), None)
        financeiro = SYNC_PLANILHA_FINANCEIRO.pop(body.get("sync_id"), [])
    if itens is None:
        return jsonify(ok=False, error="Prévia não encontrada ou expirada — busque de novo."), 400

    criados, atualizados, ignorados = _aplicar_itens_sync_planilha(itens)
    clientes_da_planilha = _registrar_financeiro_do_sync(financeiro)
    # Health Score de todos da planilha (mínimo, marcos e cadastro podem ter
    # mudado), DEPOIS do registro financeiro do mês. Em segundo plano: com
    # centenas de clientes passaria do tempo limite da requisição.
    health_sql.recalcular_em_segundo_plano(clientes_da_planilha)
    return jsonify(ok=True, criados=criados, atualizados=atualizados, ignorados=ignorados)


def _registrar_financeiro_do_sync(linhas):
    """Mês corrente de boleto/mínimo de cada cliente da planilha (os recém-
    criados inclusive). Cliente achado pelo IdCentral ou pelo Código. -> ids
    dos clientes da planilha encontrados no cadastro."""
    clientes = clientes_sql.listar_clientes()
    por_idcentral = {c["idcentral"]: c["id"] for c in clientes if c["idcentral"]}
    por_codigo = {c["codigo_idcentral"]: c["id"] for c in clientes if c.get("codigo_idcentral")}
    valores = {}
    for linha in linhas:
        cliente_id = por_idcentral.get(linha["idcentral"]) or por_codigo.get(linha["codigo_idcentral"])
        if cliente_id:
            valores[cliente_id] = linha["valores"]
    financeiro_sql.registrar_financeiro_em_lote([(cid, *v) for cid, v in valores.items()])
    return list(valores)


def _aplicar_itens_sync_planilha(itens):
    existentes = clientes_sql.idcentrals_existentes()
    campos_chaves = [c for c, _ in CAMPOS_SYNC_PLANILHA]
    criados, atualizados = 0, 0
    ignorados = []

    for item in itens:
        novo = item["novo"]
        if item["acao"] == "criar":
            if novo["idcentral"] in existentes:
                ignorados.append({"idcentral": novo["idcentral"], "cliente": novo["cliente"],
                                   "motivo": "Já existe um cliente com esse IdCentral (criado nesse meio tempo)."})
                continue
            dados = _dados_cliente(novo)
            if dados is None:
                ignorados.append({"idcentral": novo["idcentral"], "cliente": novo["cliente"],
                                   "motivo": "IdCentral inválido."})
                continue
            dados["dados_planilha"] = item["linha_raw"]
            if item.get("aba") == "ongoing":
                # Cliente antigo, entra direto em Ongoing: sem trilha de
                # implantação, já implantado (sem data — não é implantação
                # nova), fase de entrada Ongoing (fora das métricas de
                # implantação/onboarding).
                dados.update({
                    "estagio": "ongoing", "tem_implantacao": False, "fase_entrada": "ongoing",
                    "implantado": True, "implantado_em": "",
                    "implantado_por": "Sincronizar Planilha (aba ongoing)",
                })
            if novo.get("marcos_concluidos"):
                dados.update(_campos_marcos_da_planilha({}, novo["marcos_concluidos"]))
            try:
                clientes_sql.criar_cliente(dados)
            except clientes_sql.IdCentralEmUsoError:
                ignorados.append({"idcentral": novo["idcentral"], "cliente": novo["cliente"],
                                   "motivo": "Já existe um cliente com esse IdCentral (criado nesse meio tempo)."})
                continue
            existentes.add(novo["idcentral"])
            criados += 1
        else:
            campos = {c: novo[c] for c in campos_chaves
                      if c not in novo["_ausentes"] and not (c == "momento" and not novo[c])}
            campos["dados_planilha"] = item["linha_raw"]
            mudou_marcos = any(m["campo"] == "marcos_concluidos" for m in item["mudancas"])
            if mudou_marcos:
                atual = clientes_sql.buscar_cliente_por_id(item["cliente_id"]) or {}
                campos.update(_campos_marcos_da_planilha(atual, novo["marcos_concluidos"]))
            if clientes_sql.atualizar_cliente(item["cliente_id"], campos) is None:
                ignorados.append({"idcentral": novo["idcentral"], "cliente": novo["cliente"],
                                   "motivo": "Cliente foi removido nesse meio tempo."})
                continue
            auditoria.registrar_trocas_responsavel(
                cliente_id=item["cliente_id"], idcentral=novo["idcentral"], cliente_nome=novo["cliente"],
                trocas=[(m["campo"], m.get("de"), m.get("para")) for m in item["mudancas"]
                        if m["campo"] in auditoria.CAMPOS_RESPONSAVEL and m["campo"] in campos],
                origem="planilha")
            if mudou_marcos:
                # Marco reaberto pela planilha tira o "Marco N concluído" da
                # Timeline (igual ao checklist). Conclusão pela planilha não
                # cria evento — num sync em massa encheria a Timeline com a
                # data de hoje.
                if _sincronizar_eventos_marcos(item["cliente_id"], campos["marcos_concluidos"],
                                               campos["etapa"] == "concluido"):
                    cliente_eventos_sql.recalcular_ultima_acao(item["cliente_id"])
            atualizados += 1

    return criados, atualizados, ignorados


@bp.route("/api/list/<tipo>")
def listar(tipo):
    idcentral_solicitado = request.args.get("idcentral") or None
    token, erro_resp, status = _token_para(idcentral_solicitado)
    if erro_resp:
        return erro_resp, status
    config = LISTAGENS.get(tipo)
    if not config:
        return jsonify(ok=False, error="Listagem desconhecida."), 404
    try:
        data = requisicao_padrao(config["endpoint"], config["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha na consulta: {e}"), 400
    rows = [[item.get(c) for c in config["campos"]] for item in (data or [])]
    return jsonify(ok=True, headers=config["headers"], rows=rows)


# Exportação genérica: recebe o headers/rows já carregado em tela (qualquer uma
# das Consultas/Listagens) e devolve como planilha, sem precisar consultar a SSX de novo.
@bp.route("/api/exportar-excel", methods=["POST"])
def exportar_excel():
    data = request.get_json(force=True) or {}
    headers = data.get("headers") or []
    rows = data.get("rows") or []
    nome = "".join(c for c in str(data.get("nome") or "") if c.isalnum() or c in "_-") or "exportacao"

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(headers)
    for row in rows:
        ws.append(row)

    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)

    return Response(
        buffer.getvalue(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{nome}.xlsx"'},
    )


@bp.route("/api/import/params/<tipo>")
def import_params(tipo):
    config = PARAMS.get(tipo)
    if not config:
        return jsonify(ok=False, error="Tipo desconhecido."), 404
    labels = LABELS.get(tipo, {})
    campos = [{"nome": c, "rotulo": labels.get(c, c)} for c in config["campos"]]
    return jsonify(ok=True, titulo=config["titulo"], campos=campos)


@bp.route("/api/import/upload", methods=["POST"])
@requer_operador
def import_upload():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    arquivo = request.files["arquivo"]
    try:
        df = pd.read_excel(arquivo, dtype=str)
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao ler Excel: {e}"), 400
    file_id = uuid.uuid4().hex
    with UPLOADS_LOCK:
        UPLOADS[file_id] = df
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


# Importação roda em thread separada, pelo mesmo motivo do envio de comando em
# massa: uma importação grande facilmente passa dos ~30s que o Render/gunicorn
# tolera num único request parado, cortando a importação no meio.
IMPORT_JOBS = {}
IMPORT_JOBS_LOCK = threading.Lock()


def _executar_import(job_id, tipo_config, mapping, df, endpoint, token):
    sucessos = erros = 0
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    for pos, (index, row) in enumerate(df.iterrows()):
        payload = montar_payload(tipo_config, mapping, row)
        try:
            resp = requests.post(f"{BASE_URL}{endpoint}", json=payload, headers=headers, timeout=20)
            if resp.status_code in (200, 201):
                sucessos += 1
            else:
                erros += 1
                with IMPORT_JOBS_LOCK:
                    IMPORT_JOBS[job_id]["logs"].append(f"Erro linha {pos + 1}: {resp.text}")
        except requests.exceptions.RequestException as e:
            erros += 1
            with IMPORT_JOBS_LOCK:
                IMPORT_JOBS[job_id]["logs"].append(f"Erro linha {pos + 1}: {e}")

        with IMPORT_JOBS_LOCK:
            job = IMPORT_JOBS[job_id]
            job["atual"] = pos + 1
            job["sucessos"] = sucessos
            job["erros"] = erros

    with IMPORT_JOBS_LOCK:
        IMPORT_JOBS[job_id]["status"] = "concluido"
        IMPORT_JOBS[job_id]["planilha"] = None


@bp.route("/api/import/run", methods=["POST"])
@requer_operador
def import_run():
    body = request.get_json(force=True) or {}
    token, erro_resp, status = _token_para(body.get("idcentral"))
    if erro_resp:
        return erro_resp, status

    tipo = body.get("tipo")
    file_id = body.get("file_id")
    mapping = body.get("mapping") or {}

    tipo_config = PARAMS.get(tipo)
    if not tipo_config:
        return jsonify(ok=False, error="Tipo desconhecido."), 404
    if not mapping:
        return jsonify(ok=False, error="Mapeie ao menos uma coluna."), 400

    with UPLOADS_LOCK:
        df = UPLOADS.pop(file_id, None)
    if df is None:
        return jsonify(ok=False, error="Arquivo não encontrado. Envie novamente."), 400

    endpoint = tipo_config["endpoint"]
    total = len(df)

    job_id = uuid.uuid4().hex
    with IMPORT_JOBS_LOCK:
        IMPORT_JOBS[job_id] = {
            "status": "rodando", "atual": 0, "total": total,
            "sucessos": 0, "erros": 0, "logs": [], "planilha": None,
        }

    threading.Thread(
        target=_executar_import,
        args=(job_id, tipo_config, mapping, df, endpoint, token),
        daemon=True,
    ).start()

    return jsonify(ok=True, job_id=job_id, total=total)


@bp.route("/api/import/run/status/<job_id>")
def import_run_status(job_id):
    with IMPORT_JOBS_LOCK:
        job = IMPORT_JOBS.get(job_id)
        if not job:
            return jsonify(ok=False, error="Job não encontrado."), 404
        resultado = dict(job)
    return jsonify(ok=True, **resultado)


# --- VALIDADOR DE PLANILHA DE IMPORTAÇÃO ---
# Confere a planilha contra as regras documentadas de cada tipo de importação
# da SSX (validador_importacao/) ANTES de importar de verdade — não chama a
# API da SSX, só lê o arquivo enviado, por isso roda síncrono (sem thread/job
# como a Área de Importação, que precisa fazer 1 request por linha na SSX).
VALIDADOR_UPLOADS = {}
VALIDADOR_UPLOADS_LOCK = threading.Lock()


@bp.route("/api/validador/tipos")
def validador_tipos():
    tipos = [{"chave": chave, "titulo": tipo.titulo} for chave, tipo in validador_importacao.TIPOS.items()]
    return jsonify(ok=True, tipos=tipos)


@bp.route("/api/validador/campos/<tipo>")
def validador_campos(tipo):
    try:
        tipo_spec = validador_importacao.obter_tipo(tipo)
    except KeyError:
        return jsonify(ok=False, error="Tipo desconhecido."), 404
    campos = []
    for campo in tipo_spec.campos:
        obrigatorio = "condicional" if callable(campo.obrigatorio) else bool(campo.obrigatorio)
        campos.append({"chave": campo.chave, "rotulo": campo.rotulo, "obrigatorio": obrigatorio})
    return jsonify(ok=True, titulo=tipo_spec.titulo, campos=campos)


@bp.route("/api/validador/upload", methods=["POST"])
def validador_upload():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    arquivo = request.files["arquivo"]
    try:
        df = _ler_planilha_validador(arquivo)
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao ler o arquivo: {e}"), 400
    file_id = uuid.uuid4().hex
    with VALIDADOR_UPLOADS_LOCK:
        VALIDADOR_UPLOADS[file_id] = df
    return jsonify(ok=True, file_id=file_id, colunas=list(df.columns), total_linhas=len(df))


@bp.route("/api/validador/rodar", methods=["POST"])
def validador_rodar():
    body = request.get_json(force=True) or {}
    tipo = body.get("tipo")
    file_id = body.get("file_id")

    try:
        tipo_spec = validador_importacao.obter_tipo(tipo)
    except KeyError:
        return jsonify(ok=False, error="Tipo desconhecido."), 404

    with VALIDADOR_UPLOADS_LOCK:
        df = VALIDADOR_UPLOADS.get(file_id)
    if df is None:
        return jsonify(ok=False, error="Arquivo não encontrado. Envie novamente."), 400

    # A importação da SSX é posicional: a planilha precisa ter as colunas na
    # MESMA ordem do layout oficial (mesmo os campos não obrigatórios têm que
    # ocupar sua posição). Por isso o campo N da planilha vira o campo N do
    # tipo — não tem mapeamento por nome de coluna.
    campos = tipo_spec.campos
    if len(df.columns) != len(campos):
        return jsonify(
            ok=False,
            error=(
                f"A planilha tem {len(df.columns)} coluna(s), mas o layout de {tipo_spec.titulo} "
                f"tem {len(campos)} — confira se todas as posições (mesmo as não obrigatórias) "
                "estão presentes, na ordem oficial do manual da SSX."
            ),
        ), 400

    colunas = list(df.columns)
    linhas = (
        {campo.chave: row[colunas[i]] for i, campo in enumerate(campos)}
        for _, row in df.iterrows()
    )
    erros = validador_importacao.validar_planilha(tipo_spec, linhas)

    por_categoria = {}
    linhas_com_erro = set()
    for erro in erros:
        por_categoria[erro.categoria] = por_categoria.get(erro.categoria, 0) + 1
        linhas_com_erro.add(erro.linha)

    return jsonify(
        ok=True,
        total_linhas=len(df),
        total_erros=len(erros),
        linhas_com_erro=len(linhas_com_erro),
        por_categoria=por_categoria,
        erros=[{"linha": e.linha, "campo": e.campo, "categoria": e.categoria, "mensagem": e.mensagem} for e in erros],
    )


# --- ATALHOS (OPERAÇÕES EM MASSA, Central de Importação SSX) ---
# Só a etapa de listagem/seleção da Exclusão em massa por enquanto (ver
# pedido original) — reaproveita LISTAGENS/_token_para/requisicao_padrao já
# usados pelos Conversores. Confirmado no Swagger (Delete de cada tipo): só
# dá pra excluir um registro que já tem o campo abaixo preenchido —
# "campo_codigo" é exatamente o que os endpoints Client/Delete,
# Vehicle/Delete, Tracker/Delete e SimCard/Delete pedem (SimCard usa o
# próprio ICCID, não tem um "código de integração" separado). "area" fica
# de fora de propósito: não existe Geography/List no Swagger (só
# Insert/Update/Delete/ListCategories/ListGroups), então não tem como listar
# área nenhuma pra montar o checklist.
ATALHOS_TIPOS = {
    "cliente": {"titulo": "Clientes", "listagem": "clientes", "campo_codigo": "ClientIntegrationCode", "campo_nome": "TradingName", "endpoint_delete": "/Administration/Client/Delete"},
    "veiculo": {"titulo": "Veículos", "listagem": "veiculos", "campo_codigo": "VehicleIntegrationCode", "campo_nome": "Identification", "campo_cliente": "ClientTradingName", "campo_id_rastreador": "IdTracker", "endpoint_delete": "/Administration/Vehicle/Delete"},
    "rastreador": {"titulo": "Rastreadores", "listagem": "rastreadores", "campo_codigo": "TrackerIntegrationCode", "campo_nome": "IdTracker", "endpoint_delete": "/Administration/Tracker/Delete"},
    "simcard": {"titulo": "SIM Cards", "listagem": "simcards", "campo_codigo": "ICCID", "campo_nome": "ICCID", "endpoint_delete": "/Administration/SimCard/Delete"},
}


@bp.route("/api/atalhos/listar/<tipo>", methods=["POST"])
def atalhos_listar(tipo):
    if tipo == "area":
        return jsonify(ok=False, error="Não é possível listar Áreas — a SSX não tem endpoint de consulta (List) pra esse cadastro, só Insert/Update/Delete."), 400
    config = ATALHOS_TIPOS.get(tipo)
    if not config:
        return jsonify(ok=False, error="Tipo desconhecido."), 400

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    listagem = LISTAGENS[config["listagem"]]
    try:
        registros_ssx = requisicao_padrao(listagem["endpoint"], listagem["payload"], token)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar a SSX: {e}"), 400

    registros = []
    for r in registros_ssx or []:
        codigo = str(r.get(config["campo_codigo"]) or "").strip()
        nome = str(r.get(config["campo_nome"]) or "").strip() or "(sem nome)"
        registro = {"codigo": codigo, "nome": nome, "elegivel": bool(codigo)}
        if config.get("campo_cliente"):
            registro["cliente"] = str(r.get(config["campo_cliente"]) or "").strip()
        if config.get("campo_id_rastreador"):
            registro["id_rastreador"] = str(r.get(config["campo_id_rastreador"]) or "").strip()
        registros.append(registro)

    return jsonify(ok=True, titulo=config["titulo"], total=len(registros), registros=registros)


# Exclusão de verdade: mesmo padrão de job/thread/polling de
# _executar_deletar_veiculos (Área de Importação) — generalizado pros 4
# tipos via ATALHOS_TIPOS["endpoint_delete"], e usando a sessão avulsa desta
# tela (_token_para(None), mesma dos outros endpoints de /api/atalhos/*) em
# vez do idcentral multi-cliente do deletar-veiculos antigo. O corpo de
# cada chamada Delete é o CÓDIGO em si (string crua), não um objeto — assim
# que o Swagger documenta Client/Delete, Vehicle/Delete, Tracker/Delete e
# SimCard/Delete. Uma linha que falha é registrada e não trava as demais.
ATALHOS_EXCLUSAO_JOBS = {}
ATALHOS_EXCLUSAO_JOBS_LOCK = threading.Lock()


def _executar_atalhos_exclusao(job_id, endpoint_delete, codigos, token):
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    sucessos = erros = 0
    for i, codigo in enumerate(codigos):
        try:
            r = requests.post(f"{BASE_URL}{endpoint_delete}", json=codigo, headers=headers, timeout=20)
            if r.status_code in (200, 201):
                sucessos += 1
                mensagem = f"{i + 1}/{len(codigos)}: código {codigo} excluído."
            else:
                erros += 1
                mensagem = f"Erro {i + 1}/{len(codigos)} (código {codigo}): HTTP {r.status_code} — {r.text[:200]}"
        except requests.exceptions.RequestException as e:
            erros += 1
            mensagem = f"Erro {i + 1}/{len(codigos)} (código {codigo}): {e}"

        with ATALHOS_EXCLUSAO_JOBS_LOCK:
            job = ATALHOS_EXCLUSAO_JOBS[job_id]
            job["logs"].append(mensagem)
            job["atual"] = i + 1
            job["sucessos"] = sucessos
            job["erros"] = erros

    with ATALHOS_EXCLUSAO_JOBS_LOCK:
        ATALHOS_EXCLUSAO_JOBS[job_id]["status"] = "concluido"


@bp.route("/api/atalhos/excluir/executar", methods=["POST"])
def atalhos_excluir_executar():
    body = request.get_json(force=True) or {}
    tipo = body.get("tipo")
    codigos = body.get("codigos") or []

    config = ATALHOS_TIPOS.get(tipo)
    if not config:
        return jsonify(ok=False, error="Tipo inválido para exclusão."), 400
    codigos = [str(c).strip() for c in codigos if str(c).strip()]
    if not codigos:
        return jsonify(ok=False, error="Nenhum código selecionado."), 400

    token, erro_resp, status = _token_para(None)
    if erro_resp:
        return erro_resp, status

    job_id = uuid.uuid4().hex
    with ATALHOS_EXCLUSAO_JOBS_LOCK:
        ATALHOS_EXCLUSAO_JOBS[job_id] = {
            "status": "rodando", "atual": 0, "total": len(codigos),
            "sucessos": 0, "erros": 0, "logs": [],
        }

    threading.Thread(
        target=_executar_atalhos_exclusao,
        args=(job_id, config["endpoint_delete"], codigos, token),
        daemon=True,
    ).start()

    return jsonify(ok=True, job_id=job_id, total=len(codigos))


@bp.route("/api/atalhos/excluir/status/<job_id>")
def atalhos_excluir_status(job_id):
    with ATALHOS_EXCLUSAO_JOBS_LOCK:
        job = ATALHOS_EXCLUSAO_JOBS.get(job_id)
        if not job:
            return jsonify(ok=False, error="Job não encontrado."), 404
        resultado = dict(job)
    return jsonify(ok=True, **resultado)


# --- ENVIO DE COMANDO (SMS Market) ---
# Portado do "Configurador de rastreadores V5.0" (tkinter). A lógica de geração
# de comando por modelo/comando e o fluxo de envio (único, livre, em massa)
# foram mantidos fiéis ao programa original, inclusive peculiaridades dele
# (ex.: alguns modelos retornam um texto diferente do exibido na tela original;
# aqui exibimos sempre o texto que é realmente enviado).
SMS_BASE_URL = "https://api.smsmarket.com.br/webservice-rest"

UPLOADS_MASSA = {}
UPLOADS_MASSA_LOCK = threading.Lock()


def _gerar_comando_sms_legado(modelo, comando, id_, apn, loginapn, porta, operadora):
    """Versão antiga (hardcoded), mantida só pra validar a migração dos 23
    modelos pro catálogo novo (ver MIGRACAO_CATALOGO_COMANDOS_LEGADO mais
    abaixo) — comparamos a saída dela com o template.format() novo pra
    garantir que a migração não mudou nenhum comando real por engano antes de
    considerar migrado. Não é mais chamada por nenhuma rota; pode ser apagada
    com segurança assim que a migração for conferida e confirmada."""

    if modelo == "E3/E3+":
        if comando == "REG000000#":
            return "REG000000#"
        if comando == "SMS1":
            return "SMS1"
        if comando == "IP/Porta1":
            return f"IP1#200.152.62.20#{porta}#"
        if comando == "IP/Porta2":
            return f"IP2#200.152.62.20#{porta}#"
        if comando == "SMS0":
            return "SMS0"

    if modelo == "F1/M1":
        if comando == "IP/Porta":
            return f"SERVER,0,200.152.62.20,{porta},0#"
        if comando == "APN":
            return f"APN,{apn},{loginapn},{loginapn}#"
        if comando == "Reset":
            return "#reiniciar,888888#"

    if modelo == "ITR-120/155":
        if comando == "IP/Porta":
            return f"SERVER,0,200.152.62.20,{porta},0#"
        if comando == "APN":
            return f"APN,{apn},{loginapn},{loginapn}#"
        if comando == "Reset":
            return "RESET#"

    if modelo == "JC181":
        if comando == "COREKITSW,0":
            return "COREKITSW,0"
        if comando == "APN":
            return f"APN,{apn},{loginapn},{loginapn}"
        if comando == "URLTYPE,2":
            return "URLTYPE,2"
        if comando == "SERVER":
            return "SERVER,0,200.152.62.22,21122"

    if modelo == "JC450":
        if comando == "URLTYPE,2":
            return "URLTYPE,2"
        if comando == "APN":
            return f"APN,jimi,{apn},,,,,,{loginapn},,{loginapn},,,,,IP,IP,"
        if comando == "SERVER":
            return "SERVER,jimi.systemsatx.com.br,21122,NA,NA,NA,NA"
        if comando == "LOCATEREP":
            return "LOCATEREP,60"
        if comando == "SHUTDOWNTIME":
            return "SHUTDOWNTIME,120"
        if comando == "WAKEMODE":
            return "WAKEMODE,103"

    if modelo in ("VL01/02/03", "LV12", "N4", "J16"):
        if comando == "IP/Porta":
            return f"SERVER,0,200.152.62.20,{porta},0#"
        if comando == "APN":
            return f"APN,{apn},{loginapn},{loginapn}#"
        if comando == "Reset":
            return "RESET#"

    if modelo == "NT20":
        if comando == "IP/Porta":
            return f"SERVER,8520,200.152.62.20,{porta},0#"
        if comando == "APN":
            return f"APN,{apn},{loginapn},{loginapn}#"
        if comando == "Reset":
            return "RESET#"

    if modelo in ("ST40XX", "ST80XX"):
        if comando == "IP/Porta":
            return f"PRG;{id_};10;05#200.152.62.20;06#{porta};08#200.152.62.20;09#{porta}"
        if comando == "APN":
            return f"PRG;{apn};10;00#01;01#{apn};02#{loginapn};03#{loginapn}"
        if comando == "Rede zip":
            return f"PRG;{apn};10;00#01;01#{apn};02#{loginapn};03#{loginapn}"
        if comando == "IG Física":
            return f"PRG;{id_};17;00#01"
        if comando == "Reset":
            return f"CMD;{id_};03;03"

    if modelo == "ST3XX":
        if comando == "IP/Porta":
            if operadora == "Outras":
                return f"ST300NTW;{id_};02;1;{apn};{loginapn};{loginapn};200.152.62.20;{porta};200.152.62.20;{porta};;"
            return f"ST300NTW;{id_};02;0;{apn};{loginapn};{loginapn};200.152.62.20;{porta};200.152.62.20;{porta};;"
        if comando == "Rede zip":
            return f"ST300NTW;{id_};02;1;{apn};{loginapn};{loginapn};200.152.62.20;{porta};200.152.62.20;{porta};;"
        if comando == "Reset":
            return f"ST300CMD;{id_};02;Reboot"

    if modelo == "TK311":
        if comando == "IP/Porta":
            return f"adminip123456 200.152.62.20 {porta}"
        if comando == "Reset":
            return "reset123456"

    if modelo == "JC400AD":
        if comando == "COREKITSW":
            return "COREKITSW,0"
        if comando == "APN":
            return f"APN,SYSTEMSAT,{apn},,,,,,{loginapn},,{loginapn},,,,,IPv4,IPv4,,"
        if comando == "SERVER":
            return "SERVER#1#jimi.systemsatx.com.br#21100"
        if comando == "RSERVICE":
            return "RSERVICE,jimi.systemsatx.com.br:1936/live"
        if comando == "UPLOAD":
            return "UPLOAD,http://jimi.systemsatx.com.br:23010/upload"
        if comando == "FILELIST":
            return "FILELIST,https://jimiapi.systemsatx.com.br/fileList"
        if comando == "Reset":
            return "Reboot"

    if modelo in ("GTK LW", "TR05"):
        if comando == "IP/Porta":
            return f"SERVER,8888,200.152.62.20,{porta}#"
        if comando == "APN":
            return f"APN,{apn},{loginapn},{loginapn}#"
        if comando == "Reset":
            return "RESET#"

    return None


def _consultar_saldo_sms(usuario, senha):
    r = requests.get(f"{SMS_BASE_URL}/balance", params={"user": usuario, "password": senha}, timeout=15)
    r.raise_for_status()
    return r.json().get("balance_2")


def _enviar_sms(numero, conteudo, campaign_id, auth=None):
    # auth explícito é usado pela thread de envio em massa, que roda fora do
    # contexto de requisição e por isso não tem acesso à `session`.
    auth = auth or session.get("sms_auth")
    if not auth:
        return None, "Autentique-se na SMS Market primeiro."
    headers = {"Authorization": f"Basic {auth}"}
    payload = {"number": numero, "content": conteudo, "type": "0", "campaign_id": campaign_id}
    try:
        r = requests.post(f"{SMS_BASE_URL}/send-single.php", data=payload, headers=headers, timeout=20)
        data = r.json()
        return data.get("responseDescription"), None
    except requests.exceptions.RequestException as e:
        return None, str(e)
    except ValueError:
        return None, "Resposta inválida da SMS Market."


@bp.route("/api/comando/autenticar", methods=["POST"])
@requer_operador
def comando_autenticar():
    data = request.get_json(force=True) or {}
    usuario = str(data.get("usuario", "")).strip()
    senha = str(data.get("senha", ""))
    if not usuario or not senha:
        return jsonify(ok=False, error="Informe usuário e senha."), 400
    try:
        saldo = _consultar_saldo_sms(usuario, senha)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar saldo: {e}"), 400
    if saldo is None or saldo == "None":
        return jsonify(ok=False, error="Usuário ou senha inválido."), 400
    session["sms_usuario"] = usuario
    session["sms_senha"] = senha
    session["sms_auth"] = base64.b64encode(f"{usuario}:{senha}".encode()).decode()
    return jsonify(ok=True, saldo=saldo)


@bp.route("/api/comando/saldo")
def comando_saldo():
    usuario, senha = session.get("sms_usuario"), session.get("sms_senha")
    if not usuario or not senha:
        return jsonify(ok=False, error="Autentique-se na SMS Market primeiro."), 401
    try:
        saldo = _consultar_saldo_sms(usuario, senha)
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Falha ao consultar saldo: {e}"), 400
    return jsonify(ok=True, saldo=saldo)


@bp.route("/api/comando/gerar", methods=["POST"])
@requer_operador
def comando_gerar():
    data = request.get_json(force=True) or {}
    modelo_comando_id = str(data.get("modeloComandoId", "")).strip()
    doc = db.collection(MODELOS_COMANDO_COLLECTION).document(modelo_comando_id).get()
    if not doc.exists:
        return jsonify(ok=False, error="Comando não encontrado no catálogo."), 404
    template = (doc.to_dict() or {}).get("template", "")
    texto = preencher_template_comando(template, data.get("valores") or {})
    if texto is None:
        return jsonify(ok=False, error="Falha ao montar o comando — confira o template cadastrado."), 400
    return jsonify(ok=True, texto=texto)


@bp.route("/api/comando/enviar", methods=["POST"])
@requer_operador
def comando_enviar():
    if not session.get("sms_auth"):
        return jsonify(ok=False, error="Autentique-se na SMS Market primeiro."), 401
    data = request.get_json(force=True) or {}
    numero = str(data.get("numero", "")).strip()
    conteudo = str(data.get("conteudo", ""))
    campaign_id = str(data.get("campaign_id", "Envio de comando"))
    if not numero or not conteudo:
        return jsonify(ok=False, error="Informe número e conteúdo."), 400

    resposta, erro = _enviar_sms(numero, conteudo, campaign_id)
    if erro:
        return jsonify(ok=False, error=erro), 400

    saldo = None
    usuario, senha = session.get("sms_usuario"), session.get("sms_senha")
    if usuario and senha:
        try:
            saldo = _consultar_saldo_sms(usuario, senha)
        except requests.exceptions.RequestException:
            pass
    return jsonify(ok=True, resposta=resposta, saldo=saldo)


@bp.route("/api/comando/upload-massa", methods=["POST"])
@requer_operador
def comando_upload_massa():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    conteudo = request.files["arquivo"].read()
    try:
        wb = openpyxl.load_workbook(io.BytesIO(conteudo))
        # max_row inclui a linha 1 (cabeçalho), que também é enviada como SMS
        # (comportamento original preservado) — refletimos o total real de envios.
        total_linhas = max(wb.active.max_row, 0)
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao ler Excel: {e}"), 400
    file_id = uuid.uuid4().hex
    with UPLOADS_MASSA_LOCK:
        UPLOADS_MASSA[file_id] = conteudo
    return jsonify(ok=True, file_id=file_id, total_linhas=total_linhas)


# Envio em massa roda em thread separada (não presa a um único request HTTP),
# porque o Render/gunicorn mata requisições longas paradas (timeout padrão de
# 30s) — com muitas linhas e intervalo entre SMS's isso facilmente estoura.
# A tela consulta o andamento via polling em /status/<job_id>.
COMANDO_JOBS = {}
COMANDO_JOBS_LOCK = threading.Lock()


def _executar_envio_massa(job_id, coluna1, coluna2, coluna3, intervalo, auth, usuario, senha):
    sucessos = erros = 0
    linha = 1
    total = max(len(coluna1), 1)
    valor_coluna1 = coluna1[1] if len(coluna1) > 1 else "None"

    while valor_coluna1 != "None":
        valor_coluna1 = coluna1[linha - 1] if linha <= len(coluna1) else None
        valor_coluna2 = coluna2[linha - 1] if linha <= len(coluna2) else None
        valor_coluna3 = coluna3[linha - 1] if linha <= len(coluna3) else None

        if valor_coluna1 is None and valor_coluna2 is None:
            break

        resposta, erro = _enviar_sms(valor_coluna2, valor_coluna1, valor_coluna3, auth=auth)
        with COMANDO_JOBS_LOCK:
            job = COMANDO_JOBS[job_id]
            if erro:
                erros += 1
                job["logs"].append(f"Erro linha {linha}: {erro}")
            else:
                sucessos += 1
                job["logs"].append(f"Linha {linha}: {resposta}")
            job["atual"] = linha
            job["sucessos"] = sucessos
            job["erros"] = erros

        time.sleep(intervalo)
        linha += 1

    saldo = None
    if usuario and senha:
        try:
            saldo = _consultar_saldo_sms(usuario, senha)
        except requests.exceptions.RequestException:
            pass

    with COMANDO_JOBS_LOCK:
        COMANDO_JOBS[job_id]["status"] = "concluido"
        COMANDO_JOBS[job_id]["saldo"] = saldo


@bp.route("/api/comando/enviar-massa", methods=["POST"])
@requer_operador
def comando_enviar_massa():
    auth = session.get("sms_auth")
    if not auth:
        return jsonify(ok=False, error="Autentique-se na SMS Market primeiro."), 401
    usuario, senha = session.get("sms_usuario"), session.get("sms_senha")

    body = request.get_json(force=True) or {}
    file_id = body.get("file_id")
    intervalo = _para_int(body.get("intervalo"))

    with UPLOADS_MASSA_LOCK:
        conteudo = UPLOADS_MASSA.pop(file_id, None)
    if conteudo is None:
        return jsonify(ok=False, error="Arquivo não encontrado. Envie novamente."), 400

    wb = openpyxl.load_workbook(io.BytesIO(conteudo))
    sheet = wb.active
    coluna1 = [str(cell.value) for cell in sheet["A"]]
    coluna2 = [str(cell.value) for cell in sheet["B"]]
    coluna3 = [str(cell.value) for cell in sheet["C"]]
    total = max(len(coluna1), 1)

    job_id = uuid.uuid4().hex
    with COMANDO_JOBS_LOCK:
        COMANDO_JOBS[job_id] = {
            "status": "rodando", "atual": 0, "total": total,
            "sucessos": 0, "erros": 0, "logs": [], "saldo": None,
        }

    threading.Thread(
        target=_executar_envio_massa,
        args=(job_id, coluna1, coluna2, coluna3, intervalo, auth, usuario, senha),
        daemon=True,
    ).start()

    return jsonify(ok=True, job_id=job_id, total=total)


@bp.route("/api/comando/enviar-massa/status/<job_id>")
def comando_enviar_massa_status(job_id):
    with COMANDO_JOBS_LOCK:
        job = COMANDO_JOBS.get(job_id)
        if not job:
            return jsonify(ok=False, error="Job não encontrado."), 404
        resultado = dict(job)
    return jsonify(ok=True, **resultado)


# --- DELETAR VEÍCULOS EM MASSA (Área de Importação) ---
# Planilha de entrada: uma única coluna (A) com o Código de integração do
# veículo em cada linha. Mesmo padrão de job/thread/polling do envio de
# comando em massa — uma linha que falha é registrada e não trava as demais.
DELETAR_VEICULOS_UPLOADS = {}
DELETAR_VEICULOS_UPLOADS_LOCK = threading.Lock()
DELETAR_VEICULOS_JOBS = {}
DELETAR_VEICULOS_JOBS_LOCK = threading.Lock()


@bp.route("/api/deletar-veiculos/upload", methods=["POST"])
@requer_operador
def deletar_veiculos_upload():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    conteudo = request.files["arquivo"].read()
    try:
        wb = openpyxl.load_workbook(io.BytesIO(conteudo))
        sheet = wb.active
        # Primeira linha é cabeçalho (mesma convenção das outras importações do app).
        codigos = [
            str(cell.value).strip()
            for cell in list(sheet["A"])[1:]
            if cell.value is not None and str(cell.value).strip()
        ]
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao ler Excel: {e}"), 400
    if not codigos:
        return jsonify(ok=False, error="Nenhum código de integração encontrado na coluna A (a partir da linha 2)."), 400
    file_id = uuid.uuid4().hex
    with DELETAR_VEICULOS_UPLOADS_LOCK:
        DELETAR_VEICULOS_UPLOADS[file_id] = codigos
    return jsonify(ok=True, file_id=file_id, total_linhas=len(codigos))


def _executar_deletar_veiculos(job_id, codigos, token):
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    sucessos = erros = 0
    for i, codigo in enumerate(codigos):
        try:
            r = requests.post(
                f"{BASE_URL}/Administration/Vehicle/Delete",
                json=codigo,
                headers=headers,
                timeout=20,
            )
            if r.status_code in (200, 201):
                sucessos += 1
                mensagem = f"Linha {i + 1}: código {codigo} excluído."
            else:
                erros += 1
                mensagem = f"Erro linha {i + 1} (código {codigo}): HTTP {r.status_code} — {r.text[:200]}"
        except requests.exceptions.RequestException as e:
            erros += 1
            mensagem = f"Erro linha {i + 1} (código {codigo}): {e}"

        with DELETAR_VEICULOS_JOBS_LOCK:
            job = DELETAR_VEICULOS_JOBS[job_id]
            job["logs"].append(mensagem)
            job["atual"] = i + 1
            job["sucessos"] = sucessos
            job["erros"] = erros

    with DELETAR_VEICULOS_JOBS_LOCK:
        DELETAR_VEICULOS_JOBS[job_id]["status"] = "concluido"


@bp.route("/api/deletar-veiculos/executar", methods=["POST"])
@requer_operador
def deletar_veiculos_executar():
    body = request.get_json(force=True) or {}
    token, erro_resp, status = _token_para(body.get("idcentral"))
    if erro_resp:
        return erro_resp, status

    file_id = body.get("file_id")

    with DELETAR_VEICULOS_UPLOADS_LOCK:
        codigos = DELETAR_VEICULOS_UPLOADS.pop(file_id, None)
    if codigos is None:
        return jsonify(ok=False, error="Arquivo não encontrado. Envie novamente."), 400

    job_id = uuid.uuid4().hex
    with DELETAR_VEICULOS_JOBS_LOCK:
        DELETAR_VEICULOS_JOBS[job_id] = {
            "status": "rodando", "atual": 0, "total": len(codigos),
            "sucessos": 0, "erros": 0, "logs": [],
        }

    threading.Thread(
        target=_executar_deletar_veiculos,
        args=(job_id, codigos, token),
        daemon=True,
    ).start()

    return jsonify(ok=True, job_id=job_id, total=len(codigos))


@bp.route("/api/deletar-veiculos/status/<job_id>")
def deletar_veiculos_status(job_id):
    with DELETAR_VEICULOS_JOBS_LOCK:
        job = DELETAR_VEICULOS_JOBS.get(job_id)
        if not job:
            return jsonify(ok=False, error="Job não encontrado."), 404
        resultado = dict(job)
    return jsonify(ok=True, **resultado)


# --- ASSOCIAR RASTREADORES EM MASSA (Área de Importação) ---
# Planilha de entrada: coluna A = VehicleIntegrationCode, coluna B =
# TrackerIntegrationCode. "Number" (posição do rastreador no veículo) é
# sempre 1 nesse fluxo. Mesmo padrão de job/thread/polling dos outros dois.
ASSOCIAR_RASTREADORES_UPLOADS = {}
ASSOCIAR_RASTREADORES_UPLOADS_LOCK = threading.Lock()
ASSOCIAR_RASTREADORES_JOBS = {}
ASSOCIAR_RASTREADORES_JOBS_LOCK = threading.Lock()


@bp.route("/api/associar-rastreadores/upload", methods=["POST"])
@requer_operador
def associar_rastreadores_upload():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    conteudo = request.files["arquivo"].read()
    try:
        wb = openpyxl.load_workbook(io.BytesIO(conteudo))
        sheet = wb.active
        # Primeira linha é cabeçalho (mesma convenção das outras importações do app).
        col_a = [cell.value for cell in list(sheet["A"])[1:]]
        col_b = [cell.value for cell in list(sheet["B"])[1:]]
        pares = []
        for veiculo, rastreador in zip(col_a, col_b):
            veiculo = str(veiculo).strip() if veiculo is not None else ""
            rastreador = str(rastreador).strip() if rastreador is not None else ""
            if veiculo and rastreador:
                pares.append((veiculo, rastreador))
    except Exception as e:
        return jsonify(ok=False, error=f"Falha ao ler Excel: {e}"), 400
    if not pares:
        return jsonify(ok=False, error="Nenhum par veículo/rastreador encontrado nas colunas A e B (a partir da linha 2)."), 400
    file_id = uuid.uuid4().hex
    with ASSOCIAR_RASTREADORES_UPLOADS_LOCK:
        ASSOCIAR_RASTREADORES_UPLOADS[file_id] = pares
    return jsonify(ok=True, file_id=file_id, total_linhas=len(pares))


def _executar_associar_rastreadores(job_id, pares, token):
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    sucessos = erros = 0
    for i, (veiculo, rastreador) in enumerate(pares):
        try:
            r = requests.post(
                f"{BASE_URL}/Administration/Vehicle/AssociateTracker",
                json={"VehicleIntegrationCode": veiculo, "Number": 1, "TrackerIntegrationCode": rastreador},
                headers=headers,
                timeout=20,
            )
            if r.status_code in (200, 201):
                sucessos += 1
                mensagem = f"Linha {i + 1}: veículo {veiculo} associado ao rastreador {rastreador}."
            else:
                erros += 1
                mensagem = f"Erro linha {i + 1} (veículo {veiculo}, rastreador {rastreador}): HTTP {r.status_code} — {r.text[:200]}"
        except requests.exceptions.RequestException as e:
            erros += 1
            mensagem = f"Erro linha {i + 1} (veículo {veiculo}, rastreador {rastreador}): {e}"

        with ASSOCIAR_RASTREADORES_JOBS_LOCK:
            job = ASSOCIAR_RASTREADORES_JOBS[job_id]
            job["logs"].append(mensagem)
            job["atual"] = i + 1
            job["sucessos"] = sucessos
            job["erros"] = erros

    with ASSOCIAR_RASTREADORES_JOBS_LOCK:
        ASSOCIAR_RASTREADORES_JOBS[job_id]["status"] = "concluido"


@bp.route("/api/associar-rastreadores/executar", methods=["POST"])
@requer_operador
def associar_rastreadores_executar():
    body = request.get_json(force=True) or {}
    token, erro_resp, status = _token_para(body.get("idcentral"))
    if erro_resp:
        return erro_resp, status

    file_id = body.get("file_id")

    with ASSOCIAR_RASTREADORES_UPLOADS_LOCK:
        pares = ASSOCIAR_RASTREADORES_UPLOADS.pop(file_id, None)
    if pares is None:
        return jsonify(ok=False, error="Arquivo não encontrado. Envie novamente."), 400

    job_id = uuid.uuid4().hex
    with ASSOCIAR_RASTREADORES_JOBS_LOCK:
        ASSOCIAR_RASTREADORES_JOBS[job_id] = {
            "status": "rodando", "atual": 0, "total": len(pares),
            "sucessos": 0, "erros": 0, "logs": [],
        }

    threading.Thread(
        target=_executar_associar_rastreadores,
        args=(job_id, pares, token),
        daemon=True,
    ).start()

    return jsonify(ok=True, job_id=job_id, total=len(pares))


@bp.route("/api/associar-rastreadores/status/<job_id>")
def associar_rastreadores_status(job_id):
    with ASSOCIAR_RASTREADORES_JOBS_LOCK:
        job = ASSOCIAR_RASTREADORES_JOBS.get(job_id)
        if not job:
            return jsonify(ok=False, error="Job não encontrado."), 404
        resultado = dict(job)
    return jsonify(ok=True, **resultado)
