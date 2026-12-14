import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { atalhosPrazo, diaDaSemana, proximaSexta, somarDias } from "./datas";
import { BotaoTarefaRapida } from "./BotaoTarefaRapida";

describe("datas do prazo", () => {
  it("soma dias atravessando mês e ano", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(diaDaSemana("2026-12-14")).toBe(1); // segunda
  });

  it("Sexta: a desta semana; numa sexta e no fim de semana, a seguinte", () => {
    expect(proximaSexta("2026-12-14")).toBe("2026-12-18"); // seg
    expect(proximaSexta("2026-12-18")).toBe("2026-12-25"); // sex: a seguinte
    expect(proximaSexta("2026-12-19")).toBe("2026-12-25"); // sáb
    expect(proximaSexta("2026-12-20")).toBe("2026-12-25"); // dom
    expect(atalhosPrazo("2026-12-14").map((a) => a.valor)).toEqual(["2026-12-14", "2026-12-15", "2026-12-18"]);
  });
});

describe("BotaoTarefaRapida (Ficha)", () => {
  it("abre o formulário curto num popover; Esc e clique fora fecham", () => {
    vi.spyOn(globalThis, "fetch");
    render(<BotaoTarefaRapida clienteId={5} clienteNome="Gama" />);
    const botao = screen.getByRole("button", { name: "+ Tarefa" });
    fireEvent.click(botao);
    expect(screen.getByRole("dialog", { name: "Nova tarefa para Gama" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Título" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Título" }), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(botao).toHaveFocus();
    fireEvent.click(botao);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
