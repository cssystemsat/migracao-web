import type { Tarefa } from "./tipos";

// Regras puras de status e agrupamento das tarefas (antes em equipe.js:
// resultadoTarefa, statusTarefa, statusQuadroTarefa). "Hoje" é a data de
// São Paulo, para não virar o dia antes da hora no navegador de outro fuso.

export type ChaveStatus = "cancelada" | "concluida" | "atrasada" | "hoje" | "andamento" | "pendente";
export type StatusTarefa = { chave: ChaveStatus; texto: string };

// Tarefa encerrada antes de existir "resultado" conta como concluída.
export function resultadoTarefa(t: Pick<Tarefa, "resultado">) {
  return t.resultado === "cancelada" ? "cancelada" : "concluida";
}

export function hojeSP(agora = new Date()) {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

function diaUTC(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return null;
  const v = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(v) ? null : v;
}

// Dias de hoje até o prazo: positivo = faltam, 0 = hoje, negativo = atraso.
export function diasAtePrazo(dataLimite: string, hoje = hojeSP()) {
  const prazo = diaUTC(dataLimite);
  const h = diaUTC(hoje);
  if (prazo === null || h === null) return null;
  return Math.round((prazo - h) / 86400000);
}

const plural = (n: number) => `${n} dia${n === 1 ? "" : "s"}`;

// Prioridade: cancelada > concluída > atrasada/vence hoje > em andamento > pendente.
export function statusTarefa(t: Tarefa, hoje = hojeSP()): StatusTarefa {
  if (t.concluida) {
    return resultadoTarefa(t) === "cancelada" ? { chave: "cancelada", texto: "Cancelada" } : { chave: "concluida", texto: "Concluída" };
  }
  const dias = diasAtePrazo(t.data_limite, hoje);
  if (dias !== null && dias < 0) return { chave: "atrasada", texto: `Atrasada há ${plural(-dias)}` };
  if (dias === 0) return { chave: "hoje", texto: "Vence hoje" };
  if (t.em_andamento) return { chave: "andamento", texto: "Em andamento" };
  return { chave: "pendente", texto: dias === null ? "Pendente" : `Faltam ${plural(dias)}` };
}

// Coluna do Quadro e filtro da Central: o estado da tarefa, sem olhar o prazo.
export type EstadoTarefa = "pendente" | "andamento" | "concluida" | "cancelada";
export function estadoTarefa(t: Tarefa): EstadoTarefa {
  if (!t.concluida) return t.em_andamento ? "andamento" : "pendente";
  return resultadoTarefa(t);
}

export const ESTADOS: { valor: EstadoTarefa; rotulo: string }[] = [
  { valor: "pendente", rotulo: "Pendente" },
  { valor: "andamento", rotulo: "Em andamento" },
  { valor: "concluida", rotulo: "Concluída" },
  { valor: "cancelada", rotulo: "Cancelada" },
];

// Grupos de urgência das abertas; encerradas vão para o fim.
export type ChaveGrupo = "atrasadas" | "hoje" | "semana" | "depois" | "encerradas";
export const GRUPOS: { chave: ChaveGrupo; titulo: string }[] = [
  { chave: "atrasadas", titulo: "Atrasadas" },
  { chave: "hoje", titulo: "Hoje" },
  { chave: "semana", titulo: "Próximos 7 dias" },
  { chave: "depois", titulo: "Depois" },
  { chave: "encerradas", titulo: "Encerradas" },
];

export function grupoTarefa(t: Tarefa, hoje = hojeSP()): ChaveGrupo {
  if (t.concluida) return "encerradas";
  const dias = diasAtePrazo(t.data_limite, hoje);
  if (dias === null) return "depois";
  if (dias < 0) return "atrasadas";
  if (dias === 0) return "hoje";
  return dias <= 7 ? "semana" : "depois";
}

// Abertas primeiro, por prazo; encerradas depois, mais recentes primeiro.
export function ordenarTarefas(lista: Tarefa[]) {
  return [...lista].sort((a, b) => {
    if (a.concluida !== b.concluida) return a.concluida ? 1 : -1;
    if (a.concluida) return String(b.concluida_em || "").localeCompare(String(a.concluida_em || ""));
    return String(a.data_limite || "").localeCompare(String(b.data_limite || ""));
  });
}

// Grupos não vazios, na ordem de GRUPOS, cada um já ordenado.
export function agruparPorUrgencia(lista: Tarefa[], hoje = hojeSP()) {
  const ordenadas = ordenarTarefas(lista);
  return GRUPOS
    .map((g) => ({ ...g, tarefas: ordenadas.filter((t) => grupoTarefa(t, hoje) === g.chave) }))
    .filter((g) => g.tarefas.length > 0);
}

export function formatarData(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || "";
}
