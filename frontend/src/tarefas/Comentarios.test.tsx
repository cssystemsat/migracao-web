import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tarefaFalsa } from "../testes/tarefa";
import { abrirDetalhesTarefa } from "./acoes";
import { EVENTO_TAREFAS_MUDOU } from "./api";
import { limparPilha } from "./modais";
import { ModaisTarefas } from "./ModaisTarefas";
import { limparCacheMencao } from "../mencao";
import { DICA_MENCAO_PRIVADA, mencionaveisDaTarefa } from "./TarefaComentarios";
import type { ComentarioTarefa } from "./tipos";

type Rota = (corpo: unknown) => unknown;
let rotas: Record<string, Rota>;
let chamadas: { chave: string; corpo: unknown }[];

const comentario = (campos: Partial<ComentarioTarefa> = {}): ComentarioTarefa => ({
  id: 1, tarefa_id: 1, texto: "Liguei e ninguém atendeu", autor_id: "u2", autor_nome: "Bruno Lima",
  criado_em: "2026-12-10T13:00:00+00:00", editado_em: null, removido: false, removido_em: null,
  removido_por_nome: "", pode_editar: false, pode_excluir: false, ...campos,
});

beforeEach(() => {
  chamadas = [];
  rotas = {};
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
  limparCacheMencao();
});

const abrir = async (t = tarefaFalsa()) => {
  await act(() => abrirDetalhesTarefa(t));
  return screen.findByRole("region", { name: "Comentários" });
};

