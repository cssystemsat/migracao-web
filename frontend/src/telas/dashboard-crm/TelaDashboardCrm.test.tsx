import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TelaDashboardCrm } from "./TelaDashboardCrm";
import { abrirClientesCrmFiltrados } from "../../acoesApp";

const DADOS = {
  ok: true, total: 20, em_implantacao: 3, por_estagio: { onboarding: 8, ongoing: 12 }, valor_contrato_total: 2000,
  por_csm: { Bia: 5, Ana: 9, "Sem CS definido": 6 }, por_vendedor: { Caio: 20 },
  por_csm_fase: { Bia: { implantacao: 1, onboarding: 2, ongoing: 2 }, Ana: { ongoing: 9 } },
  por_uf: {
    geral: { SP: 6, MG: 2, RJ: 1, PR: 1, SC: 1, RS: 1, BA: 1, PE: 1 },
    implantacao: {}, onboarding: { MG: 1 }, ongoing: { SP: 6 },
  },
};

let ponte: Mock<(filtro: object) => void>;

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    new Response(JSON.stringify(DADOS), { status: 200, headers: { "Content-Type": "application/json" } }));
  ponte = vi.fn<(filtro: object) => void>();
  vi.mocked(abrirClientesCrmFiltrados).mockImplementation(ponte as never);
});
afterEach(() => vi.restoreAllMocks());

const valorDoTile = (rotulo: string) => screen.getByText(rotulo).parentElement!.querySelector(".stat-tile-valor")!;

async function abrir() {
  const r = render(<TelaDashboardCrm />);
  await screen.findByText("Bia");
  return r;
}

describe("TelaDashboardCrm", () => {
  it("renderiza tiles, fases e o aviso de sem CS", async () => {
    await abrir();
    expect(valorDoTile("Clientes ativos").textContent).toBe("20");
    const moeda = valorDoTile("Valor total em contrato") as HTMLElement;
    expect(moeda.className).toContain("stat-tile-valor-moeda");
    expect(moeda.title).toBe(moeda.textContent);
    expect(valorDoTile("Ticket médio").textContent).toMatch(/R\$\s*100,00/);
    expect(screen.getByText("Valor em contrato ÷ clientes ativos")).toBeInTheDocument();
    expect(screen.getByText("15,0% da carteira")).toBeInTheDocument();
    expect(screen.getByText("6 clientes sem CS definido.")).toBeInTheDocument();
    expect(screen.queryByText(/sem comercial definido/)).toBeNull();
    expect(screen.queryByText("Sem CS definido")).toBeNull();
  });

  it("cliques chamam a ponte com os filtros certos", async () => {
    await abrir();
    fireEvent.click(screen.getByTitle("Ver clientes em Onboarding"));
    expect(ponte).toHaveBeenLastCalledWith({ estagio: "onboarding" });
    fireEvent.click(screen.getByTitle("Ver clientes de Bia"));
    expect(ponte).toHaveBeenLastCalledWith({ csm: "Bia" });
    fireEvent.click(screen.getByTitle("Ver clientes de Caio"));
    expect(ponte).toHaveBeenLastCalledWith({ vendedor: "Caio" });
    fireEvent.click(screen.getByRole("button", { name: "Ver clientes" }));
    expect(ponte).toHaveBeenLastCalledWith({ csm: "__sem_csm__" });
    fireEvent.click(screen.getByTitle("Ver clientes de SP"));
    expect(ponte).toHaveBeenLastCalledWith({ uf: "SP", estagio: "" });
  });

  it("aba do mapa: top estados, resto, bolha e vazio", async () => {
    const { container } = await abrir();
    expect(screen.getByText("clientes em 8 estados")).toBeInTheDocument();
    expect(screen.getByText("Mais 2 estados somam 2 clientes (14,3%).")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Onboarding" }));
    expect(container.querySelector(".crm-mapa-card")!.className).toContain("fase-onboarding");
    expect(screen.getByText("clientes em Onboarding, em 1 estado")).toBeInTheDocument();
    fireEvent.click(container.querySelector(".crm-mapa-bolha")!);
    expect(ponte).toHaveBeenLastCalledWith({ uf: "MG", estagio: "onboarding" });
    fireEvent.click(screen.getByTitle("Ver clientes de MG"));
    expect(ponte).toHaveBeenLastCalledWith({ uf: "MG", estagio: "onboarding" });

    fireEvent.click(screen.getByRole("tab", { name: "Implantação" }));
    expect(screen.getByText("Nenhum cliente com estado cadastrado nessa etapa ainda.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Todas" }));
  });
});
