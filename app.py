import os
import re
import time

from flask import Flask, jsonify, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash

from sqlalchemy.exc import IntegrityError

import clientes_sql
import migracoes_sql
import projetos_sql
import usuarios_sql
import vite_assets

from rotas.comum import (
    APP_VERSION, AREAS_USUARIO, _CACHE_API, _CACHE_API_LOCK, CARGOS_USUARIO,
    _marcar_foto_na_sessao, _perfil_de_usuario, _sou_admin,
)
from rotas.implantacao import IMPLANTACAO_CHECKLIST_PADRAO
# app.db: o servidor_local confere o Firestore falso por ele, e os scripts
# antigos de scripts/migracoes_unicas/ leem app.db.
from rotas.comum import db  # noqa: F401
from rotas import (
    clientes, conversores, crm, dashboard, equipe, ferramentas, implantacao, migracao,
    usuarios,
)

app = Flask(__name__)
app.secret_key = os.environ.get("MIGRACAO_SECRET_KEY", os.urandom(24))
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0
# Relê templates/index.html do disco quando ele muda — sem isso (debug
# desligado) o template fica cacheado e só aparecia depois de reiniciar o
# servidor, e cada reinício custava leitura no Firestore (login + Dashboard).
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.jinja_env.auto_reload = True
# Tags das telas React (build do Vite em static/dist/, ver vite_assets.py).
app.jinja_env.globals["vite_tags"] = vite_assets.tags
app.jinja_env.globals["churn_motivos"] = clientes_sql.CHURN_MOTIVOS


# --- CONTAS DE ACESSO À PRÓPRIA FERRAMENTA (protege o app quando publicado na internet) ---
# Login/usuários são Postgres (ver usuarios_sql.py e docs/HISTORICO_DECISOES.md).
# APP_USUARIOS_COLLECTION continua existindo só porque migrar_usuarios_para_postgres.py
# ainda lê o Firestore como ORIGEM da cópia de dados — a coleção em si fica intacta lá,
# sem uso pelo app, como backup sem prazo de remoção.
#
# Cada usuário tem: usuário, hash de senha (nunca a senha em texto puro), um "perfil": adm
# (acesso total, único que gerencia outros usuários), analista (opera só nos clientes da
# própria carteira) ou visualizacao (só lê, nenhuma ação), área e cargo (ver
# AREAS_USUARIO/CARGOS_USUARIO), carteira e supervisão (usuarios_sql,
# validar_atribuicoes). A área + carteira decidem as listas de responsável
# (CS -> CSM/Implantador por fase; Comercial -> Consultor Comercial). O cargo é
# só informativo — as permissões vêm do perfil. Sem nenhum usuário cadastrado ainda, a tela de login
# vira um assistente de primeiro acesso que cria o usuário administrador inicial.
APP_USUARIOS_COLLECTION = "app_usuarios"


def _sessao_login_app(usuario_doc):
    session["app_ok"] = True
    session["app_usuario_id"] = usuario_doc["id"]
    session["app_usuario_nome"] = usuario_doc["usuario"]
    session["app_usuario_perfil"] = _perfil_de_usuario(usuario_doc)
    # Liga o usuário logado a um nome da lista de Responsável (Duda/Juan/João Pedro)
    # dos clientes de Implantação/Migração — é o que permite o toggle "Minha
    # Carteira" saber quais clientes filtrar. Vazio = sem carteira própria.
    session["app_usuario_responsavel"] = usuario_doc.get("nome_responsavel", "")
    # A sessão do Flask é um cookie assinado guardado no navegador (sem backend
    # server-side configurado) — cookies têm teto de ~4KB no navegador. Guardar a
    # foto (base64, pode passar de 6KB) direto aqui fazia o cookie de sessão inteiro
    # ser descartado silenciosamente pelo navegador, e o login parecia "voltar pra
    # tela de login" mesmo com usuário/senha corretos. Por isso só a flag aqui — a
    # foto em si é servida por /api/app-usuario/foto, lida do Postgres por request.
    _marcar_foto_na_sessao(usuario_doc.get("foto") or "")


