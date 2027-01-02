// Dados do Dashboard de Implantação (2027-01-02): GET /api/dashboard-implantacao/hoje
// e /resultados (regras no backend, dashboard_implantacao_sql.py). Funções
// puras, testadas em dadosPainelImplantacao.test.ts.

import { diasAtePrazo } from "../../tarefas/status";
import { rotuloResponsabilidade, sufixoPlural } from "./dadosDashboardImplantacao";

export type Situacao = "travado" | "vencido" | "sem_valor" | "no_ritmo";
export type EstadoTrecho = "travado" | "vencido" | "com_valor" | "sem_valor";
export type Trecho = [estado: EstadoTrecho, inicio: number, fim: number];

// O sentido de `dias` muda com a situação: parado (travado), de atraso
// (vencido), além da meta (sem_valor) ou que FALTAM (no_ritmo).
export type Motivo = { causa?: string; responsabilidade?: string; objetivo?: string; prazo?: string; dias: number | null };

// Próxima ação de quem precisa de ação (null no ritmo): a tarefa marcada aberta
// ou, sem ela, o texto do impedimento. `ligada_a` e os ids são da tarefa a criar.
export type ProximaAcao = {
  tarefa: { id: number; titulo: string; responsavel: string; prazo: string } | null;
  texto: string; ligada_a: string; impedimento_id: number | null; objetivo_id: number | null;
};

export type ClienteHoje = {
  // `implantador_id`: só quando o usuário existe e está ativo.
  id: number; idcentral: string; nome: string; implantador: string; implantador_id: string | null;
  proxima_acao: ProximaAcao | null;
  objetivos_feitos: number; objetivos_total: number; dias: number | null;
  situacao: Situacao; motivo: Motivo | null; trechos: Trecho[];
  conclusao_sem_data: boolean; impedimento_sem_data: boolean;
};
export type RespostaHoje = { data: string; meta_dias: number; total: number; clientes: ClienteHoje[] };

export type MesPrimeiroValor = { mes: string; media_dias: number | null; clientes: number; na_meta: number };
export type ObjetivoRanking = {
  nome: string; usados: number; concluidos: number; pct_conclusao: number; atrasados: number; tempo_medio_dias: number | null;
};
export type CausaImpedimento = { causa: string; responsabilidade: string; dias_parados: number; clientes: number };
export type RespostaResultados = {
  dias: number; de: string; ate: string;
  primeiro_valor: {
    meta_dias: number; media_dias: number | null; clientes_na_meta: number; amostra: number; serie: MesPrimeiroValor[];
  };
  implantacoes: { iniciadas: number; concluidas: number; tempo_medio_dias: number | null; ajuste_em_massa: number };
  ranking_objetivos: ObjetivoRanking[];
  causas_impedimento: CausaImpedimento[];
  // Por responsabilidade. Causas no mesmo cliente e dia contam uma vez aqui.
  dias_por_responsavel: Record<string, number>;
};

export const textoDias = (n: number) => `${n} dia${sufixoPlural(n)}`;
export const textoClientes = (n: number) => `${n} cliente${sufixoPlural(n)}`;

// --- Hoje: textos -------------------------------------------------------------
export const SEM_IMPLANTADOR = "Sem implantador";
export const SEM_OBJETIVO = "Nenhum objetivo cadastrado";

export const SITUACOES: Situacao[] = ["travado", "vencido", "sem_valor", "no_ritmo"];
export const rotuloSituacao = (s: Situacao, meta: number) => ({
  travado: "travadas por impedimento", vencido: "com prazo vencido",
  sem_valor: `passaram de ${textoDias(meta)} sem primeiro valor`, no_ritmo: "no ritmo",
})[s];

