import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tarefaFalsa } from "../testes/tarefa";
import { abrirCentralTarefas } from "./acoes";
import { TODOS_STATUS } from "./CentralTarefas";
import { limparPilha } from "./modais";
import { ModaisTarefas } from "./ModaisTarefas";

// Eu = u1. Prazos longe, para nenhuma cair em "atrasada".
const MINHAS_E_CRIADAS = [
  tarefaFalsa({ id: 1, titulo: "Minha pendente", responsavel_id: "u1", criado_por: "u2", data_limite: "2099-01-10", cliente_id: 5, cliente_nome: "Rastro Sul" }),
  tarefaFalsa({ id: 2, titulo: "Minha em andamento", responsavel_id: "u1", criado_por: "u1", em_andamento: true, data_limite: "2099-01-11" }),
  tarefaFalsa({ id: 3, titulo: "Delegada ao Bruno", responsavel_id: "u2", responsavel_nome: "Bruno Lima", criado_por: "u1", data_limite: "2099-01-12", cliente_id: 6, cliente_nome: "Ágil Frotas" }),
  tarefaFalsa({ id: 4, titulo: "Concluída do Bruno", responsavel_id: "u1", criado_por: "u2", criado_por_nome: "Bruno Lima", concluida: true, resultado: "concluida" }),
  tarefaFalsa({ id: 5, titulo: "Delegada à Carla", responsavel_id: "u3", responsavel_nome: "Carla Dias", criado_por: "u1", data_limite: "2099-01-13" }),
];
const DO_CLIENTE_5 = [
  MINHAS_E_CRIADAS[0],
  tarefaFalsa({ id: 20, titulo: "De outra pessoa no cliente", responsavel_id: "u9", criado_por: "u9", cliente_id: 5, cliente_nome: "Rastro Sul", data_limite: "2099-02-01" }),
];

beforeEach(() => {
  document.body.dataset.usuarioId = "u1";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    const corpo = url === "/api/tarefas?minhas_e_criadas=1" ? { ok: true, tarefas: MINHAS_E_CRIADAS }
      : url === "/api/tarefas?cliente_id=5" ? { ok: true, tarefas: DO_CLIENTE_5 }
        : { ok: false };
    return new Response(JSON.stringify(corpo));
  });
  render(<ModaisTarefas />);
});
afterEach(() => { act(() => limparPilha()); vi.restoreAllMocks(); });

const aba = (nome: RegExp) => screen.getByRole("tab", { name: nome });

async function abrir(opcoes = {}) {
  act(() => abrirCentralTarefas(opcoes));
  const dialogo = await screen.findByRole("dialog", { name: "Central de tarefas" });
  await waitFor(() => expect(aba(/Minhas/)).toHaveTextContent(/\d/));
  return dialogo;
}

describe("CentralTarefas", () => {
  it("abas com contagem e padrão Pendente + Em andamento", async () => {
    const dialogo = await abrir();
    expect(aba(/Minhas/)).toHaveTextContent("2");
    expect(aba(/Delegadas/)).toHaveTextContent("2");
    expect(aba(/Todas/)).toHaveTextContent("4");
    expect(aba(/Minhas/)).toHaveAttribute("aria-selected", "true");
    expect(within(dialogo).getByText("Minha pendente")).toBeInTheDocument();
    expect(within(dialogo).queryByText("Delegada ao Bruno")).toBeNull();
    fireEvent.click(aba(/Delegadas/));
    expect(within(dialogo).getByText("Delegada ao Bruno")).toBeInTheDocument();
    expect(within(dialogo).queryByText("Minha pendente")).toBeNull();
  });

  it("chips de status em multisseleção", async () => {
    const dialogo = await abrir();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Em andamento" }));
    expect(within(dialogo).queryByText("Minha em andamento")).toBeNull();
    expect(aba(/Minhas/)).toHaveTextContent("1");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Concluída" }));
    expect(within(dialogo).getByText("Concluída do Bruno")).toBeInTheDocument();
  });

  it("busca por título sem acento", async () => {
    const dialogo = await abrir({ visao: "todas" });
    fireEvent.change(within(dialogo).getByRole("searchbox"), { target: { value: "carla" } });
    expect(within(dialogo).getByText("Delegada à Carla")).toBeInTheDocument();
    expect(within(dialogo).queryByText("Delegada ao Bruno")).toBeNull();
    expect(aba(/Todas/)).toHaveTextContent("1");
  });

  it("filtro inicial de cliente vira chip removível e busca as tarefas do cliente", async () => {
    const dialogo = await abrir({ clienteId: 5, clienteNome: "Rastro Sul", visao: "todas", status: TODOS_STATUS });
    expect(within(dialogo).getByText("De outra pessoa no cliente")).toBeInTheDocument();
    expect(within(dialogo).queryByRole("combobox", { name: "Cliente" })).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover filtro Cliente: Rastro Sul" }));
    await waitFor(() => expect(within(dialogo).queryByText("De outra pessoa no cliente")).toBeNull());
    expect(await within(dialogo).findByText("Delegada à Carla")).toBeInTheDocument();
    expect(within(dialogo).getByRole("combobox", { name: "Cliente" })).toBeInTheDocument();
  });

  it("filtro inicial de pessoa: passei + recebi, inclusive encerradas, removível", async () => {
    const dialogo = await abrir({ pessoaId: "u2", pessoaNome: "Bruno Lima", visao: "todas", status: TODOS_STATUS });
    expect(within(dialogo).getByText("Minha pendente")).toBeInTheDocument();
    expect(within(dialogo).getByText("Delegada ao Bruno")).toBeInTheDocument();
    expect(within(dialogo).getByText("Concluída do Bruno")).toBeInTheDocument();
    expect(within(dialogo).queryByText("Delegada à Carla")).toBeNull();
    expect(within(dialogo).queryByText("Minha em andamento")).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover filtro Pessoa: Bruno Lima" }));
    expect(within(dialogo).getByText("Delegada à Carla")).toBeInTheDocument();
  });

  it("filtro de Pessoa sem abrir pelo perfil: escolher vira chip e o select some", async () => {
    const dialogo = await abrir({ visao: "todas", status: TODOS_STATUS });
    const select = within(dialogo).getByRole("combobox", { name: "Pessoa" });
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Todas", "Bruno Lima", "Carla Dias"]);
    fireEvent.change(select, { target: { value: "u2" } });
    expect(within(dialogo).getByRole("button", { name: "Remover filtro Pessoa: Bruno Lima" })).toBeInTheDocument();
    expect(within(dialogo).queryByRole("combobox", { name: "Pessoa" })).toBeNull();
    expect(within(dialogo).getByText("Delegada ao Bruno")).toBeInTheDocument();
    expect(within(dialogo).queryByText("Delegada à Carla")).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover filtro Pessoa: Bruno Lima" }));
    expect(within(dialogo).getByRole("combobox", { name: "Pessoa" })).toBeInTheDocument();
  });

  it("fecha com Esc", async () => {
    await abrir();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
