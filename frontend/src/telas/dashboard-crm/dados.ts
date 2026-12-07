// Dados do Dashboard CRM (/api/dashboard-crm, clientes_sql.estatisticas_dashboard_crm).
// Funções puras, testadas em dados.test.ts.

export type Estagio = "implantacao" | "onboarding" | "ongoing";
export type AbaMapa = Estagio | "geral";
export type Contagens = Record<string, number>;

export type RespostaDashboardCrm = {
  ok: boolean;
  error?: string;
  total?: number;
  em_implantacao?: number;
  por_estagio?: Partial<Record<"onboarding" | "ongoing", number>>;
  valor_contrato_total?: number;
  por_csm?: Contagens;
  por_vendedor?: Contagens;
  por_uf?: Partial<Record<AbaMapa, Contagens>>;
  // Carteira por CS em fases: nome = responsável exibido (implantador durante
  // a implantação), igual ao filtro de CS da CRM → Clientes.
  por_csm_fase?: Record<string, Partial<Record<Estagio, number>>>;
};

// Chaves que a rota usa para quem não tem responsável (csm_nome / vendedor_nome vazios).
export const SEM_CS = "Sem CS definido";
export const SEM_COMERCIAL = "Sem comercial definido";
// Valores do filtro "sem responsável" da CRM → Clientes (CRM_FILTRO_SEM_CSM e
// CRM_FILTRO_SEM_VENDEDOR no static/js/crm.js; manter iguais).
export const FILTRO_SEM_CSM = "__sem_csm__";
export const FILTRO_SEM_VENDEDOR = "__sem_vendedor__";

export const ESTAGIO_ORDEM: Estagio[] = ["implantacao", "onboarding", "ongoing"];
export const ESTAGIO_LABELS: Record<AbaMapa, string> = {
  implantacao: "Implantação", onboarding: "Onboarding", ongoing: "Ongoing", geral: "Todas",
};
export const ESTAGIO_CORES: Record<Estagio, string> = {
  implantacao: "var(--amarelo-escuro)", onboarding: "var(--violeta)", ongoing: "var(--verde)",
};
// Controle segmentado do mapa: "Todas" (geral) primeiro e padrão.
export const ABAS_MAPA: AbaMapa[] = ["geral", "implantacao", "onboarding", "ongoing"];

// "Em implantação" sobrepõe Onboarding na exibição: sai da contagem de Onboarding.
export function faseExibida(d: RespostaDashboardCrm): Record<Estagio, number> {
  const emImpl = d.em_implantacao || 0;
  return {
    implantacao: emImpl,
    onboarding: Math.max((d.por_estagio?.onboarding || 0) - emImpl, 0),
    ongoing: d.por_estagio?.ongoing || 0,
  };
}

export function ticketMedio(d: RespostaDashboardCrm): number | null {
  return d.total ? (d.valor_contrato_total || 0) / d.total : null;
}

