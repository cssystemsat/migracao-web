import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notificacao } from "./dados";
import { reiniciarSininhoParaTeste } from "./estado";
import { Sininho } from "./Sininho";
import { reiniciarNotificacoesParaTeste, TelaNotificacoes } from "./TelaNotificacoes";

const agora = new Date().toISOString();
const n = (id: number, lida = false): Notificacao => ({ id, tipo: "x", texto: `Aviso ${id}`, lida, criado_em: agora, entidade_tipo: null, entidade_id: null });

let todas: Notificacao[];
let temMais: boolean;
let chamadas: string[];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  todas = [n(3), n(2, true), n(1)];
  temMais = false;
  chamadas = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    chamadas.push(`${init?.method || "GET"} ${u}`);
    if (u.startsWith("/api/notificacoes?")) {
      const p = new URL(u, "http://x").searchParams;
      let itens = p.get("somente_nao_lidas") ? todas.filter((x) => !x.lida) : todas;
      const antes = Number(p.get("antes_de_id") || 0);
      if (antes) itens = [n(0)];
      return resposta({ ok: true, notificacoes: itens.slice(0, Number(p.get("limite"))), total_nao_lidas: todas.filter((x) => !x.lida).length, tem_mais: temMais && !antes });
    }
    if (u === "/api/notificacoes/ler-todas") { todas = todas.map((x) => ({ ...x, lida: true })); return resposta({ ok: true }); }
    const m = u.match(/^\/api\/notificacoes\/(\d+)\/ler$/);
    if (m) { todas = todas.map((x) => (x.id === Number(m[1]) ? { ...x, lida: true } : x)); return resposta({ ok: true }); }
    return resposta({ ok: false });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  reiniciarNotificacoesParaTeste();
  reiniciarSininhoParaTeste();
  delete window.irParaTela;
});

describe("Página Notificações", () => {
  it("lista agrupada, filtro Não lidas na hora, carregar mais e marcar todas", async () => {
    temMais = true;
    render(<><Sininho /><TelaNotificacoes /></>);
    expect(await screen.findByText("Aviso 3")).toBeTruthy();
    expect(screen.getByText("Hoje")).toBeTruthy();
    // A página atualiza o contador do sininho.
    expect(screen.getByRole("button", { name: "Notificações" })).toHaveTextContent("2");

    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText("Aviso 0")).toBeTruthy();
    expect(chamadas).toContain("GET /api/notificacoes?limite=30&antes_de_id=1");

    fireEvent.click(screen.getByRole("button", { name: "Não lidas" }));
    // Mostra na hora, a partir de "Todas", sem a lida.
    expect(screen.queryByText("Aviso 2")).toBeNull();
    expect(screen.getByText("Aviso 3")).toBeTruthy();
    await waitFor(() => expect(chamadas).toContain("GET /api/notificacoes?limite=30&somente_nao_lidas=1"));

    fireEvent.click(screen.getByRole("button", { name: "Marcar todas como lidas" }));
    expect(await screen.findByText("Nenhuma notificação não lida")).toBeTruthy();
    expect(screen.getByText("Você está em dia.")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Notificações" })).not.toHaveTextContent(/\d/));
  });

  it("clique marca como lida e navega", async () => {
    window.irParaTela = vi.fn();
    todas = [{ ...n(5), entidade_tipo: "tarefa" }];
    render(<TelaNotificacoes />);
    const item = await screen.findByRole("button", { name: /Aviso 5/ });
    expect(item).toHaveClass("notif-item-nao-lida");
    fireEvent.click(item);
    expect(item).not.toHaveClass("notif-item-nao-lida");
    await waitFor(() => expect(window.irParaTela).toHaveBeenCalledWith("minha-conta"));
    expect(chamadas).toContain("POST /api/notificacoes/5/ler");
  });
});

describe("Sininho", () => {
  it("abre com as recentes, Ver todas vai para a página e clique fora fecha", async () => {
    window.irParaTela = vi.fn();
    render(<div><Sininho /><p>fora</p></div>);
    const botao = screen.getByRole("button", { name: "Notificações" });
    fireEvent.click(botao);
    expect(await screen.findByText("Aviso 3")).toBeTruthy();
    expect(chamadas).toContain("GET /api/notificacoes?limite=10");
    expect(botao).toHaveTextContent("2");

    fireEvent.click(screen.getByText("fora"));
    expect(screen.queryByText("Aviso 3")).toBeNull();

    fireEvent.click(botao);
    fireEvent.click(await screen.findByRole("button", { name: "Ver todas as notificações" }));
    expect(window.irParaTela).toHaveBeenCalledWith("notificacoes");
    expect(screen.queryByText("Aviso 3")).toBeNull();
  });

  it("sem notificações mostra o aviso e sem contador", async () => {
    todas = [];
    render(<Sininho />);
    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(await screen.findByText("Nenhuma notificação ainda.")).toBeTruthy();
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Notificações" })).not.toHaveTextContent(/\d/);
  });
});
