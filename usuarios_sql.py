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

from sqlalchemy import func, or_, select
from werkzeug.security import generate_password_hash

import responsavel_sql
from db_sql import obter_sessao, obter_sessao_leitura
from models import Cliente, ClienteChurn, Flag, LogAuditoria, LogAuditoriaMudanca, Usuario, UsuarioCarteiraFase, UsuarioFoto, UsuarioSupervisaoFase


# --- Atribuições: carteira e supervisão (2026-12-05) -------------------------
# A área decide em qual lista de responsável a pessoa entra (ver
# docs/HISTORICO_DECISOES.md). Supervisão não concede permissão nenhuma.
FASES_EQUIPE = ("implantacao", "onboarding", "ongoing")  # = CHECK em models.py
FASES_EQUIPE_ROTULO = {"implantacao": "Implantação", "onboarding": "Onboarding", "ongoing": "Ongoing"}
AREA_CARTEIRA_COM_FASES = "CS"
AREA_CARTEIRA_SEM_FASES = "Comercial"
AREAS_COM_CARTEIRA = (AREA_CARTEIRA_COM_FASES, AREA_CARTEIRA_SEM_FASES)
AREAS_COM_SUPERVISAO = (AREA_CARTEIRA_COM_FASES,)
CARGO_SUPERVISOR = "Supervisor"  # só esse cargo supervisiona (2026-12-05)

class AtribuicaoInvalida(ValueError):
    """Combinação de área/carteira/supervisão que as regras não permitem."""


def _ordenar_fases(fases):
    return [f for f in FASES_EQUIPE if f in set(fases)]


def atribuicoes_padrao(area):
    """Padrão quando a criação não manda carteira: Comercial -> com carteira;
    CS e demais -> sem (CS precisa escolher as fases)."""
    return {"tem_carteira": area == AREA_CARTEIRA_SEM_FASES, "carteira_fases": [], "supervisiona": []}


def validar_atribuicoes(area, tem_carteira, carteira_fases, supervisiona, cargo=None):
    """Normaliza e valida. Devolve dict pronto pra gravar ou levanta
    AtribuicaoInvalida com a mensagem pro usuário. Fase fora da lista é erro
    (não é descartada em silêncio)."""
    carteira_fases = [str(f).strip().lower() for f in (carteira_fases or []) if str(f).strip()]
    supervisiona = [str(f).strip().lower() for f in (supervisiona or []) if str(f).strip()]
    invalidas = sorted({f for f in carteira_fases + supervisiona if f not in FASES_EQUIPE})
    if invalidas:
        raise AtribuicaoInvalida(f"Fase inválida: {', '.join(invalidas)}.")
    tem_carteira = bool(tem_carteira)
    if not tem_carteira:
        carteira_fases = []  # carteira desligada descarta as fases, em qualquer área

    if supervisiona and (area not in AREAS_COM_SUPERVISAO or cargo != CARGO_SUPERVISOR):
        raise AtribuicaoInvalida("Só usuários da área CS com cargo Supervisor podem supervisionar fases.")
    if tem_carteira and area not in AREAS_COM_CARTEIRA:
        raise AtribuicaoInvalida("Só usuários das áreas CS e Comercial podem ter carteira de clientes.")
    if area == AREA_CARTEIRA_COM_FASES:
        if tem_carteira and not carteira_fases:
            raise AtribuicaoInvalida("Marque pelo menos uma fase da carteira.")
    elif carteira_fases:
        raise AtribuicaoInvalida("Fases da carteira só existem para a área CS.")
    return {"tem_carteira": tem_carteira, "carteira_fases": _ordenar_fases(carteira_fases),
            "supervisiona": _ordenar_fases(supervisiona)}


