import { act, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tarefaFalsa } from "../testes/tarefa";
import { EVENTO_TAREFAS_MUDOU } from "./api";
import { limparPilha } from "./modais";
import { ModaisTarefas } from "./ModaisTarefas";
import { QuadroTarefas } from "./QuadroTarefas";

// Eu = u1 (área CS). u2 = Bruno (Comercial).
type Rota = (corpo: unknown) => unknown;
let rotas: Record<string, Rota>;
let chamadas: { chave: string; corpo: unknown }[];

const PUBLICAS = [
  tarefaFalsa({ id: 1, titulo: "Minha pendente", responsavel_id: "u1", criado_por: "u2", criado_por_nome: "Bruno Lima", data_limite: "2099-01-10" }),
  tarefaFalsa({ id: 2, titulo: "Minha concluída", responsavel_id: "u1", criado_por: "u1", concluida: true, resultado: "concluida" }),
  tarefaFalsa({ id: 3, titulo: "Do Bruno", responsavel_id: "u2", responsavel_nome: "Bruno Lima", criado_por: "u1", data_limite: "2099-01-12" }),
];

beforeEach(() => {
  chamadas = [];
  document.body.dataset.usuarioId = "u1";
  document.body.dataset.usuarioPerfil = "adm";
  rotas = {
    "GET /api/tarefas?publicas=1": () => ({ ok: true, tarefas: PUBLICAS }),
    "GET /api/equipe": () => ({ ok: true, usuarios: [{ id: "u1", nome: "Ana Souza", area: "CS" }, { id: "u2", nome: "Bruno Lima", area: "Comercial" }] }),
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const chave = `${init?.method || "GET"} ${url}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ chave, corpo });
    const rota = rotas[chave];
    return new Response(JSON.stringify(rota ? rota(corpo) : { ok: false, error: `sem rota ${chave}` }));
  }));
});
afterEach(() => { act(() => limparPilha()); vi.unstubAllGlobals(); });

const coluna = (nome: string) => screen.getByRole("region", { name: nome });
const card = (titulo: string) => screen.getByText(titulo).closest(".tarefa-card") as HTMLElement;
const carregadas = () => chamadas.filter((c) => c.chave === "GET /api/tarefas?publicas=1").length;

function arrastar(origem: HTMLElement, destino: HTMLElement, id: number) {
  const dados = new Map<string, string>();
  const dataTransfer = { setData: (k: string, v: string) => dados.set(k, v), getData: (k: string) => dados.get(k) ?? "" };
  fireEvent.dragStart(origem, { dataTransfer });
  fireEvent.dragOver(destino, { dataTransfer });
  const drop = createEvent.drop(destino);
  Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
  fireEvent(destino, drop);
  expect(dados.get("text/plain")).toBe(String(id));
}

async function montar() {
  render(<><ModaisTarefas /><QuadroTarefas /></>);
  await screen.findByText("Minha pendente");
  await waitFor(() => expect(screen.getByRole("option", { name: "CS" })).toBeInTheDocument());
}

describe("QuadroTarefas", () => {
  it("colunas por estado, contagem e filtros de área, responsável e criada por", async () => {
    await montar();
    expect(within(coluna("Pendentes")).getByText("Minha pendente")).toBeInTheDocument();
    expect(within(coluna("Concluídas")).getByText("Minha concluída")).toBeInTheDocument();
    expect(screen.getByText("3 de 3 tarefas")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Área" }), { target: { value: "Comercial" } });
    expect(screen.getByText("1 de 3 tarefas")).toBeInTheDocument();
    expect(screen.queryByText("Minha pendente")).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Área" }), { target: { value: "" } });

    const criador = screen.getByRole("combobox", { name: "Criada por" });
    fireEvent.click(criador);
    fireEvent.change(criador, { target: { value: "brun" } });
    fireEvent.mouseDown(await screen.findByRole("option", { name: "Bruno Lima" }));
    expect(screen.getByText("1 de 3 tarefas")).toBeInTheDocument();
    expect(screen.getByText("Minha pendente")).toBeInTheDocument();
  });

  it("só o responsável move: card dos outros sem arrastar, sem Mover para e com o motivo no hover", async () => {
    await montar();
    const doBruno = card("Do Bruno");
    expect(doBruno).toHaveAttribute("title", "Só o responsável pela tarefa pode mudar o status");
    expect(doBruno.getAttribute("draggable")).toBeNull();
    expect(within(doBruno).queryByRole("combobox")).toBeNull();
    expect(card("Minha pendente")).toHaveAttribute("draggable", "true");
  });

  it("arrastar para Em andamento usa a rota de andamento e recarrega", async () => {
    rotas["POST /api/tarefas/1/andamento"] = () => ({ ok: true, tarefa: PUBLICAS[0] });
    await montar();
    arrastar(card("Minha pendente"), coluna("Em andamento"), 1);
    await waitFor(() => expect(chamadas.find((c) => c.chave === "POST /api/tarefas/1/andamento")?.corpo).toEqual({ em_andamento: true }));
    await waitFor(() => expect(carregadas()).toBe(2));
  });

  it("arrastar para Cancelada pede o motivo; desistir não salva e o card fica na origem", async () => {
    await montar();
    arrastar(card("Minha pendente"), coluna("Canceladas"), 1);
    const dlg = await screen.findByRole("dialog", { name: "Finalizar tarefa" });
    expect(within(dlg).getByRole("radio", { name: "Cancelada" })).toBeChecked();
    fireEvent.click(within(dlg).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(chamadas.some((c) => c.chave.startsWith("POST"))).toBe(false);
    expect(within(coluna("Pendentes")).getByText("Minha pendente")).toBeInTheDocument();
  });

  it("de Concluída para Cancelada troca direto, sem reabrir", async () => {
    rotas["POST /api/tarefas/2/concluir"] = () => ({ ok: true });
    await montar();
    arrastar(card("Minha concluída"), coluna("Canceladas"), 2);
    const dlg = await screen.findByRole("dialog", { name: "Finalizar tarefa" });
    fireEvent.change(within(dlg).getByLabelText(/obrigatório/), { target: { value: "Cliente desistiu" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Finalizar" }));
    await waitFor(() => expect(chamadas.find((c) => c.chave === "POST /api/tarefas/2/concluir")?.corpo)
      .toEqual({ resultado: "cancelada", descricao: "Cliente desistiu" }));
    expect(chamadas.some((c) => c.chave === "POST /api/tarefas/2/reabrir")).toBe(false);
  });

  it("Mover para… Concluída abre o Finalizar com Concluída marcada e foco no botão", async () => {
    await montar();
    fireEvent.change(within(card("Minha pendente")).getByRole("combobox", { name: /Mover para/ }), { target: { value: "concluida" } });
    const dlg = await screen.findByRole("dialog", { name: "Finalizar tarefa" });
    expect(within(dlg).getByRole("radio", { name: "Concluída" })).toBeChecked();
    await waitFor(() => expect(within(dlg).getByRole("button", { name: "Finalizar" })).toHaveFocus());
  });

  it("recarrega com tarefas:mudou", async () => {
    await montar();
    act(() => { window.dispatchEvent(new CustomEvent(EVENTO_TAREFAS_MUDOU)); });
    await waitFor(() => expect(carregadas()).toBe(2));
  });
});
