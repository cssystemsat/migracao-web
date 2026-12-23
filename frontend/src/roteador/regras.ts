// Regras de acesso e de URL do roteador (rodada 2a). Mesmas do navegacao.js
// (telaLiberada, configLiberada, subAreaConfigValida, abaApiValida), que
// continua com a casca (lateral, título, Voltar) até a rodada 2b: mudar um =
// mudar o outro. Fonte das permissões: permissoes.py, injetadas no index.html
// (window.PERMISSOES_CATALOGO, window.ABAS_LIBERADAS, window.CONFIG_PODE). É
// só a camada de interface: o backend também barra as rotas.

import "../telas/configuracoes/permissoes";

declare global {
  interface Window {
    ABAS_LIBERADAS?: string[];
  }
}

export const TELA_INICIAL_CAMINHO = "/";

// Sub-telas de Ferramentas Auxiliares (/ferramentas/<sub>).
export const FERRAMENTAS_SUBTELAS = [
  "importacao-consulta", "comandos", "sync-planilha", "quebra-string", "conversor-kml",
  "central-importacao", "conversor-clientes", "conversor-veiculos", "conversor-rastreadores",
  "conversor-simcards", "conversor-areas", "conversor-uo", "conversor-colaboradores",
  "conversor-viagens", "conversor-abastecimento", "atalhos",
] as const;
export type SubFerramenta = (typeof FERRAMENTAS_SUBTELAS)[number];

export function subFerramentaValida(sub: string | undefined): sub is SubFerramenta {
  return !!sub && (FERRAMENTAS_SUBTELAS as readonly string[]).includes(sub);
}

// Aba do perfil de acesso. Tela fora do catálogo (Meu painel, Ficha, Minha
// conta, Notificações, Configurações) é sempre liberada aqui.
export function telaLiberada(tela: string, sub?: string) {
  const catalogo = window.PERMISSOES_CATALOGO || { grupos: [], abas: [] };
  const liberadas = new Set(window.ABAS_LIBERADAS || []);
  if (tela === "ferramentas") {
    const aba = sub && (catalogo.ferramentas_por_sub || {})[sub];
    return aba ? liberadas.has(aba) : (catalogo.ferramentas_abas || []).some((a) => liberadas.has(a));
  }
  const doCatalogo = new Set((catalogo.abas || []).map((a) => a.chave));
  return !doCatalogo.has(tela) || liberadas.has(tela);
}

export function abaLiberada(aba: string) {
  return (window.ABAS_LIBERADAS || []).includes(aba);
}

// --- Configurações (/configuracoes/<painel>/<área>/<aba>) ------------------------

export const CONFIG_PAINEIS = ["inicio", "admin", "integracoes", "templates", "contatos", "health", "atualizacoes"] as const;
export type PainelConfig = (typeof CONFIG_PAINEIS)[number];
const CONFIG_INTEGRACOES_AREAS = ["urs", "bases-sem-cliente", "api", "radar"];
const CONFIG_API_ABAS = ["documentacao", "chaves"];
const CONFIG_TEMPLATES_AREAS = ["objetivos", "perfis-acesso"];

function configPode(): Record<string, boolean | undefined> {
  return (window.CONFIG_PODE || {}) as Record<string, boolean | undefined>;
}

export function configLiberada(painel?: string | null, area?: string | null) {
  const pode = configPode();
  if (!pode.inicio) return false;
  if (!painel || painel === "inicio") return true;
  if (painel === "templates" && area === "perfis-acesso") return !!pode["perfis-acesso"];
  return pode[painel] !== false;
}

export function areaConfigValida(painel: string, area?: string) {
  if (painel === "templates" && area && CONFIG_TEMPLATES_AREAS.includes(area)) return area;
  if (painel === "integracoes" && area && CONFIG_INTEGRACOES_AREAS.includes(area)) return area;
  return null;
}

// Aba da área API de Integrações: sem aba ou aba inválida = a primeira.
export function abaApiValida(painel: string, area: string | null, aba?: string) {
  if (painel !== "integracoes" || area !== "api") return null;
  return aba && CONFIG_API_ABAS.includes(aba) ? aba : CONFIG_API_ABAS[0];
}

export type RotaConfig =
  | { painel: PainelConfig; sub2: string | null; sub3: string | null }
  | { redirecionar: string };

// O que a URL de Configurações abre, ou para onde redireciona (mesmas regras
// do resolverCaminho + irParaTela antigos).
export function resolverConfig(painel?: string, area?: string, aba?: string): RotaConfig {
  if (!configPode().inicio) return { redirecionar: TELA_INICIAL_CAMINHO };
  if (!painel) return { painel: "inicio", sub2: null, sub3: null };
  if (!(CONFIG_PAINEIS as readonly string[]).includes(painel)) return { redirecionar: TELA_INICIAL_CAMINHO };
  if (aba && !(painel === "integracoes" && area === "api")) return { redirecionar: TELA_INICIAL_CAMINHO };
  const sub2 = areaConfigValida(painel, area);
  if (area && !sub2) {
    return { redirecionar: painel === "integracoes" ? "/configuracoes/integracoes" : TELA_INICIAL_CAMINHO };
  }
  if (!configLiberada(painel, sub2)) return { redirecionar: "/configuracoes" };
  return { painel: painel as PainelConfig, sub2, sub3: abaApiValida(painel, sub2, aba) };
}
