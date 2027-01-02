import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelaClientesCrm } from "./TelaClientesCrm";
import type { ClienteCrm } from "./dados";
import { abrirModalNovoCliente } from "../config-ficha/abrirConfig";
import { abrirTransferirCarteira, irParaFicha } from "../../acoesApp";

vi.mock("../config-ficha/abrirConfig", () => ({ abrirModalNovoCliente: vi.fn(), abrirModalImplantacaoCliente: vi.fn(), abrirModalMigracaoControle: vi.fn() }));

const CLIENTES: ClienteCrm[] = [
  { id: 1, cliente: "Acme", idcentral: "10", estado: "MG", csm: "Ana", vendedor: "Rui", estagio: "ongoing", tem_implantacao: false, data_entrada: "2026-01-05" },
  { id: 2, cliente: "Beta", idcentral: "9", estado: "SP", csm: null, vendedor: null, tem_implantacao: true, implantador: "Caio" },
  { id: 3, cliente: "Gama", idcentral: "30", estado: "RJ", csm: "Ana", em_churn: true },
];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const select = (rotulo: string) =>
  screen.getByText(rotulo, { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
const linhas = () => screen.getAllByRole("row").slice(1).map((tr) => within(tr).getAllByRole("cell")
  .map((td) => td.textContent).filter(Boolean)[0]);

beforeEach(() => {
  document.body.dataset.usuarioPerfil = "operacao";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    if (u.startsWith("/api/responsaveis-filtro")) return resposta({ ok: true, nomes: u.includes("comercial") ? ["Lia"] : ["Zeca"] });
    return resposta({ ok: true, clientes: CLIENTES });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("TelaClientesCrm", () => {
  it("lista os ativos (sem churn) com fase e responsável exibidos", async () => {
    render(<TelaClientesCrm filtrosIniciais={{}} />);
    await screen.findByText("Acme");
    expect(screen.queryByText("Gama")).toBeNull();
    expect(screen.queryByText(/de 2 clientes/)).toBeNull();
    const beta = screen.getByText("Beta").closest("tr")!;
    expect(within(beta).getByText("Implantação")).toBeTruthy();
    expect(within(beta).getByText("Caio")).toBeTruthy();
    expect(screen.getByText("05/01/2026")).toBeTruthy();
  });

  it("filtros: Responsável com 'Sem CSM' e nomes com carteira; Comercial", async () => {
    render(<TelaClientesCrm filtrosIniciais={{}} />);
    await screen.findByText("Acme");
    await screen.findByRole("option", { name: "Zeca" });
    expect(within(select("Responsável")).getByRole("option", { name: "Sem CSM" })).toBeTruthy();
    fireEvent.change(select("Responsável"), { target: { value: "__sem_csm__" } });
    expect(screen.queryByText("Acme")).toBeNull();
    expect(screen.getByText("Beta")).toBeTruthy();
    fireEvent.change(select("Responsável"), { target: { value: "" } });
    fireEvent.change(select("Comercial"), { target: { value: "Rui" } });
    expect(screen.queryByText("Beta")).toBeNull();
  });

  it("filtros iniciais (ponte do Dashboard) entram mesmo fora das opções", async () => {
    render(<TelaClientesCrm filtrosIniciais={{ estado: "SP" }} />);
    await screen.findByText("Beta");
    expect(screen.queryByText("Acme")).toBeNull();
    expect(select("Estado").value).toBe("SP");
  });

  it("ordena IdCentral como número e a linha abre a Ficha", async () => {
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<TelaClientesCrm filtrosIniciais={{}} />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: /IdCentral/ }));
    expect(linhas()).toEqual(["Beta", "Acme"]);
    fireEvent.click(screen.getByText("Acme"));
    expect(ficha).toHaveBeenCalledWith("10");
  });

  it("Adicionar cliente usa a etapa do filtro (sem filtro, Onboarding)", async () => {
    const novo = vi.mocked(abrirModalNovoCliente);
    novo.mockClear();
    render(<TelaClientesCrm filtrosIniciais={{}} />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar cliente" }));
    expect(novo).toHaveBeenLastCalledWith("onboarding");
    fireEvent.change(select("Etapa"), { target: { value: "ongoing" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar cliente" }));
    expect(novo).toHaveBeenLastCalledWith("ongoing");
  });

  it("Visualização não vê Adicionar; só admin vê Transferir", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<TelaClientesCrm filtrosIniciais={{}} />);
    await screen.findByText("Acme");
    expect(screen.queryByRole("button", { name: "Adicionar cliente" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Transferir responsável" })).toBeNull();
  });

  it("admin: modo transferir mostra checkbox; selecionar não abre a Ficha e chama o modal", async () => {
    document.body.dataset.usuarioPerfil = "adm";
    const ficha = vi.fn();
    const transferir = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    vi.mocked(abrirTransferirCarteira).mockImplementation(transferir as never);
    render(<TelaClientesCrm filtrosIniciais={{}} />);
    await screen.findByText("Acme");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Transferir responsável" }));
    const caixa = screen.getByRole("checkbox", { name: /Beta/ });
    fireEvent.click(caixa);
    fireEvent.click(caixa.closest("td")!); // a célula também alterna, sem abrir a Ficha
    fireEvent.click(caixa.closest("td")!);
    expect(ficha).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Transferir responsável (1)" }));
    expect(transferir).toHaveBeenCalledWith(expect.objectContaining({ tipo: "implantador", clienteIds: [2] }));
    // Desligar o modo limpa a seleção.
    fireEvent.click(screen.getByRole("button", { name: "Transferir responsável" }));
    expect(screen.queryByRole("button", { name: /Transferir responsável \(/ })).toBeNull();
  });
});
