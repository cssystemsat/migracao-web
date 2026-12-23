import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModalImportarClientes } from "./ModalImportarClientes";

let respostaPrevia: unknown;
let respostaConfirmar: unknown;
const chamadas: { url: string; corpo: unknown }[] = [];

beforeEach(() => {
  chamadas.length = 0;
  respostaPrevia = {
    ok: true, file_id: "f1", total: 2, prontos: 1,
    linhas: [
      { linha: 2, dados: { idcentral: "10", cliente: "Alfa", etapa: "marco-2" }, erro: null },
      { linha: 3, dados: { idcentral: "", cliente: "Beta" }, erro: "IdCentral é obrigatório." },
    ],
  };
  respostaConfirmar = { ok: true, sucessos: 1, erros: [] };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    chamadas.push({ url, corpo: init?.body });
    return new Response(JSON.stringify(url.endsWith("/preview") ? respostaPrevia : respostaConfirmar));
  });
});
afterEach(() => vi.restoreAllMocks());

const arquivo = () => new File(["x"], "clientes.xlsx");

describe("ModalImportarClientes", () => {
  it("mostra a prévia com erros e importa as prontas", async () => {
    const aoImportar = vi.fn();
    render(<ModalImportarClientes aoImportar={aoImportar} aoFechar={vi.fn()} />);
    expect(screen.getByText("Baixar planilha modelo").getAttribute("href")).toBe("/api/clientes/importar/modelo");
    await act(async () => { fireEvent.change(screen.getByLabelText("Planilha de clientes"), { target: { files: [arquivo()] } }); });
    expect(chamadas[0].url).toBe("/api/clientes/importar/preview");
    expect(chamadas[0].corpo).toBeInstanceOf(FormData);
    expect(screen.getByText("1 de 2 linha(s) prontas para importar.")).toBeTruthy();
    expect(screen.getByText("Marco 2 (21 dias)")).toBeTruthy();
    expect(screen.getByText("Erro: IdCentral é obrigatório.")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText("Importar 1 cliente(s)")); });
    expect(JSON.parse(String(chamadas[1].corpo))).toEqual({ file_id: "f1" });
    expect(screen.getByText("Concluído! 1 cliente(s) importado(s).")).toBeTruthy();
    expect(screen.queryByText("Importar 1 cliente(s)")).toBeNull();
    expect(aoImportar).toHaveBeenCalled();
  });

  it("nenhuma linha pronta não mostra o botão; erro de leitura avisa", async () => {
    respostaPrevia = { ok: true, file_id: "f2", total: 1, prontos: 0, linhas: [{ linha: 2, dados: {}, erro: "IdCentral é obrigatório." }] };
    const { unmount } = render(<ModalImportarClientes aoImportar={vi.fn()} aoFechar={vi.fn()} />);
    await act(async () => { fireEvent.change(screen.getByLabelText("Planilha de clientes"), { target: { files: [arquivo()] } }); });
    expect(screen.queryByText(/^Importar \d/)).toBeNull();
    unmount();
    respostaPrevia = { ok: false, error: "Falha ao ler Excel: x" };
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(<ModalImportarClientes aoImportar={vi.fn()} aoFechar={vi.fn()} />);
    await act(async () => { fireEvent.change(screen.getByLabelText("Planilha de clientes"), { target: { files: [arquivo()] } }); });
    expect(alerta).toHaveBeenCalledWith("Falha ao ler Excel: x");
  });
});
