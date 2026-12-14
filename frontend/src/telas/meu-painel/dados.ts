// Regras puras do Meu painel. A carteira vem calculada do backend
// (GET /api/meu-painel/carteira, meu_painel_sql.carteira); aqui só saudação,
// data, selos, filtros, busca e ordem.

import type { ItemContato, Ordem } from "../contatos/dados";

export type ResumoTarefas = {
  abertas: number;
  atrasadas: number;
  atraso_dias: number;
  vencem_hoje: number;
  urgentes?: number; // urgentes atrasadas ou que vencem hoje
  proxima: string | null;
};

export type LinhaCarteira = {
  cliente_id: number;
  cliente: string;
  idcentral: string;
  grupo: string;
  papeis: ("csm" | "implantador")[];
  cancelado: boolean;
  tarefas: ResumoTarefas;
  flag: { id: number; nivel: "yellow" | "red" | "black"; dias: number } | null;
  contato: ItemContato | null;
  contato_vencido: boolean;
  churn_pendente: string;
  urs_pct: number | null;
  health: { score: number; cor: "verde" | "ambar" | "vermelho" } | null;
  urgencia: number;
  // Pelo menos uma exceção (meu_painel_sql.precisa_atencao).
  atencao: boolean;
};

export type Contadores = {
  tarefas_hoje: number;
  tarefas_atrasadas: number;
  flags: number;
  sem_contato: number;
  pendencias: number;
  contato_em_dia_pct: number | null;
  health_medio: { score: number; cor: "verde" | "ambar" | "vermelho" } | null;
  health_vermelho: number;
  health_faixas?: { verde: number; ambar: number; vermelho: number };
  queda_urs: number;
};

export type Carteira = {
  clientes: LinhaCarteira[];
  contadores: Contadores;
  hoje: string;
  primeiro_nome?: string;
};

// --- Selos (só exceções: tarefa atrasada, tarefa hoje, flag, churn) -------
// Contato, Health e URs são colunas, não selos.
export type Gravidade = "vermelho" | "amarelo" | "preto" | "neutro";
export type Selo = { chave: string; texto: string; gravidade: Gravidade };

const NIVEL_FLAG: Record<string, string> = { yellow: "amarela", red: "vermelha", black: "preta" };
const GRAVIDADE_FLAG: Record<string, Gravidade> = { yellow: "amarelo", red: "vermelho", black: "preto" };

export function selos(l: LinhaCarteira): Selo[] {
  const s: Selo[] = [];
  const t = l.tarefas;
  // Tarefa urgente atrasada ou de hoje: um selo "tarefa urgente" no lugar
  // de "tarefa atrasada/hoje" (2026-12-14).
  if (t.urgentes) {
    s.push({ chave: "urgente", gravidade: "vermelho", texto: t.urgentes > 1 ? `${t.urgentes} tarefas urgentes` : "tarefa urgente" });
  } else if (t.atrasadas) {
    s.push({ chave: "atrasada", gravidade: "vermelho",
      texto: t.atrasadas > 1 ? `${t.atrasadas} tarefas atrasadas · ${t.atraso_dias}d` : `tarefa atrasada ${t.atraso_dias}d` });
  }
  if (t.vencem_hoje && !t.urgentes) s.push({ chave: "hoje", gravidade: "amarelo", texto: t.vencem_hoje > 1 ? `${t.vencem_hoje} tarefas hoje` : "tarefa hoje" });
  if (l.flag) s.push({ chave: "flag", gravidade: GRAVIDADE_FLAG[l.flag.nivel] ?? "vermelho", texto: `flag ${NIVEL_FLAG[l.flag.nivel] ?? ""} ${l.flag.dias}d` });
  if (l.churn_pendente) s.push({ chave: "churn", gravidade: "amarelo", texto: `churn sem ${l.churn_pendente.replace(" e ", "/")}` });
  return s;
}

// --- Colunas ----------------------------------------------------------------
export type Tom = "vermelho" | "ambar" | "neutro" | "verde" | "cinza";

const ddmm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

// Último contato: vermelho se passou do prazo; âmbar se faltam <= 2 dias ou
// se nunca houve; neutro em dia; adiado = cinza "adiado até dd/mm".
export function colunaContato(c: ItemContato | null): { texto: string; tom: Tom } {
  if (!c) return { texto: "—", tom: "cinza" };
  if (c.adiamento) return { texto: `adiado até ${ddmm(c.adiamento.ate)}`, tom: "cinza" };
  if (c.dias === null) return { texto: "nunca", tom: "ambar" };
  const texto = c.dias === 0 ? "hoje" : `há ${c.dias}d`;
  if (c.dias > c.prazo) return { texto, tom: "vermelho" };
  if (c.prazo - c.dias <= 2) return { texto, tom: "ambar" };
  return { texto, tom: "neutro" };
}

// URs 30d: queda >= 20% vermelho; queda menor âmbar; estável neutro; alta verde.
export const QUEDA_URS_MINIMA = 5;
export function colunaUrs(pct: number | null): { texto: string; tom: Tom } {
  if (pct === null) return { texto: "sem medição", tom: "cinza" };
  const v = Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  if (pct === 0) return { texto: "0%", tom: "neutro" };
  const texto = `${pct < 0 ? "−" : "+"}${v}%`;
  if (pct <= -20) return { texto, tom: "vermelho" };
  if (pct < 0) return { texto, tom: "ambar" };
  return { texto, tom: "verde" };
}

