import { useSyncExternalStore } from "react";
import { api } from "../../../api";

// Sessão avulsa da SSX da Área de Importação e Consulta (rodada 3; antes o
// `estado` do static/js/nucleo.js, apagado). O main.tsx lê o /api/status ao
// abrir o app (atualizarSessaoSsx) e a casca (casca/Casca.tsx) encerra a
// sessão avulsa ao sair da sub-tela. `idcentral` = cliente ao qual a sessão
// está vinculada (autenticação pela Ficha); null = avulsa.

export type SessaoSsx = { autenticado: boolean; idcentral: string | null };

let sessao: SessaoSsx = { autenticado: false, idcentral: null };
const ouvintes = new Set<() => void>();

export const lerSessaoSsx = () => sessao;

export function aplicarSessaoSsx(autenticado: boolean, idcentral: string | null = null) {
  sessao = { autenticado: !!autenticado, idcentral: idcentral || null };
  ouvintes.forEach((f) => f());
}

export function useSessaoSsx(): SessaoSsx {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, lerSessaoSsx);
}

export async function atualizarSessaoSsx() {
  try {
    const d = await api<{ authenticated?: boolean; idcentral?: string | null }>("/api/status");
    aplicarSessaoSsx(!!d.authenticated, d.idcentral || null);
  } catch {
    // Sem status: continua "não autenticado", como antes.
  }
}

// Sair da Área de Importação e Consulta encerra a sessão avulsa (reforço de
// interface; quem garante é o backend). /api/logout faz session.clear() (é o
// "Sair" da ferramenta), por isso o endpoint dedicado.
export function encerrarSessaoAvulsa() {
  if (!sessao.autenticado || sessao.idcentral) return;
  void fetch("/api/logout-avulso", { method: "POST" }).catch(() => {});
  aplicarSessaoSsx(false, null);
}
