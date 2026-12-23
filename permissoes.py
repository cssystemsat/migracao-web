"""Perfis de acesso por aba — etapa 1 (2026-12-09).

Fonte única do catálogo de abas do menu lateral e da regra que decide quais
abas um usuário vê. Quem usa:
- rotas/paginas.py: dados da lateral (grupos visíveis) e o decorator
  `requer_aba` nas rotas de página;
- frontend React (via dados-app.permissoesCatalogo / dados-app.abasLiberadas):
  lateral, rotas, irParaTela e a árvore de checkboxes (modal de usuário e
  Configurações → Templates → Perfis de acesso);
- rotas/usuarios.py e rotas/perfis_acesso.py: validação do que é salvo.

Formato das permissões (template ou personalizadas do usuário), já pensando na
etapa 2 (ações dentro da aba): {"clientes-crm": ["ver"], "churn-crm": ["ver"]}.
Aba liberada = chave do catálogo com "ver" na lista. Hoje "ver" é a única ação.

As APIs (/api/...) NÃO são barradas por aba nesta etapa — só o menu, as rotas
de página e a navegação do front (ver docs/HISTORICO_DECISOES.md). As ações
continuam controladas por `usuarios.perfil` (adm/analista/visualizacao).
Exceção: as áreas de Configurações (antes só adm) — as APIs delas aceitam adm
OU quem tem a aba (`pode_area_config`), senão a área marcada não funcionaria.
Usuários e Perfis de acesso seguem só do adm.
"""
from functools import wraps

from flask import g, redirect, session, url_for

ACAO_VER = "ver"

# Grupos da árvore, na ordem da lateral (frontend/src/casca/itensLateral.ts).
# "geral" não é grupo no sidebar (Dashboard e Feed ficam soltos lá), só na
# árvore, pra organizar. Itens com grupo None ficam soltos na árvore também.
GRUPOS_ABAS = [
    {"chave": "geral", "rotulo": "Geral", "icone": "grid_view"},
    {"chave": "equipe", "rotulo": "Equipe", "icone": "badge"},
    {"chave": "crm", "rotulo": "CRM", "icone": "groups"},
    {"chave": "onboarding", "rotulo": "Onboarding", "icone": "how_to_reg"},
    {"chave": "ongoing", "rotulo": "Ongoing", "icone": "autorenew"},
    {"chave": "migracao", "rotulo": "Migração", "icone": "sync_alt"},
    {"chave": "ferramentas", "rotulo": "Ferramentas Auxiliares", "icone": "build_circle"},
    {"chave": "configuracoes", "rotulo": "Configurações", "icone": "settings"},
]


def _aba(chave, rotulo, grupo, icone):
    return {"chave": chave, "rotulo": rotulo, "grupo": grupo, "icone": icone,
            "acoes_disponiveis": [ACAO_VER]}


