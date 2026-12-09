"""Cliente da API SSX (integration.systemsatx.com.br): requisições, token de
cada conta, listagens e as planilhas de upload em andamento.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import io

import pandas as pd
import requests
from flask import jsonify, session

import ssx_http
import uploads_sql


BASE_URL = "https://integration.systemsatx.com.br"


PARAMS = {
    "cliente": {
        "titulo": "Cliente",
        "endpoint": "/Administration/Client/Insert",
        "defaults": {"Language": 1, "Country": 29, "TimeZone": 31},
        "campos": [
            "ClientIntegrationCode", "ClientTemplateIntegrationCode",
            "OrganizationalUnitIntegrationCode", "Code", "ClientType",
            "TradingName", "CompanyName", "DocumentNumber", "RegisterNumber",
            "CustomerSupportProcedure", "UserName", "Login", "Password",
            "UserProfileTemplateIntegrationCode", "PhoneNumber", "CellPhoneNumber",
        ],
    },
    # Campos confirmados no Swagger (schema OrganizationalUnitInsertParameter,
    # additionalProperties:false) em 2026-10-20 — a lista anterior ("Note",
    # "Active", "ExternalIntegrationCode") não existe nesse schema e faltava
    # "Description"; corrigido pra bater exatamente com a API real.
    "uo": {
        "titulo": "UO",
        "endpoint": "/Administration/OrganizationalUnit/Insert",
        "defaults": {},
        "campos": [
            "OrganizationalUnitIntegrationCode", "Name", "TypeOrganizationalUnit",
            "ParentOrganizationalUnitIntegrationCode", "ClientIntegrationCode", "Description",
        ],
    },
    "usuario": {
        "titulo": "Usuário",
        "endpoint": "/Administration/User/Insert",
        "defaults": {},
        "campos": [
            "Name", "Login", "Password", "Email", "ClientIntegrationCode",
            "OrganizationalUnitIntegrationCode", "ProfileTemplateIntegrationCode",
            "UserIntegrationCode", "Active", "Note", "ExternalIntegrationCode",
            "ChangePasswordNextLogin", "SendPasswordEmail", "PhoneNumber",
            "DocumentNumber", "Language", "TimeZone", "UserType",
        ],
    },
    "veiculo": {
        "titulo": "Veículo",
        "endpoint": "/Administration/Vehicle/Insert",
        "defaults": {"IgnitionStatus": 1, "OperationalStatus": 1, "GPSStatus": 1, "WarningStatus": 1},
        "campos": [
            "VehicleIntegrationCode", "ClientIntegrationCode", "Identification",
            "LicensePlate", "ChassiNumber", "RenavamNumber", "Color",
            "FederalState", "City", "ModelYear", "FabricationYear", "Fuel",
            "QRCode", "FipeCode", "IdMapIcon", "IdMapIconColor",
            "ClientVehicleIntegrationCode",
            "Tracker1.TrackerIntegrationCode", "Tracker1.IdTracker",
            "Tracker1.TrackerTemplateIntegrationCode", "Tracker1.TrackerIMEI",
            "Tracker1.Simcard1.ICCID", "Tracker1.Simcard1.APN",
            "Tracker1.Simcard1.CountryCode", "Tracker1.Simcard1.AreaCode",
            "Tracker1.Simcard1.PhoneNumber",
        ],
    },
    "rastreador": {
        "titulo": "Rastreador",
        "endpoint": "/Administration/Tracker/Insert",
        "defaults": {},
        "campos": [
            "TrackerIntegrationCode", "IdTracker", "AuxiliaryId",
            "TrackerTemplateIntegrationCode", "StatusIntegrationCode",
            "ClientIntegrationCode", "AcquisitionDate", "ICCID1", "ICCID2", "IMEI",
        ],
    },
    "simcard": {
        "titulo": "SIM Card",
        "endpoint": "/Administration/SimCard/Insert",
        "defaults": {},
        "campos": [
            "ICCID", "APNDomain", "CountryCallingCode", "AreaCallingCode", "PhoneNumber",
            "BillingCylcleEndDay", "Price", "MegabyteLimit", "PIN", "PUK",
        ],
    },
    # Geography/Insert não aceita "ColorCode" (cor é só do arquivo de
    # importação/KML, não da API REST — confirmado no Swagger) e exige
    # "Tolerance" sempre, mesmo pra Área/Rota (o manual de arquivo só exige
    # pra Ponto) — ver conversor_areas_usar_como_upload, que preenche 0
    # quando a planilha deixou em branco.
    "area": {
        "titulo": "Área",
        "endpoint": "/Administration/Geography/Insert",
        "defaults": {},
        "campos": [
            "GeographyIntegrationCode", "Name", "Description", "Type", "Area",
            "Tolerance", "GroupIntegrationCode", "ListCategoryIntegrationCode",
        ],
    },
    # Person/InsertPerson não tem campo pra "Passageiro ou motorista" (só
    # existe no layout de arquivo) e "OrganizationUnitIntegrationCode" aqui
    # é SEM o "al" de "Organizational" — nome diferente do campo
    # equivalente em OrganizationalUnit/Insert, confirmado no Swagger (mesma
    # pegadinha de nomenclatura já vista entre outros endpoints da SSX).
    "colaborador": {
        "titulo": "Colaborador",
        "endpoint": "/Administration/Person/InsertPerson",
        "defaults": {},
        "campos": [
            "PersonIntegrationCode", "OrganizationUnitIntegrationCode", "Name", "Email",
            "CountryCode", "AreaCode", "CellPhoneNumber", "PhoneNumber", "IDCard", "CPF",
            "DateOfBirth", "Gender", "IdentifierType", "AccessCodeType", "AccessCode",
            "TimeZone", "DaylightSaving", "Language", "Country",
            "PersonRoleIntegrationCode", "WorkScheduleIntegrationCode", "ConsolidationType",
            "Registration", "LicenseDriver", "ExpirationDateLicenseDriver",
            "EmissionDateLicenseDriver", "FirstDateLicenseDriver", "LicenseRegistrationType",
            "UserProfileTemplateIntegrationCode", "Login", "Password",
        ],
    },
}


LISTAGENS = {
    "clientes": dict(
        endpoint="/Administration/Client/List",
        payload=[{"PropertyName": "Active", "Condition": "Equal", "Value": True}],
        headers=["COD", "NOME", "DOC", "LOGIN"],
        campos=["ClientIntegrationCode", "TradingName", "DocumentNumber", "Login"],
    ),
    "veiculos": dict(
        endpoint="/Administration/Vehicle/List",
        payload=None,
        headers=["CLIENTE", "IDENTIFICAÇÃO", "ID DO RASTREADOR", "MODELO DO RASTREADOR", "TELEFONE DO CHIP"],
        campos=["ClientTradingName", "Identification", "IdTracker", "IdModelTracker", "PhoneNumber"],
    ),
    "rastreadores": dict(
        endpoint="/Administration/Tracker/List",
        payload=None,
        headers=["ID", "COD", "MODELO"],
        campos=["IdTracker", "TrackerIntegrationCode", "IdTrackerModel"],
    ),
    "pessoas": dict(
        endpoint="/Administration/Person/ListPerson",
        payload=None,
        headers=["CLIENTE", "LOGIN", "ATIVO"],
        campos=["ClientName", "Login", "IsActivatedClient"],
    ),
    "desatualizados": dict(
        # payload=None (sem filtro) traz TODOS os desatualizados — o filtro
        # antigo (EventDate Equal None) não era um bug, é um recorte válido
        # de "nunca comunicou", mas restrito demais pra esta listagem geral
        # (confirmado contra a API real: com filtro, só os que nunca tiveram
        # EventDate; sem filtro, todos os desatualizados).
        endpoint="/Administration/Tracker/ListOutdatedTrackedUnits",
        payload=None,
        headers=["CLIENTE", "TRACKER", "UNIT"],
        campos=["ClientTradingName", "Tracker", "TrackedUnit"],
    ),
    "atualizados": dict(
        endpoint="/Administration/Tracker/ListMonitoredTrackedUnits",
        payload=None,
        headers=["CLIENTE", "TRACKER", "UNIT"],
        campos=["ClientTradingName", "Tracker", "TrackedUnit"],
    ),
    "uos": dict(
        endpoint="/Administration/OrganizationalUnit/List",
        payload=None,
        headers=["NOME", "COD", "TIPO"],
        campos=["Name", "OrganizationalUnitIntegrationCode", "TypeOrganizationalUnit"],
    ),
    # Usadas por conversor_veiculos_verificar_duplicidade pra conferir se as
    # referências da planilha (template do rastreador, APN, responsável) já
    # estão cadastradas na SSX (ver doc oficial em
    # https://integration.systemsatx.com.br — spec "Administration").
    "templates_rastreador": dict(
        endpoint="/Administration/Tracker/ListTemplate",
        payload=None,
        headers=["NOME", "CÓDIGO DE INTEGRAÇÃO"],
        campos=["Name", "TrackerTemplateIntegrationCode"],
    ),
    "simcards": dict(
        endpoint="/Administration/SimCard/List",
        payload=None,
        headers=["ICCID", "APN", "TELEFONE"],
        campos=["ICCID", "APNDomain", "PhoneNumber"],
    ),
    # Usada por conversor_rastreadores_verificar_duplicidade/listar_templates
    # pra conferir se o "Status do rastreador" da planilha já está
    # cadastrado na SSX (campo não existe pra Veículo, só surgiu aqui).
    "status_rastreador": dict(
        endpoint="/Administration/Tracker/ListStatusTracker",
        payload=None,
        headers=["NOME", "CÓDIGO DE INTEGRAÇÃO"],
        campos=["Name", "TrackerStatusIntegrationCode"],
    ),
    # Idem, pro Conversor de Clientes (template do cliente, perfil de acesso).
    "templates_cliente": dict(
        endpoint="/Administration/Client/ListTemplate",
        payload=None,
        headers=["NOME", "CÓDIGO DE INTEGRAÇÃO"],
        campos=["Name", "ClientTemplateIntegrationCode"],
    ),
    "perfis_acesso": dict(
        endpoint="/Administration/Client/ListProfileTemplate",
        payload=None,
        headers=["NOME", "CÓDIGO DE INTEGRAÇÃO"],
        campos=["Name", "ClientProfileTemplateIntegrationCode"],
    ),
    # Usadas por conversor_areas_verificar_referencias/listar_categorias_e_grupos
    # pra conferir se Categoria/Grupo da planilha já estão cadastrados na SSX.
    # Não existe "Geography/List" no Swagger (só Insert/Update/Delete) — por
    # isso o Conversor de Áreas não tem checagem de duplicidade contra a SSX,
    # diferente dos outros 4 conversores.
    "categorias_area": dict(
        endpoint="/Administration/Geography/ListCategories",
        payload=None,
        headers=["NOME", "CÓDIGO DE INTEGRAÇÃO"],
        campos=["CategoryName", "CategoryIntegrationCode"],
    ),
    "grupos_area": dict(
        endpoint="/Administration/Geography/ListGroups",
        payload=None,
        headers=["NOME", "CÓDIGO DE INTEGRAÇÃO"],
        campos=["GroupName", "GroupIntegrationCode"],
    ),
}

def requisicao_padrao(endpoint, payload, token, timeout=20, retries=0):
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    return ssx_http.post_json(
        f"{BASE_URL}{endpoint}",
        payload if payload is not None else [],
        headers,
        timeout=timeout,
        retries=retries,
    )


def _autenticar_ssx(usuario, senha):
    """Troca login/senha por um token de acesso da SSX. Retorna (token, None)
    ou (None, mensagem_de_erro) — nunca levanta exceção."""
    try:
        r = requests.post(f"{BASE_URL}/Login", data={"Username": usuario, "Password": senha}, timeout=10)
        r.raise_for_status()
        token = r.json().get("AccessToken")
        if not token:
            return None, "Resposta sem token de acesso."
        return token, None
    except requests.exceptions.RequestException as e:
        return None, f"Falha ao autenticar: {e}"


def _token_para(idcentral_solicitado):
    """Confere se o token da sessão pode ser usado pra esta chamada.
    idcentral_solicitado=None => chamada avulsa (Ferramentas Auxiliares).
    Retorna (token, None, None) se ok, ou (None, resposta_jsonify, status) se não —
    é essa checagem que garante que uma ação nunca roda pro cliente errado,
    mesmo com sessão desatualizada (aba antiga, outra aba autenticou outro
    cliente, etc.)."""
    token = session.get("token")
    if not token:
        return None, jsonify(ok=False, error="Autentique-se primeiro."), 401
    vinculado = session.get("token_idcentral")
    if idcentral_solicitado:
        if vinculado != idcentral_solicitado:
            return None, jsonify(
                ok=False,
                error="Sessão não corresponde a este cliente — autentique novamente na Ficha.",
            ), 409
    elif vinculado:
        return None, jsonify(
            ok=False,
            error="Sessão está vinculada a um cliente específico. Reautentique em Ferramentas Auxiliares > Autenticação.",
        ), 409
    return token, None, None


def guardar_df_para_importacao(df):
    """Guarda um DataFrame já montado (Conversores, "Importar via API") como
    upload do modal de importação genérico — tipo "import" em uploads_sql,
    o mesmo que /api/import/upload grava com o arquivo original. Devolve o
    file_id que /api/import/run consome (ver df_do_upload_importacao)."""
    linhas = df.astype(object).where(df.notna(), None).values.tolist()
    usuario_id = session.get("app_usuario_id")
    return uploads_sql.guardar("import", str(usuario_id) if usuario_id else None,
                               dados={"colunas": [str(c) for c in df.columns], "linhas": linhas})


def df_do_upload_importacao(upload):
    """DataFrame de um upload "import": o arquivo Excel original (conteudo)
    ou as linhas já montadas por um Conversor (dados)."""
    if upload["conteudo"] is not None:
        return pd.read_excel(io.BytesIO(upload["conteudo"]), dtype=str)
    dados = upload["dados"]
    return pd.DataFrame(dados["linhas"], columns=dados["colunas"], dtype=str)


def _tentar_ler_csv(bruto, encoding):
    for sep in (";", ","):
        try:
            df = pd.read_csv(io.BytesIO(bruto), dtype=str, sep=sep, encoding=encoding)
        except UnicodeDecodeError:
            return None  # erro é de encoding, não de separador — tentar outro sep não ajuda
        except Exception:
            continue
        if len(df.columns) > 1:
            return df
    return None


def _ler_planilha_validador(arquivo):
    nome = (arquivo.filename or "").lower()
    if not nome.endswith(".csv"):
        return pd.read_excel(arquivo, dtype=str)

    bruto = arquivo.read()
    # Excel no Windows em pt-BR normalmente salva "CSV" em ANSI (cp1252), não
    # UTF-8 — sem esse fallback, cabeçalho com acento (Código, Razão...) quebra
    # a leitura. cp1252 nunca falha por decodificação (é de 1 byte), então
    # tentamos UTF-8 primeiro pra não interpretar um UTF-8 de verdade errado.
    for encoding in ("utf-8-sig", "cp1252"):
        df = _tentar_ler_csv(bruto, encoding)
        if df is not None:
            return df
    return pd.read_csv(io.BytesIO(bruto), dtype=str, sep=";", encoding="cp1252")
