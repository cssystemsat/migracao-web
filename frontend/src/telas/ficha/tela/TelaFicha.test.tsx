import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlagFicha } from "../historicoDados";
import { BarraAbasFicha, abasVisiveis } from "./BarraAbasFicha";
import { carregarFicha, estadoFicha, zerarFicha } from "./estadoFicha";
import { abrirListaFlags, estadoFlag, periodoFlag } from "./ModalListaFlags";
import { TelaFicha } from "./TelaFicha";
import { abasDoCliente } from "../dadosFicha";

function servidor(rotas: Record<string, () => unknown>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url).split("?")[0];
    const chave = Object.keys(rotas).find((k) => u.endsWith(k));
    // O que a tela busca por fora (chamados, NPS, URs, Health, tarefas) responde "sem dados".
    return new Response(JSON.stringify(chave ? rotas[chave]() : { ok: false }), { status: 200 });
  });
}

const FICHA = {
  ok: true, idcentral: "123", migracao: null, migracoes: [], projetos: [],
  implantacao: {
    id: 7, cliente: "Transportes X", idcentral: "123", data_entrada: "2026-12-01", etapa: "marco-1",
    tem_implantacao: true, estagio: "onboarding", flags: [], valor_contrato: 1500,
  },
};

beforeEach(() => {
  zerarFicha();
  history.replaceState(null, "", "/cliente/123");
  document.body.innerHTML = '<span id="topbar-titulo"></span><section id="tela-ficha-cliente"></section>';
});
afterEach(() => { document.body.innerHTML = ""; });

describe("TelaFicha", () => {
  it("mostra cabeçalho, as abas do cliente e troca de aba", async () => {
    servidor({ "/api/ficha/123": () => FICHA });
    history.replaceState(null, "", "/cliente/123/financeiro");
    render(<TelaFicha />, { container: document.getElementById("tela-ficha-cliente")! });
    expect(screen.getByText("Carregando...")).toBeTruthy();
    await act(() => carregarFicha("123", "financeiro"));
    expect(screen.getAllByText("Transportes X").length).toBeGreaterThan(0);
    const abas = screen.getByRole("tablist", { name: "Seções da ficha do cliente" });
    const nomes = within(abas).getAllByRole("tab").map((b) => b.textContent);
    expect(nomes).toEqual(expect.arrayContaining(["space_dashboardVisão geral", "rocket_launchImplantação", "flagOnboarding", "workProjetos"]));
    expect(nomes.some((t) => t?.includes("Migração"))).toBe(false);
    expect(nomes.some((t) => t?.includes("Churn"))).toBe(false);
    expect(within(abas).getByRole("tab", { name: /Financeiro/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Linha do tempo dos boletos")).toBeTruthy();
    fireEvent.click(within(abas).getByRole("tab", { name: /Ações/ }));
    expect(estadoFicha().aba).toBe("acoes");
    expect(document.getElementById("ficha-acoes-raiz")).toBeTruthy();
    expect(location.pathname).toBe("/cliente/123/acoes");
  });

  it("Histórico liga a classe que trava a altura do painel", async () => {
    servidor({ "/api/ficha/123": () => FICHA });
    history.replaceState(null, "", "/cliente/123/financeiro");
    render(<TelaFicha />, { container: document.getElementById("tela-ficha-cliente")! });
    await act(() => carregarFicha("123", "financeiro"));
    const tela = document.getElementById("tela-ficha-cliente")!;
    expect(tela.classList.contains("ficha-na-aba-historico")).toBe(false);
    tela.classList.add("ficha-historico-detalhado-ativo");
    fireEvent.click(screen.getByRole("tab", { name: /Histórico/ }));
    expect(tela.classList.contains("ficha-na-aba-historico")).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: /Financeiro/ }));
    expect(tela.classList.contains("ficha-na-aba-historico")).toBe(false);
    expect(tela.classList.contains("ficha-historico-detalhado-ativo")).toBe(false);
  });

  it("cliente não encontrado mostra o erro", async () => {
    servidor({ "/api/ficha/999": () => ({ ok: false, error: "Cliente não encontrado." }) });
    render(<TelaFicha />, { container: document.getElementById("tela-ficha-cliente")! });
    await act(() => carregarFicha("999", "geral"));
    expect(screen.getByText("Erro: Cliente não encontrado.")).toBeTruthy();
  });
});

describe("BarraAbasFicha", () => {
  it("só as abas que o cliente tem, com a contagem de projetos", () => {
    const abas = { ...abasDoCliente(null, false), projetos: true, projetos_ativos: 2 };
    expect(abasVisiveis(abas).map((a) => a.chave)).toEqual(["geral", "projetos", "historico", "financeiro", "informacoes", "acoes"]);
    render(<BarraAbasFicha abas={abas} ativa="geral" aoClicar={() => {}} />);
    expect(screen.getByRole("tab", { name: /Projetos \(2\)/ })).toBeTruthy();
  });

  it("abas que não cabem vão para o Mais, que mostra o nome da ativa", () => {
    const larguraBarra = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.id === "ficha-abas" ? 450 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { width: this.classList.contains("ficha-abas-mais-btn") ? 80 : 100 } as DOMRect;
    });
    const aoClicar = vi.fn();
    const abas = abasDoCliente(null, false);
    render(<BarraAbasFicha abas={abas} ativa="acoes" aoClicar={aoClicar} />);
    // 5 abas de 100px numa barra de 450: 3 cabem com o botão "Mais" (80px).
    const escondidas = document.querySelectorAll(".ficha-aba-no-mais");
    expect([...escondidas].map((b) => b.id)).toEqual(["ficha-aba-informacoes", "ficha-aba-acoes"]);
    const mais = document.getElementById("ficha-abas-mais-btn")!;
    expect(mais.textContent).toContain("Ações");
    expect(mais.classList.contains("ativo")).toBe(true);
    fireEvent.click(mais);
    const menu = screen.getByRole("menu");
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Informações/ }));
    expect(aoClicar).toHaveBeenCalledWith("informacoes");
    expect(screen.queryByRole("menu")).toBeNull();
    larguraBarra.mockRestore();
  });
});

describe("lista de flags", () => {
  const flag = (extra: Partial<FlagFicha>): FlagFicha => ({
    id: 1, nivel: "red", flag: "Red Flag", status: "tratativa", aberta: true, problema: "Sem uso",
    dias_em_flag: 12, dias_no_status: 3, data_aproximada: false, aberta_em: "2026-11-15T12:00:00", ...extra,
  });

  it("uma ocorrência vai direto para o detalhe", () => {
    const escolher = vi.fn();
    abrirListaFlags({ cliente: "X", flags: [flag({})] }, escolher);
    expect(escolher).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("várias: lista com período e estado; escolher fecha a lista", () => {
    const escolher = vi.fn();
    const encerrada = flag({ id: 2, aberta: false, nivel: "yellow", data_aproximada: true, encerrada_em: "2026-11-20T12:00:00", desfecho: "resolvida", problema: "Atraso" });
    expect(periodoFlag(encerrada)).toMatch(/^~\d{2}\/\d{2}\/\d{4} → \d{2}\/\d{2}\/\d{4} · ~12d$/);
    expect(estadoFlag(encerrada)).toBe("Resolvida");
    expect(estadoFlag(flag({}))).toBe("Em tratativa");
    act(() => abrirListaFlags({ cliente: "Transportes X", flags: [flag({}), encerrada] }, escolher));
    const modal = screen.getByRole("dialog", { name: "Flags · Transportes X" });
    fireEvent.click(within(modal).getByText("Atraso"));
    expect(escolher).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
