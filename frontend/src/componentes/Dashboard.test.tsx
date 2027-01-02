import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Indicador, LinkIndicador, TabelaPainel } from "./Dashboard";
import { BarraDistribuicao } from "./Painel";

describe("peças dos dashboards das áreas", () => {
  it("indicador: só é botão com aoClicar, e o link do apoio não dispara o cartão", () => {
    const cartao = vi.fn(), link = vi.fn();
    const { rerender } = render(<Indicador rotulo="Clientes" valor={3} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<Indicador rotulo="Red flags" valor={7} aoClicar={cartao} apoio={<LinkIndicador aoClicar={link}>6 yellow</LinkIndicador>} />);
    fireEvent.click(screen.getByRole("button", { name: "6 yellow" }));
    expect(link).toHaveBeenCalledOnce();
    expect(cartao).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Red flags: 7. Ver a lista" }));
    expect(cartao).toHaveBeenCalledOnce();
  });

  it("indicador como filtro: tom, selecionado e clique no cartão inteiro", () => {
    const clicar = vi.fn();
    const { rerender } = render(<Indicador rotulo="no ritmo" valor={7} tom="marca" selecionado={false} aoClicar={clicar} />);
    const botao = screen.getByRole("button", { name: "7 no ritmo" });
    expect(botao).toHaveAttribute("aria-pressed", "false");
    expect(botao).toHaveClass("dash-indicador", "dash-indicador-filtro", "dash-indicador-marca");
    fireEvent.click(botao);
    expect(clicar).toHaveBeenCalledOnce();
    rerender(<Indicador rotulo="no ritmo" valor={7} tom="marca" selecionado aoClicar={clicar} />);
    expect(botao).toHaveAttribute("aria-pressed", "true");
  });

  it("tabela: vazio, ordenação e páginas só acima de 10 linhas", () => {
    const linhas = Array.from({ length: 11 }, (_, i) => ({ id: String(i), dias: i }));
    const props = { colunas: [{ id: "dias", rotulo: "Dias", valor: (l: { id: string; dias: number }) => l.dias, sentidoInicial: "desc" as const }],
      chave: (l: { id: string; dias: number }) => l.id, vazio: "Nada aqui." };
    const { rerender } = render(<TabelaPainel {...props} linhas={[]} />);
    expect(screen.getByText("Nada aqui.")).toBeTruthy();
    rerender(<TabelaPainel {...props} linhas={linhas.slice(0, 10)} />);
    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
    rerender(<TabelaPainel {...props} linhas={linhas} />);
    expect(screen.getAllByRole("row")).toHaveLength(11); // cabeçalho + 10
    fireEvent.click(screen.getByRole("button", { name: /Dias/ }));
    expect(screen.getAllByRole("cell")[0].textContent).toBe("10");
  });

  it("distribuição: percentual em pt-BR e clique na legenda", () => {
    const clicar = vi.fn();
    render(<BarraDistribuicao total={8} aoClicar={clicar} itens={[{ chave: "a", rotulo: "A", qtd: 3, cor: "red" }, { chave: "b", rotulo: "B", qtd: 5, cor: "blue" }]} />);
    fireEvent.click(screen.getByText("3 (37,5%)"));
    expect(clicar).toHaveBeenCalledWith("a");
  });
});
