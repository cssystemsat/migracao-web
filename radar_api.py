"""Cliente HTTP da API de integrações do Radar (sistema do Treinamento) —
2026-12-14. Documentação: GET na própria URL base (sem chave). Ver
docs/DOCUMENTACAO_TECNICA.md, seção "Integração com o Radar".

Configuração (variáveis de ambiente, lidas a cada chamada):
- RADAR_API_URL (padrão https://radar.systemsat.com.br/api/integracoes/v1)
- RADAR_API_CHAVE: chave com ocorrencias:ler e ocorrencias:atualizar. Sem
  ela a integração fica desligada (configurado() == False).

Nunca loga nem devolve a chave. Erro do Radar ({"erro": {"codigo",
"mensagem"}}) vira RadarErro com status/código/mensagem legível. 429:
respeita o Retry-After uma vez e desiste; 503: tenta de novo uma vez.
"""
import os
import time

import requests

URL_PADRAO = "https://radar.systemsat.com.br/api/integracoes/v1"
_TIMEOUT_SEGUNDOS = 10
_RETRY_AFTER_MAXIMO = 30  # não prende a thread por mais que isso
_ESPERA_503 = 2
LIMITE_PAGINA = 500


class RadarErro(Exception):
    """Erro de comunicação com o Radar — `str(err)` já é texto pra tela."""

    def __init__(self, mensagem, status=None, codigo=""):
        super().__init__(mensagem)
        self.status = status
        self.codigo = codigo or ""


def url_base():
    return (os.environ.get("RADAR_API_URL") or URL_PADRAO).rstrip("/")


def _chave():
    return (os.environ.get("RADAR_API_CHAVE") or "").strip()


def configurado():
    return bool(_chave())


def _erro_da_resposta(resp):
    codigo, mensagem = "", ""
    try:
        erro = (resp.json() or {}).get("erro") or {}
        codigo = str(erro.get("codigo") or "")
        mensagem = str(erro.get("mensagem") or "")
    except ValueError:
        pass
    padrao = {
        400: "Requisição recusada pelo Radar",
        401: "Chave do Radar ausente, inválida ou revogada",
        403: "A chave do Radar não tem permissão para essa ação",
        404: "Não encontrado no Radar",
        429: "Limite de requisições ao Radar excedido — tente de novo em instantes",
        503: "Radar temporariamente indisponível — tente de novo em instantes",
    }.get(resp.status_code, f"Erro na API do Radar (status {resp.status_code})")
    return RadarErro(mensagem or padrao, status=resp.status_code, codigo=codigo)


def _segundos_retry_after(resp):
    try:
        return min(_RETRY_AFTER_MAXIMO, max(0.0, float(resp.headers.get("Retry-After") or 1)))
    except ValueError:
        return 1.0


def _requisitar(metodo, caminho, params=None, corpo=None):
    chave = _chave()
    if not chave:
        raise RadarErro("Integração com o Radar não configurada (RADAR_API_CHAVE).", codigo="nao_configurado")
    url = f"{url_base()}{caminho}"
    headers = {"Authorization": f"Bearer {chave}", "Accept": "application/json"}
    ja_esperou_429 = ja_tentou_503 = False
    while True:
        try:
            resp = requests.request(metodo, url, headers=headers, params=params, json=corpo, timeout=_TIMEOUT_SEGUNDOS)
        except requests.RequestException as err:
            # Sem a URL completa com query nem cabeçalhos: só o tipo do erro.
            raise RadarErro(f"Falha de conexão com o Radar ({type(err).__name__}).") from err
        if resp.status_code == 429 and not ja_esperou_429:
            ja_esperou_429 = True
            time.sleep(_segundos_retry_after(resp))
            continue
        if resp.status_code == 503 and not ja_tentou_503:
            ja_tentou_503 = True
            time.sleep(_ESPERA_503)
            continue
        if not resp.ok:
            raise _erro_da_resposta(resp)
        try:
            return resp.status_code, (resp.json() or {})
        except ValueError as err:
            raise RadarErro("O Radar devolveu uma resposta que não é JSON.", status=resp.status_code) from err


def _seg(valor):
    return requests.utils.quote(str(valor), safe="")


def buscar_central(id_central):
    """GET /centrais/{idCentral} -> {"idCentral", "clientes": [...]}."""
    return _requisitar("GET", f"/centrais/{_seg(id_central)}")[1]


def listar_ocorrencias(id_central, desde=None):
    """Todas as ocorrências da central (percorre as páginas com limite 500).
    `desde`: ISO 8601 (só criadas/alteradas a partir dali)."""
    todas, pagina = [], 1
    while True:
        params = {"pagina": pagina, "limite": LIMITE_PAGINA}
        if desde:
            params["desde"] = desde
        dados = _requisitar("GET", f"/centrais/{_seg(id_central)}/ocorrencias", params=params)[1]
        lote = dados.get("ocorrencias") or []
        todas.extend(lote)
        total = dados.get("total")
        if not lote or len(lote) < LIMITE_PAGINA or (isinstance(total, int) and len(todas) >= total):
            return todas
        pagina += 1


def buscar_ocorrencia(ocorrencia_id):
    return _requisitar("GET", f"/ocorrencias/{_seg(ocorrencia_id)}")[1].get("ocorrencia")


def registrar_atualizacao(ocorrencia_id, descricao, autor=None, id_externo=None):
    """POST /ocorrencias/{id}/atualizacoes -> {"criada": bool, "ocorrencia"}.
    201 = criada; 200 = idExterno já existia (nada mudou)."""
    corpo = {"descricao": descricao}
    if autor:
        corpo["autor"] = autor[:120]
    if id_externo:
        corpo["idExterno"] = id_externo
    status, dados = _requisitar("POST", f"/ocorrencias/{_seg(ocorrencia_id)}/atualizacoes", corpo=corpo)
    dados.setdefault("criada", status == 201)
    return dados


def listar_eventos(depois=0, limite=LIMITE_PAGINA):
    """GET /eventos?depois=<n> -> {"eventos": [...], "proximo": cursor}."""
    return _requisitar("GET", "/eventos", params={"depois": int(depois or 0), "limite": limite})[1]


def numero_do_evento(id_evento):
    """"evt_381" -> 381 (aceita 381 / "381"). None se não reconhecer."""
    texto = str(id_evento or "").strip()
    if texto.startswith("evt_"):
        texto = texto[4:]
    return int(texto) if texto.isdigit() else None
