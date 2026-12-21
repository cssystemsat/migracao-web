import { useSyncExternalStore } from "react";
import { lerRespostaJson } from "../../../api";
import { diasDesde, diasEntre, marcoAtrasado, regrasMarcos, type Marco } from "../../implantacao/marcos";
import { dataLocalIso } from "../historicoDados";
import { invalidarEventos } from "../registros";

// Aba Onboarding da Ficha: checklist dos 5 marcos (antes construirFichaMarcos
// e companhia no static/js/implantacao.js).
//
// Checklist de cada marco = itens padrão (window.CHECKLIST_MARCOS_PADRAO, do
// backend) + itens extras só deste cliente. O marco conclui sozinho com todos
// os itens feitos, ou marcado manualmente. Tudo fica num rascunho e só vai
// para o servidor no "Salvar marcos" (dá para passar por vários marcos e
// salvar de uma vez). Sair da aba com rascunho alterado pede confirmação.

export type ItemMarco = { id: string; texto: string };
export type ItemChecklist = ItemMarco & { extra: boolean };
export type ClienteMarcosFicha = {
  id: number;
  idcentral?: string;
  data_entrada?: string | null;
  etapa?: string | null;
  marcos_concluidos?: string[] | null;
  marcos_concluidos_manual?: string[] | null;
  marcos_concluidos_em?: Record<string, string> | null;
  marcos_itens_feitos?: string[] | null;
  marcos_itens_extras?: Record<string, ItemMarco[]> | null;
  marcos_itens_datas?: Record<string, string> | null;
};
export type Rascunho = {
  feitos: ReadonlySet<string>;
  extras: Record<string, ItemMarco[]>;
  datas: Record<string, string>;
  concluidosEm: Record<string, string>;
  manual: ReadonlySet<string>;
};

declare global {
  interface Window {
    CHECKLIST_MARCOS_PADRAO?: Record<string, ItemMarco[]>;
  }
}

export const checklistPadrao = () => window.CHECKLIST_MARCOS_PADRAO || {};
export const marcosOrdem = () => regrasMarcos().marcos as string[];

export function nomeCompletoMarco(marco: string) {
  const info = regrasMarcos().info[marco as Marco];
  return info ? `${marco.replace("marco-", "Marco ")} · ${info.nome}` : marco;
}

export function itensDoMarco(r: Rascunho, marco: string, padrao = checklistPadrao()): ItemChecklist[] {
  return [
    ...(padrao[marco] || []).map((i) => ({ ...i, extra: false })),
    ...(r.extras[marco] || []).map((i) => ({ ...i, extra: true })),
  ];
}

export function progressoMarco(r: Rascunho, marco: string, padrao = checklistPadrao()) {
  const itens = itensDoMarco(r, marco, padrao);
  return { feitos: itens.filter((i) => r.feitos.has(i.id)).length, total: itens.length };
}

export function concluidosNoRascunho(r: Rascunho, padrao = checklistPadrao()) {
  return marcosOrdem().filter((m) => {
    const { feitos, total } = progressoMarco(r, m, padrao);
    return r.manual.has(m) || (total > 0 && feitos === total);
  });
}

// Mesma regra do backend: cliente de antes do checklist não tem
// marcos_concluidos_manual, e o progresso antigo (checkbox no marco ou só a
// etapa) vira conclusão manual, senão salvar voltaria o cliente ao Marco 1.
// Marco salvo como concluído que não fecharia mais pelo checklist atual (a
// lista padrão mudou) também vira manual.
export function rascunhoInicial(c: ClienteMarcosFicha, padrao = checklistPadrao()): Rascunho {
  const marcos = marcosOrdem();
  let manual = c.marcos_concluidos_manual;
  if (!Array.isArray(manual)) {
    manual = c.marcos_concluidos || [];
    if (manual.length === 0 && c.etapa) {
      const idx = marcos.indexOf(c.etapa);
      manual = idx > -1 ? marcos.slice(0, idx) : c.etapa === "concluido" ? marcos.slice() : [];
    }
  }
  const extras: Record<string, ItemMarco[]> = {};
  marcos.forEach((m) => { extras[m] = ((c.marcos_itens_extras || {})[m] || []).map((i) => ({ ...i })); });
  const r: Rascunho = {
    feitos: new Set(c.marcos_itens_feitos || []),
    extras,
    datas: { ...(c.marcos_itens_datas || {}) },
    concluidosEm: { ...(c.marcos_concluidos_em || {}) },
    manual: new Set(manual),
  };
  const agora = concluidosNoRascunho(r, padrao);
  const manualFinal = new Set(r.manual);
  (c.marcos_concluidos || []).forEach((m) => { if (marcos.includes(m) && !agora.includes(m)) manualFinal.add(m); });
  return { ...r, manual: manualFinal };
}

