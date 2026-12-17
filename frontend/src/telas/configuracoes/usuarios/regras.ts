import type { Permissoes } from "../permissoes";

// Regras de equipe dos usuários (carteira, supervisão, áreas e cargos). A
// fonte é o backend (app.AREAS_USUARIO, CARGOS_USUARIO, fases via
// window.EQUIPE_REGRAS); a validação final é usuarios_sql.validar_atribuicoes.

export type FaseEquipe = { valor: string; rotulo: string };
export type RegrasEquipe = {
  areas?: string[];
  cargos?: string[];
  fases?: FaseEquipe[];
  area_carteira_com_fases?: string;
  area_carteira_sem_fases?: string;
};

declare global {
  interface Window {
    EQUIPE_REGRAS?: RegrasEquipe;
  }
}

export type Vinculo = "csm" | "implantador" | "comercial";

export type Usuario = {
  id: string;
  usuario: string;
  nome?: string;
  sobrenome?: string;
  nome_responsavel?: string;
  perfil: string;
  area?: string;
  cargo?: string;
  ativo?: boolean;
  tem_carteira?: boolean;
  carteira_fases?: string[];
  supervisiona?: string[];
  clientes?: Partial<Record<Vinculo, number>>;
  ultimo_acesso?: string | null;
  senha_provisoria?: boolean;
  perfil_acesso_id?: number | null;
  permissoes_personalizadas?: Permissoes | null;
};

// 409 "clientes_pendentes": clientes que ainda são da pessoa.
export type ClientePendente = { cliente_id: number; cliente: string; idcentral?: string; vinculo: Vinculo; fase?: string };
export type RespostaPendentes = { error?: string; codigo?: string; clientes?: ClientePendente[] };

export const regras = (): RegrasEquipe => window.EQUIPE_REGRAS || {};
export const areasUsuario = () => regras().areas || [];
export const cargosUsuario = () => regras().cargos || [];
export const fasesEquipe = () => regras().fases || [];
export const areaComFases = () => regras().area_carteira_com_fases || "CS";
export const areaSemFases = () => regras().area_carteira_sem_fases || "Comercial";
export const CARGO_SUPERVISOR = "Supervisor";

export const TIPO_ACESSO: Record<string, string> = { adm: "Administrador", analista: "Analista", visualizacao: "Visualização" };
// Texto longo das opções do select de tipo de acesso (modal e lote).
export const TIPO_ACESSO_DESCRICAO: [string, string][] = [
  ["adm", "Administrador — acesso total, gerencia outros usuários"],
  ["analista", "Analista — opera só nos clientes da própria carteira"],
  ["visualizacao", "Visualização — só lê, nenhuma ação"],
];
export const ROTULO_VINCULO: Record<string, string> = { csm: "CSM", implantador: "Implantador", comercial: "Consultor Comercial" };

export const areaTemCarteira = (area: string | undefined) => area === areaComFases() || area === areaSemFases();
export const podeSupervisionar = (area: string, cargo: string) => area === areaComFases() && cargo === CARGO_SUPERVISOR;

export function rotuloFase(fase: string) {
  return fasesEquipe().find((f) => f.valor === fase)?.rotulo || fase;
}
export const rotulosFases = (fases: string[] | undefined) => (fases || []).map(rotuloFase).join(", ");

export function chipsAtribuicoes(u: Usuario) {
  const chips: string[] = [];
  if ((u.supervisiona || []).length) chips.push(`Supervisiona: ${rotulosFases(u.supervisiona)}`);
  if (u.tem_carteira) chips.push(u.area === areaSemFases() ? "Carteira: Comercial" : `Carteira: ${rotulosFases(u.carteira_fases)}`);
  return chips;
}

export function totalClientes(u: Usuario) {
  const c = u.clientes || {};
  return (c.csm || 0) + (c.implantador || 0) + (c.comercial || 0);
}

export const nomeExibicao = (u: Usuario) => u.nome_responsavel || u.usuario;

// "Online agora" / "há 12 min" / "há 3 h" / "ontem" / "há 3 dias" / "há 2 meses".
export function rotuloUltimoAcesso(iso: string, agora = Date.now()) {
  const seg = Math.max(0, (agora - new Date(iso).getTime()) / 1000);
  if (seg < 180) return "Online agora";
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
  const dias = Math.floor(seg / 86400);
  if (dias < 60) return dias === 1 ? "ontem" : `há ${dias} dias`;
  return `há ${Math.floor(dias / 30)} meses`;
}

// Carteira e supervisão no formato da API; erro quando falta fase.
export function atribuicoes({ area, cargo, temCarteira, fases, supervisiona }: {
  area: string; cargo: string; temCarteira: boolean; fases: string[]; supervisiona?: string[];
}): { erro: string } | { payload: { tem_carteira: boolean; carteira_fases: string[]; supervisiona?: string[] } } {
  const cs = area === areaComFases();
  const tem = areaTemCarteira(area) && temCarteira;
  const carteiraFases = cs && tem ? fases : [];
  if (cs && tem && !carteiraFases.length) return { erro: "Marque pelo menos uma fase da carteira." };
  const payload: { tem_carteira: boolean; carteira_fases: string[]; supervisiona?: string[] } = { tem_carteira: tem, carteira_fases: carteiraFases };
  if (supervisiona) payload.supervisiona = podeSupervisionar(area, cargo) ? supervisiona : [];
  return { payload };
}
