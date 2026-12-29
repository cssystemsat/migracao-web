import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TelaDashboardOngoing } from "./TelaDashboardOngoing";
import { irParaFicha } from "../../acoesApp";

const responder = (corpo: unknown) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(corpo)));
afterEach(() => { vi.restoreAllMocks(); });

describe("TelaDashboardOngoing", () => {
  it("blocos com número e apoio; só o Health tem gráfico", async () => {
    const serie = [{ rotulo: "01/12/2026", valor: 70 }, { rotulo: "23/12/2026", valor: 81 }];
    const busca = responder({ ok: true, cards: [
      { chave: "cobertura", titulo: "Cobertura de base total", unidade: "%", valor: 42.5, contatados: 17, total: 40, meta: { valor: 90 }, serie },
      { chave: "health", titulo: "Health score médio", unidade: "pts", valor: 81, meta: { valor: 80 }, subs: [{ rotulo: "Clientes medidos", valor: 38 }], serie },
      { chave: "red_flags", titulo: "Red flags", unidade: "red flags", valor: 0, lista: "red", serie, subs: [
        { rotulo: "Yellow abertas", valor: 6, lista: "yellow" }, { rotulo: "Black abertas", valor: 0, lista: "black" }] },
    ] });
    const { container } = render(<TelaDashboardOngoing />);
    expect(await screen.findByText("42,5%")).toBeTruthy();
    expect(screen.getByText("17 de 40 clientes no mês · meta 90%")).toBeTruthy();
    expect(screen.getByText("38 clientes medidos · meta 80")).toBeTruthy();
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    const health = screen.getByRole("heading", { name: "Health score médio" }).closest("article")!;
    expect(within(health).getByText("81", { selector: ".dash-indicador-valor" })).toBeTruthy(); // número e gráfico no mesmo card
    expect(within(health).getByRole("img", { name: "Evolução de Health score médio" })).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["6 yellow"]); // zero não abre lista
    expect(String(busca.mock.calls[0][0])).toBe("/api/dashboard-ongoing");
  });

  it("o número de red flags abre a lista; a linha abre a Ficha", async () => {
    responder({ ok: true, cards: [{
      chave: "red_flags", titulo: "Red flags", unidade: "red flags", valor: 7, lista: "red", serie: [],
      listas: { red: [{ cliente: "Acme", idcentral: "100", aberta_em: "2026-12-01", dias: 3, status: "tratativa" }] },
    }] });
    render(<TelaDashboardOngoing />);
    fireEvent.click(await screen.findByRole("button", { name: /7/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Acme"));
    expect(vi.mocked(irParaFicha)).toHaveBeenCalledWith("100");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("falha mostra o erro", async () => {
    responder({ ok: false, error: "Banco fora" });
    render(<TelaDashboardOngoing />);
    expect(await screen.findByText("Não foi possível carregar os indicadores: Banco fora")).toBeTruthy();
  });
});
