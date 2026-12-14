import { describe, expect, it } from "vitest";
import { ordemDoTexto, ordemParaTexto, ordenarLinhas, type ColunaOrdenavel } from "./ordenacao";

type L = { id: number; nome: string; valor: number | null; data: string };
const L = (id: number, nome: string, valor: number | null, data = "2026-01-01"): L => ({ id, nome, valor, data });
const colunas: ColunaOrdenavel<L>[] = [
  { id: "nome", valor: (l) => l.nome },
  { id: "valor", valor: (l) => l.valor },
  { id: "sem-valor" },
];
const ids = (ls: L[]) => ls.map((l) => l.id);

describe("ordenarLinhas", () => {
  const linhas = [L(1, "Érico", 10), L(2, "ana", null), L(3, "Bruno", 2), L(4, "", 5), L(5, "Ângela", 30)];

  it("texto sem acento e sem diferenciar maiúsculas, vazio no fim", () => {
    expect(ids(ordenarLinhas(linhas, colunas, { campo: "nome", sentido: "asc" }))).toEqual([2, 5, 3, 1, 4]);
    expect(ids(ordenarLinhas(linhas, colunas, { campo: "nome", sentido: "desc" }))).toEqual([1, 3, 5, 2, 4]);
  });

  it("números pela diferença, null no fim nos dois sentidos", () => {
    expect(ids(ordenarLinhas(linhas, colunas, { campo: "valor", sentido: "asc" }))).toEqual([3, 4, 1, 5, 2]);
    expect(ids(ordenarLinhas(linhas, colunas, { campo: "valor", sentido: "desc" }))).toEqual([5, 1, 4, 3, 2]);
  });

  it("empate usa o desempate; não altera o array original", () => {
    const empate = [L(1, "x", 1, "2026-01-01"), L(2, "x", 1, "2026-03-01"), L(3, "x", 1, "2026-02-01")];
    const r = ordenarLinhas(empate, colunas, { campo: "nome", sentido: "asc" }, (a, b) => b.data.localeCompare(a.data));
    expect(ids(r)).toEqual([2, 3, 1]);
    expect(ids(empate)).toEqual([1, 2, 3]);
  });

  it("sem ordem ou coluna sem valor mantém a ordem (ou só o desempate)", () => {
    expect(ids(ordenarLinhas(linhas, colunas, null))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(ordenarLinhas(linhas, colunas, { campo: "sem-valor", sentido: "asc" }))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("ordemParaTexto / ordemDoTexto", () => {
  const padrao = { campo: "nome" as const, sentido: "asc" as const };
  it("ida e volta, inclusive campo com hífen", () => {
    const o = { campo: "data-saida", sentido: "desc" as const };
    expect(ordemParaTexto(o)).toBe("data-saida-desc");
    expect(ordemDoTexto("data-saida-desc", ["nome", "data-saida"], padrao)).toEqual(o);
  });
  it("inválido cai no padrão", () => {
    for (const t of [null, "", "nome", "nome-cima", "outro-asc", "-asc"]) {
      expect(ordemDoTexto(t, ["nome", "data-saida"], padrao)).toEqual(padrao);
    }
  });
});
