import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { EVENTO_TAREFAS_MUDOU } from "../../tarefas/api";
import { limparPilha } from "../../tarefas/modais";
import { tarefaFalsa } from "../../testes/tarefa";
import { CardTarefas } from "./CardTarefas";

const TAREFAS = [
  ...Array.from({ length: 5 }, (_, n) => tarefaFalsa({ id: n + 1, titulo: `Pendente ${n + 1}`, data_limite: `2026-12-2${n}` })),
  tarefaFalsa({ id: 9, titulo: "Já feita", concluida: true }),
];

let fetch: MockInstance<typeof globalThis.fetch>;
beforeEach(() => {
  fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => new Response(JSON.stringify(
    String(u) === "/api/tarefas?cliente_id=7" ? { ok: true, tarefas: TAREFAS } : { ok: false },
  )));
});
afterEach(() => { act(() => limparPilha()); delete window.abrirCentralTarefas; });

describe("CardTarefas (Visão Geral)", () => {
  it("4 pendentes por prazo, Ver mais e sem as concluídas", async () => {
    render(<CardTarefas clienteId={7} />);
    expect(await screen.findByText("Pendente 1")).toBeInTheDocument();
    expect(screen.queryByText("Pendente 5")).toBeNull();
    expect(screen.queryByText("Já feita")).toBeNull();
    expect(document.querySelector(".cartao-contador")?.textContent).toBe("5");
    fireEvent.click(screen.getByRole("button", { name: "Ver mais 1 pendente" }));
    expect(screen.getByText("Pendente 5")).toBeInTheDocument();
  });

  it("Ver todas as tarefas do cliente abre a Central filtrada", async () => {
    window.abrirCentralTarefas = vi.fn();
    render(<CardTarefas clienteId={7} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver todas as tarefas do cliente" }));
    expect(window.abrirCentralTarefas).toHaveBeenCalledWith({ clienteId: 7 });
  });

  it("recarrega com tarefas:mudou e abre os modais do módulo", async () => {
    render(<CardTarefas clienteId={7} />);
    await screen.findByText("Pendente 1");
    act(() => { window.dispatchEvent(new CustomEvent(EVENTO_TAREFAS_MUDOU)); });
    await waitFor(() => expect(fetch.mock.calls.filter((c) => String(c[0]) === "/api/tarefas?cliente_id=7")).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Pendente 2" }));
    expect(await screen.findByRole("dialog", { name: "Pendente 2" })).toBeInTheDocument();
  });
});
