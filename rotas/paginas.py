"""Rotas que devolvem a página (index.html): telas, Ficha do Cliente e
Ferramentas.

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os

from flask import Blueprint, current_app, redirect, render_template, session, url_for

import clientes_sql
import marcos_implantacao
import migracoes_sql
import projetos_sql
import usuarios_sql

from rotas.comum import APP_VERSION, AREAS_USUARIO, CARGOS_USUARIO, _sou_admin
from rotas.implantacao import IMPLANTACAO_CHECKLIST_PADRAO

bp = Blueprint("paginas", __name__)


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
        marcos_implantacao=marcos_implantacao.regras_para_o_front(),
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
        # Churn (2026-12-07): só quem tem cancelamento registrado.
        "churn": clientes_sql.obter_churn(cliente["id"]) is not None,
    }


@bp.route("/")
def index():
    return _renderizar_shell()


# As 3 rotas abaixo servem o mesmo shell de "/" — quem decide o que mostrar é o
# JS, lendo window.location.pathname (ver "NAVEGAÇÃO PRINCIPAL" em
# static/js/navegacao.js). É isso que faz o botão Voltar/Avançar do navegador
# funcionar entre as telas em vez de cair na tela de login. Cada uma tem seu
# próprio endpoint (em vez de todas empilhadas em "index") pra não confundir
# os "url_for('paginas.index')" já usados nos redirects de login.
@bp.route("/dashboard")
def tela_dashboard():
    # "/" virou o Meu painel (2026-12-08); o Dashboard mora aqui.
    return _renderizar_shell()


@bp.route("/implantacao")
def tela_implantacao():
    return _renderizar_shell()


@bp.route("/implantacao/dashboard")
def tela_dashboard_implantacao():
    return _renderizar_shell()


@bp.route("/migracao")
def tela_migracao():
    return _renderizar_shell()


@bp.route("/onboarding")
def tela_clientes_onboarding():
    return _renderizar_shell()


@bp.route("/onboarding/dashboard")
def tela_dashboard_onboarding():
    return _renderizar_shell()


@bp.route("/ongoing")
def tela_clientes_ongoing():
    return _renderizar_shell()


# Dashboard do time de Ongoing — por enquanto só a página vazia.
@bp.route("/migracao/dashboard")
def tela_dashboard_migracao():
    return _renderizar_shell()


@bp.route("/ongoing/dashboard")
def tela_dashboard_ongoing():
    return _renderizar_shell()



@bp.route("/crm/dashboard")
def tela_dashboard_crm():
    return _renderizar_shell()


@bp.route("/crm/clientes")
def tela_clientes_crm():
    return _renderizar_shell()


@bp.route("/crm/churn")
def tela_churn_crm():
    return _renderizar_shell()


@bp.route("/crm/contatos")
def tela_contatos_crm():
    return _renderizar_shell()


# NPS, Flags e Projetos da CRM — por enquanto só a página vazia.
@bp.route("/crm/nps")
def tela_nps_crm():
    return _renderizar_shell()


@bp.route("/crm/flags")
def tela_flags_crm():
    return _renderizar_shell()


@bp.route("/crm/projetos")
def tela_projetos_crm():
    return _renderizar_shell()


@bp.route("/app-personalizado")
def tela_app_personalizado():
    return _renderizar_shell()


@bp.route("/ferramentas")
def tela_ferramentas():
    return _renderizar_shell()


@bp.route("/notificacoes")
def tela_notificacoes():
    return _renderizar_shell()


@bp.route("/minha-conta")
def tela_minha_conta():
    return _renderizar_shell()


@bp.route("/configuracoes")
@bp.route("/configuracoes/<sub>")
def tela_configuracoes(sub=None):
    # Página só pra admin — quem não é cai de volta no Dashboard (o próprio
    # menu do avatar já esconde o link pra quem não é admin, isso aqui é só
    # pra barrar acesso direto pela URL). <sub> (admin/integracoes/templates)
    # nem precisa ser validado aqui — mesmo racional de /ferramentas/<sub>,
    # quem decide o conteúdo é o JS lendo o path (ver CONFIG_PAINEIS_VALIDOS).
    if not _sou_admin():
        return redirect(url_for("paginas.index"))
    return _renderizar_shell()


@bp.route("/feed")
def tela_feed():
    return _renderizar_shell()


@bp.route("/equipe")
@bp.route("/equipe/<usuario_id>")
def tela_equipe(usuario_id=None):
    return _renderizar_shell()


# Sub-telas de Ferramentas Auxiliares (cards -> Área de Importação e Consulta /
# Envio de Comandos) — mesmo racional das rotas acima, quem decide o conteúdo é
# o JS lendo o path; <sub> nem precisa ser validado aqui.
@bp.route("/ferramentas/<sub>")
def tela_ferramentas_sub(sub):
    return _renderizar_shell()


@bp.route("/cliente/<idcentral>")
@bp.route("/cliente/<idcentral>/<aba>")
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
            current_app.logger.exception("Falha ao calcular abas iniciais da Ficha %s", idcentral)
    return _renderizar_shell(ficha_abas_iniciais=abas)
