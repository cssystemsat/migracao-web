import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardMigracao } from "./DashboardMigracao";
import { irParaFicha } from "../../acoesApp";

const DADOS = {
  ok: true,
  contagens: { em_andamento: 2, paralisadas: 0, canceladas: 1, finalizadas: 1 },
  grupos: {
    em_andamento: [
      { migracao_id: 1, id: 1, nome: "Acme", idcentral: "100", cs: "Ana", etapa_rotulo: "Comando enviado",
        plataforma_origem: "Rastrosat", data_inicio: "2026-03-01" },
      { migracao_id: 2, id: 2, nome: "Fora Ltda", fora_crm: true, etapa: "analise", plataforma_origem: "Outra" },
    ],
    paralisadas: [],
    canceladas: [{ migracao_id: 3, id: 3, nome: "Beta", idcentral: "200", motivo: "Desistiu", data_fim: "2026-05-02",
      plataforma_origem: "rastrosat" }],
    finalizadas: [{ migracao_id: 4, id: 4, nome: "Gama", idcentral: "300", resultado: "Concluída", data_fim: "2026-06-10" }],
    tempo_medio: [{ migracao_id: 4, id: 4, nome: "Gama", idcentral: "300", data_inicio: "2026-05-01", data_fim: "2026-06-10", dias: 40 }],
  },
  tempo_medio: { ano: 2026, dias: 40, qtd: 1, sem_datas: 0 },
};

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  document.body.dataset.usuarioPerfil = "adm";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) =>
    resposta(init?.method === "POST" ? { ok: true } : DADOS));
});
afterEach(() => {
  vi.restoreAllMocks();
});

const tile = (rotulo: RegExp) => screen.getByRole("button", { name: rotulo });

describe("DashboardMigracao", () => {
  it("cards com as quantidades e o tempo médio do ano", async () => {
    render(<DashboardMigracao />);
    await screen.findByText("Tempo médio em 2026");
    expect(within(tile(/^Em andamento/)).getByText("2")).toBeTruthy();
    const zerado = screen.getByRole("heading", { name: "Paralisadas" }).closest<HTMLElement>(".dash-indicador")!;
    expect(within(zerado).getByText("0")).toBeTruthy();
    expect(within(zerado).queryByRole("button")).toBeNull(); // sem lista para abrir
    expect(within(tile(/^Tempo médio em 2026/)).getByText("40 dias")).toBeTruthy();
    expect(screen.getByText("Base: 1 migração finalizada em 2026")).toBeTruthy();
  });

  it("card abre a lista com as colunas do grupo; clicar na empresa abre a Ficha na aba Migração", async () => {
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<DashboardMigracao />);
    await screen.findByText("Tempo médio em 2026");
    fireEvent.click(tile(/^Canceladas/));
    const modal = screen.getByRole("dialog", { name: "Migrações canceladas (1)" });
    const linha = within(modal).getByText("Beta").closest("tr")!;
    expect(within(linha).getByText("Desistiu")).toBeTruthy();
    expect(within(linha).getByText("02/05/2026")).toBeTruthy();
    fireEvent.click(linha);
    expect(ficha).toHaveBeenCalledWith("200", "migracao");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("busca na lista; empresa fora do CRM abre o resumo e, ativa, pode ser finalizada", async () => {
    render(<DashboardMigracao />);
    await screen.findByText("Tempo médio em 2026");
    fireEvent.click(tile(/^Em andamento/));
    const modal = screen.getByRole("dialog");
    fireEvent.change(within(modal).getByRole("searchbox"), { target: { value: "zzz" } });
    expect(within(modal).getByText("Nenhuma empresa encontrada.")).toBeTruthy();
    fireEvent.change(within(modal).getByRole("searchbox"), { target: { value: "fora" } });
    fireEvent.click(within(modal).getByText("Fora Ltda").closest("tr")!);
    const resumo = screen.getByRole("dialog", { name: "Fora Ltda" });
    fireEvent.click(within(resumo).getByRole("button", { name: "Finalizar migração" }));
    fireEvent.change(within(resumo).getByLabelText("O que aconteceu na migração"), { target: { value: "Tudo certo" } });
    fireEvent.click(within(resumo).getByRole("button", { name: "Confirmar finalização" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const post = vi.mocked(fetch).mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === "POST")!;
    expect(post[0]).toBe("/api/migracoes/2/finalizar");
    expect(JSON.parse(String((post[1] as RequestInit).body))).toMatchObject({ resultado: "concluida", resumo: "Tudo certo" });
    // Depois de salvar, o dashboard busca os números de novo.
    await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([u]) => u === "/api/migracao/dashboard")).toHaveLength(2));
  });

  it("gráfico por plataforma: junta a mesma plataforma e a legenda abre a lista com a situação", async () => {
    render(<DashboardMigracao />);
    await screen.findByText("Tempo médio em 2026");
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Migrações por plataforma de origem: Rastrosat 2, Outra 1");
    expect(screen.getByText(/1 sem plataforma ficam de fora/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Rastrosat/ }));
    const modal = screen.getByRole("dialog", { name: "Plataforma de origem: Rastrosat (2)" });
    expect(within(within(modal).getByText("Beta").closest("tr")!).getByText("Cancelada")).toBeTruthy();
    expect(within(within(modal).getByText("Acme").closest("tr")!).getByText("Em andamento")).toBeTruthy();
  });
});
