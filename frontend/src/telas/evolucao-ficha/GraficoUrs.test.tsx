import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GraficoUrs } from "./GraficoUrs";

function json(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("GraficoUrs", () => {
  it("busca com o período do seletor do card URs", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({
      ok: true, dias: null, inicio: "2026-01-01", fim: "2026-12-08", medicoes: 1,
      pontos: [{ data: "2026-01-01", total: 10, atualizadas: 8, sem_comunicacao: 2, pct_desatualizadas: 20,
        medido_em: "2026-01-01" }],
    }));
    render(<GraficoUrs clienteId={7} periodo="tudo" />);
    expect(await screen.findByText("Todo o histórico")).toBeInTheDocument();
    expect(String(fetch.mock.calls[0][0])).toBe("/api/clientes/7/evolucao/urs?dias=tudo");
    expect(screen.getByText("Total da base")).toBeInTheDocument();
  });

  it("sem medição: estado vazio próprio", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({
      ok: true, dias: 30, inicio: "2026-11-08", fim: "2026-12-08", pontos: [], medicoes: 0 }));
    render(<GraficoUrs clienteId={7} periodo={30} />);
    expect(await screen.findByText("Sem histórico ainda")).toBeInTheDocument();
  });

  it("erro na API não quebra a tela", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("rede"));
    render(<GraficoUrs clienteId={7} periodo={30} />);
    expect(await screen.findByText(/Não foi possível carregar/)).toBeInTheDocument();
  });
});
