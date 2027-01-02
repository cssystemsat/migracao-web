"""Peças usadas por mais de um Blueprint: Firestore, perfil e permissão,
usuário atual, cache da API, notificações, datas e as listas de valores
(estágios, estados…).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import json
import os
import threading
import time
import unicodedata
import zlib
from datetime import datetime
from functools import wraps
from zoneinfo import ZoneInfo

import firebase_admin
from firebase_admin import credentials, firestore
from flask import jsonify, request, session

import clientes_sql
import jobs_sql
import notificacoes_sql
import wootric_api
import wootric_sql


# Sobe 0.1 a cada edição publicada (3.0 -> 3.1 -> 3.2 ...); só sobe o inteiro quando pedido.
APP_VERSION = "4.1"


# "aniversario" (Minha Conta) é "MM-DD" sem fuso — compara sempre contra o
# dia civil em Brasília, não o UTC do servidor (virada de dia diferente perto
# da meia-noite senão).
FUSO_BR = ZoneInfo("America/Sao_Paulo")


def _hoje_mm_dd():
    return datetime.now(FUSO_BR).strftime("%m-%d")


# --- FIREBASE / FIRESTORE (banco de dados) ---
# Credencial vem inteira (o JSON da chave de serviço) numa única variável de
# ambiente, tanto local quanto no Render, pra não depender de upload de arquivo.
_FIREBASE_CRED_JSON = os.environ.get("FIREBASE_CREDENTIALS_JSON")
if not _FIREBASE_CRED_JSON:
    raise RuntimeError(
        "Variável de ambiente FIREBASE_CREDENTIALS_JSON não definida. "
        "Configure-a com o conteúdo do arquivo de chave de serviço do Firebase."
    )
_firebase_cred = credentials.Certificate(json.loads(_FIREBASE_CRED_JSON))
firebase_admin.initialize_app(_firebase_cred)
db = firestore.client()


PERFIS_USUARIO = ["adm", "analista", "visualizacao"]
PERFIL_PADRAO = "analista"
# Áreas válidas (a subárea saiu em 2026-12-05). Vai pro front via
# dados-app.equipeRegras.areas.
AREAS_USUARIO = ["Comercial", "Suporte", "Treinamento", "CS", "Financeiro"]
CARGOS_USUARIO = ["Analista", "Supervisor", "Gestor"]


def _perfil_de_usuario(dados_usuario):
    """Lê o perfil de um dict de usuário. Compatível com docs antigos (de antes da
    migração pro Postgres) que só têm a flag booleana 'admin': admin=True vira 'adm',
    o resto vira o perfil padrão. Toda linha no Postgres já tem 'perfil' resolvido
    (o script de migração de dados já aplicou esse fallback na cópia)."""
    perfil = dados_usuario.get("perfil")
    if perfil in PERFIS_USUARIO:
        return perfil
    return "adm" if dados_usuario.get("admin") else PERFIL_PADRAO


def _sou_admin():
    return session.get("app_usuario_perfil") == "adm"


def _posso_operar():
    """Perfil 'visualizacao' é só leitura — nenhuma ação (importar, deletar,
    associar rastreador, enviar/gerenciar comando). 'analista' e 'adm' operam
    normalmente. Consultas/Listagens continuam liberadas pra todo mundo, por
    não mexerem em nada — só esse helper não cobre elas."""
    return session.get("app_usuario_perfil") != "visualizacao"


def requer_operador(view):
    """Decorator pras rotas de ação de Ferramentas Auxiliares (Importação,
    Deletar veículos, Associar rastreadores, Comandos — tanto o envio SMS
    quanto os modelos salvos) — barra o perfil 'visualizacao' antes de
    qualquer outra checagem da rota."""
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not _posso_operar():
            return jsonify(ok=False, error="Perfil de visualização não pode executar essa ação — apenas consultar."), 403
        return view(*args, **kwargs)
    return wrapper


def _marcar_foto_na_sessao(foto):
    # A versão entra na URL da foto (?v=...) no template: /api/app-usuario/foto
    # vai com cache de 5 min, então sem ela o navegador continuaria mostrando a
    # foto antiga no topbar depois de trocar e recarregar a página.
    session["app_usuario_tem_foto"] = bool(foto)
    session["app_usuario_foto_versao"] = zlib.crc32(foto.encode()) if foto else 0


# Etapas oficiais do Kanban de Implantação (Fase 1 só usa o campo pra guardar/exibir;
# a visão em Kanban propriamente dita é de uma fase seguinte).
IMPLANTACAO_ETAPAS = ["marco-1", "marco-2", "marco-3", "marco-4", "marco-5", "concluido"]
IMPLANTACAO_ETAPA_PADRAO = "marco-1"
# Marcos "marcáveis" (checkbox) — "concluido" fica de fora por ser o estado
# derivado quando os 5 abaixo estão marcados, não um marco em si. Fonte única
# (com prazos e nomes) em marcos_implantacao.py.
from marcos_implantacao import IMPLANTACAO_MARCOS  # noqa: E402


# Etapas oficiais do Kanban interno de uma tentativa de migração (mesmo racional
# das etapas de Implantação acima) — usado tanto pela coleção antiga quanto pela
# tentativa nova (definido aqui, antes das duas, pra não dar NameError em nenhuma).
# Colunas do Kanban de Migração desde 2026-12-14 (movimentação manual,
# arrastando o card; cada mudança vira acontecimento na Timeline). "paralisada"
# exige o motivo. Fonte única em migracao_etapas.py.
from migracao_etapas import MIGRACAO_ETAPAS, MIGRACAO_ETAPA_PADRAO  # noqa: E402,F401


# --- CLIENTES (lista única, Postgres — ver clientes_sql.py) ---
# Cada cliente tem um "estagio" = fase de vida (Onboarding -> Ongoing,
# sequencial, um só por vez). Desde 2026-12-01 a Implantação NÃO é mais
# fase: é uma trilha paralela ao onboarding (switch `implantado` + campo
# `implantador`). "implantacao" só existe em dado antigo e é lido como
# Onboarding. Migração também não é estágio — é condição paralela com
# histórico de tentativas (ver "migracoes_sql.py").
ESTAGIOS_CLIENTE = ["onboarding", "ongoing"]
ESTAGIO_CLIENTE_PADRAO = "onboarding"

# Campos complementares (só aparecem na tela de Editar/Configurar, não no
# cadastro rápido de "Criar Cliente").
MOMENTO_CLIENTE_OPCOES = [
    "Starter", "Capacitação", "Consultorias", "Maturação", "Operando", "Sumido",
    "Ir para o Ongoing", "Protestado", "Cancelado", "Implantado",
    "Travado por Infraestrutura", "Possível Cancelamento",
]


PERSONA_CLIENTE_OPCOES = [
    "Associação", "Central de alarme", "Cliente final", "Empreendedor",
    "Central de rastreamento", "Lobo solitário", "Provedor de internet",
]

# Estados do Brasil — fixo (não muda), por isso não depende de chamada
# externa nenhuma. Município já é o oposto (~5600 cidades, muda de vez em
# quando) — esse sim busca na API de Localidades do IBGE, com cache em
# memória (ver /api/localidades/municipios/<uf> mais abaixo).
ESTADOS_BRASIL = [
    {"sigla": "AC", "nome": "Acre"}, {"sigla": "AL", "nome": "Alagoas"},
    {"sigla": "AP", "nome": "Amapá"}, {"sigla": "AM", "nome": "Amazonas"},
    {"sigla": "BA", "nome": "Bahia"}, {"sigla": "CE", "nome": "Ceará"},
    {"sigla": "DF", "nome": "Distrito Federal"}, {"sigla": "ES", "nome": "Espírito Santo"},
    {"sigla": "GO", "nome": "Goiás"}, {"sigla": "MA", "nome": "Maranhão"},
    {"sigla": "MT", "nome": "Mato Grosso"}, {"sigla": "MS", "nome": "Mato Grosso do Sul"},
    {"sigla": "MG", "nome": "Minas Gerais"}, {"sigla": "PA", "nome": "Pará"},
    {"sigla": "PB", "nome": "Paraíba"}, {"sigla": "PR", "nome": "Paraná"},
    {"sigla": "PE", "nome": "Pernambuco"}, {"sigla": "PI", "nome": "Piauí"},
    {"sigla": "RJ", "nome": "Rio de Janeiro"}, {"sigla": "RN", "nome": "Rio Grande do Norte"},
    {"sigla": "RS", "nome": "Rio Grande do Sul"}, {"sigla": "RO", "nome": "Rondônia"},
    {"sigla": "RR", "nome": "Roraima"}, {"sigla": "SC", "nome": "Santa Catarina"},
    {"sigla": "SP", "nome": "São Paulo"}, {"sigla": "SE", "nome": "Sergipe"},
    {"sigla": "TO", "nome": "Tocantins"},
]
SIGLAS_ESTADOS_BRASIL = {e["sigla"] for e in ESTADOS_BRASIL}


def _dados_cliente(data):
    idcentral = str(data.get("idcentral", "")).strip()
    if not idcentral:
        return None
    cliente = str(data.get("cliente", "")).strip()
    try:
        valor_contrato = float(data.get("valor_contrato") or 0)
    except (TypeError, ValueError):
        valor_contrato = 0
    etapa = str(data.get("etapa", "")).strip()
    if etapa not in IMPLANTACAO_ETAPAS:
        etapa = IMPLANTACAO_ETAPA_PADRAO
    estagio = str(data.get("estagio", "")).strip()
    if estagio not in ESTAGIOS_CLIENTE:  # inclui o legado "implantacao"
        estagio = ESTAGIO_CLIENTE_PADRAO
    momento = str(data.get("momento", "")).strip()
    if momento not in MOMENTO_CLIENTE_OPCOES:
        momento = ""
    persona = str(data.get("persona", "")).strip()
    if persona not in PERSONA_CLIENTE_OPCOES:
        persona = ""
    estado = str(data.get("estado", "")).strip().upper()
    if estado not in SIGLAS_ESTADOS_BRASIL:
        estado = ""
    return {
        "idcentral": idcentral,
        "cliente": cliente,
        # False só quando o cliente nasceu pela tela de Migração e não tem par
        # na Implantação (ver POST /api/clientes chamado por lá) — controla o
        # menu enxuto da Ficha (sem Implantação/Marcos) e some do Kanban de
        # Implantação. Cliente criado pela Implantação de verdade nunca manda
        # esse campo, então cai no default True.
        "tem_implantacao": bool(data.get("tem_implantacao", True)),
        "data_entrada": str(data.get("data_entrada", "")).strip(),
        "objetivo": str(data.get("objetivo", "")).strip(),
        "descricao_implantacao": str(data.get("descricao_implantacao", "")).strip(),
        "valor_contrato": valor_contrato,
        "csm": str(data.get("csm", "")).strip(),
        "implantador": str(data.get("implantador", "")).strip(),
        "etapa": etapa,
        # Só é escrito de verdade pelo endpoint de marcos (PUT .../marcos) —
        # aqui o padrão é [] num cliente novo; editar_cliente restaura o
        # valor já salvo pra não resetar o progresso a cada edição comum.
        "marcos_concluidos": [m for m in (data.get("marcos_concluidos") or []) if m in IMPLANTACAO_MARCOS],
        "estagio": estagio,
        "momento": momento,
        # Sem "flag" (2026-12-05): a flag do cliente é derivada da ocorrência
        # aberta e só muda por flags_sql — formulário/importação não gravam.
        # Vendedor ainda é texto livre — vira lista suspensa quando a base de
        # funcionários com a tag "Comercial" for integrada (ainda não existe).
        "vendedor": str(data.get("vendedor", "")).strip(),
        "persona": persona,
        "decisor_nome": str(data.get("decisor_nome", "")).strip(),
        "decisor_whatsapp": str(data.get("decisor_whatsapp", "")).strip(),
        # Localização do CLIENTE (não do decisor) — ver docs/HISTORICO_DECISOES.md.
        "estado": estado,
        # Cidade não é validada contra uma lista fixa — vem da API do IBGE,
        # filtrada pelo estado, mas o valor final salvo é só o nome mesmo.
        "cidade": str(data.get("cidade", "")).strip(),
        # Código de associação usado por sistemas externos (ex. Suporte) —
        # só perfil adm pode gravar (trava aplicada na rota de editar, não
        # aqui: aqui só extrai o que veio no payload).
        "codigo_idcentral": str(data.get("codigo_idcentral", "")).strip(),
    }


# Cache curto de respostas de listagem. No Firestore cada documento lido é uma
# leitura cobrada: a lista de clientes inteira era lida a cada abertura do
# Dashboard (tela inicial), de Implantação e da busca. Com 60s de validade, as
# aberturas seguidas saem da memória. Qualquer escrita em /api/ zera o cache do
# processo (ver _cache_api_invalidar), então ninguém vê dado velho depois de
# salvar. Com mais de um worker do gunicorn, cada um tem o seu — o TTL limita o
# atraso entre eles.
CACHE_API_TTL_SEGUNDOS = 60
_CACHE_API = {}
_CACHE_API_LOCK = threading.Lock()


def _cache_api_obter(chave, carregar, ttl=CACHE_API_TTL_SEGUNDOS):
    agora = time.time()
    with _CACHE_API_LOCK:
        entrada = _CACHE_API.get(chave)
        if entrada and agora - entrada[0] < ttl:
            return entrada[1]
    valor = carregar()
    with _CACHE_API_LOCK:
        _CACHE_API[chave] = (time.time(), valor)
    return valor


# Cliente em Ongoing já está implantado: Ongoing vem depois do onboarding,
# que corre em paralelo à implantação. Onboarding NÃO trava mais o switch
# (desde 2026-12-01 a implantação é trilha paralela). Aplicado no backend
# (criar/editar cliente); desmarcar "implantado" em Ongoing é recusado.
FASES_SEMPRE_IMPLANTADO = ("ongoing",)


def _usuario_autor():
    return (session.get("app_usuario_id"),
            session.get("app_usuario_responsavel") or session.get("app_usuario_nome", ""))


def _normalizar_texto_planilha(txt):
    txt = unicodedata.normalize("NFKD", str(txt or "")).encode("ascii", "ignore").decode("ascii")
    return txt.strip().lower()


def _parse_data_planilha(txt):
    """"22/07/2026" -> "2026-07-22" (formato que o resto do app usa)."""
    partes = str(txt or "").strip().split("/")
    if len(partes) != 3:
        return ""
    dia, mes, ano = partes
    if not (dia.isdigit() and mes.isdigit() and ano.isdigit() and len(ano) == 4):
        return ""
    return f"{ano}-{mes.zfill(2)}-{dia.zfill(2)}"


def _parse_valor_planilha(txt):
    """"R$ 1.234,56" -> 1234.56. "-" ou vazio -> 0.0."""
    txt = str(txt or "").strip()
    if not txt or txt == "-":
        return 0.0
    negativo = txt.startswith("-")
    limpo = txt.replace("R$", "").replace("-", "").strip().replace(".", "").replace(",", ".")
    try:
        valor = float(limpo)
    except ValueError:
        return 0.0
    return -valor if negativo else valor


# Sincronização da Wootric: roda em thread de fundo, no máximo uma vez a
# cada _WOOTRIC_SYNC_INTERVALO_SEGUNDOS por processo (gunicorn tem vários
# workers — cada um sincroniza por conta própria, o intervalo evita que
# todos batam na API da Wootric ao mesmo tempo a cada Ficha aberta). Uma
# trava evita duas sincronizações simultâneas no mesmo worker.
_WOOTRIC_SYNC_INTERVALO_SEGUNDOS = 300  # 5 min
_wootric_sync_estado = {"ultima_vez": 0.0, "em_andamento": False}
_wootric_sync_lock = threading.Lock()


def sincronizar_avaliacoes_wootric():
    """Busca na Wootric só o que mudou desde a última sincronização (cursor =
    avaliação mais recente já salva, com 5 min de folga pra cobrir respostas
    "updated" depois de criadas) e grava em wootric_avaliacoes. Tabela vazia
    (primeira vez) = sem cursor, traz o que der dentro do teto de 1500
    respostas da API (ver docstring de wootric_api.buscar_respostas_desde)."""
    ultima = wootric_sql.data_mais_recente()
    cursor = (ultima.timestamp() - 300) if ultima else None
    respostas = wootric_api.buscar_respostas_desde(cursor)
    novas, atualizadas, sem_idcentral, novas_respostas = wootric_sql.upsert_respostas(respostas)
    for resposta in novas_respostas:
        cliente = clientes_sql.buscar_cliente_por_idcentral_wootric(resposta["idcentral"])
        if not cliente:
            continue
        destino = wootric_sql.destinatarios_nps(cliente["id"])
        texto = f"{cliente['cliente']}, sem implantador, respondeu uma avaliação de NPS" if destino["sem_implantador"] else None
        for usuario_id in destino["ids"]:
            _notificar(usuario_id, "nps", entidade_tipo="cliente", entidade_id=cliente["id"], texto=texto)
    return {"buscadas": len(respostas), "novas": novas, "atualizadas": atualizadas, "sem_idcentral": sem_idcentral}


def _disparar_sync_wootric_em_segundo_plano():
    """Não bloqueia quem chamou — dispara a thread e devolve na hora. Erro de
    sincronização só fica pra próxima tentativa (próxima Ficha aberta depois
    do intervalo), nunca aparece pra quem está vendo a Ficha agora (ela já
    está lendo dados da tabela local, que continuam os últimos sincronizados
    com sucesso)."""
    def _rodar():
        try:
            sincronizar_avaliacoes_wootric()
        except wootric_api.WootricApiError:
            pass  # próxima tentativa tenta de novo sozinha; não há quem avisar aqui
        finally:
            with _wootric_sync_lock:
                _wootric_sync_estado["em_andamento"] = False
                _wootric_sync_estado["ultima_vez"] = time.time()

    with _wootric_sync_lock:
        if _wootric_sync_estado["em_andamento"]:
            return
        if time.time() - _wootric_sync_estado["ultima_vez"] < _WOOTRIC_SYNC_INTERVALO_SEGUNDOS:
            return
        _wootric_sync_estado["em_andamento"] = True
    threading.Thread(target=_rodar, daemon=True).start()


# --- NOTIFICAÇÕES (sininho) ---
# Sem pop-up de propósito (decisão do usuário) — só acumula no contador de
# não lidas até a pessoa abrir o painel. `notificacoes_sql.criar_notificacao`
# já ignora notificar quem gerou o próprio evento (ver lá), então os pontos
# de disparo abaixo não precisam checar isso de novo.
NOTIFICACAO_TEXTOS = {
    "tarefa_criada": lambda n: f"{n} criou uma tarefa pra você",
    "tarefa_prazo_3d": lambda n: "Uma tarefa sua vence em 3 dias",
    "tarefa_prazo_1d": lambda n: "Uma tarefa sua vence em 1 dia",
    "tarefa_prazo_hoje": lambda n: "Uma tarefa sua vence hoje",
    "tarefa_atrasada": lambda n: "Uma tarefa sua está atrasada",
    "tarefa_concluida": lambda n: f"{n} concluiu uma tarefa que você criou",
    "tarefa_cancelada": lambda n: f"{n} cancelou uma tarefa que você criou",
    # Troca direta Concluída <-> Cancelada; a rota passa o texto completo
    # ("Tarefa “X” mudou de Concluída para Cancelada por Fulano").
    "tarefa_desfecho_trocado": lambda n: f"{n} mudou o desfecho de uma tarefa que você criou",
    "tarefa_comentario": lambda n: f"{n} comentou numa tarefa",
    "tarefa_mencao": lambda n: f"{n} te marcou num comentário de tarefa",
    "nps": lambda n: "Seu cliente respondeu uma avaliação de NPS",
    "mencao": lambda n: f"{n} te marcou numa publicação do Feed",
    "comentario": lambda n: f"{n} comentou na sua publicação",
    "curtida": lambda n: f"{n} curtiu sua publicação",
    "flag": lambda n: f"{n} te chamou numa flag",
}


def _notificar(usuario_id, tipo, entidade_tipo="", entidade_id=None, origem_usuario_id=None, origem_usuario_nome="",
               detalhe="", complemento="", texto=None):
    """`texto` substitui o texto padrão do tipo (NOTIFICACAO_TEXTOS)."""
    if texto is None:
        texto = NOTIFICACAO_TEXTOS[tipo](origem_usuario_nome) + complemento
        if detalhe:
            texto = f"{texto}: “{detalhe}”"
    notificacoes_sql.criar_notificacao(
        usuario_id, tipo, texto, entidade_tipo=entidade_tipo, entidade_id=entidade_id,
        origem_usuario_id=origem_usuario_id, origem_usuario_nome=origem_usuario_nome,
    )


def _data_valida(data_str):
    partes = str(data_str or "").strip().split("-")
    return len(partes) == 3 and all(p.isdigit() for p in partes) and len(partes[0]) == 4


STATUS_MIGRACAO_PADRAO = "em_andamento"


def _usuario_atual_nome():
    return session.get("app_usuario_responsavel") or session.get("app_usuario_nome", "")


def _para_int(valor):
    try:
        return int(float(valor))
    except (TypeError, ValueError):
        return 0


def _usuario_id_sessao():
    """Id do usuário logado como texto (jobs/uploads temporários), ou None."""
    usuario_id = session.get("app_usuario_id")
    return str(usuario_id) if usuario_id else None


def resposta_status_job(job_id, tipo):
    """Resposta padrão das rotas /status/<job_id> (ver jobs_sql.py): 404 se
    o job não existe ou é de outro tipo; senão o mesmo JSON dos dicionários
    antigos, com `?logs_desde=N` opcional para devolver só logs novos."""
    job = jobs_sql.buscar(job_id, tipo=tipo)
    if job is None:
        return jsonify(ok=False, error="Job não encontrado."), 404
    logs_desde = max(_para_int(request.args.get("logs_desde")), 0)
    return jsonify(ok=True, **jobs_sql.montar_status(job, logs_desde))


STATUS_VEICULO_VALIDOS = ["Aguardando", "Enviar", "Enviado", "Migrado", "Cancelado", "Sem rastreador"]
