// Tipos e regras puras da tela App Personalizado (kanban de apps). Sem React
// aqui, pra testar direto (dados.test.ts). Regras do servidor em
// app_personalizado_sql.py.

export type Plataforma = "ios" | "android" | null;

export type Card = {
  id: number;
  grupo_id: number;
  cliente_id: number | null;
  idcentral: string | null;
  cliente_cadastro: string | null;
  empresa: string;
  csm: string;
  comercial: string;
  start_date: string | null;
  stage: string;
  plataforma: Plataforma;
  prioridade: number;
  motivo_recusa: string;
  comentario: string;
  chave_virada: boolean;
  chave_virada_em: string | null;
  publicado: boolean;
  publicado_em: string | null;
  url_loja: string;
  recusado_loja: boolean;
  entregue_em: string | null;
  etapa_desde: string | null;
  criado_em: string | null;
  atualizado_em: string | null;
};

export type Dados = {
  grupo_id: number;
  nome_app: boolean;
  logomarca: boolean;
  descricao_curta: boolean;
  descricao_longa: boolean;
  site_online: boolean;
  politica_privacidade: boolean;
  loja_propria: boolean;
  nome_app_loja: string;
  qual_loja: string;
  concluidos: number;
  total: number;
  faltando: string[];
};

export type Etapa = { codigo: string; rotulo: string };

export type Movimento = {
  plataforma: Plataforma; de: string | null; para: string; de_rotulo: string; para_rotulo: string;
  usuario: string; quando: string | null;
};

export type ClienteCadastro = { id: number; nome: string; idcentral: string; csm: string; comercial: string };

export type Filtros = { busca: string; comercial: string };

export const ETAPA_FORMULARIO = "formulario";
export const ETAPA_PRIORIDADE = "em_desenvolvimento";
export const ETAPA_RECUSADO = "recusado_loja";
export const ETAPA_ENTREGUE = "app_entregue";

// Itens do checklist "Dados" que contam no "x/6" (mesma ordem do servidor).
export const CHECKLIST: { campo: keyof Dados; rotulo: string }[] = [
  { campo: "nome_app", rotulo: "Nome do aplicativo" },
  { campo: "logomarca", rotulo: "Logomarca" },
  { campo: "descricao_curta", rotulo: "Descrição curta" },
  { campo: "descricao_longa", rotulo: "Descrição longa" },
  { campo: "site_online", rotulo: "Site online" },
  { campo: "politica_privacidade", rotulo: "Política de privacidade" },
];

const UM_DIA = 86_400_000;

