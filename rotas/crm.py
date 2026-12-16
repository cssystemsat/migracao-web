"""CRM: flags, churn, NPS e Dashboard CRM.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import base64
import io
import math
from datetime import date
from urllib.parse import quote

import openpyxl
import pandas as pd
import requests
from flask import Blueprint, Response, current_app, jsonify, request, session

import clientes_sql
import flags_sql
import health_sql
import usuarios_sql
import wootric_sql
from auditoria import registrar_acao

from rotas.comum import (
    _cache_api_obter, _disparar_sync_wootric_em_segundo_plano, ESTAGIO_CLIENTE_PADRAO,
    ESTAGIOS_CLIENTE, _normalizar_texto_planilha, _notificar, _parse_data_planilha,
    _parse_valor_planilha, _posso_operar, requer_operador, _sou_admin, _usuario_atual_nome,
    _usuario_autor,
)

bp = Blueprint("crm", __name__)


FLAG_CLIENTE_OPCOES = ["Yellow Flag", "Red Flag", "Black Flag"]


# --- Flags como ocorrência (fase 2, 2026-12-05) -----------------------------
# Toda escrita passa por flags_sql (que mantém clientes.flag sincronizado).
# Erro de regra de negócio (FlagErro) -> 400 com a mensagem pronta.
FLAG_ROTULO_NIVEL = {"yellow": "Yellow", "red": "Red", "black": "Black"}
FLAG_ROTULO_STATUS = {
    "nova": "Nova Flag", "plano": "Plano de ação", "tratativa": "Em tratativa",
    "comercial": "Encaminhado ao comercial", "coordenacao_cs": "Coordenação/Gerência de CS",
    "futuro_churn": "Futuro Churn", "resolvida": "Resolvida",
    # Colunas que saíram em 2026-12-10; só aparecem em registros antigos.
    "escalonar": "Precisa escalonar", "fora_setor": "Fora do setor",
}
FLAG_ROTULO_DESFECHO = {"resolvida": "Resolvida", "virou_churn": "Virou churn", "cancelada": "Cancelada"}


def _flag_auditar(flag, acao, titulo, mudancas=None):
    cliente = clientes_sql.buscar_cliente_por_id(flag["cliente_id"]) or {}
    registrar_acao(
        acao=acao, entidade_tipo="flag", entidade_id=flag["id"],
        entidade_nome=cliente.get("cliente", ""), titulo=titulo, mudancas=mudancas,
        cliente_id=flag["cliente_id"], idcentral=cliente.get("idcentral", ""),
        cliente_nome=cliente.get("cliente", ""),
    )


def _flag_mudanca(campo, rotulo, de, para):
    return [{"campo": campo, "rotulo": rotulo, "valor_de": de or "", "valor_para": para or ""}]


def _flag_executar(operacao):
    """Roda a operação do serviço; perfil visualização -> 403; FlagErro -> 400."""
    if not _posso_operar():
        return None, (jsonify(ok=False, error="Perfil de visualização não pode alterar."), 403)
    try:
        resultado = operacao()
    except flags_sql.FlagErro as e:
        return None, (jsonify(ok=False, error=str(e)), 400)
    # Fator "flags" do Health Score (ocorrências abertas em 12 meses).
    if isinstance(resultado, dict) and resultado.get("cliente_id"):
        health_sql.registrar_health_seguro(resultado["cliente_id"])
    return resultado, None


@bp.route("/api/flags", methods=["GET"])
def listar_flags():
    """Quadro: abertas + encerradas nos últimos 7 dias
    (flags_sql.DIAS_RESOLVIDA_NO_QUADRO; depois disso só na Ficha). `usuario_id`
    e `dias_resolvida` voltam junto: o filtro "flags que eu acompanho" é feito
    na tela e o cabeçalho da coluna Resolvida mostra o prazo."""
    return jsonify(ok=True, flags=flags_sql.listar_quadro(), usuario_id=session.get("app_usuario_id"),
                   dias_resolvida=flags_sql.DIAS_RESOLVIDA_NO_QUADRO)


@bp.route("/api/flags/<int:flag_id>", methods=["GET"])
def obter_flag(flag_id):
    flag = flags_sql.obter(flag_id)
    if not flag:
        return jsonify(ok=False, error="Flag não encontrada."), 404
    return jsonify(ok=True, flag=_marcar_anexos_removiveis(flag))


@bp.route("/api/clientes/<int:cliente_id>/flags", methods=["GET"])
def listar_flags_cliente(cliente_id):
    return jsonify(ok=True, flags=flags_sql.listar_do_cliente(cliente_id))


@bp.route("/api/clientes/<int:cliente_id>/flags/sugestao-acompanhantes", methods=["GET"])
def sugerir_acompanhantes_flag(cliente_id):
    """Supervisor(es) da fase + CSM + implantador (se em implantação) — pra pré-preencher
    "Nova flag" (regra em flags_sql.sugerir_para_cliente)."""
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(ok=True, usuario_ids=flags_sql.sugerir_para_cliente(cliente_id))


@bp.route("/api/flags", methods=["POST"])
def abrir_flag():
    data = request.get_json(force=True) or {}
    try:
        cliente_id = int(data.get("cliente_id"))
    except (TypeError, ValueError):
        return jsonify(ok=False, error="Escolha o cliente."), 400
    acompanhantes = data.get("acompanhantes")  # ausente -> sugestão automática
    if acompanhantes is not None and not isinstance(acompanhantes, list):
        return jsonify(ok=False, error="Acompanhantes inválidos."), 400
    flag, erro = _flag_executar(lambda: flags_sql.abrir(
        cliente_id, data.get("nivel"), str(data.get("problema") or ""), _usuario_autor(),
        plano_acao=str(data.get("plano_acao") or ""), prazo=str(data.get("prazo") or ""),
        acompanhantes=acompanhantes,
    ))
    if erro:
        return erro
    _flag_auditar(flag, "criar", f"{FLAG_ROTULO_NIVEL[flag['nivel']]} Flag aberta",
                  _flag_mudanca("problema", "Problema", "", flag["problema"]))
    return jsonify(ok=True, flag=flag)


@bp.route("/api/flags/<int:flag_id>/nivel", methods=["PUT"])
def mudar_nivel_flag(flag_id):
    data = request.get_json(force=True) or {}
    antes = flags_sql.obter(flag_id)
    flag, erro = _flag_executar(lambda: flags_sql.mudar_nivel(
        flag_id, data.get("nivel"), _usuario_autor(), texto=str(data.get("texto") or "")))
    if erro:
        return erro
    if antes and antes["nivel"] != flag["nivel"]:
        _flag_auditar(flag, "editar", "Nível da flag alterado", _flag_mudanca(
            "nivel", "Nível", FLAG_ROTULO_NIVEL[antes["nivel"]], FLAG_ROTULO_NIVEL[flag["nivel"]]))
    return jsonify(ok=True, flag=flag)


@bp.route("/api/flags/<int:flag_id>/status", methods=["PUT"])
def mudar_status_flag(flag_id):
    data = request.get_json(force=True) or {}
    antes = flags_sql.obter(flag_id)
    flag, erro = _flag_executar(lambda: flags_sql.mudar_status(flag_id, data.get("status"), _usuario_autor()))
    if erro:
        return erro
    if antes and antes["status"] != flag["status"]:
        _flag_auditar(flag, "editar", "Status da flag alterado", _flag_mudanca(
            "status", "Status", FLAG_ROTULO_STATUS.get(antes["status"]), FLAG_ROTULO_STATUS.get(flag["status"])))
    return jsonify(ok=True, flag=flag)


@bp.route("/api/flags/<int:flag_id>", methods=["PUT"])
def editar_flag(flag_id):
    """Problema / plano de ação / prazo (só os campos enviados)."""
    data = request.get_json(force=True) or {}
    antes = flags_sql.obter(flag_id)

    def _campo(nome):
        return str(data.get(nome) or "") if nome in data else None

    flag, erro = _flag_executar(lambda: flags_sql.editar_detalhes(
        flag_id, _usuario_autor(), problema=_campo("problema"), plano_acao=_campo("plano_acao"),
        prazo=_campo("prazo")))
    if erro:
        return erro
    mudancas = [
        {"campo": c, "rotulo": r, "valor_de": antes[c], "valor_para": flag[c]}
        for c, r in (("problema", "Problema"), ("plano_acao", "Plano de ação"), ("prazo", "Prazo"))
        if antes and antes[c] != flag[c]
    ]
    if mudancas:
        _flag_auditar(flag, "editar", "Flag editada", mudancas)
    return jsonify(ok=True, flag=flag)


@bp.route("/api/flags/<int:flag_id>/data-abertura", methods=["PUT"])
def corrigir_data_flag(flag_id):
    data = request.get_json(force=True) or {}
    antes = flags_sql.obter(flag_id)
    flag, erro = _flag_executar(lambda: flags_sql.corrigir_data_abertura(
        flag_id, str(data.get("data") or ""), _usuario_autor()))
    if erro:
        return erro
    _flag_auditar(flag, "editar", "Data de abertura da flag corrigida", _flag_mudanca(
        "aberta_em", "Data de abertura", (antes or {}).get("aberta_em", "")[:10], flag["aberta_em"][:10]))
    return jsonify(ok=True, flag=flag)


@bp.route("/api/flags/<int:flag_id>/acompanhantes", methods=["PUT"])
def definir_acompanhantes_flag(flag_id):
    data = request.get_json(force=True) or {}
    ids = data.get("usuario_ids")
    if not isinstance(ids, list):
        return jsonify(ok=False, error="Acompanhantes inválidos."), 400
    antes = flags_sql.obter(flag_id)
    flag, erro = _flag_executar(lambda: flags_sql.definir_acompanhantes(flag_id, ids, _usuario_autor()))
    if erro:
        return erro

    def _nomes(f):
        return ", ".join(a["nome"] for a in (f or {}).get("acompanhantes", []))

    if _nomes(antes) != _nomes(flag):
        _flag_auditar(flag, "editar", "Acompanhantes da flag alterados",
                      _flag_mudanca("acompanhantes", "Acompanhantes", _nomes(antes), _nomes(flag)))
    return jsonify(ok=True, flag=flag)


@bp.route("/api/flags/<int:flag_id>/notas", methods=["POST"])
def adicionar_nota_flag(flag_id):
    data = request.get_json(force=True) or {}
    texto = str(data.get("texto") or "")
    flag, erro = _flag_executar(lambda: flags_sql.adicionar_nota(flag_id, texto, _usuario_autor()))
    if erro:
        return erro
    _flag_auditar(flag, "editar", "Nota na flag", _flag_mudanca("nota", "Nota", "", texto.strip()))
    return jsonify(ok=True, flag=flags_sql.obter(flag_id))


FLAG_NOTIFICACAO_MENSAGEM_MAX = 300


@bp.route("/api/flags/<int:flag_id>/notificar", methods=["POST"])
def notificar_flag(flag_id):
    """Notificar (fase 7): só o sininho (_notificar), sem tarefa automática.
    Grava o evento "notificacao" na flag (nomes dos destinatários + mensagem)
    e depois avisa cada um; o próprio autor nunca recebe (criar_notificacao)."""
    data = request.get_json(force=True) or {}
    mensagem = str(data.get("mensagem") or "").strip()
    ids = [str(i) for i in (data.get("usuario_ids") or []) if i]
    if not mensagem:
        return jsonify(ok=False, erro="Escreva uma mensagem curta."), 400
    if len(mensagem) > FLAG_NOTIFICACAO_MENSAGEM_MAX:
        return jsonify(ok=False, erro=f"Mensagem com no máximo {FLAG_NOTIFICACAO_MENSAGEM_MAX} caracteres."), 400
    ativos = {u["id"]: u["nome"] for u in usuarios_sql.listar_usuarios_opcoes()}
    destinos = [i for i in dict.fromkeys(ids) if i in ativos]
    if not destinos:
        return jsonify(ok=False, erro="Escolha ao menos uma pessoa."), 400
    nomes = [ativos[i] for i in destinos]
    flag, erro = _flag_executar(lambda: flags_sql.registrar_notificacao(flag_id, nomes, mensagem, _usuario_autor()))
    if erro:
        return erro
    autor_id, autor_nome = _usuario_autor()
    completa = flags_sql.obter(flag_id)
    cliente_nome = ((completa or {}).get("cliente") or {}).get("nome") or ""
    for uid in destinos:
        try:
            _notificar(uid, "flag", entidade_tipo="flag", entidade_id=str(flag_id),
                       origem_usuario_id=autor_id, origem_usuario_nome=autor_nome,
                       complemento=f" ({cliente_nome})" if cliente_nome else "", detalhe=mensagem)
        except Exception as e:  # melhor esforço: o evento já ficou registrado
            current_app.logger.warning("Falha ao notificar %s sobre a flag %s: %s", uid, flag_id, e)
    _flag_auditar(flag, "editar", "Notificação da flag", _flag_mudanca("notificacao", "Notificou", "", ", ".join(nomes)))
    return jsonify(ok=True, flag=completa)


@bp.route("/api/flags/<int:flag_id>/encerrar", methods=["POST"])
def encerrar_flag(flag_id):
    """Caminho único de encerramento (quadro → Resolvida e Ficha → Encerrar).
    Desfecho "virou_churn" escolhido aqui só fica registrado na flag (não cria
    churn): a tela abre em seguida o formulário de cancelamento do cliente
    (registro de churn pela Ficha, 2026-12-05), que pode ser fechado sem
    registrar — ver flags_sql.encerrar."""
    data = request.get_json(force=True) or {}
    flag, erro = _flag_executar(lambda: flags_sql.encerrar(
        flag_id, str(data.get("resolucao") or ""), str(data.get("desfecho") or ""), _usuario_autor()))
    if erro:
        return erro
    _flag_auditar(flag, "concluir", f"Flag encerrada ({FLAG_ROTULO_DESFECHO[flag['desfecho']]})",
                  _flag_mudanca("desfecho", "Desfecho", "", FLAG_ROTULO_DESFECHO[flag["desfecho"]]))
    return jsonify(ok=True, flag=flag)


@bp.route("/api/flags/<int:flag_id>/retirar-quadro", methods=["POST"])
def retirar_flag_do_quadro(flag_id):
    """Flag encerrada sai do quadro na hora (sem esperar os 7 dias da
    Resolvida). Continua na Ficha — ver flags_sql.retirar_do_quadro."""
    flag, erro = _flag_executar(lambda: flags_sql.retirar_do_quadro(flag_id, _usuario_autor()))
    if erro:
        return erro
    _flag_auditar(flag, "editar", "Flag retirada do quadro")
    return jsonify(ok=True, flag=flag)

# --- Anexos da flag (2026-12-15) ---------------------------------------------
# Envio em JSON com a data URL (mesmo formato dos Documentos da Ficha e das
# imagens do Feed). Regras (tipos, 5 MB, 10 por flag, só flag aberta, remover
# = quem enviou ou adm) ficam em flags_sql.

def _marcar_anexos_removiveis(flag):
    """`pode_remover` em cada anexo, pra tela mostrar ou esconder o "Remover"."""
    if not flag or "anexos" not in flag:
        return flag
    usuario_id = session.get("app_usuario_id")
    pode_operar = _posso_operar() and flag.get("aberta")
    for anexo in flag["anexos"]:
        anexo["pode_remover"] = bool(pode_operar and (_sou_admin() or (usuario_id and anexo["enviado_por_id"] == usuario_id)))
    return flag


@bp.route("/api/flags/<int:flag_id>/anexos", methods=["POST"])
def anexar_arquivo_flag(flag_id):
    data = request.get_json(force=True, silent=True) or {}
    nome = str(data.get("nome_arquivo") or "")
    try:
        tamanho = int(data.get("tamanho") or 0)
    except (TypeError, ValueError):
        tamanho = 0
    resultado, erro = _flag_executar(lambda: flags_sql.adicionar_anexo(
        flag_id, nome, str(data.get("conteudo") or ""), tamanho, _usuario_autor()))
    if erro:
        return erro
    flag = resultado["flag"]
    _flag_auditar(flag, "editar", "Anexo na flag",
                  _flag_mudanca("anexo", "Anexo", "", resultado["anexo"]["nome_arquivo"]))
    return jsonify(ok=True, anexo=resultado["anexo"])


@bp.route("/api/flags/<int:flag_id>/anexos/<int:anexo_id>", methods=["DELETE"])
def remover_anexo_flag(flag_id, anexo_id):
    resultado, erro = _flag_executar(lambda: flags_sql.remover_anexo(
        flag_id, anexo_id, _usuario_autor(), sou_admin=_sou_admin()))
    if erro:
        return erro
    _flag_auditar(resultado["flag"], "editar", "Anexo removido da flag",
                  _flag_mudanca("anexo", "Anexo", resultado["nome_arquivo"], ""))
    return jsonify(ok=True)


@bp.route("/api/flags/anexos/<int:anexo_id>/arquivo", methods=["GET"])
def servir_anexo_flag(anexo_id):
    """Imagem e PDF abrem no navegador; o resto baixa. `?baixar=1` força o
    download. nosniff: o navegador não "adivinha" outro tipo pelo conteúdo."""
    anexo = flags_sql.obter_anexo_arquivo(anexo_id)
    if not anexo or not anexo["conteudo"].startswith("data:"):
        return jsonify(ok=False, error="Anexo não encontrado."), 404
    _, _, b64 = anexo["conteudo"].partition(",")
    resposta = Response(base64.b64decode(b64), mimetype=anexo["tipo_mime"] or "application/octet-stream")
    em_linha = anexo["tipo_mime"] in flags_sql.ANEXO_TIPOS_IMAGEM + ("application/pdf",)
    if request.args.get("baixar"):
        em_linha = False
    nome = anexo["nome_arquivo"] or f"anexo-{anexo_id}"
    resposta.headers["Content-Disposition"] = (
        f"{'inline' if em_linha else 'attachment'}; filename*=UTF-8''{quote(nome)}")
    resposta.headers["X-Content-Type-Options"] = "nosniff"
    resposta.headers["Cache-Control"] = "private, max-age=86400"
    return resposta


# Aba "CHURNS" da MESMA planilha de CS (ver PLANILHA_CS_URL acima) — leitura
# só (nunca escreve de volta nela, diferente do board React de referência que
# tinha edição de motivo/persona/boleto + análise por IA; ficou de fora desta
# rodada por depender de integração nova — ver conversa).
CHURN_SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/1EJnd8R_3dSSBn9ERl3nRcYcBZWJJiI16tkuaT026Hhc"
    "/export?format=csv&gid=1060737054"
)


def _buscar_planilha_churn():
    r = requests.get(CHURN_SHEET_URL, timeout=20)
    r.raise_for_status()
    return pd.read_csv(io.BytesIO(r.content), dtype=str, keep_default_na=False, header=None)


def _col(row, i):
    return str(row[i]).strip() if i is not None and i < len(row) and row[i] is not None else ""


# Colunas da aba CHURNS pelo TEXTO do cabeçalho (comparado sem acento e sem
# maiúscula), não pela posição. Até 06/12/2026 era pela posição, e duas não
# batiam com a planilha: a 5 (lida como número do decisor) é "ANO" e a 18
# (lida como ID central) é "Soma das perdas por contrato". A aba não tem ID
# central nem número do decisor — esses campos vêm vazios. Cabeçalho que
# sumir da planilha deixa o campo vazio, sem derrubar a página.
COLUNAS_PLANILHA_CHURN = {
    "nome": "Cliente",
    "tipo": "Tipo",
    "persona": "Persona",
    "situacao": "Situação",
    "decisor": "Decisor",
    "data_entrada": "Data de entrada",
    "data_saida": "Data de saida",
    "meses_casa": "Mêses",
    "objetivo": "Objetivo da contratação",
    "csm": "CSM",
    "vendedor": "Vendedor",
    "motivo_cancelamento": "Motivo",
    "motivo_cliente": "Motivo declarado pelo cliente",
    "motivo_csm": "Motivo declarado pelo CSM",
    "motivo_financeiro": "Motivo declarado pelo Financeiro",
    "motivo_comercial": "Motivo declarado pelo Comercial",
    "boleto": "Ultimo boleto",
}


def _indices_colunas_churn(cabecalho):
    """{campo: índice da coluna} a partir da linha de cabeçalho da aba."""
    posicao = {}
    for i, txt in enumerate(cabecalho):
        posicao.setdefault(_normalizar_texto_planilha(txt), i)
    return {campo: posicao.get(_normalizar_texto_planilha(rotulo))
            for campo, rotulo in COLUNAS_PLANILHA_CHURN.items()}


def _linha_churn_para_dict(row, indice_linha, indices):
    def col(campo):
        return _col(row, indices.get(campo))
    data_saida = col("data_saida")
    boleto = col("boleto")
    nome = col("nome")
    try:
        meses_casa = int(col("meses_casa") or 0)
    except ValueError:
        meses_casa = 0
    return {
        "id": f"{nome}-{indice_linha}",
        "nome": nome,
        "tipo": col("tipo"),
        "persona": col("persona"),
        "situacao": col("situacao"),
        "decisor": col("decisor"),
        "numero": "",
        "data_entrada": col("data_entrada"),
        "data_saida": data_saida,
        "data_saida_iso": _parse_data_planilha(data_saida),
        "meses_casa": meses_casa,
        "objetivo": col("objetivo"),
        "csm": col("csm"),
        "vendedor": col("vendedor"),
        "motivo_cancelamento": col("motivo_cancelamento"),
        "motivo_cliente": col("motivo_cliente"),
        "motivo_csm": col("motivo_csm"),
        "motivo_financeiro": col("motivo_financeiro"),
        "motivo_comercial": col("motivo_comercial"),
        "boleto": boleto,
        "boleto_valor": _parse_valor_planilha(boleto) if boleto else None,
        "motivo_detalhe": "",
        "idcentral": "",
    }


def _carregar_churn_registros():
    df = _buscar_planilha_churn()
    if len(df) == 0:
        return []
    indices = _indices_colunas_churn(df.iloc[0].tolist())
    registros = []
    # Linha 0 é o cabeçalho — começa na 1.
    for indice_linha in range(1, len(df)):
        row = df.iloc[indice_linha].tolist()
        if not _col(row, indices.get("nome")):
            continue
        registros.append(_linha_churn_para_dict(row, indice_linha, indices))
    return registros


# Transição planilha -> banco: até 06/12/2026 a página juntava a aba "CHURNS"
# com os churns do app. A aba foi importada para o banco nesse dia
# (scripts/migracoes_unicas/importar_churns_planilha.py) e a página passou a
# ler só do banco. A leitura da aba fica no código só para o script de import.
CHURN_LER_PLANILHA = False


@bp.route("/api/churn")
def listar_churn():
    """Churns do banco (sem cache — registrou, aparece). Desde 06/12/2026 a
    aba CHURNS está importada no banco e CHURN_LER_PLANILHA é False; com True,
    as linhas da planilha (cache de 5 min) voltariam a ser somadas, sem tirar
    repetidos (a aba não tem ID central)."""
    registros_app = clientes_sql.listar_churns()
    aviso = ""
    registros_planilha = []
    if CHURN_LER_PLANILHA:
        try:
            registros_planilha = _cache_api_obter("churn_planilha", _carregar_churn_registros, ttl=300)
        except Exception as e:  # rede/Google fora do ar — página segue com o que tem
            aviso = f"Não foi possível ler a planilha de churn agora ({type(e).__name__})."
    planilha = [dict(r, origem="planilha") for r in registros_planilha]
    return jsonify(ok=True, registros=registros_app + planilha, aviso=aviso, motivos=list(clientes_sql.CHURN_MOTIVOS))


# --- Registro de churn pela Ficha (2026-12-05) ---------------------------------
# Um formulário só (Ficha "⋯", tag "Cancelado em …" e flag encerrada como
# "virou churn"). O "tipo" é a fase do cliente no registro, gravada por
# clientes_sql.registrar_churn — a rota ignora "tipo" do corpo.
CHURN_CAMPOS_TEXTO = {
    "motivo_cancelamento": "Motivo do cancelamento", "motivo_detalhe": "Detalhe do motivo",
    "motivo_cliente": "Motivo cliente",
    "motivo_csm": "Motivo CSM", "motivo_financeiro": "Motivo financeiro",
    "motivo_comercial": "Motivo comercial",
}
CHURN_ROTULOS = {"data_saida": "Data de saída", **CHURN_CAMPOS_TEXTO, "boleto_valor": "Valor do boleto"}
CHURN_TEXTO_MAX = 4000


def _churn_valor_legivel(campo, valor):
    if campo == "data_saida":
        return clientes_sql._iso_para_br(valor)
    if campo == "boleto_valor":
        return clientes_sql._formatar_brl(valor) if valor is not None else ""
    return valor or ""


def _churn_auditar(cliente, acao, titulo, mudancas=None, descricao=None):
    registrar_acao(
        acao=acao, entidade_tipo="churn", entidade_id=cliente["id"], entidade_nome=cliente["cliente"],
        mudancas=mudancas, titulo=titulo, cliente_id=cliente["id"], idcentral=cliente.get("idcentral") or "",
        cliente_nome=cliente["cliente"], descricao=descricao,
    )


@bp.route("/api/clientes/<int:cliente_id>/churn", methods=["GET"])
def obter_churn_cliente(cliente_id):
    """O que o formulário precisa pra abrir: cliente, fase atual, o churn
    (null = cliente ativo) e os motivos aceitos (o formulário é React desde
    2026-12-16). Liberado pra todos os perfis (Visualização lê)."""
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    return jsonify(
        ok=True,
        cliente={"id": cliente["id"], "nome": cliente["cliente"], "idcentral": cliente.get("idcentral") or ""},
        fase=clientes_sql.fase_atual_do_cliente_id(cliente_id),
        churn=clientes_sql.obter_churn(cliente_id),
        motivos=list(clientes_sql.CHURN_MOTIVOS),
    )


@bp.route("/api/clientes/<int:cliente_id>/churn", methods=["PUT"])
@requer_operador
def salvar_churn_cliente(cliente_id):
    """Registra (cliente ativo) ou edita (já cancelado). Numa edição, campo
    ausente no corpo fica como está."""
    data = request.get_json(force=True) or {}
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    antes = clientes_sql.obter_churn(cliente_id)

    campos = {}
    if "data_saida" in data or not antes:
        data_saida = str(data.get("data_saida") or "").strip()
        try:
            date.fromisoformat(data_saida)
        except ValueError:
            return jsonify(ok=False, error="Informe a data de saída."), 400
        campos["data_saida"] = data_saida
    for campo in CHURN_CAMPOS_TEXTO:
        if campo in data:
            campos[campo] = str(data.get(campo) or "").strip()[:CHURN_TEXTO_MAX]
    if not antes or "motivo_cancelamento" in campos:
        if not campos.get("motivo_cancelamento"):
            return jsonify(ok=False, error="Informe o motivo do cancelamento."), 400
        if campos["motivo_cancelamento"] not in clientes_sql.CHURN_MOTIVOS:
            return jsonify(ok=False, error="Motivo do cancelamento inválido: escolha um da lista."), 400
    if "boleto_valor" in data:
        bruto = data.get("boleto_valor")
        if bruto in (None, ""):
            campos["boleto_valor"] = None
        else:
            try:
                valor = float(str(bruto).replace(",", "."))
            except ValueError:
                valor = None
            if valor is None or not math.isfinite(valor) or valor < 0:
                return jsonify(ok=False, error="Valor do boleto inválido (use um número maior ou igual a zero)."), 400
            campos["boleto_valor"] = round(valor, 2)

    resultado = clientes_sql.registrar_churn(cliente_id, campos, _usuario_atual_nome(), autor=_usuario_autor())
    if not resultado:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    churn, novo = resultado

    if novo:
        _churn_auditar(cliente, "criar",
                       f"Cancelamento registrado (saída em {clientes_sql._iso_para_br(churn['data_saida'])})",
                       descricao=churn["motivo_cancelamento"])
    else:
        mudancas = [
            {"campo": c, "rotulo": r, "valor_de": _churn_valor_legivel(c, antes.get(c)),
             "valor_para": _churn_valor_legivel(c, churn.get(c))}
            for c, r in CHURN_ROTULOS.items() if antes.get(c) != churn.get(c)
        ]
        if mudancas:
            _churn_auditar(cliente, "editar", "Cancelamento editado", mudancas)
    if novo:
        health_sql.registrar_health_seguro(cliente_id)  # cancelado não tem marco atrasado
    return jsonify(ok=True, churn=churn, novo=novo)


@bp.route("/api/clientes/<int:cliente_id>/churn", methods=["DELETE"])
@requer_operador
def desfazer_churn_cliente(cliente_id):
    """Cliente volta a ser ativo. A flag encerrada como "virou churn" NÃO
    reabre (só ganha um evento — flags_sql.ao_desfazer_churn)."""
    cliente = clientes_sql.buscar_cliente_por_id(cliente_id)
    if not cliente:
        return jsonify(ok=False, error="Cliente não encontrado."), 404
    if not clientes_sql.remover_churn(cliente_id, autor=_usuario_autor()):
        return jsonify(ok=False, error="Este cliente não está cancelado."), 400
    _churn_auditar(cliente, "excluir", "Cancelamento desfeito — cliente voltou a ser ativo")
    health_sql.registrar_health_seguro(cliente_id)
    return jsonify(ok=True)


CHURN_EXPORT_COLUNAS = [
    ("nome", "Cliente"), ("tipo", "Tipo"), ("persona", "Persona"),
    ("data_entrada", "Entrada"), ("data_saida", "Saída"), ("meses_casa", "Tempo (meses)"),
    ("motivo_cancelamento", "Motivo"), ("motivo_detalhe", "Detalhe do motivo"),
    ("motivo_cliente", "Motivo Cliente"), ("motivo_csm", "Motivo CSM"),
    ("motivo_financeiro", "Motivo Financeiro"), ("motivo_comercial", "Motivo Comercial"),
    ("boleto", "Boleto"), ("csm", "CSM"), ("vendedor", "Vendedor"),
]


@bp.route("/api/churn/base-mensal")
def churn_base_mensal():
    """Base ativa no início de cada mês, para a taxa de churn da tela de Churn
    (regras em clientes_sql.base_ativa_mensal). Só leitura."""
    return jsonify(ok=True, **clientes_sql.base_ativa_mensal())


@bp.route("/api/churn/exportar", methods=["POST"])
def exportar_churn():
    # Recebe os registros JÁ filtrados pelo front (mesmos filtros da tela) —
    # evita duplicar a lógica de filtro no backend só pra exportação.
    data = request.get_json(force=True) or {}
    registros = data.get("registros") or []
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append([rotulo for _, rotulo in CHURN_EXPORT_COLUNAS])
    for r in registros:
        ws.append([r.get(campo, "") for campo, _ in CHURN_EXPORT_COLUNAS])
    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return Response(
        buffer.getvalue(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="churns.xlsx"'},
    )


@bp.route("/api/nps", methods=["GET"])
def painel_nps():
    """Página CRM → NPS: avaliações da Wootric dos últimos `dias` (padrão 30)
    + métricas do período e do anterior. Mesmo racional da Ficha: lê só da
    tabela local e dispara a sincronização em segundo plano, sem esperar."""
    try:
        dias = min(max(int(request.args.get("dias") or 30), 1), 365)
    except ValueError:
        return jsonify(ok=False, error="Parâmetro inválido."), 400
    _disparar_sync_wootric_em_segundo_plano()
    return jsonify(ok=True, **wootric_sql.painel_nps(dias))


@bp.route("/api/nps/dashboard", methods=["GET"])
def painel_nps_dashboard():
    """Aba Dashboard da página CRM → NPS: evolução mensal (últimos 12 meses)
    e clientes ativos que nunca avaliaram. Só lê a tabela local."""
    return jsonify(ok=True, **wootric_sql.dashboard_nps())


@bp.route("/api/dashboard-crm")
def dashboard_crm_indicadores():
    # Mesmo padrão de cache dos outros dashboards (ver _cache_api_obter) — a
    # tela não precisa de dado ao segundo, e evita recontar tudo a cada abertura.
    return jsonify(ok=True, **_cache_api_obter(
        "dashboard-crm",
        lambda: {
            **clientes_sql.estatisticas_dashboard_crm(ESTAGIOS_CLIENTE, ESTAGIO_CLIENTE_PADRAO),
            # "Em implantação" deixou de ser fase (2026-12-01): agora é quem
            # tem a trilha de implantação com o switch desligado.
            "em_implantacao": clientes_sql.contar_clientes_implantacao()[1],
        },
        ttl=300,
    ))
