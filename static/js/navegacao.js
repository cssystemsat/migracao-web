// --- TEMA ESCURO ---
// Dois controles pro mesmo estado: o switch de dentro do menu do usuário
// (chkTemaEscuro) e o botão de ícone solto na topbar (mockup) — aplicarTema
// é o ponto único que muda o <html data-theme> e mantém os dois em sincronia.
const chkTemaEscuro = el("chk-tema-escuro");
const topbarTemaToggle = el("topbar-tema-toggle");
const topbarTemaIcone = el("topbar-tema-icone");

function aplicarTema(escuro) {
  if (escuro) {
    document.documentElement.setAttribute("data-theme", "dark");
    localStorage.setItem("tema", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem("tema", "claro");
  }
  chkTemaEscuro.checked = escuro;
  topbarTemaIcone.textContent = escuro ? "light_mode" : "dark_mode";
  topbarTemaToggle.title = escuro ? "Alternar pro tema claro" : "Alternar pro tema escuro";
}

aplicarTema(document.documentElement.getAttribute("data-theme") === "dark");
chkTemaEscuro.addEventListener("change", () => aplicarTema(chkTemaEscuro.checked));
topbarTemaToggle.addEventListener("click", () => aplicarTema(!chkTemaEscuro.checked));

// --- SIDEBAR MINIMIZÁVEL ---
const sidebarEl = el("sidebar");
const sidebarToggle = el("sidebar-toggle");

function aplicarEstadoSidebar(recolhida) {
  sidebarEl.classList.toggle("recolhida", recolhida);
  sidebarToggle.title = recolhida ? "Expandir menu" : "Recolher menu";
  sidebarToggle.setAttribute("aria-label", sidebarToggle.title);
  sidebarToggle.setAttribute("aria-expanded", String(!recolhida));
}

aplicarEstadoSidebar(localStorage.getItem("sidebar_state") === "collapsed");

sidebarToggle.addEventListener("click", () => {
  const recolhida = !sidebarEl.classList.contains("recolhida");
  aplicarEstadoSidebar(recolhida);
  localStorage.setItem("sidebar_state", recolhida ? "collapsed" : "expanded");
  // Abrir/recolher a sidebar fecha todos os grupos (pedido da usuária).
  fecharTodosGruposSidebar();
});

const SIDEBAR_GRUPOS = {
  migracao: { botao: el("sidebar-grupo-migracao"), submenu: el("sidebar-subnav-migracao") },
  crm: { botao: el("sidebar-grupo-crm"), submenu: el("sidebar-subnav-crm") },
  onboarding: { botao: el("sidebar-grupo-onboarding"), submenu: el("sidebar-subnav-onboarding") },
  ongoing: { botao: el("sidebar-grupo-ongoing"), submenu: el("sidebar-subnav-ongoing") },
  ferramentas: { botao: el("sidebar-grupo-ferramentas"), submenu: el("sidebar-subnav-ferramentas") },
  equipe: { botao: el("sidebar-grupo-equipe"), submenu: el("sidebar-subnav-equipe") },
};
// Grupo sem nenhuma aba liberada nem é renderizado (perfis de acesso,
// templates/partes/sidebar.html) — sai do mapa pra ninguém tocar em null.
Object.keys(SIDEBAR_GRUPOS).forEach((nome) => { if (!SIDEBAR_GRUPOS[nome].botao) delete SIDEBAR_GRUPOS[nome]; });

// Perfis de acesso por aba (2026-12-09, etapa 1). Fonte: permissoes.py, via
// window.PERMISSOES_CATALOGO / window.ABAS_LIBERADAS (calculadas a cada
// carregamento da página). Tela fora do catálogo (Meu painel, Ficha, Minha
// conta, Notificações, Configurações) não passa por aqui — Configurações tem
// regra própria (configLiberada). É só a camada de UI: o backend também
// barra as rotas de página (requer_aba); as APIs ainda não (etapa 2), menos
// as das áreas de Configurações.
const ABAS_LIBERADAS = new Set(window.ABAS_LIBERADAS || []);
const ABAS_DO_CATALOGO = new Set(((window.PERMISSOES_CATALOGO || {}).abas || []).map((a) => a.chave));
// Ferramentas Auxiliares: cada página é uma aba (ferramentas_por_sub); a
// visão geral abre com pelo menos uma. Mesma regra de
// permissoes.ferramentas_liberada.
const FERRAMENTAS_ABA_POR_SUB = (window.PERMISSOES_CATALOGO || {}).ferramentas_por_sub || {};
const FERRAMENTAS_ABAS = (window.PERMISSOES_CATALOGO || {}).ferramentas_abas || [];
// Configurações (2026-12-09): adm tudo; os demais, as áreas marcadas no
// perfil de acesso — Usuários e Perfis de acesso só adm. Mesma regra de
// permissoes.config_liberada (window.CONFIG_PODE vem pronto do backend).
const CONFIG_PODE = window.CONFIG_PODE || {};
function configLiberada(sub, sub2) {
  if (!CONFIG_PODE.inicio) return false;
  if (!sub || sub === "inicio") return true;
  if (sub === "templates" && sub2 === "perfis-acesso") return !!CONFIG_PODE["perfis-acesso"];
  return CONFIG_PODE[sub] !== false;
}

function telaLiberada(tela, sub) {
  if (tela === "ferramentas") {
    const aba = sub && FERRAMENTAS_ABA_POR_SUB[sub];
    return aba ? ABAS_LIBERADAS.has(aba) : FERRAMENTAS_ABAS.some((a) => ABAS_LIBERADAS.has(a));
  }
  return !ABAS_DO_CATALOGO.has(tela) || ABAS_LIBERADAS.has(tela);
}

// Grupos do sidebar (CRM, Implantação, Onboarding...) NÃO lembram mais se
// estavam abertos: sempre começam fechados ao carregar a página e fecham
// todos ao abrir/recolher a sidebar (pedido da usuária). O grupo da tela
// atual também não abre sozinho — só fica destacado (.ativo).
function definirGrupoSidebar(nome, expandido) {
  const grupo = SIDEBAR_GRUPOS[nome];
  grupo.botao.setAttribute("aria-expanded", String(expandido));
  grupo.submenu.classList.toggle("hidden", !expandido);
}

function fecharTodosGruposSidebar() {
  Object.keys(SIDEBAR_GRUPOS).forEach((nome) => definirGrupoSidebar(nome, false));
}

Object.entries(SIDEBAR_GRUPOS).forEach(([nome, grupo]) => {
  // Limpa o estado salvo pela versão antiga (que lembrava grupo aberto).
  localStorage.removeItem(`sidebar_group_${nome}`);
  definirGrupoSidebar(nome, false);
  grupo.botao.addEventListener("click", () => {
    if (sidebarEl.classList.contains("recolhida")) {
      aplicarEstadoSidebar(false);
      localStorage.setItem("sidebar_state", "expanded");
      fecharTodosGruposSidebar();
      definirGrupoSidebar(nome, true);
      return;
    }
    definirGrupoSidebar(nome, grupo.botao.getAttribute("aria-expanded") !== "true");
  });
});

// --- NAVEGAÇÃO PRINCIPAL (Fase 1: Dashboard / Controle de Implantação /
// Controle de Migração / Ferramentas Auxiliares; Fase 3a: Ficha do Cliente) ---
// Cada botão da sidebar só mostra/esconde um dos containers de tela e, quando
// aplicável, chama a MESMA função que a tela antiga já usava pra carregar os
// dados — nenhuma lógica de carregamento foi duplicada ou reescrita aqui.
const TELAS_NAV = {
  "meu-painel": el("tela-meu-painel"),
  dashboard: el("tela-dashboard"),
  "dashboard-implantacao": el("tela-dashboard-implantacao"),
  "dashboard-onboarding": el("tela-dashboard-onboarding"),
  // Controle de Marcos e Controle de Migração são React (2026-12-21), cada um
  // com tela própria. O painel de Saída global saiu junto com a Importação e
  // Consulta (React, com a Saída dentro da tela).
  implantacao: el("tela-implantacao"),
  migracao: el("tela-migracao"),
  "dashboard-crm": el("tela-dashboard-crm"),
  "clientes-crm": el("tela-clientes-crm"),
  "churn-crm": el("tela-churn-crm"),
  "contatos-crm": el("tela-contatos-crm"),
  "nps-crm": el("tela-nps-crm"),
  "flags-crm": el("tela-flags-crm"),
  "projetos-crm": el("tela-projetos-crm"),
  "clientes-ongoing": el("tela-clientes-ongoing"),
  "dashboard-ongoing": el("tela-dashboard-ongoing"),
  "dashboard-migracao": el("tela-dashboard-migracao"),
  "app-personalizado": el("tela-app-personalizado"),
  ferramentas: el("tela-ferramentas"),
  ficha: el("tela-ficha-cliente"),
  "minha-conta": el("tela-minha-conta"),
  notificacoes: el("tela-notificacoes"),
  feed: el("tela-feed"),
  equipe: el("tela-equipe"),
  "quadro-tarefas": el("tela-quadro-tarefas"),
  configuracoes: el("tela-configuracoes"),
};
const NAV_BOTOES = {
  "meu-painel": el("nav-meu-painel"),
  dashboard: el("nav-dashboard"),
  feed: el("nav-feed"),
  equipe: el("nav-equipe"),
  "quadro-tarefas": el("nav-sub-quadro-tarefas"),
  "dashboard-implantacao": el("nav-sub-dashboard-implantacao"),
  "dashboard-onboarding": el("nav-sub-dashboard-onboarding"),
  implantacao: el("nav-sub-implantacao"),
  migracao: el("nav-sub-migracao"),
  "dashboard-crm": el("nav-sub-dashboard-crm"),
  "clientes-crm": el("nav-sub-clientes-crm"),
  "churn-crm": el("nav-sub-churn-crm"),
  "contatos-crm": el("nav-sub-contatos-crm"),
  "nps-crm": el("nav-sub-nps-crm"),
  "flags-crm": el("nav-sub-flags-crm"),
  "projetos-crm": el("nav-sub-projetos-crm"),
  "clientes-ongoing": el("nav-sub-clientes-ongoing"),
  "dashboard-ongoing": el("nav-sub-dashboard-ongoing"),
  "dashboard-migracao": el("nav-sub-dashboard-migracao"),
  "app-personalizado": el("nav-app-personalizado"),
};
// Telas que pertencem ao mesmo grupo do sidebar, mas não têm o mesmo nome do
// grupo (ex.: "dashboard-implantacao" mora dentro do grupo "implantacao") —
// usado só pra manter o submenu certo expandido/ativo (ver SIDEBAR_GRUPOS).
const TELA_PARA_GRUPO_SIDEBAR = {
  // Implantação mora dentro do grupo Onboarding (2026-12-01).
  "dashboard-implantacao": "onboarding",
  "dashboard-onboarding": "onboarding",
  implantacao: "onboarding",
  migracao: "migracao",
  "dashboard-crm": "crm",
  "clientes-crm": "crm",
  "churn-crm": "crm",
  "contatos-crm": "crm",
  "nps-crm": "crm",
  "flags-crm": "crm",
  "projetos-crm": "crm",
  "clientes-ongoing": "ongoing",
  "dashboard-ongoing": "ongoing",
  "dashboard-migracao": "migracao",
  ferramentas: "ferramentas",
  equipe: "equipe",
  "quadro-tarefas": "equipe",
};
const NAV_BOTOES_FERRAMENTAS = {
  overview: el("nav-tool-ferramentas"),
  "central-importacao": el("nav-tool-central-importacao"),
  comandos: el("nav-tool-comandos"),
  "quebra-string": el("nav-tool-quebra-string"),
};
const sidebarRaiz = el("sidebar-raiz");

// Cada tela raiz tem sua própria URL (o Flask serve o mesmo HTML nas rotas —
// quem decide o que aparece é este arquivo, lendo/escrevendo a URL). A Ficha
// do Cliente usa "/cliente/<idcentral>" (prefixo, não mapa fixo, já que o
// idcentral muda por cliente). É isso que faz o botão Voltar/Avançar do
// navegador funcionar entre as telas em vez de cair direto na tela de login.
// Tela inicial (2026-12-08): Meu painel em "/"; o Dashboard foi para /dashboard.
const TELA_INICIAL = "meu-painel";
const CAMINHO_POR_TELA = {
  "meu-painel": "/",
  dashboard: "/dashboard",
  feed: "/feed",
  equipe: "/equipe",
  "quadro-tarefas": "/equipe/tarefas",
  "dashboard-implantacao": "/implantacao/dashboard",
  "dashboard-onboarding": "/onboarding/dashboard",
  implantacao: "/implantacao",
  migracao: "/migracao",
  "dashboard-crm": "/crm/dashboard",
  "clientes-crm": "/crm/clientes",
  "churn-crm": "/crm/churn",
  "contatos-crm": "/crm/contatos",
  "nps-crm": "/crm/nps",
  "flags-crm": "/crm/flags",
  "projetos-crm": "/crm/projetos",
  "clientes-ongoing": "/ongoing",
  "dashboard-ongoing": "/ongoing/dashboard",
  "dashboard-migracao": "/migracao/dashboard",
  "app-personalizado": "/app-personalizado",
  ferramentas: "/ferramentas",
  "minha-conta": "/minha-conta",
  notificacoes: "/notificacoes",
  configuracoes: "/configuracoes",
};
const TELA_POR_CAMINHO_RAIZ = {
  "/": "meu-painel",
  "/dashboard": "dashboard",
  "/feed": "feed",
  "/equipe": "equipe",
  "/equipe/tarefas": "quadro-tarefas",
  "/implantacao/dashboard": "dashboard-implantacao",
  "/onboarding/dashboard": "dashboard-onboarding",
  "/implantacao": "implantacao",
  "/migracao": "migracao",
  "/crm/dashboard": "dashboard-crm",
  "/crm/clientes": "clientes-crm",
  "/crm/churn": "churn-crm",
  "/crm/contatos": "contatos-crm",
  "/crm/nps": "nps-crm",
  "/crm/flags": "flags-crm",
  "/crm/projetos": "projetos-crm",
  // Lista "Clientes em Onboarding" saiu (o Controle de Marcos já tem a visão
  // em lista, com coluna Fase) — URL antiga cai lá.
  "/onboarding": "implantacao",
  "/ongoing": "clientes-ongoing",
  "/ongoing/dashboard": "dashboard-ongoing",
  "/migracao/dashboard": "dashboard-migracao",
  "/app-personalizado": "app-personalizado",
  "/ferramentas": "ferramentas",
  "/minha-conta": "minha-conta",
  "/notificacoes": "notificacoes",
  "/configuracoes": "configuracoes",
};

// Abas da Ficha, na ordem da barra (2026-12-04). A aba "marcos" tem rótulo
// "Onboarding" e URL /onboarding; /marcos continua abrindo ela (links salvos).
// Ordem (etapa 6): Visão geral · Implantação · Onboarding · Ongoing ·
// Migração · Projetos · Histórico · Financeiro · Informações. Implantação,
// Onboarding, Ongoing, Migração e Projetos são condicionais.
// Churn (2026-12-07): condicional, só cliente cancelado, e fica em PRIMEIRO.
// Ações (2026-12-08): sempre visível, por último.
const FICHA_ABAS = ["churn", "geral", "implantacao", "marcos", "ongoing", "migracao", "projetos", "historico", "financeiro", "informacoes", "acoes"];
// "padrao" = nenhuma aba pedida (/cliente/<id> sem segmento, ou aberta de uma
// lista): a Ficha escolhe — Churn pra cliente cancelado, senão Visão geral.
const FICHA_ABA_PADRAO = "padrao";

// --- Pontes com a Ficha (React desde 2026-12-23, frontend/src/telas/ficha/tela/) ---
// Antes do módulo da Ficha carregar não há Ficha aberta (nem rascunho a perder).
function podeSairDaAbaFicha() {
  return window.fichaReact ? window.fichaReact.podeSair() : true;
}
function idcentralFichaAberta() {
  return window.fichaReact ? window.fichaReact.idcentral() : null;
}
function fecharPainelNotas() {
  window.dispatchEvent(new Event("ficha:fechar-anotacoes"));
}
// "Marco 2" (sem o prazo) na busca global; "Marcos concluídos" no fim.
function nomeCurtoEtapaBusca(etapa) {
  return etapa === "concluido" ? "Marcos concluídos" : String(etapa).replace("marco-", "Marco ");
}
const FICHA_ABA_POR_SEGMENTO = {
  churn: "churn",
  "visao-geral": "geral",
  informacoes: "informacoes",
  implantacao: "implantacao",
  marcos: "marcos", // rota antiga — fica ANTES de "onboarding" pra não ser a canônica
  onboarding: "marcos",
  ongoing: "ongoing",
  migracao: "migracao",
  projetos: "projetos",
  financeiro: "financeiro",
  historico: "historico",
  acoes: "acoes",
};
// Segmento canônico de cada aba (o último que aparece acima ganha).
const FICHA_SEGMENTO_POR_ABA = Object.fromEntries(
  Object.entries(FICHA_ABA_POR_SEGMENTO).map(([segmento, aba]) => [aba, segmento])
);

function caminhoFichaCliente(idcentral, aba) {
  if (aba === FICHA_ABA_PADRAO) return `/cliente/${encodeURIComponent(idcentral)}`;
  const segmento = FICHA_SEGMENTO_POR_ABA[aba] || FICHA_SEGMENTO_POR_ABA.geral;
  return `/cliente/${encodeURIComponent(idcentral)}/${segmento}`;
}

// Sub-telas de "Ferramentas Auxiliares" (cards -> Área de Importação e Consulta
// / Envio de Comandos): cada uma tem sua própria URL "/ferramentas/<sub>", igual
// à Ficha do Cliente usa prefixo em vez de mapa fixo pro idcentral.
const FERRAMENTAS_SUBTELAS = {
  "importacao-consulta": el("ferramentas-sub-importacao"),
  "comandos": el("ferramentas-sub-comandos"),
  "sync-planilha": el("ferramentas-sub-sync-planilha"),
  "quebra-string": el("ferramentas-sub-quebra-string"),
  "conversor-kml": el("ferramentas-sub-conversor-kml"),
  "central-importacao": el("ferramentas-sub-central-importacao"),
  "conversor-clientes": el("ferramentas-sub-conversor-clientes"),
  "conversor-veiculos": el("ferramentas-sub-conversor-veiculos"),
  "conversor-rastreadores": el("ferramentas-sub-conversor-rastreadores"),
  "conversor-simcards": el("ferramentas-sub-conversor-simcards"),
  "conversor-areas": el("ferramentas-sub-conversor-areas"),
  "conversor-uo": el("ferramentas-sub-conversor-uo"),
  "conversor-colaboradores": el("ferramentas-sub-conversor-colaboradores"),
  "conversor-viagens": el("ferramentas-sub-conversor-viagens"),
  "conversor-abastecimento": el("ferramentas-sub-conversor-abastecimento"),
  "atalhos": el("ferramentas-sub-atalhos"),
};
// Sub-telas que são "filhas" da Central de Importação SSX — chegam por ela e
// o Voltar do sidebar deve retornar pra lá (não pro grid de Ferramentas
// Auxiliares). "conversor-kml" entrou aqui junto com "conversor-areas": os
// dois cards de Áreas (Planilha e KML) agora vivem dentro da Central, não
// mais soltos no grid raiz de Ferramentas Auxiliares.
const SUBTELAS_FILHAS_DA_CENTRAL_IMPORTACAO = [
  "importacao-consulta", "conversor-clientes", "conversor-veiculos", "conversor-rastreadores", "conversor-simcards",
  "conversor-areas", "conversor-kml", "conversor-uo", "conversor-colaboradores",
  "conversor-viagens", "conversor-abastecimento", "atalhos",
];
const ferramentasCardsHeader = el("ferramentas-cards-header");
const ferramentasCards = el("ferramentas-cards");

function mostrarFerramentasSub(sub) {
  const alvo = FERRAMENTAS_SUBTELAS[sub] || null;
  Object.values(FERRAMENTAS_SUBTELAS).forEach((elemento) => elemento.classList.add("hidden"));
  ferramentasCardsHeader.classList.toggle("hidden", !!alvo);
  ferramentasCards.classList.toggle("hidden", !!alvo);
  if (alvo) alvo.classList.remove("hidden");
  if (ILHAS_REACT_POR_SUB[sub]) montarIlhaReact(...ILHAS_REACT_POR_SUB[sub]);
}

// Telas React ("ilhas", frontend/). Sub-tela de Ferramentas -> [nome em
// window.montarTela<Nome>, id do container]; telas da lateral chamam
// montarIlhaReact direto em irParaTela (ex.: Churn). O build do Vite é
// type="module" e roda depois destes scripts; se a função ainda não existe
// (ex.: a página abriu direto nessa URL), monta quando o frontend avisar com o
// evento "ilhas-react-prontas". Sem build, o aviso do index.html continua no
// container.
// Itens depois do container vão como argumentos extras (ex.: o tipo do
// conversor de planilha).
const ILHAS_REACT_POR_SUB = {
  comandos: ["Comandos", "comandos-raiz"],
  "sync-planilha": ["SyncPlanilha", "sync-planilha-raiz"],
  "quebra-string": ["QuebraString", "quebra-string-raiz"],
  "central-importacao": ["CentralImportacao", "central-importacao-raiz"],
  "importacao-consulta": ["ImportacaoConsulta", "importacao-consulta-raiz"],
  atalhos: ["Atalhos", "atalhos-raiz"],
  "conversor-kml": ["ConversorKml", "conversor-kml-raiz"],
  ...Object.fromEntries(
    ["clientes", "veiculos", "rastreadores", "simcards", "colaboradores", "uo", "areas"]
      .map((tipo) => [`conversor-${tipo}`, ["ConversorPlanilha", `conversor-${tipo}-raiz`, tipo]]),
  ),
};

function montarIlhaReact(nome, idContainer, ...extras) {
  const montar = () => window[`montarTela${nome}`](el(idContainer), ...extras);
  if (typeof window[`montarTela${nome}`] === "function") montar();
  else window.addEventListener("ilhas-react-prontas", montar, { once: true });
}

function resolverCaminho(caminho) {
  const mCliente = caminho.match(/^\/cliente\/([^/]+)(?:\/([^/]+))?$/);
  if (mCliente) {
    const segmento = mCliente[2];
    return {
      tela: "ficha",
      idcentral: decodeURIComponent(mCliente[1]),
      sub: !segmento ? FICHA_ABA_PADRAO : (FICHA_ABA_POR_SEGMENTO[segmento] || "geral"),
    };
  }
  if (caminho === "/equipe/tarefas") return { tela: "quadro-tarefas" };
  const mEquipe = caminho.match(/^\/equipe\/([^/]+)$/);
  if (mEquipe) return { tela: "equipe", usuarioId: decodeURIComponent(mEquipe[1]) };
  const mFerramentas = caminho.match(/^\/ferramentas\/([^/]+)$/);
  if (mFerramentas && FERRAMENTAS_SUBTELAS[mFerramentas[1]]) return { tela: "ferramentas", sub: mFerramentas[1] };
  // /configuracoes/<painel> e, em Templates e Integrações, /configuracoes/<painel>/<área>;
  // na área API de Integrações, também /configuracoes/integracoes/api/<aba>.
  const mConfig = caminho.match(/^\/configuracoes\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/);
  const terceiroValido = !mConfig || !mConfig[3] || (mConfig[1] === "integracoes" && mConfig[2] === "api");
  if (mConfig && terceiroValido && CONFIG_PAINEIS_VALIDOS.includes(mConfig[1])) {
    const sub2 = subAreaConfigValida(mConfig[1], mConfig[2]) || undefined;
    const sub3 = abaApiValida(mConfig[1], sub2, mConfig[3]) || undefined;
    if (!mConfig[2] || sub2) return { tela: "configuracoes", sub: mConfig[1], sub2, sub3 };
    // Integrações: área inválida volta pra tela de escolha.
    if (mConfig[1] === "integracoes") return { tela: "configuracoes", sub: "integracoes" };
  }
  return { tela: TELA_POR_CAMINHO_RAIZ[caminho] || TELA_INICIAL };
}

// Painéis de Configurações navegáveis por URL (/configuracoes/<painel>);
// "inicio" (cards) é o padrão, sem sufixo; "admin" é o painel de Usuários.
// Áreas de Integrações (/configuracoes/integracoes/<área>) e abas da área API
// (/configuracoes/integracoes/api/<aba>; a primeira é a padrão). Mesmas
// listas do servidor (rotas/paginas.py). A tela é React; o painel/área atual
// fica aqui para o "Voltar" da sidebar (destinoVoltar).
const CONFIG_PAINEIS_VALIDOS = ["inicio", "admin", "integracoes", "templates", "contatos", "health", "atualizacoes"];
const CONFIG_INTEGRACOES_SUBABAS = ["urs", "bases-sem-cliente", "api", "radar"];
const CONFIG_API_ABAS = ["documentacao", "chaves"];
// Áreas de Templates (/configuracoes/templates/<área>).
const CONFIG_TEMPLATES_SUBABAS = ["objetivos", "perfis-acesso"];
let configTemplatesSubAtual = null;
let configPainelAtual = "inicio";
let configIntegracoesSubAtual = null;

// Área dentro de um painel de Configurações (/configuracoes/<painel>/<área>):
// Templates (CONFIG_TEMPLATES_SUBABAS) e Integrações
// (CONFIG_INTEGRACOES_SUBABAS, acima). Null = tela de escolha.
function subAreaConfigValida(painel, sub2) {
  if (painel === "templates" && CONFIG_TEMPLATES_SUBABAS.includes(sub2)) return sub2;
  if (painel === "integracoes" && CONFIG_INTEGRACOES_SUBABAS.includes(sub2)) return sub2;
  return null;
}

// Aba da área API de Integrações (documentacao | chaves, CONFIG_API_ABAS
// acima): sem aba ou aba inválida = a primeira. Null fora da
// área API.
function abaApiValida(painel, sub2, sub3) {
  if (painel !== "integracoes" || sub2 !== "api") return null;
  return CONFIG_API_ABAS.includes(sub3) ? sub3 : CONFIG_API_ABAS[0];
}

// Rastreia a tela atual só pra saber quando a navegação está SAINDO da
// sub-tela de login avulso (Importação/Consulta) — dispara a limpeza da
// autenticação nesse momento. É reforço de UX (a garantia de verdade é a
// checagem no backend).
let telaNavAtual = null;
let ferramentasSubAtual = null;
// De onde a Ficha do Cliente foi aberta (Implantação ou Migração) — usado
// pelo botão Voltar da Ficha pra retornar pra lá em vez de sempre cair no
// Dashboard. Guardado também no pushState pra sobreviver ao Voltar/Avançar
// do navegador.
// De qual tela a Ficha foi aberta — é a que fica destacada na lateral e pra
// onde o "Clientes" do breadcrumb volta. Ficha aberta por link direto (sem
// tela anterior no app) conta como vinda de CRM → Clientes.
const FICHA_ORIGEM_PADRAO = "clientes-crm";
let fichaOrigem = FICHA_ORIGEM_PADRAO;
// Query string da tela de origem (ex.: filtros da Churn, "?periodo=tudo&csm=…"),
// para o "Clientes" do breadcrumb voltar com os mesmos filtros.
let fichaOrigemBusca = "";

// A Ficha (React) grava a origem no histórico do navegador ao trocar de aba.
window.origemFichaAtual = () => fichaOrigem;

function telaNavDestacadaNaFicha() {
  return NAV_BOTOES[fichaOrigem] ? fichaOrigem : FICHA_ORIGEM_PADRAO;
}

// Componente padrão: a tela de login avulso (Importação/Consulta) não deve
// deixar essa autenticação viva depois que a pessoa sai da tela — dispara o
// endpoint de "sair" certo e reflete a limpeza no estado local. `estavaLa`/
// `continuaLa` já vêm calculados pelo chamador (precisam comparar com
// telaNavAtual/ferramentasSubAtual ANTES desses valores serem sobrescritos
// pela navegação atual). É reforço de UX — a garantia de verdade é sempre a
// checagem no backend.
function limparAuthSeSaiuDaTela(estavaLa, continuaLa, endpoint, idcentralParaConferir) {
  if (!estavaLa || continuaLa) return;
  fetch(endpoint, { method: "POST" }).catch(() => {});
  if (idcentralParaConferir === undefined || estado.idcentralAutenticado === idcentralParaConferir) {
    aplicarEstadoAuth(false, null);
  }
}

// Liga o layout compacto de Implantação/Migração (ver .tela-lista-compacta no
// CSS) — menos moldura em volta da lista/kanban = mais cards visíveis.
function marcarTelaListaCompacta(naListaCompacta) {
  document.body.classList.toggle("tela-lista-compacta", naListaCompacta);
}

// --- BUSCA GLOBAL DA TOPBAR: "ir para o cliente" ---
// Em qualquer tela: digita, aparece uma lista de clientes, Enter/clique abre a
// Ficha (ou a linha do tempo, se o cliente não tem IdCentral). Nunca filtra a
// página. A lista de clientes é carregada UMA vez, no primeiro foco (ou
// reaproveitada da tela de Implantação), pra não gastar leitura a cada letra.
const topbarBuscaInput = el("topbar-busca-input");
const topbarBuscaResultados = el("topbar-busca-resultados");
let buscaGlobalClientes = null; // null = ainda não carregou
// O Dashboard (React) já busca /api/clientes: guarda para a busca não reler.
function guardarBuscaGlobalClientes(lista) {
  buscaGlobalClientes = lista;
}
let buscaGlobalCarregando = null;
let buscaGlobalItens = [];
let buscaGlobalIndice = -1;

async function garantirClientesBuscaGlobal() {
  if (buscaGlobalClientes) return buscaGlobalClientes;
  if (implantacaoClientesCache.length) {
    buscaGlobalClientes = implantacaoClientesCache;
    return buscaGlobalClientes;
  }
  if (!buscaGlobalCarregando) {
    buscaGlobalCarregando = fetch("/api/clientes")
      .then(parseJsonResponse)
      .then((data) => { buscaGlobalClientes = data.ok ? (data.clientes || []) : []; return buscaGlobalClientes; })
      .catch(() => [])
      .finally(() => { buscaGlobalCarregando = null; });
  }
  return buscaGlobalCarregando;
}

function fecharBuscaGlobal() {
  topbarBuscaResultados.classList.add("hidden");
  topbarBuscaResultados.innerHTML = "";
  buscaGlobalItens = [];
  buscaGlobalIndice = -1;
}

function abrirResultadoBuscaGlobal(c) {
  topbarBuscaInput.value = "";
  topbarBuscaInput.blur();
  fecharBuscaGlobal();
  if (c.idcentral) irParaFicha(c.idcentral);
}

function destacarResultadoBuscaGlobal(indice) {
  buscaGlobalIndice = indice;
  topbarBuscaResultados.querySelectorAll(".busca-global-item").forEach((item, i) => {
    item.classList.toggle("ativo", i === indice);
    if (i === indice) item.scrollIntoView({ block: "nearest" });
  });
}

async function renderizarBuscaGlobal() {
  const termo = normalizarBusca(topbarBuscaInput.value);
  if (!termo) return fecharBuscaGlobal();
  topbarBuscaResultados.classList.remove("hidden");
  if (!buscaGlobalClientes) {
    topbarBuscaResultados.innerHTML = '<div class="busca-global-vazio">Carregando clientes…</div>';
  }
  const clientes = await garantirClientesBuscaGlobal();
  // O usuário pode ter apagado o texto enquanto carregava.
  if (normalizarBusca(topbarBuscaInput.value) !== termo) return;

  // Nome que começa com o termo vem antes de nome que só contém.
  buscaGlobalItens = clientes
    .map((c) => {
      const nome = normalizarBusca(c.cliente);
      const id = normalizarBusca(c.idcentral);
      const rank = nome.startsWith(termo) || id === termo ? 0 : (nome.includes(termo) || id.includes(termo) ? 1 : -1);
      return { c, rank };
    })
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || (a.c.cliente || "").localeCompare(b.c.cliente || "", "pt-BR"))
    .slice(0, 8)
    .map((x) => x.c);

  topbarBuscaResultados.innerHTML = "";
  if (buscaGlobalItens.length === 0) {
    topbarBuscaResultados.innerHTML = '<div class="busca-global-vazio">Nenhum cliente encontrado.</div>';
    buscaGlobalIndice = -1;
    return;
  }
  buscaGlobalItens.forEach((c, i) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "busca-global-item";
    const nome = document.createElement("span");
    nome.className = "busca-global-nome";
    nome.textContent = c.cliente || "(sem nome)";
    const meta = document.createElement("span");
    meta.className = "busca-global-meta";
    const etapa = c.implantado ? "Implantado" : nomeCurtoEtapaBusca(c.etapa || "marco-1");
    meta.textContent = [c.idcentral ? `ID ${c.idcentral}` : "sem IdCentral", etapa].join(" · ");
    item.appendChild(nome);
    item.appendChild(meta);
    // mousedown (não click): dispara antes do blur do input fechar a lista.
    item.addEventListener("mousedown", (e) => { e.preventDefault(); abrirResultadoBuscaGlobal(c); });
    item.addEventListener("mouseenter", () => destacarResultadoBuscaGlobal(i));
    topbarBuscaResultados.appendChild(item);
  });
  destacarResultadoBuscaGlobal(0);
}