# Chaves = as telas de CAMINHO_POR_TELA (frontend/src/casca/telas.ts). Aba nova que
# entrar aqui NÃO fica liberada sozinha em template nenhum (templates guardam
# a lista explícita); só quem não tem template nem personalização (acesso
# total) e o adm passam a ver na hora.
CATALOGO_ABAS = [
    _aba("dashboard", "Dashboard", "geral", "grid_view"),
    _aba("feed", "Feed", "geral", "dynamic_feed"),
    _aba("equipe", "Pessoas", "equipe", "group"),
    _aba("quadro-tarefas", "Quadro de tarefas", "equipe", "view_kanban"),
    _aba("dashboard-crm", "Dashboard CRM", "crm", "bar_chart"),
    _aba("clientes-crm", "Clientes", "crm", "groups"),
    _aba("nps-crm", "NPS", "crm", "sentiment_satisfied"),
    _aba("flags-crm", "Flags", "crm", "flag"),
    _aba("churn-crm", "Churn", "crm", "trending_down"),
    _aba("contatos-crm", "Contatos", "crm", "call"),
    _aba("projetos-crm", "Projetos", "crm", "folder_open"),
    _aba("dashboard-implantacao", "Dashboard de Implantação", "onboarding", "monitoring"),
    _aba("dashboard-onboarding", "Dashboard de Onboarding", "onboarding", "insights"),
    _aba("implantacao", "Controle de Marcos", "onboarding", "checklist"),
    _aba("dashboard-ongoing", "Dashboard de Ongoing", "ongoing", "monitoring"),
    _aba("clientes-ongoing", "Clientes em Ongoing", "ongoing", "list"),
    _aba("dashboard-migracao", "Dashboard de Migração", "migracao", "monitoring"),
    _aba("migracao", "Controle de Migração", "migracao", "swap_horiz"),
    _aba("app-personalizado", "App Personalizado", None, "smartphone"),
    # Ferramentas Auxiliares por página (2026-12-09). Não são telas de
    # TELAS_NAV e sim sub-telas de "ferramentas" (/ferramentas/<sub>) — ver
    # ABA_POR_SUB_FERRAMENTAS. A visão geral (/ferramentas) abre pra quem tem
    # pelo menos uma delas e mostra só os cards liberados.
    _aba("ferramentas-central-importacao", "Central de Importação SSX", "ferramentas", "grid_view"),
    _aba("ferramentas-comandos", "Envio de Comandos", "ferramentas", "send"),
    _aba("ferramentas-quebra-string", "Quebra-String", "ferramentas", "code"),
    _aba("ferramentas-validador", "Validador de Planilha", "ferramentas", "task_alt"),
    # Áreas de Configurações (2026-12-09). Usuários e Templates → Perfis de
    # acesso NÃO entram: continuam só do adm (quem tivesse essas duas poderia
    # se dar qualquer acesso). Ver CONFIG_ABA_POR_PAINEL e config_liberada.
    _aba("config-templates-objetivos", "Templates de objetivos", "configuracoes", "flag"),
    _aba("config-contatos", "Contatos ativos", "configuracoes", "call"),
    _aba("config-health", "Health Score", "configuracoes", "monitor_heart"),
    _aba("config-integracoes", "Integrações", "configuracoes", "cable"),
    _aba("config-atualizacoes", "Últimas atualizações", "configuracoes", "new_releases"),
]
CHAVES_ABAS = tuple(a["chave"] for a in CATALOGO_ABAS)
_ACOES_POR_ABA = {a["chave"]: set(a["acoes_disponiveis"]) for a in CATALOGO_ABAS}

# Painel de Configurações (/configuracoes/<painel>, CONFIG_PAINEIS em
# frontend/src/roteador/regras.ts) -> aba do catálogo. Painel fora daqui ("admin" = Usuários) é
# só do adm; em Templates, a área perfis-acesso também é só do adm.
CONFIG_ABA_POR_PAINEL = {
    "templates": "config-templates-objetivos",
    "contatos": "config-contatos",
    "health": "config-health",
    "integracoes": "config-integracoes",
    "atualizacoes": "config-atualizacoes",
}
ABAS_CONFIG = tuple(a["chave"] for a in CATALOGO_ABAS if a["grupo"] == "configuracoes")

# Fora da árvore: sempre liberadas pra todo mundo.
ABAS_SEMPRE_LIBERADAS = ("meu-painel", "minha-conta", "notificacoes", "ficha")

# Grupos do SIDEBAR (ids sidebar-grupo-<x>) -> abas do catálogo dentro deles.
# Grupo sem nenhuma aba liberada some inteiro do menu.
ABAS_POR_GRUPO_SIDEBAR = {
    "equipe": ("equipe", "quadro-tarefas"),
    "crm": ("dashboard-crm", "clientes-crm", "nps-crm", "flags-crm", "churn-crm", "contatos-crm", "projetos-crm"),
    "onboarding": ("dashboard-implantacao", "dashboard-onboarding", "implantacao"),
    "ongoing": ("dashboard-ongoing", "clientes-ongoing"),
    "migracao": ("dashboard-migracao", "migracao"),
    "ferramentas": ("ferramentas-central-importacao", "ferramentas-comandos",
                    "ferramentas-quebra-string", "ferramentas-validador"),
}

