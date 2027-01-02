// Regras puras da página Contatos (o cálculo de status/prazo é do backend,
// contatos_sql.py; aqui só filtro, texto e semanas do seletor).

import { SEM_IMPLANTADOR } from "../clientes-crm/dados";

export type Status = "hoje" | "verde" | "amarelo" | "vermelho" | "critico";
export type Canal = "ligacao" | "whatsapp" | "email" | "reuniao";
export type Resultado = "falei" | "sem_resposta";

// Um registro de contato (contatos_sql._contato_para_dict).
export type RegistroContato = {
  id: number; cliente_id: number; data: string; usuario_id: string | null; usuario_nome: string;
  nota: string; origem: string; canal: Canal; resultado: Resultado;
};
export type Grupo = "implantacao" | "onboarding" | "ongoing";

export type ItemContato = {
  cliente_id: number;
  idcentral: string;
  cliente: string;
  csm: string;
  implantador: string;
  // Responsável principal, ou "Sem implantador" / "Sem responsável".
  responsavel: string;
  grupo: Grupo;
  ultimo_contato: string | null;
  ultimo_por: string;
  ultima_nota: string;
  ultima_origem: string | null;
  // Canal do último contato "falei" (o ícone do botão).
  ultimo_canal?: Canal | null;
  dias: number | null;
  prazo: number;
  status: Status;
  em_dia: boolean;
  urgencia?: Urgencia;
  adiamento?: Adiamento | null;
  // Só no estado de um cliente (rotas do cliente): o que é do usuário logado.
  meu_contato_hoje?: RegistroContato | null;
  outros_hoje?: { usuario_nome: string; canal: Canal; resultado: Resultado }[];
};

// Nota de urgência (contatos_sql.urgencia_cliente): fatores só os com dado,
// do que mais pesou ao que menos pesou.
export type FatorUrgencia = {
  chave: string; rotulo: string; texto: string; valor: number; peso: number; contribuicao: number;
};
export type Urgencia = { nota: number; fatores: FatorUrgencia[] };
export type Adiamento = { id: number; ate: string; motivo: string; usuario_nome: string; criado_em: string | null };

export type Ordem = "urgencia" | "tempo";
export type FilaGrupo = "nunca" | "atrasado" | "vencendo";
export type ItemFila = ItemContato & { fila: FilaGrupo; dias_restantes: number | null };

export type MetricasResponsavel = {
  carteira: number; em_dia: number; pct_em_dia: number | null; pct_semana: number | null;
  metas: { em_dia: number; semana: number; mes: number };
};
export type Painel = {
  fila: ItemFila[];
  total_fila: number;
  contatados_hoje: number;
  adiados: number;
  proximo_vencimento: { cliente: string; idcentral: string; dias_restantes: number } | null;
  metricas: MetricasResponsavel;
  hoje: string;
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
  // Foto de quando a implantação contava para o implantador e para o CS.
  regra_antiga?: boolean;
};

// Clientes sem ninguém cobrado: linhas próprias na Cobertura e opções do filtro
// (responsavel_sql.py).
export const SEM_RESPONSAVEL = "Sem responsável";
export const SEM_NINGUEM = [SEM_IMPLANTADOR, SEM_RESPONSAVEL];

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
    (!f.responsavel || i.responsavel === f.responsavel)
    && (!f.grupo || i.grupo === f.grupo)
    && (!status.length || status.includes(i.status))
    && (!busca || normalizar(i.cliente).includes(busca) || normalizar(i.idcentral).includes(busca)));
}

// Mesma ordem do backend (contatos_sql.ordenar). Tempo: Nunca primeiro,
// depois maior dias/prazo. Urgência: maior nota, empate pelo tempo.
function compararTempo(a: ItemContato, b: ItemContato) {
  const razao = (i: ItemContato) => (i.dias === null ? Infinity : i.dias / i.prazo);
  const r = razao(b) - razao(a);
  return (Number.isNaN(r) ? 0 : r) || a.cliente.localeCompare(b.cliente, "pt-BR");
}
export function ordenarPorAtraso<T extends ItemContato>(itens: T[]) {
  return [...itens].sort(compararTempo);
}
export function ordenarItens<T extends ItemContato>(itens: T[], ordem: Ordem) {
  if (ordem === "tempo") return ordenarPorAtraso(itens);
  return [...itens].sort((a, b) => (b.urgencia?.nota ?? 0) - (a.urgencia?.nota ?? 0) || compararTempo(a, b));
}