topbarBuscaInput.addEventListener("focus", () => {
  garantirClientesBuscaGlobal();
  if (topbarBuscaInput.value.trim()) renderizarBuscaGlobal();
});
topbarBuscaInput.addEventListener("input", renderizarBuscaGlobal);
topbarBuscaInput.addEventListener("blur", fecharBuscaGlobal);
topbarBuscaInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" && buscaGlobalItens.length) {
    e.preventDefault();
    destacarResultadoBuscaGlobal((buscaGlobalIndice + 1) % buscaGlobalItens.length);
  } else if (e.key === "ArrowUp" && buscaGlobalItens.length) {
    e.preventDefault();
    destacarResultadoBuscaGlobal((buscaGlobalIndice - 1 + buscaGlobalItens.length) % buscaGlobalItens.length);
  } else if (e.key === "Enter" && buscaGlobalItens[buscaGlobalIndice]) {
    e.preventDefault();
    abrirResultadoBuscaGlobal(buscaGlobalItens[buscaGlobalIndice]);
  } else if (e.key === "Escape") {
    topbarBuscaInput.value = "";
    topbarBuscaInput.blur();
  }
});
// Ctrl+K (ou Cmd+K) de qualquer lugar foca a busca.
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    topbarBuscaInput.focus();
    topbarBuscaInput.select();
  }
});

