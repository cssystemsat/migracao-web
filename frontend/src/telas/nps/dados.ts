// Regras puras da tela CRM → NPS (sem React), testadas em dados.test.ts.
// Mesmas regras da tela antiga (static/js/crm.js, seção NPS, até 2026-12-16).

import { emImplantacao as clienteEmImplantacao, responsavelExibido, SEM_IMPLANTADOR } from "../clientes-crm/dados";

export type Dias = 30 | 90 | 365;
export type Categoria = "detratores" | "passivos" | "promotores";
export type FiltroCartao = "nps" | Categoria;

export type ClienteNps = {
  nome: string;
  idcentral: string;
  csm: string;
  implantador: string;
  tem_implantacao: boolean | null;
  implantado: boolean | null;
  estagio?: string;
};

export type Avaliacao = {
  wootric_id: string | number;
  score: number;
  texto: string;
  email: string;
  idcentral: string;
  criado_em: string | null;
  cliente: ClienteNps | null;
  anterior: { score: number; criado_em: string } | null;
};

export type Metricas = {
  total: number;
  nps: number | null;
  detratores: number;
  passivos: number;
  promotores: number;
  pct_detratores: number;
  pct_passivos: number;
  pct_promotores: number;
};

export const PERIODOS: Record<Dias, { botao: string; titulo: string; anterior: string }> = {
  30: { botao: "Último mês", titulo: "do último mês", anterior: "ao mês anterior" },
  90: { botao: "Últimos 3 meses", titulo: "dos últimos 3 meses", anterior: "aos 3 meses anteriores" },
  365: { botao: "Último ano", titulo: "do último ano", anterior: "ao ano anterior" },
};

// Faixas do sistema desde 2026-12-16: 0-5 detrator, 6-8 passivo, 9-10
// promotor (iguais no servidor, wootric_sql._metricas_nps, e na Ficha).
export function categoria(score: number): Categoria {
  return score <= 5 ? "detratores" : score <= 8 ? "passivos" : "promotores";
}

export function classeNota(score: number) {
  if (score <= 5) return "nps-nota-detrator";
  if (score <= 8) return "nps-nota-passivo";
  return "";
}

// Responsável principal do cliente (clientes-crm/dados.ts); null = avaliação
// sem cliente cadastrado.
export function emImplantacao(c: ClienteNps | null) {
  return !!c && clienteEmImplantacao(c);
}

export function responsavel(c: ClienteNps | null) {
  return c ? responsavelExibido(c) : "";
}

// "Implantador: Caio" | "CSM: Bia" | "Sem implantador".
export function linhaResponsavel(nome: string, implantacao: boolean, rotuloCs = "CSM") {
  if (nome === SEM_IMPLANTADOR) return nome;
  return `${implantacao ? "Implantador" : rotuloCs}: ${nome || "Não informado"}`;
}

export function formatarNumero(valor: number, casas = 1) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas });
}

function normalizar(t: string | null | undefined) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Filtro por responsável e busca (cliente, IdCentral, e-mail, comentário).
export function filtrar(avaliacoes: Avaliacao[], responsavelFiltro: string, busca: string) {
  const termo = normalizar(busca.trim());
  return avaliacoes.filter((a) => {
    if (responsavelFiltro && responsavel(a.cliente) !== responsavelFiltro) return false;
    if (!termo) return true;
    return normalizar([a.cliente?.nome, a.idcentral, a.email, a.texto].join(" ")).includes(termo);
  });
}

// Cartões recalculados sobre a lista filtrada (sem período anterior: a
// variação que vem do servidor é sem filtro, então não se aplica).
export function metricas(avaliacoes: Avaliacao[]): Metricas {
  const total = avaliacoes.length;
  const conta = (cat: Categoria) => avaliacoes.filter((a) => categoria(a.score) === cat).length;
  const detratores = conta("detratores");
  const passivos = conta("passivos");
  const promotores = conta("promotores");
  const pct = (n: number) => (total ? (n * 100) / total : 0);
  return {
    total, detratores, passivos, promotores,
    pct_detratores: pct(detratores), pct_passivos: pct(passivos), pct_promotores: pct(promotores),
    nps: total ? Math.round(pct(promotores) - pct(detratores)) : null,
  };
}

// Variação de um cartão. `melhorSeSobe`: true (NPS/promotores), false
// (detratores), null (passivos, neutro). Null = sem variação para mostrar.
export type Variacao = { texto: string; classe: "nps-variacao-boa" | "nps-variacao-ruim" | "nps-variacao-neutra" };

export function variacao(delta: number | null, sufixo: string, melhorSeSobe: boolean | null): Variacao | null {
  if (delta === null || Number.isNaN(delta)) return null;
  const arredondado = Math.round(delta * 10) / 10;
  if (arredondado === 0) return { texto: `= 0${sufixo}`, classe: "nps-variacao-neutra" };
  const sobe = arredondado > 0;
  const texto = `${sobe ? "↗ +" : "↘ "}${formatarNumero(arredondado)}${sufixo}`;
  if (melhorSeSobe === null) return { texto, classe: "nps-variacao-neutra" };
  return { texto, classe: sobe === melhorSeSobe ? "nps-variacao-boa" : "nps-variacao-ruim" };
}

