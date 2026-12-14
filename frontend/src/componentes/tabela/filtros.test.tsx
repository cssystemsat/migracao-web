import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BarraFiltrosTabela } from "../Filtros";
import {
  filtrarLinhas, filtrosAtivosDe, opcoesDoFiltro, useFiltrosTabela, VALOR_VAZIO, valoresDaUrl, valoresParaUrl, type DefFiltro,
} from "./filtros";

type P = { nome: string; csm: string; uf: string };
const LINHAS: P[] = [
  { nome: "João Álvares", csm: "Ana", uf: "SP" },
  { nome: "Maria", csm: "Pedro", uf: "RJ" },
  { nome: "José", csm: "", uf: "SP" },
  { nome: "Carla", csm: "Ana, Bia", uf: "MG" },
];
const DEFS: DefFiltro<P>[] = [
  { chave: "busca", rotulo: "Cliente", tipo: "busca", valorDaLinha: (p) => p.nome },
  { chave: "csm", rotulo: "CSM", tipo: "select", valorDaLinha: (p) => p.csm },
  { chave: "uf", rotulo: "UF", tipo: "select", valorDaLinha: (p) => p.uf, multiplo: false, rotuloValor: (v) => `UF ${v}` },
];
const nomes = (ls: P[]) => ls.map((l) => l.nome);

describe("filtros da tabela (funções puras)", () => {
  it("busca sem acento e sem maiúscula", () => {
    expect(nomes(filtrarLinhas(LINHAS, DEFS, { busca: ["alvares"] }))).toEqual(["João Álvares"]);
    expect(nomes(filtrarLinhas(LINHAS, DEFS, { busca: ["JOSE"] }))).toEqual(["José"]);
  });

  it("vários valores = OU; filtros diferentes = E; (vazio) casa com campo vazio", () => {
    expect(nomes(filtrarLinhas(LINHAS, DEFS, { csm: ["Ana", "Pedro"] }))).toEqual(["João Álvares", "Maria"]);
    expect(nomes(filtrarLinhas(LINHAS, DEFS, { csm: ["Ana", VALOR_VAZIO], uf: ["SP"] }))).toEqual(["João Álvares", "José"]);
    expect(nomes(filtrarLinhas(LINHAS, DEFS, { csm: ["Ana"] }, "csm"))).toHaveLength(4);
  });

  it("opções com contagem, (vazio) no fim e o selecionado com zero", () => {
    expect(opcoesDoFiltro(DEFS[1], LINHAS, ["Zé"])).toEqual([
      { valor: "Ana", contagem: 1 }, { valor: "Ana, Bia", contagem: 1 }, { valor: "Pedro", contagem: 1 },
      { valor: VALOR_VAZIO, contagem: 1 }, { valor: "Zé", contagem: 0 },
    ]);
  });

  it("ativos: um item por filtro, com rotuloValor e valores juntos", () => {
    expect(filtrosAtivosDe(DEFS, { csm: ["Ana", "Pedro"], uf: ["SP"], busca: ["  "] })).toEqual([
      { chave: "csm", rotulo: "CSM", valor: "Ana, Pedro" },
      { chave: "uf", rotulo: "UF", valor: "UF SP" },
    ]);
  });

  it("URL: um parâmetro por valor (vírgula no valor não quebra); o resto da query fica", () => {
    const busca = valoresParaUrl("?aba=x&csm=velho", DEFS, { csm: ["Ana, Bia", "Pedro"], uf: ["SP"] });
    expect(busca).toBe("?aba=x&csm=Ana%2C+Bia&csm=Pedro&uf=SP");
    expect(valoresDaUrl(busca, DEFS)).toEqual({ csm: ["Ana, Bia", "Pedro"], uf: ["SP"] });
    expect(valoresDaUrl("?uf=SP&uf=RJ", DEFS)).toEqual({ uf: ["SP"] }); // escolha única: o primeiro
  });
});

describe("useFiltrosTabela", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("lê da URL, muda, filtra, gera ativos, limpa e regrava a URL", () => {
    window.history.replaceState(null, "", "/lista?aba=1&csm=Ana&csm=Pedro");
    const { result } = renderHook(() => useFiltrosTabela(DEFS, { url: true }));
    expect(result.current.valores).toEqual({ csm: ["Ana", "Pedro"] });
    expect(nomes(result.current.filtrar(LINHAS))).toEqual(["João Álvares", "Maria"]);
    act(() => result.current.mudar("uf", "RJ"));
    expect(nomes(result.current.filtrar(LINHAS))).toEqual(["Maria"]);
    expect(result.current.ativos.map((a) => a.chave)).toEqual(["csm", "uf"]);
    expect(window.location.search).toBe("?aba=1&csm=Ana&csm=Pedro&uf=RJ");
    act(() => result.current.limpar("csm"));
    expect(window.location.search).toBe("?aba=1&uf=RJ");
    act(() => result.current.limpar());
    expect(result.current.ativos).toEqual([]);
    expect(window.location.search).toBe("?aba=1");
    expect(window.location.pathname).toBe("/lista");
  });

  it("definir troca vários filtros de uma vez", () => {
    const { result } = renderHook(() => useFiltrosTabela(DEFS));
    act(() => result.current.definir({ csm: ["Ana"], uf: ["SP"] }));
    expect(nomes(result.current.filtrar(LINHAS))).toEqual(["João Álvares"]);
    act(() => result.current.definir({ uf: ["RJ"] }));
    expect(result.current.valores).toEqual({ uf: ["RJ"] });
  });

  it("sem url não mexe na query", () => {
    window.history.replaceState(null, "", "/lista?csm=Ana");
    const { result } = renderHook(() => useFiltrosTabela(DEFS));
    expect(result.current.valores).toEqual({});
    act(() => result.current.mudar("csm", ["Pedro"]));
    expect(window.location.search).toBe("?csm=Ana");
  });
});

describe("BarraFiltrosTabela", () => {
  it("busca, select único e vários valores com chips", () => {
    function Tela() {
      const f = useFiltrosTabela(DEFS);
      return <><BarraFiltrosTabela defs={DEFS} valores={f.valores} mudar={f.mudar} linhas={LINHAS} />
        <p data-testid="linhas">{nomes(f.filtrar(LINHAS)).join("|")}</p></>;
    }
    render(<Tela />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "jose" } });
    expect(screen.getByTestId("linhas")).toHaveTextContent("José");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.change(screen.getByRole("combobox", { name: "CSM" }), { target: { value: "Ana" } });
    fireEvent.change(screen.getByRole("combobox", { name: "CSM" }), { target: { value: "Pedro" } });
    expect(screen.getByTestId("linhas")).toHaveTextContent("João Álvares|Maria");
    fireEvent.click(screen.getByRole("button", { name: "Ana ×" }));
    expect(screen.getByTestId("linhas")).toHaveTextContent(/^Maria$/);
    expect(screen.getByRole("option", { name: "UF SP (2)" })).toBeInTheDocument();
  });
});