// Título da página fica na topbar (não repetido dentro do painel — os <h2>
// das telas são escondidos via CSS). Subtelas de Ferramentas viram trilha:
// "Ferramentas Auxiliares › Envio de Comandos", com o primeiro nível clicável.
const topbarTitulo = el("topbar-titulo");
const TITULO_TOPBAR_POR_TELA = {
  "meu-painel": "Meu painel",
  dashboard: "Dashboard",
  feed: "Feed",
  equipe: "Pessoas",
  "quadro-tarefas": "Quadro de tarefas",
  "dashboard-implantacao": "Dashboard de Implantação",
  "dashboard-onboarding": "Dashboard de Onboarding",
  implantacao: "Controle de Marcos",
  migracao: "Controle de Migração",
  "dashboard-crm": "Dashboard CRM",
  "clientes-crm": "Clientes",
  "churn-crm": "Churn",
  "contatos-crm": "Contatos",
  "nps-crm": "NPS",
  "flags-crm": "Flags",
  "projetos-crm": "Projetos",
  "clientes-ongoing": "Clientes em Ongoing",
  "dashboard-ongoing": "Dashboard de Ongoing",
  "dashboard-migracao": "Dashboard de Migração",
  "app-personalizado": "App Personalizado",
  ferramentas: "Ferramentas Auxiliares",
  ficha: "Ficha do cliente",
  "minha-conta": "Minha conta",
  notificacoes: "Notificações",
  configuracoes: "Configurações",
};
const TITULO_TOPBAR_POR_SUB = {
  "importacao-consulta": "Área de Importação e Consulta",
  comandos: "Envio de Comandos",
  "sync-planilha": "Sincronizar Planilha",
  "quebra-string": "Quebra-String",
  "conversor-kml": "Conversor KML → SSX",
  "central-importacao": "Central de Importação SSX",
  "conversor-clientes": "Conversor de Clientes → SSX",
  "conversor-veiculos": "Conversor de Veículos → SSX",
  "conversor-rastreadores": "Conversor de Rastreadores → SSX",
  "conversor-simcards": "Conversor de SIM Cards → SSX",
  "conversor-areas": "Planilha de Áreas → SSX",
  "conversor-uo": "Conversor de Unidades Organizacionais → SSX",
  "conversor-colaboradores": "Conversor de Colaboradores → SSX",
  "conversor-viagens": "Conversor de Viagens → SSX",
  "conversor-abastecimento": "Conversor de Abastecimento → SSX",
  "atalhos": "Operações em massa",
};

