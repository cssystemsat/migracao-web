import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControleMarcos } from "./ControleMarcos";
import type { ClienteMarcos } from "./marcos";
import { abrirModalImplantacaoCliente, abrirModalNovoCliente } from "../config-ficha/abrirConfig";
import { irParaFicha } from "../../acoesApp";
import { listasClientesConhecidas } from "../../casca/listasClientes";
import { recarregar } from "../../recargas";

vi.mock("../config-ficha/abrirConfig", () => ({ abrirModalNovoCliente: vi.fn(), abrirModalImplantacaoCliente: vi.fn(), abrirModalMigracaoControle: vi.fn() }));

const CLIENTES: ClienteMarcos[] = [
  { id: 1, cliente: "Acme", idcentral: "10", data_entrada: "2020-01-01", etapa: "marco-1", flag: "Red Flag",
    implantador: "Caio", csm: "Ana", ultima_acao_data: "2099-01-01", objetivo: "Telemetria", valor_contrato: 1500 },
  { id: 2, cliente: "Beta", idcentral: "9", data_entrada: "2099-01-01", etapa: "marco-2", csm: "Ana",
    ultima_acao_data: "2099-01-01", valor_contrato: 0 },
  { id: 3, cliente: "Sem ID", data_entrada: "2099-01-01", etapa: "concluido", ultima_acao_data: "2099-01-01", valor_contrato: 0 },
  { id: 4, cliente: "Só migração", tem_implantacao: false },
  { id: 5, cliente: "Churn", em_churn: true, etapa: "marco-1" },
];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const coluna = (titulo: string) => screen.getByRole("region", { name: titulo });

beforeEach(() => {
  document.body.dataset.usuarioPerfil = "operacao";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.startsWith("/api/responsaveis-filtro")) return resposta({ ok: true, nomes: ["Ana", "Caio"] });
    if (init?.method === "DELETE") return resposta({ ok: true });
    return resposta({ ok: true, clientes: CLIENTES });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("ControleMarcos", () => {
  it("Kanban: cada cliente na coluna do marco; sem só-Migração e churn; guarda a lista (busca global e Ficha)", async () => {
    render(<ControleMarcos />);
    await screen.findByText("Acme");
    expect(within(coluna("Marco 1 (7 dias)")).getByText("Acme")).toBeTruthy();
    expect(within(coluna("Marco 2 (21 dias)")).getByText("Beta")).toBeTruthy();
    expect(within(coluna("Concluídos")).getByText("Sem ID")).toBeTruthy();
    expect(screen.queryByText("Só migração")).toBeNull();
    expect(screen.queryByText("Churn")).toBeNull();
    expect(listasClientesConhecidas()[1]).toEqual(CLIENTES);
    // Card: selo, flag e responsável exibido (implantador em implantação).
    const card = screen.getByRole("button", { name: "Abrir Acme" });
    expect(within(card).getByText("Atrasado")).toBeTruthy();
    expect(within(card).getByText("Red Flag")).toBeTruthy();
    expect(within(card).getByText("Responsável: Caio")).toBeTruthy();
    expect(within(card).getByText("CS: Ana")).toBeTruthy();
    expect(within(screen.getByRole("button", { name: "Abrir Beta" })).getByText("Responsável: Sem implantador")).toBeTruthy();
  });

  it("barra de números filtra o board e mostra o filtro ativo", async () => {
    render(<ControleMarcos />);
    await screen.findByText("Acme");
    expect(screen.getByRole("button", { name: "Atrasados: 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Atrasados: 1" }));
    expect(screen.getByRole("button", { name: "Atrasados: 1" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("Beta")).toBeNull();
    expect(screen.getByText("Acme")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Atrasados: 1" }));
    expect(screen.getByText("Beta")).toBeTruthy();
  });

  it("card abre a Ficha; sem IdCentral não faz nada", async () => {
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<ControleMarcos />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Abrir Acme" }));
    expect(ficha).toHaveBeenCalledWith("10");
    fireEvent.keyDown(screen.getByRole("button", { name: "Abrir Sem ID" }), { key: "Enter" });
    expect(ficha).toHaveBeenCalledTimes(1);
  });

  it("Lista: colunas, IdCentral ordena como número, editar chama o modal antigo", async () => {
    const editar = vi.mocked(abrirModalImplantacaoCliente);
    editar.mockClear();
    render(<ControleMarcos />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    const acme = screen.getByText("Acme").closest("tr")!;
    expect(within(acme).getByText("Telemetria")).toBeTruthy();
    expect(within(acme).getByText("Marco 1 (7 dias)")).toBeTruthy();
    expect(within(acme).getByText("Em andamento")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /IdCentral/ }));
    const nomes = screen.getAllByRole("row").slice(1).map((tr) => within(tr).getAllByRole("cell")[1].textContent);
    expect(nomes).toEqual(["Beta", "Acme", "Sem ID"]);
    fireEvent.click(within(acme).getByRole("button", { name: "Editar Acme" }));
    expect(editar).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    // A visão escolhida continua na próxima abertura (guardada no módulo).
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
  });

  it("filtros Responsável (implantador) e CS (marcos); Adicionar abre o modal em Onboarding", async () => {
    const novo = vi.mocked(abrirModalNovoCliente);
    novo.mockClear();
    render(<ControleMarcos />);
    await screen.findByText("Acme");
    await screen.findAllByRole("option", { name: "Caio" });
    const filtro = (rotulo: string) => screen.getByText(rotulo, { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
    fireEvent.change(filtro("CS"), { target: { value: "Ana" } });
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.getByText("Beta")).toBeTruthy();
    expect(screen.queryByText("Sem ID")).toBeNull();
    fireEvent.change(filtro("CS"), { target: { value: "" } });
    const select = filtro("Responsável");
    fireEvent.change(select, { target: { value: "Caio" } });
    expect(screen.queryByText("Beta")).toBeNull();
    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar cliente" }));
    expect(novo).toHaveBeenCalledWith("onboarding");
  });

  it("Visualização não vê Adicionar, Importar, editar nem excluir", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<ControleMarcos />);
    await screen.findByText("Acme");
    expect(screen.queryByRole("button", { name: "Adicionar cliente" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Importar planilha" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
  });

  it("recarregar (salvar o cliente, importar planilha) busca a lista de novo", async () => {
    render(<ControleMarcos />);
    await screen.findByText("Acme");
    const antes = vi.mocked(fetch).mock.calls.filter(([u]) => String(u) === "/api/clientes").length;
    void recarregar("controle-marcos");
    await vi.waitFor(() => {
      expect(vi.mocked(fetch).mock.calls.filter(([u]) => String(u) === "/api/clientes").length).toBe(antes + 1);
    });
  });
});