// Fila do painel no modo Tempo: Nunca → Atrasados → Vencendo, e dentro de
// cada grupo pelo tempo. Adiado nunca entra (o backend já tira; aqui é a
// garantia para a atualização otimista).
const ORDEM_FILA: Record<FilaGrupo, number> = { nunca: 0, atrasado: 1, vencendo: 2 };
export function ordenarFila(itens: ItemFila[], ordem: Ordem) {
  const ativos = itens.filter((i) => !i.adiamento);
  if (ordem === "urgencia") return ordenarItens(ativos, "urgencia");
  return [...ativos].sort((a, b) => ORDEM_FILA[a.fila] - ORDEM_FILA[b.fila] || compararTempo(a, b));
}

// Faixa da nota: >= 70 alta (vermelho), 40–69 média (amarelo), < 40 neutra.
export function faixaUrgencia(nota: number) {
  return nota >= 70 ? "alta" : nota >= 40 ? "media" : "baixa";
}

// "Tempo 40% × 1.0 · URs 30% × 0.75 · Flag 30% × 0.7"
export function contaUrgencia(u: Urgencia | undefined) {
  if (!u || !u.fatores.length) return "Sem fatores com dado";
  return u.fatores.map((f) => `${f.rotulo} ${f.peso}% × ${String(f.valor)}`).join(" · ");
}

// Escolha Urgência | Tempo, compartilhada por painel e página. A página grava
// a ordem da tabela ("campo-sentido", useOrdemLocal) na mesma chave; o painel
// grava "urgencia"/"tempo". Leitura do painel: urgencia/urgencia-* = Urgência;
// tempo/atraso-* = Tempo; outra coluna da página = Urgência (padrão).
export const CHAVE_ORDEM = "contatosOrdem";
export function ordemDoPainel(salvo: string | null): Ordem {
  if (!salvo) return "urgencia";
  return salvo === "tempo" || salvo.startsWith("atraso-") ? "tempo" : "urgencia";
}
export function lerOrdem(): Ordem {
  try { return ordemDoPainel(localStorage.getItem(CHAVE_ORDEM)); } catch { return "urgencia"; }
}
export function gravarOrdem(ordem: Ordem) {
  try { localStorage.setItem(CHAVE_ORDEM, ordem); } catch { /* sem storage */ }
}

// Ordem da tabela da página. "atraso" (switch Tempo) é uma ordem sem coluna:
// dias ÷ prazo, Nunca primeiro, desempate por nome — a mesma do backend.
export type CampoOrdemTabela = "cliente" | "urgencia" | "responsavel" | "grupo" | "ultimo" | "dias" | "prazo" | "atraso";
export const CAMPOS_ORDEM_TABELA: CampoOrdemTabela[] = ["cliente", "urgencia", "responsavel", "grupo", "ultimo", "dias", "prazo", "atraso"];
export type OrdemTabelaContatos = { campo: CampoOrdemTabela; sentido: "asc" | "desc" };
export const ORDEM_URGENCIA: OrdemTabelaContatos = { campo: "urgencia", sentido: "desc" };
export const ORDEM_ATRASO: OrdemTabelaContatos = { campo: "atraso", sentido: "desc" };
export function ordemTabelaDoLegado(salvo: string): OrdemTabelaContatos | null {
  if (salvo === "urgencia") return ORDEM_URGENCIA;
  if (salvo === "tempo") return ORDEM_ATRASO;
  return null;
}
// Switch da página: Urgência/Tempo marcado conforme a ordem (outra coluna = nenhum).
export function modoDaOrdem(o: OrdemTabelaContatos): Ordem | null {
  return o.campo === "urgencia" ? "urgencia" : o.campo === "atraso" ? "tempo" : null;
}
// Sem coluna "atraso", a Tabela não acha o valor e usa só o desempate:
// o próprio critério do atraso (dias ÷ prazo, depois nome).
export const desempateContatos = (a: ItemContato, b: ItemContato) => compararTempo(a, b);

// Data local + n dias, AAAA-MM-DD (sem fuso: hojeIso vem do servidor).
export function somarDias(hojeIso: string, n: number) {
  const [a, m, d] = hojeIso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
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