// Sub-telas de Ferramentas mostram só o próprio nome — a volta pra Ferramentas
// Auxiliares fica no "Voltar" do sidebar.
// "Clientes / <algo>" (breadcrumb) só faz sentido na Ficha — nas outras
// telas o nome sozinho já basta. Na Ficha, o nome real do cliente
// (ex.: "FOCUS (#837)") chega depois, pela Ficha (React); até lá fica
// o rótulo genérico "Ficha do cliente".
const topbarBreadcrumbRaiz = el("topbar-breadcrumb-raiz");
const topbarBreadcrumbSep = el("topbar-breadcrumb-sep");

function atualizarTituloTopbar(tela, sub) {
  const titulo = (tela === "ferramentas" && TITULO_TOPBAR_POR_SUB[sub]) || TITULO_TOPBAR_POR_TELA[tela] || "";
  topbarTitulo.textContent = titulo;
  const naFicha = tela === "ficha";
  topbarBreadcrumbRaiz.classList.toggle("hidden", !naFicha);
  topbarBreadcrumbSep.classList.toggle("hidden", !naFicha);
}

function irParaTela(tela, opcoes) {
  opcoes = opcoes || {};

  // Configurações: sem área nenhuma liberada, cai na tela inicial; área não
  // liberada (voltar/avançar, URL digitada), cai na tela de escolha. O
  // backend também barra (GET /configuracoes), essa é só a camada de UI.
  if (tela === "configuracoes") {
    if (!CONFIG_PODE.inicio) tela = TELA_INICIAL;
    else if (!configLiberada(opcoes.sub, opcoes.sub2)) opcoes = { sub: "inicio" };
  }
  // Aba não liberada pelo perfil de acesso (voltar/avançar, link interno,
  // URL digitada) cai na tela inicial — mesmo padrão da linha acima.
  if (!telaLiberada(tela, opcoes.sub)) tela = TELA_INICIAL;

  const novoSub = tela === "ferramentas" && FERRAMENTAS_SUBTELAS[opcoes.sub] ? opcoes.sub : null;
  const novoSubConfig = tela === "configuracoes" && CONFIG_PAINEIS_VALIDOS.includes(opcoes.sub) ? opcoes.sub : "inicio";
  // Área de Configurações → Templates (objetivos | perfis-acesso) ou
  // Integrações (urs | bases-sem-cliente | api); sem ela, o painel mostra a
  // tela de escolha.
  const novoSub2Config = subAreaConfigValida(novoSubConfig, opcoes.sub2);
  const novoSub3Config = abaApiValida(novoSubConfig, novoSub2Config, opcoes.sub3);
  const abaFichaSolicitada = tela === "ficha"
    ? (FICHA_SEGMENTO_POR_ABA[opcoes.sub] || opcoes.sub === FICHA_ABA_PADRAO ? opcoes.sub : (window.fichaReact?.aba() || "geral"))
    : null;
  const estadoHistoricoAtual = history.state;
  const indiceHistoricoApp = Number.isInteger(estadoHistoricoAtual?.indiceHistoricoApp)
    ? estadoHistoricoAtual.indiceHistoricoApp
    : 0;

  // /api/logout faz session.clear() de propósito (é o botão "Sair", desloga
  // da ferramenta inteira) — aqui precisa só limpar o token avulso da SSX,
  // por isso o endpoint dedicado.
  limparAuthSeSaiuDaTela(
    telaNavAtual === "ferramentas" && ferramentasSubAtual === "importacao-consulta" && estado.autenticado && !estado.idcentralAutenticado,
    tela === "ferramentas" && novoSub === "importacao-consulta",
    "/api/logout-avulso"
  );

  if (tela === "ficha") {
    fichaOrigem = opcoes.origem || fichaOrigem || FICHA_ORIGEM_PADRAO;
    if (typeof opcoes.origemBusca === "string") fichaOrigemBusca = opcoes.origemBusca;
  }

  if (tela !== "ficha") fecharPainelNotas();
  // Chave da API recém-criada não fica no DOM fora de Configurações.
  if (tela !== "configuracoes" && telaNavAtual === "configuracoes") window.desmontarTelaConfiguracoes?.(el("config-react-raiz"));
  telaNavAtual = tela;
  ferramentasSubAtual = novoSub;

  const telasUnicas = new Set(Object.values(TELAS_NAV));
  telasUnicas.forEach((elemento) => elemento && elemento.classList.add("hidden"));
  const alvo = TELAS_NAV[tela];
  if (alvo) alvo.classList.remove("hidden");
  if (tela === "ferramentas") mostrarFerramentasSub(novoSub);
  // Na Ficha, a lateral não muda: fica destacada a lista de onde a Ficha foi
  // aberta (ver telaNavDestacadaNaFicha).
  const telaDestacada = tela === "ficha" ? telaNavDestacadaNaFicha() : tela;
  Object.entries(NAV_BOTOES).forEach(([nome, botao]) => {
    if (!botao) return;
    const ativo = nome === telaDestacada;
    botao.classList.toggle("ativo", ativo);
    if (ativo) botao.setAttribute("aria-current", "page"); else botao.removeAttribute("aria-current");
  });
  Object.entries(NAV_BOTOES_FERRAMENTAS).forEach(([sub, botao]) => {
    if (!botao) return;
    const ativo = tela === "ferramentas" && (sub === "overview" ? !novoSub : sub === novoSub);
    botao.classList.toggle("ativo", ativo);
    if (ativo) botao.setAttribute("aria-current", "page"); else botao.removeAttribute("aria-current");
  });
  const grupoDestacado = TELA_PARA_GRUPO_SIDEBAR[telaDestacada] || telaDestacada;
  Object.entries(SIDEBAR_GRUPOS).forEach(([nome, grupo]) => {
    const ativo = nome === grupoDestacado;
    grupo.botao.classList.toggle("ativo", ativo);
  });
  // Abrindo a Ficha, o grupo da lista de origem fica aberto pra o item
  // destacado aparecer (não fecha nenhum outro que o usuário abriu).
  if (tela === "ficha" && SIDEBAR_GRUPOS[grupoDestacado]) definirGrupoSidebar(grupoDestacado, true);

  const naFicha = tela === "ficha";
  // A lateral só tem navegação global e não muda ao entrar num cliente — as
  // seções da Ficha são abas dentro dela (#ficha-abas, 2026-12-04). Em
  // Configurações continua o bloco "Administração do sistema / Integrações".
  // Buscado aqui (não numa const global): a const ficava no usuarios.js e foi
  // apagada na migração de Configurações para React (2026-12-17), o que
  // quebrava irParaTela em toda tela.
  el("sidebar-config")?.classList.toggle("hidden", tela !== "configuracoes");

  if (!opcoes.semHistorico) {
    const caminho = naFicha
      ? caminhoFichaCliente(opcoes.idcentral, abaFichaSolicitada)
      : tela === "equipe" && opcoes.usuarioId ? `/equipe/${encodeURIComponent(opcoes.usuarioId)}`
      : novoSub ? `/ferramentas/${novoSub}`
      : tela === "configuracoes" && novoSubConfig !== "inicio"
        ? `/configuracoes/${novoSubConfig}${novoSub2Config ? `/${novoSub2Config}` : ""}${novoSub3Config ? `/${novoSub3Config}` : ""}`
      : (CAMINHO_POR_TELA[tela] || "/");
    // opcoes.busca: query string a levar junto (volta da Ficha para a origem).
    const busca = opcoes.busca || "";
    if (window.location.pathname + (busca ? window.location.search : "") !== caminho + busca) {
      history.pushState({
        tela,
        idcentral: opcoes.idcentral,
        usuarioId: tela === "equipe" ? (opcoes.usuarioId || undefined) : undefined,
        sub: naFicha ? abaFichaSolicitada : (tela === "configuracoes" ? novoSubConfig : novoSub),
        sub2: novoSub2Config || undefined,
        sub3: novoSub3Config || undefined,
        origem: naFicha ? fichaOrigem : undefined,
        origemBusca: naFicha ? fichaOrigemBusca : undefined,
        indiceHistoricoApp: indiceHistoricoApp + 1,
      }, "", caminho + busca);
    }
  } else if (naFicha) {
    const caminho = caminhoFichaCliente(opcoes.idcentral, abaFichaSolicitada);
    if (window.location.pathname !== caminho) {
      history.replaceState({
        ...(history.state || {}),
        tela,
        idcentral: opcoes.idcentral,
        sub: abaFichaSolicitada,
        origem: fichaOrigem,
        origemBusca: fichaOrigemBusca,
        indiceHistoricoApp,
      }, "", caminho);
    }
  }
  marcarTelaListaCompacta(tela === "implantacao" || tela === "migracao");
  atualizarTituloTopbar(tela, novoSub);
  atualizarSidebarVoltar();
  if (tela === "implantacao") montarIlhaReact("ControleMarcos", "controle-marcos-raiz");
  if (tela === "migracao") montarIlhaReact("ControleMigracao", "controle-migracao-raiz");
  if (tela === "meu-painel") montarIlhaReact("MeuPainel", "meu-painel-raiz");
  if (tela === "dashboard") montarIlhaReact("Dashboard", "dashboard-raiz");
  if (tela === "dashboard-implantacao") montarIlhaReact("DashboardImplantacao", "dashboard-implantacao-raiz");
  if (tela === "dashboard-onboarding") montarIlhaReact("DashboardOnboarding", "dashboard-onboarding-raiz");
  if (tela === "dashboard-migracao") montarIlhaReact("DashboardMigracao", "dashboard-migracao-raiz");
  if (tela === "dashboard-crm") montarIlhaReact("DashboardCrm", "dashboard-crm-raiz");
  // CRM → Clientes (React): filtros do Dashboard CRM chegam em
  // window.clientesCrmFiltrosIniciais (ponte abrirClientesCrmFiltrados, crm.js).
  if (tela === "clientes-crm") montarIlhaReact("ClientesCrm", "clientes-crm-raiz");
  if (tela === "churn-crm") montarIlhaReact("Churn", "churn-raiz");
  if (tela === "app-personalizado") montarIlhaReact("AppPersonalizado", "app-personalizado-raiz");
  // Contatos (React): filtros iniciais vêm do card do Dashboard ("ver todos")
  // e são lidos/limpos pela tela (window.contatosFiltrosIniciais).
  if (tela === "contatos-crm") {
    window.contatosFiltrosIniciais = opcoes.filtros || null;
    montarIlhaReact("Contatos", "contatos-raiz");
  }
  if (tela === "nps-crm") montarIlhaReact("Nps", "nps-raiz");
  if (tela === "flags-crm") montarIlhaReact("Flags", "tela-flags-crm");
  if (tela === "projetos-crm") montarIlhaReact("ProjetosCrm", "projetos-crm-raiz");
  if (tela === "clientes-ongoing") montarIlhaReact("ClientesOngoing", "clientes-ongoing-raiz");
  if (tela === "feed") montarIlhaReact("Feed", "feed-raiz");
  // Equipe (React): grade ou, com usuarioId, a página da pessoa.
  if (tela === "equipe") quandoIlhasReactProntas(() => window.montarTelaEquipe(el("equipe-raiz"), opcoes.usuarioId));
  if (tela === "quadro-tarefas") quandoIlhasReactProntas(() => window.montarQuadroTarefas(el("tela-quadro-tarefas")));
  if (tela === "ficha") quandoIlhasReactProntas(() => window.abrirTelaFicha(String(opcoes.idcentral), abaFichaSolicitada));
  if (tela === "minha-conta") montarIlhaReact("MinhaConta", "minha-conta-raiz");
  if (tela === "notificacoes") montarIlhaReact("Notificacoes", "notificacoes-raiz");
  if (tela === "configuracoes") mostrarConfigPainel(novoSubConfig, novoSub2Config, novoSub3Config);
}

