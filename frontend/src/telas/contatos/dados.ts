// Regras puras da página Contatos (o cálculo de status/prazo é do backend,
// contatos_sql.py; aqui só filtro, texto e semanas do seletor).

export type Status = "hoje" | "verde" | "amarelo" | "vermelho" | "critico";
export type Grupo = "implantacao" | "onboarding" | "ongoing";

export type ItemContato = {
  cliente_id: number;
  idcentral: string;
  cliente: string;
  csm: string;
  implantador: string;
  responsaveis: string[];
  grupo: Grupo;
  ultimo_contato: string | null;
  ultimo_por: string;
  ultima_nota: string;
  ultima_origem: string | null;
  dias: number | null;
  prazo: number;
  status: Status;
  em_dia: boolean;
};

export type LinhaMetrica = {
  responsavel: string;
  carteira: number;
  em_dia: number | null;
  pct_em_dia: number | null;
  contatados_semana: number;
  pct_semana: number | null;
  contatados_mes: number | null;
  pct_mes: number | null;
  meta_atingida: boolean | null;
};

export type Cobertura = {
  grupos: Record<Grupo, { rotulo: string; linhas: LinhaMetrica[]; total: LinhaMetrica }>;
  geral: LinhaMetrica;
  metas: { em_dia: number; semana: number; mes: number };
  semana_inicio: string;
  semana_fim: string;
  semana_atual: string;
  fechada: boolean;
  foto?: boolean;
};

export const GRUPOS: Grupo[] = ["implantacao", "onboarding", "ongoing"];
export const ROTULO_GRUPO: Record<Grupo, string> = {
  implantacao: "Implantação", onboarding: "Onboarding", ongoing: "Ongoing",
};

// "atrasados" = o que precisa de atenção (amarelo pra cima), usado pelo card
// do Dashboard ("ver todos").
export const FILTROS_STATUS: { valor: string; rotulo: string; status: Status[] }[] = [
  { valor: "", rotulo: "Todos", status: [] },
  { valor: "atrasados", rotulo: "Precisam de contato", status: ["amarelo", "vermelho", "critico"] },
  { valor: "critico", rotulo: "Muito atrasado / Nunca", status: ["critico"] },
  { valor: "vermelho", rotulo: "Atrasado", status: ["vermelho"] },
  { valor: "amarelo", rotulo: "Perto do prazo", status: ["amarelo"] },
  { valor: "verde", rotulo: "Em dia", status: ["verde"] },
  { valor: "hoje", rotulo: "Contato hoje", status: ["hoje"] },
];

export type Filtros = { responsavel: string; grupo: string; status: string; busca: string };

function normalizar(texto: string) {
  return (texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function filtrarItens(itens: ItemContato[], f: Filtros) {
  const status = FILTROS_STATUS.find((s) => s.valor === f.status)?.status ?? [];
  const busca = normalizar(f.busca);
  return itens.filter((i) =>
    (!f.responsavel || i.responsaveis.includes(f.responsavel))
    && (!f.grupo || i.grupo === f.grupo)
    && (!status.length || status.includes(i.status))
    && (!busca || normalizar(i.cliente).includes(busca) || normalizar(i.idcentral).includes(busca)));
}

// Mesma ordem do backend: Nunca primeiro, depois maior dias/prazo.
export function ordenarPorAtraso(itens: ItemContato[]) {
  const razao = (i: ItemContato) => (i.dias === null ? Infinity : i.dias / i.prazo);
  return [...itens].sort((a, b) => razao(b) - razao(a) || a.cliente.localeCompare(b.cliente, "pt-BR"));
}

export function textoDias(i: Pick<ItemContato, "dias" | "ultimo_contato">) {
  if (!i.ultimo_contato || i.dias === null) return "Nunca";
  if (i.dias === 0) return "Hoje";
  if (i.dias === 1) return "Ontem";
  return `${i.dias} dias`;
}

export function dataBr(iso: string | null) {
  if (!iso) return "—";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export function pct(valor: number | null | undefined) {
  return valor === null || valor === undefined ? "–" : `${String(valor).replace(".", ",")}%`;
}

// Últimas `quantas` segundas-feiras a partir da semana atual (AAAA-MM-DD).
export function semanasRecentes(semanaAtual: string, quantas = 12) {
  const [a, m, d] = semanaAtual.split("-").map(Number);
  const base = new Date(Date.UTC(a, m - 1, d));
  return Array.from({ length: quantas }, (_, n) => {
    const dia = new Date(base.getTime() - n * 7 * 86400000);
    return dia.toISOString().slice(0, 10);
  });
}

export function rotuloSemana(inicio: string, atual: string) {
  const [a, m, d] = inicio.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m - 1, d + 6)).toISOString().slice(0, 10);
  const texto = `${dataBr(inicio).slice(0, 5)} a ${dataBr(fim).slice(0, 5)}`;
  return inicio === atual ? `${texto} (atual)` : texto;
}