export function textoMeta(a: Avaliacao) {
  const partes = [`ID central: ${a.idcentral}`];
  if (a.email) partes.push(a.email);
  const resp = responsavel(a.cliente);
  if (a.cliente && resp) partes.push(linhaResponsavel(resp, emImplantacao(a.cliente), "CS"));
  if (a.criado_em) {
    partes.push(`Recebida em ${new Date(a.criado_em).toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    })}`);
  }
  return partes.join(" · ");
}

// Linha "avaliação anterior deste usuário" (só quando há e-mail).
export function textoAnterior(a: Avaliacao) {
  if (!a.email) return null;
  if (!a.anterior) return "Primeira avaliação identificada para este usuário.";
  const data = new Date(a.anterior.criado_em).toLocaleDateString("pt-BR");
  const diff = a.score - a.anterior.score;
  const desc = diff === 0 ? "mesma nota" : `${diff > 0 ? "+" : ""}${diff} ponto${Math.abs(diff) === 1 ? "" : "s"}`;
  return `Avaliação anterior deste usuário: ${a.anterior.score}/10 em ${data} (${desc}).`;
}

export function opcoesResponsavel(avaliacoes: Avaliacao[], nomesExtras: string[]) {
  const valores = [...avaliacoes.map((a) => responsavel(a.cliente)), ...nomesExtras].filter(Boolean);
  return [...new Set(valores)].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

// --- Aba Dashboard (2026-12-16) ---

export const META_NPS = 70;

export type MesNps = Metricas & { mes: string }; // "AAAA-MM"
export type NuncaAvaliou = {
  nome: string; idcentral: string; codigo: string; responsavel: string; em_implantacao: boolean; estagio: string;
};

export type GrupoCliente = {
  chave: string;
  nome: string;
  idcentral: string | null; // do cliente cadastrado (abre a Ficha); null = não identificado
  codigo: string;
  responsavel: string;
  emImplantacao: boolean;
  qtd: number;
  media: number;
  nps: number | null;
  avaliacoes: Avaliacao[]; // na ordem recebida (mais recentes primeiro)
};

// Avaliações do período agrupadas por cliente. Sem cliente cadastrado, o
// grupo é o ID central que veio da Wootric ("Cliente não identificado").
export function agruparPorCliente(avaliacoes: Avaliacao[]): GrupoCliente[] {
  const grupos = new Map<string, { a: Avaliacao; notas: Avaliacao[] }>();
  for (const a of avaliacoes) {
    const chave = a.cliente ? `c:${a.cliente.idcentral}` : `w:${a.idcentral}`;
    const g = grupos.get(chave);
    if (g) g.notas.push(a);
    else grupos.set(chave, { a, notas: [a] });
  }
  return [...grupos.entries()].map(([chave, { a, notas }]) => ({
    chave,
    nome: a.cliente ? a.cliente.nome : "Cliente não identificado",
    idcentral: a.cliente ? a.cliente.idcentral : null,
    codigo: a.idcentral,
    responsavel: responsavel(a.cliente),
    emImplantacao: emImplantacao(a.cliente),
    qtd: notas.length,
    media: notas.reduce((s, n) => s + n.score, 0) / notas.length,
    nps: metricas(notas).nps,
    avaliacoes: notas,
  }));
}

const porNome = (x: GrupoCliente, y: GrupoCliente) => x.nome.localeCompare(y.nome, "pt-BR");

export function maisAvaliam(grupos: GrupoCliente[]) {
  return [...grupos].sort((x, y) => y.qtd - x.qtd || porNome(x, y));
}

// Menor média primeiro; empate: quem avaliou mais vem antes (pesa mais).
export function menoresMedias(grupos: GrupoCliente[]) {
  return [...grupos].sort((x, y) => x.media - y.media || y.qtd - x.qtd || porNome(x, y));
}

export function filtrarNuncaAvaliaram(lista: NuncaAvaliou[], responsavelFiltro: string, busca: string) {
  const termo = normalizar(busca.trim());
  return lista.filter((c) => {
    if (responsavelFiltro && c.responsavel !== responsavelFiltro) return false;
    return !termo || normalizar([c.nome, c.codigo, c.idcentral].join(" ")).includes(termo);
  });
}

const FASES: Record<string, string> = { onboarding: "Onboarding", ongoing: "Ongoing" };
export function faseNuncaAvaliou(c: NuncaAvaliou) {
  return c.em_implantacao ? "Implantação" : (FASES[c.estagio] || c.estagio || "—");
}

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function rotuloMes(mes: string) {
  const [ano, m] = mes.split("-");
  return `${MESES_CURTOS[Number(m) - 1]} de ${ano.slice(2)}`;
}