const plural = (n: number) => `${n} dia${n === 1 ? "" : "s"}`;

// Quanto falta para o prazo do marco (ou há quanto está atrasado), contando
// da entrada. Marco concluído não mostra prazo.
export function textoPrazoMarco(dataEntrada: string | null | undefined, marco: string, concluidos: string[], hoje = new Date()) {
  if (concluidos.includes(marco)) return null;
  const dias = diasDesde(dataEntrada, hoje);
  if (dias === null) return null;
  const diff = regrasMarcos().prazos[marco as Marco] - dias;
  if (diff < 0) return { texto: `Atrasado há ${plural(-diff)}`, classe: "atrasado" };
  if (diff === 0) return { texto: "Vence hoje", classe: "atrasado" };
  return { texto: `Faltam ${plural(diff)}`, classe: diff <= 3 ? "perto" : "" };
}

export function dataPrazoMarco(dataEntrada: string | null | undefined, marco: string) {
  const [ano, mes, dia] = String(dataEntrada || "").split("-").map(Number);
  if (!ano || !mes || !dia) return null;
  return new Date(ano, mes - 1, dia + regrasMarcos().prazos[marco as Marco]).toLocaleDateString("pt-BR");
}

export function textoConclusaoMarco(c: ClienteMarcosFicha, r: Rascunho, marco: string, hoje = new Date()) {
  const data = r.concluidosEm[marco];
  if (data) {
    const dias = diasEntre(c.data_entrada, data, hoje);
    const [a, m, d] = data.split("-");
    return { texto: `Concluído em ${d}/${m}/${a}${dias !== null ? ` (dia ${dias})` : ""}`, semData: false };
  }
  const salvo = (c.marcos_concluidos || []).includes(marco);
  return { texto: salvo ? "Concluído · sem data registrada" : "Concluído · salve para registrar a data", semData: true };
}

export function resumoMarco(c: ClienteMarcosFicha, r: Rascunho, marco: string, cancelado: boolean, hoje = new Date()) {
  const { feitos, total } = progressoMarco(r, marco);
  const concluidos = concluidosNoRascunho(r);
  const info = regrasMarcos().info[marco as Marco];
  const partes: string[] = [];
  if (info) partes.push(`${info.dono} · dias ${info.inicio}–${regrasMarcos().prazos[marco as Marco]}`);
  partes.push(`${feitos} de ${total} ite${total === 1 ? "m feito" : "ns feitos"}`);
  const prazo = cancelado ? null : dataPrazoMarco(c.data_entrada, marco);
  if (prazo) partes.push(`prazo: ${prazo}`);
  let classe = "";
  if (concluidos.includes(marco)) {
    partes.push("Concluído");
    classe = "concluido";
  } else if (!cancelado && marcoAtrasado(c.data_entrada, marco, concluidos, hoje)) {
    partes.push("Atrasado");
    classe = "atrasado";
  }
  return { texto: partes.join(" · "), classe };
}

export function corpoSalvar(r: Rascunho) {
  return {
    itens_feitos: Array.from(r.feitos),
    itens_extras: r.extras,
    itens_datas_manual: r.datas,
    concluidos_manual: Array.from(r.manual),
    concluidos_em_manual: r.concluidosEm,
  };
}

