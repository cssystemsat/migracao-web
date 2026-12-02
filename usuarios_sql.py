"""Acesso SQL a login/usuários (Postgres) — substitui o que antes lia/escrevia
direto na coleção "app_usuarios" do Firestore em app.py (ver
docs/HISTORICO_DECISOES.md).

Cada função devolve dict no mesmo formato que os docs do Firestore tinham
(chave "id" incluída), pra manter sem mudança o que app.py já faz com esse
dict (_perfil_de_usuario, _perfil_pessoal, _sessao_login_app, etc.).

Foto do perfil fica em tabela própria (UsuarioFoto) — só é buscada nas
funções de usuário único (buscar_usuario/buscar_usuario_por_id), nunca nas
listagens em massa, pra não carregar esse blob onde não precisa.
"""
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from werkzeug.security import generate_password_hash

from db_sql import obter_sessao, obter_sessao_leitura
from models import Usuario, UsuarioFoto


def _usuario_para_dict(usuario, foto=None):
    return {
        "id": usuario.id,
        "usuario": usuario.usuario,
        "usuario_norm": usuario.usuario_norm,
        "senha_hash": usuario.senha_hash,
        "perfil": usuario.perfil,
        "area": usuario.area,
        "subarea": usuario.subarea,
        "cargo": usuario.cargo,
        "nome_responsavel": usuario.nome_responsavel,
        "nome": usuario.nome,
        "sobrenome": usuario.sobrenome,
        "aniversario": usuario.aniversario,
        "telefone_profissional": usuario.telefone_profissional,
        "email": usuario.email,
        "aniversario_post_em": usuario.aniversario_post_em,
        "ativo": usuario.ativo is not False,
        "senha_provisoria": bool(usuario.senha_provisoria),
        "foto": foto or "",
    }


def sem_usuarios_cadastrados():
    with obter_sessao_leitura() as sessao:
        return sessao.query(Usuario.id).first() is None


def buscar_usuario(usuario):
    """Por usuario_norm — usado no login."""
    usuario_norm = usuario.strip().lower()
    with obter_sessao_leitura() as sessao:
        alvo = sessao.query(Usuario).filter_by(usuario_norm=usuario_norm).first()
        if not alvo:
            return None
        foto = sessao.get(UsuarioFoto, alvo.id)
        return _usuario_para_dict(alvo, foto.foto if foto else None)


def buscar_usuario_por_id(usuario_id):
    if not usuario_id:
        return None
    with obter_sessao_leitura() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return None
        foto = sessao.get(UsuarioFoto, usuario_id)
        return _usuario_para_dict(alvo, foto.foto if foto else None)


def contar_admins(excluir_id=None):
    with obter_sessao_leitura() as sessao:
        consulta = sessao.query(func.count(Usuario.id)).filter(Usuario.perfil == "adm")
        if excluir_id:
            consulta = consulta.filter(Usuario.id != excluir_id)
        return consulta.scalar()


def criar_usuario(usuario, senha, perfil, area=None, nome_responsavel="", subarea=None, cargo=None,
                  nome="", sobrenome="", senha_provisoria=False):
    novo = Usuario(
        id=uuid.uuid4().hex,
        usuario=usuario,
        usuario_norm=usuario.strip().lower(),
        senha_hash=generate_password_hash(senha),
        perfil=perfil,
        area=area or None,
        subarea=subarea or None,
        cargo=cargo or None,
        nome_responsavel=nome_responsavel,
        nome=nome or "",
        sobrenome=sobrenome or "",
        senha_provisoria=bool(senha_provisoria),
    )
    with obter_sessao() as sessao:
        sessao.add(novo)
        return _usuario_para_dict(novo)


def atualizar_usuario(usuario_id, **campos):
    """Seta só os atributos passados em `campos` (substitui o doc_ref.set()
    do Firestore, que reescrevia o documento inteiro). Nunca toca a foto."""
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return None
        for campo, valor in campos.items():
            setattr(alvo, campo, valor)
        foto = sessao.get(UsuarioFoto, usuario_id)
        return _usuario_para_dict(alvo, foto.foto if foto else None)


def excluir_usuario(usuario_id):
    """A linha de usuario_foto (se existir) some sozinha via ON DELETE CASCADE."""
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return False
        sessao.delete(alvo)
        return True


def atualizar_senha(usuario_id, senha_nova):
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return False
        alvo.senha_hash = generate_password_hash(senha_nova)
        alvo.senha_provisoria = False  # a própria pessoa trocou
        return True


def senha_e_provisoria(usuario_id):
    if not usuario_id:
        return False
    with obter_sessao_leitura() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        return bool(alvo and alvo.senha_provisoria)


def atualizar_perfil_pessoal(usuario_id, campos):
    """nome/sobrenome/aniversario/telefone_profissional/email — nunca foto
    (ver definir_foto)."""
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return None
        for campo, valor in campos.items():
            setattr(alvo, campo, valor)
        foto = sessao.get(UsuarioFoto, usuario_id)
        return _usuario_para_dict(alvo, foto.foto if foto else None)


def definir_foto(usuario_id, foto):
    """Sem linha = sem foto: string vazia apaga a linha em vez de gravar vazio."""
    with obter_sessao() as sessao:
        existente = sessao.get(UsuarioFoto, usuario_id)
        if foto:
            if existente:
                existente.foto = foto
            else:
                sessao.add(UsuarioFoto(usuario_id=usuario_id, foto=foto))
        elif existente:
            sessao.delete(existente)


def obter_foto(usuario_id):
    with obter_sessao_leitura() as sessao:
        existente = sessao.get(UsuarioFoto, usuario_id)
        return existente.foto if existente else None


