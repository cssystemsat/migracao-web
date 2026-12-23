// Tema escuro (antes aplicarTema no navegacao.js). O index.html aplica o tema
// salvo antes de desenhar (sem piscar); aqui ficam a troca e a lembrança.
// O botão da topbar, o switch do menu do usuário e o "Modo noturno" do
// Dashboard (window.aplicarTema) mexem no mesmo estado.
import { useSyncExternalStore } from "react";

declare global {
  interface Window {
    aplicarTema?: (escuro: boolean) => void;
  }
}

const ouvintes = new Set<() => void>();
export const temaEscuro = () => document.documentElement.getAttribute("data-theme") === "dark";

export function aplicarTema(escuro: boolean) {
  if (escuro) document.documentElement.setAttribute("data-theme", "dark");
  else document.documentElement.removeAttribute("data-theme");
  try { localStorage.setItem("tema", escuro ? "dark" : "claro"); } catch { /* sem localStorage */ }
  ouvintes.forEach((f) => f());
}

export const useTemaEscuro = () =>
  useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, temaEscuro);

window.aplicarTema = aplicarTema;