// "15,0%" (vírgula, 1 casa).
export function formatarPct(valor: number) {
  return `${valor.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export function pct(parte: number, total: number) {
  return total ? (parte / total) * 100 : 0;
}

// Tira a chave de "sem responsável" da contagem: vira o aviso, não uma linha.
export function separarSem(contagens: Contagens | undefined, chaveSem: string) {
  const { [chaveSem]: sem = 0, ...resto } = contagens || {};
  return { resto, sem };
}

export type LinhaCsm = { nome: string; total: number; fases: Record<Estagio, number> };

export function rankingCsm(porCsmFase: RespostaDashboardCrm["por_csm_fase"], limite = 8): LinhaCsm[] {
  return Object.entries(porCsmFase || {})
    .filter(([nome]) => nome && nome !== SEM_CS)
    .map(([nome, f]) => {
      const fases = { implantacao: f.implantacao || 0, onboarding: f.onboarding || 0, ongoing: f.ongoing || 0 };
      return { nome, fases, total: fases.implantacao + fases.onboarding + fases.ongoing };
    })
    .filter((l) => l.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limite);
}

export function ranking(contagens: Contagens | undefined, limite = 8): [string, number][] {
  return Object.entries(contagens || {}).sort((a, b) => b[1] - a[1]).slice(0, limite);
}

export function formatarMoedaBRL(valor: unknown) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Posição de cada UF: pontos de rótulo do SVG (grupo label_points, viewBox 1000x912
// de static/br.svg), mantidos em sincronia manual com o arquivo.
export const UF_LABEL_POINTS: Record<string, [number, number]> = {
  RS: [461.1, 773.3], RR: [300.5, 101], PA: [461.3, 259.6], AC: [136.5, 345.5],
  AP: [492.7, 124], MS: [430.2, 562.7], PR: [489.8, 658.5], SC: [528, 718.5],
  AM: [215.2, 233.1], RO: [259.8, 363.7], MT: [409.9, 419.8], MA: [622.9, 254.2],
  PI: [671.2, 311], CE: [741, 247.1], RN: [798, 263.9], PB: [811.1, 291.7],
  PE: [759.9, 315.3], AL: [800.6, 345.3], SE: [784.8, 359.8], BA: [697.6, 397.7],
  ES: [724.2, 542.5], RJ: [680.3, 610], SP: [560.9, 605], GO: [526.6, 487.8],
  DF: [573.7, 469.3], MG: [644.1, 527], TO: [562.1, 361.7],
};
export const MAPA_VIEWBOX = [1000, 912] as const;

export type Bolha = { uf: string; qtd: number; xPct: number; yPct: number; tamanho: number };
export type ResumoMapa = { total: number; maiorUf: string | null; vazio: boolean; bolhas: Bolha[] };

export function resumoMapa(contagens: Contagens | undefined): ResumoMapa {
  const c = contagens || {};
  const ufs = Object.keys(c);
  const total = ufs.reduce((soma, uf) => soma + c[uf], 0);
  const maiorUf = ufs.reduce<string | null>((maior, uf) => (!maior || c[uf] > c[maior] ? uf : maior), null);
  if (!ufs.length) return { total, maiorUf, vazio: true, bolhas: [] };
  const maiorQtd = Math.max(...ufs.map((uf) => c[uf]));
  const bolhas = ufs.filter((uf) => UF_LABEL_POINTS[uf]).map((uf) => {
    const [cx, cy] = UF_LABEL_POINTS[uf];
    return {
      uf, qtd: c[uf],
      xPct: (cx / MAPA_VIEWBOX[0]) * 100,
      yPct: (cy / MAPA_VIEWBOX[1]) * 100,
      tamanho: tamanhoBolha(c[uf], maiorQtd),
    };
  });
  return { total, maiorUf, vazio: false, bolhas };
}

export type TopEstados = {
  total: number; nEstados: number;
  linhas: { uf: string; qtd: number; pct: number }[];
  resto: { n: number; qtd: number; pct: number } | null;
};

// Lista ao lado do mapa: os N estados com mais clientes + o que sobra.
export function topEstados(contagens: Contagens | undefined, limite = 6): TopEstados {
  const ordenados = Object.entries(contagens || {}).filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1]);
  const total = ordenados.reduce((s, [, q]) => s + q, 0);
  const linhas = ordenados.slice(0, limite).map(([uf, qtd]) => ({ uf, qtd, pct: pct(qtd, total) }));
  const sobra = ordenados.slice(limite);
  const qtdResto = sobra.reduce((s, [, q]) => s + q, 0);
  return {
    total, nEstados: ordenados.length, linhas,
    resto: sobra.length ? { n: sobra.length, qtd: qtdResto, pct: pct(qtdResto, total) } : null,
  };
}

export function tamanhoBolha(qtd: number, maior: number) {
  return 20 + Math.round((qtd / maior) * 22);
}
