import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Post } from "./dados";
import { limparCacheMencao } from "../../mencao";
import { definirOnlineParaTeste } from "../../presenca";
import { TelaFeed } from "./TelaFeed";

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

function post(id: number, extra: Partial<Post> = {}): Post {
  return {
    id, texto: `Post ${id}`, autor_id: "u1", autor_nome: "Ana Lima", tipo: "",
    criado_em: new Date().toISOString(), curtidas_total: 0, curtido_por_mim: false,
    comentarios_total: 0, pode_excluir: true, imagens: [], ...extra,
  };
}

type Rota = (url: string, init?: RequestInit) => Response | undefined;

function simular(posts: Post[], extra?: Rota) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const r = extra?.(url, init);
    if (r) return r;
    if (url === "/api/app-usuarios/opcoes") return json({ ok: true, usuarios: [{ id: "u1", nome: "Ana Lima" }, { id: "u2", nome: "Bruno" }] });
    if (url === "/api/equipe") return json({ ok: true, usuarios: [] });
    if (url.startsWith("/api/feed?")) return json({ ok: true, posts });
    return json({ ok: false, error: "rota não simulada" }, 404);
  });
}

beforeEach(() => {
  document.body.dataset.usuarioId = "u9";
  document.body.dataset.usuarioPerfil = "operador";
  document.body.dataset.usuarioResponsavel = "Eu Mesma";
});

afterEach(() => {
  vi.restoreAllMocks();
  delete window.irParaPerfilEquipe;
  limparCacheMencao();
  definirOnlineParaTeste([]);
});

