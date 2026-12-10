import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { tarefaFalsa } from "../testes/tarefa";
import { EVENTO_TAREFAS_MUDOU } from "./api";
import { lerPilha, limparPilha } from "./modais";
import { TODOS_STATUS } from "./CentralTarefas";
import { ModaisTarefas } from "./ModaisTarefas";
import { PainelTarefas } from "./PainelTarefas";

// Eu = u1. u2 = Bruno, u3 = Carla.
const DO_CLIENTE = [
  ...Array.from({ length: 5 }, (_, n) => tarefaFalsa({ id: n + 1, titulo: `Pendente ${n + 1}`, data_limite: `2026-12-2${n}`, cliente_id: 7, cliente_nome: "Rastro Sul" })),
  tarefaFalsa({ id: 9, titulo: "Já feita", concluida: true, cliente_id: 7, cliente_nome: "Rastro Sul" }),
];
const MINHAS_E_CRIADAS = [
  tarefaFalsa({ id: 11, titulo: "Recebi do Bruno", responsavel_id: "u1", criado_por: "u2" }),
  tarefaFalsa({ id: 12, titulo: "Passei pro Bruno", responsavel_id: "u2", responsavel_nome: "Bruno Lima", criado_por: "u1" }),
  tarefaFalsa({ id: 13, titulo: "Passei pra Carla", responsavel_id: "u3", responsavel_nome: "Carla Dias", criado_por: "u1" }),
  tarefaFalsa({ id: 14, titulo: "Minha encerrada", responsavel_id: "u1", criado_por: "u2", concluida: true }),
];

let fetch: MockInstance<typeof globalThis.fetch>;
beforeEach(() => {
  document.body.dataset.usuarioId = "u1";
  fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    const corpo = url === "/api/tarefas?cliente_id=7" ? { ok: true, tarefas: DO_CLIENTE }
      : url === "/api/tarefas?minhas_e_criadas=1" ? { ok: true, tarefas: MINHAS_E_CRIADAS }
        : { ok: false };
    return new Response(JSON.stringify(corpo));
  });
});
afterEach(() => { act(() => limparPilha()); vi.restoreAllMocks(); });

const secao = (titulo: string) => screen.getByText(titulo).closest(".cartao-secao") as HTMLElement;

describe("PainelTarefas modo ficha", () => {
  it("4 pendentes por prazo, Ver mais e sem as concluídas", async () => {
    render(<><ModaisTarefas /><PainelTarefas modo="ficha" clienteId={7} /></>);
    expect(await screen.findByText("Pendente 1")).toBeInTheDocument();
    expect(screen.queryByText("Pendente 5")).toBeNull();
    expect(screen.queryByText("Já feita")).toBeNull();
    expect(document.querySelector(".cartao-contador")?.textContent).toBe("5");
    fireEvent.click(screen.getByRole("button", { name: "Ver mais 1 pendente" }));
    expect(screen.getByText("Pendente 5")).toBeInTheDocument();
  });

  it("Ver todas as tarefas do cliente abre a Central filtrada pelo cliente, com todos os status", async () => {
    render(<><ModaisTarefas /><PainelTarefas modo="ficha" clienteId={7} /></>);
    fireEvent.click(await screen.findByRole("button", { name: "Ver todas as tarefas do cliente" }));
    const pedido = lerPilha().at(-1);
    expect(pedido?.tipo).toBe("central");
    expect(pedido?.tipo === "central" && pedido.opcoes).toMatchObject({ clienteId: 7, clienteNome: "Rastro Sul", visao: "todas" });
    expect(pedido?.tipo === "central" && pedido.opcoes.status).toEqual(TODOS_STATUS);
  });

  it("recarrega com tarefas:mudou e abre os detalhes do módulo", async () => {
    render(<><ModaisTarefas /><PainelTarefas modo="ficha" clienteId={7} /></>);
    await screen.findByText("Pendente 1");
    act(() => { window.dispatchEvent(new CustomEvent(EVENTO_TAREFAS_MUDOU)); });
    await waitFor(() => expect(fetch.mock.calls.filter((c) => String(c[0]) === "/api/tarefas?cliente_id=7")).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Pendente 2" }));
    expect(await screen.findByRole("dialog", { name: "Pendente 2" })).toBeInTheDocument();
  });
});

describe("PainelTarefas modo minha-conta", () => {
  it("separa Minhas tarefas e Tarefas delegadas, só abertas", async () => {
    render(<><ModaisTarefas /><PainelTarefas modo="minha-conta" /></>);
    await screen.findByText("Recebi do Bruno");
    expect(within(secao("Minhas tarefas")).getByText("Recebi do Bruno")).toBeInTheDocument();
    expect(within(secao("Tarefas delegadas")).getByText("Passei pro Bruno")).toBeInTheDocument();
    expect(within(secao("Tarefas delegadas")).getByText("Passei pra Carla")).toBeInTheDocument();
    expect(screen.queryByText("Minha encerrada")).toBeNull();
    expect(document.querySelector(".cartao-contador")?.textContent).toBe("3");
  });
});

describe("PainelTarefas modo equipe", () => {
  it("mostra só as tarefas entre mim e a pessoa, sem checkbox de concluídas", async () => {
    render(<><ModaisTarefas /><PainelTarefas modo="equipe" usuarioId="u2" nome="Bruno Lima" /></>);
    await screen.findByText("Recebi do Bruno");
    expect(within(secao("Você passou pra Bruno")).getByText("Passei pro Bruno")).toBeInTheDocument();
    expect(within(secao("Bruno passou pra você")).getByText("Recebi do Bruno")).toBeInTheDocument();
    expect(screen.queryByText("Passei pra Carla")).toBeNull();
    expect(screen.queryByLabelText(/concluídas/i)).toBeNull();
  });

  it("Nova tarefa já vem com a pessoa como responsável e o link abre a Central pela pessoa", async () => {
    render(<><ModaisTarefas /><PainelTarefas modo="equipe" usuarioId="u2" nome="Bruno Lima" /></>);
    await screen.findByText("Recebi do Bruno");
    fireEvent.click(screen.getByRole("button", { name: "+ Nova tarefa" }));
    let pedido = lerPilha().at(-1);
    expect(pedido?.tipo === "form" && pedido.opcoes.responsavelId).toBe("u2");
    fireEvent.click(screen.getByRole("button", { name: "Ver todas as tarefas entre vocês" }));
    pedido = lerPilha().at(-1);
    expect(pedido?.tipo === "central" && pedido.opcoes).toMatchObject({ pessoaId: "u2", pessoaNome: "Bruno Lima", visao: "todas" });
  });
});
