import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AbaAcoes } from "./AbaAcoes";
import { MARCADOR_EMAIL, montarEmailBoasVindas, trocarEmailNoCorpo } from "./emailBoasVindas";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  delete document.body.dataset.usuarioResponsavel;
});

describe("texto do e-mail", () => {
  it("usa o marcador e o nome padrão quando vazio", () => {
    const { assunto, corpo } = montarEmailBoasVindas("", "");
    expect(assunto).toBe("Sejam bem-vindos à Systemsat!");
    expect(corpo).toContain(`LOGIN: ${MARCADOR_EMAIL}`);
    expect(corpo).toContain(`E-mail: ${MARCADOR_EMAIL}`);
    expect(corpo).toContain("Atenciosamente,\nNOME DO USUARIO\nSucesso do Cliente");
  });

  it("troca só as linhas de login, preservando o resto editado", () => {
    const corpo = montarEmailBoasVindas("", "Ana").corpo.replace("Sejam bem-vindos", "Olá, sejam bem-vindos");
    const novo = trocarEmailNoCorpo(corpo, " a@b.com ");
    expect(novo).toContain("LOGIN: a@b.com");
    expect(novo).toContain("E-mail: a@b.com");
    expect(novo).toContain("Olá, sejam bem-vindos");
    expect(trocarEmailNoCorpo(novo, "")).toContain(`LOGIN: ${MARCADOR_EMAIL}`);
  });
});

describe("AbaAcoes", () => {
  it("abre o modal, preenche o e-mail e copia", async () => {
    document.body.dataset.usuarioResponsavel = "Bia";
    const escrever = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: escrever }, configurable: true });
    render(<AbaAcoes />);
    expect(screen.getByText("Mensagens e e-mails para o cliente.")).toBeTruthy();
    fireEvent.click(screen.getByText("Gerar e-mail"));
    const campoEmail = await screen.findByLabelText("E-mail do cliente (login na plataforma)");
    expect(document.activeElement).toBe(campoEmail);
    const mensagem = screen.getByLabelText("Mensagem") as HTMLTextAreaElement;
    expect(mensagem.value).toContain("Bia\nSucesso do Cliente");
    fireEvent.change(campoEmail, { target: { value: "cliente@x.com" } });
    expect(mensagem.value).toContain("LOGIN: cliente@x.com");
    await act(async () => { fireEvent.click(screen.getByText("Copiar")); });
    expect(escrever).toHaveBeenCalledWith(expect.stringMatching(/^Assunto: Sejam bem-vindos à Systemsat!\n\nSejam bem-vindos/));
    expect(screen.getByText("Copiado ✓")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Fechar"));
    expect(screen.queryByText("E-mail de boas-vindas", { selector: "h3" })).toBeNull();
  });

  it("falha ao copiar avisa", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => { throw new Error("negado"); }) }, configurable: true });
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(<AbaAcoes />);
    fireEvent.click(screen.getByText("Gerar e-mail"));
    await act(async () => { fireEvent.click(await screen.findByText("Copiar")); });
    expect(alerta).toHaveBeenCalledWith("Não foi possível copiar: Error: negado");
  });
});
