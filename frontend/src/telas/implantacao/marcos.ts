// Regras dos marcos (Marco 1 a 5) para as telas React do grupo Onboarding:
// Controle de Marcos e Dashboard de Onboarding. Funções puras, testadas em
// marcos.test.ts. São espelho do JS antigo, que a Ficha continua usando
// (static/js/implantacao.js: clienteAtrasadoNoMarco, clienteParado,
// motivoAtrasoAtual, MOTIVOS_ATRASO; static/js/nucleo.js: diasDesdeEntrada,
// diasSemAtividade, clienteCancelado, clienteUsaMarcos): mudar um = mudar o outro.
// Ids, prazos e nomes dos marcos vêm do backend (marcos_implantacao.py,
// window.IMPLANTACAO_MARCOS_REGRAS no index.html).

import { responsavelExibido, type ClienteCrm } from "../clientes-crm/dados";

export { responsavelExibido };

export type Marco = "marco-1" | "marco-2" | "marco-3" | "marco-4" | "marco-5";
export type Etapa = Marco | "concluido";

export type RegrasMarcos = {
  marcos: Marco[];
  prazos: Record<Marco, number>;
  info: Record<Marco, { nome: string; dono: string; inicio: number }>;
};

declare global {
  interface Window {
    IMPLANTACAO_MARCOS_REGRAS?: RegrasMarcos;
  }
}

// Só para quando a página não injetou as regras (testes). Mesmos valores de
// marcos_implantacao.py.
const REGRAS_PADRAO: RegrasMarcos = {
  marcos: ["marco-1", "marco-2", "marco-3", "marco-4", "marco-5"],
  prazos: { "marco-1": 7, "marco-2": 21, "marco-3": 60, "marco-4": 120, "marco-5": 180 },
  info: {
    "marco-1": { nome: "Setup e Ativação Rápida", dono: "Implantação", inicio: 1 },
    "marco-2": { nome: "Quick Win e Primeiro Valor Percebido", dono: "Implantação", inicio: 8 },
    "marco-3": { nome: "Adoção e Expansão Inicial", dono: "Implantação", inicio: 22 },
    "marco-4": { nome: "Consolidação e Otimização", dono: "Onboarding", inicio: 61 },
    "marco-5": { nome: "Maturação e Advocacia", dono: "Onboarding", inicio: 121 },
  },
};

export const regrasMarcos = (): RegrasMarcos => window.IMPLANTACAO_MARCOS_REGRAS ?? REGRAS_PADRAO;

// Colunas oficiais do Kanban (IMPLANTACAO_ETAPA_LABELS do implantacao.js).
export const ETAPA_ROTULO: Record<Etapa, string> = {
  "marco-1": "Marco 1 (7 dias)",
  "marco-2": "Marco 2 (21 dias)",
  "marco-3": "Marco 3 (60 dias)",
  "marco-4": "Marco 4 (120 dias)",
  "marco-5": "Marco 5 (180 dias)",
  // Fim dos marcos = fim do onboarding, não da implantação (essa é o switch
  // "Implantado"). A passagem para Ongoing é manual.
  concluido: "Marcos concluídos",
};
export const ETAPAS_ORDEM: Etapa[] = ["marco-1", "marco-2", "marco-3", "marco-4", "marco-5", "concluido"];

// "Marco 1 (7 dias)" -> "Marco 1" (nomeCurtoEtapaImplantacao do ficha.js).
export const nomeCurtoEtapa = (etapa?: string | null) =>
  (ETAPA_ROTULO[etapa as Etapa] || etapa || "").replace(/\s*\([^)]*\)\s*$/, "");

// Etapa desconhecida ou vazia conta como Marco 1 (como no Kanban antigo).
export const etapaDe = (c: ClienteMarcos): Etapa =>
  ETAPAS_ORDEM.includes(c.etapa as Etapa) ? (c.etapa as Etapa) : "marco-1";

// Motivo do atraso — árvore de decisão do Playbook SSX (MOTIVOS_ATRASO do app.py).
export const MOTIVOS_ATRASO: Record<string, { rotulo: string; acao: string }> = {
  nao_executa: { rotulo: "Não consegue executar", acao: "Reforçar orientação, prática e validação." },
  nao_entende: { rotulo: "Não entende o objetivo", acao: "Retomar contexto, dor e expectativa." },
  sem_estrutura: { rotulo: "Não possui estrutura", acao: "Registrar impedimento e acionar responsável." },
  nao_responde: { rotulo: "Não responde", acao: "Reengajar e avaliar risco de relacionamento." },
  problema_tecnico: { rotulo: "Problema técnico", acao: "Acionar área técnica com contexto e evidência." },
  expectativa: { rotulo: "Expectativa desalinhada", acao: "Revalidar o que foi prometido, possível e próximo passo." },
};

// Sem atividade (acontecimento ou checklist de marcos) há mais que isso = parado.
export const DIAS_PARADO = 15;

