import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PainelHealth } from "./PainelHealth";

function json(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

function cliente(nome: string, score: number, cor: string) {
  return { cliente_id: score, idcentral: `id-${nome}`, cliente: nome, fase: "ongoing", fase_rotulo: "Ongoing",
    score, cor, data: "2026-12-09" };
}

const CHEIO = {
  media: 62, cor_media: "ambar", total_com_score: 8, sem_score: 3,
  piores: [cliente("Zeta", 12, "vermelho"), cliente("Beta", 55, "ambar")],
  melhores: [cliente("Alfa", 97, "verde")],
  limites: { verde_min: 80, ambar_min: 50 },
};

function simular(corpo: unknown) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ok: true, ...(corpo as object) }));
}

describe("PainelHealth", () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it("média colorida, piores por padrão e troca para melhores", async () => {
    const fetch = simular(CHEIO);
    render(<PainelHealth />);
    expect(await screen.findByText("62")).toHaveClass("health-painel-media-num", "ambar");
    expect(String(fetch.mock.calls[0][0])).toContain("/api/meu-painel/health");
    expect(screen.getByText("média de 8 clientes")).toBeInTheDocument();
    expect(screen.getByText("média 62")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Piores" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("data-cliente"))).toEqual(["Zeta", "Beta"]);
    expect(screen.getByText("12")).toHaveClass("health-painel-selo", "vermelho");
    expect(screen.getAllByText("Ongoing")).toHaveLength(2);
    expect(screen.getByText("3 sem score")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Melhores" }));
    expect(screen.getByRole("button", { name: "Melhores" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("data-cliente"))).toEqual(["Alfa"]);
  });

  it("nome leva para a Ficha", async () => {
    simular(CHEIO);
    const irParaFicha = vi.fn();
    window.irParaFicha = irParaFicha;
    render(<PainelHealth />);
    fireEvent.click(await screen.findByRole("button", { name: "Zeta" }));
    expect(irParaFicha).toHaveBeenCalledWith("id-Zeta");
    delete window.irParaFicha;
  });

  it("carteira sem score: mensagem de vazio, sem rodapé quando todos têm score", async () => {
    simular({ ...CHEIO, media: null, cor_media: null, total_com_score: 0, sem_score: 0, piores: [], melhores: [] });
    render(<PainelHealth />);
    expect(await screen.findByText("Ainda sem Health Score calculado para seus clientes")).toBeInTheDocument();
    expect(screen.queryByText(/sem score/)).not.toBeInTheDocument();
  });

  it("erro: tenta de novo", async () => {
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ ok: false, error: "x" }))
      .mockResolvedValueOnce(json({ ok: true, ...CHEIO }));
    render(<PainelHealth />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("62")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
