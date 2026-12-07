import { describe, expect, it } from "vitest";
import {
  faseExibida, formatarPct, pct, ranking, rankingCsm, resumoMapa, SEM_COMERCIAL, SEM_CS, separarSem, tamanhoBolha,
  ticketMedio, topEstados,
} from "./dados";

describe("dados do Dashboard CRM", () => {
  it("tira Em implantação de Onboarding, sem ficar negativo", () => {
    expect(faseExibida({ ok: true, em_implantacao: 3, por_estagio: { onboarding: 10, ongoing: 7 } }))
      .toEqual({ implantacao: 3, onboarding: 7, ongoing: 7 });
    expect(faseExibida({ ok: true, em_implantacao: 5, por_estagio: { onboarding: 2 } }))
      .toEqual({ implantacao: 5, onboarding: 0, ongoing: 0 });
  });

  it("ticket médio = valor ÷ total; nulo com total 0", () => {
    expect(ticketMedio({ ok: true, total: 4, valor_contrato_total: 1000 })).toBe(250);
    expect(ticketMedio({ ok: true, total: 0, valor_contrato_total: 1000 })).toBeNull();
    expect(ticketMedio({ ok: true })).toBeNull();
  });

  it("percentual com vírgula e 1 casa", () => {
    expect(formatarPct(pct(3, 20))).toBe("15,0%");
    expect(formatarPct(pct(1, 3))).toBe("33,3%");
    expect(formatarPct(pct(1, 0))).toBe("0,0%");
  });

  it("separa o sem CS/comercial dos rankings", () => {
    const csm = separarSem({ Ana: 3, [SEM_CS]: 9 }, SEM_CS);
    expect(csm).toEqual({ resto: { Ana: 3 }, sem: 9 });
    expect(separarSem({ Caio: 1 }, SEM_COMERCIAL)).toEqual({ resto: { Caio: 1 }, sem: 0 });
    expect(rankingCsm({ [SEM_CS]: { onboarding: 4 }, Ana: { implantacao: 1, ongoing: 2 }, Bia: { onboarding: 5 } }))
      .toEqual([
        { nome: "Bia", total: 5, fases: { implantacao: 0, onboarding: 5, ongoing: 0 } },
        { nome: "Ana", total: 3, fases: { implantacao: 1, onboarding: 0, ongoing: 2 } },
      ]);
  });

  it("ordena os rankings e corta em 8", () => {
    const c = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`N${i}`, i + 1]));
    const r = ranking(c);
    expect(r).toHaveLength(8);
    expect(r[0]).toEqual(["N9", 10]);
    const f = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`N${i}`, { ongoing: i + 1 }]));
    expect(rankingCsm(f)).toHaveLength(8);
    expect(ranking(undefined)).toEqual([]);
  });

  it("top 6 estados + resto", () => {
    const t = topEstados({ SP: 10, MG: 8, RJ: 6, PR: 5, SC: 4, RS: 3, BA: 2, PE: 2 });
    expect(t.total).toBe(40);
    expect(t.nEstados).toBe(8);
    expect(t.linhas.map((l) => l.uf)).toEqual(["SP", "MG", "RJ", "PR", "SC", "RS"]);
    expect(t.linhas[0].pct).toBe(25);
    expect(t.resto).toEqual({ n: 2, qtd: 4, pct: 10 });
    expect(topEstados({ SP: 1 }).resto).toBeNull();
    expect(topEstados(undefined)).toEqual({ total: 0, nEstados: 0, linhas: [], resto: null });
  });

  it("mapa vazio", () => {
    expect(resumoMapa(undefined)).toEqual({ total: 0, maiorUf: null, vazio: true, bolhas: [] });
  });

  it("bolhas: UF sem ponto fica de fora; tamanho 20 + round(qtd/maior * 22)", () => {
    const m = resumoMapa({ SP: 10, MG: 4, XX: 1 });
    expect(m.bolhas.map((b) => b.uf)).toEqual(["SP", "MG"]);
    expect(m.bolhas[0].tamanho).toBe(42);
    expect(tamanhoBolha(4, 10)).toBe(29);
  });
});
