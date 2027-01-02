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

export type ClienteDestravar = {
  cliente_id: number; idcentral?: string; cliente_nome?: string;
  atrasados: number; maior_atraso_dias: number; objetivo_mais_atrasado?: string | null;
  impedimentos: { categoria: string; responsabilidade: string }[]; dias_impedimento: number;
  maior_impedimento?: { categoria: string; responsabilidade: string; dias: number } | null;
};
export type CategoriaImpedimento = { categoria: string; responsabilidade: string; total: number; ativos: number };
export type ClienteVencimento = { cliente_id?: number; idcentral?: string; cliente_nome?: string; dias_para_vencimento: number };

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
  universal_tempo_medio_dias?: number | null;
  universal_concluidos?: number;
  universal_total?: number;
  universal_atrasados?: number;
  impedimentos?: {
    total_ativos?: number;
    tempo_medio_resolucao_dias?: number | null;
    por_responsabilidade?: Record<string, { total: number; ativos: number }>;
    ranking_categorias?: CategoriaImpedimento[];
  };
  clientes_para_destravar?: ClienteDestravar[];
  ativacao?: {
    clientes_com_primeiro_valor?: number;
    total_clientes?: number;
    taxa_ativacao_pct?: number;
    tempo_medio_primeiro_valor_dias?: number | null;
    clientes_proximos_vencimento_sem_valor?: ClienteVencimento[];
  };
};

export const sufixoPlural = (n: number) => (n === 1 ? "" : "s");

export const textoDias = (n: number) => `${n} dia${sufixoPlural(n)}`;

export function textoTtfv(d: DadosDashboard) {
  const meta = `Meta: ${textoDias(d.ttfv_meta_dias ?? 0)}`;
  return d.ttfv_tempo_medio_dias == null ? meta : `${meta} · ${d.ttfv_pct_dentro_meta ?? 0}% dentro da meta`;
}

// "Por que trava": um item por tipo de impedimento ativo, do maior pro menor.
// Passando de 6 tipos, os menores somam numa barra só (sem filtro: a lista
// mostra todos os ativos). "Outro" existe nas três responsabilidades.
export const MAX_TIPOS_TRAVAMENTO = 6;
export type TipoTravamento = { nome: string; valor: number; filtro: { responsabilidade?: string; categoria?: string } };

export function tiposDeTravamento(categorias: readonly CategoriaImpedimento[]): TipoTravamento[] {
  const tipos: TipoTravamento[] = categorias.filter((c) => c.ativos > 0).sort((a, b) => b.ativos - a.ativos).map((c) => ({
    nome: c.categoria === "Outro" ? `Outro (${rotuloResponsabilidade(c.responsabilidade)})` : c.categoria,
    valor: c.ativos,
    filtro: { responsabilidade: c.responsabilidade, categoria: c.categoria },
  }));
  if (tipos.length <= MAX_TIPOS_TRAVAMENTO) return tipos;
  const resto = tipos.slice(MAX_TIPOS_TRAVAMENTO - 1);
  return [...tipos.slice(0, MAX_TIPOS_TRAVAMENTO - 1),
    { nome: `Demais tipos (${resto.length})`, valor: resto.reduce((s, x) => s + x.valor, 0), filtro: {} }];
}

// Ranking de objetivos: a lista completa por uso, ou por tempo médio (só quem tem).
export function ordenarRanking(lista: readonly ItemRanking[], visao: "usados" | "demorados") {
  if (visao === "usados") return [...lista].sort((a, b) => b.usados - a.usados);
  return lista.filter((i) => i.tempo_medio_dias != null).sort((a, b) => b.tempo_medio_dias! - a.tempo_medio_dias!);
}

// Linha de "Clientes para destravar primeiro": o maior número de dias entre o
// objetivo mais atrasado e o impedimento ativo mais antigo, e o que o gerou.
export function motivoDestravar(c: ClienteDestravar) {
  const imp = c.maior_impedimento;
  if (imp && imp.dias > c.maior_atraso_dias) return { motivo: `Impedimento: ${imp.categoria}`, dias: imp.dias };
  if (c.atrasados) return { motivo: `Objetivo: ${c.objetivo_mais_atrasado || "sem nome"}`, dias: c.maior_atraso_dias };
  return { motivo: `Impedimento: ${imp?.categoria || "sem categoria"}`, dias: imp?.dias ?? 0 };
}

// Texto do title da linha: tudo o que trava aquele cliente.
export function detalheDestravar(c: ClienteDestravar) {
  const partes: string[] = [];
  if (c.atrasados) {
    partes.push(`${c.atrasados} objetivo${sufixoPlural(c.atrasados)} atrasado${sufixoPlural(c.atrasados)}, o maior: `
      + `${c.objetivo_mais_atrasado || "sem nome"} (${textoDias(c.maior_atraso_dias)})`);
  }
  if (c.impedimentos.length) partes.push(`Impedimento ativo: ${oQueTrava(c)}`);
  return [c.cliente_nome || c.idcentral || "(sem nome)", ...partes, "Clique para abrir a ficha"].join("\n");
}

// Detalhe do que trava: o impedimento ativo; sem impedimento, o objetivo mais atrasado.
export function oQueTrava(c: ClienteDestravar) {
  if (!c.impedimentos.length) return `Objetivo atrasado: ${c.objetivo_mais_atrasado || "sem nome"}`;
  const categorias = c.impedimentos.map((i) => `${i.categoria} (${rotuloResponsabilidade(i.responsabilidade)})`).join(", ");
  return c.dias_impedimento ? `${categorias} · ${textoDias(c.dias_impedimento)} de impedimento` : categorias;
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
  const emImplantacao = clientes.filter((c) => c.tem_implantacao !== false && !c.em_churn && !c.implantado);
  const ativos = emImplantacao.filter((c) => c.data_entrada);
  return {
    semData: emImplantacao.length - ativos.length,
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
