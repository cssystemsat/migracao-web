// Formatação pura da Visão Geral (mesmas regras do JS antigo de ficha.js,
// urs.js e health.js).
import { dataCurta, formatarNumero } from "../evolucao-ficha/dados";
import type { FatorHealth, Health } from "./tipos";

export const URS_DIAS_SEM_VARIACAO = 7;

export function comSinal(n: number) {
  const v = Number(n) || 0;
  return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${formatarNumero(Math.abs(v))}`;
}

// Dias entre uma data ISO (yyyy-mm-dd) e hoje (meia-noite local).
export function diasDesde(iso: string, hoje = new Date()) {
  const [a, m, d] = String(iso).split("-").map(Number);
  const ref = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((ref - Date.UTC(a, m - 1, d)) / 86400000);
}

// "medido em dd/mm"; com mais de 7 dias, "sem variação desde dd/mm" (antiga).
export function dataMedicao(iso: string, hoje = new Date()) {
  const antiga = diasDesde(iso, hoje) > URS_DIAS_SEM_VARIACAO;
  return { texto: `${antiga ? "sem variação desde" : "medido em"} ${dataCurta(iso)}`, antiga };
}

export function pctPt(n: number, casas = 2) {
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: casas })}%`;
}

export function dataHoraBr(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const data = d.toLocaleDateString("pt-BR");
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${data} às ${hora}`;
}

// NPS: 0-5 detrator, 6-8 neutro, 9-10 promotor (faixas do sistema desde
// 2026-12-16, ver HISTORICO_DECISOES.md).
export function categoriaNps(score: number): "detrator" | "neutro" | "promotor" {
  if (score <= 5) return "detrator";
  if (score <= 8) return "neutro";
  return "promotor";
}

export const PRIORIDADE_CHAMADO: Record<string, string> = {
  Urgente: "urgente", Alta: "alta", Média: "media", Baixa: "baixa",
};

// Health: só o que descontou, do maior para o menor; "sem dados" à parte.
export function descontosHealth(h: Health): FatorHealth[] {
  return h.fatores.filter((f) => !f.sem_dados && f.desconto > 0).sort((a, b) => b.desconto - a.desconto);
}

// Mesmo texto do card antigo: "Nome (motivo)".
export function textoSemDadosHealth(h: Health) {
  const sem = h.fatores.filter((f) => f.sem_dados);
  if (!sem.length) return null;
  return `Sem dados: ${sem.map((f) => `${f.texto.replace(/^[^:]+:\s*/, `${f.nome} (`)})`).join(" · ")}`;
}

export function subtituloHealthCard(h: Health) {
  return h.meta !== null && h.meta !== undefined ? `${h.fase_rotulo} · meta ${h.meta} pts` : h.fase_rotulo;
}

export function rotuloPeriodo(p: number | "tudo") {
  return p === "tudo" ? "Tudo" : `${p} dias`;
}
