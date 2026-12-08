import { describe, expect, it } from "vitest";
import { dataParaTempo, formatarPct, prepararSerieUrs, rotuloPeriodoUrs, tempoParaDataCurta } from "./dados";

const ponto = (data: string, medido_em = data) =>
  ({ data, total: 100, atualizadas: 70, sem_comunicacao: 30, pct_desatualizadas: 12.5, medido_em });

describe("prepararSerieUrs", () => {
  it("faixa sem comunicação e marca só medições reais", () => {
    const [a, b] = prepararSerieUrs([ponto("2026-12-01", "2026-11-20"), ponto("2026-12-05")]);
    expect(a.faixa).toEqual([70, 100]);
    expect(a.medicao).toBe(false);
    expect(b.medicao).toBe(true);
    expect(b.t).toBe(dataParaTempo("2026-12-05"));
  });

  it("faixa ordenada mesmo com mais atualizadas que o total", () => {
    const [p] = prepararSerieUrs([{ ...ponto("2026-12-01"), atualizadas: 120 }]);
    expect(p.faixa).toEqual([100, 120]);
  });
});

describe("formatação", () => {
  it("datas em UTC, sem deslocar o dia", () => {
    expect(tempoParaDataCurta(dataParaTempo("2026-01-01"))).toBe("01/01");
  });
  it("percentual e período", () => {
    expect(formatarPct(null)).toBe("—");
    expect(formatarPct(20.345)).toBe("20,35%");
    expect(rotuloPeriodoUrs("tudo")).toBe("Todo o histórico");
    expect(rotuloPeriodoUrs(30)).toBe("Últimos 30 dias");
  });
});
