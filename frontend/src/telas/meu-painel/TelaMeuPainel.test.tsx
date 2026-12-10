import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EVENTO_TAREFAS_MUDOU } from "../../tarefas/api";
import { limparPilha } from "../../tarefas/modais";
import { tarefaFalsa } from "../../testes/tarefa";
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

// /api/tarefas?apenas_minhas=1 devolve as tarefas completas das linhas de
// tarefa da fila (mesmo id = ref_id, prazo vencido há 3 dias).
function simular(itens: { tipo: string; ref_id: number; texto: string }[], extra?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada) => {
    const url = String(entrada);
    const r = extra?.(url);
    if (r) return r;
    if (url === "/api/meu-painel/fila") return json({ ok: true, itens, primeiro_nome: "Ana" });
    if (url === "/api/tarefas?apenas_minhas=1") {
      return json({
        ok: true,
        tarefas: itens.filter((i) => i.tipo === "tarefa").map((i) => tarefaFalsa({
          id: i.ref_id, titulo: i.texto, data_limite: "2020-01-01", cliente_nome: "Alfa", idcentral: "10", cliente_id: 1,
        })),
      });
    }
    return json({ ok: false });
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
  afterEach(() => act(() => limparPilha()));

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
    // Linha de tarefa = nível + TarefaCard (status pelo prazo, cliente, checkbox).
    const linha = (await within(tarefas).findByText("Ligar para o financeiro")).closest("li")!;
    expect(within(tarefas).queryByText(/Flag aberta/)).toBeNull();
    expect(within(avisos).getByText(/Flag aberta/)).toBeInTheDocument();
    expect(within(linha).getByText("Urgente")).toHaveClass("nivel-urgente");
    expect(linha.querySelector(".tarefa-card.tarefa-st-atrasada")).not.toBeNull();
    expect(within(linha).getByText(/^Atrasada há/)).toHaveClass("tarefa-pill");
    expect(within(linha).getByRole("checkbox", { name: "Concluir tarefa: Ligar para o financeiro" })).toBeInTheDocument();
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

  it("checkbox: Finalizar com Concluída e foco no botão; Enter conclui, risca e só depois recarrega", async () => {
    const it0 = item("urgente", "tarefa", "Enviar proposta");
    const fetch = simular([it0], (url) => (url.endsWith("/concluir") ? json({ ok: true }) : undefined));
    render(<TelaMeuPainel agora={MANHA} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Concluir tarefa: Enviar proposta" }));
    const dialogo = await screen.findByRole("dialog", { name: "Finalizar tarefa" });
    expect(within(dialogo).getByRole("radio", { name: "Concluída" })).toBeChecked();
    const botao = within(dialogo).getByRole("button", { name: "Finalizar" });
    await waitFor(() => expect(botao).toHaveFocus());
    fireEvent.submit(botao.closest("form") ?? document.getElementById(botao.getAttribute("form")!)!);
    await waitFor(() => expect(screen.getByText("Enviar proposta").closest("li")).toHaveClass("concluindo"));
    const corpo = fetch.mock.calls.find((c) => String(c[0]).endsWith(`/api/tarefas/${it0.ref_id}/concluir`))?.[1]?.body;
    expect(JSON.parse(String(corpo))).toEqual({ resultado: "concluida", descricao: "" });
    const filas = () => fetch.mock.calls.filter((c) => String(c[0]) === "/api/meu-painel/fila").length;
    expect(filas()).toBe(1);
    await waitFor(() => expect(filas()).toBe(2), { timeout: 2000 });
  });

  it("recarrega fila e tarefas com o evento tarefas:mudou", async () => {
    const fetch = simular([item("urgente", "tarefa", "Enviar proposta")]);
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByRole("checkbox", { name: "Concluir tarefa: Enviar proposta" });
    const contar = (u: string) => fetch.mock.calls.filter((c) => String(c[0]) === u).length;
    act(() => { window.dispatchEvent(new CustomEvent(EVENTO_TAREFAS_MUDOU)); });
    await waitFor(() => expect(contar("/api/meu-painel/fila")).toBe(2));
    expect(contar("/api/tarefas?apenas_minhas=1")).toBe(2);
  });

  it("tarefa da fila sem dados completos ainda mostra a linha resumida", async () => {
    simular([item("urgente", "tarefa", "Sem detalhe")], (url) => (url.startsWith("/api/tarefas") ? json({ ok: true, tarefas: [] }) : undefined));
    render(<TelaMeuPainel agora={MANHA} />);
    const linha = (await screen.findByText("Sem detalhe")).closest("li")!;
    expect(within(linha).getByText("3 dias")).toBeInTheDocument();
    expect(within(linha).queryByRole("checkbox")).toBeNull();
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

  it("Nova tarefa abre o formulário do módulo de tarefas", async () => {
    simular([]);
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByText("Nenhuma tarefa para hoje 🎉");
    fireEvent.click(screen.getByRole("button", { name: "+ Nova tarefa" }));
    expect(await screen.findByRole("dialog", { name: "Nova tarefa" })).toBeInTheDocument();
  });
});
