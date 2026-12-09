"""Acesso SQL aos templates de perfil de acesso (tabela perfis_acesso) e aos
dados de acesso de um usuário — regras em permissoes.py."""
from sqlalchemy import func

from db_sql import obter_sessao, obter_sessao_leitura
from models import PerfilAcesso, Usuario
import permissoes


class PerfilAcessoInvalido(ValueError):
    """Nome vazio/repetido, área desconhecida, permissões fora do catálogo."""


def _nome_usuario(u):
    completo = " ".join(p for p in ((u.nome or "").strip(), (u.sobrenome or "").strip()) if p)
    return completo or u.nome_responsavel or u.usuario


def _para_dict(perfil, usuarios=None):
    perms = permissoes.normalizar_permissoes(perfil.permissoes)
    d = {
        "id": perfil.id,
        "nome": perfil.nome,
        "descricao": perfil.descricao or "",
        "area": perfil.area,
        "permissoes": perms,
        "n_abas": len(permissoes.abas_de_permissoes(perms)),
        "atualizado_em": perfil.atualizado_em.isoformat() if perfil.atualizado_em else "",
    }
    if usuarios is not None:
        d["usuarios"] = usuarios
        d["n_usuarios"] = len(usuarios)
    return d


def _usuarios_por_perfil(sessao, perfil_id=None):
    """{perfil_id: [{id, nome, personalizado}]} — inclui quem é personalizado
    "baseado em" o template (continua ligado e bloqueia a exclusão)."""
    consulta = sessao.query(Usuario).filter(Usuario.perfil_acesso_id.isnot(None))
    if perfil_id is not None:
        consulta = consulta.filter(Usuario.perfil_acesso_id == perfil_id)
    saida = {}
    for u in consulta.all():
        saida.setdefault(u.perfil_acesso_id, []).append({
            "id": u.id, "nome": _nome_usuario(u),
            "personalizado": u.permissoes_personalizadas is not None,
        })
    for lista in saida.values():
        lista.sort(key=lambda x: x["nome"].lower())
    return saida


def listar():
    with obter_sessao_leitura() as sessao:
        por_perfil = _usuarios_por_perfil(sessao)
        perfis = sessao.query(PerfilAcesso).order_by(func.lower(PerfilAcesso.nome)).all()
        return [_para_dict(p, por_perfil.get(p.id, [])) for p in perfis]


def obter(perfil_id):
    with obter_sessao_leitura() as sessao:
        perfil = sessao.get(PerfilAcesso, perfil_id)
        if not perfil:
            return None
        return _para_dict(perfil, _usuarios_por_perfil(sessao, perfil_id).get(perfil_id, []))


def existe(perfil_id):
    with obter_sessao_leitura() as sessao:
        return sessao.get(PerfilAcesso, perfil_id) is not None


def _validar(sessao, nome, area, perms, areas_validas, ignorar_id=None):
    nome = (nome or "").strip()
    if not nome:
        raise PerfilAcessoInvalido("Informe o nome do template.")
    repetido = sessao.query(PerfilAcesso.id).filter(func.lower(PerfilAcesso.nome) == nome.lower())
    if ignorar_id is not None:
        repetido = repetido.filter(PerfilAcesso.id != ignorar_id)
    if repetido.first():
        raise PerfilAcessoInvalido(f'Já existe um template chamado "{nome}".')
    area = (area or "").strip() or None
    if area is not None and area not in areas_validas:
        raise PerfilAcessoInvalido(f"Área inválida: {area}.")
    try:
        perms = permissoes.validar_permissoes(perms if perms is not None else {})
    except permissoes.PermissoesInvalidas as e:
        raise PerfilAcessoInvalido(str(e)) from e
    return nome, area, perms


def criar(nome, descricao, area, perms, areas_validas):
    with obter_sessao() as sessao:
        nome, area, perms = _validar(sessao, nome, area, perms, areas_validas)
        novo = PerfilAcesso(nome=nome, descricao=(descricao or "").strip(), area=area, permissoes=perms)
        sessao.add(novo)
        sessao.flush()
        return _para_dict(novo, [])


def editar(perfil_id, nome, descricao, area, perms, areas_validas):
    with obter_sessao() as sessao:
        perfil = sessao.get(PerfilAcesso, perfil_id)
        if not perfil:
            return None
        nome, area, perms = _validar(sessao, nome, area, perms, areas_validas, ignorar_id=perfil_id)
        perfil.nome = nome
        perfil.descricao = (descricao or "").strip()
        perfil.area = area
        perfil.permissoes = perms
        sessao.flush()
        return _para_dict(perfil, _usuarios_por_perfil(sessao, perfil_id).get(perfil_id, []))


def excluir(perfil_id):
    """(True, []) excluído; (False, usuarios) em uso — não exclui;
    (None, []) não existe."""
    with obter_sessao() as sessao:
        perfil = sessao.get(PerfilAcesso, perfil_id)
        if not perfil:
            return None, []
        usuarios = _usuarios_por_perfil(sessao, perfil_id).get(perfil_id, [])
        if usuarios:
            return False, usuarios
        sessao.delete(perfil)
        return True, []


def nomes_por_id():
    with obter_sessao_leitura() as sessao:
        return dict(sessao.query(PerfilAcesso.id, PerfilAcesso.nome).all())


def dados_de_acesso(usuario_id):
    """O que permissoes.abas_efetivas precisa, lido do banco a cada chamada.
    None se o usuário não existe."""
    if not usuario_id:
        return None
    with obter_sessao_leitura() as sessao:
        u = sessao.get(Usuario, usuario_id)
        if not u:
            return None
        template = sessao.get(PerfilAcesso, u.perfil_acesso_id) if u.perfil_acesso_id else None
        return {
            "perfil": u.perfil,
            "permissoes_personalizadas": u.permissoes_personalizadas,
            "tem_template": template is not None,
            "permissoes_template": template.permissoes if template else None,
        }
