// Telas do app, URLs, títulos da topbar e o "Voltar" da lateral (rodada 2b).
// Vieram do static/js/navegacao.js (apagado): mesmas regras, agora em
// funções puras testadas (telas.test.ts).
import { ABA_PADRAO, ABA_POR_SEGMENTO, ABAS_FICHA, caminhoFicha, type AbaFicha } from "../telas/ficha/dadosFicha";
import {
  abaApiValida, areaConfigValida, CONFIG_PAINEIS, configLiberada, subFerramentaValida, telaLiberada,
} from "../roteador/regras";

export const TELA_INICIAL = "meu-painel";

export const CAMINHO_POR_TELA: Record<string, string> = {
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

const TELA_POR_CAMINHO: Record<string, string> = {
  ...Object.fromEntries(Object.entries(CAMINHO_POR_TELA).map(([tela, caminho]) => [caminho, tela])),
  // A antiga lista "Clientes em Onboarding" saiu: a URL cai no Controle de Marcos.
  "/onboarding": "implantacao",
};

export type RotaCasca = {
  tela: string;
  sub?: string;
  sub2?: string;
  sub3?: string;
  idcentral?: string;
  usuarioId?: string;
};

// Qual tela a URL abre (para a casca: título, item ativo, Voltar). Tela não
// liberada vira a inicial, como a rota faz.
export function resolverCaminho(caminho: string): RotaCasca {
  const r = resolverSemPermissao(caminho);
  if (r.tela === "configuracoes" && !configLiberada()) return { tela: TELA_INICIAL };
  if (!telaLiberada(r.tela, r.tela === "ferramentas" ? r.sub : undefined)) return { tela: TELA_INICIAL };
  return r;
}

function resolverSemPermissao(caminho: string): RotaCasca {
  const ficha = caminho.match(/^\/cliente\/([^/]+)(?:\/([^/]+))?$/);
  if (ficha) {
    const segmento = ficha[2];
    return {
      tela: "ficha",
      idcentral: decodeURIComponent(ficha[1]),
      sub: !segmento ? ABA_PADRAO : (ABA_POR_SEGMENTO[segmento] || "geral"),
    };
  }
  if (caminho === "/equipe/tarefas") return { tela: "quadro-tarefas" };
  const equipe = caminho.match(/^\/equipe\/([^/]+)$/);
  if (equipe) return { tela: "equipe", usuarioId: decodeURIComponent(equipe[1]) };
  const ferramenta = caminho.match(/^\/ferramentas\/([^/]+)$/);
  if (ferramenta && subFerramentaValida(ferramenta[1])) return { tela: "ferramentas", sub: ferramenta[1] };
  const config = caminho.match(/^\/configuracoes\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/);
  if (config && (CONFIG_PAINEIS as readonly string[]).includes(config[1])) {
    const sub2 = areaConfigValida(config[1], config[2]) || undefined;
    const sub3 = abaApiValida(config[1], sub2 || null, config[3]) || undefined;
    if (!config[2] || sub2) return { tela: "configuracoes", sub: config[1], sub2, sub3 };
    if (config[1] === "integracoes") return { tela: "configuracoes", sub: "integracoes" };
  }
  return { tela: TELA_POR_CAMINHO[caminho] || TELA_INICIAL };
}

export type OpcoesTela = {
  sub?: string;
  sub2?: string | null;
  sub3?: string | null;
  idcentral?: string | number | null;
  usuarioId?: string | number | null;
  busca?: string;
};

// URL de uma tela (mesmas regras de permissão do irParaTela antigo: tela
// barrada vira a inicial; área de Configurações barrada vira a escolha).
export function caminhoDaTela(telaPedida: string, opcoes: OpcoesTela = {}, abaFichaAtual?: AbaFicha) {
  let tela = telaPedida;
  let { sub, sub2, sub3 } = opcoes;
  if (tela === "configuracoes") {
    if (!configLiberada()) tela = TELA_INICIAL;
    else if (!configLiberada(sub, sub2)) { sub = "inicio"; sub2 = null; sub3 = null; }
  }
  if (!telaLiberada(tela, tela === "ferramentas" ? sub : undefined)) tela = TELA_INICIAL;

  let caminho = CAMINHO_POR_TELA[tela] || "/";
  if (tela === "ficha") {
    const aba = sub && ((ABAS_FICHA as readonly string[]).includes(sub) || sub === ABA_PADRAO) ? sub : (abaFichaAtual || "geral");
    caminho = caminhoFicha(String(opcoes.idcentral ?? ""), aba);
  } else if (tela === "equipe" && opcoes.usuarioId) {
    caminho = `/equipe/${encodeURIComponent(String(opcoes.usuarioId))}`;
  } else if (tela === "ferramentas" && subFerramentaValida(sub)) {
    caminho = `/ferramentas/${sub}`;
  } else if (tela === "configuracoes") {
    const painel = sub && (CONFIG_PAINEIS as readonly string[]).includes(sub) ? sub : "inicio";
    const area = areaConfigValida(painel, sub2 || undefined);
    const aba = abaApiValida(painel, area, sub3 || undefined);
    if (painel !== "inicio") caminho = `/configuracoes/${painel}${area ? `/${area}` : ""}${aba ? `/${aba}` : ""}`;
  }
  return { tela, caminho: caminho + (opcoes.busca || "") };
}

// --- Título da topbar ------------------------------------------------------------

export const TITULO_POR_TELA: Record<string, string> = {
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

export const TITULO_POR_SUB_FERRAMENTA: Record<string, string> = {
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
  atalhos: "Operações em massa",
};

export function tituloDaRota(r: RotaCasca) {
  return (r.tela === "ferramentas" && r.sub && TITULO_POR_SUB_FERRAMENTA[r.sub]) || TITULO_POR_TELA[r.tela] || "";
}

// --- "Voltar" da lateral ---------------------------------------------------------------

// Sub-telas que chegam pela Central de Importação SSX e voltam para ela.
const FILHAS_DA_CENTRAL = [
  "importacao-consulta", "conversor-clientes", "conversor-veiculos", "conversor-rastreadores", "conversor-simcards",
  "conversor-areas", "conversor-kml", "conversor-uo", "conversor-colaboradores",
  "conversor-viagens", "conversor-abastecimento", "atalhos",
];

export type Destino = { tela: string; sub?: string; busca?: string };

// Para onde o Voltar leva quando não há página anterior no app.
export function destinoVoltar(r: RotaCasca, origemFicha: string, origemBusca: string): Destino | null {
  if (r.tela === "ferramentas" && r.sub) {
    return FILHAS_DA_CENTRAL.includes(r.sub) ? { tela: "ferramentas", sub: "central-importacao" } : { tela: "ferramentas" };
  }
  if (r.tela === "ficha") return { tela: origemFicha || TELA_INICIAL, busca: origemFicha ? origemBusca : "" };
  if (r.tela === "minha-conta" || r.tela === "notificacoes") return { tela: TELA_INICIAL };
  if (r.tela === "configuracoes") {
    if (r.sub === "templates" && r.sub2) return { tela: "configuracoes", sub: "templates" };
    if (r.sub === "integracoes" && r.sub2) return { tela: "configuracoes", sub: "integracoes" };
    return r.sub && r.sub !== "inicio" ? { tela: "configuracoes", sub: "inicio" } : { tela: TELA_INICIAL };
  }
  return null;
}

export function tituloDoDestino(d: Destino | null) {
  if (!d) return "Meu painel";
  return (d.tela === "ferramentas" && d.sub && TITULO_POR_SUB_FERRAMENTA[d.sub]) || TITULO_POR_TELA[d.tela] || "Meu painel";
}

// Nas telas iniciais o próprio menu já é a navegação; na Ficha quem volta é
// o breadcrumb "Clientes".
export function voltarEscondido(tela: string) {
  return tela === TELA_INICIAL || tela === "dashboard" || tela === "ficha";
}
