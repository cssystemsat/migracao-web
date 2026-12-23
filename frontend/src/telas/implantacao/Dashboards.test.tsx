import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardImplantacao } from "./DashboardImplantacao";
import { DashboardOnboarding } from "./DashboardOnboarding";
import type { ClienteMarcos } from "./marcos";
import { irParaFicha } from "../../acoesApp";

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const DASH = {
  ok: true,
  implantacao_ativos: 12,
  implantacoes_iniciadas_periodo: 3,
  total_objetivos_atrasados: 4,
  implantacoes_concluidas_por_objetivos: 2,
  tempo_medio_implantacao_dias: 40,
  tempo_medio_implantacao_amostra: 5,
  ttfv_tempo_medio_dias: 10, ttfv_meta_dias: 14, ttfv_pct_dentro_meta: 75, ttfv_amostra: 4,
  total_objetivos: 10, total_objetivos_concluidos: 6,
  tempo_medio_conclusao_objetivo_dias: null,
  progresso_medio_por_cliente: 55,
  total_objetivos_sem_data_retroativa: 0,
  ranking_objetivos: [{ nome: "Telemetria", usados: 3, concluidos: 1, atrasados: 1, pct_conclusao: 33 }],
  objetivos_maior_tempo: [],
  universal_concluidos: 2, universal_total: 5, universal_atrasados: 1,
  impedimentos: {
    total_ativos: 1, por_responsabilidade: { cliente: { total: 2, ativos: 1 }, systemsat: { total: 0, ativos: 0 } },
    ranking_categorias: [], clientes_mais_atrasados: [{ idcentral: "10", cliente_nome: "Acme", dias: 9 }],
  },
  ativacao: { clientes_com_primeiro_valor: 1, total_clientes: 4, taxa_ativacao_pct: 25, clientes_proximos_vencimento_sem_valor: [] },
};

let urls: string[] = [];

beforeEach(() => {
  urls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.startsWith("/api/dashboard-implantacao/objetivo-clientes")) {
      return resposta({ ok: true, clientes: [{ idcentral: "10", cliente_nome: "Acme", feito: false, atrasado: true }] });
    }
    if (u.startsWith("/api/dashboard-implantacao/impedimentos")) return resposta({ ok: true, impedimentos: [] });
    if (u.startsWith("/api/dashboard-implantacao")) return resposta(DASH);
    return resposta({ ok: true, clientes: [] as ClienteMarcos[] });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("DashboardImplantacao", () => {
  it("mostra tiles e resumos da rota", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("Meta: 14 dias · 75% dentro da meta (4 clientes)");
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("60%")).toBeTruthy(); // 6 de 10 objetivos
    expect(screen.getByText("2 de 5")).toBeTruthy();
    expect(screen.getByText("2 (1 ativo)")).toBeTruthy();
  });

  it("trocar o período busca de novo com as datas", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("12");
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "ano" } });
    const ano = new Date().getFullYear();
    await vi.waitFor(() => expect(urls).toContain(`/api/dashboard-implantacao?de=${ano}-01-01&ate=${ano}-12-31`));
    // Mexer numa data vira "Personalizado" e mantém a outra ponta.
    fireEvent.change(screen.getByLabelText("Data inicial do período"), { target: { value: `10/02/${ano}` } });
    await vi.waitFor(() => expect(urls).toContain(`/api/dashboard-implantacao?de=${ano}-02-10&ate=${ano}-12-31`));
    expect(screen.getByLabelText("Período")).toHaveValue("custom");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByLabelText("Período")).toHaveValue("tudo");
  });

  it("ranking abre a lista do objetivo; clicar no cliente fecha e abre a Ficha", async () => {
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<DashboardImplantacao />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver clientes com o objetivo Telemetria" }));
    const dialogo = await screen.findByRole("dialog", { name: 'Clientes com o objetivo "Telemetria"' });
    expect(await within(dialogo).findByText("Atrasado")).toBeTruthy();
    fireEvent.click(within(dialogo).getByText("Acme"));
    expect(ficha).toHaveBeenCalledWith("10");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("impedimentos por responsabilidade abrem a lista filtrada", async () => {
    render(<DashboardImplantacao />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver impedimentos de responsabilidade Cliente" }));
    await screen.findByText("Nenhum impedimento encontrado.");
    expect(urls).toContain("/api/dashboard-implantacao/impedimentos?responsabilidade=cliente");
  });
});

describe("DashboardOnboarding", () => {
  it("lista atrasados com motivo e o funil", async () => {
    vi.mocked(fetch).mockImplementation(async () => resposta({
      ok: true,
      clientes: [
        { id: 1, cliente: "Acme", idcentral: "10", data_entrada: "2020-01-01", etapa: "marco-1", ultima_acao_data: "2099-01-01",
          motivo_atraso: { marco: "marco-1", motivo: "problema_tecnico" } },
        { id: 2, cliente: "Ongoing direto", tem_implantacao: false, fase_entrada: "ongoing" },
      ] as ClienteMarcos[],
    }));
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<DashboardOnboarding />);
    await screen.findByText("Problema técnico: 1");
    expect(screen.getByText("Nenhum cliente parado no onboarding no momento.")).toBeTruthy();
    expect(screen.queryByText("Ongoing direto")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir Acme" }));
    expect(ficha).toHaveBeenCalledWith("10");
    expect(screen.getByText("1 (100.0%)")).toBeTruthy(); // funil: 1 no Marco 1
  });
});
