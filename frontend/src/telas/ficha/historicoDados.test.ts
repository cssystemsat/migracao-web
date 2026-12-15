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

describe("painel de Anotações", () => {
  const hoje = "2026-12-15";
  const nota = (dia: string, id = 1) => ({ id, texto: "n", criado_em: `${dia}T12:00:00` });
  const eventos = [
    { id: 1, data: "2026-12-15", titulo: "hoje" },
    { id: 2, data: "2026-12-09", titulo: "6 dias atrás" },
    { id: 3, data: "2026-12-08", titulo: "7 dias atrás" },
    { id: 4, data: "2026-12-15", titulo: "radar", origem_tipo: "radar_evento" },
  ];

  it("Hoje mostra só o dia; 7 dias = hoje e os 6 anteriores; Radar fica de fora", () => {
    const f = carregar();
    const h = f.itensPainelAnotacoes(eventos, [nota("2026-12-15"), nota("2026-12-14", 2)], "hoje", hoje, dataLocal);
    expect(h.eventos.map((e: { titulo: string }) => e.titulo)).toEqual(["hoje"]);
    expect(h.notas.map((n: { id: number }) => n.id)).toEqual([1]);
    const s = f.itensPainelAnotacoes(eventos, [nota("2026-12-15"), nota("2026-12-14", 2)], "7dias", hoje, dataLocal);
    expect(s.eventos.map((e: { titulo: string }) => e.titulo)).toEqual(["hoje", "6 dias atrás"]);
    expect(s.notas).toHaveLength(2);
  });

  it("sem nada hoje devolve o dia do último registro", () => {
    const f = carregar();
    const r = f.itensPainelAnotacoes([{ id: 9, data: "2026-11-20" }], [nota("2026-12-01")], "hoje", hoje, dataLocal);
    expect(r.eventos).toEqual([]);
    expect(r.notas).toEqual([]);
    expect(r.ultimoDia).toBe("2026-12-01");
    expect(f.itensPainelAnotacoes([], [], "hoje", hoje, dataLocal).ultimoDia).toBe("");
  });

  it("virada de mês e ano no 7 dias", () => {
    const f = carregar();
    expect(f.diaIsoMenos("2027-01-03", 6)).toBe("2026-12-28");
    expect(f.diaIsoMenos("2026-03-01", 1)).toBe("2026-02-28");
  });
});
