// Filtros e contagens do Controle de Marcos (React desde 2026-12-21; antes
// mostrarTabelaImplantacaoClientes/construirBarraStatsMarcos do
// static/js/implantacao.js). Funções puras, testadas em controle.test.ts.

import {
  atrasadoNoMarco, clienteParado, ETAPA_ROTULO, FLAGS, placas, responsavelExibido,
  type ClienteMarcos, type Etapa, type Flag,
} from "./marcos";

export type Visao = "kanban" | "lista";
export type FiltroStatus = "" | "ok" | "atrasado";

export type EstadoControle = {
  busca: string;
  responsavel: string; // responsável principal (implantador na implantação)
  cs: string; // CS que acompanha os marcos, em qualquer fase
  visao: Visao;
  // Barra de números do Kanban ("" / false = sem filtro).
  status: FiltroStatus;
  flag: "" | Flag;
  parado: boolean;
};

export const ESTADO_INICIAL: EstadoControle = { busca: "", responsavel: "", cs: "", visao: "kanban", status: "", flag: "", parado: false };

const normalizar = (t?: string | null) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Quem aparece no Controle: tem Implantação (cliente criado só pela Migração
// não passou por marco nenhum) e não está em churn (esse fica na CRM → Churn).
// Depois, busca (nome ou IdCentral, sem acento), responsável principal e CS.
export function clientesDoControle(lista: readonly ClienteMarcos[], e: Pick<EstadoControle, "busca" | "responsavel" | "cs">) {
  const busca = normalizar(e.busca);
  return lista.filter((c) => {
    if (c.tem_implantacao === false || c.em_churn) return false;
    if (busca && !normalizar(`${c.cliente || ""} ${c.idcentral || ""}`).includes(busca)) return false;
    if (e.responsavel && responsavelExibido(c) !== e.responsavel) return false;
    if (e.cs && c.csm !== e.cs) return false;
    return true;
  });
}

// Filtros da barra de números: só valem para o board. A barra conta sobre a
// lista antes deles, senão os outros blocos zeravam.
export function filtrarBoard(lista: readonly ClienteMarcos[], e: EstadoControle, hoje = new Date()) {
  return lista.filter((c) => {
    if (e.status && atrasadoNoMarco(c, hoje) !== (e.status === "atrasado")) return false;
    if (e.flag && c.flag !== e.flag) return false;
    if (e.parado && !clienteParado(c, hoje)) return false;
    return true;
  });
}

export function contagens(lista: readonly ClienteMarcos[], hoje = new Date()) {
  const atrasados = lista.filter((c) => atrasadoNoMarco(c, hoje)).length;
  return {
    total: lista.length,
    noPrazo: lista.length - atrasados,
    atrasados,
    parados: lista.filter((c) => clienteParado(c, hoje)).length,
    flags: Object.fromEntries(FLAGS.map((f) => [f, lista.filter((c) => c.flag === f).length])) as Record<Flag, number>,
  };
}

// Coluna do Kanban: etapa vazia conta como Marco 1.
export const clientesDaEtapa = (lista: readonly ClienteMarcos[], etapa: Etapa) =>
  lista.filter((c) => (c.etapa || "marco-1") === etapa);

export const somaPlacas = (lista: readonly ClienteMarcos[]) => lista.reduce((s, c) => s + (placas(c) || 0), 0);

// Lista: valores de exibição e de ordenação de cada coluna.
export const rotuloEtapaLista = (c: ClienteMarcos) => ETAPA_ROTULO[c.etapa as Etapa] || ETAPA_ROTULO["marco-1"];
export const ordemEtapa = (c: ClienteMarcos) => (Object.keys(ETAPA_ROTULO) as Etapa[]).indexOf((c.etapa || "marco-1") as Etapa);
export const situacaoImplantacao = (c: ClienteMarcos) => (c.implantado ? "Implantado" : "Em andamento");

// IdCentral numérico ordena como número ("9" antes de "10").
export function valorIdcentral(c: ClienteMarcos) {
  const t = (c.idcentral || "").trim();
  return /^\d+$/.test(t) ? Number(t) : t;
}

export const moeda = (v?: number | null) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