// `aba` (opcional, uma de FICHA_ABAS): abre a Ficha direto nela — ex.: o
// Controle de Migração abre na aba Migração (2026-12-14).
function irParaFicha(idcentral, aba = FICHA_ABA_PADRAO) {
  if (!idcentral) return;
  if (telaNavAtual === "ficha" && idcentralFichaAberta() !== String(idcentral) && !podeSairDaAbaFicha()) return;
  // Origem = a tela de onde veio (qualquer uma da lateral, ou Minha conta);
  // de outra Ficha, mantém a origem dela; sem tela conhecida, CRM → Clientes.
  const origem = telaNavAtual === "ficha" ? fichaOrigem
    : (NAV_BOTOES[telaNavAtual] || telaNavAtual === "minha-conta") ? telaNavAtual
    : FICHA_ORIGEM_PADRAO;
  const origemBusca = telaNavAtual === "ficha" ? fichaOrigemBusca : window.location.search;
  irParaTela("ficha", { idcentral, origem, origemBusca, sub: FICHA_ABAS.includes(aba) ? aba : FICHA_ABA_PADRAO });
}

// "Voltar" discreto do sidebar: só aparece em telas "filhas" — sub-tela de
// Ferramentas → Ferramentas; Ficha → de onde foi aberta; Minha conta (aberta pelo
// menu do usuário) → Dashboard. Nas telas iniciais do sidebar (Dashboard, Feed,
// Implantação, Migração, Ferramentas) o próprio menu já é a navegação, então some.
const sidebarVoltar = el("sidebar-voltar");

