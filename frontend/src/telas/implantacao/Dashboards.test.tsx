import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardOnboarding } from "./DashboardOnboarding";
import type { ClienteMarcos } from "./marcos";
import { irParaFicha } from "../../acoesApp";

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("DashboardOnboarding", () => {
  it("lista atrasados com motivo e o funil", async () => {
    vi.mocked(fetch).mockImplementation(async () => resposta({
      ok: true,
      clientes: [
        { id: 1, cliente: "Acme", idcentral: "10", data_entrada: "2020-01-01", etapa: "marco-1", ultima_acao_data: "2099-01-01",
          motivo_atraso: { marco: "marco-1", motivo: "problema_tecnico" } },
        { id: 2, cliente: "Ongoing direto", tem_implantacao: false, fase_entrada: "ongoing" },
      ] as ClienteMarcos[],
    }));
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<DashboardOnboarding />);
    await screen.findByText("Problema técnico: 1");
    expect(screen.getByText("Nenhum cliente parado no onboarding no momento.")).toBeTruthy();
    expect(screen.queryByText("Ongoing direto")).toBeNull();
    fireEvent.click(screen.getByTitle("Abrir Acme"));
    expect(ficha).toHaveBeenCalledWith("10");
    expect(screen.getByText("1 (100,0%)")).toBeTruthy(); // funil: 1 no Marco 1
  });
});
