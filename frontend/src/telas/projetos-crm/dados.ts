// Dados da CRM → Projetos (GET /api/projetos, projetos_sql.listar_todos_projetos).
// Funções puras, testadas em dados.test.ts. Fase e responsável do cliente
// seguem as mesmas regras da CRM → Clientes (clientes-crm/dados.ts).

import { responsavelExibido, rotuloEtapa, type ClienteCrm } from "../clientes-crm/dados";

export type StatusProjeto = "planejado" | "em_andamento" | "paralisado" | "concluido" | "cancelado";

// Mesmos rótulos do PROJETO_STATUS_LABELS (static/js/ficha-abas.js, usado pela Ficha).
export const ROTULO_STATUS: Record<StatusProjeto, string> = {
  planejado: "Planejado",
  em_andamento: "Em andamento",
  paralisado: "Paralisado",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

export type ClienteDoProjeto = Pick<ClienteCrm,
  "id" | "idcentral" | "cliente" | "estagio" | "tem_implantacao" | "implantado" | "csm" | "implantador" | "vendedor">;

export type Projeto = {
  id: number;
  cliente_id: number;
  titulo: string;
  status: StatusProjeto;
  ativo: boolean;
  qtd_placas?: number | string | null;
  prazo?: string | null;
  prazo_vencido?: boolean;
  motivo_parado?: string | null;
  data_fim?: string | null;
  progresso: number;
  dias_sem_movimentacao?: number | null;
  sem_movimentacao?: boolean;
  cliente?: ClienteDoProjeto | null;
};

export type RespostaProjetos = { ok: boolean; error?: string; projetos?: Projeto[]; dias_sem_movimentacao?: number };

export type FiltrosProjetos = { busca: string; fase: string; csm: string; comercial: string; status: string };
export const FILTROS_VAZIOS: FiltrosProjetos = { busca: "", fase: "", csm: "", comercial: "", status: "" };

// Status: um status, "ativos", ou um dos alertas.
export const OPCOES_STATUS = [
  { valor: "ativos", rotulo: "Ativos" },
  ...(Object.keys(ROTULO_STATUS) as StatusProjeto[]).map((s) => ({ valor: s, rotulo: ROTULO_STATUS[s] })),
];
export const OPCOES_ALERTA = [
  { valor: "sem_movimentacao", rotulo: "Sem movimentação" },
  { valor: "prazo_vencido", rotulo: "Prazo vencido" },
];

export const faseDoProjeto = (p: Projeto) => (p.cliente ? rotuloEtapa(p.cliente as ClienteCrm) : "");
export const responsavelDoProjeto = (p: Projeto) => (p.cliente ? responsavelExibido(p.cliente as ClienteCrm) : "");

export function filtrarProjetos(lista: readonly Projeto[], f: FiltrosProjetos) {
  const termo = f.busca.trim().toLowerCase();
  return lista.filter((p) => {
    const c = p.cliente || ({} as ClienteDoProjeto);
    if (termo && !`${p.titulo} ${c.cliente || ""} ${c.idcentral || ""}`.toLowerCase().includes(termo)) return false;
    if (f.fase && faseDoProjeto(p) !== f.fase) return false;
    if (f.csm && responsavelDoProjeto(p) !== f.csm) return false;
    if (f.comercial && c.vendedor !== f.comercial) return false;
    if (f.status === "ativos" && !p.ativo) return false;
    if (f.status === "sem_movimentacao" && !p.sem_movimentacao) return false;
    if (f.status === "prazo_vencido" && !p.prazo_vencido) return false;
    if (f.status in ROTULO_STATUS && p.status !== f.status) return false;
    return true;
  });
}

export function contarKpis(lista: readonly Projeto[]) {
  const contar = (fn: (p: Projeto) => boolean | undefined) => lista.filter(fn).length;
  return {
    total: lista.length,
    andamento: contar((p) => p.status === "em_andamento"),
    paralisados: contar((p) => p.status === "paralisado"),
    concluidos: contar((p) => p.status === "concluido"),
    semMovimentacao: contar((p) => p.sem_movimentacao),
    vencidos: contar((p) => p.prazo_vencido),
  };
}

// Lista do "Escolher cliente": busca por nome/IdCentral, A→Z, até 100.
export type ClienteEscolha = ClienteCrm & { projetos_ativos?: number };

export function clientesParaEscolha(lista: readonly ClienteEscolha[], busca: string) {
  const termo = busca.trim().toLowerCase();
  return lista
    .filter((c) => !termo || `${c.cliente || ""} ${c.idcentral || ""}`.toLowerCase().includes(termo))
    .sort((a, b) => String(a.cliente || "").localeCompare(String(b.cliente || ""), "pt-BR"))
    .slice(0, 100);
}

export function textoClienteEscolha(c: ClienteEscolha) {
  const n = Number(c.projetos_ativos) || 0;
  const ativos = n ? ` · ${n} projeto${n === 1 ? "" : "s"} ativo${n === 1 ? "" : "s"}` : "";
  return `IdCentral ${c.idcentral} · ${rotuloEtapa(c)}${ativos}`;
}
