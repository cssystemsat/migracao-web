"""Chaves da API externa guardadas no banco (Configurações → Integrações →
API → Chaves, 2026-12-09). Ver models.ApiChave e rotas/api_externa.py.

- A chave é gerada aqui (secrets.token_urlsafe(32)) e devolvida UMA vez,
  por `criar_chave`. No banco ficam só o SHA-256 e o prefixo.
- `consumidor_da_chave` compara o hash recebido com o de cada chave ativa
  usando hmac.compare_digest (todas, sem parar no primeiro acerto).
- `registrar_uso` grava `ultimo_uso_em` no máximo a cada 5 minutos por
  chave: pula se o valor lido já é recente e, na gravação, o UPDATE só
  acontece se o valor no banco continuar antigo (vários workers).
"""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, update
from sqlalchemy.exc import IntegrityError

from db_sql import obter_sessao, obter_sessao_leitura
from models import ApiChave

TAMANHO_PREFIXO = 6
INTERVALO_ULTIMO_USO = timedelta(minutes=5)
NOME_MAX = 60


class NomeInvalidoError(ValueError):
    pass


class NomeEmUsoError(ValueError):
    """Já existe chave ATIVA com esse nome."""


def hash_chave(chave):
    return hashlib.sha256(chave.encode("utf-8")).hexdigest()


def normalizar_nome(nome):
    return (nome or "").strip().lower()


def _utc(valor):
    """SQLite devolve datetime sem fuso; trata como UTC."""
    if valor is None:
        return None
    return valor if valor.tzinfo else valor.replace(tzinfo=timezone.utc)


def _iso(valor):
    valor = _utc(valor)
    return valor.isoformat() if valor else None


def _para_dict(c):
    """Para a listagem: NUNCA inclui hash nem chave."""
    return {
        "id": c.id,
        "nome": c.nome,
        "prefixo": c.prefixo,
        "criada_em": _iso(c.criada_em),
        "criada_por": c.criada_por_nome,
        "revogada_em": _iso(c.revogada_em),
        "revogada_por": c.revogada_por_nome,
        "ultimo_uso_em": _iso(c.ultimo_uso_em),
        "ativa": c.revogada_em is None,
    }


def validar_nome(nome):
    nome = (nome or "").strip()
    if not nome:
        raise NomeInvalidoError("Informe o nome do sistema.")
    if len(nome) > NOME_MAX:
        raise NomeInvalidoError(f"Nome com no máximo {NOME_MAX} caracteres.")
    return nome


def criar_chave(nome, autor_id="", autor_nome=""):
    """Cria a chave e devolve (dict da listagem, chave em texto). A chave em
    texto só existe nesta resposta."""
    nome = validar_nome(nome)
    nome_norm = normalizar_nome(nome)
    chave = secrets.token_urlsafe(32)
    try:
        with obter_sessao() as sessao:
            existe = (sessao.query(ApiChave.id)
                      .filter(ApiChave.nome_norm == nome_norm, ApiChave.revogada_em.is_(None)).first())
            if existe:
                raise NomeEmUsoError(f'Já existe uma chave ativa para "{nome}". Revogue a atual antes de criar outra.')
            registro = ApiChave(nome=nome, nome_norm=nome_norm, hash_chave=hash_chave(chave),
                                prefixo=chave[:TAMANHO_PREFIXO], criada_por_id=autor_id or "",
                                criada_por_nome=autor_nome or "")
            sessao.add(registro)
            sessao.flush()
            item = _para_dict(registro)
    except IntegrityError:
        # Corrida entre dois admins criando o mesmo nome: o índice único barra.
        raise NomeEmUsoError(f'Já existe uma chave ativa para "{nome}".')
    return item, chave


def revogar_chave(chave_id, autor_id="", autor_nome=""):
    """(dict, revogou_agora). (None, False) se não existe; chave já revogada
    fica como está (revogou_agora=False)."""
    with obter_sessao() as sessao:
        registro = sessao.get(ApiChave, chave_id)
        if not registro:
            return None, False
        revogou = registro.revogada_em is None
        if revogou:
            registro.revogada_em = datetime.now(timezone.utc)
            registro.revogada_por_id = autor_id or ""
            registro.revogada_por_nome = autor_nome or ""
            sessao.flush()
        return _para_dict(registro), revogou


def listar_chaves():
    """Ativas primeiro, depois revogadas; cada grupo da mais nova para a mais antiga."""
    with obter_sessao_leitura() as sessao:
        chaves = sessao.query(ApiChave).all()
        lista = [_para_dict(c) for c in chaves]
    ativas = sorted([c for c in lista if c["ativa"]], key=lambda c: c["criada_em"] or "", reverse=True)
    revogadas = sorted([c for c in lista if not c["ativa"]], key=lambda c: c["criada_em"] or "", reverse=True)
    return ativas + revogadas


def nomes_ativos():
    with obter_sessao_leitura() as sessao:
        return [n for (n,) in sessao.query(ApiChave.nome).filter(ApiChave.revogada_em.is_(None))]


def consumidor_da_chave(chave_recebida):
    """(id, nome, ultimo_uso_em) da chave ativa que bate, ou None."""
    recebido = hash_chave(chave_recebida)
    with obter_sessao_leitura() as sessao:
        ativas = (sessao.query(ApiChave.id, ApiChave.nome, ApiChave.hash_chave, ApiChave.ultimo_uso_em)
                  .filter(ApiChave.revogada_em.is_(None)).all())
    achado = None
    for chave_id, nome, h, ultimo_uso in ativas:
        if hmac.compare_digest(h.encode(), recebido.encode()):
            achado = (chave_id, nome, _utc(ultimo_uso))
    return achado


def registrar_uso(chave_id, ultimo_uso_lido, agora=None):
    """Grava ultimo_uso_em se o último registro tem mais de 5 min. Devolve
    True se gravou."""
    agora = agora or datetime.now(timezone.utc)
    limite = agora - INTERVALO_ULTIMO_USO
    if ultimo_uso_lido is not None and ultimo_uso_lido > limite:
        return False
    with obter_sessao() as sessao:
        resultado = sessao.execute(
            update(ApiChave)
            .where(ApiChave.id == chave_id,
                   or_(ApiChave.ultimo_uso_em.is_(None), ApiChave.ultimo_uso_em <= limite))
            .values(ultimo_uso_em=agora)
        )
        return resultado.rowcount > 0
