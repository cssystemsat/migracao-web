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
};

export const ESTAGIO_ORDEM: Estagio[] = ["implantacao", "onboarding", "ongoing"];
export const ESTAGIO_LABELS: Record<AbaMapa, string> = {
  implantacao: "Implantação", onboarding: "Onboarding", ongoing: "Ongoing", geral: "Geral",
};
export const ESTAGIO_CORES: Record<Estagio, string> = {
  implantacao: "var(--amarelo-escuro)", onboarding: "var(--violeta)", ongoing: "var(--verde)",
};
// Ordem dos botões no HTML antigo (Geral por último, mas é o padrão).
export const ABAS_MAPA: AbaMapa[] = ["implantacao", "onboarding", "ongoing", "geral"];

// "Em implantação" sobrepõe Onboarding na exibição: sai da contagem de Onboarding.
export function faseExibida(d: RespostaDashboardCrm): Record<Estagio, number> {
  const emImpl = d.em_implantacao || 0;
  return {
    implantacao: emImpl,
    onboarding: Math.max((d.por_estagio?.onboarding || 0) - emImpl, 0),
    ongoing: d.por_estagio?.ongoing || 0,
  };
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

export function tamanhoBolha(qtd: number, maior: number) {
  return 20 + Math.round((qtd / maior) * 22);
}
