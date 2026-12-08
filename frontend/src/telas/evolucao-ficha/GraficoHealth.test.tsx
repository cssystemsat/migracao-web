import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { prepararSerieHealth, subtituloHealth } from "./dados";
import { GraficoHealth } from "./GraficoHealth";

function json(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const base = { fase: "onboarding", fase_rotulo: "Onboarding", faixas: { verde_min: 80, ambar_min: 60 } };

describe("GraficoHealth", () => {
  it("subtítulo com fase e meta; legenda da meta só com meta", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({
      ok: true, ...base, meta: 80, registros: [{ data: "2026-12-08", score: 72, origem: "sistema", fase: "onboarding" }],
    }));
    render(<GraficoHealth clienteId={3} />);
    expect(await screen.findByText("Onboarding · meta 80 pts")).toBeInTheDocument();
    expect(screen.getByText("Meta da fase")).toBeInTheDocument();
    expect(screen.queryByText("Saude (planilha)")).not.toBeInTheDocument();
  });

  it("sem registro: estado vazio próprio", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ok: true, ...base, meta: null, registros: [] }));
    render(<GraficoHealth clienteId={3} />);
    expect(await screen.findByText("Sem histórico ainda")).toBeInTheDocument();
    expect(screen.getByText("Onboarding · sem meta configurada")).toBeInTheDocument();
  });
});

describe("prepararSerieHealth", () => {
  it("junta sistema e planilha da mesma data, em ordem", () => {
    const serie = prepararSerieHealth([
      { data: "2026-12-08", score: 70, origem: "sistema", fase: "ongoing" },
      { data: "2026-12-01", score: 97, origem: "planilha", fase: "ongoing" },
      { data: "2026-12-08", score: 90, origem: "planilha", fase: "ongoing" },
    ]);
    expect(serie.map((p) => [p.data, p.sistema, p.planilha])).toEqual([
      ["2026-12-01", null, 97], ["2026-12-08", 70, 90]]);
  });

  it("subtítulo", () => {
    expect(subtituloHealth({ fase_rotulo: "Ongoing", meta: null })).toBe("Ongoing · sem meta configurada");
  });
});
