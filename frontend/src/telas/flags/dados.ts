// Regras puras do quadro CRM → Flags (sem React), testadas em dados.test.ts.
// Mesmas regras da tela antiga (static/js/crm.js, seção FLAGS, até
// 2026-12-16). Cada cartão é uma ocorrência (models.Flag); a coluna é o
// status.

export type Nivel = "yellow" | "red" | "black";

export type FlagQuadro = {
  id: number;
  cliente_id: number;
  nivel: Nivel;
  flag: string; // "Yellow Flag" | "Red Flag" | "Black Flag"
  status: string;
  aberta: boolean;
  desfecho: string | null;
  prazo: string | null; // "AAAA-MM-DD"
  encerrada_em: string | null;
  data_aproximada: boolean;
  dias_em_flag: number;
  dias_no_status: number;
  responsavel_nome: string | null;
  acompanhantes?: { id: string; nome: string }[]; // id do usuário (texto)
  cliente: {
    id: number; nome: string; idcentral: string; estagio: string; csm: string | null; persona: string | null; implantador: string;
  };
};

// O mínimo que as pontes do window (abrirEncerrarFlag, flagsRetirarDoQuadro)
// usam: serve tanto o cartão do quadro quanto o detalhe da flag.
export type FlagPonte = {
  id: number; nivel: string; data_aproximada: boolean; dias_em_flag: number; cliente: { nome: string } | null;
};

// Espelham flags_sql.STATUS_ABERTA + "resolvida" (e o FLAGS_COLUNAS do JS
// antigo, que o modal da ocorrência continua usando no select de status).
export const COLUNAS: { chave: string; rotulo: string; cor: string }[] = [
  { chave: "nova", rotulo: "Nova Flag", cor: "#f59e0b" },
  { chave: "plano", rotulo: "Plano de ação feito", cor: "#0ea5e9" },
  { chave: "tratativa", rotulo: "Em tratativa", cor: "#8b5cf6" },
  { chave: "comercial", rotulo: "Encaminhado ao comercial", cor: "#ea580c" },
  { chave: "coordenacao_cs", rotulo: "Coordenação/Gerência de CS", cor: "#f43f5e" },
  { chave: "futuro_churn", rotulo: "Futuro Churn", cor: "#64748b" },
  { chave: "resolvida", rotulo: "Resolvida", cor: "#10b981" },
];
// Status aberto que não é coluna (ex.: antigo, de antes da migração) cai aqui.
export const COLUNA_RESERVA = "tratativa";

export const NIVEL_ROTULO: Record<string, string> = { yellow: "Yellow", red: "Red", black: "Black" };
export const DESFECHO_ROTULO: Record<string, string> = { resolvida: "Resolvida", virou_churn: "Virou churn", cancelada: "Cancelada" };
export const FASES = [{ valor: "onboarding", rotulo: "Onboarding" }, { valor: "ongoing", rotulo: "Ongoing" }];
export const FLAGS = [
  { valor: "Yellow Flag", rotulo: "Yellow" }, { valor: "Red Flag", rotulo: "Red" }, { valor: "Black Flag", rotulo: "Black" },
];

export type Filtros = { busca: string; fase: string; csm: string; flag: string; persona: string; acompanho: boolean };
export const FILTROS_VAZIOS: Filtros = { busca: "", fase: "", csm: "", flag: "", persona: "", acompanho: false };

function normalizar(t: string | null | undefined) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// Fase fora de onboarding/ongoing conta como onboarding (normalizarFase do nucleo.js).
export function fase(estagio: string) {
  return estagio === "ongoing" || estagio === "onboarding" ? estagio : "onboarding";
}

export function filtrar(flags: FlagQuadro[], f: Filtros, usuarioId: string | null) {
  const busca = normalizar(f.busca);
  return flags.filter((x) =>
    (!busca || normalizar(x.cliente.nome).includes(busca) || String(x.cliente.idcentral ?? "").includes(busca))
    && (!f.fase || fase(x.cliente.estagio) === f.fase)
    && (!f.csm || x.cliente.csm === f.csm)
    && (!f.flag || x.flag === f.flag)
    && (!f.persona || x.cliente.persona === f.persona)
    && (!f.acompanho || (x.acompanhantes || []).some((a) => a.id === usuarioId)));
}

const CHAVES = new Set(COLUNAS.map((c) => c.chave));
export function colunaDe(f: FlagQuadro) {
  if (CHAVES.has(f.status)) return f.status;
  return f.aberta ? COLUNA_RESERVA : "resolvida";
}

// Resolvida: encerrada mais recente primeiro. Demais: mais dias em flag;
// empate, mais dias no status.
export function ordenarColuna(chave: string, lista: FlagQuadro[]) {
  const copia = [...lista];
  if (chave === "resolvida") return copia.sort((a, b) => String(b.encerrada_em).localeCompare(String(a.encerrada_em)));
  return copia.sort((a, b) => (b.dias_em_flag - a.dias_em_flag) || (b.dias_no_status - a.dias_no_status));
}

// "12d" ou "~12d" quando a data de abertura é aproximada (flags migradas).
export function diasTexto(f: FlagQuadro) {
  return `${f.data_aproximada ? "~" : ""}${f.dias_em_flag}d`;
}

export function dataBR(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("pt-BR") : "—";
}

export function dataSimplesBR(iso: string) {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

export function prazoVencido(prazo: string, hoje = new Date().toISOString().slice(0, 10)) {
  return prazo < hoje;
}
