import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { BarrasHorizontais, BarrasVerticais, LinhaMensal, rotuloDoValor } from "./Graficos";

const ITENS = [{ nome: "Preço", valor: 5 }, { nome: "Suporte", valor: 3 }, { nome: "Outro", valor: 1 }];

describe("BarrasHorizontais com seleção", () => {
  it("cada barra é um botão; clique, Enter e Espaço selecionam", async () => {
    const aoSelecionar = vi.fn();
    render(<BarrasHorizontais itens={ITENS} cor="red" aoSelecionar={aoSelecionar} rotuloAcao="Filtrar por motivo" />);
    const preco = await screen.findByRole("button", { name: "Filtrar por motivo: Preço, cancelamentos: 5" });
    fireEvent.click(preco);
    fireEvent.keyDown(screen.getByRole("button", { name: /Suporte/ }), { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("button", { name: /Outro/ }), { key: " " });
    expect(aoSelecionar.mock.calls).toEqual([["Preço"], ["Suporte"], ["Outro"]]);
  });

  it("roving tabindex: só uma barra no Tab (a primeira, ou a selecionada); setas movem o foco", async () => {
    const { rerender } = render(<BarrasHorizontais itens={ITENS} cor="red" aoSelecionar={() => undefined} />);
    const barras = await screen.findAllByRole("button");
    expect(barras.map((b) => b.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    const focada = () => document.activeElement?.getAttribute("data-chave");
    barras[0].focus();
    fireEvent.keyDown(barras[0], { key: "ArrowDown" });
    await vi.waitFor(() => expect(focada()).toBe("Suporte"));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    await vi.waitFor(() => expect(focada()).toBe("Outro"));
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("tabindex"))).toEqual(["-1", "-1", "0"]);
    rerender(<BarrasHorizontais itens={ITENS} cor="red" aoSelecionar={() => undefined} selecionado="Suporte" />);
    // O item do Tab continua onde o usuário deixou o foco.
    expect(screen.getAllByRole("button")[2]).toHaveAttribute("tabindex", "0");
  });

  it("a selecionada tem aria-pressed e ✓ no rótulo (sinal além da cor)", async () => {
    render(<BarrasHorizontais itens={ITENS} cor="red" aoSelecionar={() => undefined} selecionado="Suporte" />);
    const barras = await screen.findAllByRole("button");
    expect(barras.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    expect(barras[1]).toHaveAttribute("tabindex", "0");
    // O rótulo só aparece no fim da animação (que o jsdom não roda): a regra é testada pura.
    expect(rotuloDoValor("Suporte", 3, "Suporte")).toBe("✓ 3");
    expect(rotuloDoValor("Preço", 5, "Suporte")).toBe("5");
    expect(rotuloDoValor("Preço", 5, "")).toBe("5");
  });

  it("sem aoSelecionar o gráfico só mostra: nenhuma barra é botão (só a camada de leitura do Recharts)", async () => {
    const { container } = render(<BarrasHorizontais itens={ITENS} cor="red" />);
    await vi.waitFor(() => expect(container.querySelector(".recharts-bar-rectangle")).not.toBeNull());
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    // tabindex="0" só no <svg> (teclado do tooltip do Recharts); as camadas internas ficam com -1.
    expect([...container.querySelectorAll('[tabindex="0"]')].map((e) => e.tagName.toLowerCase())).toEqual(["svg"]);
  });

  it("com seleção, o gráfico tem um só ponto de parada no Tab (sem a camada do Recharts)", async () => {
    const { container } = render(<BarrasHorizontais itens={ITENS} cor="red" aoSelecionar={() => undefined} />);
    await screen.findAllByRole("button");
    expect([...container.querySelectorAll('[tabindex="0"]')]).toHaveLength(1);
  });

  it("Enter mantém o foco na barra mesmo quando a seleção muda", async () => {
    function Teste() {
      const [sel, setSel] = useState("");
      return <BarrasHorizontais itens={ITENS.map((i) => ({ ...i }))} cor="red" selecionado={sel}
        aoSelecionar={(n) => setSel((s) => (s === n ? "" : n))} />;
    }
    render(<Teste />);
    const barras = await screen.findAllByRole("button");
    barras[1].focus();
    fireEvent.keyDown(barras[1], { key: "Enter" });
    await vi.waitFor(() => expect(screen.getAllByRole("button")[1]).toHaveAttribute("aria-pressed", "true"));
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole("button")[1]));
  });
});

describe("BarrasVerticais com seleção", () => {
  it("faixa de tempo de casa clicável", async () => {
    const aoSelecionar = vi.fn();
    render(<BarrasVerticais itens={[{ nome: "0–3", valor: 2 }, { nome: "3–6", valor: 0 }]} cor="red"
      aoSelecionar={aoSelecionar} rotuloAcao="Filtrar por tempo de casa" />);
    fireEvent.click(await screen.findByRole("button", { name: "Filtrar por tempo de casa: 0–3, cancelamentos: 2" }));
    expect(aoSelecionar).toHaveBeenCalledWith("0–3");
  });
});

describe("LinhaMensal com seleção", () => {
  const dados = [
    { mes: "2024-12", rotulo: "Dez/24", taxa: null },
    { mes: "2025-01", rotulo: "Jan/25", taxa: 1.5 },
    { mes: "2025-02", rotulo: "Fev/25", taxa: 2 },
  ];

  it("ponto sem valor não é botão; os outros sim, com o mês", async () => {
    const aoSelecionar = vi.fn();
    render(<LinhaMensal dados={dados} chave="taxa" cor="red" nome="Taxa" aoSelecionar={aoSelecionar}
      rotuloAcao="Ver só o mês" selecionado="2025-02" />);
    const pontos = await screen.findAllByRole("button");
    expect(pontos.map((p) => p.getAttribute("aria-label"))).toEqual([
      "Ver só o mês: Jan/25, taxa 1.5", "Ver só o mês: Fev/25, taxa 2",
    ]);
    expect(pontos.map((p) => p.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(pontos[1]).toHaveAttribute("tabindex", "0");
    pontos[1].focus();
    fireEvent.keyDown(pontos[1], { key: "Home" });
    await vi.waitFor(() => expect(document.activeElement?.getAttribute("data-chave")).toBe("2025-01"));
    fireEvent.click(document.activeElement!);
    expect(aoSelecionar).toHaveBeenCalledWith("2025-01");
  });
});
