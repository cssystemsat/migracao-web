import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flag } from "./fabricaTeste";
import { TelaFlags } from "./TelaFlags";
import { abrirEncerrarFlag, abrirNovaFlag, abrirOcorrenciaFlag, irParaFicha } from "../../acoesApp";

vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), flagsRetirarDoQuadro: vi.fn(async () => true) }));

const FLAGS = [
  flag({ id: 1, status: "nova", dias_em_flag: 12, prazo: "2020-01-01" }, { nome: "Acme" }),
  flag({ id: 2, status: "plano", responsavel_nome: "Caio", nivel: "red", flag: "Red Flag" }, { nome: "Beta", csm: "Ana" }),
  flag({ id: 3, status: "resolvida", aberta: false, desfecho: "virou_churn", encerrada_em: "2026-12-10T10:00:00+00:00" }, { nome: "Gama" }),
];

let chamadas: { url: string; init?: RequestInit }[];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  chamadas = [];
  document.body.dataset.usuarioPerfil = "admin";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    chamadas.push({ url: u, init });
    if (u.startsWith("/api/responsaveis-filtro")) return resposta({ ok: true, nomes: ["Carla"] });
    if (u.endsWith("/status")) return resposta({ ok: true, flag: { status: "tratativa", dias_no_status: 0 } });
    return resposta({ ok: true, flags: FLAGS, usuario_id: "u7", dias_resolvida: 7 });
  });
});
afterEach(() => vi.restoreAllMocks());

const coluna = (rotulo: string) => screen.getByRole("region", { name: rotulo });

// jsdom não tem DataTransfer: um objeto simples que guarda o texto.
function arrastar(cartao: HTMLElement, destino: HTMLElement) {
  const dados: Record<string, string> = {};
  const dataTransfer = { setData: (t: string, v: string) => { dados[t] = v; }, getData: (t: string) => dados[t] ?? "" };
  fireEvent(cartao, Object.assign(createEvent.dragStart(cartao), { dataTransfer }));
  fireEvent(destino, Object.assign(createEvent.dragOver(destino), { dataTransfer }));
  fireEvent(destino, Object.assign(createEvent.drop(destino), { dataTransfer }));
}

describe("TelaFlags", () => {
  it("monta as colunas com os cartões, contagem e detalhes do cartão", async () => {
    render(<TelaFlags />);
    await screen.findByText("Acme");
    expect(screen.getByText("3 de 3 cards")).toBeTruthy();
    expect(within(coluna("Nova Flag")).getByText("Acme")).toBeTruthy();
    expect(within(coluna("Plano de ação feito")).getByText("Responsável: Caio")).toBeTruthy();
    expect(within(coluna("Plano de ação feito")).getByText("CS (apoio): Ana")).toBeTruthy();
    expect(within(coluna("Nova Flag")).queryByText(/apoio/)).toBeNull(); // o CS é o responsável
    expect(within(coluna("Resolvida")).getByText("Resolvida · 7 dias")).toBeTruthy();
    expect(within(coluna("Resolvida")).getByText("Virou churn")).toBeTruthy();
    expect(screen.getByText("Prazo: 01/01/2020 (vencido)")).toBeTruthy();
    expect(within(coluna("Em tratativa")).getByText("Nenhuma flag")).toBeTruthy();
  });

  it("filtra pelo responsável", async () => {
    render(<TelaFlags />);
    await screen.findByText("Acme");
    const select = screen.getByText("Responsável", { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
    fireEvent.change(select, { target: { value: "Caio" } });
    expect(screen.getByText("1 de 3 cards")).toBeTruthy();
    fireEvent.change(select, { target: { value: "" } });
  });

  it("filtra por flag e por 'só as que acompanho'", async () => {
    render(<TelaFlags />);
    await screen.findByText("Acme");
    const selectFlag = screen.getByText("Flag", { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
    fireEvent.change(selectFlag, { target: { value: "Red Flag" } });
    expect(screen.queryByText("Acme")).toBeNull();
    expect(screen.getByText("1 de 3 cards")).toBeTruthy();
    fireEvent.change(selectFlag, { target: { value: "" } });
    fireEvent.click(screen.getByLabelText("Só as que acompanho"));
    expect(screen.getByText("0 de 3 cards")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Só as que acompanho"));
  });

  it("arrastar muda o status; soltar em Resolvida abre o encerramento", async () => {
    const encerrar = vi.fn();
    vi.mocked(abrirEncerrarFlag).mockImplementation(encerrar as never);
    render(<TelaFlags />);
    const acme = (await screen.findByText("Acme")).closest(".flags-card") as HTMLElement;
    arrastar(acme, coluna("Em tratativa"));
    await waitFor(() => expect(within(coluna("Em tratativa")).getByText("Acme")).toBeTruthy());
    const put = chamadas.find((c) => c.url === "/api/flags/1/status")!;
    expect(JSON.parse(String(put.init!.body))).toEqual({ status: "tratativa" });
    const beta = screen.getByText("Beta").closest(".flags-card") as HTMLElement;
    arrastar(beta, coluna("Resolvida"));
    expect(encerrar).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }), expect.any(Function));
  });

  it("pontes: cartão abre a ocorrência, nome abre a Ficha, Nova flag e retirar do quadro", async () => {
    const ocorrencia = vi.fn();
    const ficha = vi.fn();
    const nova = vi.fn();
    vi.mocked(abrirOcorrenciaFlag).mockImplementation(ocorrencia as never);
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    vi.mocked(abrirNovaFlag).mockImplementation(nova as never);
    render(<TelaFlags />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByText("Acme").closest(".flags-card")!.querySelector(".flags-card-dias")!);
    expect(ocorrencia).toHaveBeenCalledWith(1, expect.objectContaining({ aoMudar: expect.any(Function) }));
    fireEvent.click(screen.getByText("Beta"));
    expect(ficha).toHaveBeenCalledWith("100");
    expect(ocorrencia).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Nova flag"));
    expect(nova).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Retirar do quadro"));
    await waitFor(() => expect(screen.queryByText("Gama")).toBeNull());
  });

  it("perfil Visualização: sem Nova flag, sem arrastar e sem retirar", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<TelaFlags />);
    await screen.findByText("Acme");
    expect(screen.queryByText("Nova flag")).toBeNull();
    expect(screen.queryByText("Retirar do quadro")).toBeNull();
    expect(screen.getByText("Acme").closest(".flags-card")!.getAttribute("draggable")).toBe("false");
  });
});