function meiaNoite(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// "2026-02-27T00:00:00" -> Date local (sem fuso: é horário de Brasília).
export function lerData(iso: string | null): Date | null {
  if (!iso) return null;
  const [data, hora = "00:00:00"] = iso.split("T");
  const [a, m, d] = data.split("-").map(Number);
  const [h, mi, s] = hora.split(":").map(Number);
  if (!a || !m || !d) return null;
  return new Date(a, m - 1, d, h || 0, mi || 0, s || 0);
}

export function diasDesde(iso: string | null, hoje = new Date()): number | null {
  const data = lerData(iso);
  if (!data) return null;
  return Math.max(0, Math.round((meiaNoite(hoje) - meiaNoite(data)) / UM_DIA));
}

export function dataBr(iso: string | null): string {
  const data = lerData(iso);
  if (!data) return "—";
  return data.toLocaleDateString("pt-BR");
}

export function dataHoraBr(iso: string | null): string {
  const data = lerData(iso);
  if (!data) return "—";
  return `${data.toLocaleDateString("pt-BR")} ${data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

export function rotuloPlataforma(p: Plataforma): string {
  return p === "ios" ? "iOS" : p === "android" ? "Android" : "";
}

export function tituloCard(card: Card): string {
  const p = rotuloPlataforma(card.plataforma);
  return p ? `${card.empresa} — ${p}` : card.empresa;
}

function semAcento(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function filtrar(cards: Card[], filtros: Filtros): Card[] {
  const busca = semAcento(filtros.busca.trim());
  return cards.filter((c) => {
    if (filtros.comercial && c.comercial !== filtros.comercial) return false;
    if (!busca) return true;
    return [c.empresa, c.cliente_cadastro || "", c.idcentral || "", c.csm].some((t) => semAcento(t).includes(busca));
  });
}

// Ordem dentro da coluna: em Em desenvolvimento, quem tem prioridade vem
// antes (1, 2, 3…); nas outras, mais antigos no kanban primeiro. iOS antes
// de Android do mesmo cliente.
export function ordenarColuna(cards: Card[], etapa: string): Card[] {
  const peso = (c: Card) => (etapa === ETAPA_PRIORIDADE && c.prioridade ? c.prioridade : 10_000);
  return [...cards].sort((a, b) =>
    peso(a) - peso(b)
    || (a.start_date || "").localeCompare(b.start_date || "")
    || a.empresa.localeCompare(b.empresa, "pt-BR")
    || (a.plataforma || "").localeCompare(b.plataforma || "") * -1);
}

export function porEtapa(cards: Card[], etapas: Etapa[]): Record<string, Card[]> {
  const mapa: Record<string, Card[]> = Object.fromEntries(etapas.map((e) => [e.codigo, [] as Card[]]));
  for (const c of cards) (mapa[c.stage] ||= []).push(c);
  for (const e of etapas) mapa[e.codigo] = ordenarColuna(mapa[e.codigo], e.codigo);
  return mapa;
}

// Prioridade é por cliente: N = clientes (grupos) em Em desenvolvimento.
export function clientesEmDesenvolvimento(cards: Card[]): number {
  return new Set(cards.filter((c) => c.stage === ETAPA_PRIORIDADE).map((c) => c.grupo_id)).size;
}

export function semChaveVirada(cards: Card[]): Card[] {
  return cards.filter((c) => c.stage === ETAPA_ENTREGUE && !c.chave_virada);
}

// Um representante por cliente (grupo), na ordem em que aparecem.
function porCliente(cards: Card[]): Card[][] {
  const grupos = new Map<number, Card[]>();
  for (const c of cards) {
    if (!grupos.has(c.grupo_id)) grupos.set(c.grupo_id, []);
    grupos.get(c.grupo_id)!.push(c);
  }
  return [...grupos.values()];
}

export type Pendencia = { grupo_id: number; empresa: string; etapas: string[]; faltando: string[] };

// "Gerar pendências": o que falta no checklist de Dados de cada cliente que
// ainda não está com todos os apps entregues.
export function pendencias(cards: Card[], dados: Record<string, Dados>, etapas: Etapa[]): Pendencia[] {
  const rotulo = Object.fromEntries(etapas.map((e) => [e.codigo, e.rotulo]));
  return porCliente(cards)
    .filter((grupo) => grupo.some((c) => c.stage !== ETAPA_ENTREGUE))
    .map((grupo) => ({
      grupo_id: grupo[0].grupo_id,
      empresa: grupo[0].empresa,
      etapas: [...new Set(grupo.map((c) => rotulo[c.stage] || c.stage))],
      faltando: dados[String(grupo[0].grupo_id)]?.faltando ?? CHECKLIST.map((i) => i.rotulo),
    }))
    .filter((p) => p.faltando.length > 0)
    .sort((a, b) => a.empresa.localeCompare(b.empresa, "pt-BR"));
}

export function textoPendencias(lista: Pendencia[]): string {
  if (!lista.length) return "Nenhuma pendência: todos os clientes em andamento estão com os Dados completos.";
  return lista.map((p) => `${p.empresa} (${p.etapas.join(", ")})\n${p.faltando.map((f) => `- ${f}`).join("\n")}`)
    .join("\n\n");
}

export type Relatorio = {
  totalApps: number;
  totalClientes: number;
  porEtapa: { etapa: Etapa; apps: number; clientes: number }[];
  ultimosPublicados: Card[];
  semVirada: Card[];
};

// "Relatório": todos os apps por etapa, os 5 últimos publicados (pela data de
// publicação registrada no banco) e os entregues sem chave virada.
export function relatorio(cards: Card[], etapas: Etapa[]): Relatorio {
  return {
    totalApps: cards.length,
    totalClientes: new Set(cards.map((c) => c.grupo_id)).size,
    porEtapa: etapas.map((etapa) => {
      const da = cards.filter((c) => c.stage === etapa.codigo);
      return { etapa, apps: da.length, clientes: new Set(da.map((c) => c.grupo_id)).size };
    }),
    ultimosPublicados: cards
      .filter((c) => c.publicado && c.publicado_em)
      .sort((a, b) => (b.publicado_em || "").localeCompare(a.publicado_em || ""))
      .slice(0, 5),
    semVirada: [...semChaveVirada(cards)].sort((a, b) => a.empresa.localeCompare(b.empresa, "pt-BR")),
  };
}
