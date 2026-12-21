// Regras do Controle de Migração (GET /api/migracao/clientes). Funções puras,
// testadas em dados.test.ts. Vieram do static/js/migracao.js (2026-12-21).

// Um item por migração ATIVA (a encerrada fica no Histórico da Ficha).
// Empresa fora do CRM (2026-12-15): sem cliente, sem IdCentral e sem CSM.
export type MigracaoControle = {
  id: number | string;
  origem?: string;
  cliente_id?: number | null;
  migracao_id: number | string;
  fora_crm?: boolean;
  nome?: string | null;
  idcentral?: string | null;
  cs?: string | null;
  responsavel_operacional?: string | null;
  etapa?: string | null;
  etapa_desde?: string | null; // data-hora ISO (UTC) ou "AAAA-MM-DD" (migração antiga)
  motivo_paralisacao?: string | null;
  placas_migradas?: number | null;
  placas_total?: number | null;
  plataforma_origem?: string | null;
  link_planilha?: string | null;
  qtd_clientes?: number | string | null;
  qtd_placas?: number | string | null;
  percentual_migracao?: number | string | null;
  data_inicio?: string | null;
  data_fim?: string | null;
};

// Colunas do Kanban (2026-12-14): precisa bater com migracao_etapas.py. A
// etapa muda só arrastando o card; "Paralisada" pede o motivo. Os rótulos
// antigos ficam no mapa só para exibir migração encerrada.
export const ETAPA_ROTULO: Record<string, string> = {
  analise: "Análise / Coleta de Dados",
  aguardando_comandos: "Aguardando envio de Comandos",
  comando_enviado: "Comando enviado",
  conferencia: "Conferência e Reenvio",
  paralisada: "Paralisada",
  importacao: "Importação",
  comandos: "Envio de Comandos",
  concluido: "Validação / Concluído",
};
export const ETAPAS_KANBAN = ["analise", "aguardando_comandos", "comando_enviado", "conferencia", "paralisada"] as const;
export const ETAPA_PARALISADA = "paralisada";

// Etapa sem valor (ou desconhecida) cai na primeira coluna.
export function etapaDe(c: MigracaoControle): string {
  const e = c.etapa || "";
  return (ETAPAS_KANBAN as readonly string[]).includes(e) ? e : ETAPAS_KANBAN[0];
}

export const rotuloEtapa = (c: MigracaoControle) => ETAPA_ROTULO[etapaDe(c)];

// Filtro "Responsável" (quem opera a migração): "" = todos, SEM_RESPONSAVEL = sem ninguém.
export const SEM_RESPONSAVEL = "__sem__";

export type Visao = "kanban" | "lista";
export type EstadoControle = { busca: string; responsavel: string; cs: string; visao: Visao };
export const ESTADO_INICIAL: EstadoControle = { busca: "", responsavel: "", cs: "", visao: "kanban" };

const normalizar = (t?: string | null) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function filtrarMigracoes(lista: readonly MigracaoControle[], f: EstadoControle) {
  const busca = normalizar(f.busca);
  return lista.filter((c) => {
    if (busca && !normalizar(`${c.nome || ""} ${c.idcentral || ""}`).includes(busca)) return false;
    if (f.cs && c.cs !== f.cs) return false;
    if (f.responsavel === SEM_RESPONSAVEL) { if (c.responsavel_operacional) return false; }
    else if (f.responsavel && c.responsavel_operacional !== f.responsavel) return false;
    return true;
  });
}

// Nomes que já operam alguma migração (opções do filtro Responsável).
export function responsaveisDasMigracoes(lista: readonly MigracaoControle[]) {
  return [...new Set(lista.map((c) => c.responsavel_operacional).filter((n): n is string => !!n))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export function progresso(c: MigracaoControle) {
  const migradas = Number(c.placas_migradas) || 0;
  const total = Number(c.placas_total) || 0;
  return { migradas, total, pct: total ? Math.round((100 * migradas) / total) : 0 };
}

export function numeros(lista: readonly MigracaoControle[]) {
  const paralisadas = lista.filter((c) => c.etapa === ETAPA_PARALISADA).length;
  const migradas = lista.reduce((s, c) => s + (Number(c.placas_migradas) || 0), 0);
  const total = lista.reduce((s, c) => s + (Number(c.placas_total) || 0), 0);
  return {
    total: lista.length,
    andamento: lista.length - paralisadas,
    paralisadas,
    placas: total ? `${migradas}/${total}` : "0",
    semCsm: lista.filter((c) => !c.cs && !c.fora_crm).length,
  };
}

function isoLocal(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Dias corridos desde "AAAA-MM-DD" (meia-noite local), como o diasDesdeEntrada do nucleo.js.
function diasDesdeData(iso: string, hoje: Date) {
  const [ano, mes, dia] = iso.slice(0, 10).split("-").map(Number);
  if (!ano || !mes || !dia) return null;
  const data = new Date(ano, mes - 1, dia);
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((base.getTime() - data.getTime()) / 86400000);
}

// Dias na etapa atual. Data-hora (UTC) vira a data local antes da conta.
export function diasNaEtapa(valor: string | null | undefined, hoje: Date): number | null {
  if (!valor) return null;
  const texto = String(valor);
  if (!texto.includes("T")) return diasDesdeData(texto, hoje);
  const d = new Date(texto);
  if (Number.isNaN(d.getTime())) return null;
  return diasDesdeData(isoLocal(d), hoje);
}

export const textoDiasNaEtapa = (dias: number) => (dias === 0 ? "menos de 1 dia" : `${dias} dia${dias === 1 ? "" : "s"}`);

// Rota de uma ação da migração. Empresa fora do CRM (sem cliente) usa /api/migracoes/<id>/<acao>.
export function urlAcao(c: Pick<MigracaoControle, "fora_crm" | "cliente_id" | "migracao_id">, acao: string) {
  return c.fora_crm
    ? `/api/migracoes/${c.migracao_id}/${acao}`
    : `/api/clientes/${c.cliente_id}/migracoes/${c.migracao_id}/${acao}`;
}

// Data da migração: data-hora ISO ou "AAAA-MM-DD" → DD/MM/AAAA; vazio → "-".
export function dataMigracao(valor?: string | null) {
  if (!valor) return "-";
  const texto = String(valor);
  if (texto.includes("T")) {
    const d = new Date(texto);
    return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("pt-BR");
  }
  const partes = texto.split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : texto;
}