def listar_usuarios():
    """Sem foto — não é usada na listagem de Gerenciar Usuários."""
    with obter_sessao_leitura() as sessao:
        return [
            {
                "id": u.id,
                "usuario": u.usuario,
                "perfil": u.perfil,
                "area": u.area or "",
                "subarea": u.subarea or "",
                "cargo": u.cargo or "",
                "nome_responsavel": u.nome_responsavel,
                "nome": u.nome or "",
                "sobrenome": u.sobrenome or "",
                "senha_provisoria": bool(u.senha_provisoria),
                "ativo": u.ativo is not False,
                "ultimo_acesso": u.ultimo_acesso.isoformat() if u.ultimo_acesso else "",
            }
            for u in sessao.query(Usuario).all()
        ]


def listar_usuarios_opcoes(area="", area_prefix="", subareas=None):
    """`subareas` (lista) filtra pela subárea — ex.: CS de Onboarding não
    aparece onde só cabe CS de Ongoing (2026-12-01)."""
    subareas = {s.strip().lower() for s in (subareas or []) if s.strip()}
    with obter_sessao_leitura() as sessao:
        lista = []
        for u in sessao.query(Usuario).filter(Usuario.ativo.is_(True)).all():
            area_usuario = u.area or ""
            if area and area_usuario != area:
                continue
            if area_prefix and not area_usuario.startswith(area_prefix):
                continue
            if subareas and (u.subarea or "").strip().lower() not in subareas:
                continue
            lista.append({"id": u.id, "nome": (u.nome_responsavel or u.usuario or "")})
        lista.sort(key=lambda x: x["nome"].lower())
        return lista


def telefones_profissionais_por_nome():
    with obter_sessao_leitura() as sessao:
        mapa = {}
        for u in sessao.query(Usuario).all():
            nome = u.nome_responsavel or u.usuario or ""
            telefone = u.telefone_profissional or ""
            if nome and telefone:
                mapa.setdefault(nome, telefone)
        return mapa


def usuarios_aniversariantes_hoje(hoje_mm_dd):
    """Sem foto — só usada pra montar o post do feed."""
    with obter_sessao_leitura() as sessao:
        usuarios = sessao.query(Usuario).filter(Usuario.aniversario == hoje_mm_dd, Usuario.ativo.is_(True)).all()
        return [_usuario_para_dict(u) for u in usuarios]


def marcar_aniversario_postado(usuario_id, hoje_iso):
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if alvo:
            alvo.aniversario_post_em = hoje_iso


def _nome_exibicao(u):
    completo = f"{u.nome or ''} {u.sobrenome or ''}".strip()
    return completo or u.nome_responsavel or u.usuario or ""


def listar_equipe():
    """Lista da tela Equipe (todos os logados veem). Só dados de contato/
    identificação — nunca senha_hash, perfil de acesso ou foto (só o flag)."""
    with obter_sessao_leitura() as sessao:
        com_foto = {uid for (uid,) in sessao.query(UsuarioFoto.usuario_id)}
        lista = [
            {
                "id": u.id,
                "nome": _nome_exibicao(u),
                "area": u.area or "",
                "subarea": u.subarea or "",
                "cargo": u.cargo or "",
                "aniversario": u.aniversario or "",
                "email": u.email or "",
                "telefone": u.telefone_profissional or "",
                "tem_foto": u.id in com_foto,
                "ativo": u.ativo is not False,
            }
            for u in sessao.query(Usuario).all()
        ]
    lista.sort(key=lambda x: x["nome"].lower())
    return lista


def perfil_publico(usuario_id):
    """Página do funcionário — mesmos campos de listar_equipe, pra 1 só."""
    with obter_sessao_leitura() as sessao:
        u = sessao.get(Usuario, usuario_id)
        if not u:
            return None
        return {
            "id": u.id,
            "nome": _nome_exibicao(u),
            "usuario": u.usuario,
            "area": u.area or "",
            "subarea": u.subarea or "",
            "cargo": u.cargo or "",
            "aniversario": u.aniversario or "",
            "email": u.email or "",
            "telefone": u.telefone_profissional or "",
            "tem_foto": sessao.get(UsuarioFoto, u.id) is not None,
        }


# --- Controle de usuários ativos / presença (2026-12-02) ---

# Quem deu sinal (requisição ou heartbeat) nesse intervalo conta como online.
ONLINE_JANELA = timedelta(minutes=3)


def registrar_acesso(usuario_id):
    """Grava ultimo_acesso=agora e devolve True (ativo), False (desativado)
    ou None (id não encontrado — não derruba a sessão, igual ao
    comportamento de antes). Chamado com intervalo mínimo pelo
    before_request (ver app._registrar_presenca)."""
    if not usuario_id:
        return None
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return None
        if alvo.ativo is False:
            return False
        alvo.ultimo_acesso = datetime.now(timezone.utc)
        return True


def usuarios_online():
    limite = datetime.now(timezone.utc) - ONLINE_JANELA
    with obter_sessao_leitura() as sessao:
        return [
            uid for (uid,) in sessao.query(Usuario.id)
            .filter(Usuario.ativo.is_(True), Usuario.ultimo_acesso >= limite)
        ]


def definir_ativo(usuario_id, ativo):
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return False
        alvo.ativo = bool(ativo)
        return True


def contar_admins_ativos(excluir_id=None):
    with obter_sessao_leitura() as sessao:
        consulta = sessao.query(func.count(Usuario.id)).filter(Usuario.perfil == "adm", Usuario.ativo.is_(True))
        if excluir_id:
            consulta = consulta.filter(Usuario.id != excluir_id)
        return consulta.scalar()
