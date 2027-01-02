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
  ranking_objetivos: [
    { nome: "Vídeo", usados: 9, concluidos: 9, atrasados: 0, pct_conclusao: 100 },
    { nome: "Telemetria", usados: 3, concluidos: 1, atrasados: 1, pct_conclusao: 33 },
  ],
  clientes_para_destravar: Array.from({ length: 7 }, (_, i) => ({
    cliente_id: i, idcentral: String(10 + i), cliente_nome: `Central ${i}`, atrasados: 1, maior_atraso_dias: 20 - i,
    objetivo_mais_atrasado: "Telemetria", impedimentos: [], dias_impedimento: 0,
  })),
  universal_concluidos: 2, universal_total: 5, universal_atrasados: 1,
  impedimentos: {
    total_ativos: 1, por_responsabilidade: { cliente: { total: 2, ativos: 1 }, systemsat: { total: 0, ativos: 0 } },
    ranking_categorias: [],
  },
  ativacao: { clientes_com_primeiro_valor: 1, total_clientes: 4, taxa_ativacao_pct: 25, clientes_proximos_vencimento_sem_valor: [] },
};

let urls: string[] = [];
let extra: object = {};

beforeEach(() => {
  urls = [];
  extra = {};
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.startsWith("/api/dashboard-implantacao/objetivo-clientes")) {
      return resposta({ ok: true, clientes: [{ idcentral: "10", cliente_nome: "Acme", feito: false, atrasado: true }] });
    }
    if (u.startsWith("/api/dashboard-implantacao/impedimentos")) return resposta({ ok: true, impedimentos: [] });
    if (u.startsWith("/api/dashboard-implantacao")) return resposta({ ...DASH, ...extra });
    return resposta({ ok: true, clientes: [] as ClienteMarcos[] });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("DashboardImplantacao", () => {
  it("indicadores, tempos e listas dos indicadores", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("Meta: 14 dias · 75% dentro da meta");
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("10 dias")).toBeTruthy();
    expect(screen.getByText("40 dias")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Objetivos atrasados: 4. Ver a lista" }));
    await vi.waitFor(() => expect(urls).toContain("/api/dashboard-implantacao/objetivos-atrasados"));
    fireEvent.click(screen.getByRole("button", { name: "Impedimentos ativos: 1. Ver a lista" }));
    await vi.waitFor(() => expect(urls).toContain("/api/dashboard-implantacao/impedimentos?status=ativo"));
  });

  it("clientes para destravar e perto do vencimento abrem a Ficha", async () => {
    extra = { ativacao: { clientes_proximos_vencimento_sem_valor: [{ cliente_id: 9, idcentral: "99", cliente_nome: "Acme", dias_para_vencimento: -2 }] } };
    render(<DashboardImplantacao />);
    const bloco = within(await screen.findByRole("region", { name: "Clientes para destravar" }));
    expect((await bloco.findByText("Central 0")).closest("tr")!.title).toContain("1 objetivo atrasado, o maior: Telemetria (20 dias)");
    expect(bloco.getAllByText("Objetivo: Telemetria")).toHaveLength(7);
    fireEvent.click(bloco.getByText("Central 6"));
    expect(irParaFicha).toHaveBeenLastCalledWith("16");
    expect(screen.getByText("Vencido há 2 dias")).toBeTruthy();
    fireEvent.click(screen.getByText("Acme"));
    expect(irParaFicha).toHaveBeenLastCalledWith("99");
  });

  it("por que trava: gráfico com uma barra por tipo ativo; clicar abre a lista", async () => {
    const cat = (i: number) => ({ categoria: `Cat ${i}`, responsabilidade: "terceiro", total: 9, ativos: i });
    extra = { impedimentos: { total_ativos: 3, ranking_categorias: [0, 1, 2].map(cat) } };
    render(<DashboardImplantacao />);
    const bloco = within(await screen.findByRole("region", { name: "Por que trava" }));
    const barras = await bloco.findAllByRole("button", { name: /Ver impedimentos ativos/ });
    expect(barras).toHaveLength(2);
    fireEvent.click(barras[0]);
    await vi.waitFor(() => expect(urls).toContain("/api/dashboard-implantacao/impedimentos?responsabilidade=terceiro&categoria=Cat+2&status=ativo"));
  });

  it("ranking de objetivos: mais usados, mais demorados, expandir e listas vazias", async () => {
    const lista = Array.from({ length: 10 }, (_, i) => ({
      nome: `Obj ${i}`, usados: 20 - i, concluidos: i ? 5 : 20, atrasados: i === 1 ? 2 : 0, pct_conclusao: i ? 40 : 100,
      tempo_medio_dias: i < 8 ? (i + 1) * 10 : null,
    }));
    extra = { ranking_objetivos: lista };
    const { unmount } = render(<DashboardImplantacao />);
    const bloco = within(await screen.findByRole("region", { name: "Ranking de objetivos" }));
    const linhas = () => bloco.getAllByTitle(/Ver clientes com o objetivo/);
    const barra = (l: HTMLElement) => l.querySelector<HTMLElement>(".di-ranking-barra-fill")!;
    await bloco.findByText("Obj 0");
    expect(linhas()).toHaveLength(5);
    expect(linhas()[0].textContent).toBe("#1Obj 0Usado 20x100%20/20 concluídos");
    expect(barra(linhas()[0])).toHaveClass("completa");
    expect(linhas()[1].textContent).toContain("2 atrasados");
    fireEvent.click(bloco.getByRole("button", { name: "Ver os 10 objetivos" }));
    expect(linhas()).toHaveLength(10);
    fireEvent.click(bloco.getByRole("button", { name: "Mais demorados" }));
    expect(linhas()).toHaveLength(8); // sem tempo médio fica fora
    expect(linhas()[0].textContent).toContain("#1Obj 7");
    expect(linhas()[0].textContent).toContain("80 dias");
    expect(barra(linhas()[7])).toHaveClass("tempo");
    expect(barra(linhas()[7]).style.width).toBe("13%");
    unmount();
    extra = { ranking_objetivos: [] };
    render(<DashboardImplantacao />);
    expect(await screen.findByText("Nenhum objetivo cadastrado nos clientes de Implantação ainda.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mais demorados" }));
    expect(screen.getByText("Ainda não há objetivos com tempo de conclusão suficiente pra calcular.")).toBeTruthy();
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
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "tudo" } });
    expect(screen.getByLabelText("Período")).toHaveValue("tudo");
  });

  it("ranking abre a lista do objetivo; clicar no cliente fecha e abre a Ficha", async () => {
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<DashboardImplantacao />);
    fireEvent.click(await screen.findByTitle("Ver clientes com o objetivo Telemetria"));
    const dialogo = await screen.findByRole("dialog", { name: 'Clientes com o objetivo "Telemetria"' });
    expect(await within(dialogo).findByText("Atrasado")).toBeTruthy();
    fireEvent.click(within(dialogo).getByText("Acme"));
    expect(ficha).toHaveBeenCalledWith("10");
    expect(screen.queryByRole("dialog")).toBeNull();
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
    fireEvent.click(screen.getByTitle("Abrir Acme"));
    expect(ficha).toHaveBeenCalledWith("10");
    expect(screen.getByText("1 (100,0%)")).toBeTruthy(); // funil: 1 no Marco 1
  });
});
