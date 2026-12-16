import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limparCachePessoas } from "../pessoas";
import { ModalNovaFlag } from "./ModalNovaFlag";

let chamadas: { url: string; metodo: string; corpo?: unknown }[];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  chamadas = [];
  limparCachePessoas();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    const metodo = init?.method || "GET";
    chamadas.push({ url: u, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (u === "/api/app-usuarios/opcoes") return resposta({ ok: true, usuarios: [{ id: "u2", nome: "Caio" }, { id: "u3", nome: "Duda" }] });
    if (u === "/api/clientes") {
      return resposta({ ok: true, clientes: [
        { id: 9, cliente: "Acme", idcentral: "123" }, { id: 10, cliente: "Cancelado", idcentral: "9", em_churn: true },
      ] });
    }
    if (u.endsWith("/sugestao-acompanhantes")) return resposta({ ok: true, usuario_ids: ["u3"] });
    if (u === "/api/flags" && metodo === "POST") return resposta({ ok: true, flag: { id: 77 } });
    return resposta({ ok: false, error: "rota inesperada" });
  });
});
afterEach(() => vi.restoreAllMocks());

describe("ModalNovaFlag", () => {
  it("escolhe o cliente na lista (sem os em churn), sugere acompanhantes e abre a flag", async () => {
    const aoCriar = vi.fn();
    const aoFechar = vi.fn();
    render(<ModalNovaFlag aoCriar={aoCriar} aoFechar={aoFechar} />);
    await screen.findByLabelText("Caio");
    const busca = screen.getByPlaceholderText("Digite o nome ou IdCentral...");
    fireEvent.click(busca);
    expect(screen.queryByText("Cancelado (9)")).toBeNull();
    fireEvent.mouseDown(await screen.findByText("Acme (123)"));
    await waitFor(() => expect((screen.getByLabelText("Duda") as HTMLInputElement).checked).toBe(true));
    fireEvent.change(screen.getByLabelText("Nível"), { target: { value: "red" } });
    fireEvent.change(screen.getByLabelText("Problema"), { target: { value: "Sem sinal" } });
    fireEvent.click(screen.getByLabelText("Caio"));
    fireEvent.click(screen.getByRole("button", { name: "Abrir flag" }));
    await waitFor(() => expect(aoCriar).toHaveBeenCalledWith({ id: 77 }));
    expect(aoFechar).toHaveBeenCalled();
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({ cliente_id: 9, nivel: "red", problema: "Sem sinal", acompanhantes: ["u3", "u2"] });
  });

  it("sem cliente escolhido, avisa e não envia", async () => {
    render(<ModalNovaFlag aoFechar={() => {}} />);
    await screen.findByLabelText("Caio");
    fireEvent.click(screen.getByRole("button", { name: "Abrir flag" }));
    expect(screen.getByRole("alert").textContent).toBe("Escolha o cliente na lista.");
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
  });

  it("com cliente fixo: sem campo de busca, título com o nome e sugestão já marcada", async () => {
    render(<ModalNovaFlag cliente={{ id: 9, cliente: "Acme", idcentral: "123" }} aoFechar={() => {}} />);
    expect(screen.getByText("Nova flag · Acme")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Digite o nome ou IdCentral...")).toBeNull();
    await waitFor(() => expect((screen.getByLabelText("Duda") as HTMLInputElement).checked).toBe(true));
    expect(chamadas.some((c) => c.url === "/api/clientes")).toBe(false);
  });
});
