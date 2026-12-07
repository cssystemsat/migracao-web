import { describe, expect, it } from "vitest";
import { faseExibida, ranking, resumoMapa, tamanhoBolha } from "./dados";

describe("dados do Dashboard CRM", () => {
  it("tira Em implantação de Onboarding, sem ficar negativo", () => {
    expect(faseExibida({ ok: true, em_implantacao: 3, por_estagio: { onboarding: 10, ongoing: 7 } }))
      .toEqual({ implantacao: 3, onboarding: 7, ongoing: 7 });
    expect(faseExibida({ ok: true, em_implantacao: 5, por_estagio: { onboarding: 2 } }))
      .toEqual({ implantacao: 5, onboarding: 0, ongoing: 0 });
  });

  it("ordena o ranking e corta em 8", () => {
    const c = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`N${i}`, i]));
    const r = ranking(c);
    expect(r).toHaveLength(8);
    expect(r[0]).toEqual(["N9", 9]);
    expect(r[7]).toEqual(["N2", 2]);
    expect(ranking(undefined)).toEqual([]);
  });

  it("mapa vazio", () => {
    expect(resumoMapa(undefined)).toEqual({ total: 0, maiorUf: null, vazio: true, bolhas: [] });
    expect(resumoMapa({})).toMatchObject({ vazio: true });
  });

  it("total, maior UF e bolhas", () => {
    const m = resumoMapa({ SP: 10, MG: 4, RJ: 10, XX: 1 });
    expect(m.total).toBe(25);
    expect(m.maiorUf).toBe("SP"); // empate: fica a primeira
    expect(m.bolhas.map((b) => b.uf)).toEqual(["SP", "MG", "RJ"]); // UF sem ponto não vira bolha
    expect(m.bolhas[0].tamanho).toBe(42);
    expect(m.bolhas[0].xPct).toBeCloseTo(56.09);
    expect(tamanhoBolha(4, 10)).toBe(20 + Math.round(8.8));
  });
});
