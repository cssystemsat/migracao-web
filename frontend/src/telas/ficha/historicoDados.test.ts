import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Funções puras do Histórico da Ficha (static/js/ficha-historico-dados.js,
// JS antigo sem módulos): o arquivo inteiro é carregado e as funções
// devolvidas por um `return` no fim.
const FONTE = readFileSync(resolve(__dirname, "../../../../static/js/ficha-historico-dados.js"), "utf8");
const NOMES = FONTE.match(/^function (\w+)/gm)!.map((l) => l.replace("function ", ""));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...args: any[]) => any;
function carregar(): Record<string, Fn> {
  return new Function(`${FONTE}\nreturn { ${NOMES.join(", ")} };`)();
}

// Data local "AAAA-MM-DD" (igual a dataLocalIsoDe do nucleo.js).
const dataLocal = (v: string) => {
  const d = new Date(v);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

describe("nota -> acontecimento", () => {
  it("título = primeira frase, até 80 caracteres sem partir palavra", () => {
    const f = carregar();
    expect(f.primeiraFraseNota("Cliente ligou. Pediu retorno amanhã.")).toBe("Cliente ligou.");
    expect(f.primeiraFraseNota("Primeira linha\nsegunda")).toBe("Primeira linha");
    expect(f.primeiraFraseNota("Versão 2.5 instalada hoje")).toBe("Versão 2.5 instalada hoje");
    const longa = "palavra ".repeat(20).trim();
    const t = f.primeiraFraseNota(longa);
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t.endsWith("palavra")).toBe(true);
    expect(f.primeiraFraseNota("   ")).toBe("");
  });

  it("modal pré-preenchido com data, autor e área da nota", () => {
    const f = carregar();
    const nota = { texto: "Ligou reclamando. Muito.", autor_nome: "Bia", autor_area: "CS", criado_em: "2026-12-10T13:00:00+00:00" };
    expect(f.dadosAcontecimentoDaNota(nota, ["CS", "Suporte"], dataLocal)).toEqual({
      titulo: "Ligou reclamando.", descricao: "Ligou reclamando. Muito.",
      data: dataLocal(nota.criado_em), responsavel: "Bia", setor: "CS",
    });
    expect(f.dadosAcontecimentoDaNota({ ...nota, autor_area: "RH" }, ["CS"], dataLocal).setor).toBe("");
  });

  it("acontecimento que veio de nota ordena pela hora da nota no mesmo dia", () => {
    const f = carregar();
    const notaEm = "2026-12-10T13:00:00+00:00";
    expect(f.horaOrdemEventoChat({ data: dataLocal(notaEm), nota_criado_em: notaEm }, dataLocal)).toBe(notaEm);
    expect(f.horaOrdemEventoChat({ data: "2026-11-01", nota_criado_em: notaEm }, dataLocal)).toBe("");
    expect(f.horaOrdemEventoChat({ data: "2026-11-01" }, dataLocal)).toBe("");
    expect(f.horaOrdemEventoChat({ data: "2026-11-01", criado_em: "x" }, dataLocal)).toBe("x");
  });
});
