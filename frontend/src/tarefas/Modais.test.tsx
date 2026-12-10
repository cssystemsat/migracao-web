import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tarefaFalsa } from "../testes/tarefa";
import { abrirDetalhesTarefa, abrirModalTarefa, finalizarTarefa } from "./acoes";
import { EVENTO_TAREFAS_MUDOU } from "./api";
import { limparPilha } from "./modais";
import { ModaisTarefas } from "./ModaisTarefas";

// fetch falso: responde por "MÉTODO url" e guarda as chamadas.
type Rota = (corpo: unknown) => unknown;
let rotas: Record<string, Rota>;
let chamadas: { chave: string; corpo: unknown }[];

beforeEach(() => {
  chamadas = [];
  rotas = {
    "GET /api/app-usuarios/opcoes": () => ({ ok: true, usuarios: [{ id: "u1", nome: "Ana Souza" }, { id: "u2", nome: "Bruno Lima" }] }),
    "GET /api/clientes": () => ({ ok: true, clientes: [{ id: 5, cliente: "Rastro Sul", idcentral: "55" }, { id: 6, cliente: "Ágil Frotas", idcentral: "66" }] }),
  };
  document.body.dataset.usuarioId = "u1";
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const chave = `${init?.method || "GET"} ${url}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ chave, corpo });
    const rota = rotas[chave];
    return new Response(JSON.stringify(rota ? rota(corpo) : { ok: false, error: `sem rota ${chave}` }));
  }));
  render(<ModaisTarefas />);
});

afterEach(() => {
  act(() => limparPilha());
  vi.unstubAllGlobals();
});

describe("TarefaFormModal", () => {
  it("valida título e prazo inline e não envia", async () => {
    act(() => abrirModalTarefa());
    fireEvent.click(await screen.findByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe o título.")).toBeTruthy();
    expect(screen.getByText("Informe o prazo.")).toBeTruthy();
    expect(chamadas.some((c) => c.chave === "POST /api/tarefas")).toBe(false);
  });

  it("cria com cliente escolhido no combobox, pública por padrão, e avisa a mudança", async () => {
    rotas["POST /api/tarefas"] = () => ({ ok: true, tarefa: tarefaFalsa() });
    const aoSalvar = vi.fn();
    const evento = vi.fn();
    window.addEventListener(EVENTO_TAREFAS_MUDOU, evento);
    act(() => abrirModalTarefa({ aoSalvar }));

    const cliente = await screen.findByRole("combobox", { name: /Cliente/ });
    fireEvent.click(cliente);
    fireEvent.change(cliente, { target: { value: "agil" } });
    fireEvent.mouseDown(await screen.findByRole("option", { name: "Ágil Frotas" }));
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Treinar equipe" } });
    fireEvent.change(screen.getByLabelText("Prazo"), { target: { value: "2026-12-20" } });
    expect(screen.getByRole("switch", { name: /Pública/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(aoSalvar).toHaveBeenCalledOnce());
    expect(chamadas.find((c) => c.chave === "POST /api/tarefas")?.corpo).toEqual({
      titulo: "Treinar equipe", descricao: "", data_limite: "2026-12-20", responsavel_id: "u1", cliente_id: 6, publica: true,
    });
    expect(evento).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    window.removeEventListener(EVENTO_TAREFAS_MUDOU, evento);
  });

  it("cliente digitado que não está na lista vira erro inline", async () => {
    act(() => abrirModalTarefa());
    const cliente = await screen.findByRole("combobox", { name: /Cliente/ });
    fireEvent.change(cliente, { target: { value: "Inexistente" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText(/Cliente não encontrado/)).toBeTruthy();
  });

  it("editando tarefa com cliente: tag fixa, PUT e erro do servidor inline", async () => {
    rotas["PUT /api/tarefas/9"] = () => ({ ok: false, error: "Responsável não encontrado." });
    act(() => abrirModalTarefa({ tarefa: tarefaFalsa({ id: 9, cliente_id: 5, cliente_nome: "Rastro Sul", publica: false }) }));
    expect(await screen.findByText("Editar tarefa")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: /Cliente/ })).toBeNull();
    expect(screen.getByText("Rastro Sul")).toHaveClass("tarefa-form-tag");
    expect(screen.getByRole("switch", { name: /Pública/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Responsável não encontrado.");
    expect(chamadas.find((c) => c.chave === "PUT /api/tarefas/9")?.corpo).toMatchObject({ cliente_id: 5, publica: false });
  });

  it("clienteId fixo sem nome busca o nome na lista; Esc e X fecham", async () => {
    act(() => abrirModalTarefa({ clienteId: 5 }));
    expect(await screen.findByText("Rastro Sul")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => abrirModalTarefa());
    fireEvent.click(await screen.findByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("TarefaFinalizarModal", () => {
  it("cancelada exige motivo; depois envia o desfecho", async () => {
    rotas["POST /api/tarefas/1/concluir"] = () => ({ ok: true });
    let fim: Promise<boolean> = Promise.resolve(false);
    act(() => { fim = finalizarTarefa(tarefaFalsa(), "cancelada"); });
    fireEvent.click(await screen.findByRole("button", { name: "Finalizar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Descreva por que");
    fireEvent.change(screen.getByLabelText(/obrigatório/), { target: { value: "Cliente desistiu" } });
    fireEvent.click(screen.getByRole("button", { name: "Finalizar" }));
    expect(await fim).toBe(true);
    expect(chamadas.find((c) => c.chave === "POST /api/tarefas/1/concluir")?.corpo).toEqual({ resultado: "cancelada", descricao: "Cliente desistiu" });
  });

  it("desistir não chama a API", async () => {
    let fim: Promise<boolean> = Promise.resolve(true);
    act(() => { fim = finalizarTarefa(tarefaFalsa()); });
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(await fim).toBe(false);
    expect(chamadas.some((c) => c.chave.includes("concluir"))).toBe(false);
  });
});

describe("TarefaDetalhesModal", () => {
  it("mostra dados e desfecho; Reabrir chama a rota e fecha", async () => {
    rotas["POST /api/tarefas/3/reabrir"] = () => ({ ok: true });
    const aoMudar = vi.fn();
    const t = tarefaFalsa({ id: 3, concluida: true, resultado: "cancelada", resultado_descricao: "Sem verba", finalizada_por_nome: "Ana", concluida_em: "2026-12-09" });
    await act(() => abrirDetalhesTarefa(t, aoMudar));
    expect(screen.getByText("Cancelada por Ana em 09/12/2026")).toBeTruthy();
    expect(screen.getByText("Sem verba")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir tarefa" }));
    await waitFor(() => expect(aoMudar).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Finalizar abre por cima e Esc fecha só o de cima", async () => {
    await act(() => abrirDetalhesTarefa(tarefaFalsa()));
    fireEvent.click(screen.getByRole("button", { name: "Finalizar tarefa" }));
    expect(await screen.findAllByRole("dialog")).toHaveLength(2);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByText("Ligar para o cliente", { selector: "h3" })).toBeTruthy();
  });

  it("Excluir pede confirmação", async () => {
    rotas["DELETE /api/tarefas/1"] = () => ({ ok: true });
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await act(() => abrirDetalhesTarefa(tarefaFalsa()));
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(chamadas.some((c) => c.chave === "DELETE /api/tarefas/1")).toBe(false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Excluir" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(chamadas.some((c) => c.chave === "DELETE /api/tarefas/1")).toBe(true);
  });

  it("por id: acha em minhas_e_criadas; se não achar, avisa e abre a Central", async () => {
    rotas["GET /api/tarefas?minhas_e_criadas=1"] = () => ({ ok: true, tarefas: [tarefaFalsa({ id: 4, titulo: "Achada" })] });
    await act(() => abrirDetalhesTarefa(4));
    expect(screen.getByText("Achada", { selector: "h3" })).toBeTruthy();
    act(() => limparPilha());

    window.abrirCentralTarefas = vi.fn();
    await act(() => abrirDetalhesTarefa(99));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Essa tarefa não existe mais ou não está com você.");
    expect(window.abrirCentralTarefas).toHaveBeenCalledOnce();
    delete window.abrirCentralTarefas;
  });
});
