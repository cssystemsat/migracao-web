import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { atalhosPrazo, diaDaSemana, proximaSexta, somarDias } from "./datas";
import { BotaoTarefaRapida } from "./BotaoTarefaRapida";
import { TarefaCard } from "./TarefaCard";
import { TarefaRapida } from "./TarefaRapida";
import { tarefaFalsa } from "../testes/tarefa";
import { selos, type LinhaCarteira } from "../telas/meu-painel/dados";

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

describe("urgência no adicionar rápido, no card e na Carteira", () => {
  it("botão Urgente liga/desliga e vai no POST; desligado = normal", async () => {
    const corpos: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      corpos.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true, tarefa: tarefaFalsa() }));
    }));
    render(<TarefaRapida clienteId={5} clienteNome="Gama" aoCancelar={() => {}} hoje="2026-12-14" />);
    fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Ligar" } });
    const urgente = screen.getByRole("button", { name: /Urgente/ });
    expect(urgente).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(urgente);
    expect(urgente).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(corpos[0]).toMatchObject({ urgencia: "urgente", cliente_id: 5 }));
    vi.unstubAllGlobals();
  });

  it("card mostra selo só quando não é normal", () => {
    const { rerender } = render(<TarefaCard tarefa={tarefaFalsa()} />);
    expect(screen.queryByText("Alta")).toBeNull();
    expect(screen.queryByText("Urgente")).toBeNull();
    rerender(<TarefaCard tarefa={tarefaFalsa({ urgencia: "alta" })} />);
    expect(screen.getByText("Alta")).toHaveClass("tarefa-urgencia-alta");
    rerender(<TarefaCard tarefa={tarefaFalsa({ urgencia: "urgente" })} />);
    expect(screen.getByText("Urgente")).toHaveClass("tarefa-urgencia-urgente");
  });

  it("Carteira: tarefa urgente atrasada/hoje troca o selo de tarefa atrasada/hoje", () => {
    const base = { abertas: 2, atrasadas: 1, atraso_dias: 3, vencem_hoje: 1, proxima: null };
    const linha = (t: object) => ({ tarefas: { ...base, ...t }, flag: null, churn_pendente: "" }) as unknown as LinhaCarteira;
    expect(selos(linha({ urgentes: 0 })).map((s) => s.chave)).toEqual(["atrasada", "hoje"]);
    expect(selos(linha({ urgentes: 1 })).map((s) => s.texto)).toEqual(["tarefa urgente"]);
  });
});