@app.before_request
def exigir_login_app():
    if request.endpoint in ("login_app", "logout_app", "static"):
        return
    if not session.get("app_ok"):
        return redirect(url_for("login_app"))
    # Senha provisória (2026-12-02): troca obrigatória antes de entrar na
    # plataforma — tudo redireciona pra /trocar-senha até a pessoa trocar.
    if session.get("app_trocar_senha") and request.endpoint != "trocar_senha_app":
        if request.path.startswith("/api/"):
            return jsonify(ok=False, error="Troque a senha provisória antes de continuar."), 403
        return redirect(url_for("trocar_senha_app"))
    # Sessão aberta antes da v4.0 só tem "app_usuario_admin" (sem perfil) —
    # sem isso o admin logado desde antes do deploy vira não-admin até sair e
    # entrar de novo. Recarrega do Postgres uma vez e completa a sessão.
    if "app_usuario_perfil" not in session:
        usuario_doc = usuarios_sql.buscar_usuario_por_id(session.get("app_usuario_id"))
        if not usuario_doc:
            session.clear()
            return redirect(url_for("login_app"))
        _sessao_login_app(usuario_doc)
    return _registrar_presenca()


# Intervalo mínimo entre gravações de ultimo_acesso pela mesma sessão — o
# heartbeat do navegador (60s, ver presencaIniciar em static/js/equipe.js) passa por
# aqui também, então 45s garante ~1 UPDATE por minuto por sessão.
PRESENCA_INTERVALO_SEG = 45


def _registrar_presenca():
    """Atualiza "último acesso" e, no mesmo passo, derruba a sessão de quem
    foi desativado (efeito em até PRESENCA_INTERVALO_SEG)."""
    agora = time.time()
    if agora - float(session.get("app_presenca_em") or 0) < PRESENCA_INTERVALO_SEG:
        return None
    try:
        ativo = usuarios_sql.registrar_acesso(session.get("app_usuario_id"))
    except Exception:
        app.logger.exception("Falha ao registrar presença")
        return None
    if ativo is False:
        session.clear()
        if request.path.startswith("/api/"):
            return jsonify(ok=False, error="Sua conta foi desativada. Fale com um administrador."), 401
        return redirect(url_for("login_app"))
    session["app_presenca_em"] = agora
    return None


@app.route("/login-app", methods=["GET", "POST"])
def login_app():
    # Sessão ainda válida (ex.: usuário clicou "Voltar" no navegador e caiu aqui) —
    # manda direto pro app em vez de reexibir o formulário de login.
    if session.get("app_ok"):
        return redirect(url_for("index"))
    modo_setup = usuarios_sql.sem_usuarios_cadastrados()
    erro = None
    if request.method == "POST":
        usuario = request.form.get("usuario", "").strip()
        senha = request.form.get("senha", "")

        if modo_setup:
            confirmar = request.form.get("confirmar_senha", "")
            if not usuario or not senha:
                erro = "Informe usuário e senha."
            elif senha != confirmar:
                erro = "As senhas não conferem."
            elif len(senha) < 4:
                erro = "A senha deve ter pelo menos 4 caracteres."
            else:
                try:
                    novo = usuarios_sql.criar_usuario(usuario, senha, perfil="adm")
                except IntegrityError:
                    # Alguém mais rápido já concluiu o primeiro acesso nesse meio-tempo
                    # (banco vazio só acontece uma vez na vida do sistema).
                    erro = "Alguém já concluiu o primeiro acesso agora — faça login normalmente."
                else:
                    _sessao_login_app(novo)
                    return redirect(url_for("index"))
        else:
            doc = usuarios_sql.buscar_usuario(usuario) if usuario else None
            if doc and check_password_hash(doc["senha_hash"], senha):
                if not doc.get("ativo", True):
                    erro = "Este usuário está desativado. Fale com um administrador."
                else:
                    _sessao_login_app(doc)
                    if doc.get("senha_provisoria"):
                        session["app_trocar_senha"] = True
                        return redirect(url_for("trocar_senha_app"))
                    return redirect(url_for("index"))
            else:
                erro = "Usuário ou senha incorretos."

    return render_template("login_app.html", erro=erro, app_version=APP_VERSION, modo_setup=modo_setup)