# --- Vínculos com clientes (contagem e bloqueio, 2026-12-05) ----------------
# Vínculo = o usuário é CSM, Implantador (implantação em aberto) ou Consultor
# Comercial de um cliente ATIVO (sem churn). A carteira "cobre" o vínculo se a
# pessoa continua elegível pra ele; perder essa cobertura com clientes
# pendurados é bloqueado (409) até reatribuir.
VINCULOS = ("csm", "implantador", "comercial")


def vinculos_clientes(usuario_ids=None, sessao=None):
    """{usuario_id: [{cliente_id, idcentral, cliente, vinculo, fase}]}."""
    def _consultar(s):
        consulta = s.query(
            Cliente.id, Cliente.idcentral, Cliente.cliente, Cliente.estagio, Cliente.tem_implantacao,
            Cliente.implantado, Cliente.responsavel_usuario_id, Cliente.implantador_usuario_id,
            Cliente.vendedor_usuario_id,
        ).filter(Cliente.id.not_in(select(ClienteChurn.cliente_id)))
        if usuario_ids is not None:
            ids = list(usuario_ids)
            consulta = consulta.filter(or_(Cliente.responsavel_usuario_id.in_(ids),
                                           Cliente.implantador_usuario_id.in_(ids),
                                           Cliente.vendedor_usuario_id.in_(ids)))
        mapa = {}
        for linha in consulta:
            cid, idcentral, nome, estagio, _, _, csm_id, impl_id, vend_id = linha
            base = {"cliente_id": cid, "idcentral": idcentral, "cliente": nome}
            if csm_id:
                mapa.setdefault(csm_id, []).append({**base, "vinculo": "csm", "fase": estagio or "onboarding"})
            if impl_id and responsavel_sql.em_implantacao(linha):
                mapa.setdefault(impl_id, []).append({**base, "vinculo": "implantador", "fase": "implantacao"})
            if vend_id:
                mapa.setdefault(vend_id, []).append({**base, "vinculo": "comercial", "fase": ""})
        if usuario_ids is not None:
            mapa = {k: v for k, v in mapa.items() if k in set(usuario_ids)}
        return mapa

    if sessao is not None:
        return _consultar(sessao)
    with obter_sessao_leitura() as s:
        return _consultar(s)


def atribuicoes_de(sessao, usuario):
    return {"tem_carteira": bool(usuario.tem_carteira),
            "carteira_fases": _fases_por_usuario(sessao, UsuarioCarteiraFase, [usuario.id]).get(usuario.id, [])}


def motivo_para_nao_excluir(usuario_id):
    """Usuário com cliente (inclusive churn) ou com histórico não é excluído
    — o certo é desativar (2026-12-05). None = pode excluir."""
    with obter_sessao_leitura() as sessao:
        u = sessao.get(Usuario, usuario_id)
        if not u:
            return None
        if sessao.query(Cliente.id).filter(or_(Cliente.responsavel_usuario_id == usuario_id,
                                               Cliente.implantador_usuario_id == usuario_id,
                                               Cliente.vendedor_usuario_id == usuario_id)).first():
            return "é ou foi responsável por clientes"
        if sessao.query(LogAuditoria.id).filter(LogAuditoria.usuario_id == usuario_id).first():
            return "tem ações registradas no histórico"
        nome = u.nome_responsavel or u.usuario or ""
        if nome and sessao.query(LogAuditoriaMudanca.id).filter(
                LogAuditoriaMudanca.campo.in_(("csm", "implantador", "vendedor")),
                or_(LogAuditoriaMudanca.valor_de == nome, LogAuditoriaMudanca.valor_para == nome)).first():
            return "aparece no histórico de responsáveis de clientes"
    return None


def carteira_cobre(vinculo, area, atribuicoes):
    if not atribuicoes.get("tem_carteira"):
        return False
    if vinculo["vinculo"] == "comercial":
        return area == AREA_CARTEIRA_SEM_FASES
    return area == AREA_CARTEIRA_COM_FASES and vinculo["fase"] in (atribuicoes.get("carteira_fases") or [])


