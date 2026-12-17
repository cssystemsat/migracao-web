import { useSyncExternalStore } from "react";

// Presença: quem está online agora (antes no static/js/equipe.js, 2026-12-02).
// Heartbeat a cada 60s com a aba visível; o servidor grava o último acesso
// (before_request) e devolve os ids online. Quem desenha o avatar usa
// usePresenca() e põe a classe "esta-online" no elemento com
// data-presenca-id (a bolinha verde vem do CSS em static/css/equipe.css).
// iniciarPresenca roda uma vez, ao carregar o bundle (main.tsx).

declare global {
  interface Window {
    // Ponte para o JS antigo (tabela de Usuários, usuarios.js).
    presencaEstaOnline?: (usuarioId: string) => boolean;
  }
}

const INTERVALO_MS = 60000;
let online: ReadonlySet<string> = new Set();
const ouvintes = new Set<() => void>();
let iniciada = false;

function definir(ids: string[]) {
  online = new Set(ids);
  ouvintes.forEach((avisar) => avisar());
}

function assinar(avisar: () => void) {
  ouvintes.add(avisar);
  return () => { ouvintes.delete(avisar); };
}

export const estaOnline = (usuarioId: string) => online.has(usuarioId);

export function usePresenca(): ReadonlySet<string> {
  return useSyncExternalStore(assinar, () => online);
}

export async function atualizarPresenca() {
  if (document.hidden) return;
  try {
    const r = await fetch("/api/presenca", { credentials: "same-origin" });
    if (r.status === 401) { window.location.href = "/login-app"; return; }
    const data = await r.json();
    if (data && data.ok) definir(data.online || []);
  } catch {
    // Rede instável: tenta de novo no próximo ciclo.
  }
}

export function iniciarPresenca() {
  if (iniciada) return;
  iniciada = true;
  window.presencaEstaOnline = estaOnline;
  void atualizarPresenca();
  setInterval(atualizarPresenca, INTERVALO_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void atualizarPresenca(); });
}

// Só para testes.
export const definirOnlineParaTeste = definir;