function destinoVoltar() {
  if (telaNavAtual === "ferramentas" && ferramentasSubAtual) {
    // Sub-tela aberta a partir da Central de Importação SSX (ex.: Conversor de
    // Clientes) volta pra Central, não direto pro grid de Ferramentas Auxiliares.
    if (SUBTELAS_FILHAS_DA_CENTRAL_IMPORTACAO.includes(ferramentasSubAtual)) {
      return { tela: "ferramentas", sub: "central-importacao" };
    }
    return { tela: "ferramentas" };
  }
  if (telaNavAtual === "ficha") return { tela: fichaOrigem || TELA_INICIAL, busca: fichaOrigem ? fichaOrigemBusca : "" };
  if (telaNavAtual === "minha-conta") return { tela: TELA_INICIAL };
  if (telaNavAtual === "notificacoes") return { tela: TELA_INICIAL };
  // Painel aberto (Usuários/Templates/Integrações) volta pros cards de
  // Configurações; dos cards, volta pro Dashboard.
  if (telaNavAtual === "configuracoes") {
    // Área de um tipo de template volta pra escolha de Templates.
    if (configPainelAtual === "templates" && configTemplatesSubAtual) return { tela: "configuracoes", sub: "templates" };
    // Mesmo para uma área de Integrações (urs/bases-sem-cliente/api).
    if (configPainelAtual === "integracoes" && configIntegracoesSubAtual) return { tela: "configuracoes", sub: "integracoes" };
    return configPainelAtual !== "inicio" ? { tela: "configuracoes", sub: "inicio" } : { tela: TELA_INICIAL };
  }
  return null;
}

