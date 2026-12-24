"""Templates pessoais de mensagem ("Meus templates", aba Ações da Ficha).

Toda função recebe o `usuario_id` do dono e só enxerga os templates dele: o de
outra pessoa é tratado como inexistente (404), inclusive para admin. Sem
auditoria: é conteúdo pessoal, não uma ação no cliente."""
from sqlalchemy import select

import db_sql
from models import MensagemTemplate

CANAIS = ("email", "whatsapp")
NOME_MAX = 100
ASSUNTO_MAX = 200
CORPO_MAX = 5000


class TemplateErro(ValueError):
    def __init__(self, mensagem, status=400):
        super().__init__(mensagem)
        self.status = status


def _para_dict(t):
    return {"id": t.id, "nome": t.nome, "canal": t.canal, "assunto": t.assunto, "corpo": t.corpo}


def _texto(dados, campo):
    valor = dados.get(campo)
    return valor.replace("\r\n", "\n").strip() if isinstance(valor, str) else ""


def _validar(dados):
    canal = dados.get("canal")
    if canal not in CANAIS:
        raise TemplateErro("Escolha o canal: e-mail ou WhatsApp.")
    limpo = {
        "nome": " ".join(_texto(dados, "nome").split()),
        "canal": canal,
        "assunto": " ".join(_texto(dados, "assunto").split()) if canal == "email" else "",
        "corpo": _texto(dados, "corpo"),
    }
    if not limpo["nome"]:
        raise TemplateErro("Informe o nome do template.")
    if canal == "email" and not limpo["assunto"]:
        raise TemplateErro("Informe o assunto do e-mail.")
    if not limpo["corpo"]:
        raise TemplateErro("Escreva a mensagem.")
    for campo, rotulo, limite in (("nome", "O nome", NOME_MAX), ("assunto", "O assunto", ASSUNTO_MAX),
                                  ("corpo", "A mensagem", CORPO_MAX)):
        if len(limpo[campo]) > limite:
            raise TemplateErro(f"{rotulo} pode ter até {limite} caracteres.")
    return limpo


def _do_dono(sessao, usuario_id, template_id):
    t = sessao.get(MensagemTemplate, template_id)
    if t is None or t.usuario_id != usuario_id:
        raise TemplateErro("Template não encontrado.", 404)
    return t


def _conferir_nome(sessao, usuario_id, nome, exceto=None):
    # Compara em Python: o lower() do SQLite não trata acento.
    outros = sessao.execute(select(MensagemTemplate.id, MensagemTemplate.nome)
                            .where(MensagemTemplate.usuario_id == usuario_id))
    if any(i != exceto and n.casefold() == nome.casefold() for i, n in outros):
        raise TemplateErro("Você já tem um template com esse nome.", 409)


def listar(usuario_id):
    with db_sql.obter_sessao_leitura() as s:
        itens = [_para_dict(t) for t in s.scalars(
            select(MensagemTemplate).where(MensagemTemplate.usuario_id == usuario_id))]
    return sorted(itens, key=lambda t: t["nome"].casefold())


def criar(usuario_id, dados):
    limpo = _validar(dados)
    with db_sql.obter_sessao() as s:
        _conferir_nome(s, usuario_id, limpo["nome"])
        t = MensagemTemplate(usuario_id=usuario_id, **limpo)
        s.add(t)
        s.flush()
        return _para_dict(t)


def editar(usuario_id, template_id, dados):
    with db_sql.obter_sessao() as s:
        t = _do_dono(s, usuario_id, template_id)
        limpo = _validar(dados)
        _conferir_nome(s, usuario_id, limpo["nome"], exceto=t.id)
        for campo, valor in limpo.items():
            setattr(t, campo, valor)
        s.flush()
        return _para_dict(t)


def excluir(usuario_id, template_id):
    with db_sql.obter_sessao() as s:
        s.delete(_do_dono(s, usuario_id, template_id))