# Sub-tela de Ferramentas (FERRAMENTAS_SUBTELAS em frontend/src/roteador/regras.ts) -> aba do
# catálogo. Conversores, Importação/Consulta e Atalhos vivem dentro da
# Central de Importação. Sub-tela fora daqui (ex.: sync-planilha, só adm)
# exige só ter alguma aba de Ferramentas.
_CENTRAL = "ferramentas-central-importacao"
ABA_POR_SUB_FERRAMENTAS = {
    "central-importacao": _CENTRAL, "importacao-consulta": _CENTRAL, "atalhos": _CENTRAL,
    "conversor-clientes": _CENTRAL, "conversor-veiculos": _CENTRAL, "conversor-rastreadores": _CENTRAL,
    "conversor-simcards": _CENTRAL, "conversor-areas": _CENTRAL, "conversor-kml": _CENTRAL,
    "conversor-uo": _CENTRAL, "conversor-colaboradores": _CENTRAL, "conversor-viagens": _CENTRAL,
    "conversor-abastecimento": _CENTRAL,
    "comandos": "ferramentas-comandos",
    "quebra-string": "ferramentas-quebra-string",
}


class PermissoesInvalidas(ValueError):
    """Formato errado ou chave/ação fora do catálogo — só ao SALVAR."""


def normalizar_permissoes(valor):
    """Leitura tolerante: descarta chave fora do catálogo, ação fora de
    acoes_disponiveis e aba sem nenhuma ação. Não-dict vira {}."""
    if not isinstance(valor, dict):
        return {}
    limpo = {}
    for chave in CHAVES_ABAS:  # ordem do catálogo
        acoes = valor.get(chave)
        if not isinstance(acoes, list):
            continue
        validas = [a for a in acoes if a in _ACOES_POR_ABA[chave]]
        if validas:
            limpo[chave] = sorted(set(validas))
    return limpo


def validar_permissoes(valor):
    """Escrita estrita: dict {chave: [ações]}; chave fora do catálogo, ação
    desconhecida ou lista vazia -> PermissoesInvalidas. {} é válido (nenhuma
    aba). Devolve normalizado (ordem do catálogo, ações sem repetição)."""
    if not isinstance(valor, dict):
        raise PermissoesInvalidas("Permissões em formato inválido.")
    for chave, acoes in valor.items():
        if chave not in _ACOES_POR_ABA:
            raise PermissoesInvalidas(f"Aba desconhecida: {chave}.")
        if not isinstance(acoes, list) or not acoes:
            raise PermissoesInvalidas(f"Aba {chave} sem nenhuma ação.")
        desconhecidas = [a for a in acoes if a not in _ACOES_POR_ABA[chave]]
        if desconhecidas:
            raise PermissoesInvalidas(f"Ação inválida em {chave}: {', '.join(map(str, desconhecidas))}.")
    return normalizar_permissoes(valor)


def abas_de_permissoes(permissoes):
    """Chaves com "ver" — as abas liberadas por um dict de permissões."""
    return {chave for chave, acoes in normalizar_permissoes(permissoes).items() if ACAO_VER in acoes}


def abas_padrao():
    """Padrão de quem não tem template nem personalização: tudo MENOS
    Configurações — Configurações só vem marcada explicitamente (ou pelo
    adm). Aba nova do catálogo (fora de Configurações) entra aqui na hora."""
    return {c for c in CHAVES_ABAS if c not in ABAS_CONFIG}


def abas_efetivas(perfil, permissoes_personalizadas, tem_template, permissoes_template):
    """A ÚNICA regra de quais abas do catálogo o usuário vê:
    1. perfil "adm" -> todas;
    2. permissoes_personalizadas não-None -> as dele ({} = nenhuma);
    3. ligado a um template -> as do template;
    4. sem nenhum dos dois -> todas MENOS as de Configurações (deploy não
       quebra ninguém e não abre Configurações pra quem nunca teve).
    None e {} NÃO são a mesma coisa: None = segue o template; {} =
    personalizado sem nenhuma aba (só as sempre liberadas)."""
    if perfil == "adm":
        return set(CHAVES_ABAS)
    if permissoes_personalizadas is not None:
        return abas_de_permissoes(permissoes_personalizadas)
    if tem_template:
        return abas_de_permissoes(permissoes_template)
    return abas_padrao()