// Coluna "O que resolver", a partir de `motivo`.
export function oQueResolver(c: ClienteHoje): { titulo: string; sub: string } {
  const m = c.motivo;
  if (c.situacao === "travado") {
    const parado = m?.dias == null ? "sem data de início" : `parado há ${textoDias(m.dias)}`;
    return { titulo: m?.causa || "Impedimento", sub: `${rotuloResponsabilidade(m?.responsabilidade ?? "")}, ${parado}` };
  }
  if (c.situacao === "vencido") return { titulo: m?.objetivo ?? "", sub: `Venceu há ${textoDias(m?.dias ?? 0)}` };
  if (c.situacao === "sem_valor") {
    return { titulo: c.objetivos_total ? "Nenhum objetivo concluído" : SEM_OBJETIVO, sub: `${textoDias(m?.dias ?? 0)} além da meta` };
  }
  if (m) return { titulo: m.objetivo ?? "", sub: m.dias ? `Vence em ${textoDias(m.dias)}` : "Vence hoje" };
  if (!c.objetivos_total) return { titulo: SEM_OBJETIVO, sub: "" };
  return { titulo: "Sem próximo prazo",
    sub: c.objetivos_feitos === c.objetivos_total ? "Todos os objetivos concluídos" : "Objetivos abertos sem prazo" };
}

// Linha de baixo do nome. Sem objetivo, o aviso aparece uma vez só na linha.
export function subCliente(c: ClienteHoje) {
  const objetivos = c.objetivos_total
    ? `${c.objetivos_feitos} de ${c.objetivos_total} objetivo${sufixoPlural(c.objetivos_total)}`
    : oQueResolver(c).titulo === SEM_OBJETIVO ? "0 objetivos" : SEM_OBJETIVO;
  return `${c.implantador || SEM_IMPLANTADOR} · ${objetivos}`;
}

export const textoDiasCliente = (c: ClienteHoje) => (c.dias === null ? "Sem data de entrada" : textoDias(c.dias));

export function descricaoBarra(c: ClienteHoje) {
  const { titulo, sub } = oQueResolver(c);
  return [c.dias === null ? "Sem data de entrada" : `${textoDias(c.dias)} em implantação`, [titulo, sub].filter(Boolean).join(", ")].join(". ");
}

// --- Hoje: próxima ação -----------------------------------------------------------
// "12 de 18 clientes precisam de ação, 5 sem próxima ação definida".
export function textoResumo(clientes: readonly ClienteHoje[]) {
  const precisam = clientes.filter((c) => c.proxima_acao);
  const sem = precisam.filter((c) => !c.proxima_acao!.tarefa && !c.proxima_acao!.texto).length;
  return `${precisam.length} de ${textoClientes(clientes.length)} ${precisam.length === 1 ? "precisa" : "precisam"} de ação`
    + (precisam.length ? `, ${sem} sem próxima ação definida` : "");
}

export function textoPrazo(prazo: string, hoje: string): { texto: string; vencido: boolean } {
  const dias = diasAtePrazo(prazo, hoje);
  const [ano, mes, dia] = prazo.split("-");
  if (dias === null) return { texto: "sem prazo", vencido: false };
  if (dias < 0) return { texto: dias === -1 ? "venceu ontem" : `venceu há ${textoDias(-dias)}`, vencido: true };
  return { texto: dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `${dia}/${mes}${dias > 300 ? `/${ano}` : ""}`, vencido: false };
}

// O título da tarefa vai até 200 letras; o texto do impedimento, até 1000.
export const rascunhoDaAcao = (texto: string) => (texto.length <= 200
  ? { titulo: texto } : { titulo: `${texto.slice(0, 199)}…`, descricao: texto });

// --- Hoje: avisos de cadastro ---------------------------------------------------
export type Aviso = "sem_entrada" | "sem_objetivo" | "sem_implantador" | "impedimento_sem_data";
const AVISOS: { id: Aviso; rotulo: string; vale: (c: ClienteHoje) => boolean }[] = [
  { id: "sem_entrada", rotulo: "sem data de entrada", vale: (c) => c.dias === null },
  { id: "sem_objetivo", rotulo: "sem objetivo cadastrado", vale: (c) => c.objetivos_total === 0 },
  { id: "sem_implantador", rotulo: "sem implantador", vale: (c) => !c.implantador },
  { id: "impedimento_sem_data", rotulo: "com impedimento sem data de início", vale: (c) => c.impedimento_sem_data },
];
export const avisosDoGrupo = (clientes: readonly ClienteHoje[]) =>
  AVISOS.map((a) => ({ id: a.id, rotulo: a.rotulo, qtd: clientes.filter(a.vale).length })).filter((a) => a.qtd > 0);

