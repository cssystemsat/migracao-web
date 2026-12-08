import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { prepararSerieFinanceira, rotuloMes } from "./dados";
import { GraficoFinanceiro } from "./GraficoFinanceiro";

function json(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const vazio = (mes: string) => ({ mes, boleto: null, minimo: null, origem: null, mes_contrato: null });

describe("GraficoFinanceiro", () => {
  it("mostra o mínimo atual e marca a legenda de estimado", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({
      ok: true, tem_dados: true, minimo_atual: 1000,
      meses: [vazio("2026-11"), { mes: "2026-12", boleto: 900, minimo: null, origem: "estimado", mes_contrato: 2 }],
    }));
    render(<GraficoFinanceiro clienteId={5} />);
    expect(await screen.findByText(/mínimo atual R\$\s?1\.000,00/)).toBeInTheDocument();
    expect(screen.getByText("Estimado (mês de contrato)")).toBeInTheDocument();
  });

  it("sem nenhum valor: estado vazio próprio", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({
      ok: true, tem_dados: false, minimo_atual: null, meses: [vazio("2026-12")] }));
    render(<GraficoFinanceiro clienteId={5} />);
    expect(await screen.findByText("Sem histórico ainda")).toBeInTheDocument();
  });
});

describe("prepararSerieFinanceira", () => {
  it("separa registro e estimado e mantém o mês vazio", () => {
    const s = prepararSerieFinanceira([
      vazio("2026-10"),
      { mes: "2026-11", boleto: 10, minimo: 5, origem: "registro", mes_contrato: null },
      { mes: "2026-12", boleto: 20, minimo: null, origem: "estimado", mes_contrato: 3 },
    ]);
    expect(s.map((p) => [p.rotulo, p.boletoRegistro, p.boletoEstimado])).toEqual([
      ["out/26", null, null], ["nov/26", 10, null], ["dez/26", null, 20]]);
    expect(rotuloMes("2027-01")).toBe("jan/27");
  });
});
