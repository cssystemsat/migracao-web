import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dataPorExtenso, saudacao } from "./dados";
import { TelaMeuPainel } from "./TelaMeuPainel";

// 08/12/2026 (terça) 09:30 em São Paulo = 12:30 UTC.
const MANHA = new Date(Date.UTC(2026, 11, 8, 12, 30));

function json(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

let ref = 1;
function item(nivel: string, tipo: string, texto: string, extra: Record<string, unknown> = {}) {
  return {
    tipo, nivel, origem: tipo === "tarefa" ? "tarefa" : "flag", cliente_id: 1, cliente_nome: "Alfa", idcentral: "10",
    texto, dias: 3, rotulo_tempo: "3 dias", acao_label: "Abrir ficha", acao_url: "/cliente/10", ref_id: ref++, ...extra,
  };
}

function simular(itens: unknown[], extra?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada) => {
    const url = String(entrada);
    const r = extra?.(url);
    if (r) return r;
    if (url === "/api/meu-painel/fila") return json({ ok: true, itens, primeiro_nome: "Ana" });
    return json({ ok: false }, );
  });
}

describe("dados do Meu painel", () => {
  it("saudação pela hora de São Paulo e data por extenso", () => {
    expect(saudacao(MANHA)).toBe("Bom dia");
    expect(saudacao(new Date(Date.UTC(2026, 11, 8, 17)))).toBe("Boa tarde");   // 14h SP
    expect(saudacao(new Date(Date.UTC(2026, 11, 8, 23)))).toBe("Boa noite");   // 20h SP
    expect(saudacao(new Date(Date.UTC(2026, 11, 9, 2)))).toBe("Boa noite");    // 23h do dia 8 em SP
    expect(dataPorExtenso(MANHA)).toBe("Terça-feira, 8 de dezembro");
  });
});

describe("TelaMeuPainel", () => {
  afterEach(() => vi.useRealTimers());

  it("saudação, tarefas e avisos em cartões separados, cada um com seus filtros", async () => {
    simular([
      item("urgente", "tarefa", "Ligar para o financeiro", { rotulo_tempo: "atrasada há 3 dias" }),
      item("prioridade", "alerta", "Flag aberta há 2 dias, ainda sem desfecho", { acao_label: "Abrir flag" }),
      item("pendencia", "alerta", "Churn sem motivo", { origem: "churn", acao_label: "Completar churn" }),
    ]);
    render(<TelaMeuPainel agora={MANHA} />);
    expect(await screen.findByText("Bom dia, Ana")).toBeInTheDocument();
    expect(screen.getByText("Terça-feira, 8 de dezembro")).toBeInTheDocument();
    const tarefas = screen.getByRole("region", { name: "Tarefas" });
    const avisos = screen.getByRole("region", { name: "Avisos" });
    expect(within(tarefas).getByText("Ligar para o financeiro")).toBeInTheDocument();
    expect(within(tarefas).queryByText(/Flag aberta/)).toBeNull();
    expect(within(avisos).getByText(/Flag aberta/)).toBeInTheDocument();
    const linha = screen.getByText("Ligar para o financeiro").closest("li")!;
    expect(within(linha).getByText("Urgente")).toHaveClass("nivel-urgente");
    expect(within(linha).getByText("atrasada há 3 dias")).toBeInTheDocument();
    expect(within(linha).getByRole("checkbox")).toBeInTheDocument();
    // alerta não tem checkbox
    expect(within(screen.getByText(/Flag aberta/).closest("li")!).queryByRole("checkbox")).toBeNull();
    expect(within(tarefas).getByRole("button", { name: "Todos 1" })).toHaveAttribute("aria-pressed", "true");
    expect(within(avisos).getByRole("button", { name: "Todos 2" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(avisos).getByRole("button", { name: "Pendências 1" }));
    expect(within(avisos).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Churn sem motivo")).toBeInTheDocument();
    // o filtro de um cartão não mexe no outro
    expect(within(tarefas).getByText("Ligar para o financeiro")).toBeInTheDocument();
  });

  it("concluir tarefa: risca na hora e some, sem recarregar", async () => {
    const fetch = simular([item("urgente", "tarefa", "Enviar proposta")],
      (url) => (url.endsWith("/concluir") ? json({ ok: true }) : undefined));
    render(<TelaMeuPainel agora={MANHA} />);
    const caixa = await screen.findByRole("checkbox", { name: "Concluir tarefa: Enviar proposta" });
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(caixa); });
    expect(String(fetch.mock.calls.at(-1)![0])).toMatch(/\/api\/tarefas\/\d+\/concluir$/);
    expect(screen.getByText("Enviar proposta").closest("li")).toHaveClass("concluindo");
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(screen.queryByText("Enviar proposta")).toBeNull();
    expect(fetch.mock.calls.filter((c) => String(c[0]) === "/api/meu-painel/fila")).toHaveLength(1);
  });

  it("no máximo 10 itens e Ver todos", async () => {
    simular(Array.from({ length: 12 }, (_, n) => item("urgente", "alerta", `Item ${n}`)));
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByText("Item 0");
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "Ver todos (12)" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
  });

  it("sem urgentes nem prioridades: mensagem de vazio por cartão (pendências continuam)", async () => {
    simular([item("pendencia", "alerta", "Churn sem boleto", { origem: "churn" })]);
    render(<TelaMeuPainel agora={MANHA} />);
    expect(await screen.findByText("Nenhum aviso urgente hoje 🎉")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma tarefa para hoje 🎉")).toBeInTheDocument();
    expect(screen.getByText("Churn sem boleto")).toBeInTheDocument();
  });

  it("Nova tarefa abre o modal existente", async () => {
    simular([]);
    const abrir = vi.fn();
    window.abrirModalTarefa = abrir;
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByText("Nenhuma tarefa para hoje 🎉");
    fireEvent.click(screen.getByRole("button", { name: "+ Nova tarefa" }));
    expect(abrir).toHaveBeenCalledWith({ aoSalvar: expect.any(Function) });
    delete window.abrirModalTarefa;
  });
});