// Mesmo formato de id novo dos objetivos (prefixo "x-").
export function novoIdItem() {
  return `x-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ---------------------------------------------------------------------------
// Store do cliente aberto. Reinicia a cada montagem da aba (como antes:
// voltar à aba descarta o que não foi salvo, depois de confirmar ao sair);
// o marco aberto fica se for o mesmo cliente (salvar recarrega a Ficha e
// volta ao mesmo marco).

type Estado = { cliente: ClienteMarcosFicha | null; rascunho: Rascunho | null; marco: string; alterado: boolean; salvando: boolean };
let estado: Estado = { cliente: null, rascunho: null, marco: "", alterado: false, salvando: false };
const ouvintes = new Set<() => void>();
function definir(parcial: Partial<Estado>) {
  estado = { ...estado, ...parcial };
  ouvintes.forEach((f) => f());
}
export function useMarcos() {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => estado);
}
export const estadoMarcos = () => estado;

export function iniciarMarcos(cliente: ClienteMarcosFicha) {
  const manter = estado.cliente?.id === cliente.id ? estado.marco : "";
  const marcos = marcosOrdem();
  const etapa = marcos.includes(cliente.etapa || "") ? cliente.etapa! : marcos[marcos.length - 1];
  estado = { cliente, rascunho: rascunhoInicial(cliente), marco: manter || etapa, alterado: false, salvando: false };
  ouvintes.forEach((f) => f());
}

export const abrirMarco = (marco: string) => definir({ marco });

export function mudarRascunho(fn: (r: Rascunho) => Rascunho) {
  if (!estado.rascunho) return;
  definir({ rascunho: fn(estado.rascunho), alterado: true });
}

export function alternarItem(id: string, feito: boolean) {
  mudarRascunho((r) => {
    const feitos = new Set(r.feitos);
    const datas = { ...r.datas };
    if (feito) {
      feitos.add(id);
      if (!datas[id]) datas[id] = dataLocalIso(Date.now());
    } else {
      feitos.delete(id);
      delete datas[id];
    }
    return { ...r, feitos, datas };
  });
}

export function removerExtra(marco: string, id: string) {
  mudarRascunho((r) => {
    const feitos = new Set(r.feitos);
    feitos.delete(id);
    const datas = { ...r.datas };
    delete datas[id];
    return { ...r, feitos, datas, extras: { ...r.extras, [marco]: (r.extras[marco] || []).filter((i) => i.id !== id) } };
  });
}

export function adicionarExtra(marco: string, texto: string) {
  mudarRascunho((r) => ({ ...r, extras: { ...r.extras, [marco]: [...(r.extras[marco] || []), { id: novoIdItem(), texto }] } }));
}

export function marcarManual(marco: string, marcado: boolean) {
  mudarRascunho((r) => {
    const manual = new Set(r.manual);
    if (marcado) manual.add(marco);
    else manual.delete(marco);
    return { ...r, manual };
  });
}

// Sair da aba (podeSairDaAbaFicha, pelo shim confirmarDescartarMarcos).
export function podeSairMarcos() {
  if (!estado.alterado) return true;
  if (!confirm("Há alterações nos marcos que ainda não foram salvas. Descartar?")) return false;
  if (estado.cliente) definir({ rascunho: rascunhoInicial(estado.cliente), alterado: false });
  return true;
}

// Salva e pede ao ficha.js para recarregar a Ficha (cabeçalho, alertas,
// etapa), que volta para esta aba no mesmo marco.
export async function salvarMarcos(recarregar: () => unknown) {
  const { cliente, rascunho } = estado;
  if (!cliente || !rascunho || estado.salvando) return;
  definir({ salvando: true });
  try {
    const resp = await fetch(`/api/clientes/${cliente.id}/marcos`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpoSalvar(rascunho)),
    });
    const data = await lerRespostaJson<{ ok: boolean; error?: string }>(resp);
    if (!data.ok) { alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`); return; }
    invalidarEventos(cliente.id);
    // Salvo: sem isso o recarregar da Ficha pediria para descartar.
    definir({ alterado: false });
    await recarregar();
  } catch (e) {
    alert(`Erro ao salvar: ${String(e instanceof Error ? e.message : e)}`);
  } finally {
    definir({ salvando: false });
  }
}

declare global {
  interface Window {
    marcosFicha?: { podeSair: () => boolean };
  }
}
window.marcosFicha = { podeSair: podeSairMarcos };

// Para os testes.
export function zerarMarcos() {
  estado = { cliente: null, rascunho: null, marco: "", alterado: false, salvando: false };
}