@app.route("/trocar-senha", methods=["GET", "POST"])
def trocar_senha_app():
    """Tela de troca obrigatória da senha provisória (mesmo fundo do login),
    antes de acessar a plataforma. A senha atual não é pedida: a pessoa
    acabou de entrar com ela."""
    usuario_id = session.get("app_usuario_id")
    if not session.get("app_trocar_senha"):
        return redirect(url_for("index"))
    erro = None
    if request.method == "POST":
        nova = request.form.get("senha_nova", "")
        confirmar = request.form.get("confirmar_senha", "")
        atual = usuarios_sql.buscar_usuario_por_id(usuario_id)
        if not atual:
            session.clear()
            return redirect(url_for("login_app"))
        if len(nova) < 4:
            erro = "A nova senha deve ter pelo menos 4 caracteres."
        elif nova != confirmar:
            erro = "As senhas não conferem."
        elif check_password_hash(atual["senha_hash"], nova):
            erro = "A nova senha precisa ser diferente da provisória."
        else:
            usuarios_sql.atualizar_senha(usuario_id, nova)
            session.pop("app_trocar_senha", None)
            return redirect(url_for("index"))
    return render_template("trocar_senha_app.html", erro=erro, app_version=APP_VERSION,
                           nome=session.get("app_usuario_responsavel") or session.get("app_usuario_nome", ""))


@app.route("/logout-app")
def logout_app():
    session.pop("app_ok", None)
    session.pop("app_usuario_id", None)
    session.pop("app_usuario_nome", None)
    session.pop("app_usuario_perfil", None)
    session.pop("app_usuario_responsavel", None)
    session.pop("app_usuario_tem_foto", None)
    session.pop("app_trocar_senha", None)
    return redirect(url_for("login_app"))


# Painel lateral "Notas" da Ficha (2026-12-04). Interruptor pra desligar em
# produção sem remover código: NOTAS_PAINEL_ATIVO=0 esconde o botão "Notas".
NOTAS_PAINEL_ATIVO = os.environ.get("NOTAS_PAINEL_ATIVO", "1").strip().lower() not in ("0", "false", "nao", "não", "off")


def _renderizar_shell(ficha_abas_iniciais=None):
    if usuarios_sql.senha_e_provisoria(session.get("app_usuario_id")):
        session["app_trocar_senha"] = True
        return redirect(url_for("trocar_senha_app"))
    return render_template(
        "index.html",
        app_version=APP_VERSION,
        app_usuario=session.get("app_usuario_nome"),
        app_usuario_id=session.get("app_usuario_id", ""),
        app_usuario_perfil=session.get("app_usuario_perfil", "adm"),
        app_usuario_responsavel=session.get("app_usuario_responsavel", ""),
        app_usuario_tem_foto=session.get("app_usuario_tem_foto", False),
        app_usuario_foto_versao=session.get("app_usuario_foto_versao", 0),
        checklist_marcos_padrao=IMPLANTACAO_CHECKLIST_PADRAO,
        equipe_regras={
            "fases": [{"valor": f, "rotulo": usuarios_sql.FASES_EQUIPE_ROTULO[f]} for f in usuarios_sql.FASES_EQUIPE],
            "area_carteira_com_fases": usuarios_sql.AREA_CARTEIRA_COM_FASES,
            "area_carteira_sem_fases": usuarios_sql.AREA_CARTEIRA_SEM_FASES,
            "areas": AREAS_USUARIO,
            "cargos": CARGOS_USUARIO,
        },
        ficha_abas_iniciais=ficha_abas_iniciais,
        notas_painel_ativo=NOTAS_PAINEL_ATIVO,
    )


def _abas_ficha_do_cliente(cliente):
    """Quais abas opcionais da Ficha o cliente tem — derivado do cadastro
    (tem_implantacao/fase_entrada) e de ter ou já ter tido migração. MESMA
    regra de abasFichaDoCliente / clienteUsaMarcos em static/js/ficha.js e static/js/nucleo.js."""
    tem_implantacao = cliente.get("tem_implantacao", True) is not False
    return {
        "idcentral": cliente["idcentral"],
        "implantacao": tem_implantacao,
        "marcos": tem_implantacao or cliente.get("fase_entrada") == "onboarding",
        "migracao": bool(migracoes_sql.listar_migracoes(cliente["id"])),
        # Ongoing (cliente que foi pra Ongoing) ainda não existe: oculta.
        "ongoing": False,
        # Projetos: sempre visível pra cliente cadastrado (é onde se cria o
        # primeiro projeto), com a contagem de ativos no rótulo (2026-12-04).
        "projetos": True,
        "projetos_ativos": projetos_sql.contar_ativos_por_cliente().get(cliente["id"], 0),
    }


