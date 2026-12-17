import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definirOnlineParaTeste } from "../../presenca";
import { TelaEquipe } from "./TelaEquipe";

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

const EQUIPE = [
  { id: "u1", nome: "Ana Souza", area: "CS", cargo: "Analista", tem_foto: false },
  { id: "u2", nome: "Rui Melo", area: "Comercial", tem_foto: true },
  { id: "u3", nome: "Zé Antigo", area: "CS", ativo: false },
];

const PERFIL = {
  ok: true, eu_mesmo: false,
  perfil: { id: "u2", nome: "Rui Melo", area: "Comercial", aniversario: "03-09", telefone: "(81) 99999-1234", email: "", tem_foto: false },
  clientes: [{ id: 7, idcentral: "70", cliente: "Acme", estagio: "ongoing", cidade: "Recife", estado: "PE", papeis: ["comercial"] }],
  tarefas: [],
};

beforeEach(() => {
  document.body.innerHTML = '<h1 id="topbar-titulo">Equipe</h1>';
  document.body.dataset.usuarioId = "u1";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    if (u === "/api/equipe") return resposta({ ok: true, usuarios: EQUIPE });
    if (u === "/api/equipe/u2") return resposta(PERFIL);
    if (u === "/api/equipe/u9") return resposta({ ok: false, error: "Funcionário não encontrado." }, 404);
    if (u.startsWith("/api/tarefas")) return resposta({ ok: true, tarefas: [] });
    return resposta({ ok: false, error: `sem rota ${u}` }, 404);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  definirOnlineParaTeste([]);
  delete window.irParaPerfilEquipe;
  delete window.irParaFicha;
  delete window.irParaTela;
});

describe("TelaEquipe — grade", () => {
  it("agrupa por setor, sem inativos, com presença, busca e clique na pessoa", async () => {
    window.irParaPerfilEquipe = vi.fn();
    render(<TelaEquipe />);
    const cs = (await screen.findByText("CS", { selector: ".equipe-setor-titulo span" })).closest("section")!;
    expect(within(cs).getByText("Ana Souza")).toBeTruthy();
    expect(within(cs).getByText("Analista · CS")).toBeTruthy();
    expect(within(cs).queryByText("Zé Antigo")).toBeNull();
    expect(screen.getByRole("img", { name: "Rui Melo" })).toHaveAttribute("src", "/api/equipe/u2/foto");

    act(() => definirOnlineParaTeste(["u1"]));
    expect(within(cs).getByText("AS")).toHaveClass("esta-online");

    fireEvent.change(screen.getByPlaceholderText("Nome ou setor"), { target: { value: "comercial" } });
    expect(screen.queryByText("Ana Souza")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Rui Melo/ }));
    expect(window.irParaPerfilEquipe).toHaveBeenCalledWith("u2");

    fireEvent.change(screen.getByPlaceholderText("Nome ou setor"), { target: { value: "ninguém" } });
    expect(screen.getByText("Ninguém encontrado.")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Nome ou setor"), { target: { value: "" } });
  });
});

describe("TelaEquipe — página da pessoa", () => {
  it("contatos, carteira e título da topbar; cliente abre a Ficha", async () => {
    window.irParaFicha = vi.fn();
    window.irParaTela = vi.fn();
    render(<TelaEquipe usuarioId="u2" />);
    expect(await screen.findByRole("heading", { name: "Rui Melo" })).toBeTruthy();
    expect(document.getElementById("topbar-titulo")!.textContent).toBe("Rui Melo");
    expect(screen.getByText("9 de março")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir no WhatsApp" })).toHaveAttribute("href", "https://wa.me/5581999991234");
    expect(screen.getByText("Não informado")).toBeTruthy(); // e-mail vazio
    expect(screen.getByText("Ongoing · Recife/PE · Comercial")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Acme/ }));
    expect(window.irParaFicha).toHaveBeenCalledWith("70");
    fireEvent.click(screen.getByRole("button", { name: "← Equipe" }));
    expect(window.irParaTela).toHaveBeenCalledWith("equipe");
  });

  it("pessoa que não existe mostra o erro no lugar do nome", async () => {
    render(<TelaEquipe usuarioId="u9" />);
    expect(await screen.findByRole("heading", { name: "Funcionário não encontrado." })).toBeTruthy();
  });
});
