import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelaNps } from "./TelaNps";

const cliente = (nome: string, csm: string) => ({
  nome, idcentral: nome.toLowerCase(), csm, implantador: "", tem_implantacao: true, implantado: true,
});

const DADOS = {
  ok: true,
  avaliacoes: [
    { wootric_id: 1, score: 10, texto: "Excelente", email: "a@x", idcentral: "1", criado_em: "2026-12-10T12:00:00+00:00",
      cliente: cliente("Acme", "Bia"), anterior: null },
    { wootric_id: 2, score: 3, texto: "", email: "", idcentral: "2", criado_em: null,
      cliente: cliente("Beta", "Ana"), anterior: null },
    { wootric_id: 3, score: 8, texto: "Ok", email: "", idcentral: "999", criado_em: null, cliente: null, anterior: null },
  ],
  atual: { total: 3, nps: 0, detratores: 1, passivos: 1, promotores: 1, pct_detratores: 33.3, pct_passivos: 33.3, pct_promotores: 33.3 },
  anterior: { total: 2, nps: -50, detratores: 1, passivos: 1, promotores: 0, pct_detratores: 50, pct_passivos: 50, pct_promotores: 0 },
};

const DASHBOARD = {
  ok: true,
  mensal: [{ mes: "2026-11", total: 0, nps: null }, { mes: "2026-12", total: 3, nps: 0 }],
  nunca_avaliaram: [{ nome: "Gama", idcentral: "gama", codigo: "300", responsavel: "Bia", em_implantacao: false, estagio: "ongoing" }],
};

let urls: string[];

beforeEach(() => {
  urls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    urls.push(String(url));
    const u = String(url);
    const corpo = u.startsWith("/api/responsaveis-filtro") ? { ok: true, nomes: ["Carla"] }
      : u.startsWith("/api/nps/dashboard") ? DASHBOARD : DADOS;
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => vi.restoreAllMocks());

const cartao = (rotulo: string) => screen.getByText(rotulo, { selector: ".nps-cartao-rotulo" }).closest("button")!;

describe("TelaNps", () => {
  it("mostra cartões com variação, lista e abre a Ficha", async () => {
    const irParaFicha = vi.fn();
    window.irParaFicha = irParaFicha;
    render(<TelaNps />);
    await screen.findByText("Acme");
    expect(screen.getByText("3 avaliações exibidas · mais recentes primeiro.")).toBeTruthy();
    expect(cartao("NPS").querySelector("strong")!.textContent).toBe("0");
    expect(cartao("NPS").querySelector(".nps-variacao")!.textContent).toBe("↗ +50");
    expect(screen.getByText("Cliente não encontrado")).toBeTruthy();
    expect(screen.getByText("O cliente não deixou comentário.")).toBeTruthy();
    expect(screen.getByText("Primeira avaliação identificada para este usuário.")).toBeTruthy();
    fireEvent.click(screen.getByText("Acme"));
    expect(irParaFicha).toHaveBeenCalledWith("acme");
  });

  it("cartão filtra a lista e clicar de novo volta para todas", async () => {
    render(<TelaNps />);
    await screen.findByText("Acme");
    fireEvent.click(cartao("Detratores"));
    expect(screen.queryByText("Acme")).toBeNull();
    expect(screen.getByText("Beta")).toBeTruthy();
    fireEvent.click(cartao("Detratores"));
    expect(screen.getByText("Acme")).toBeTruthy();
  });

  it("responsável recalcula os cartões sem variação", async () => {
    render(<TelaNps />);
    await screen.findByText("Acme");
    await screen.findByRole("option", { name: "Carla" });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Bia" } });
    expect(screen.queryByText("Beta")).toBeNull();
    expect(cartao("NPS").querySelector("strong")!.textContent).toBe("100");
    expect(cartao("NPS").querySelector(".nps-variacao")!.textContent).toBe("");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });
  });

  it("troca de período busca de novo", async () => {
    render(<TelaNps />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByText("Último ano"));
    expect(screen.getByText("Avaliações NPS do último ano")).toBeTruthy();
    await screen.findByText("Acme");
    expect(urls).toContain("/api/nps?dias=365");
    fireEvent.click(screen.getByText("Último mês"));
  });

  it("aba Indicadores: distribuição, rankings, nunca avaliaram e cartão volta para Notas filtrado", async () => {
    render(<TelaNps />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("tab", { name: "Indicadores" }));
    expect(screen.getByText("Distribuição das notas NPS")).toBeTruthy();
    expect(screen.getByText("3 respostas")).toBeTruthy();
    expect(await screen.findByText("Gama")).toBeTruthy();
    expect(urls).toContain("/api/nps/dashboard");
    const menores = screen.getByRole("region", { name: "Menores médias de nota" });
    expect(menores.querySelector("strong")!.textContent).toBe("Beta");
    // Clique num cliente do ranking abre o modal com as avaliações dele.
    const irParaFicha = vi.fn();
    window.irParaFicha = irParaFicha;
    const mais = screen.getByRole("region", { name: "Clientes que mais avaliam" });
    fireEvent.click(within(mais).getByText("Acme"));
    const modal = screen.getByRole("dialog");
    expect(within(modal).getByText(/1 avaliação · média 10\/10 · NPS 100 · CSM: Bia/)).toBeTruthy();
    expect(within(modal).getByText("Excelente")).toBeTruthy();
    fireEvent.click(within(modal).getByText("Abrir a Ficha do cliente"));
    expect(irParaFicha).toHaveBeenCalledWith("acme");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(cartao("Promotores"));
    expect(screen.getByRole("tab", { name: "Notas" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByText("Beta")).toBeNull();
    expect(screen.getByText("Acme")).toBeTruthy();
    fireEvent.click(cartao("Promotores"));
  });
});