@app.route("/")
def index():
    return _renderizar_shell()


# As 3 rotas abaixo servem o mesmo shell de "/" — quem decide o que mostrar é o
# JS, lendo window.location.pathname (ver "NAVEGAÇÃO PRINCIPAL" em
# static/js/navegacao.js). É isso que faz o botão Voltar/Avançar do navegador
# funcionar entre as telas em vez de cair na tela de login. Cada uma tem seu
# próprio endpoint (em vez de todas empilhadas em "index") pra não confundir
# os "url_for('index')" já usados nos redirects de login.
@app.route("/implantacao")
def tela_implantacao():
    return _renderizar_shell()


@app.route("/implantacao/dashboard")
def tela_dashboard_implantacao():
    return _renderizar_shell()


@app.route("/migracao")
def tela_migracao():
    return _renderizar_shell()


@app.route("/onboarding")
def tela_clientes_onboarding():
    return _renderizar_shell()


@app.route("/onboarding/dashboard")
def tela_dashboard_onboarding():
    return _renderizar_shell()


@app.route("/ongoing")
def tela_clientes_ongoing():
    return _renderizar_shell()


# Dashboard do time de Ongoing — por enquanto só a página vazia.
@app.route("/migracao/dashboard")
def tela_dashboard_migracao():
    return _renderizar_shell()


@app.route("/ongoing/dashboard")
def tela_dashboard_ongoing():
    return _renderizar_shell()



@app.route("/crm/dashboard")
def tela_dashboard_crm():
    return _renderizar_shell()


@app.route("/crm/clientes")
def tela_clientes_crm():
    return _renderizar_shell()


@app.route("/crm/churn")
def tela_churn_crm():
    return _renderizar_shell()


# NPS, Flags e Projetos da CRM — por enquanto só a página vazia.
@app.route("/crm/nps")
def tela_nps_crm():
    return _renderizar_shell()


@app.route("/crm/flags")
def tela_flags_crm():
    return _renderizar_shell()


@app.route("/crm/projetos")
def tela_projetos_crm():
    return _renderizar_shell()


@app.route("/ferramentas")
def tela_ferramentas():
    return _renderizar_shell()


@app.route("/notificacoes")
def tela_notificacoes():
    return _renderizar_shell()


@app.route("/minha-conta")
def tela_minha_conta():
    return _renderizar_shell()


@app.route("/configuracoes")
@app.route("/configuracoes/<sub>")
def tela_configuracoes(sub=None):
    # Página só pra admin — quem não é cai de volta no Dashboard (o próprio
    # menu do avatar já esconde o link pra quem não é admin, isso aqui é só
    # pra barrar acesso direto pela URL). <sub> (admin/integracoes/templates)
    # nem precisa ser validado aqui — mesmo racional de /ferramentas/<sub>,
    # quem decide o conteúdo é o JS lendo o path (ver CONFIG_PAINEIS_VALIDOS).
    if not _sou_admin():
        return redirect(url_for("index"))
    return _renderizar_shell()


@app.route("/feed")
def tela_feed():
    return _renderizar_shell()


@app.route("/equipe")
@app.route("/equipe/<usuario_id>")
def tela_equipe(usuario_id=None):
    return _renderizar_shell()


# Sub-telas de Ferramentas Auxiliares (cards -> Área de Importação e Consulta /
# Envio de Comandos) — mesmo racional das rotas acima, quem decide o conteúdo é
# o JS lendo o path; <sub> nem precisa ser validado aqui.
@app.route("/ferramentas/<sub>")
def tela_ferramentas_sub(sub):
    return _renderizar_shell()


@app.route("/cliente/<idcentral>")
@app.route("/cliente/<idcentral>/<aba>")
def tela_ficha_cliente(idcentral, aba=None):
    # Abrindo a Ficha direto pela URL (link, F5): já manda na página quais
    # abas esse cliente tem, pra lateral nascer certa — sem isso ela mostrava
    # as abas padrão do HTML até /api/ficha responder e depois trocava.
    abas = None
    if session.get("app_ok"):
        try:
            cliente = clientes_sql.buscar_cliente_por_idcentral(idcentral)
            if cliente:
                abas = _abas_ficha_do_cliente(cliente)
        except Exception:
            app.logger.exception("Falha ao calcular abas iniciais da Ficha %s", idcentral)
    return _renderizar_shell(ficha_abas_iniciais=abas)


