// Perfis de acesso por aba (2026-12-09). Catálogo e regra moram em
// permissoes.py (backend, window.PERMISSOES_CATALOGO); aqui só a conversão
// entre o formato salvo e o conjunto de abas marcadas.
// Formato das permissões: {"clientes-crm": ["ver"], ...}.

export type AbaCatalogo = { chave: string; rotulo: string; icone?: string; grupo?: string | null };
export type GrupoCatalogo = { chave: string; rotulo: string; icone?: string };
export type Catalogo = {
  grupos: GrupoCatalogo[]; abas: AbaCatalogo[]; sempre_liberadas?: string[]; config_abas?: string[];
  // Ferramentas Auxiliares: aba de cada sub-tela e todas as abas do grupo.
  ferramentas_por_sub?: Record<string, string>; ferramentas_abas?: string[];
};
export type Permissoes = Record<string, string[]>;

declare global {
  interface Window {
    PERMISSOES_CATALOGO?: Catalogo;
  }
}

const ACAO_VER = "ver";

export const catalogo = (): Catalogo => window.PERMISSOES_CATALOGO || { grupos: [], abas: [] };

export function abasDePermissoes(permissoes: Permissoes | null | undefined, cat = catalogo()) {
  const chaves = new Set<string>();
  if (!permissoes || typeof permissoes !== "object") return chaves;
  cat.abas.forEach((a) => { if (permissoes[a.chave]?.includes(ACAO_VER)) chaves.add(a.chave); });
  return chaves;
}

export function permissoesDeAbas(chaves: ReadonlySet<string>, cat = catalogo()): Permissoes {
  const saida: Permissoes = {};
  cat.abas.forEach((a) => { if (chaves.has(a.chave)) saida[a.chave] = [ACAO_VER]; });
  return saida;
}

export const todasAsAbas = (cat = catalogo()) => new Set(cat.abas.map((a) => a.chave));

// Padrão de quem não tem template nem personalização: tudo menos as áreas de
// Configurações (mesma regra de permissoes.abas_efetivas).
export function abasPadrao(cat = catalogo()) {
  const config = new Set(cat.config_abas || []);
  return new Set(cat.abas.map((a) => a.chave).filter((c) => !config.has(c)));
}

export const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;

export { areasUsuario as areasDaEquipe } from "./usuarios/regras";
