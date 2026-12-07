import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TelaDashboardCrm } from "./TelaDashboardCrm";

const DADOS = {
  ok: true, total: 20, em_implantacao: 3, por_estagio: { onboarding: 8, ongoing: 12 }, valor_contrato_total: 1234.5,
  por_csm: { Bia: 5, Ana: 9 }, por_vendedor: {},
  por_uf: { geral: { SP: 6, MG: 2 }, implantacao: {}, onboarding: { MG: 1 }, ongoing: { SP: 6 } },
};

function simular() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    new Response(JSON.stringify(DADOS), { status: 200, headers: { "Content-Type": "application/json" } }));
}

const valorDoTile = (rotulo: string) => screen.getByText(rotulo).parentElement!.querySelector(".stat-tile-valor")!;

afterEach(() => vi.restoreAllMocks());

describe("TelaDashboardCrm", () => {
  it("renderiza tiles, barra e rankings", async () => {
    simular();
    render(<TelaDashboardCrm />);
    expect(await screen.findByText("Bia")).toBeInTheDocument();
    expect(valorDoTile("Total de clientes").textContent).toBe("20");
    expect(valorDoTile("Em implantação").textContent).toBe("3");
    expect(valorDoTile("Em onboarding").textContent).toBe("5");
    expect(valorDoTile("Em ongoing").textContent).toBe("12");
    const moeda = valorDoTile("Valor total em contrato") as HTMLElement;
    expect(moeda.className).toContain("stat-tile-valor-moeda");
    expect(moeda.title).toBe(moeda.textContent);
    expect(moeda.style.getPropertyValue("--chars")).not.toBe("");
    expect(screen.getByText("3 (15.0%)")).toBeInTheDocument();
    expect(screen.getByText("Sem dados.")).toBeInTheDocument();
  });

  it("troca de aba do mapa e clique na bolha chama a ponte", async () => {
    simular();
    const ponte = vi.fn();
    window.abrirClientesCrmFiltrados = ponte;
    const { container } = render(<TelaDashboardCrm />);
    await screen.findByText("Bia");
    expect(screen.getByText("Distribuição — Geral")).toBeInTheDocument();
    expect(container.querySelectorAll(".crm-mapa-bolha")).toHaveLength(2);

    fireEvent.click(container.querySelector(".crm-mapa-bolha[title='SP: 6 clientes']")!);
    expect(ponte).toHaveBeenLastCalledWith({ uf: "SP", estagio: "" });

    fireEvent.click(screen.getByRole("button", { name: "Onboarding" }));
    expect(screen.getByText("Distribuição — Onboarding")).toBeInTheDocument();
    const bolha = container.querySelector(".crm-mapa-bolha")!;
    expect(bolha.getAttribute("title")).toBe("MG: 1 cliente");
    fireEvent.click(bolha);
    expect(ponte).toHaveBeenLastCalledWith({ uf: "MG", estagio: "onboarding" });

    fireEvent.click(screen.getByRole("button", { name: "Implantação" }));
    expect(screen.getByText("Nenhum cliente com estado cadastrado nessa etapa ainda.")).toBeInTheDocument();
    const tiles = container.querySelector(".crm-mapa-tiles")!;
    expect(within(tiles as HTMLElement).getAllByText("–")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Geral" }));
  });
});