def vinculos_perdidos(usuario_id, area_antes, atrib_antes, area_depois, atrib_depois):
    """Vínculos que a carteira cobria e deixa de cobrir com a edição. Os que
    já estavam descobertos (dado antigo inconsistente) não bloqueiam."""
    return [v for v in vinculos_clientes([usuario_id]).get(usuario_id, [])
            if carteira_cobre(v, area_antes, atrib_antes) and not carteira_cobre(v, area_depois, atrib_depois)]


def contagem_vinculos(vinculos):
    contagem = {k: 0 for k in VINCULOS}
    for v in vinculos:
        contagem[v["vinculo"]] += 1
    return contagem


# --- Nomes pros filtros por responsável (2026-12-05) -------------------------
# Filtro = quem tem carteira hoje + quem é responsável hoje + quem JÁ FOI
# (trocas gravadas na auditoria do cliente: campos csm/implantador/vendedor,
# por nome — mesmo critério de nome dos clientes).
TIPOS_FILTRO_RESPONSAVEL = {
    "cs": (AREA_CARTEIRA_COM_FASES, ("csm", "implantador"), (Cliente.csm_nome, Cliente.implantador_nome)),
    "comercial": (AREA_CARTEIRA_SEM_FASES, ("vendedor",), (Cliente.vendedor_nome,)),
}


def nomes_responsaveis_filtro(tipo):
    if tipo not in TIPOS_FILTRO_RESPONSAVEL:
        raise ValueError(tipo)
    area, campos_auditoria, colunas = TIPOS_FILTRO_RESPONSAVEL[tipo]
    nomes = set()
    with obter_sessao_leitura() as sessao:
        for u in sessao.query(Usuario).filter(Usuario.ativo.is_(True), Usuario.area == area,
                                              Usuario.tem_carteira.is_(True)):
            nomes.add(u.nome_responsavel or u.usuario or "")
        for coluna in colunas:
            nomes.update(n for (n,) in sessao.query(coluna).distinct())
        mudancas = (sessao.query(LogAuditoriaMudanca.valor_de, LogAuditoriaMudanca.valor_para)
                    .join(LogAuditoria, LogAuditoria.id == LogAuditoriaMudanca.log_auditoria_id)
                    .filter(LogAuditoria.entidade_tipo == "cliente",
                            LogAuditoriaMudanca.campo.in_(campos_auditoria)))
        for de, para in mudancas:
            nomes.update((de, para))
    return sorted({(n or "").strip() for n in nomes} - {""}, key=str.lower)


def _fases_por_usuario(sessao, modelo, ids=None):
    consulta = sessao.query(modelo.usuario_id, modelo.fase)
    if ids is not None:
        consulta = consulta.filter(modelo.usuario_id.in_(list(ids)))
    mapa = {}
    for uid, fase in consulta:
        mapa.setdefault(uid, []).append(fase)
    return {uid: _ordenar_fases(fases) for uid, fases in mapa.items()}


def _atribuicoes_dict(usuario, carteira, supervisao):
    supervisiona = supervisao.get(usuario.id, [])
    return {
        "tem_carteira": bool(usuario.tem_carteira),
        "carteira_fases": carteira.get(usuario.id, []),
        "supervisiona": supervisiona,
    }


def _gravar_fases(sessao, modelo, usuario_id, fases):
    sessao.query(modelo).filter(modelo.usuario_id == usuario_id).delete(synchronize_session=False)
    for fase in fases:
        sessao.add(modelo(usuario_id=usuario_id, fase=fase))


def _gravar_atribuicoes(sessao, usuario, atribuicoes):
    usuario.tem_carteira = atribuicoes["tem_carteira"]
    _gravar_fases(sessao, UsuarioCarteiraFase, usuario.id, atribuicoes["carteira_fases"])
    _gravar_fases(sessao, UsuarioSupervisaoFase, usuario.id, atribuicoes["supervisiona"])


