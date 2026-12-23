// Dados da seção "Evolução" da Visão Geral da Ficha (2026-12-08). Funções
// puras, testadas em dados.test.ts. Rotas: /api/clientes/<id>/evolucao/*.

// "7" | "30" | "90" | "tudo": o MESMO período do bloco de crescimento do card
// "URs" (ficha/tela/estadoFicha.ts, período das URs) — um seletor só para os dois.
export type PeriodoUrs = 7 | 30 | 90 | "tudo";

export type PontoUrs = {
  data: string; // AAAA-MM-DD
  total: number;
  atualizadas: number;
  sem_comunicacao: number;
  pct_desatualizadas: number | null;
  medido_em: string; // data da medição real (≠ data nos pontos de degrau)
};
export type EvolucaoUrs = { dias: number | null; inicio: string; fim: string; pontos: PontoUrs[]; medicoes: number };

export type PontoGraficoUrs = PontoUrs & { t: number; faixa: [number, number]; medicao: boolean };

export function dataParaTempo(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
}

export function dataCurta(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export function dataBr(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export function tempoParaDataCurta(t: number) {
  const d = new Date(t);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatarNumero(n: number) {
  return n.toLocaleString("pt-BR");
}

export function formatarPct(n: number | null) {
  return n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

// Eixo X em tempo real (não por categoria): o degrau ocupa a largura
// proporcional ao tempo em que o valor valeu. A faixa [atualizadas, total]
// é a área âmbar "sem comunicação" (Area de intervalo do Recharts).
export function prepararSerieUrs(pontos: PontoUrs[]): PontoGraficoUrs[] {
  return pontos.map((p) => ({
    ...p,
    t: dataParaTempo(p.data),
    faixa: [Math.min(p.atualizadas, p.total), Math.max(p.atualizadas, p.total)],
    medicao: p.medido_em === p.data,
  }));
}

export function rotuloPeriodoUrs(periodo: PeriodoUrs) {
  return periodo === "tudo" ? "Todo o histórico" : `Últimos ${periodo} dias`;
}

// --- Health Score -------------------------------------------------------------

export type RegistroHealth = { data: string; score: number; origem: "sistema" | "planilha"; fase: string };
export type EvolucaoHealth = {
  registros: RegistroHealth[]; fase: string; fase_rotulo: string; meta: number | null;
  faixas: { verde_min: number; ambar_min: number };
};
export type PontoGraficoHealth = { t: number; data: string; sistema: number | null; planilha: number | null };

// Um ponto por data; "sistema" e "planilha" em séries separadas (a planilha é
// o histórico importado uma vez, antes do cálculo do sistema).
export function prepararSerieHealth(registros: RegistroHealth[]): PontoGraficoHealth[] {
  const porData = new Map<string, PontoGraficoHealth>();
  for (const r of registros) {
    const p = porData.get(r.data) ?? { t: dataParaTempo(r.data), data: r.data, sistema: null, planilha: null };
    p[r.origem] = r.score;
    porData.set(r.data, p);
  }
  return [...porData.values()].sort((a, b) => a.t - b.t);
}

export function subtituloHealth(ev: Pick<EvolucaoHealth, "fase_rotulo" | "meta">) {
  return ev.meta === null ? `${ev.fase_rotulo} · sem meta configurada` : `${ev.fase_rotulo} · meta ${ev.meta} pts`;
}

// --- Financeiro ---------------------------------------------------------------

export type MesFinanceiro = {
  mes: string; // AAAA-MM
  boleto: number | null;
  minimo: number | null;
  origem: "registro" | "estimado" | null;
  mes_contrato: number | null;
};
export type EvolucaoFinanceira = { meses: MesFinanceiro[]; minimo_atual: number | null; tem_dados: boolean };

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function rotuloMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES_CURTOS[m - 1]}/${String(a).slice(2)}`;
}

export function formatarMoeda(n: number) {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatarMoedaCurta(n: number) {
  if (Math.abs(n) >= 1000) return `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${n.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

// Boleto real e estimado em chaves separadas: as barras ganham estilos
// diferentes (estimado mais claro) sem perder o mês no eixo.
export function prepararSerieFinanceira(meses: MesFinanceiro[]) {
  return meses.map((m) => ({
    ...m,
    rotulo: rotuloMes(m.mes),
    boletoRegistro: m.origem === "registro" ? m.boleto : null,
    boletoEstimado: m.origem === "estimado" ? m.boleto : null,
  }));
}
export type PontoGraficoFinanceiro = ReturnType<typeof prepararSerieFinanceira>[number];
