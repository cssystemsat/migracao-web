// Dados do Dashboard de Implantação (GET /api/dashboard-implantacao; regras no
// backend em objetivos_sql.estatisticas_dashboard_implantacao). Funções puras,
// testadas em dadosDashboards.test.ts. Antes: static/js/dashboard.js
// (diCalcularPeriodo, renderDiEnvelhecimentoCarteira).

import { diasDesde, type ClienteMarcos } from "./marcos";

export type TipoPeriodo = "tudo" | "mes" | "trimestre" | "ano" | "custom";
export type Periodo = { de: string | null; ate: string | null };

export const PERIODOS: { valor: TipoPeriodo; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Tudo" },
  { valor: "mes", rotulo: "Mês atual" },
  { valor: "trimestre", rotulo: "Trimestre atual" },
  { valor: "ano", rotulo: "Ano atual" },
  { valor: "custom", rotulo: "Personalizado" },
];

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Mês, trimestre ou ano corrente (do 1º ao último dia); "tudo" = sem período.
export function calcularPeriodo(tipo: TipoPeriodo, hoje = new Date()): Periodo {
  const y = hoje.getFullYear();
  const m = hoje.getMonth();
  if (tipo === "mes") return { de: iso(new Date(y, m, 1)), ate: iso(new Date(y, m + 1, 0)) };
  if (tipo === "trimestre") {
    const ini = Math.floor(m / 3) * 3;
    return { de: iso(new Date(y, ini, 1)), ate: iso(new Date(y, ini + 3, 0)) };
  }
  if (tipo === "ano") return { de: iso(new Date(y, 0, 1)), ate: iso(new Date(y, 11, 31)) };
  return { de: null, ate: null };
}

export function queryPeriodo(p: Periodo) {
  const params = new URLSearchParams();
  if (p.de) params.set("de", p.de);
  if (p.ate) params.set("ate", p.ate);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const RESPONSABILIDADE_ROTULO: Record<string, string> = { cliente: "Cliente", systemsat: "Systemsat", terceiro: "Terceiro" };
export const rotuloResponsabilidade = (r: string) => RESPONSABILIDADE_ROTULO[r] || r;

export type ItemRanking = {
  nome: string; usados: number; concluidos: number; atrasados?: number; pct_conclusao?: number | null; tempo_medio_dias?: number | null;
};

export type DadosDashboard = {
  ok: boolean;
  error?: string;
  implantacao_ativos?: number;
  implantacoes_iniciadas_periodo?: number;
  total_objetivos_atrasados?: number;
  implantacoes_concluidas_por_objetivos?: number;
  tempo_medio_implantacao_dias?: number | null;
  tempo_medio_implantacao_amostra?: number;
  ttfv_tempo_medio_dias?: number | null;
  ttfv_meta_dias?: number;
  ttfv_pct_dentro_meta?: number;
  ttfv_amostra?: number;
  total_objetivos?: number;
  total_objetivos_concluidos?: number;
  tempo_medio_conclusao_objetivo_dias?: number | null;
  progresso_medio_por_cliente?: number;
  total_objetivos_sem_data_retroativa?: number;
  ranking_objetivos?: ItemRanking[];
  objetivos_maior_tempo?: ItemRanking[];
  universal_tempo_medio_dias?: number | null;
  universal_concluidos?: number;
  universal_total?: number;
  universal_atrasados?: number;
  impedimentos?: {
    total_ativos?: number;
    tempo_medio_resolucao_dias?: number | null;
    por_responsabilidade?: Record<string, { total: number; ativos: number }>;
    ranking_categorias?: { categoria: string; responsabilidade: string; total: number }[];
    clientes_mais_atrasados?: { idcentral?: string; cliente_nome?: string; dias: number }[];
  };
  ativacao?: {
    clientes_com_primeiro_valor?: number;
    total_clientes?: number;
    taxa_ativacao_pct?: number;
    tempo_medio_primeiro_valor_dias?: number | null;
    clientes_proximos_vencimento_sem_valor?: { idcentral?: string; cliente_nome?: string; dias_para_vencimento: number }[];
  };
};

export const dias = (v: number | null | undefined) => (v == null ? "–" : `${v} dias`);
export const sufixoPlural = (n: number) => (n === 1 ? "" : "s");

// % de objetivos concluídos (0 sem objetivo).
export const pctObjetivosConcluidos = (d: DadosDashboard) =>
  (d.total_objetivos ? Math.round(((d.total_objetivos_concluidos || 0) / d.total_objetivos) * 100) : 0);

export function textoTtfv(d: DadosDashboard) {
  const meta = `Meta: ${d.ttfv_meta_dias} dias`;
  if (d.ttfv_tempo_medio_dias == null) return meta;
  const n = d.ttfv_amostra || 0;
  return `${meta} · ${d.ttfv_pct_dentro_meta}% dentro da meta (${n} cliente${sufixoPlural(n)})`;
}

export function textoVencimento(diasParaVencer: number) {
  const n = Math.abs(diasParaVencer);
  return diasParaVencer < 0 ? `Vencido há ${n} dia${sufixoPlural(n)}` : `Vence em ${n} dia${sufixoPlural(n)}`;
}

// Envelhecimento da carteira: clientes ativos (não implantados, com data de
// início) por dias em implantação. Só classificação de tempo, não é atraso.
export const FAIXAS_ENVELHECIMENTO = [
  { rotulo: "Até 15 dias", min: 0, max: 15 },
  { rotulo: "16 a 30 dias", min: 16, max: 30 },
  { rotulo: "31 a 60 dias", min: 31, max: 60 },
  { rotulo: "61 a 90 dias", min: 61, max: 90 },
  { rotulo: "Mais de 90 dias", min: 91, max: Infinity },
];

export function envelhecimento(clientes: readonly ClienteMarcos[], hoje = new Date()) {
  const ativos = clientes.filter((c) => c.tem_implantacao !== false && !c.em_churn && !c.implantado && c.data_entrada);
  return {
    total: ativos.length,
    faixas: FAIXAS_ENVELHECIMENTO.map((f) => ({
      rotulo: f.rotulo,
      qtd: ativos.filter((c) => {
        const d = diasDesde(c.data_entrada, hoje) || 0;
        return d >= f.min && d <= f.max;
      }).length,
    })),
  };
}