@app.after_request
def _cache_api_invalidar(resposta):
    if request.method != "GET" and request.path.startswith("/api/"):
        with _CACHE_API_LOCK:
            _CACHE_API.clear()
    return resposta


# Migração encerrada (concluída/cancelada) é histórico congelado: nenhuma
# rota de escrita em /api/clientes/<id>/migracoes/<id>/... pode alterá-la
# (veículos, modelos, planilha, verificação, edição). Uma trava central aqui
# cobre todas as rotas — inclusive as que nem buscam a migração antes de
# gravar (ex.: PUT/DELETE de veículo por id).
# ── Projetos do cliente (2026-12) ─────────────────────────────────────────
# N projetos por cliente, vários ativos ao mesmo tempo, separados da jornada.
# Rastreabilidade em duas camadas: (1) toda criação/edição/etapa vai pro
# log_auditoria (entidade_tipo="projeto") — é a linha do tempo do projeto;
# (2) os marcos (criado, iniciado, paralisado, retomado, concluído,
# cancelado, reaberto) viram acontecimentos na Timeline do cliente
# (cliente_eventos, setor CS, origem_tipo="projeto"). historico_cliente
# também é gravada pelo registrar_acao, mas nenhuma tela lê.

_RE_ROTA_PROJETO = re.compile(r"^/api/clientes/\d+/projetos/(\d+)(/.*)?$")


@app.before_request
def _bloquear_escrita_em_projeto_encerrado():
    """Projeto concluído/cancelado é só leitura (fica no Histórico da aba
    Projetos). Exceções: "reabrir" e o DELETE do projeto inteiro (só adm —
    limpeza de cadastro errado, checada na própria rota)."""
    if request.method not in ("POST", "PUT", "PATCH", "DELETE"):
        return None
    m = _RE_ROTA_PROJETO.match(request.path)
    if not m:
        return None
    resto = m.group(2) or ""
    if resto == "/reabrir" or (request.method == "DELETE" and resto in ("", "/")):
        return None
    projeto = projetos_sql.buscar_projeto(int(m.group(1)))
    if projeto and not projeto["ativo"]:
        return jsonify(ok=False, error="Esse projeto já foi encerrado e está no histórico — reabra pra alterar."), 400
    return None


_RE_ROTA_MIGRACAO = re.compile(r"^/api/clientes/\d+/migracoes/(\d+)(/|$)")


@app.before_request
def _bloquear_escrita_em_migracao_encerrada():
    if request.method not in ("POST", "PUT", "PATCH", "DELETE"):
        return None
    m = _RE_ROTA_MIGRACAO.match(request.path)
    if not m:
        return None
    migracao = migracoes_sql.buscar_migracao(int(m.group(1)))
    if migracao and migracao.get("status") != "em_andamento":
        return jsonify(ok=False, error="Essa migração já foi encerrada e está no histórico — não pode mais ser alterada."), 400
    return None



# --- BLUEPRINTS (rotas/, ver docs/DOCUMENTACAO_TECNICA.md) ---
# Os hooks acima (@app.before_request / @app.after_request) valem para
# todas as rotas, inclusive as dos Blueprints.
app.register_blueprint(usuarios.bp)
app.register_blueprint(equipe.bp)
app.register_blueprint(clientes.bp)
app.register_blueprint(implantacao.bp)
app.register_blueprint(crm.bp)
app.register_blueprint(dashboard.bp)
app.register_blueprint(migracao.bp)
app.register_blueprint(ferramentas.bp)
for _bp in conversores.BLUEPRINTS:
    app.register_blueprint(_bp)

if __name__ == "__main__":
    # threaded=True: sem isso, o servidor de dev do Werkzeug atende 1
    # requisição POR VEZ pro processo inteiro — qualquer chamada lenta em
    # andamento (ex.: sincronizar planilha de CS, criar planilha no Drive,
    # qualquer chamada à API do Google Sheets/Drive) prende TODAS as outras
    # abas/requisições até terminar, inclusive rotas que já são rápidas
    # (como /api/migracao/clientes). É a causa mais provável de "às vezes
    # trava, às vezes não" no ambiente local — em produção isso é papel do
    # gunicorn (múltiplos workers), não desse app.run().
    app.run(host="127.0.0.1", port=5000, debug=False, threaded=True)
