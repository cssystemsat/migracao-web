// Regras puras do detalhe da flag (sem React), testadas em regras.test.ts.
// Mesmas do modal antigo (static/js/crm.js, até 2026-12-16).
import { COLUNAS, DESFECHO_ROTULO, NIVEL_ROTULO } from "../dados";
import type { EventoFlag } from "./tipos";

// Status que saíram do quadro: só rótulo, para o histórico antigo das flags.
export const STATUS_ROTULO: Record<string, string> = {
  escalonar: "Precisa escalonar",
  fora_setor: "Fora do setor",
  ...Object.fromEntries(COLUNAS.map((c) => [c.chave, c.rotulo])),
};

// O select de status do detalhe não tem "Resolvida" (encerrar é outro fluxo).
export const STATUS_EDITAVEIS = COLUNAS.filter((c) => c.chave !== "resolvida");

export const NIVEIS = ["yellow", "red", "black"] as const;

const nivel = (v: string | null) => NIVEL_ROTULO[v ?? ""] || v || "";
const status = (v: string | null) => STATUS_ROTULO[v ?? ""] || v || "";

export function dataSimples(iso: string | null) {
  const partes = String(iso || "").split("-");
  if (partes.length !== 3) return null;
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
}

export function dataHoraBR(iso: string | null, comHora = false) {
  if (!iso) return "—";
  const d = new Date(iso);
  const data = d.toLocaleDateString("pt-BR");
  return comHora ? `${data} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : data;
}

export function tituloEvento(e: EventoFlag): string {
  switch (e.tipo) {
    case "abertura": return `Flag aberta como ${nivel(e.para)}`;
    case "mudou_nivel": return `Nível: ${nivel(e.de)} → ${nivel(e.para)}`;
    case "mudou_status": return `Status: ${status(e.de)} → ${status(e.para)}`;
    case "nota": return "Nota";
    case "data_corrigida": {
      const [data, ...resto] = String(e.de).split(" ");
      const de = `${dataSimples(data) || data}${resto.length ? ` ${resto.join(" ")}` : ""}`;
      return `Data de abertura corrigida: ${de} → ${dataSimples(e.para) || e.para}`;
    }
    case "notificacao": return `Notificou ${e.para}`;
    case "encerramento": return `Encerrada · ${DESFECHO_ROTULO[e.para ?? ""] || e.para}`;
    case "churn_desfeito": return "Churn desfeito";
    case "responsavel": return `Responsável: ${e.de || "—"} → ${e.para}`;
    case "retirada_quadro": return "Retirada do quadro de Flags";
    case "anexo": return `Anexou ${e.para}`;
    case "anexo_removido": return `Removeu o anexo ${e.para}`;
    default: return e.tipo;
  }
}

// "yellow>red>churn" → "Yellow → Red → Churn".
export function caminhoTexto(caminho: string) {
  return caminho.split(">").map((p) => NIVEL_ROTULO[p] || (p === "churn" ? "Churn" : DESFECHO_ROTULO[p] || p)).join(" → ");
}

export function acaoNivel(de: string, para: string) {
  return NIVEIS.indexOf(para as never) > NIVEIS.indexOf(de as never) ? "Escalar" : "Rebaixar";
}