def abas_do_usuario_logado():
    """Calculado do banco a cada request (cache só dentro do próprio request,
    em flask.g) — mudar o template vale no próximo F5, sem relogar. Sem
    usuário identificado na sessão: todas (o login é barrado antes, em
    app.before_request)."""
    if "abas_liberadas" in g:
        return g.abas_liberadas
    import perfis_acesso_sql  # import tardio: evita ciclo com models/db_sql
    dados = perfis_acesso_sql.dados_de_acesso(session.get("app_usuario_id"))
    if dados is None:
        abas = set(CHAVES_ABAS) if session.get("app_usuario_perfil") == "adm" else abas_padrao()
    else:
        abas = abas_efetivas(dados["perfil"], dados["permissoes_personalizadas"],
                             dados["tem_template"], dados["permissoes_template"])
    g.abas_liberadas = abas
    return abas


def aba_liberada(chave):
    return chave in ABAS_SEMPRE_LIBERADAS or chave in abas_do_usuario_logado()


def ferramentas_liberada(sub=None):
    """/ferramentas (sub None): alguma aba de Ferramentas; /ferramentas/<sub>:
    a aba daquela sub-tela (ou alguma, se a sub-tela não está no mapa)."""
    abas = abas_do_usuario_logado()
    chave = ABA_POR_SUB_FERRAMENTAS.get(sub) if sub else None
    if chave:
        return chave in abas
    return any(a in abas for a in ABAS_POR_GRUPO_SIDEBAR["ferramentas"])


def config_liberada(painel=None, sub2=None):
    """Configurações. adm: tudo. Os demais: painel None/"inicio" (tela de
    escolha) se tiver alguma área; "admin" (Usuários) e Templates →
    perfis-acesso nunca; o resto, a aba do painel (CONFIG_ABA_POR_PAINEL).
    Painel desconhecido conta como a tela de escolha."""
    if session.get("app_usuario_perfil") == "adm":
        return True
    abas = abas_do_usuario_logado()
    if painel == "admin" or (painel == "templates" and sub2 == "perfis-acesso"):
        return False
    chave = CONFIG_ABA_POR_PAINEL.get(painel)
    if chave:
        return chave in abas
    return any(a in abas for a in ABAS_CONFIG)


def pode_area_config(chave):
    """APIs de uma área de Configurações: adm ou quem tem a aba (antes era
    só adm)."""
    return session.get("app_usuario_perfil") == "adm" or chave in abas_do_usuario_logado()


def redirecionar_se_sem_aba(chave):
    """None se pode; senão o redirect pra "/" (Meu painel). Pra rota que
    decide a aba pelo parâmetro (ex.: /equipe/tarefas)."""
    if not session.get("app_ok") or aba_liberada(chave):
        return None
    return redirect(url_for("paginas.index"))


def requer_aba(chave):
    """Decorator das rotas de PÁGINA: quem não tem a aba volta pro Meu painel
    (mesmo racional de /configuracoes pra quem não é adm)."""
    def decorador(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            barrado = redirecionar_se_sem_aba(chave)
            return barrado if barrado is not None else view(*args, **kwargs)
        return wrapper
    return decorador


def catalogo_para_o_front():
    return {
        "grupos": GRUPOS_ABAS,
        "abas": CATALOGO_ABAS,
        "sempre_liberadas": list(ABAS_SEMPRE_LIBERADAS),
        "ferramentas_por_sub": ABA_POR_SUB_FERRAMENTAS,
        "ferramentas_abas": list(ABAS_POR_GRUPO_SIDEBAR["ferramentas"]),
        "config_por_painel": CONFIG_ABA_POR_PAINEL,
        "config_abas": list(ABAS_CONFIG),
    }


def grupos_sidebar_visiveis(abas):
    return {grupo: any(a in abas for a in itens) for grupo, itens in ABAS_POR_GRUPO_SIDEBAR.items()}