def _dict_com_atribuicoes(sessao, usuario, foto=None):
    d = _usuario_para_dict(usuario, foto)
    d.update(_atribuicoes_dict(usuario, _fases_por_usuario(sessao, UsuarioCarteiraFase, [usuario.id]),
                               _fases_por_usuario(sessao, UsuarioSupervisaoFase, [usuario.id])))
    return d


def _usuario_para_dict(usuario, foto=None):
    return {
        "id": usuario.id,
        "usuario": usuario.usuario,
        "usuario_norm": usuario.usuario_norm,
        "senha_hash": usuario.senha_hash,
        "perfil": usuario.perfil,
        "area": usuario.area,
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
        "perfil_acesso_id": usuario.perfil_acesso_id,
        "permissoes_personalizadas": usuario.permissoes_personalizadas,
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
        return _dict_com_atribuicoes(sessao, alvo, foto.foto if foto else None)


def buscar_usuario_por_id(usuario_id):
    if not usuario_id:
        return None
    with obter_sessao_leitura() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return None
        foto = sessao.get(UsuarioFoto, usuario_id)
        return _dict_com_atribuicoes(sessao, alvo, foto.foto if foto else None)


def contar_admins(excluir_id=None):
    with obter_sessao_leitura() as sessao:
        consulta = sessao.query(func.count(Usuario.id)).filter(Usuario.perfil == "adm")
        if excluir_id:
            consulta = consulta.filter(Usuario.id != excluir_id)
        return consulta.scalar()


def criar_usuario(usuario, senha, perfil, area=None, nome_responsavel="", cargo=None,
                  nome="", sobrenome="", senha_provisoria=False, atribuicoes=None,
                  perfil_acesso_id=None, permissoes_personalizadas=None):
    """`atribuicoes` já validado (validar_atribuicoes); None = padrão da área."""
    if atribuicoes is None:
        atribuicoes = atribuicoes_padrao(area)
    novo = Usuario(
        id=uuid.uuid4().hex,
        usuario=usuario,
        usuario_norm=usuario.strip().lower(),
        senha_hash=generate_password_hash(senha),
        perfil=perfil,
        area=area or None,
        cargo=cargo or None,
        nome_responsavel=nome_responsavel,
        nome=nome or "",
        sobrenome=sobrenome or "",
        senha_provisoria=bool(senha_provisoria),
        perfil_acesso_id=perfil_acesso_id,
        permissoes_personalizadas=permissoes_personalizadas,
    )
    with obter_sessao() as sessao:
        sessao.add(novo)
        sessao.flush()
        _gravar_atribuicoes(sessao, novo, atribuicoes)
        return _dict_com_atribuicoes(sessao, novo)


def atualizar_usuario(usuario_id, atribuicoes=None, **campos):
    """Seta só os atributos passados em `campos` (substitui o doc_ref.set()
    do Firestore, que reescrevia o documento inteiro). Nunca toca a foto.
    `atribuicoes` (validado) regrava carteira e supervisão; None = não mexe."""
    with obter_sessao() as sessao:
        alvo = sessao.get(Usuario, usuario_id)
        if not alvo:
            return None
        for campo, valor in campos.items():
            setattr(alvo, campo, valor)
        if atribuicoes is not None:
            _gravar_atribuicoes(sessao, alvo, atribuicoes)
        if "nome_responsavel" in campos or "usuario" in campos:
            sincronizar_nome_nos_clientes(sessao, alvo)
        foto = sessao.get(UsuarioFoto, usuario_id)
        return _dict_com_atribuicoes(sessao, alvo, foto.foto if foto else None)


# Responsável por código (2026-12-14): o vínculo cliente <-> usuário é o
# *_usuario_id; o *_nome do cliente é só o nome mostrado. Ao trocar o nome de
# exibição, regrava esse nome nos clientes ligados pelo código — assim filtros,
# Minha carteira e telas que comparam texto continuam batendo.
_PAPEIS_CLIENTE = (
    (Cliente.responsavel_usuario_id, "csm_nome"),
    (Cliente.implantador_usuario_id, "implantador_nome"),
    (Cliente.vendedor_usuario_id, "vendedor_nome"),
)


def sincronizar_nome_nos_clientes(sessao, usuario):
    nome = usuario.nome_responsavel or usuario.usuario or ""
    for col_id, col_nome in _PAPEIS_CLIENTE:
        sessao.query(Cliente).filter(col_id == usuario.id).update(
            {col_nome: nome}, synchronize_session=False)
    # A flag aberta guarda uma cópia do nome (sem evento: é a mesma pessoa).
    sessao.query(Flag).filter(Flag.responsavel_usuario_id == usuario.id, Flag.encerrada_em.is_(None)).update(
        {"responsavel_nome": nome}, synchronize_session=False)


def nome_exibicao_em_uso(nome, excluir_id=None):
    """Nome de exibição repetido (sem acento/maiúscula) faria dois usuários
    casarem com o mesmo nome na importação da planilha e nos filtros."""
    alvo = _normalizar_nome(nome)
    if not alvo:
        return False
    with obter_sessao_leitura() as sessao:
        for u in sessao.query(Usuario).filter(Usuario.nome_responsavel != "").all():
            if u.id != excluir_id and _normalizar_nome(u.nome_responsavel) == alvo:
                return True
    return False


def _normalizar_nome(t):
    import unicodedata
    return unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().strip().lower()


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
        carteira = _fases_por_usuario(sessao, UsuarioCarteiraFase)
        supervisao = _fases_por_usuario(sessao, UsuarioSupervisaoFase)
        vinculos = vinculos_clientes(sessao=sessao)
        return [
            {
                "id": u.id,
                "usuario": u.usuario,
                "perfil": u.perfil,
                "area": u.area or "",
                "cargo": u.cargo or "",
                **_atribuicoes_dict(u, carteira, supervisao),
                "clientes": contagem_vinculos(vinculos.get(u.id, [])),
                "nome_responsavel": u.nome_responsavel,
                "nome": u.nome or "",
                "sobrenome": u.sobrenome or "",
                "senha_provisoria": bool(u.senha_provisoria),
                "ativo": u.ativo is not False,
                "ultimo_acesso": u.ultimo_acesso.isoformat() if u.ultimo_acesso else "",
                "perfil_acesso_id": u.perfil_acesso_id,
                "permissoes_personalizadas": u.permissoes_personalizadas,
            }
            for u in sessao.query(Usuario).all()
        ]


def listar_usuarios_opcoes(area="", carteira="", fase=""):
    """Ativos, opcionalmente só da `area` exata, ou só quem tem `carteira`
    naquela área ("CS" | "Comercial") — com `fase` (só CS) na fase pedida."""
    carteira = (carteira or "").strip()
    fase = (fase or "").strip().lower()
    with obter_sessao_leitura() as sessao:
        consulta = sessao.query(Usuario).filter(Usuario.ativo.is_(True))
        if carteira:
            consulta = consulta.filter(Usuario.area == carteira, Usuario.tem_carteira.is_(True))
            if fase and carteira == AREA_CARTEIRA_COM_FASES:
                consulta = consulta.filter(Usuario.id.in_(
                    sessao.query(UsuarioCarteiraFase.usuario_id).filter(UsuarioCarteiraFase.fase == fase)))
        lista = []
        for u in consulta.all():
            area_usuario = u.area or ""
            if area and area_usuario != area:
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


def nome_exibicao_por_id(usuario_id):
    """Nome mostrado no topbar: nome de exibição (editável pela própria pessoa
    em Minha conta), senão Nome + Sobrenome, senão login."""
    if not usuario_id:
        return ""
    with obter_sessao_leitura() as sessao:
        u = sessao.get(Usuario, usuario_id)
        return (u.nome_responsavel or _nome_exibicao(u)) if u else ""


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
