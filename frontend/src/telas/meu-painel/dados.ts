// Regras puras do Meu painel (a fila vem pronta e ordenada do backend,
// meu_painel_sql.py; aqui só saudação, data, filtros e textos).

export type Nivel = "urgente" | "prioridade" | "pendencia";
export type ItemFila = {
  tipo: "tarefa" | "alerta";
  nivel: Nivel;
  origem: "tarefa" | "flag" | "churn" | "cadastro";
  cliente_id: number | null;
  cliente_nome: string;
  idcentral: string;
  texto: string;
  dias: number;
  rotulo_tempo: string;
  acao_label: string;
  acao_url: string;
  ref_id: number | null;
};

export type Filtro = "todos" | "urgente" | "prioridade" | "pendencia" | "tarefa";
export const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "urgente", rotulo: "Urgentes" },
  { valor: "prioridade", rotulo: "Prioridades" },
  { valor: "pendencia", rotulo: "Pendências" },
  { valor: "tarefa", rotulo: "Tarefas" },
];
export const ROTULO_NIVEL: Record<Nivel, string> = { urgente: "Urgente", prioridade: "Prioridade", pendencia: "Pendência" };
export const LIMITE_FILA = 10;

export function filtrar(itens: ItemFila[], f: Filtro) {
  if (f === "todos") return itens;
  if (f === "tarefa") return itens.filter((i) => i.tipo === "tarefa");
  return itens.filter((i) => i.nivel === f);
}

export function contagens(itens: ItemFila[]): Record<Filtro, number> {
  return Object.fromEntries(FILTROS.map((f) => [f.valor, filtrar(itens, f.valor).length])) as Record<Filtro, number>;
}

// Hora e data no fuso de São Paulo, independente do relógio do navegador.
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
