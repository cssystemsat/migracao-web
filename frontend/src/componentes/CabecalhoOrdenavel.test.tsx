import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CabecalhoOrdenavel } from "./CabecalhoOrdenavel";

const montar = (ativo: boolean, sentido: "asc" | "desc", aoOrdenar = vi.fn()) => {
  render(<table><thead><tr>
    <CabecalhoOrdenavel campo="boleto" rotulo="Boleto" ativo={ativo} sentido={sentido} sentidoInicial="desc" aoOrdenar={aoOrdenar} />
  </tr></thead></table>);
  return aoOrdenar;
};

describe("CabecalhoOrdenavel", () => {
  it("inativo: aria-sort none e começa no sentido inicial", () => {
    const fn = montar(false, "asc");
    expect(screen.getByRole("columnheader")).toHaveAttribute("aria-sort", "none");
    fireEvent.click(screen.getByRole("button"));
    expect(fn).toHaveBeenCalledWith("boleto", "desc");
  });
  it("ativo: inverte o sentido", () => {
    const fn = montar(true, "desc");
    expect(screen.getByRole("columnheader")).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(screen.getByRole("button"));
    expect(fn).toHaveBeenCalledWith("boleto", "asc");
  });
});

describe("CabecalhoOrdenavel: extra", () => {
  it("renderiza o extra ao lado do botão, fora dele", () => {
    render(<table><thead><tr>
      <CabecalhoOrdenavel campo="x" rotulo="X" ativo={false} sentido="asc" aoOrdenar={vi.fn()} extra={<span>funil</span>} />
    </tr></thead></table>);
    expect(screen.getByRole("button", { name: /^X/ })).not.toHaveTextContent("funil");
    expect(screen.getByText("funil").parentElement).toHaveClass("th-ordenavel-extra");
  });
});
