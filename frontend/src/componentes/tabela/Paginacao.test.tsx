import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Tabela, type Coluna } from "../Tabela";
import { numerosPaginas, recortarPagina } from "./Paginacao";

type L = { n: number };
const colunas: Coluna<L>[] = [{ id: "n", rotulo: "N", valor: (l) => l.n }];
const linhas = Array.from({ length: 44 }, (_, i) => ({ n: i + 1 }));

function Paginada({ total = 44 }: { total?: number }) {
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);
  return (
    <Tabela linhas={linhas.slice(0, total)} colunas={colunas} chave={(l) => String(l.n)} ordem={{ campo: "n", sentido: "asc" }}
      paginacao={{ pagina, porPagina, aoMudarPagina: setPagina, aoMudarPorPagina: (n) => { setPorPagina(n); setPagina(1); }, rotuloItens: "clientes" }} />
  );
}
const valores = () => screen.getAllByRole("row").slice(1).map((tr) => tr.textContent);

describe("Paginação da Tabela", () => {
  it("recorte e números com reticências", () => {
    expect(recortarPagina([1, 2, 3, 4, 5], 2, 2)).toEqual([3, 4]);
    expect(recortarPagina([1, 2, 3], 9, 2)).toEqual([3]); // fora do intervalo cai na última
    expect(numerosPaginas(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(numerosPaginas(5, 10)).toEqual([1, "…", 4, 5, 6, "…", 10]);
    expect(numerosPaginas(1, 10)).toEqual([1, 2, "…", 10]);
  });

  it("sem a opção a tabela mostra tudo, sem rodapé", () => {
    render(<Tabela linhas={linhas} colunas={colunas} chave={(l) => String(l.n)} />);
    expect(valores()).toHaveLength(44);
    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
  });

  it("corta as linhas já ordenadas, navega e troca o tamanho", () => {
    render(<Paginada />);
    expect(valores()).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    expect(screen.getByText("1–10 de 44 clientes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página anterior" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Página 5" }));
    expect(valores()).toEqual(["41", "42", "43", "44"]);
    expect(screen.getByRole("button", { name: "Página 5" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Próxima página" })).toBeDisabled();
    fireEvent.click(within(screen.getByRole("group", { name: "Itens por página" })).getByRole("button", { name: "20" }));
    expect(screen.getByText("1–20 de 44 clientes")).toBeInTheDocument();
  });

  it("uma página só: sem botões de página", () => {
    render(<Paginada total={4} />);
    expect(screen.getByText("1–4 de 4 clientes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Próxima página" })).toBeNull();
  });
});