function atualizarSidebarVoltar() {
  const destino = destinoVoltar();
  // Na Ficha o "Voltar" some: o breadcrumb "Clientes / NOME" já faz isso.
  const naTelaInicial = telaNavAtual === TELA_INICIAL || telaNavAtual === "dashboard" || telaNavAtual === "ficha";
  sidebarVoltar.classList.toggle("sidebar-voltar-invisivel", naTelaInicial);
  sidebarVoltar.setAttribute("aria-hidden", String(naTelaInicial));
  sidebarVoltar.tabIndex = naTelaInicial ? -1 : 0;
  const temPaginaAnterior = Number.isInteger(history.state?.indiceHistoricoApp)
    && history.state.indiceHistoricoApp > 0;
  const tituloDestino = destino
    ? (destino.tela === "ferramentas" && TITULO_TOPBAR_POR_SUB[destino.sub]) || TITULO_TOPBAR_POR_TELA[destino.tela] || "Meu painel"
    : "Meu painel";
  const titulo = temPaginaAnterior ? "a página anterior" : tituloDestino;
  sidebarVoltar.title = `Voltar para ${titulo}`;
  sidebarVoltar.setAttribute("aria-label", `Voltar para ${titulo}`);
}

sidebarVoltar.addEventListener("click", () => {
  if (telaNavAtual === "ficha" && !podeSairDaAbaFicha()) return;
  if (Number.isInteger(history.state?.indiceHistoricoApp) && history.state.indiceHistoricoApp > 0) {
    history.back();
    return;
  }
  const destino = destinoVoltar();
  irParaTela(destino?.tela || TELA_INICIAL, { sub: destino?.sub, busca: destino?.busca });
});

