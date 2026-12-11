import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Dica } from "./Dica";

describe("Dica", () => {
  it("abre no clique, liga o texto por aria-describedby e fecha com Esc", () => {
    render(<Dica rotulo="Sobre a taxa">Texto da dica</Dica>);
    const botao = screen.getByRole("button", { name: "Sobre a taxa" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.click(botao);
    const balao = screen.getByRole("tooltip");
    expect(balao).toHaveTextContent("Texto da dica");
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(botao).toHaveAttribute("aria-describedby", balao.id);
    fireEvent.keyDown(botao, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("clique fora fecha", () => {
    render(<><Dica rotulo="Sobre">Texto</Dica><p>fora</p></>);
    fireEvent.click(screen.getByRole("button", { name: "Sobre" }));
    fireEvent.mouseDown(screen.getByText("fora"));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
