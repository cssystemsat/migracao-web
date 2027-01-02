// Dados do Dashboard de Migração (GET /api/migracao/dashboard; 2026-12-15).
// Funções puras, testadas em dados.test.ts. Vieram do static/js/migracao.js.

import type { TomIndicador } from "../../componentes/Dashboard";
import { dataMigracao, type MigracaoControle } from "./dados";

export type Situacao = "em_andamento" | "paralisadas" | "canceladas" | "finalizadas";
export const SITUACOES: Situacao[] = ["em_andamento", "paralisadas", "canceladas", "finalizadas"];

// Cada TENTATIVA de migração (um cliente que tentou duas vezes conta duas).
export type TentativaMigracao = MigracaoControle & {
  etapa_rotulo?: string | null;
  motivo?: string | null;
  resultado?: string | null;
  dias?: number | null; // só no grupo tempo_medio
  situacao?: Situacao; // preenchido no gráfico (tentativas de todos os grupos)
};

export type TempoMedio = { ano?: number; dias?: number | null; qtd?: number; sem_datas?: number };

export type DadosDashboardMigracao = {
  contagens?: Partial<Record<Situacao, number>>;
  grupos?: Partial<Record<Situacao | "tempo_medio", TentativaMigracao[]>>;
  tempo_medio?: TempoMedio | null;
};

export const TILES: { grupo: Situacao; rotulo: string; sub: string; tom: TomIndicador }[] = [
  { grupo: "em_andamento", rotulo: "Em andamento", sub: "Ativas, fora de Paralisada", tom: "marca" },
  { grupo: "paralisadas", rotulo: "Paralisadas", sub: "Na coluna Paralisada do Kanban", tom: "atencao" },
  { grupo: "canceladas", rotulo: "Canceladas", sub: "Encerradas como canceladas", tom: "perigo" },
  { grupo: "finalizadas", rotulo: "Finalizadas", sub: "Concluídas (com ou sem pendências)", tom: "sucesso" },
];

export const TITULO_GRUPO: Record<Situacao, string> = {
  em_andamento: "Migrações em andamento",
  paralisadas: "Migrações paralisadas",
  canceladas: "Migrações canceladas",
  finalizadas: "Migrações finalizadas",
};

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  em_andamento: "Em andamento",
  paralisadas: "Paralisada",
  canceladas: "Cancelada",
  finalizadas: "Finalizada",
};

// "30 dias", "1 dia", "12,5 dias"; sem valor: "-".
export function textoDias(dias: number | null | undefined) {
  if (dias === null || dias === undefined) return "-";
  const n = Number(dias);
  const texto = Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return `${texto} ${n === 1 ? "dia" : "dias"}`;
}

export function resumoTempoMedio(t: TempoMedio | null | undefined, anoAtual: number) {
  const ano = t?.ano || anoAtual;
  const temValor = t && t.dias !== null && t.dias !== undefined;
  let sub = t?.qtd
    ? `Base: ${t.qtd} ${t.qtd === 1 ? "migração finalizada" : "migrações finalizadas"} em ${ano}`
    : `Nenhuma migração finalizada em ${ano} com datas`;
  if (t?.sem_datas) sub += ` · ${t.sem_datas} sem data inicial fora da conta`;
  return { ano, rotulo: `Tempo médio em ${ano}`, valor: temValor ? textoDias(t!.dias) : "–", sub };
}

// Colunas extras de cada lista (depois de IdCentral, Empresa e CSM).
export type ColunaExtra = [string, (c: TentativaMigracao) => string];
export const COLUNAS_EXTRA: Record<Situacao | "tempo_medio" | "plataforma", ColunaExtra[]> = {
  em_andamento: [
    ["Etapa", (c) => c.etapa_rotulo || "-"],
    ["Plataforma de origem", (c) => c.plataforma_origem || "-"],
    ["Início", (c) => dataMigracao(c.data_inicio)],
  ],
  paralisadas: [
    ["Motivo", (c) => c.motivo_paralisacao || "-"],
    ["Paralisada desde", (c) => dataMigracao(c.etapa_desde)],
  ],
  canceladas: [
    ["Motivo", (c) => c.motivo || "-"],
    ["Cancelada em", (c) => dataMigracao(c.data_fim)],
  ],
  finalizadas: [
    ["Resultado", (c) => c.resultado || "-"],
    ["Finalizada em", (c) => dataMigracao(c.data_fim)],
  ],
  tempo_medio: [
    ["Início", (c) => dataMigracao(c.data_inicio)],
    ["Finalizada em", (c) => dataMigracao(c.data_fim)],
    ["Duração", (c) => textoDias(c.dias)],
  ],
  plataforma: [
    ["Situação", (c) => (c.situacao ? ROTULO_SITUACAO[c.situacao] : "-")],
    ["Início", (c) => dataMigracao(c.data_inicio)],
    ["Fim", (c) => dataMigracao(c.data_fim)],
  ],
};