// Ordenação das colunas (null = sem dado, sempre no fim).
export const valorContato = (l: LinhaCarteira) => (!l.contato ? null : l.contato.dias === null ? 1e9 : l.contato.dias);

export const ROTULO_FASE: Record<string, string> = { implantacao: "Implantação", onboarding: "Onboarding", ongoing: "Ongoing" };
export function faseEPapel(l: LinhaCarteira) {
  if (l.cancelado) return "Cancelado";
  const papel = l.papeis.includes("csm") && l.papeis.includes("implantador") ? "CSM e implantador"
    : l.papeis.includes("implantador") ? "implantador" : "CSM";
  return `${ROTULO_FASE[l.grupo] ?? l.grupo} · ${papel}`;
}

// --- Faixa de indicadores = filtros da tabela ------------------------------
export type Filtro = "tarefas" | "flags" | "contato" | "health" | "urs" | "pendencias";

export function passaFiltro(l: LinhaCarteira, f: Filtro | null) {
  if (!f) return true;
  if (f === "tarefas") return l.tarefas.atrasadas > 0 || l.tarefas.vencem_hoje > 0;
  if (f === "flags") return !!l.flag;
  if (f === "contato") return l.contato_vencido;
  if (f === "health") return l.health?.cor === "vermelho";
  if (f === "urs") return l.urs_pct !== null && -l.urs_pct >= QUEDA_URS_MINIMA;
  return !!l.churn_pendente;
}

// Pede atenção por algo que não é tarefa (contato vencido, flag, health,
// URs, pendência de churn): as mesmas regras dos filtros da faixa, sem o de
// tarefas. Usado no "Também pedem atenção" da Semana (2026-12-14).
const FILTROS_SEM_TAREFA: Filtro[] = ["flags", "contato", "health", "urs", "pendencias"];
export function atencaoForaDeTarefa(l: LinhaCarteira) {
  return l.atencao && FILTROS_SEM_TAREFA.some((f) => passaFiltro(l, f));
}

export const normalizar =(s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// "Precisa de atenção" (padrão, no máximo 10) ou a carteira completa.
export type Visao = "atencao" | "completa";
export const LIMITE_ATENCAO = 10;
export const CHAVE_VISAO = "meuPainel.visao";
export function lerVisao(): Visao {
  try { return localStorage.getItem(CHAVE_VISAO) === "completa" ? "completa" : "atencao"; } catch { return "atencao"; }
}
export function gravarVisao(v: Visao) {
  try { localStorage.setItem(CHAVE_VISAO, v); } catch { /* sem storage */ }
}

// --- Ordem ------------------------------------------------------------------
// Tempo = mesma ordem dos contatos (nunca contatado primeiro, depois maior
// dias/prazo). Urgência = maior nota; empate pelo tempo. Nos dois, quem não
// precisa de atenção fica no fim (só aparece na carteira completa).
function razao(l: LinhaCarteira) {
  if (!l.contato) return -1;
  return l.contato.dias === null ? Infinity : l.contato.dias / l.contato.prazo;
}
function compararTempo(a: LinhaCarteira, b: LinhaCarteira) {
  const ra = razao(a), rb = razao(b);
  const r = ra === rb ? 0 : rb > ra ? 1 : -1;
  return r || a.cliente.localeCompare(b.cliente, "pt-BR");
}
export function compararCarteira(ordem: Ordem) {
  return (a: LinhaCarteira, b: LinhaCarteira) => {
    const fim = Number(!a.atencao) - Number(!b.atencao);
    if (fim) return fim;
    if (ordem === "urgencia" && b.urgencia !== a.urgencia) return b.urgencia - a.urgencia;
    return compararTempo(a, b);
  };
}
export function ordenarCarteira(linhas: LinhaCarteira[], ordem: Ordem) {
  return [...linhas].sort(compararCarteira(ordem));
}

export const CHAVE_ORDEM = "meuPainel.ordem";
export function lerOrdem(): Ordem {
  try { return localStorage.getItem(CHAVE_ORDEM) === "tempo" ? "tempo" : "urgencia"; } catch { return "urgencia"; }
}
export function gravarOrdem(o: Ordem) {
  try { localStorage.setItem(CHAVE_ORDEM, o); } catch { /* sem storage */ }
}

// --- Saudação e data (fuso de São Paulo) -----------------------------------
function partesSP(agora: Date) {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23", weekday: "long", day: "numeric", month: "long",
  }).formatToParts(agora);
  const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value || "";
  return { hora: Number(p("hour")), semana: p("weekday"), dia: p("day"), mes: p("month") };
}

export function saudacao(agora: Date) {
  const { hora } = partesSP(agora);
  return hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
}

// "Terça-feira, 8 de dezembro"
export function dataPorExtenso(agora: Date) {
  const { semana, dia, mes } = partesSP(agora);
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${dia} de ${mes}`;
}