describe("Comentários da tarefa", () => {
  it("lista comentários, removido aparece com quem e quando, e sem ações de quem não pode", async () => {
    rotas["GET /api/tarefas/1/comentarios"] = () => ({ ok: true, comentarios: [
      comentario(),
      comentario({ id: 2, removido: true, texto: "", removido_por_nome: "Admin", removido_em: "2026-12-10T14:00:00+00:00" }),
    ] });
    const bloco = await abrir();
    expect(await within(bloco).findByText("Liguei e ninguém atendeu")).toBeTruthy();
    expect(within(bloco).getByText(/^Comentário removido por Admin em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)).toBeTruthy();
    expect(within(bloco).getByRole("heading", { name: "Comentários (1)" })).toBeTruthy();
    expect(within(bloco).queryByRole("button", { name: "Editar" })).toBeNull();
    expect(within(bloco).queryByRole("button", { name: "Apagar" })).toBeNull();
  });

  it("comenta com as menções coletadas, limpa o campo e avisa tarefas:mudou", async () => {
    rotas["GET /api/tarefas/1/comentarios"] = () => ({ ok: true, comentarios: [] });
    rotas["POST /api/tarefas/1/comentarios"] = (corpo) => ({ ok: true, comentario: comentario({ id: 9, texto: (corpo as { texto: string }).texto, autor_id: "u1", autor_nome: "Ana Souza", pode_editar: true, pode_excluir: true }) });
    rotas["GET /api/app-usuarios/opcoes"] = () => ({ ok: true, usuarios: [{ id: "u1", nome: "Ana Souza" }, { id: "u2", nome: "Bruno Lima" }] });
    const evento = vi.fn();
    window.addEventListener(EVENTO_TAREFAS_MUDOU, evento);
    const bloco = await abrir();
    expect(await within(bloco).findByText("Nenhum comentário ainda.")).toBeTruthy();

    const campo = within(bloco).getByRole("textbox", { name: "Novo comentário" }) as HTMLTextAreaElement;
    const botao = within(bloco).getByRole("button", { name: "Comentar" });
    expect(botao).toBeDisabled();
    // "@Bru" abre o menu (sem eu mesma); escolher insere o nome completo.
    fireEvent.input(campo, { target: { value: "  @Bru" } });
    const opcao = await within(bloco).findByRole("button", { name: "Bruno Lima" });
    expect(within(bloco).queryByRole("button", { name: "Ana Souza" })).toBeNull();
    fireEvent.mouseDown(opcao);
    expect(campo.value).toBe("  @Bruno Lima ");
    expect(within(bloco).queryByRole("button", { name: "Bruno Lima" })).toBeNull();
    fireEvent.input(campo, { target: { value: "  @Bruno Lima pode ver?  " } });
    fireEvent.click(botao);
    expect(await within(bloco).findByText("@Bruno Lima pode ver?")).toBeTruthy();
    expect(chamadas.find((c) => c.chave === "POST /api/tarefas/1/comentarios")?.corpo)
      .toEqual({ texto: "@Bruno Lima pode ver?", mencionados: ["u2"] });
    expect(campo.value).toBe("");
    expect(evento).toHaveBeenCalledOnce();
    window.removeEventListener(EVENTO_TAREFAS_MUDOU, evento);
  });

  it("edita o próprio comentário e apaga com confirmação", async () => {
    rotas["GET /api/tarefas/1/comentarios"] = () => ({ ok: true, comentarios: [comentario({ autor_id: "u1", autor_nome: "Ana Souza", pode_editar: true, pode_excluir: true })] });
    rotas["PUT /api/tarefas/comentarios/1"] = (corpo) => ({ ok: true, comentario: comentario({ texto: (corpo as { texto: string }).texto, autor_nome: "Ana Souza", editado_em: "2026-12-10T15:00:00+00:00", pode_editar: true, pode_excluir: true }) });
    rotas["DELETE /api/tarefas/comentarios/1"] = () => ({ ok: true, comentario: comentario({ removido: true, texto: "", removido_por_nome: "Ana Souza", removido_em: "2026-12-10T16:00:00+00:00" }) });
    const bloco = await abrir();
    fireEvent.click(await within(bloco).findByRole("button", { name: "Editar" }));
    fireEvent.change(within(bloco).getByRole("textbox", { name: "Editar comentário" }), { target: { value: "Atendeu na segunda" } });
    fireEvent.click(within(bloco).getByRole("button", { name: "Salvar" }));
    expect(await within(bloco).findByText("Atendeu na segunda")).toBeTruthy();
    expect(within(bloco).getByText("(editado)")).toBeTruthy();

    vi.stubGlobal("confirm", vi.fn(() => true));
    fireEvent.click(within(bloco).getByRole("button", { name: "Apagar" }));
    expect(await within(bloco).findByText(/^Comentário removido por Ana Souza/)).toBeTruthy();
    expect(within(bloco).getByRole("heading", { name: "Comentários" })).toBeTruthy();
  });

  it("Esc na edição fecha só a edição, não o modal", async () => {
    rotas["GET /api/tarefas/1/comentarios"] = () => ({ ok: true, comentarios: [comentario({ pode_editar: true })] });
    const bloco = await abrir();
    fireEvent.click(await within(bloco).findByRole("button", { name: "Editar" }));
    fireEvent.keyDown(within(bloco).getByRole("textbox", { name: "Editar comentário" }), { key: "Escape" });
    await waitFor(() => expect(within(bloco).queryByRole("textbox", { name: "Editar comentário" })).toBeNull());
    expect(screen.getByRole("dialog", { name: "Ligar para o cliente" })).toBeInTheDocument();
  });

  it("tarefa privada: @ só com quem criou e o responsável, com a dica", async () => {
    rotas["GET /api/tarefas/1/comentarios"] = () => ({ ok: true, comentarios: [] });
    const bloco = await abrir(tarefaFalsa({ publica: false }));
    const campo = within(bloco).getByRole("textbox", { name: "Novo comentário" });
    fireEvent.input(campo, { target: { value: "@" } });
    // Eu (u1) sou a responsável: sobra quem criou.
    expect(await within(bloco).findByRole("button", { name: "Bruno Lima" })).toBeTruthy();
    expect(within(bloco).getByText(DICA_MENCAO_PRIVADA)).toBeTruthy();
    // Esc fecha só o menu, não o modal.
    fireEvent.keyDown(campo, { key: "Escape" });
    await waitFor(() => expect(within(bloco).queryByText(DICA_MENCAO_PRIVADA)).toBeNull());
    expect(screen.getByRole("dialog", { name: "Ligar para o cliente" })).toBeInTheDocument();
  });

  it("tarefa pública: @ com todos menos eu, sem dica", async () => {
    const todos = vi.fn(async () => [{ id: "u1", nome: "Ana Souza" }, { id: "u3", nome: "Caio" }]);
    expect(await mencionaveisDaTarefa(tarefaFalsa({ publica: true }), todos)()).toEqual([{ id: "u3", nome: "Caio" }]);
  });
});
