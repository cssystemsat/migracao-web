import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControleMigracao } from "./ControleMigracao";
import type { MigracaoControle } from "./dados";
import { abrirTelaVeiculos } from "./veiculos/TelaVeiculos";
import { abrirModalMigracaoControle } from "../config-ficha/abrirConfig";
import { irParaFicha } from "../../acoesApp";
import { recarregar } from "../../recargas";

vi.mock("./veiculos/TelaVeiculos", () => ({ abrirTelaVeiculos: vi.fn() }));
vi.mock("../config-ficha/abrirConfig", () => ({ abrirModalNovoCliente: vi.fn(), abrirModalImplantacaoCliente: vi.fn(), abrirModalMigracaoControle: vi.fn() }));

const MIGRACOES: MigracaoControle[] = [
  { id: 1, migracao_id: 1, cliente_id: 10, nome: "Acme", idcentral: "100", cs: "Ana", responsavel_operacional: "João",
    etapa: "analise", plataforma_origem: "Rastrosat", placas_migradas: 5, placas_total: 10, percentual_migracao: 50 },
  { id: 2, migracao_id: 2, cliente_id: 20, nome: "Beta", idcentral: "200", cs: "Caio", etapa: "paralisada",
    motivo_paralisacao: "Cliente pediu pausa" },
  { id: 3, migracao_id: 3, cliente_id: null, fora_crm: true, nome: "Fora Ltda", etapa: "comando_enviado" },
  { id: 4, migracao_id: 4, cliente_id: 40, nome: "Sem ID", idcentral: "", etapa: "conferencia" },
];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const coluna = (titulo: string) => screen.getByRole("region", { name: titulo });
const chamadas = (filtro: (url: string, init?: RequestInit) => boolean) =>
  vi.mocked(fetch).mock.calls.filter(([u, i]) => filtro(String(u), i as RequestInit | undefined));