// --- Hoje: filtro e ordem -------------------------------------------------------
// Valor da opção "Sem implantador": "" já é "Todos".
export const FILTRO_SEM_IMPLANTADOR = "__sem__";
export type FiltroHoje = { implantador: string; situacao: Situacao | null; aviso: Aviso | null };
export const FILTRO_VAZIO: FiltroHoje = { implantador: "", situacao: null, aviso: null };

export const doImplantador = (clientes: readonly ClienteHoje[], implantador: string) =>
  clientes.filter((c) => !implantador || (implantador === FILTRO_SEM_IMPLANTADOR ? !c.implantador : c.implantador === implantador));

export function opcoesImplantador(clientes: readonly ClienteHoje[]) {
  const nomes = [...new Set(clientes.map((c) => c.implantador).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const opcoes = nomes.map((n) => ({ valor: n, rotulo: n }));
  return clientes.some((c) => !c.implantador) ? [...opcoes, { valor: FILTRO_SEM_IMPLANTADOR, rotulo: SEM_IMPLANTADOR }] : opcoes;
}

// Mais dias primeiro; no ritmo, o prazo mais próximo. Sem dias vai para o fim.
function comparar(a: ClienteHoje, b: ClienteHoje) {
  const da = a.motivo?.dias ?? null;
  const db = b.motivo?.dias ?? null;
  if (da !== db) {
    if (da === null) return 1;
    if (db === null) return -1;
    return a.situacao === "no_ritmo" ? da - db : db - da;
  }
  return (b.dias ?? -1) - (a.dias ?? -1) || a.nome.localeCompare(b.nome, "pt-BR");
}

// Um item por situação. `todos` é do implantador escolhido (números e avisos);
// `visiveis` já passou também pela situação e pelo aviso.
export function agrupar(clientes: readonly ClienteHoje[], filtro: FiltroHoje) {
  const base = doImplantador(clientes, filtro.implantador);
  const aviso = AVISOS.find((a) => a.id === filtro.aviso);
  return SITUACOES.map((situacao) => {
    const todos = base.filter((c) => c.situacao === situacao).sort(comparar);
    const mostra = !filtro.situacao || filtro.situacao === situacao;
    return { situacao, todos, visiveis: mostra ? todos.filter((c) => !aviso || aviso.vale(c)) : [] };
  });
}

// --- Hoje: barra ----------------------------------------------------------------
// Escala fixa: do dia 0 ao 90, as duas pontas incluídas (91 dias), em 82% da
// largura. O resto é do bloco do corte e do total escrito.
export const DIAS_ESCALA = 90;
const LARGURA_ESCALA = 82;
const CORTE = { esquerda: 82.8, largura: 3.6 };
const pct = (dias: number) => (dias / (DIAS_ESCALA + 1)) * LARGURA_ESCALA;
// Onde termina o dia `n` (marcas do eixo e linha da meta).
export const fimDoDia = (n: number) => pct(n + 1);

export type Bloco = { estado: EstadoTrecho; esquerda: number; largura: number };

export function blocosDaBarra(trechos: readonly Trecho[], dias: number): { blocos: Bloco[]; corte: Bloco | null; fim: number } {
  const blocos = trechos.filter(([, inicio]) => inicio <= DIAS_ESCALA).map(([estado, inicio, fim]) => ({
    estado, esquerda: pct(inicio), largura: pct(Math.min(fim, DIAS_ESCALA) - inicio + 1),
  }));
  if (dias <= DIAS_ESCALA || !trechos.length) return { blocos, corte: null, fim: fimDoDia(Math.min(dias, DIAS_ESCALA)) };
  return { blocos, corte: { estado: trechos[trechos.length - 1][0], ...CORTE }, fim: CORTE.esquerda + CORTE.largura };
}

// --- Resultados -----------------------------------------------------------------
export type Periodo = 30 | 90 | 365;
export const PERIODOS: { valor: Periodo; rotulo: string }[] = [
  { valor: 30, rotulo: "30 dias" }, { valor: 90, rotulo: "90 dias" }, { valor: 365, rotulo: "12 meses" },
];

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const nomeMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes;

export type PontoMes = MesPrimeiroValor & { rotulo: string; detalhe: string };
// Mês sem dado segue null: a linha interrompe, nunca vira zero.
export const pontosDaSerie = (serie: readonly MesPrimeiroValor[]): PontoMes[] => serie.map((m) => ({
  ...m, rotulo: nomeMes(m.mes),
  detalhe: `${nomeMes(m.mes)} de ${m.mes.slice(0, 4)}: ${m.media_dias === null ? "sem clientes" : `${textoDias(m.media_dias)}, ${m.na_meta} de ${textoClientes(m.clientes)} na meta`}`,
}));
// Embaixo do mês: quantos ficaram na meta.
export const naMetaDoMes = (p: PontoMes): [string, string] =>
  (p.clientes ? [`${p.na_meta} de ${p.clientes}`, `${p.na_meta}/${p.clientes}`] : ["", ""]);

// Meses que o período escolhido alcança (faixa de fundo do gráfico).
export function faixaDoPeriodo(pontos: readonly PontoMes[], de: string, ate: string) {
  const dentro = pontos.filter((p) => p.mes >= de.slice(0, 7) && p.mes <= ate.slice(0, 7));
  return dentro.length ? { de: dentro[0].rotulo, ate: dentro[dentro.length - 1].rotulo } : undefined;
}

export const textoMeta = (media: number, meta: number) => (media <= meta
  ? `Dentro da meta de ${meta}` : `${textoDias(media - meta)} acima da meta de ${meta}`);

export const textoMovimento = (entraram: number, concluiram: number) =>
  `${entraram} ${entraram === 1 ? "entrou" : "entraram"} e ${concluiram} ${concluiram === 1 ? "concluiu" : "concluíram"} nos últimos 90 dias`;

export const textoAjuste = (n: number) => (n === 1
  ? "1 implantação sem data real ficou fora" : `${n} implantações sem data real ficaram fora`);

export type VisaoRanking = "usados" | "demorados" | "atrasados" | "menos_concluidos";
// "Mais demorados" só tem quem já tem tempo médio; "Mais atrasados", quem tem atraso.
export function ordenarRanking(lista: readonly ObjetivoRanking[], visao: VisaoRanking) {
  const porUso = [...lista].sort((a, b) => b.usados - a.usados);
  if (visao === "demorados") return porUso.filter((i) => i.tempo_medio_dias !== null).sort((a, b) => b.tempo_medio_dias! - a.tempo_medio_dias!);
  if (visao === "atrasados") return porUso.filter((i) => i.atrasados > 0).sort((a, b) => b.atrasados - a.atrasados);
  if (visao === "menos_concluidos") return porUso.sort((a, b) => a.pct_conclusao - b.pct_conclusao);
  return porUso;
}

// Cada grupo da lista: oculto (só o título) e com todos os clientes à mostra.
export type GrupoAberto = { oculto: boolean; todos: boolean };
export const gruposIniciais = (): Record<Situacao, GrupoAberto> => ({
  travado: { oculto: false, todos: false }, vencido: { oculto: false, todos: false },
  sem_valor: { oculto: false, todos: false }, no_ritmo: { oculto: true, todos: false },
});

// Filtros, período e grupos ficam guardados enquanto a página está aberta (abrir
// uma Ficha e voltar não perde a seleção).
export const memoria: { filtro: FiltroHoje; periodo: Periodo; grupos: Record<Situacao, GrupoAberto> } = {
  filtro: FILTRO_VAZIO, periodo: 90, grupos: gruposIniciais(),
};