export const FLAGS = ["Yellow Flag", "Red Flag", "Black Flag"] as const;
export type Flag = (typeof FLAGS)[number];
export const classeFlag = (flag: string) => flag.split(" ")[0].toLowerCase(); // "Red Flag" -> "red"

export type ClienteMarcos = ClienteCrm & {
  etapa?: string | null;
  fase_entrada?: string | null;
  flag?: string | null;
  objetivo?: string | null;
  valor_contrato?: number | null;
  ultima_acao?: string | null;
  ultima_acao_data?: string | null;
  marcos_concluidos?: string[] | null;
  marcos_concluidos_em?: Record<string, string> | null;
  marcos_atualizado_em?: string | null;
  motivo_atraso?: { marco?: string; motivo?: string } | null;
  implantado_em?: string | null;
};

// Dias corridos entre a data ISO (AAAA-MM-DD) e hoje, sem hora (diasDesdeEntrada).
export function diasDesde(iso: string | null | undefined, hoje = new Date()): number | null {
  const partes = String(iso || "").split("-");
  if (partes.length !== 3) return null;
  const [ano, mes, dia] = partes.map(Number);
  const data = new Date(ano, mes - 1, dia);
  if (Number.isNaN(data.getTime())) return null;
  const h = new Date(hoje);
  h.setHours(0, 0, 0, 0);
  return Math.round((h.getTime() - data.getTime()) / 86400000);
}

// Dias de inicioIso até fimIso (diasEntre do nucleo.js).
export function diasEntre(inicioIso: string | null | undefined, fimIso: string | null | undefined, hoje = new Date()) {
  const ini = diasDesde(inicioIso, hoje);
  const fim = diasDesde(fimIso, hoje);
  return ini === null || fim === null ? null : ini - fim;
}

// Última atividade: acontecimento, checklist de marcos ou, sem nada, a entrada.
export function diasSemAtividade(c: ClienteMarcos, hoje = new Date()): number | null {
  const ultima = [c.ultima_acao_data, c.marcos_atualizado_em, c.data_entrada]
    .filter((d): d is string => /^\d{4}-\d{2}-\d{2}/.test(d || ""))
    .map((d) => d.slice(0, 10))
    .sort()
    .pop();
  return ultima ? diasDesde(ultima, hoje) : null;
}

// Cancelado nunca está atrasado (decisão de 2026-12-05).
export const clienteCancelado = (c: ClienteMarcos) => !!c.em_churn;

// Quem usa os marcos: passou pela Implantação ou entrou direto em Onboarding.
export const clienteUsaMarcos = (c: ClienteMarcos) => c.tem_implantacao !== false || c.fase_entrada === "onboarding";

export function marcoAtrasado(dataEntrada: string | null | undefined, marco: string, concluidos: readonly string[] | null | undefined, hoje = new Date()) {
  if ((concluidos || []).includes(marco)) return false;
  const prazo = regrasMarcos().prazos[marco as Marco];
  const dias = diasDesde(dataEntrada, hoje);
  return dias !== null && prazo !== undefined && dias > prazo;
}

export function atrasadoNoMarco(c: ClienteMarcos, hoje = new Date()) {
  return !clienteCancelado(c) && c.etapa !== "concluido"
    && marcoAtrasado(c.data_entrada, c.etapa || "", c.marcos_concluidos, hoje);
}

// Dias além do prazo do marco atual (lista de atrasados do Dashboard de Onboarding).
export function diasDeAtraso(c: ClienteMarcos, hoje = new Date()) {
  return (diasDesde(c.data_entrada, hoje) || 0) - (regrasMarcos().prazos[c.etapa as Marco] ?? 0);
}

export function clienteParado(c: ClienteMarcos, hoje = new Date()) {
  if (c.etapa === "concluido") return false;
  const dias = diasSemAtividade(c, hoje);
  return dias !== null && dias > DIAS_PARADO;
}

// O motivo só vale para o marco em que foi registrado.
export function motivoAtrasoAtual(c: ClienteMarcos) {
  const m = c.motivo_atraso;
  return m && m.marco === c.etapa && m.motivo && MOTIVOS_ATRASO[m.motivo] ? MOTIVOS_ATRASO[m.motivo] : null;
}

// Placas (UR's) da planilha de CS; null quando não tem.
export function placas(c: ClienteMarcos): number | null {
  const urs = parseInt((c.dados_planilha || {})["7 - UR's"] ?? "", 10);
  return Number.isNaN(urs) ? null : urs;
}

// Possível risco sem flag marcada: mais de 60 dias de casa e menos de 30 placas.
export function possivelRisco(c: ClienteMarcos, hoje = new Date()) {
  const dias = diasDesde(c.data_entrada, hoje);
  const urs = placas(c);
  return dias !== null && dias > 60 && urs !== null && urs < 30;
}

export function dataBr(iso?: string | null) {
  const partes = String(iso || "").slice(0, 10).split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : "";
}

export const plural = (n: number, singular: string, pluralTexto = `${singular}s`) => `${n} ${n === 1 ? singular : pluralTexto}`;
