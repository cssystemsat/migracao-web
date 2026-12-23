import { useSyncExternalStore } from "react";
import { api } from "../../../api";

// Regras e rascunho da aba Churn da Ficha (antes static/js/ficha-churn.js).
// A aba só aparece pra cliente cancelado (implantacao.churn, da /api/ficha).
// "Editar" põe a aba toda em modo edição e "Salvar alterações" grava pela
// MESMA rota do modal de registro: PUT /api/clientes/<id>/churn. A fase
// (churn.tipo) é do servidor: mostrada, nunca enviada.
//
// O rascunho vive aqui, fora do componente (a aba é redesenhada por outros
// motivos e o que foi digitado não pode sumir). Sair da aba com alteração não
// salva pede confirmação: podeSairDaAbaFicha (ficha.js) chama
// window.churnFicha.podeSair().

export type ChurnFicha = {
  data_saida?: string | null;
  motivo_cancelamento?: string | null;
  motivo_detalhe?: string | null;
  boleto_valor?: number | null;
  motivo_cliente?: string | null;
  motivo_csm?: string | null;
  motivo_financeiro?: string | null;
  motivo_comercial?: string | null;
  tipo?: string | null;
  registrado_por?: string | null;
  registrado_em?: string | null;
};

export const AREAS_CHURN = [
  ["motivo_cliente", "Cliente"],
  ["motivo_csm", "CSM"],
  ["motivo_financeiro", "Financeiro"],
  ["motivo_comercial", "Comercial"],
] as const;

export type CampoChurn = "data_saida" | "motivo_cancelamento" | "motivo_detalhe" | "boleto_valor" | (typeof AREAS_CHURN)[number][0];
export type ValoresChurn = Record<CampoChurn, string>;

export function valoresDoChurn(churn: ChurnFicha): ValoresChurn {
  return {
    data_saida: churn.data_saida || "",
    motivo_cancelamento: churn.motivo_cancelamento || "",
    motivo_detalhe: churn.motivo_detalhe || "",
    boleto_valor: churn.boleto_valor != null ? String(churn.boleto_valor) : "",
    motivo_cliente: churn.motivo_cliente || "",
    motivo_csm: churn.motivo_csm || "",
    motivo_financeiro: churn.motivo_financeiro || "",
    motivo_comercial: churn.motivo_comercial || "",
  };
}

// Dias de hoje até a data "AAAA-MM-DD" (negativo = já passou; null = inválida).
export function diasAte(iso: string | null | undefined, hoje = new Date()): number | null {
  const [a, m, d] = String(iso || "").split("-").map(Number);
  if (!a || !m || !d) return null;
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((new Date(a, m - 1, d).getTime() - inicioHoje.getTime()) / 86400000);
}

// Meses completos entre a entrada e a saída (nunca negativo).
export function mesesDeCasa(entradaIso: string | null | undefined, saidaIso: string | null | undefined): number | null {
  const ent = String(entradaIso || "").split("-").map(Number);
  const sai = String(saidaIso || "").split("-").map(Number);
  if (ent.length < 3 || sai.length < 3 || !ent[0] || !sai[0]) return null;
  let meses = (sai[0] - ent[0]) * 12 + (sai[1] - ent[1]);
  if (sai[2] < ent[2]) meses -= 1;
  return Math.max(meses, 0);
}

export function pendenciasChurn(churn: ChurnFicha) {
  const faltando: string[] = [];
  if (churn.boleto_valor == null) faltando.push("valor do boleto");
  if (!churn.motivo_cancelamento) faltando.push("motivo");
  return faltando;
}

// --- Motivos (lista fixa do servidor, a mesma do modal de registro) ---
// Buscados uma vez, na primeira edição, pelo GET /api/clientes/<id>/churn.

let motivosCache: string[] | null = null;
async function carregarMotivos(clienteId: number) {
  if (motivosCache) return motivosCache;
  const r = await api<{ ok: boolean; motivos?: string[] }>(`/api/clientes/${clienteId}/churn`);
  if (r.ok && Array.isArray(r.motivos)) motivosCache = r.motivos;
  return motivosCache;
}

// --- Rascunho (store) ---

export type EstadoChurn = {
  clienteId: number | null;
  valores: ValoresChurn | null;
  original: ValoresChurn | null;
  salvando: boolean;
  erro: string;
  foco: CampoChurn | "";
  motivos: string[];
};
const VAZIO: EstadoChurn = { clienteId: null, valores: null, original: null, salvando: false, erro: "", foco: "", motivos: [] };
let estado = VAZIO;
const ouvintes = new Set<() => void>();
function definir(novo: Partial<EstadoChurn>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((f) => f());
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const estadoChurn = () => estado;
export const useRascunhoChurn = () => useSyncExternalStore(assinar, estadoChurn);

const alterado = () => estado.clienteId !== null && JSON.stringify(estado.valores) !== JSON.stringify(estado.original);

// Rascunho de outro cliente (a Ficha trocou) não vale.
export function descartarSeOutroCliente(clienteId: number) {
  if (estado.clienteId !== null && estado.clienteId !== clienteId) estado = VAZIO;
}

export function entrarEdicao(clienteId: number, churn: ChurnFicha, foco: CampoChurn | "" = "") {
  const valores = valoresDoChurn(churn);
  definir({ clienteId, valores, original: { ...valores }, salvando: false, erro: "", foco, motivos: motivosCache || [] });
  if (!motivosCache) {
    carregarMotivos(clienteId)
      .then((m) => { if (m && estado.clienteId === clienteId) definir({ motivos: m }); })
      .catch(() => { /* sem a lista, o select mostra só o motivo atual */ });
  }
}

export function focoAplicado() {
  if (estado.foco) estado = { ...estado, foco: "" };
}

export function mudarCampo(campo: CampoChurn, valor: string) {
  if (!estado.valores) return;
  definir({ valores: { ...estado.valores, [campo]: valor } });
}

// Antes de sair da aba ou da Ficha, e no "Cancelar" da edição.
export function podeSairChurn() {
  if (estado.clienteId === null) return true;
  if (estado.salvando) {
    alert("Aguarde o salvamento do cancelamento terminar.");
    return false;
  }
  if (alterado() && !confirm("Há alterações no cancelamento que ainda não foram salvas. Descartar?")) return false;
  definir(VAZIO);
  return true;
}

// Salva. Sem data de saída: erro dentro da aba (não alert). Erro do servidor:
// continua editando, com o rascunho intacto. Deu certo: `aoSalvo` recarrega
// a Ficha (fichaRecarregarAposChurn).
export async function salvarChurn(aoSalvo: () => void) {
  const ed = estado;
  if (ed.clienteId === null || !ed.valores || ed.salvando) return;
  if (!ed.valores.data_saida) { definir({ erro: "Informe a data de saída." }); return; }
  definir({ salvando: true, erro: "" });
  try {
    const r = await api<{ ok: boolean; error?: string }>(`/api/clientes/${ed.clienteId}/churn`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ed.valores }),
    });
    if (!r.ok) throw new Error(r.error || "Falha na operação.");
    definir(VAZIO);
    aoSalvo();
  } catch (err) {
    definir({ salvando: false, erro: (err as Error).message });
  }
}

// Ponte para o JS antigo (podeSairDaAbaFicha).
declare global {
  interface Window {
    churnFicha?: { podeSair: () => boolean };
  }
}
window.churnFicha = { podeSair: podeSairChurn };

// Só para os testes.
export function zerarRascunhoChurn() {
  estado = VAZIO;
  motivosCache = null;
}
