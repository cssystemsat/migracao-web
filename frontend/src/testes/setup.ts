import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// Recharts (ResponsiveContainer) usa ResizeObserver, que o jsdom não tem.
class ResizeObserverFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverFalso as unknown as typeof ResizeObserver;

// O jsdom não faz layout (clientWidth = 0), e o ResponsiveContainer do
// Recharts não desenha nada com tamanho zero. Para os testes enxergarem
// barras e pontos, o contêiner do Recharts "mede" 800px de largura e a
// altura que recebeu por prop (style.height).
const LARGURA_GRAFICO_TESTE = 800;
for (const [prop, medir] of [
  ["clientWidth", () => LARGURA_GRAFICO_TESTE],
  ["clientHeight", (el: HTMLElement) => parseFloat(el.style.height) || 300],
] as const) {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop) ??
    Object.getOwnPropertyDescriptor(Element.prototype, prop);
  Object.defineProperty(HTMLElement.prototype, prop, {
    configurable: true,
    get(this: HTMLElement) {
      if (this.classList.contains("recharts-responsive-container")) return medir(this);
      return original?.get ? original.get.call(this) : 0;
    },
  });
}
