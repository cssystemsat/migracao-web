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
  it("valida título e prazo inline e não envia; prazo nasce em hoje com atalhos", async () => {
    act(() => abrirModalTarefa());
    expect(await screen.findByRole("button", { name: "Hoje", pressed: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Amanhã" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sexta" })).toBeTruthy();
    expect(screen.queryByLabelText("Prazo")).toBeNull(); // data só em "Escolher data"
    fireEvent.click(screen.getByRole("button", { name: "Escolher data" }));
    const prazo = screen.getByLabelText("Prazo") as HTMLInputElement;
    expect(prazo.value).not.toBe("");
    fireEvent.change(prazo, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe o título.")).toBeTruthy();
    expect(screen.getByText("Informe o prazo.")).toBeTruthy();
    expect(chamadas.some((c) => c.chave === "POST /api/tarefas")).toBe(false);
  });

  it("cria com cliente escolhido no combobox, privada por padrão, e avisa a mudança", async () => {
    rotas["POST /api/tarefas"] = () => ({ ok: true, tarefa: tarefaFalsa() });
    const aoSalvar = vi.fn();
    const evento = vi.fn();
    window.addEventListener(EVENTO_TAREFAS_MUDOU, evento);
    act(() => abrirModalTarefa({ aoSalvar }));

    const vinculo = await screen.findByRole("switch", { name: /Vincular a um cliente/ });
    expect(vinculo).not.toBeChecked();
    fireEvent.click(vinculo);
    expect(screen.getByText("Aparece na Ficha do cliente para quem tem acesso a ela.")).toBeTruthy();
    const cliente = await screen.findByRole("combobox", { name: /Cliente/ });
    fireEvent.click(cliente);
    fireEvent.change(cliente, { target: { value: "agil" } });
    fireEvent.mouseDown(await screen.findByRole("option", { name: "Ágil Frotas" }));
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Treinar equipe" } });
    fireEvent.click(screen.getByRole("button", { name: "Escolher data" }));
    fireEvent.change(screen.getByLabelText("Prazo"), { target: { value: "2026-12-20" } });
    expect(screen.getByRole("switch", { name: /Pública/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(aoSalvar).toHaveBeenCalledOnce());
    expect(chamadas.find((c) => c.chave === "POST /api/tarefas")?.corpo).toEqual({
      titulo: "Treinar equipe", descricao: "", data_limite: "2026-12-20", responsavel_id: "u1", cliente_id: 6, publica: false, urgencia: "normal",
    });
    expect(evento).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    window.removeEventListener(EVENTO_TAREFAS_MUDOU, evento);
  });

  it("sem vínculo: não mostra o campo de cliente e envia cliente_id vazio", async () => {
    rotas["POST /api/tarefas"] = () => ({ ok: true, tarefa: tarefaFalsa() });
    act(() => abrirModalTarefa());
    expect(await screen.findByRole("switch", { name: /Vincular a um cliente/ })).not.toBeChecked();
    expect(screen.queryByRole("combobox", { name: /Cliente/ })).toBeNull();
    expect(screen.getByRole("switch", { name: /Pública/ })).toHaveAccessibleName(/Aparece no Quadro da Equipe\./);
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Solta" } });
    fireEvent.click(screen.getByRole("button", { name: "Escolher data" }));
    fireEvent.change(screen.getByLabelText("Prazo"), { target: { value: "2026-12-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(chamadas.find((c) => c.chave === "POST /api/tarefas")?.corpo).toMatchObject({ cliente_id: "" }));
  });

  it("vínculo ligado sem cliente escolhido (vazio ou digitado fora da lista) vira erro inline", async () => {
    act(() => abrirModalTarefa());
    fireEvent.click(await screen.findByRole("switch", { name: /Vincular a um cliente/ }));
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "X" } });
    fireEvent.click(screen.getByRole("button", { name: "Escolher data" }));
    fireEvent.change(screen.getByLabelText("Prazo"), { target: { value: "2026-12-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Escolha o cliente ou desligue o vínculo")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: /Cliente/ }), { target: { value: "Inexistente" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Escolha o cliente ou desligue o vínculo")).toBeTruthy();
    // Desligar o vínculo tira o erro e deixa salvar sem cliente.
    rotas["POST /api/tarefas"] = () => ({ ok: true, tarefa: tarefaFalsa() });
    fireEvent.click(screen.getByRole("switch", { name: /Vincular a um cliente/ }));
    expect(screen.queryByText("Escolha o cliente ou desligue o vínculo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(chamadas.find((c) => c.chave === "POST /api/tarefas")?.corpo).toMatchObject({ cliente_id: "" }));
  });

  it("editando tarefa com cliente: tag fixa, PUT e erro do servidor inline", async () => {
    rotas["PUT /api/tarefas/9"] = () => ({ ok: false, error: "Responsável não encontrado." });
    act(() => abrirModalTarefa({ tarefa: tarefaFalsa({ id: 9, cliente_id: 5, cliente_nome: "Rastro Sul", publica: false }) }));
    expect(await screen.findByText("Editar tarefa")).toBeTruthy();
    expect(screen.getByRole("switch", { name: /Vincular a um cliente/ })).toBeChecked();
    expect(screen.queryByRole("combobox", { name: /Cliente/ })).toBeNull();
    expect(screen.getByText("Rastro Sul")).toHaveClass("tarefa-form-tag");
    expect(screen.getByRole("switch", { name: /Pública/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Responsável não encontrado.");
    expect(chamadas.find((c) => c.chave === "PUT /api/tarefas/9")?.corpo).toMatchObject({ cliente_id: 5, publica: false });
  });

  it("urgência: segmentado em Normal na criação; na edição mostra o atual e envia o escolhido", async () => {
    rotas["PUT /api/tarefas/9"] = () => ({ ok: true, tarefa: tarefaFalsa({ id: 9 }) });
    act(() => abrirModalTarefa({ tarefa: tarefaFalsa({ id: 9, urgencia: "alta" }) }));
    const grupo = await screen.findByRole("group", { name: "Urgência" });
    expect(screen.getByRole("button", { name: "Alta", pressed: true })).toBeTruthy();
    expect(grupo).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Urgente" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(chamadas.find((c) => c.chave === "PUT /api/tarefas/9")?.corpo).toMatchObject({ urgencia: "urgente" }));
  });

  it("editando: desligar o vínculo avisa e o PUT desvincula (cliente_id vazio)", async () => {
    rotas["PUT /api/tarefas/9"] = () => ({ ok: true, tarefa: tarefaFalsa({ id: 9 }) });
    act(() => abrirModalTarefa({ tarefa: tarefaFalsa({ id: 9, cliente_id: 5, cliente_nome: "Rastro Sul" }) }));
    fireEvent.click(await screen.findByRole("switch", { name: /Vincular a um cliente/ }));
    expect(screen.getByRole("status")).toHaveTextContent("A tarefa não vai mais aparecer na Ficha deste cliente.");
    expect(screen.queryByText("Rastro Sul")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(chamadas.find((c) => c.chave === "PUT /api/tarefas/9")?.corpo).toMatchObject({ cliente_id: "" }));
  });

  it("aberto pela Ficha: vínculo ligado com tag; desligar avisa, religar volta a tag", async () => {
    act(() => abrirModalTarefa({ clienteId: 5, clienteNome: "Rastro Sul" }));
    const vinculo = await screen.findByRole("switch", { name: /Vincular a um cliente/ });
    expect(vinculo).toBeChecked();
    expect(screen.getByText("Rastro Sul")).toHaveClass("tarefa-form-tag");
    fireEvent.click(vinculo);
    expect(screen.getByRole("status")).toHaveTextContent("A tarefa não vai mais aparecer na Ficha deste cliente.");
    fireEvent.click(vinculo);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("Rastro Sul")).toHaveClass("tarefa-form-tag");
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

  it("mostra a urgência e permite mudar sem abrir o Editar", async () => {
    rotas["PUT /api/tarefas/4"] = () => ({ ok: true, tarefa: tarefaFalsa({ id: 4, urgencia: "urgente" }) });
    const aoMudar = vi.fn();
    await act(() => abrirDetalhesTarefa(tarefaFalsa({ id: 4 }), aoMudar));
    expect(screen.getByRole("button", { name: "Normal", pressed: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Urgente" }));
    await waitFor(() => expect(aoMudar).toHaveBeenCalledOnce());
    expect(chamadas.find((c) => c.chave === "PUT /api/tarefas/4")?.corpo).toMatchObject({ urgencia: "urgente", titulo: "Ligar para o cliente" });
    expect(screen.getByRole("button", { name: "Urgente", pressed: true })).toBeTruthy();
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

  it("por id: acha em minhas_e_criadas ou nas públicas; se não achar, avisa e abre a Central", async () => {
    rotas["GET /api/tarefas?minhas_e_criadas=1"] = () => ({ ok: true, tarefas: [tarefaFalsa({ id: 4, titulo: "Achada" })] });
    rotas["GET /api/tarefas?publicas=1"] = () => ({ ok: true, tarefas: [tarefaFalsa({ id: 7, titulo: "Pública de outra pessoa" })] });
    await act(() => abrirDetalhesTarefa(4));
    expect(screen.getByText("Achada", { selector: "h3" })).toBeTruthy();
    act(() => limparPilha());

    // Marcada num comentário de tarefa pública que não é minha.
    await act(() => abrirDetalhesTarefa(7));
    expect(screen.getByText("Pública de outra pessoa", { selector: "h3" })).toBeTruthy();
    act(() => limparPilha());

    await act(() => abrirDetalhesTarefa(99));
    expect(screen.getByRole("status")).toHaveTextContent("Essa tarefa não existe mais ou não está com você.");
    expect(await screen.findByRole("dialog", { name: "Central de tarefas" })).toBeInTheDocument();
  });
});
