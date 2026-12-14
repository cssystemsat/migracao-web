import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Tabela, type Coluna } from "../Tabela";
import { FunilColuna } from "./FunilColuna";
import { VALOR_VAZIO } from "./filtros";

const OPCOES = [{ valor: "Ana", contagem: 2 }, { valor: "Pedro", contagem: 1 }, { valor: VALOR_VAZIO, contagem: 1 }];

function montar(props: Partial<Parameters<typeof FunilColuna>[0]> = {}) {
  const aoAplicar = vi.fn();
  render(<table><thead><tr><th>
    <FunilColuna rotulo="CSM" opcoes={OPCOES} selecionados={[]} multiplo aoAplicar={aoAplicar} {...props} />
  </th></tr></thead></table>);
  return { aoAplicar, funil: screen.getByRole("button", { name: "Filtrar CSM" }) };
}
const painel = () => screen.getByRole("dialog", { name: "Filtrar CSM" });

describe("FunilColuna", () => {
  it("abre em portal com busca, contagens e (vazio); marca e aplica", () => {
    const { aoAplicar, funil } = montar();
    expect(funil).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(funil);
    expect(funil).toHaveAttribute("aria-expanded", "true");
    expect(painel().parentElement).toBe(document.body);
    expect(within(painel()).getByRole("searchbox")).toHaveFocus();
    expect(within(painel()).getAllByRole("checkbox").map((c) => c.closest("label")!.textContent))
      .toEqual(["Ana 2", "Pedro 1", "(vazio) 1"]);
    fireEvent.change(within(painel()).getByRole("searchbox"), { target: { value: "ped" } });
    expect(within(painel()).getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.click(within(painel()).getByRole("checkbox", { name: /^Pedro/ }));
    fireEvent.change(within(painel()).getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(within(painel()).getByRole("checkbox", { name: /^\(vazio\)/ }));
    fireEvent.click(within(painel()).getByRole("button", { name: "Aplicar" }));
    expect(aoAplicar).toHaveBeenCalledWith(["Pedro", VALOR_VAZIO]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(funil).toHaveFocus();
  });

  it("Esc e clique fora fecham sem aplicar e devolvem o foco", () => {
    const { aoAplicar, funil } = montar();
    fireEvent.click(funil);
    fireEvent.click(within(painel()).getByRole("checkbox", { name: /^Ana/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(funil).toHaveFocus();
    fireEvent.click(funil);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(funil).toHaveFocus();
    expect(aoAplicar).not.toHaveBeenCalled();
  });

  it("rolar a página ou redimensionar fecha; rolar dentro do painel não", () => {
    const { funil } = montar();
    fireEvent.click(funil);
    fireEvent.scroll(within(painel()).getByRole("group"));
    expect(painel()).toBeInTheDocument();
    fireEvent.scroll(window);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(funil);
    fireEvent(window, new Event("resize"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("escolha única: clicar no valor aplica e fecha; sem Aplicar; Limpar tira", () => {
    const { aoAplicar, funil } = montar({ multiplo: false, selecionados: ["Ana"] });
    expect(funil).toHaveClass("ativo");
    fireEvent.click(funil);
    expect(within(painel()).queryByRole("button", { name: "Aplicar" })).not.toBeInTheDocument();
    expect(within(painel()).getByRole("radio", { name: /^Ana/ })).toBeChecked();
    fireEvent.click(within(painel()).getByRole("radio", { name: /^Pedro/ }));
    expect(aoAplicar).toHaveBeenLastCalledWith(["Pedro"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(funil);
    fireEvent.click(within(painel()).getByRole("button", { name: "Limpar" }));
    expect(aoAplicar).toHaveBeenLastCalledWith([]);
  });

  it("na Tabela: funil no cabeçalho, ao lado do botão de ordenar, sem ordenar ao abrir", () => {
    type P = { id: string; csm: string };
    const colunas: Coluna<P>[] = [{ id: "csm", rotulo: "CSM", valor: (p) => p.csm,
      filtro: { chave: "csm", rotulo: "CSM", tipo: "select", valorDaLinha: (p) => p.csm } }];
    const aoOrdenar = vi.fn();
    const aoMudar = vi.fn();
    render(<Tabela linhas={[{ id: "1", csm: "Ana" }, { id: "2", csm: "" }]} colunas={colunas} chave={(p) => p.id}
      aoOrdenar={aoOrdenar} filtros={{ valores: { csm: ["Ana"] }, aoMudar }} />);
    const th = screen.getByRole("columnheader", { name: /CSM/ });
    const funil = within(th).getByRole("button", { name: "Filtrar CSM" });
    expect(funil).toHaveClass("ativo");
    fireEvent.click(funil);
    expect(aoOrdenar).not.toHaveBeenCalled();
    expect(within(painel()).getByRole("checkbox", { name: /^Ana 1/ })).toBeChecked();
    fireEvent.click(within(painel()).getByRole("checkbox", { name: /^\(vazio\) 1/ }));
    fireEvent.click(within(painel()).getByRole("button", { name: "Aplicar" }));
    expect(aoMudar).toHaveBeenCalledWith("csm", ["Ana", VALOR_VAZIO]);
  });
});
