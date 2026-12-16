import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limparCachePessoas } from "../pessoas";
import { ModalFlag } from "./ModalFlag";
import { abrirOcorrenciaFlag } from "./ponte";
import type { FlagDetalhe } from "./tipos";

function detalhe(extra: Partial<FlagDetalhe> = {}): FlagDetalhe {
  return {
    id: 5, cliente_id: 9, nivel: "yellow", status: "nova", problema: "Sem sinal", plano_acao: "Ligar", prazo: null,
    aberta_por_nome: "Bia", aberta_em: "2026-12-01T12:00:00+00:00", data_aproximada: false, responsavel_nome: "Ana",
    encerrada_em: null, aberta: true, resolucao: null, desfecho: null, caminho: "yellow", retirada_quadro_em: null,
    dias_em_flag: 15, dias_no_status: 3,
    acompanhantes: [{ id: "u2", nome: "Caio" }],
    eventos: [
      { id: 1, tipo: "abertura", de: null, para: "yellow", autor_nome: "Bia", data: "2026-12-01T12:00:00+00:00", texto: "Cliente reclamou" },
      { id: 2, tipo: "nota", de: null, para: null, autor_nome: "Ana", data: "2026-12-02T12:00:00+00:00", texto: "Retornei" },
    ],
    anexos: [
      { id: 30, nome_arquivo: "print.png", tipo_mime: "image/png", tamanho: 2048, imagem: true, enviado_por_nome: "Ana", enviado_em: "2026-12-02T12:00:00+00:00", pode_remover: true },
      { id: 31, nome_arquivo: "rel.pdf", tipo_mime: "application/pdf", tamanho: 4096, imagem: false, enviado_por_nome: "Bia", enviado_em: "2026-12-02T12:00:00+00:00", pode_remover: false },
    ],
    cliente: { id: 9, nome: "Acme", idcentral: "123" },
    ...extra,
  };
}

let chamadas: { url: string; metodo: string; corpo?: unknown }[];
let atual: FlagDetalhe;

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  chamadas = [];
  atual = detalhe();
  limparCachePessoas();
  document.body.dataset.usuarioPerfil = "admin";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    const metodo = init?.method || "GET";
    chamadas.push({ url: u, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (u === "/api/app-usuarios/opcoes") return resposta({ ok: true, usuarios: [{ id: "u2", nome: "Caio" }, { id: "u3", nome: "Duda" }] });
    if (u.endsWith("/nivel") && metodo === "PUT") atual = { ...atual, nivel: "red" };
    if (metodo === "PUT" && u.endsWith("/status")) return resposta({ ok: false, error: "Sem permissão." });
    return resposta({ ok: true, flag: atual });
  });
});
afterEach(() => vi.restoreAllMocks());

const naoGet = () => chamadas.filter((c) => c.metodo !== "GET");

