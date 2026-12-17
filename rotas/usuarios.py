"""Usuários da ferramenta, Minha Conta (senha, perfil, foto), filtro de
responsáveis, transferência de carteira e notificações.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import base64
import re
import secrets
import threading
import time
import unicodedata
from datetime import datetime

from flask import Blueprint, Response, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from sqlalchemy.exc import IntegrityError

import notificacoes_sql
import perfis_acesso_sql
import permissoes
import tarefas_sql
import usuarios_sql
import auditoria
import transferencia_sql

from rotas.comum import (
    AREAS_USUARIO, CARGOS_USUARIO, _data_valida, FUSO_BR, _hoje_mm_dd,
    _marcar_foto_na_sessao, _notificar, _perfil_de_usuario, PERFIL_PADRAO, PERFIS_USUARIO,
    _sou_admin, _usuario_autor,
)

bp = Blueprint("usuarios", __name__)


def _lista_do_payload(valor):
    if isinstance(valor, str):
        return [v for v in valor.split(",") if v.strip()]
    return list(valor or [])


def _ler_atribuicoes(data, area, cargo, atual=None):
    """Carteira e supervisão do payload (2026-12-05), validadas contra a
    área (usuarios_sql.validar_atribuicoes — levanta AtribuicaoInvalida).
    Campo ausente: na criação usa o padrão da área; na edição mantém o
    atual."""
    if atual is None:
        base = usuarios_sql.atribuicoes_padrao(area)
    else:
        base = {k: atual.get(k) for k in ("tem_carteira", "carteira_fases", "supervisiona")}
    tem_carteira = data["tem_carteira"] if "tem_carteira" in data else base["tem_carteira"]
    if "carteira_fases" in data:
        carteira_fases = _lista_do_payload(data["carteira_fases"])
    else:
        carteira_fases = base["carteira_fases"]
    if "supervisiona" in data:
        supervisiona = _lista_do_payload(data["supervisiona"])
    else:
        supervisiona = base["supervisiona"]
    return usuarios_sql.validar_atribuicoes(area, tem_carteira, carteira_fases, supervisiona, cargo)


def _ler_area_cargo(data, atual=None):
    """Valida área/cargo vindos do form. Valor fora da lista vira None,
    exceto quando é o valor que o usuário já tinha (`atual`) — senão qualquer
    edição apagava uma área antiga que saiu da lista."""
    atual = atual or {}

    def _campo(nome, validos):
        valor = str(data.get(nome, atual.get(nome) or "")).strip()
        if valor in validos or (valor and valor == (atual.get(nome) or "")):
            return valor
        return None

    return _campo("area", AREAS_USUARIO), _campo("cargo", CARGOS_USUARIO)


class _AcessoInvalido(ValueError):
    pass


def _ler_acesso(data, so_presentes):
    """Campos de perfil de acesso por aba (2026-12-09) do payload ->
    {"perfil_acesso_id", "permissoes_personalizadas"}. so_presentes (PUT):
    só os campos enviados (payload antigo não mexe). permissoes_personalizadas:
    null = segue o template; {} = personalizado SEM nenhuma aba — nunca tratar
    os dois como iguais."""
    campos = {}
    if not so_presentes or "perfil_acesso_id" in data:
        valor = data.get("perfil_acesso_id")
        if valor in (None, ""):
            campos["perfil_acesso_id"] = None
        else:
            try:
                perfil_id = int(valor)
            except (TypeError, ValueError):
                raise _AcessoInvalido("Template de acesso inválido.")
            if not perfis_acesso_sql.existe(perfil_id):
                raise _AcessoInvalido("Template de acesso não encontrado.")
            campos["perfil_acesso_id"] = perfil_id
    if not so_presentes or "permissoes_personalizadas" in data:
        valor = data.get("permissoes_personalizadas")
        if valor is None:
            campos["permissoes_personalizadas"] = None
        else:
            try:
                campos["permissoes_personalizadas"] = permissoes.validar_permissoes(valor)
            except permissoes.PermissoesInvalidas as e:
                raise _AcessoInvalido(str(e))
    return campos


@bp.route("/api/app-usuarios", methods=["GET"])
def listar_app_usuarios():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem gerenciar usuários."), 403
    return jsonify(ok=True, usuarios=usuarios_sql.listar_usuarios())


@bp.route("/api/app-usuarios/opcoes", methods=["GET"])
def listar_app_usuarios_opcoes():
    """Versão enxuta de listar_app_usuarios pra popular dropdown (ativos):
    sem filtro (responsável de tarefa), ?carteira=CS&fase=... / ?carteira=
    Comercial (listas de responsável do cliente) ou ?area=CS (Migração).
    Não é admin-only como
    a rota acima, porque qualquer usuário logado precisa poder escolher, não só
    administradores."""
    area = request.args.get("area", "").strip()
    # ?carteira=CS&fase=onboarding | ?carteira=Comercial — lista de
    # responsável pela carteira (2026-12-05) (substituiu a subárea).
    lista = usuarios_sql.listar_usuarios_opcoes(
        area=area,
        carteira=request.args.get("carteira", ""), fase=request.args.get("fase", ""))
    return jsonify(ok=True, usuarios=lista)


@bp.route("/api/clientes/transferir-responsavel", methods=["POST"])
def transferir_responsavel():
    """Transferir carteira (só adm): {tipo: csm|implantador|comercial,
    destino_id, origem_id?, cliente_ids?, motivo?, simular?}. Com simular,
    só devolve quem seria transferido e quem não tem destino elegível."""
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem transferir carteira."), 403
    data = request.get_json(silent=True) or {}
    tipo = str(data.get("tipo", "")).strip()
    destino_id = str(data.get("destino_id", "")).strip()
    origem_id = str(data.get("origem_id", "")).strip() or None
    cliente_ids = data.get("cliente_ids") or None
    motivo = str(data.get("motivo", "")).strip()
    try:
        if data.get("simular"):
            return jsonify(ok=True, **transferencia_sql.simular(tipo, destino_id, origem_id, cliente_ids))
        resultado = transferencia_sql.aplicar(tipo, destino_id, _usuario_autor(), origem_id, cliente_ids)
    except (transferencia_sql.TransferenciaErro, ValueError) as e:
        return jsonify(ok=False, error=str(e)), 400
    campo = transferencia_sql.TIPOS[tipo][2]
    for t in resultado["transferidos"]:
        auditoria.registrar_trocas_responsavel(
            cliente_id=t["cliente_id"], idcentral=t["idcentral"], cliente_nome=t["cliente"],
            trocas=[(campo, t["de"], t["para"])], origem="transferencia", motivo=motivo)
    if resultado["transferidos"]:
        autor_id, autor_nome = _usuario_autor()
        n = len(resultado["transferidos"])
        nomes = ", ".join(t["cliente"] for t in resultado["transferidos"][:5]) + ("…" if n > 5 else "")
        notificacoes_sql.criar_notificacao(
            resultado["destino"]["id"], "carteira_transferida",
            f"{n} cliente(s) transferido(s) para você por {autor_nome}: {nomes}",
            origem_usuario_id=autor_id, origem_usuario_nome=autor_nome)
    return jsonify(ok=True, **resultado)


@bp.route("/api/responsaveis-filtro", methods=["GET"])
def listar_responsaveis_filtro():
    """Opções dos filtros por responsável (?tipo=cs | comercial): carteira
    atual + responsáveis atuais + quem já foi (auditoria). Qualquer logado."""
    tipo = request.args.get("tipo", "cs").strip().lower()
    try:
        return jsonify(ok=True, nomes=usuarios_sql.nomes_responsaveis_filtro(tipo))
    except ValueError:
        return jsonify(ok=False, error="Tipo inválido (use cs ou comercial)."), 400


@bp.route("/api/app-usuarios", methods=["POST"])
def criar_app_usuario():
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem gerenciar usuários."), 403
    data = request.get_json(force=True) or {}
    usuario = str(data.get("usuario", "")).strip()
    senha = str(data.get("senha", ""))
    perfil = str(data.get("perfil", "")).strip()
    if perfil not in PERFIS_USUARIO:
        perfil = PERFIL_PADRAO
    area, cargo = _ler_area_cargo(data)
    nome_responsavel = str(data.get("nome_responsavel", "")).strip()
    nome = str(data.get("nome", "")).strip()
    sobrenome = str(data.get("sobrenome", "")).strip()
    if not usuario or not senha:
        return jsonify(ok=False, error="Informe usuário e senha."), 400
    if len(senha) < 4:
        return jsonify(ok=False, error="A senha deve ter pelo menos 4 caracteres."), 400
    if usuarios_sql.buscar_usuario(usuario):
        return jsonify(ok=False, error="Já existe um usuário com esse nome."), 400
    if usuarios_sql.nome_exibicao_em_uso(nome_responsavel):
        return jsonify(ok=False, error="Já existe um usuário com esse nome de exibição."), 400
    try:
        atribuicoes = _ler_atribuicoes(data, area, cargo)
    except usuarios_sql.AtribuicaoInvalida as e:
        return jsonify(ok=False, error=str(e)), 400
    try:
        acesso = _ler_acesso(data, so_presentes=False)
    except _AcessoInvalido as e:
        return jsonify(ok=False, error=str(e), painel="acesso"), 400
    novo = usuarios_sql.criar_usuario(
        usuario, senha, perfil=perfil, area=area, cargo=cargo,
        nome_responsavel=nome_responsavel, nome=nome, sobrenome=sobrenome, senha_provisoria=True,
        atribuicoes=atribuicoes, **acesso,
    )
    return jsonify(ok=True, usuario=_usuario_resposta(novo))


def _usuario_resposta(u):
    return dict(
        id=u["id"], usuario=u["usuario"], perfil=u["perfil"], area=u["area"] or "",
        cargo=u["cargo"] or "", nome_responsavel=u["nome_responsavel"],
        tem_carteira=u["tem_carteira"], carteira_fases=u["carteira_fases"],
        supervisiona=u["supervisiona"],
        perfil_acesso_id=u.get("perfil_acesso_id"),
        permissoes_personalizadas=u.get("permissoes_personalizadas"),
    )


def _slug_usuario(nome):
    """Deriva um login a partir do nome completo (ex.: "João da Silva" ->
    "joao.da.silva") — usado só na criação em massa, onde não faz sentido
    pedir um login por pessoa (ex.: importar a lista do Comercial)."""
    sem_acento = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", ".", sem_acento).strip(".").lower()
    return slug or "usuario"


@bp.route("/api/app-usuarios/lote", methods=["POST"])
def criar_app_usuarios_lote():
    """Cria vários usuários de uma vez a partir só do nome (ex.: colar a
    lista inteira do Comercial) — login e senha são gerados automaticamente,
    já que essas pessoas não vão acessar a ferramenta por enquanto; a
    finalidade imediata é só aparecerem nos selects de Responsável/Consultor
    Comercial (ver listar_app_usuarios_opcoes). Quando alguém da lista
    precisar logar de verdade, um admin edita o usuário e define a senha
    pela tela normal."""
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem gerenciar usuários."), 403
    data = request.get_json(silent=True) or {}
    nomes = [str(n).strip() for n in (data.get("nomes") or []) if str(n).strip()]
    if not nomes:
        return jsonify(ok=False, error="Informe pelo menos um nome."), 400
    perfil = str(data.get("perfil", "")).strip()
    if perfil not in PERFIS_USUARIO:
        perfil = "visualizacao"
    area, cargo = _ler_area_cargo(data)
    try:
        atribuicoes = _ler_atribuicoes(data, area, cargo)
    except usuarios_sql.AtribuicaoInvalida as e:
        return jsonify(ok=False, error=str(e)), 400

    criados, ignorados = [], []
    for nome in nomes:
        if usuarios_sql.nome_exibicao_em_uso(nome):
            ignorados.append(nome)
            continue
        base = _slug_usuario(nome)
        candidato = base
        sufixo = 2
        while usuarios_sql.buscar_usuario(candidato):
            candidato = f"{base}{sufixo}"
            sufixo += 1
        novo = usuarios_sql.criar_usuario(
            candidato, secrets.token_urlsafe(12), perfil=perfil, area=area,
            cargo=cargo, nome_responsavel=nome, senha_provisoria=True, atribuicoes=atribuicoes,
        )
        criados.append({"usuario": novo["usuario"], "nome_responsavel": nome})
    return jsonify(ok=True, criados=criados, ignorados=ignorados)


@bp.route("/api/app-usuarios/<usuario_id>", methods=["PUT"])
def editar_app_usuario(usuario_id):
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem gerenciar usuários."), 403
    data = request.get_json(force=True) or {}
    atual = usuarios_sql.buscar_usuario_por_id(usuario_id)
    if not atual:
        return jsonify(ok=False, error="Usuário não encontrado."), 404

    novo_nome = str(data.get("usuario", atual["usuario"])).strip()
    nova_senha = str(data.get("senha", "")).strip()
    perfil_atual = _perfil_de_usuario(atual)
    novo_perfil = str(data.get("perfil", perfil_atual)).strip()
    if novo_perfil not in PERFIS_USUARIO:
        novo_perfil = perfil_atual
    # Área/subárea antigas fora da lista atual continuam valendo enquanto
    # ninguém trocar — ver _ler_area_cargo.
    nova_area, novo_cargo = _ler_area_cargo(data, atual)
    novo_responsavel = str(data.get("nome_responsavel", atual.get("nome_responsavel", ""))).strip()

    if not novo_nome:
        return jsonify(ok=False, error="Informe o nome do usuário."), 400
    try:
        atribuicoes = _ler_atribuicoes(data, nova_area, novo_cargo, atual)
    except usuarios_sql.AtribuicaoInvalida as e:
        return jsonify(ok=False, error=str(e)), 400
    perdidos = usuarios_sql.vinculos_perdidos(usuario_id, atual.get("area"), atual, nova_area, atribuicoes)
    if perdidos:
        return _resposta_vinculos_pendentes(
            atual, perdidos, "Essa alteração tira a pessoa da carteira de clientes que ainda são dela.")
    if nova_senha and len(nova_senha) < 4:
        return jsonify(ok=False, error="A senha deve ter pelo menos 4 caracteres."), 400
    try:
        acesso = _ler_acesso(data, so_presentes=True)
    except _AcessoInvalido as e:
        return jsonify(ok=False, error=str(e), painel="acesso"), 400

    outro = usuarios_sql.buscar_usuario(novo_nome)
    if outro and outro["id"] != usuario_id:
        return jsonify(ok=False, error="Já existe um usuário com esse nome."), 400
    if usuarios_sql.nome_exibicao_em_uso(novo_responsavel, excluir_id=usuario_id):
        return jsonify(ok=False, error="Já existe um usuário com esse nome de exibição."), 400

    # Não deixa remover o último administrador (senão ninguém mais gerencia usuários).
    if perfil_atual == "adm" and novo_perfil != "adm":
        if usuarios_sql.contar_admins(excluir_id=usuario_id) == 0:
            return jsonify(ok=False, error="Precisa existir pelo menos um administrador.", painel="acesso"), 400

    campos = {
        "usuario": novo_nome,
        "usuario_norm": novo_nome.lower(),
        "perfil": novo_perfil,
        "area": nova_area,
        "cargo": novo_cargo,
        "nome_responsavel": novo_responsavel,
        "nome": str(data.get("nome", atual.get("nome", "")) or "").strip(),
        "sobrenome": str(data.get("sobrenome", atual.get("sobrenome", "")) or "").strip(),
        **acesso,
    }
    # Update parcial (só os atributos passados) — ao contrário do antigo doc_ref.set()
    # do Firestore, não precisa recopiar nome/sobrenome/aniversario/telefone/email pra
    # não apagar os campos de perfil pessoal (ver /api/app-usuario/perfil); e nunca
    # toca a foto, que fica em tabela própria.
    if nova_senha:
        campos["senha_hash"] = generate_password_hash(nova_senha)
        # Admin definiu/restaurou a senha: vira provisória até a pessoa trocar.
        campos["senha_provisoria"] = True

    salvo = usuarios_sql.atualizar_usuario(usuario_id, atribuicoes=atribuicoes, **campos)

    if usuario_id == session.get("app_usuario_id"):
        session["app_usuario_nome"] = novo_nome
        session["app_usuario_perfil"] = novo_perfil
        session["app_usuario_responsavel"] = novo_responsavel

    return jsonify(ok=True, usuario=_usuario_resposta(salvo))


def _resposta_vinculos_pendentes(usuario, vinculos, motivo):
    """409 da tela de Equipe: lista os clientes que precisam ser reatribuídos
    antes (desligar carteira, desmarcar fase, trocar área, desativar)."""
    nome = usuario.get("nome_responsavel") or usuario.get("usuario") or ""
    return jsonify(
        ok=False, codigo="clientes_pendentes", clientes=vinculos,
        error=f"{motivo} {nome} ainda é responsável por {len(vinculos)} cliente(s) — reatribua antes.",
    ), 409


@bp.route("/api/app-usuarios/<usuario_id>/ativo", methods=["PUT"])
def ativar_desativar_app_usuario(usuario_id):
    """Switch "Ativo" em Configurações > Usuários (só admin). Desativar não
    apaga nada — só bloqueia login e tira a pessoa dos selects/menções."""
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem gerenciar usuários."), 403
    ativo = bool((request.get_json(silent=True) or {}).get("ativo"))
    atual = usuarios_sql.buscar_usuario_por_id(usuario_id)
    if not atual:
        return jsonify(ok=False, error="Usuário não encontrado."), 404
    if not ativo:
        if usuario_id == session.get("app_usuario_id"):
            return jsonify(ok=False, error="Você não pode desativar o próprio usuário."), 400
        if _perfil_de_usuario(atual) == "adm" and usuarios_sql.contar_admins_ativos(excluir_id=usuario_id) == 0:
            return jsonify(ok=False, error="Precisa existir pelo menos um administrador ativo."), 400
        pendentes = usuarios_sql.vinculos_clientes([usuario_id]).get(usuario_id, [])
        if pendentes:
            return _resposta_vinculos_pendentes(atual, pendentes, "Não dá pra desativar.")
    usuarios_sql.definir_ativo(usuario_id, ativo)
    return jsonify(ok=True, ativo=ativo)


@bp.route("/api/app-usuarios/<usuario_id>", methods=["DELETE"])
def excluir_app_usuario(usuario_id):
    if not _sou_admin():
        return jsonify(ok=False, error="Apenas administradores podem gerenciar usuários."), 403
    if usuario_id == session.get("app_usuario_id"):
        return jsonify(ok=False, error="Você não pode excluir o próprio usuário enquanto está logado."), 400
    atual = usuarios_sql.buscar_usuario_por_id(usuario_id)
    if not atual:
        return jsonify(ok=False, error="Usuário não encontrado."), 404
    if _perfil_de_usuario(atual) == "adm":
        if usuarios_sql.contar_admins(excluir_id=usuario_id) == 0:
            return jsonify(ok=False, error="Precisa existir pelo menos um administrador."), 400
    motivo = usuarios_sql.motivo_para_nao_excluir(usuario_id)
    if motivo:
        return jsonify(ok=False, codigo="usar_desativar",
                       error=f"Não dá pra excluir: o usuário {motivo}. Desative em vez de excluir "
                             "— o histórico continua apontando pra ele."), 409
    try:
        usuarios_sql.excluir_usuario(usuario_id)
    except IntegrityError:
        # FK RESTRICT de tarefas.responsavel_id — não apaga silenciosamente
        # tarefa nenhuma, só avisa que precisa reatribuir antes.
        return jsonify(ok=False, error="Esse usuário tem tarefas atribuídas — reatribua antes de excluir."), 400
    return jsonify(ok=True)


@bp.route("/api/app-usuario/senha", methods=["POST"])
def trocar_minha_senha_app():
    usuario_id = session.get("app_usuario_id")
    if not usuario_id:
        return jsonify(ok=False, error="Não autenticado."), 401
    data = request.get_json(force=True) or {}
    senha_atual = str(data.get("senha_atual", ""))
    senha_nova = str(data.get("senha_nova", ""))
    if len(senha_nova) < 4:
        return jsonify(ok=False, error="A nova senha deve ter pelo menos 4 caracteres."), 400
    atual = usuarios_sql.buscar_usuario_por_id(usuario_id)
    if not atual:
        return jsonify(ok=False, error="Usuário não encontrado."), 404
    if not check_password_hash(atual["senha_hash"], senha_atual):
        return jsonify(ok=False, error="Senha atual incorreta."), 400
    usuarios_sql.atualizar_senha(usuario_id, senha_nova)
    return jsonify(ok=True)


def _perfil_pessoal(usuario_doc):
    """Campos de "Minha Conta" — nunca inclui senha_hash/usuario_norm (uso interno)."""
    return {
        "usuario": usuario_doc.get("usuario", ""),
        "nome_responsavel": usuario_doc.get("nome_responsavel", ""),
        "nome": usuario_doc.get("nome", ""),
        "sobrenome": usuario_doc.get("sobrenome", ""),
        "aniversario": usuario_doc.get("aniversario", ""),
        "aniversario_hoje": bool(usuario_doc.get("aniversario")) and usuario_doc.get("aniversario") == _hoje_mm_dd(),
        "telefone_profissional": usuario_doc.get("telefone_profissional", ""),
        "email": usuario_doc.get("email", ""),
        "foto": usuario_doc.get("foto", ""),
    }


# Folga confortável abaixo do limite de ~1MB por documento do Firestore — a foto
# já chega redimensionada/comprimida pelo navegador (ver o recorte em frontend/src/telas/minha-conta/CorteFoto.tsx), isso aqui é
# só um teto de segurança contra um upload gigante escapar do redimensionamento.
FOTO_PERFIL_MAX_CHARS = 700_000


@bp.route("/api/app-usuario/perfil", methods=["GET"])
def obter_meu_perfil():
    usuario_id = session.get("app_usuario_id")
    if not usuario_id:
        return jsonify(ok=False, error="Não autenticado."), 401
    usuario_doc = usuarios_sql.buscar_usuario_por_id(usuario_id)
    if not usuario_doc:
        return jsonify(ok=False, error="Usuário não encontrado."), 404
    return jsonify(ok=True, perfil=_perfil_pessoal(usuario_doc))


@bp.route("/api/app-usuario/perfil", methods=["PUT"])
def editar_meu_perfil():
    usuario_id = session.get("app_usuario_id")
    if not usuario_id:
        return jsonify(ok=False, error="Não autenticado."), 401

    data = request.get_json(force=True) or {}

    aniversario = str(data.get("aniversario", "")).strip()
    if aniversario and not re.fullmatch(r"(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])", aniversario):
        return jsonify(ok=False, error="Data de aniversário inválida."), 400

    foto = str(data.get("foto") or "")
    erro_foto = _validar_foto_perfil(foto)
    if erro_foto:
        return jsonify(ok=False, error=erro_foto), 400

    atual = usuarios_sql.buscar_usuario_por_id(usuario_id)
    if not atual:
        return jsonify(ok=False, error="Usuário não encontrado."), 404

    # Nome de exibição (2026-12-15): a própria pessoa edita. Seguro porque a
    # carteira liga pelo código; atualizar_usuario regrava o nome nos clientes.
    nome_exibicao = str(data.get("nome_responsavel", atual.get("nome_responsavel") or "")).strip()
    if not nome_exibicao and atual.get("nome_responsavel"):
        return jsonify(ok=False, error="Informe o nome de exibição."), 400
    if nome_exibicao != (atual.get("nome_responsavel") or ""):
        if usuarios_sql.nome_exibicao_em_uso(nome_exibicao, excluir_id=usuario_id):
            return jsonify(ok=False, error="Já existe um usuário com esse nome de exibição."), 400
        usuarios_sql.atualizar_usuario(usuario_id, nome_responsavel=nome_exibicao)
        session["app_usuario_responsavel"] = nome_exibicao

    dados = {
        "nome": str(data.get("nome", "")).strip(),
        "sobrenome": str(data.get("sobrenome", "")).strip(),
        "aniversario": aniversario,
        "telefone_profissional": str(data.get("telefone_profissional", "")).strip(),
        "email": str(data.get("email", "")).strip(),
    }
    usuarios_sql.atualizar_perfil_pessoal(usuario_id, dados)
    usuarios_sql.definir_foto(usuario_id, foto)
    _marcar_foto_na_sessao(foto)
    return jsonify(ok=True, perfil=_perfil_pessoal(dict(
        dados, usuario=session.get("app_usuario_nome", ""), nome_responsavel=nome_exibicao, foto=foto)))


def _validar_foto_perfil(foto):
    """Devolve a mensagem de erro, ou None se a foto (data URL) for aceitável."""
    if foto and not foto.startswith("data:image/"):
        return "Foto inválida."
    if len(foto) > FOTO_PERFIL_MAX_CHARS:
        return "Foto muito grande — tente uma imagem menor."
    return None


@bp.route("/api/app-usuario/foto", methods=["PUT"])
def salvar_minha_foto():
    """Só a foto — gravada assim que a pessoa confirma o ajuste (Minha conta >
    Trocar foto > Usar esta foto), sem depender do Salvar do formulário."""
    usuario_id = session.get("app_usuario_id")
    if not usuario_id:
        return jsonify(ok=False, error="Não autenticado."), 401
    foto = str((request.get_json(force=True) or {}).get("foto") or "")
    erro = _validar_foto_perfil(foto)
    if erro:
        return jsonify(ok=False, error=erro), 400
    if not usuarios_sql.buscar_usuario_por_id(usuario_id):
        return jsonify(ok=False, error="Usuário não encontrado."), 404
    usuarios_sql.definir_foto(usuario_id, foto)
    _marcar_foto_na_sessao(foto)
    return jsonify(ok=True)


@bp.route("/api/app-usuario/foto")
def foto_meu_perfil():
    """Serve a foto de perfil como imagem de verdade (não fica na sessão —
    ver comentário em _sessao_login_app sobre o limite de 4KB do cookie)."""
    usuario_id = session.get("app_usuario_id")
    if not usuario_id:
        return "", 401
    foto = usuarios_sql.obter_foto(usuario_id)
    if not foto or not foto.startswith("data:"):
        return "", 404
    cabecalho, _, b64 = foto.partition(",")
    mimetype = cabecalho.split(":")[1].split(";")[0] if ":" in cabecalho else "image/jpeg"
    return Response(base64.b64decode(b64), mimetype=mimetype, headers={"Cache-Control": "private, max-age=300"})


# Job de prazo de tarefa — mesmo padrão de throttle/thread de
# _disparar_sync_wootric_em_segundo_plano (não bloqueia quem abriu a tela,
# dispara a thread e devolve na hora; erro só atrasa pra próxima tentativa).
_PRAZO_TAREFAS_INTERVALO_SEGUNDOS = 3600  # 1h — prazo é em dias, não precisa checar mais rápido
_prazo_tarefas_estado = {"ultima_vez": 0.0, "em_andamento": False}
_prazo_tarefas_lock = threading.Lock()

_PRAZO_TAREFAS_LIMIARES = [
    (3, "tarefa_prazo_3d"),
    (1, "tarefa_prazo_1d"),
    (0, "tarefa_prazo_hoje"),
]


def verificar_prazos_tarefas():
    """Varre tarefas abertas e notifica o responsável quando o prazo está a
    3 dias, 1 dia, no mesmo dia, ou já passou (atrasada). `ja_existe` evita
    duplicar a cada vez que o job roda (ver docstring de models.Notificacao)."""
    hoje = datetime.now(FUSO_BR).date()
    for tarefa in tarefas_sql.listar_nao_concluidas():
        if not _data_valida(tarefa["data_limite"]):
            continue
        prazo = datetime.strptime(tarefa["data_limite"], "%Y-%m-%d").date()
        dias_restantes = (prazo - hoje).days
        responsavel_id = tarefa["responsavel_id"]

        if dias_restantes < 0:
            tipo = "tarefa_atrasada"
        else:
            tipo = next((t for limite, t in _PRAZO_TAREFAS_LIMIARES if dias_restantes == limite), None)
        if not tipo:
            continue
        if notificacoes_sql.ja_existe(responsavel_id, tipo, "tarefa", tarefa["id"]):
            continue
        _notificar(responsavel_id, tipo, entidade_tipo="tarefa", entidade_id=tarefa["id"])


def _disparar_verificacao_prazos_em_segundo_plano():
    def _rodar():
        try:
            verificar_prazos_tarefas()
        finally:
            with _prazo_tarefas_lock:
                _prazo_tarefas_estado["em_andamento"] = False
                _prazo_tarefas_estado["ultima_vez"] = time.time()

    with _prazo_tarefas_lock:
        if _prazo_tarefas_estado["em_andamento"]:
            return
        if time.time() - _prazo_tarefas_estado["ultima_vez"] < _PRAZO_TAREFAS_INTERVALO_SEGUNDOS:
            return
        _prazo_tarefas_estado["em_andamento"] = True
    threading.Thread(target=_rodar, daemon=True).start()


@bp.route("/api/notificacoes", methods=["GET"])
def listar_notificacoes():
    usuario_id = session.get("app_usuario_id", "")
    if not usuario_id:
        return jsonify(ok=False, error="Não autenticado."), 401
    _disparar_verificacao_prazos_em_segundo_plano()
    somente_nao_lidas = request.args.get("somente_nao_lidas") == "1"
    try:
        limite = min(max(int(request.args.get("limite") or notificacoes_sql.NOTIFICACOES_PAGINA), 1), 100)
        antes_de_id = int(request.args.get("antes_de_id") or 0) or None
    except ValueError:
        return jsonify(ok=False, error="Parâmetro inválido."), 400
    notificacoes, tem_mais, total_nao_lidas = notificacoes_sql.listar_com_total_nao_lidas(
        usuario_id, limite=limite, somente_nao_lidas=somente_nao_lidas, antes_de_id=antes_de_id,
    )
    return jsonify(ok=True, notificacoes=notificacoes, total_nao_lidas=total_nao_lidas, tem_mais=tem_mais)


@bp.route("/api/notificacoes/<int:notificacao_id>/ler", methods=["POST"])
def marcar_notificacao_lida(notificacao_id):
    usuario_id = session.get("app_usuario_id", "")
    if not usuario_id:
        return jsonify(ok=False, error="Não autenticado."), 401
    notificacoes_sql.marcar_lida(notificacao_id, usuario_id)
    return jsonify(ok=True)


@bp.route("/api/notificacoes/ler-todas", methods=["POST"])
def marcar_notificacoes_lidas():
    usuario_id = session.get("app_usuario_id", "")
    if not usuario_id:
        return jsonify(ok=False, error="Não autenticado."), 401
    notificacoes_sql.marcar_todas_lidas(usuario_id)
    return jsonify(ok=True)
