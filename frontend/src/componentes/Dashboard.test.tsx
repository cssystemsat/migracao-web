import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Indicador, IndicadorClicavel, LinkIndicador, TabelaPainel } from "./Dashboard";
import { BarraDistribuicao } from "./Painel";

describe("peças dos dashboards das áreas", () => {
  it("Indicador: nunca é botão; tom, rótulo, apoio, complemento e barra", () => {
    const { container } = render(<Indicador rotulo="TTFV" valor="11 dias" tom="sucesso" apoio="apoio" complemento="na meta" barra={{ pct: 50, texto: "5 de 10" }} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("heading", { name: "TTFV" })).toBeTruthy();
    expect(container.textContent).toBe("TTFV11 diasna metaapoio5 de 10");
    expect(container.firstChild).toHaveClass("dash-indicador-sucesso");
    expect(container.firstChild).not.toHaveClass("dash-indicador-clicavel");
  });

  it("zero em card de problema e fundo fixo deixam o número na cor do texto", () => {
    const { container, rerender } = render(<Indicador rotulo="Atrasados" valor={0} tom="perigo" />);
    const neutro = () => (container.firstChild as HTMLElement).classList.contains("dash-indicador-neutro");
    expect(neutro()).toBe(true);
    rerender(<Indicador rotulo="Parados" valor="0" tom="atencao" />);
    expect(neutro()).toBe(true);
    rerender(<Indicador rotulo="Atrasados" valor={3} tom="perigo" />);
    expect(neutro()).toBe(false);
    rerender(<Indicador rotulo="No ritmo" valor={0} tom="marca" />);
    expect(neutro()).toBe(false);
    rerender(<Indicador rotulo="TTFV" valor="11 dias" fundo="sucesso" />);
    expect(neutro()).toBe(true);
  });

  it("IndicadorClicavel que abre lista: sem aria-pressed, e o link do apoio não dispara o cartão", () => {
    const cartao = vi.fn(), link = vi.fn();
    render(<IndicadorClicavel rotulo="Red flags" valor={7} aoClicar={cartao} apoio={<LinkIndicador aoClicar={link}>6 yellow</LinkIndicador>} />);
    fireEvent.click(screen.getByRole("button", { name: "6 yellow" }));
    expect(link).toHaveBeenCalledOnce();
    expect(cartao).not.toHaveBeenCalled();
    const botao = screen.getByRole("button", { name: "Red flags: 7. Ver a lista" });
    expect(botao).not.toHaveAttribute("aria-pressed");
    expect(document.querySelector("button button")).toBeNull();
    fireEvent.click(botao);
    expect(cartao).toHaveBeenCalledOnce();
  });

  it("IndicadorClicavel sem o que abrir aparece como não clicável", () => {
    const { container, rerender } = render(<IndicadorClicavel rotulo="Canceladas" valor={0} aoClicar={vi.fn()} />);
    const clica = () => screen.queryByRole("button") !== null || container.querySelector(".dash-indicador-clicavel") !== null;
    expect(clica()).toBe(false);
    rerender(<IndicadorClicavel rotulo="Canceladas" valor="–" aoClicar={vi.fn()} />);
    expect(clica()).toBe(false);
    rerender(<IndicadorClicavel rotulo="Canceladas" valor={4} />);
    expect(clica()).toBe(false);
    rerender(<IndicadorClicavel rotulo="NPS" valor="0" vazio={false} aoClicar={vi.fn()} />); // nota zero é valor
    expect(clica()).toBe(true);
  });

  it("IndicadorClicavel como filtro: aria-pressed, e selecionado continua clicável mesmo zerado", () => {
    const clicar = vi.fn();
    const { container, rerender } = render(<IndicadorClicavel rotuloAoLado rotulo="no ritmo" valor={7} tom="marca" selecionado={false} aoClicar={clicar} />);
    expect(screen.getByRole("button", { name: "7 no ritmo" })).toHaveAttribute("aria-pressed", "false");
    rerender(<IndicadorClicavel rotuloAoLado rotulo="no ritmo" valor={0} tom="marca" selecionado aoClicar={clicar} />);
    const botao = screen.getByRole("button", { name: "0 no ritmo" });
    expect(botao).toHaveAttribute("aria-pressed", "true");
    expect(container.firstChild).toHaveClass("dash-indicador-selecionado", "dash-indicador-marca");
    fireEvent.click(botao);
    expect(clicar).toHaveBeenCalledOnce();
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
