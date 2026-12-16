import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AbasNavegador, AbasSimples } from "./Abas";

const ABAS = [
  { valor: "a", rotulo: "Primeira", icone: "list", contador: 7 },
  { valor: "b", rotulo: "Segunda" },
  { valor: "c", rotulo: "Terceira", desabilitada: true },
  { valor: "d", rotulo: "Quarta" },
];

describe("Abas", () => {
  it("navegador e simples usam as classes de cada estilo", () => {
    const { unmount } = render(<AbasNavegador abas={ABAS} valor="a" aoMudar={vi.fn()} rotulo="Seções" />);
    expect(screen.getByRole("tablist").className).toContain("ficha-subabas-navegador");
    expect(screen.getByRole("tab", { name: /Primeira/ }).className).toBe("ficha-subaba ativo");
    unmount();
    render(<AbasSimples abas={ABAS} valor="a" aoMudar={vi.fn()} rotulo="Seções" />);
    expect(screen.getByRole("tablist").className).toBe("abas-simples");
    const primeira = screen.getByRole("tab", { name: /Primeira/ });
    expect(primeira.className).toBe("aba-simples ativo");
    expect(primeira.querySelector(".aba-contador")!.textContent).toBe("7");
  });

  it("marca a ativa, troca no clique e não avisa ao clicar na ativa", () => {
    const aoMudar = vi.fn();
    render(<AbasSimples abas={ABAS} valor="a" aoMudar={aoMudar} rotulo="Seções" idPainel="painel" />);
    const primeira = screen.getByRole("tab", { name: /Primeira/ });
    expect(primeira.getAttribute("aria-selected")).toBe("true");
    expect(primeira.getAttribute("aria-controls")).toBe("painel");
    fireEvent.click(primeira);
    expect(aoMudar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("tab", { name: "Segunda" }));
    expect(aoMudar).toHaveBeenCalledWith("b");
    expect((screen.getByRole("tab", { name: "Terceira" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("setas, Home e End trocam de aba pulando a desabilitada; só a ativa entra no Tab", () => {
    const aoMudar = vi.fn();
    render(<AbasNavegador abas={ABAS} valor="b" aoMudar={aoMudar} rotulo="Seções" />);
    const segunda = screen.getByRole("tab", { name: "Segunda" });
    expect(segunda.tabIndex).toBe(0);
    expect(screen.getByRole("tab", { name: /Primeira/ }).tabIndex).toBe(-1);
    fireEvent.keyDown(segunda, { key: "ArrowRight" });
    expect(aoMudar).toHaveBeenLastCalledWith("d");
    fireEvent.keyDown(segunda, { key: "ArrowLeft" });
    expect(aoMudar).toHaveBeenLastCalledWith("a");
    fireEvent.keyDown(segunda, { key: "End" });
    expect(aoMudar).toHaveBeenLastCalledWith("d");
  });
});
