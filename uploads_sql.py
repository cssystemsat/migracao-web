"""Arquivos enviados numa etapa e usados na seguinte (tabela
`uploads_temporarios`, 2026-12-09). Ver models.UploadTemporario.

Substitui os dicionários *_UPLOADS em memória (sumiam num restart e não
funcionavam com mais de um worker do gunicorn):

- `guardar` na rota de upload/preview devolve o file_id;
- `consumir` na rota de executar/confirmar lê E apaga (um uso só);
- `ler` lê sem apagar (validador: dá pra rodar de novo com outro tipo);
- tudo com mais de VALIDADE some: `limpar_antigos` roda a cada `guardar`, e
  um upload vencido não é devolvido mesmo que a limpeza ainda não tenha
  passado.

Só quem enviou consegue usar o arquivo (mesmo `usuario_id`).
"""
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select

from db_sql import obter_sessao, obter_sessao_leitura
from models import UploadTemporario

VALIDADE = timedelta(hours=1)


def _agora():
    return datetime.now(timezone.utc)


def guardar(tipo, usuario_id, conteudo=None, dados=None):
    """Guarda os bytes do arquivo (`conteudo`) e/ou o que já foi extraído
    dele (`dados`, JSON). Devolve o file_id."""
    limpar_antigos()
    file_id = uuid.uuid4().hex
    with obter_sessao() as sessao:
        sessao.add(UploadTemporario(id=file_id, tipo=tipo, conteudo=conteudo, dados=dados,
                                    usuario_id=usuario_id or None, criado_em=_agora()))
    return file_id


def _filtro(file_id, tipo, usuario_id):
    return (
        UploadTemporario.id == str(file_id or ""),
        UploadTemporario.tipo == tipo,
        UploadTemporario.usuario_id.is_(None) if not usuario_id else UploadTemporario.usuario_id == usuario_id,
        UploadTemporario.criado_em >= _agora() - VALIDADE,
    )


def _como_dict(upload):
    return {"conteudo": upload.conteudo, "dados": upload.dados}


def ler(file_id, tipo, usuario_id):
    """{"conteudo", "dados"} ou None (não existe, outro tipo/usuário, vencido)."""
    with obter_sessao_leitura() as sessao:
        upload = sessao.scalar(select(UploadTemporario).where(*_filtro(file_id, tipo, usuario_id)))
        return _como_dict(upload) if upload else None


def consumir(file_id, tipo, usuario_id):
    """Como `ler`, mas apaga: o mesmo arquivo não roda duas vezes (nem em
    dois cliques seguidos, já que só um DELETE encontra a linha)."""
    with obter_sessao() as sessao:
        upload = sessao.scalar(select(UploadTemporario).where(*_filtro(file_id, tipo, usuario_id)))
        if upload is None:
            return None
        dados = _como_dict(upload)
        apagados = sessao.execute(delete(UploadTemporario).where(UploadTemporario.id == upload.id)).rowcount
        return dados if apagados == 1 else None


def limpar_antigos(validade=VALIDADE):
    with obter_sessao() as sessao:
        return sessao.execute(
            delete(UploadTemporario).where(UploadTemporario.criado_em < _agora() - validade)
        ).rowcount
