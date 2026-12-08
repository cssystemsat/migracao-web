import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PainelUrsQueda } from "./PainelUrsQueda";

function json(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

function cliente(nome: string, pct: number, inicio: number, fim: number) {
  return { cliente_id: inicio, idcentral: `id-${nome}`, cliente: nome, grupo: "ongoing", pct, inicio, fim,
    inicio_data: "2026-11-01", fim_data: "2026-12-08" };
}

function simular(painel: unknown) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ok: true, painel }));
}

describe("PainelUrsQueda", () => {
  beforeEach(() => localStorage.clear());

  it("lista da maior queda para a menor, com % e URs antes → depois", async () => {
    const fetch = simular({ clientes: [cliente("Alfa", -32.5, 120, 81), cliente("Beta", -8, 50, 46)],
      total: 7, sem_medicao: 2, janela_dias: 30 });
    render(<PainelUrsQueda responsavel="Ana" />);
    expect(await screen.findByText("Alfa")).toBeInTheDocument();
    expect(String(fetch.mock.calls[0][0])).toContain("responsavel=Ana");
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("data-cliente"))).toEqual(["Alfa", "Beta"]);
    expect(screen.getByText("−32,5%")).toHaveClass("queda-forte");
    expect(screen.getByText("−8%")).toHaveClass("queda-leve");
    expect(screen.getByText("120 → 81 URs atualizadas")).toBeInTheDocument();
    expect(screen.getByText("7 em queda")).toBeInTheDocument();
    expect(screen.getByText(/mostrando 2 de 7 · 2 sem medição/)).toBeInTheDocument();
  });

  it("sem queda: mensagem de tudo certo", async () => {
    simular({ clientes: [], total: 0, sem_medicao: 0, janela_dias: 30 });
    render(<PainelUrsQueda responsavel="Ana" />);
    expect(await screen.findByText("Nenhum cliente em queda")).toBeInTheDocument();
  });
});
