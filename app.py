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
import click
import versao
import vite_assets

from rotas.comum import (
    APP_VERSION, _CACHE_API, _CACHE_API_LOCK, _marcar_foto_na_sessao, _perfil_de_usuario,
)
# app.db: o servidor_local confere o Firestore falso por ele, e os scripts
# antigos de scripts/migracoes_unicas/ leem app.db.
from rotas.comum import db  # noqa: F401
from rotas import (
    api_externa, app_personalizado, atualizacoes, clientes, contatos, conversores, crm, dashboard, equipe, evolucao, ferramentas,
    implantacao, mensagem_templates, meu_painel, migracao, paginas, perfis_acesso, radar, urs, usuarios,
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
# Versão no canto inferior esquerdo (versao.py: regra MAIOR.MENOR.N por commits).
app.jinja_env.globals["versao_sistema"] = versao.versao_atual
versao.aquecer_em_segundo_plano()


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
    # API externa: sem sessão — autentica por chave no próprio blueprint
    # (rotas/api_externa.py).
    if request.path.startswith(api_externa.PREFIXO):
        return
    # Webhook do Radar: sem sessão — autentica pela assinatura HMAC na
    # própria rota (rotas/radar.py). Só esse caminho exato, nada mais.
    if request.path == radar.WEBHOOK_PATH:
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
        return redirect(url_for("paginas.index"))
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
                    return redirect(url_for("paginas.index"))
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
                    return redirect(url_for("paginas.index"))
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
        return redirect(url_for("paginas.index"))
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
            return redirect(url_for("paginas.index"))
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
# também é gravada pelo registrar_acao, mas nenhuma tela lê as linhas de
# projeto (só as de tarefa: /api/clientes/<id>/historico-tarefas).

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
app.register_blueprint(paginas.bp)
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
app.register_blueprint(urs.bp)
app.register_blueprint(evolucao.bp)
app.register_blueprint(contatos.bp)
app.register_blueprint(meu_painel.bp)
app.register_blueprint(app_personalizado.bp)
app.register_blueprint(mensagem_templates.bp)
app.register_blueprint(atualizacoes.bp)
app.register_blueprint(perfis_acesso.bp)
app.register_blueprint(api_externa.bp)
app.register_blueprint(api_externa.bp_painel)
app.register_blueprint(radar.bp)


@app.cli.command("importar-saude-planilha")
def comando_importar_saude_planilha():
    """Importação ÚNICA da coluna "Saude" da planilha de CS como registro de
    Health Score origem "planilha" (histórico anterior ao cálculo do sistema).
    Idempotente: quem já tem registro de planilha é pulado."""
    import health_sql
    r = health_sql.importar_saude_da_planilha()
    click.echo(f"Saude da planilha: {r['importados']} importados, {r['sem_saude']} sem valor, "
               f"{r['ja_tinham']} já tinham registro.")


@app.cli.command("rotina-health")
def comando_rotina_health():
    """Roda já a rotina diária do Health Score (conta chamados, se a chave do
    SSX Desk existir, e grava o score de hoje de todos os clientes ativos)."""
    import health_sql
    from rotas.evolucao import _contador_de_chamados
    r = health_sql.executar_rotina_diaria(contar=_contador_de_chamados())
    click.echo(f"{r['clientes']} clientes ativos: {r['chamados_contados']} contagens de chamados, "
               f"{r['scores']} scores gravados.")


@app.cli.command("importar-urs")
@click.option("--completo", is_flag=True, help="Reimporta o histórico inteiro (padrão: só datas >= última importada).")
def comando_importar_urs(completo):
    """Importa a planilha de log de URs (ver urs_sql.py)."""
    import urs_sql
    resumo = urs_sql.importar_urs(completo=completo)
    for chave, rotulo in (("comunicacao", "ur_comunicacao"), ("base", "ur_base")):
        r = resumo[chave]
        click.echo(f"{rotulo}: {r['gravadas']} linhas gravadas"
                   f" (desde {r['desde'] or 'o início'}; {r['invalidas']} inválidas ignoradas)")
    if resumo["sem_cliente"]:
        click.echo(f"AVISO: {len(resumo['sem_cliente'])} base(s) sem cliente com esse base_ssx "
                   "(linhas gravadas com cliente_id vazio):")
        for item in resumo["sem_cliente"]:
            click.echo(f"  {item['base_ssx']}: {item['linhas']} linha(s)")


@app.cli.command("radar-recuperar-eventos")
def comando_radar_recuperar_eventos():
    """Busca no Radar (GET /eventos) os eventos depois do último gravado
    e processa cada um como se tivesse chegado pelo webhook. O Radar só
    guarda 30 dias."""
    import radar_sql
    resumo = radar_sql.recuperar_eventos()
    click.echo("Radar: " + ", ".join(f"{chave}={valor}" for chave, valor in resumo.items()))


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