describe("ModalFlag", () => {
  it("mostra metadados, linha do tempo (mais recente primeiro) e anexos", () => {
    render(<ModalFlag inicial={atual} aoFechar={() => {}} />);
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText("Acme")).toBeTruthy();
    expect(within(dialogo).getByText("15d")).toBeTruthy();
    expect(within(dialogo).getByText("Caio", { selector: ".flag-chip" })).toBeTruthy();
    const eventos = dialogo.querySelectorAll(".flag-evento strong");
    expect([...eventos].map((e) => e.textContent)).toEqual(["Nota", "Flag aberta como Yellow"]);
    expect(within(dialogo).getAllByText("Remover")).toHaveLength(1);
    expect(within(dialogo).getByText("2 KB · Ana · 02/12/2026")).toBeTruthy();
  });

  it("salva os detalhes, recarrega e avisa quem abriu", async () => {
    const aoMudar = vi.fn();
    render(<ModalFlag inicial={atual} aoMudar={aoMudar} aoFechar={() => {}} />);
    fireEvent.change(screen.getByLabelText("Plano de ação"), { target: { value: "Visitar" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(aoMudar).toHaveBeenCalled());
    expect(naoGet()[0]).toEqual({ url: "/api/flags/5", metodo: "PUT", corpo: { problema: "Sem sinal", plano_acao: "Visitar", prazo: "" } });
  });

  it("erro da API aparece no topo do modal", async () => {
    render(<ModalFlag inicial={atual} aoFechar={() => {}} />);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "plano" } });
    expect((await screen.findByRole("alert")).textContent).toBe("Sem permissão.");
  });

  it("muda o nível só depois de confirmar", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<ModalFlag inicial={atual} aoFechar={() => {}} />);
    const nivel = screen.getByLabelText("Nível");
    fireEvent.change(nivel, { target: { value: "red" } });
    expect(naoGet()).toHaveLength(0);
    fireEvent.change(nivel, { target: { value: "red" } });
    expect(confirmar).toHaveBeenLastCalledWith("Escalar a flag para Red?");
    await waitFor(() => expect((nivel as HTMLSelectElement).value).toBe("red"));
    expect(naoGet()[0]).toMatchObject({ url: "/api/flags/5/nivel", corpo: { nivel: "red" } });
  });

  it("notificar exige pessoa e mensagem; acompanhantes já vêm marcados", async () => {
    render(<ModalFlag inicial={atual} aoFechar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Notificar" }));
    const caio = await screen.findByLabelText("Caio");
    expect((caio as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Enviar notificação" }));
    expect(screen.getByRole("alert").textContent).toBe("Escreva uma mensagem curta.");
    fireEvent.change(screen.getByLabelText("Mensagem"), { target: { value: "Urgente" } });
    fireEvent.click(screen.getByLabelText("Duda"));
    fireEvent.click(screen.getByRole("button", { name: "Enviar notificação" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Enviar notificação" })).toBeNull());
    expect(naoGet()[0]).toMatchObject({ url: "/api/flags/5/notificar", corpo: { usuario_ids: ["u2", "u3"], mensagem: "Urgente" } });
  });

  it("imagem abre no visualizador; Esc fecha só o visualizador", () => {
    const aoFechar = vi.fn();
    render(<ModalFlag inicial={atual} aoFechar={aoFechar} />);
    fireEvent.click(screen.getByText("print.png", { selector: "a" }));
    expect(screen.getByRole("dialog", { name: "print.png" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "print.png" })).toBeNull();
    expect(aoFechar).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(aoFechar).toHaveBeenCalled();
  });

  it("encerrar e abrir a Ficha usam as pontes do JS antigo", () => {
    const aoFechar = vi.fn();
    window.abrirEncerrarFlag = vi.fn();
    window.irParaFicha = vi.fn();
    render(<ModalFlag inicial={atual} aoFechar={aoFechar} />);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar flag" }));
    expect(window.abrirEncerrarFlag).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), expect.any(Function));
    fireEvent.click(screen.getByRole("button", { name: "Abrir ficha do cliente" }));
    expect(aoFechar).toHaveBeenCalled();
    expect(window.irParaFicha).toHaveBeenCalledWith("123");
  });

  it("flag encerrada: só leitura, mostra a resolução e o 'Retirar do quadro'", () => {
    render(<ModalFlag inicial={detalhe({ aberta: false, encerrada_em: "2026-12-10T12:00:00+00:00", desfecho: "resolvida", resolucao: "Trocou o chip", anexos: [] })} aoFechar={() => {}} />);
    expect(screen.getByText("Trocou o chip")).toBeTruthy();
    expect(screen.queryByLabelText("Status")).toBeNull();
    expect(screen.queryByRole("button", { name: "Encerrar flag" })).toBeNull();
    expect(screen.queryByText("Anexos")).toBeNull();
    expect(screen.getByRole("button", { name: "Retirar do quadro" })).toBeTruthy();
  });

  it("perfil Visualização não edita nada", () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<ModalFlag inicial={atual} aoFechar={() => {}} />);
    expect((screen.getByLabelText("Problema") as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Notificar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Anexar arquivo" })).toBeNull();
    expect(screen.queryByPlaceholderText("Adicionar uma nota...")).toBeNull();
  });
});

describe("ponte abrirOcorrenciaFlag", () => {
  it("busca a flag, abre e fecha removendo o container", async () => {
    await abrirOcorrenciaFlag(5);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(document.querySelector(".flag-modal-raiz")).toBeNull());
  });

  it("erro ao buscar vira alert, sem abrir", async () => {
    vi.mocked(fetch).mockImplementation(async () => resposta({ ok: false, error: "Flag não encontrada." }));
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    await abrirOcorrenciaFlag(99);
    expect(alerta).toHaveBeenCalledWith("Flag não encontrada.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