// "Clientes" no breadcrumb da topbar (só aparece na Ficha) volta pra tela de
// onde a Ficha foi aberta (link direto = CRM → Clientes).
topbarBreadcrumbRaiz.addEventListener("click", (ev) => {
  ev.preventDefault();
  if (telaNavAtual === "ficha" && !podeSairDaAbaFicha()) return;
  if (telaNavAtual === "ficha") irParaTela(fichaOrigem || FICHA_ORIGEM_PADRAO, { busca: fichaOrigemBusca });
  else irParaTela(TELA_INICIAL);
});
// Central CRC e o logo levam à tela inicial (Meu painel) e protegem o
// checklist de marcos não salvo.
el("topbar-central-crc").addEventListener("click", () => {
  if (telaNavAtual === "ficha" && !podeSairDaAbaFicha()) return;
  irParaTela(TELA_INICIAL);
});
el("sidebar-marca-btn").addEventListener("click", () => {
  if (telaNavAtual === "ficha" && !podeSairDaAbaFicha()) return;
  irParaTela(TELA_INICIAL);
});
NAV_BOTOES["meu-painel"]?.addEventListener("click", () => irParaTela("meu-painel"));
NAV_BOTOES.dashboard?.addEventListener("click", () => irParaTela("dashboard"));
NAV_BOTOES["dashboard-implantacao"]?.addEventListener("click", () => irParaTela("dashboard-implantacao"));
NAV_BOTOES["dashboard-onboarding"]?.addEventListener("click", () => irParaTela("dashboard-onboarding"));
NAV_BOTOES.implantacao?.addEventListener("click", () => irParaTela("implantacao"));
NAV_BOTOES.migracao?.addEventListener("click", () => irParaTela("migracao"));
NAV_BOTOES["dashboard-crm"]?.addEventListener("click", () => irParaTela("dashboard-crm"));
NAV_BOTOES["clientes-crm"]?.addEventListener("click", () => irParaTela("clientes-crm"));
NAV_BOTOES["clientes-ongoing"]?.addEventListener("click", () => irParaTela("clientes-ongoing"));
NAV_BOTOES["dashboard-ongoing"]?.addEventListener("click", () => irParaTela("dashboard-ongoing"));
NAV_BOTOES["dashboard-migracao"]?.addEventListener("click", () => irParaTela("dashboard-migracao"));
NAV_BOTOES["app-personalizado"]?.addEventListener("click", () => irParaTela("app-personalizado"));
NAV_BOTOES["churn-crm"]?.addEventListener("click", () => irParaTela("churn-crm"));
NAV_BOTOES["contatos-crm"]?.addEventListener("click", () => irParaTela("contatos-crm"));
NAV_BOTOES["nps-crm"]?.addEventListener("click", () => irParaTela("nps-crm"));
NAV_BOTOES["flags-crm"]?.addEventListener("click", () => irParaTela("flags-crm"));
NAV_BOTOES.feed?.addEventListener("click", () => irParaTela("feed"));
NAV_BOTOES.equipe?.addEventListener("click", () => irParaTela("equipe"));
NAV_BOTOES["quadro-tarefas"]?.addEventListener("click", () => irParaTela("quadro-tarefas"));

// Página de uma pessoa da Equipe (/equipe/<id>). Ponte usada pelo Feed e pela
// Equipe (React).
function irParaPerfilEquipe(usuarioId) {
  if (usuarioId) irParaTela("equipe", { usuarioId });
}

// Abre uma tela do app a partir de um caminho ("/cliente/123/churn",
// "/crm/flags"...) — usado pelas telas React (ex.: ações da fila do Meu
// painel), que só conhecem a URL. Ficha entra pelo irParaFicha (origem certa).
window.abrirCaminhoApp = (caminho) => {
  const r = resolverCaminho(caminho);
  if (r.tela === "ficha") {
    if (telaNavAtual === "ficha" && !podeSairDaAbaFicha()) return;
    const origem = NAV_BOTOES[telaNavAtual] ? telaNavAtual : FICHA_ORIGEM_PADRAO;
    const origemBusca = telaNavAtual === "ficha" ? fichaOrigemBusca : window.location.search;
    irParaTela("ficha", { idcentral: r.idcentral, origem, origemBusca, sub: r.sub });
    return;
  }
  irParaTela(r.tela, { sub: r.sub, sub2: r.sub2, sub3: r.sub3, usuarioId: r.usuarioId });
};

// Voltar/Avançar do navegador: não empurra uma URL nova, só reflete a que já
// está na barra de endereço (ou o estado salvo no pushState, se houver).
window.addEventListener("popstate", (e) => {
  const resolvido = resolverCaminho(window.location.pathname);
  const estado = e.state && e.state.tela ? e.state : {};
  const sub = resolvido.tela === "ficha" ? (resolvido.sub || estado.sub) : estado.sub;
  if (resolvido.tela === "ficha"
    && telaNavAtual === "ficha"
    && idcentralFichaAberta() === resolvido.idcentral) {
    fichaOrigem = estado.origem || fichaOrigem;
    if (typeof estado.origemBusca === "string") fichaOrigemBusca = estado.origemBusca;
    window.fichaReact.mostrarAba(sub || "geral", { semHistorico: true });
    return;
  }
  irParaTela(
    estado.tela || resolvido.tela,
    {
      semHistorico: true,
      idcentral: estado.idcentral || resolvido.idcentral,
      usuarioId: resolvido.usuarioId,
      sub: sub || resolvido.sub,
      sub2: estado.sub2 || resolvido.sub2,
      sub3: estado.sub3 || resolvido.sub3,
      origem: estado.origem,
      origemBusca: estado.origemBusca,
    }
  );
});


