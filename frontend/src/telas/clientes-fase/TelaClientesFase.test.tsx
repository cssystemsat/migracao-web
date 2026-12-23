import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelaClientesFase, type ClienteFase } from "./TelaClientesFase";
import { abrirModalNovoCliente } from "../config-ficha/abrirConfig";
import { abrirTransferirCarteira, irParaFicha } from "../../acoesApp";
import { listasClientesConhecidas } from "../../casca/listasClientes";

vi.mock("../config-ficha/abrirConfig", () => ({ abrirModalNovoCliente: vi.fn(), abrirModalImplantacaoCliente: vi.fn(), abrirModalMigracaoControle: vi.fn() }));

const CLIENTES: ClienteFase[] = [
  { id: 1, cliente: "Beta", idcentral: "10", estagio: "ongoing", csm: "Ana", vendedor: "Rui", momento: "Expansão", tem_implantacao: false },
  { id: 2, cliente: "Acme", idcentral: "9", estagio: "ongoing", csm: "Caio", tem_implantacao: false },
  { id: 3, cliente: "Onboarding SA", idcentral: "11", estagio: "onboarding", csm: "Ana" },
  { id: 4, cliente: "Churn", idcentral: "12", estagio: "ongoing", em_churn: true },
];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  document.body.dataset.usuarioPerfil = "adm";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url).startsWith("/api/responsaveis-filtro")) return resposta({ ok: true, nomes: ["Ana", "Caio", "Rui"] });
    return resposta({ ok: true, clientes: CLIENTES });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

const nomes = () => screen.getAllByRole("row").slice(1).map((tr) => tr.textContent);

describe("TelaClientesFase", () => {
  it("só os clientes da fase, sem churn, em ordem de nome; guarda a lista (busca global e Ficha)", async () => {
    render(<TelaClientesFase fase="ongoing" />);
    await screen.findByText("Acme");
    expect(screen.queryByText("Onboarding SA")).toBeNull();
    expect(screen.queryByText("Churn")).toBeNull();
    expect(nomes()[0]).toContain("Acme");
    expect(within(screen.getByText("Beta").closest("tr")!).getByText("Expansão")).toBeTruthy();
    expect(screen.getByText("2 de 2 clientes")).toBeTruthy();
    expect(listasClientesConhecidas()[3]).toEqual(CLIENTES.filter((c) => !c.em_churn));
  });

  it("filtros de busca, CS e Comercial; vazio explica como mover o cliente", async () => {
    render(<TelaClientesFase fase="ongoing" />);
    await screen.findByText("Acme");
    const select = (rotulo: string) =>
      screen.getByText(rotulo, { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
    fireEvent.change(select("CS"), { target: { value: "Ana" } });
    expect(screen.queryByText("Acme")).toBeNull();
    fireEvent.change(select("CS"), { target: { value: "" } });
    fireEvent.change(select("Comercial"), { target: { value: "Rui" } });
    expect(screen.queryByText("Acme")).toBeNull();
    fireEvent.change(select("Comercial"), { target: { value: "" } });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.getByText(/Nenhum cliente em Ongoing com esses filtros/)).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
  });

  it("linha abre a Ficha; Adicionar abre o modal na fase; admin liga o modo ⇄ e seleciona para transferir", async () => {
    const ficha = vi.fn();
    const novo = vi.mocked(abrirModalNovoCliente);
    novo.mockClear();
    const transferir = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    vi.mocked(abrirTransferirCarteira).mockImplementation(transferir as never);
    render(<TelaClientesFase fase="ongoing" />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByText("Acme"));
    expect(ficha).toHaveBeenCalledWith("9");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar cliente" }));
    expect(novo).toHaveBeenCalledWith("ongoing");
    expect(screen.queryByRole("checkbox")).toBeNull(); // só com o modo ligado
    const modo = screen.getByRole("button", { name: "Transferir responsável" });
    fireEvent.click(modo);
    fireEvent.click(screen.getByRole("checkbox", { name: /Selecionar Beta/ }));
    fireEvent.click(screen.getByRole("button", { name: "Transferir responsável (1)" }));
    expect(transferir).toHaveBeenCalledWith(expect.objectContaining({ tipo: "csm", clienteIds: [1] }));
    fireEvent.click(modo); // desligar esconde os checkboxes e limpa a seleção
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Transferir responsável \(/ })).toBeNull();
  });

  it("Visualização: sem Adicionar nem seleção", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<TelaClientesFase fase="ongoing" />);
    await screen.findByText("Acme");
    expect(screen.queryByRole("button", { name: "Adicionar cliente" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Transferir responsável" })).toBeNull();
  });
});
