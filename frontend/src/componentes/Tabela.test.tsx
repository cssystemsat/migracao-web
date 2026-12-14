import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Tabela, type Coluna, type TabelaProps } from "./Tabela";
import type { OrdemTabela } from "./tabela/ordenacao";

type P = { id: string; nome: string; valor: number | null };
const PESSOAS: P[] = [
  { id: "1", nome: "Érico", valor: 10 },
  { id: "2", nome: "Ana", valor: null },
  { id: "3", nome: "Bruno", valor: 2 },
];
const COLUNAS: Coluna<P>[] = [
  { id: "nome", rotulo: "Nome", valor: (p) => p.nome },
  { id: "valor", rotulo: "Valor", valor: (p) => p.valor, num: true, sentidoInicial: "desc" },
];

function Controlada(props: Partial<TabelaProps<P>> & { inicial?: OrdemTabela | null }) {
  const [ordem, setOrdem] = useState<OrdemTabela | null>(props.inicial ?? null);
  return <Tabela linhas={PESSOAS} colunas={COLUNAS} chave={(p) => p.id} ordem={ordem} aoOrdenar={setOrdem} {...props} />;
}

const nomes = () => screen.getAllByRole("row").slice(1).map((l) => l.querySelectorAll("td")[0]?.textContent);

describe("Tabela", () => {
  it("ordena pelo cabeçalho: sentido inicial, alterna e atualiza aria-sort", () => {
    render(<Controlada />);
    expect(nomes()).toEqual(["Érico", "Ana", "Bruno"]);
    fireEvent.click(screen.getByRole("button", { name: /^Nome/ }));
    expect(nomes()).toEqual(["Ana", "Bruno", "Érico"]);
    expect(screen.getByRole("columnheader", { name: /^Nome/ })).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(screen.getByRole("button", { name: /^Nome/ }));
    expect(nomes()).toEqual(["Érico", "Bruno", "Ana"]);
    expect(screen.getByRole("columnheader", { name: /^Nome/ })).toHaveAttribute("aria-sort", "descending");
  });

  it("vazio fica no fim nos dois sentidos", () => {
    render(<Controlada />);
    fireEvent.click(screen.getByRole("button", { name: /^Valor/ }));
    expect(nomes()).toEqual(["Érico", "Bruno", "Ana"]);
    fireEvent.click(screen.getByRole("button", { name: /^Valor/ }));
    expect(nomes()).toEqual(["Bruno", "Érico", "Ana"]);
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("sem aoOrdenar o cabeçalho não é botão", () => {
    render(<Tabela linhas={PESSOAS} colunas={COLUNAS} chave={(p) => p.id} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Nome" })).not.toHaveAttribute("aria-sort");
  });

  it("detalhe expande e recolhe sem clicar na linha", () => {
    const aoClicarLinha = vi.fn();
    render(<Controlada aoClicarLinha={aoClicarLinha} rotuloDetalhe={(p) => p.nome}
      detalhe={(p) => <span>Detalhe de {p.nome}</span>} />);
    const botao = screen.getByRole("button", { name: "Ver detalhes de Ana" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(botao.getAttribute("aria-controls")!)).toHaveTextContent("Detalhe de Ana");
    expect(botao).toHaveAccessibleName("Recolher detalhes de Ana");
    fireEvent.click(botao);
    expect(screen.queryByText("Detalhe de Ana")).not.toBeInTheDocument();
    expect(aoClicarLinha).not.toHaveBeenCalled();
  });

  it("clique e Enter na linha chamam aoClicarLinha; a ação não propaga", () => {
    const aoClicarLinha = vi.fn();
    const agir = vi.fn();
    render(<Controlada aoClicarLinha={aoClicarLinha} tituloLinha="Abrir"
      acao={(p) => <button type="button" onClick={() => agir(p.id)}>Agir</button>} />);
    const linha = screen.getByRole("cell", { name: "Bruno" }).closest("tr")!;
    expect(linha).toHaveAttribute("tabindex", "0");
    expect(linha).toHaveAttribute("title", "Abrir");
    fireEvent.click(linha);
    expect(aoClicarLinha).toHaveBeenLastCalledWith(PESSOAS[2]);
    fireEvent.keyDown(linha, { key: "Enter" });
    expect(aoClicarLinha).toHaveBeenCalledTimes(2);
    const acao = within(linha).getByRole("button", { name: "Agir" });
    fireEvent.click(acao);
    fireEvent.keyDown(acao, { key: "Enter" });
    expect(agir).toHaveBeenCalledWith("3");
    expect(aoClicarLinha).toHaveBeenCalledTimes(2);
  });

  it("sem linhas mostra o vazio; contagem e ferramentas ficam no topo", () => {
    render(<Tabela linhas={[]} colunas={COLUNAS} chave={(p: P) => p.id} vazio="Nada aqui."
      ferramentas={<div>Filtros</div>} contagem="0 pessoas" />);
    expect(screen.getByText("Nada aqui.")).toHaveClass("tabela-vazio");
    const contagem = screen.getByText("0 pessoas");
    expect(contagem).toHaveAttribute("aria-live", "polite");
    expect(contagem.closest(".tabela-ferramentas")).toContainElement(screen.getByText("Filtros"));
  });

  it("linhaTotal fica no fim, fora da ordenação, e some sem linhas", () => {
    const total: P = { id: "t", nome: "Total", valor: 12 };
    const { rerender } = render(<Controlada inicial={{ campo: "nome", sentido: "desc" }} linhaTotal={total} />);
    const linhas = screen.getAllByRole("row");
    expect(linhas[linhas.length - 1]).toHaveClass("total");
    expect(linhas[linhas.length - 1]).toHaveTextContent("Total12");
    rerender(<Tabela linhas={[]} colunas={COLUNAS} chave={(p) => p.id} linhaTotal={total} />);
    expect(screen.queryByText("Total")).not.toBeInTheDocument();
  });

  it("densa liga a variante", () => {
    render(<Tabela linhas={PESSOAS} colunas={COLUNAS} chave={(p) => p.id} densa />);
    expect(screen.getByRole("table")).toHaveClass("tabela", "tabela-densa");
  });

  it("expandirAoClicar abre o detalhe pela linha; classeLinha marca o <tr>", () => {
    render(<Tabela linhas={PESSOAS} colunas={COLUNAS} chave={(p) => p.id} expandirAoClicar
      detalhe={(p) => <p>Detalhe de {p.nome}</p>} classeLinha={(p) => (p.id === PESSOAS[0].id ? "discreta" : undefined)} />);
    const primeira = screen.getAllByRole("row")[1] as HTMLTableRowElement;
    expect(primeira).toHaveClass("discreta", "linha-clicavel");
    fireEvent.click(primeira.cells[1]);
    expect(screen.getByText(`Detalhe de ${PESSOAS[0].nome}`)).toBeInTheDocument();
    fireEvent.click(primeira.cells[1]);
    expect(screen.queryByText(`Detalhe de ${PESSOAS[0].nome}`)).toBeNull();
  });
});
