import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abrirFormularioChurn, ModalRegistrarChurn } from "../../churn/ModalRegistrarChurn";
import { ModalEncerrar } from "./ModalEncerrar";
import { irParaAbaChurn } from "../../ficha/tela/estadoFicha";
import { guardarImplantacaoClientesCache, listasClientesConhecidas } from "../../../casca/listasClientes";

vi.mock("../../ficha/tela/estadoFicha", () => ({ irParaAbaChurn: vi.fn(), aposChurnVindoDaFlag: vi.fn() }));

let chamadas: { url: string; metodo: string; corpo?: unknown }[];
let churnExistente: unknown = null;

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const DADOS_CHURN = {
  ok: true, cliente: { id: 9, nome: "Acme", idcentral: "123" }, fase: "Ongoing", churn: null,
  motivos: ["Fechamento da empresa", "Preço"],
};

beforeEach(() => {
  chamadas = [];
  churnExistente = null;
  document.body.dataset.usuarioPerfil = "admin";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    const metodo = init?.method || "GET";
    chamadas.push({ url: u, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (u.endsWith("/encerrar")) {
      const corpo = JSON.parse(String(init!.body));
      if (!corpo.resolucao) return resposta({ ok: false, error: "Descreva a resolução." });
      return resposta({ ok: true, flag: { id: 5, cliente_id: 9 } });
    }
    if (u === "/api/clientes/9/churn" && metodo === "GET") return resposta({ ...DADOS_CHURN, churn: churnExistente });
    if (u === "/api/clientes/9/churn" && metodo === "PUT") return resposta({ ok: true, churn: { tipo: "Ongoing" } });
    return resposta({ ok: false, error: "rota inesperada" });
  });
});
afterEach(() => vi.restoreAllMocks());

const FLAG = { id: 5, nivel: "red", data_aproximada: true, dias_em_flag: 12, cliente: { nome: "Acme" } };

describe("ModalEncerrar", () => {
  it("mostra o resumo, encerra com o desfecho e avisa quem abriu", async () => {
    const aoEncerrar = vi.fn();
    const aoFechar = vi.fn();
    render(<ModalEncerrar flag={FLAG} aoEncerrar={aoEncerrar} aoFechar={aoFechar} />);
    expect(screen.getByText("Acme · Red Flag · ~12d em flag")).toBeTruthy();
    expect((screen.getByLabelText("Resolvida") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText(/Cancelada/));
    fireEvent.change(screen.getByLabelText("Resolução"), { target: { value: "Aberta por engano" } });
    fireEvent.click(screen.getByRole("button", { name: "Encerrar flag" }));
    await waitFor(() => expect(aoEncerrar).toHaveBeenCalledWith({ id: 5, cliente_id: 9 }));
    expect(aoFechar).toHaveBeenCalled();
    expect(chamadas[0]).toEqual({ url: "/api/flags/5/encerrar", metodo: "POST", corpo: { desfecho: "cancelada", resolucao: "Aberta por engano" } });
  });

  it("erro do servidor fica no modal", async () => {
    render(<ModalEncerrar flag={FLAG} aoFechar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar flag" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Descreva a resolução.");
  });

  it("'Virou churn' abre em seguida o registro do cancelamento", async () => {
    render(<ModalEncerrar flag={FLAG} aoFechar={() => {}} />);
    fireEvent.click(screen.getByLabelText("Virou churn"));
    fireEvent.change(screen.getByLabelText("Resolução"), { target: { value: "Cancelou" } });
    fireEvent.click(screen.getByRole("button", { name: "Encerrar flag" }));
    expect(await screen.findByText("Acme · IdCentral 123")).toBeTruthy();
    // O registro abre numa raiz própria no <body>: fecha pra não vazar pro próximo teste.
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" }).at(-1)!);
    await waitFor(() => expect(screen.queryByText("Acme · IdCentral 123")).toBeNull());
  });
});

describe("registro de churn", () => {
  it("registra com data de hoje, fase do servidor e motivo; marca o cache e avisa", async () => {
    const aoSalvar = vi.fn();
    const aoFechar = vi.fn();
    guardarImplantacaoClientesCache([{ id: 9, em_churn: false }]);
    render(<ModalRegistrarChurn dados={DADOS_CHURN} aoSalvar={aoSalvar} aoFechar={aoFechar} />);
    expect((screen.getByLabelText("Fase (automática)") as HTMLInputElement).value).toBe("Ongoing");
    expect((screen.getByLabelText("Data de saída") as HTMLInputElement).value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    fireEvent.change(screen.getByLabelText("Motivo do cancelamento"), { target: { value: "Preço" } });
    fireEvent.change(screen.getByLabelText("Detalhe do motivo"), { target: { value: "Achou caro" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar cancelamento" }));
    await waitFor(() => expect(aoSalvar).toHaveBeenCalledWith({ tipo: "Ongoing" }));
    expect(aoFechar).toHaveBeenCalled();
    expect(listasClientesConhecidas()[1]).toEqual([{ id: 9, em_churn: true }]);
    expect(chamadas[0]).toMatchObject({ metodo: "PUT", corpo: { motivo_cancelamento: "Preço", motivo_detalhe: "Achou caro" } });
  });

  it("cliente já cancelado: vai pra aba Churn, ou não faz nada vindo da flag", async () => {
    churnExistente = { tipo: "Ongoing" };
    vi.mocked(irParaAbaChurn).mockClear();
    await abrirFormularioChurn(9, { somenteSeAtivo: true });
    expect(irParaAbaChurn).not.toHaveBeenCalled();
    await abrirFormularioChurn(9);
    expect(irParaAbaChurn).toHaveBeenCalledWith("123");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("perfil Visualização não abre o formulário", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    await abrirFormularioChurn(9);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