// Todas as tentativas dos 4 grupos, cada uma com a situação de onde veio.
export function todasTentativas(grupos: DadosDashboardMigracao["grupos"]) {
  return SITUACOES.flatMap((situacao) => (grupos?.[situacao] || []).map((c) => ({ ...c, situacao })));
}

// Ativa = ainda dá para finalizar/cancelar (empresa fora do CRM).
export const tentativaAtiva = (s?: Situacao) => s === "em_andamento" || s === "paralisadas";

// --- Gráfico por plataforma de origem ---
export const MAX_FATIAS = 7; // a 8ª em diante vira "Outras" (cinza)

export type Fatia = { nome: string; itens: TentativaMigracao[]; cor: string; detalhe?: string };

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Fatias da maior para a menor (empate: nome); sem plataforma fica de fora.
export function fatiasPorPlataforma(tentativas: readonly TentativaMigracao[]): Fatia[] {
  const porNome = new Map<string, { nome: string; itens: TentativaMigracao[] }>();
  tentativas.forEach((c) => {
    const nome = String(c.plataforma_origem || "").trim();
    if (!nome) return;
    const chave = normalizar(nome);
    if (!porNome.has(chave)) porNome.set(chave, { nome, itens: [] });
    porNome.get(chave)!.itens.push(c);
  });
  const lista = [...porNome.values()].sort((a, b) => b.itens.length - a.itens.length || a.nome.localeCompare(b.nome, "pt-BR"));
  const cor = (i: number) => `var(--mig-serie-${i + 1})`;
  if (lista.length <= MAX_FATIAS) return lista.map((f, i) => ({ ...f, cor: cor(i) }));
  const principais: Fatia[] = lista.slice(0, MAX_FATIAS - 1).map((f, i) => ({ ...f, cor: cor(i) }));
  const resto = lista.slice(MAX_FATIAS - 1);
  principais.push({
    nome: `Outras (${resto.length})`,
    itens: resto.flatMap((f) => f.itens),
    cor: "var(--mig-serie-outras)",
    detalhe: resto.map((f) => `${f.nome}: ${f.itens.length}`).join(" · "),
  });
  return principais;
}

// Caminho SVG de uma fatia de rosca (ângulos em radianos, 0 = topo, horário).
export function arco(cx: number, cy: number, rFora: number, rDentro: number, ini: number, fim: number) {
  const pt = (r: number, a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  if (fim - ini >= Math.PI * 2 - 1e-6) {
    // Fatia única: dois semicírculos (um arco de 360° não desenha).
    return `M${cx},${cy - rFora} A${rFora},${rFora} 0 1 1 ${cx},${cy + rFora} A${rFora},${rFora} 0 1 1 ${cx},${cy - rFora} Z `
      + `M${cx},${cy - rDentro} A${rDentro},${rDentro} 0 1 0 ${cx},${cy + rDentro} A${rDentro},${rDentro} 0 1 0 ${cx},${cy - rDentro} Z`;
  }
  const grande = fim - ini > Math.PI ? 1 : 0;
  const [x1, y1] = pt(rFora, ini), [x2, y2] = pt(rFora, fim), [x3, y3] = pt(rDentro, fim), [x4, y4] = pt(rDentro, ini);
  return `M${x1},${y1} A${rFora},${rFora} 0 ${grande} 1 ${x2},${y2} L${x3},${y3} A${rDentro},${rDentro} 0 ${grande} 0 ${x4},${y4} Z`;
}

export function pct(qtd: number, total: number) {
  const p = total ? (qtd / total) * 100 : 0;
  return `${p.toLocaleString("pt-BR", { maximumFractionDigits: p < 10 ? 1 : 0 })}%`;
}
