import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comZoom, corteInicial, limitar, VISOR } from "./CorteFoto";
import { tituloConta } from "./dados";
import { TelaMinhaConta } from "./TelaMinhaConta";

vi.mock("../../tarefas/PainelTarefas", () => ({ PainelTarefas: () => <div>painel de tarefas</div> }));

type Rota = (corpo: unknown) => unknown;
let rotas: Record<string, Rota>;
let chamadas: { chave: string; corpo: unknown }[];

beforeEach(() => {
  document.body.dataset.usuarioPerfil = "analista";
  document.body.insertAdjacentHTML("beforeend", '<span class="topbar-usuario-nome" id="nome-topo">ana</span>');
  rotas = {
    "GET /api/app-usuario/perfil": () => ({ ok: true, perfil: { usuario: "ana", nome: "Ana", sobrenome: "Souza", nome_responsavel: "", aniversario: "03-15", aniversario_hoje: true, email: "a@x.com" } }),
  };
  chamadas = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const chave = `${init?.method || "GET"} ${String(url)}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ chave, corpo });
    const rota = rotas[chave];
    return new Response(JSON.stringify(rota ? rota(corpo) : { ok: false, error: `sem rota ${chave}` }));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.getElementById("nome-topo")?.remove();
  delete document.body.dataset.usuarioPerfil;
  delete document.body.dataset.usuarioResponsavel;
});

describe("regras", () => {
  it("título: exibição, senão nome completo, senão login", () => {
    expect(tituloConta({ nome_responsavel: " Aninha ", nome: "Ana" })).toBe("Aninha");
    expect(tituloConta({ nome: "Ana", sobrenome: "Souza" })).toBe("Ana Souza");
    expect(tituloConta({ usuario: "ana" })).toBe("ana");
  });

  it("corte cobre o quadrado e não deixa fundo vazio", () => {
    const c = corteInicial(520, 260);
    expect(c.escala).toBe(1);
    expect(c.x).toBe(-130);
    expect(limitar({ ...c, x: 50 }, 520, 260).x).toBe(0);
    expect(limitar({ ...c, x: -999 }, 520, 260).x).toBe(VISOR - 520);
    expect(comZoom(c, 10, 520, 260).escala).toBe(4); // zoom máximo
  });
});

describe("Minha conta", () => {
  it("mostra título, cargo, aniversário e o painel de tarefas", async () => {
    render(<TelaMinhaConta loginInicial="ana" />);
    expect(await screen.findByRole("heading", { name: "Ana Souza" })).toBeTruthy();
    expect(screen.getByText("Analista")).toBeTruthy();
    expect(screen.getByText(/Feliz aniversário/)).toBeTruthy();
    expect(screen.getByText("painel de tarefas")).toBeTruthy();
  });

  it("editar salva os dados e atualiza o topbar", async () => {
    rotas["PUT /api/app-usuario/perfil"] = (c) => ({ ok: true, perfil: { ...(c as object), usuario: "ana" } });
    render(<TelaMinhaConta />);
    await screen.findByRole("heading", { name: "Ana Souza" });
    fireEvent.click(screen.getByRole("button", { name: "Editar minha conta" }));
    const modal = screen.getByRole("dialog");
    expect((within(modal).getByLabelText("Dia do aniversário") as HTMLSelectElement).value).toBe("15");
    fireEvent.change(within(modal).getByLabelText(/Nome de exibição/), { target: { value: "Aninha" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Salvar" }));
    expect(await within(modal).findByText("Dados salvos com sucesso.")).toBeTruthy();
    const corpo = chamadas.find((c) => c.chave === "PUT /api/app-usuario/perfil")!.corpo as Record<string, unknown>;
    expect(corpo).toMatchObject({ nome_responsavel: "Aninha", aniversario: "03-15", email: "a@x.com", foto: "" });
    expect(document.getElementById("nome-topo")!.textContent).toBe("Aninha");
    expect(screen.getByRole("heading", { name: "Aninha" })).toBeTruthy();
  });

  it("trocar senha mostra o erro do servidor", async () => {
    rotas["POST /api/app-usuario/senha"] = () => ({ ok: false, error: "Senha atual incorreta." });
    render(<TelaMinhaConta />);
    await screen.findByRole("heading", { name: "Ana Souza" });
    fireEvent.click(screen.getByRole("button", { name: "Editar minha conta" }));
    fireEvent.click(screen.getByRole("button", { name: "Trocar minha senha" }));
    fireEvent.change(screen.getByLabelText("Senha atual"), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: "nova1" } });
    fireEvent.click(within(screen.getAllByRole("dialog")[1]).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Senha atual incorreta.")).toBeTruthy();
    await waitFor(() => expect(chamadas.find((c) => c.chave === "POST /api/app-usuario/senha")!.corpo).toEqual({ senha_atual: "x", senha_nova: "nova1" }));
  });
});
