import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModalNovoProjeto } from "./ModalNovoProjeto";

afterEach(() => vi.restoreAllMocks());

const CLIENTE = { id: 7, idcentral: "123", cliente: "Rastreia Já" };

describe("ModalNovoProjeto", () => {
  it("cria o projeto com os campos e avisa quem abriu", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true, projeto: { id: 9, titulo: "API" } })));
    const aoCriar = vi.fn();
    const aoFechar = vi.fn();
    render(<ModalNovoProjeto cliente={CLIENTE} aoCriar={aoCriar} aoFechar={aoFechar} />);
    expect(screen.getByText("Rastreia Já (#123)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Título *"), { target: { value: "API" } });
    fireEvent.change(screen.getByLabelText("Estado atual"), { target: { value: "em_andamento" } });
    fireEvent.change(screen.getByLabelText("Quantidade de placas"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Hardware"), { target: { value: "GT06" } });
    fireEvent.change(screen.getByLabelText("Prazo"), { target: { value: "2027-01-31" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar projeto" })); });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("/api/clientes/7/projetos");
    expect(JSON.parse(String(init!.body))).toEqual({ titulo: "API", status: "em_andamento", qtd_placas: "30", hardware: "GT06", prazo: "2027-01-31" });
    expect(aoFechar).toHaveBeenCalled();
    expect(aoCriar).toHaveBeenCalledWith({ id: 9, titulo: "API" }, CLIENTE);
  });

  it("erro do servidor fica no modal e libera o botão", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: false, error: "Informe o título." })));
    const aoFechar = vi.fn();
    render(<ModalNovoProjeto cliente={CLIENTE} aoFechar={aoFechar} />);
    fireEvent.change(screen.getByLabelText("Título *"), { target: { value: "X" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar projeto" })); });
    expect(screen.getByRole("alert").textContent).toBe("Informe o título.");
    expect((screen.getByRole("button", { name: "Criar projeto" }) as HTMLButtonElement).disabled).toBe(false);
    expect(aoFechar).not.toHaveBeenCalled();
  });
});