describe("TelaFeed", () => {
  it("presença: contador N online com os nomes e bolinha no avatar do autor", async () => {
    simular([post(1)]);
    render(<TelaFeed />);
    expect(await screen.findByText("Post 1")).toBeTruthy();
    expect(screen.queryByText(/online$/)).toBeNull();
    act(() => definirOnlineParaTeste(["u1", "u2"]));
    expect(screen.getByText("2 online")).toHaveAttribute("title", "Online agora: Ana Lima, Bruno");
    expect(document.querySelector('[data-presenca-id="u1"]')).toHaveClass("esta-online");
  });

  it("lista os posts com separador de dia e @menção como link", async () => {
    simular([post(2, { texto: "Oi @Bruno, veja isso" }), post(1)]);
    render(<TelaFeed />);
    expect(await screen.findByText("Post 1")).toBeTruthy();
    expect(screen.getByText("Hoje")).toBeTruthy();
    const link = screen.getByRole("link", { name: "@Bruno" });
    expect(link.getAttribute("href")).toBe("/equipe/u2");
  });

  it("sem posts mostra o vazio; perfil visualização não vê o composer", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    simular([]);
    render(<TelaFeed />);
    expect(await screen.findByText(/Nenhuma publicação ainda/)).toBeTruthy();
    expect(screen.queryByLabelText("Nova publicação")).toBeNull();
  });

  it("publica e coloca o post novo no topo", async () => {
    const fetch = simular([post(1)], (url, init) =>
      url === "/api/feed" && init?.method === "POST" ? json({ ok: true, post: post(5, { texto: "Novidade" }) }) : undefined);
    render(<TelaFeed />);
    await screen.findByText("Post 1");
    const campo = screen.getByLabelText("Nova publicação") as HTMLTextAreaElement;
    campo.value = "Novidade";
    fireEvent.keyDown(campo, { key: "Enter", ctrlKey: true });
    expect(await screen.findByText("Novidade")).toBeTruthy();
    const corpo = JSON.parse(String(fetch.mock.calls.find(([u, i]) => u === "/api/feed" && i?.method === "POST")![1]!.body));
    expect(corpo).toEqual({ texto: "Novidade", imagens: [], mencionados: [] });
    expect(campo.value).toBe("");
    const artigos = document.querySelectorAll("article.feed-post");
    expect(artigos[0].getAttribute("data-id")).toBe("5");
  });

  it("publicar vazio avisa sem chamar o servidor", async () => {
    const fetch = simular([post(1)]);
    render(<TelaFeed />);
    await screen.findByText("Post 1");
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Escreva algo ou anexe uma imagem/);
    expect(fetch.mock.calls.some(([u, i]) => u === "/api/feed" && i?.method === "POST")).toBe(false);
  });

  it("curtir atualiza o botão e o contador", async () => {
    simular([post(1)], (url) => url === "/api/feed/1/curtir" ? json({ ok: true, curtido_por_mim: true, curtidas_total: 1 }) : undefined);
    render(<TelaFeed />);
    await screen.findByText("Post 1");
    fireEvent.click(screen.getByRole("button", { name: /Curtir/ }));
    expect(await screen.findByRole("button", { name: /Curtido/ })).toBeTruthy();
    expect(document.querySelector(".feed-resumo-curtidas")!.textContent).toContain("1");
  });

  it("comenta: abre a lista, envia e soma no contador", async () => {
    let comentarios: unknown[] = [];
    simular([post(1)], (url, init) => {
      if (url === "/api/feed/1/comentarios" && init?.method === "POST") {
        comentarios = [{ id: 7, post_id: 1, texto: "Boa!", autor_id: "u9", autor_nome: "Eu Mesma", criado_em: new Date().toISOString(), pode_excluir: true }];
        return json({ ok: true, comentario: comentarios[0] });
      }
      if (url === "/api/feed/1/comentarios") return json({ ok: true, comentarios });
      return undefined;
    });
    render(<TelaFeed />);
    await screen.findByText("Post 1");
    fireEvent.click(screen.getByRole("button", { name: /Comentar/ }));
    expect(await screen.findByText("Sem comentários ainda.")).toBeTruthy();
    const campo = screen.getByLabelText("Escreva um comentário") as HTMLInputElement;
    campo.value = "Boa!";
    fireEvent.submit(campo.closest("form")!);
    expect(await screen.findByText("Boa!")).toBeTruthy();
    expect(screen.getByRole("button", { name: "1 comentário" })).toBeTruthy();
  });

  it("excluir publicação pede confirmação e tira da lista", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    simular([post(1), post(2)], (url, init) => url === "/api/feed/1" && init?.method === "DELETE" ? json({ ok: true }) : undefined);
    render(<TelaFeed />);
    const card = (await screen.findByText("Post 1")).closest("article")!;
    fireEvent.click(within(card).getByTitle("Excluir publicação"));
    await waitFor(() => expect(screen.queryByText("Post 1")).toBeNull());
    expect(screen.getByText("Post 2")).toBeTruthy();
  });

  it("post da Sasha (aniversário) tem robô e nome sem link", async () => {
    simular([post(1, { tipo: "aniversario", autor_id: "sasha-robo", autor_nome: "Sasha Robô" })]);
    render(<TelaFeed />);
    await screen.findByText("Post 1");
    expect(document.querySelector(".feed-avatar-robo")).toBeTruthy();
    expect(screen.getByText("Sasha Robô").classList.contains("equipe-link")).toBe(false);
  });

  it("notificação de post fora da lista busca o post, põe no topo e abre os comentários", async () => {
    simular([post(1)], (url) => {
      if (url === "/api/feed/42") return json({ ok: true, post: post(42, { texto: "Antigo" }) });
      if (url === "/api/feed/42/comentarios") return json({ ok: true, comentarios: [] });
      return undefined;
    });
    render(<TelaFeed postParaFocar={{ postId: 42, abrirComentarios: true }} />);
    expect(await screen.findByText("Antigo")).toBeTruthy();
    expect(document.querySelectorAll("article.feed-post")[0].getAttribute("data-id")).toBe("42");
    expect(await screen.findByText("Sem comentários ainda.")).toBeTruthy();
    expect(document.querySelector(".feed-post-destacado")).toBeTruthy();
  });

  it("clique no autor abre a página da pessoa pela ponte", async () => {
    window.irParaPerfilEquipe = vi.fn();
    simular([post(1)]);
    render(<TelaFeed />);
    await screen.findByText("Post 1");
    fireEvent.click(screen.getByText("Ana Lima"));
    expect(window.irParaPerfilEquipe).toHaveBeenCalledWith("u1");
  });
});
