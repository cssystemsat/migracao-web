import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TAG_PROJETO, tagCancelado, tagDaFlag } from "../statusTag";
import { Tag } from "./Tag";

describe("Tag", () => {
  it("sem clique é texto, com o tom, o tamanho e o ícone fora do nome acessível", () => {
    render(<Tag tom="info" tamanho="medio" icone="flag" texto="Em andamento" title="Dica" />);
    const tag = screen.getByTitle("Dica");
    expect(tag.tagName).toBe("SPAN");
    expect(tag).toHaveClass("tag", "tag--medio", "tag--info");
    expect(tag.querySelector(".material-symbols-outlined")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("com clique é botão que não envia formulário e recebe foco", () => {
    const clicar = vi.fn();
    render(<Tag tom="perigo" texto="Red Flag" aoClicar={clicar} aria-haspopup="menu" />);
    const botao = screen.getByRole("button", { name: "Red Flag" });
    expect(botao).toHaveAttribute("type", "button");
    expect(botao).toHaveAttribute("aria-haspopup", "menu");
    botao.focus();
    expect(botao).toHaveFocus();
    fireEvent.click(botao);
    expect(clicar).toHaveBeenCalledOnce();
  });

  it("mapa: as três flags e o cancelado sólido", () => {
    expect(tagDaFlag("yellow")).toEqual({ tom: "atencao", texto: "Yellow Flag" });
    expect(tagDaFlag("red", "~6d")).toEqual({ tom: "perigo", texto: "Red Flag · ~6d" });
    expect(tagDaFlag("black")).toEqual({ tom: "critico", texto: "Black Flag" });
    expect(TAG_PROJETO.em_andamento).toEqual({ tom: "marca", texto: "Em andamento" });
    render(<Tag {...tagCancelado("10/12/2026")} />);
    expect(screen.getByText("Cancelado em 10/12/2026").parentElement).toHaveClass("tag--perigo", "tag--solido");
  });
});