beforeEach(() => {
  document.body.dataset.usuarioPerfil = "adm";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.startsWith("/api/responsaveis-filtro")) return resposta({ ok: true, nomes: ["Ana", "Caio", "Edu"] });
    if (init?.method === "POST") return resposta({ ok: true });
    if (u === "/api/clientes") {
      return resposta({ ok: true, clientes: [
        { id: 10, cliente: "Acme", idcentral: "100", tem_implantacao: false, estagio: "ongoing" },
        { id: 50, cliente: "Novo Cliente", idcentral: "500", tem_implantacao: false, estagio: "onboarding" },
      ] });
    }
    return resposta({ ok: true, clientes: MIGRACOES });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("ControleMigracao", () => {
  it("Kanban: cada migração na coluna da etapa, com o card e a barra de números", async () => {
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    expect(within(coluna("Análise / Coleta de Dados")).getByText("Acme")).toBeTruthy();
    expect(within(coluna("Paralisada")).getByText("Beta")).toBeTruthy();
    expect(within(coluna("Comando enviado")).getByText("Fora Ltda")).toBeTruthy();
    const acme = screen.getByRole("button", { name: "Abrir Acme" });
    expect(within(acme).getByText("CSM: Ana")).toBeTruthy();
    expect(within(acme).getByText("João")).toBeTruthy();
    expect(within(acme).getByText("5/10 placas migradas (50%)")).toBeTruthy();
    expect(within(screen.getByRole("button", { name: "Abrir Beta" })).getByText("Cliente pediu pausa")).toBeTruthy();
    expect(within(screen.getByRole("button", { name: "Abrir Fora Ltda" })).getByText("Fora do CRM")).toBeTruthy();
    expect(screen.getByText("Paralisadas", { selector: ".kmarcos-stat-rotulo" }).nextElementSibling?.textContent).toBe("1");
  });

  it("clique: Ficha na aba Migração; sem IdCentral, veículos; fora do CRM, o resumo", async () => {
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Abrir Acme" }));
    expect(ficha).toHaveBeenCalledWith("100", "migracao");
    fireEvent.keyDown(screen.getByRole("button", { name: "Abrir Sem ID" }), { key: "Enter" });
    expect(abrirTelaVeiculos).toHaveBeenCalledWith({ clienteId: 40, migracaoId: 4, titulo: "Sem ID" });
    fireEvent.click(screen.getByRole("button", { name: "Abrir Fora Ltda" }));
    const modal = screen.getByRole("dialog");
    expect(within(modal).getByText(/não está no CRM/)).toBeTruthy();
    expect(within(modal).getByText("Comando enviado")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Cancelar migração" }));
    fireEvent.change(within(modal).getByLabelText("Motivo do cancelamento"), { target: { value: "Desistiu" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar cancelamento" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [[url, init]] = chamadas((u) => u === "/api/migracoes/3/cancelar");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ motivo: "Desistiu" });
    expect(url).toBe("/api/migracoes/3/cancelar");
  });

  it("arrastar para outra coluna grava a etapa; para Paralisada pede o motivo antes", async () => {
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    const dataTransfer = { setData: vi.fn(), effectAllowed: "" };
    const card = screen.getByRole("button", { name: "Abrir Acme" });
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(coluna("Conferência e Reenvio"), { dataTransfer });
    fireEvent.drop(coluna("Conferência e Reenvio"), { dataTransfer });
    await vi.waitFor(() => expect(chamadas((u) => u.endsWith("/etapa"))).toHaveLength(1));
    const [[url, init]] = chamadas((u) => u.endsWith("/etapa"));
    expect(url).toBe("/api/clientes/10/migracoes/1/etapa");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ etapa: "conferencia", motivo: "" });

    fireEvent.dragStart(screen.getByRole("button", { name: "Abrir Acme" }), { dataTransfer });
    fireEvent.drop(coluna("Paralisada"), { dataTransfer });
    const modal = await screen.findByRole("dialog", { name: "Paralisar migração" });
    fireEvent.click(within(modal).getByRole("button", { name: "Paralisar" }));
    expect(within(modal).getByRole("alert").textContent).toMatch(/Informe por que/);
    fireEvent.change(within(modal).getByRole("textbox"), { target: { value: "Aguardando acesso" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Paralisar" }));
    await vi.waitFor(() => expect(chamadas((u) => u.endsWith("/etapa"))).toHaveLength(2));
    expect(JSON.parse(String((chamadas((u) => u.endsWith("/etapa"))[1][1] as RequestInit).body)))
      .toEqual({ etapa: "paralisada", motivo: "Aguardando acesso" });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("Lista: colunas, engrenagem abre o modal antigo e a lixeira cancela", async () => {
    const config = vi.mocked(abrirModalMigracaoControle);
    config.mockClear();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(window, "prompt").mockReturnValue("Sem tempo");
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    const linha = screen.getByText("Acme").closest("tr")!;
    expect(within(linha).getByText("Rastrosat")).toBeTruthy();
    expect(within(linha).getByText("50%")).toBeTruthy();
    // Fora do CRM não tem engrenagem.
    expect(within(screen.getByText("Fora Ltda").closest("tr")!).queryByRole("button", { name: /Configurar/ })).toBeNull();
    fireEvent.click(within(linha).getByRole("button", { name: "Configurar a migração de Acme" }));
    expect(config).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    fireEvent.click(within(linha).getByRole("button", { name: "Cancelar a migração de Acme" }));
    await vi.waitFor(() => expect(chamadas((u) => u.endsWith("/cancelar"))).toHaveLength(1));
    const [[url, init]] = chamadas((u) => u.endsWith("/cancelar"));
    expect(url).toBe("/api/clientes/10/migracoes/1/cancelar");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ motivo: "Sem tempo" });
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
  });

  it("filtros de responsável (inclusive 'Sem responsável') e CSM", async () => {
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    const select = (rotulo: string) =>
      screen.getByText(rotulo, { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
    fireEvent.change(select("Responsável"), { target: { value: "__sem__" } });
    expect(screen.queryByText("Acme")).toBeNull();
    expect(screen.getByText("Beta")).toBeTruthy();
    fireEvent.change(select("Responsável"), { target: { value: "" } });
    await screen.findByRole("option", { name: "Edu" });
    fireEvent.change(select("CSM"), { target: { value: "Ana" } });
    expect(screen.queryByText("Beta")).toBeNull();
    fireEvent.change(select("CSM"), { target: { value: "" } });
  });

  it("Adicionar migração: cliente com migração ativa fica desabilitado; escolher cria e recarrega", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar migração" }));
    const modal = await screen.findByRole("dialog", { name: "Adicionar migração" });
    const acme = (await within(modal).findByText("Acme")).closest("button")!;
    expect(acme.disabled).toBe(true);
    expect(within(acme).getByText("Migração em andamento")).toBeTruthy();
    fireEvent.change(within(modal).getByRole("searchbox"), { target: { value: "novo" } });
    expect(within(modal).queryByText("Acme")).toBeNull();
    const antes = chamadas((u) => u === "/api/migracao/clientes").length;
    fireEvent.click(within(modal).getByText("Novo Cliente").closest("button")!);
    await vi.waitFor(() => expect(chamadas((u, i) => u === "/api/clientes/50/migracoes" && i?.method === "POST")).toHaveLength(1));
    await vi.waitFor(() => expect(chamadas((u) => u === "/api/migracao/clientes").length).toBe(antes + 1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Visualização: sem Adicionar, sem ações na lista e sem arrastar", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    expect(screen.queryByRole("button", { name: "+ Adicionar migração" })).toBeNull();
    expect(screen.getByRole("button", { name: "Abrir Acme" }).getAttribute("draggable")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    expect(screen.queryByRole("button", { name: /Cancelar a migração/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
  });

  it("recarregar pelo JS antigo busca a lista de novo", async () => {
    render(<ControleMigracao />);
    await screen.findByText("Acme");
    const antes = chamadas((u) => u === "/api/migracao/clientes").length;
    void recarregar("controle-migracao");
    await vi.waitFor(() => expect(chamadas((u) => u === "/api/migracao/clientes").length).toBe(antes + 1));
  });
});
