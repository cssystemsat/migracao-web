import { api } from "../../../api";
import type { Projeto, StatusProjeto } from "../../projetos-crm/dados";

// Tipos e regras da aba Projetos da Ficha (detalhe do projeto: dados,
// etapas e histórico). O cartão e os rótulos de status são os do
// CRM → Projetos (telas/projetos-crm).

export type EstadoEtapa = "pendente" | "em_andamento" | "concluido";
export type EtapaProjeto = {
  id: number;
  nome: string;
  estado: EstadoEtapa;
  data?: string | null;
  observacao?: string | null;
  concluida_em?: string | null;
};
export type ProjetoFicha = Projeto & {
  hardware?: string | null;
  o_que_falta?: string | null;
  anotacoes?: string | null;
  data_inicio?: string | null;
  etapas: EtapaProjeto[];
  etapas_concluidas: number;
  etapas_total: number;
  criado_em?: string | null;
  criado_por_nome?: string | null;
  atualizado_em?: string | null;
  atualizado_por_nome?: string | null;
};
export type MudancaHistorico = { rotulo: string; valor_de?: string | null; valor_para?: string | null };
export type LogProjeto = {
  acao: string;
  titulo?: string | null;
  timestamp: string;
  usuario_nome?: string | null;
  mudancas?: MudancaHistorico[];
};

export const STATUS_ATIVOS: StatusProjeto[] = ["planejado", "em_andamento", "paralisado"];
export const ESTADOS_ETAPA: [EstadoEtapa, string][] = [["pendente", "Pendente"], ["em_andamento", "Em andamento"], ["concluido", "Concluído"]];

export type VisaoProjetos = "ativos" | "historico";

const perfil = () => document.body.dataset.usuarioPerfil || "adm";
export const podeOperar = () => perfil() !== "visualizacao";
export const ehAdmin = () => perfil() === "adm";

// Mesma regra do requisicaoProjeto (ficha-abas.js): {ok:false} vira erro.
export async function requisicaoProjeto<T = Record<string, unknown>>(url: string, method = "GET", corpo?: unknown) {
  const data = await api<{ ok: boolean; error?: string } & T>(url, {
    method,
    headers: corpo !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  if (!data.ok) throw new Error(data.error || "Erro ao salvar.");
  return data;
}

export function dataHoraProjeto(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Na criação só os campos preenchidos (o "de" é sempre vazio).
export const mudancasVisiveis = (log: LogProjeto) => (log.mudancas || []).filter((m) => log.acao !== "criar" || m.valor_para);
