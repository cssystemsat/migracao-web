import { describe, expect, it } from "vitest";
import {
  calcularTaxa, categoriaMotivo, evolucaoMensal, filtrarRegistros, inferirFaixa, mesesDoPeriodo, NAO_INFORMADO,
  periodoDaFaixa, porMotivo, REGISTRADO_PELA_IMPORTACAO, saidaFutura, SEM_CATEGORIA, TODOS_OS_MESES,
  type BaseMensal, type FiltrosCliente, type RegistroChurn,
} from "./dados";

const HOJE = new Date(2026, 11, 6); // 06/12/2026
const SEM_FILTRO: FiltrosCliente = { busca: "", csm: "", vendedor: "", persona: "" };
const MOTIVOS = ["Falha interna", "Venda de carteira"];

function reg(nome: string, saida: string, extra: Partial<RegistroChurn> = {}): RegistroChurn {
  return {
    id: nome, idcentral: `id-${nome}`, nome, tipo: "Ongoing", persona: "Frotista", data_entrada: "", data_saida: saida,
    data_saida_iso: saida, meses_casa: 12, csm: "Bia", vendedor: "Caio", motivo_cancelamento: "Falha interna",
    motivo_cliente: "", motivo_csm: "", motivo_financeiro: "", motivo_comercial: "", boleto_valor: 100,
    registrado_por: REGISTRADO_PELA_IMPORTACAO, ...extra,
  };
}

function base(meses: [string, number][], corte = "2025-01"): BaseMensal {
  return { meses: meses.map(([mes, b]) => ({ mes, base: b })), sem_entrada: 0, corte, corte_confirmado: false,
    mes_atual: "2026-12" };
}

describe("período", () => {
  it("últimos 3 meses atravessam a virada do ano", () => {
    const jan = new Date(2026, 0, 10);
    expect(mesesDoPeriodo(periodoDaFaixa("last3Months", jan), jan)).toEqual(["2025-11", "2025-12", "2026-01"]);
  });

  it("esse ano, mês atual e todos os anos", () => {
    expect(mesesDoPeriodo(periodoDaFaixa("thisYear", HOJE), HOJE)).toHaveLength(12);
    expect(mesesDoPeriodo(periodoDaFaixa("currentMonth", HOJE), HOJE)).toEqual(["2026-12"]);
    expect(mesesDoPeriodo({ faixa: "", meses: TODOS_OS_MESES(), ano: 2026, todosAnos: true }, HOJE)).toBeNull();
  });

  it("reconhece a faixa a partir da seleção manual", () => {
    expect(inferirFaixa(new Set([10, 11, 12]), 2026, false, HOJE)).toBe("last3Months");
    expect(inferirFaixa(new Set([12]), 2026, false, HOJE)).toBe("currentMonth");
    expect(inferirFaixa(new Set([12]), 2025, false, HOJE)).toBe("");
  });
});

describe("filtros e saída futura", () => {
  it("filtra pelo mês da saída e pelo cliente, ordenando da saída mais recente", () => {
    const lista = [reg("A", "2026-03-01"), reg("B", "2026-05-01"), reg("C", "2025-05-01", { csm: "Rui" })];
    const periodo = periodoDaFaixa("thisYear", HOJE);
    expect(filtrarRegistros(lista, periodo, SEM_FILTRO, HOJE).map((r) => r.nome)).toEqual(["B", "A"]);
    const todos = { ...periodo, todosAnos: true };
    expect(filtrarRegistros(lista, todos, { ...SEM_FILTRO, csm: "Rui" }, HOJE).map((r) => r.nome)).toEqual(["C"]);
  });

  it("saída depois de hoje é cancelamento anunciado", () => {
    expect(saidaFutura(reg("A", "2026-12-07"), HOJE)).toBe(true);
    expect(saidaFutura(reg("A", "2026-12-06"), HOJE)).toBe(false);
  });
});

describe("motivo", () => {
  it("vazio da importação = Não informado; vazio da Ficha = Sem categoria", () => {
    expect(categoriaMotivo(reg("A", "2026-01-01", { motivo_cancelamento: "" }), MOTIVOS)).toBe(NAO_INFORMADO);
    expect(categoriaMotivo(reg("A", "2026-01-01", { motivo_cancelamento: "", registrado_por: "Ana" }), MOTIVOS))
      .toBe(SEM_CATEGORIA);
  });

  it("uma barra por motivo da lista, do maior para o menor, e as extras só se houver", () => {
    const itens = porMotivo([
      reg("A", "2026-01-01", { motivo_cancelamento: "Venda de carteira" }),
      reg("B", "2026-01-01", { motivo_cancelamento: "Venda de carteira" }),
      reg("C", "2026-01-01", { motivo_cancelamento: "" }),
    ], MOTIVOS);
    expect(itens).toEqual([
      { nome: "Venda de carteira", valor: 2 }, { nome: NAO_INFORMADO, valor: 1 }, { nome: "Falha interna", valor: 0 },
    ]);
  });
});

describe("taxa de churn", () => {
  const b = base([["2024-12", 90], ["2025-01", 100], ["2025-02", 110], ["2025-03", 120]]);
  const periodo = { faixa: "" as const, meses: new Set([1, 2]), ano: 2025, todosAnos: false };
  const cancelados = [reg("A", "2025-01-10"), reg("B", "2025-02-10"), reg("C", "2025-02-20")];

  it("cancelados no período ÷ base no início do período, com a média mensal", () => {
    const t = calcularTaxa(cancelados, periodo, SEM_FILTRO, b, HOJE);
    expect(t).toMatchObject({ ok: true, cancelados: 3, base: 100, parcial: false });
    if (t.ok) {
      expect(t.taxa).toBeCloseTo(0.03);
      expect(t.mediaMensal).toBeCloseTo((1 / 100 + 2 / 110) / 2);
    }
  });

  it("período antes do corte e filtro de cliente ficam sem taxa", () => {
    const dezembro = { ...periodo, meses: new Set([12]), ano: 2024 };
    expect(calcularTaxa(cancelados, dezembro, SEM_FILTRO, b, HOJE)).toEqual({ ok: false, motivo: "antes-do-corte" });
    expect(calcularTaxa(cancelados, periodo, { ...SEM_FILTRO, csm: "Bia" }, b, HOJE)).toEqual({ ok: false, motivo: "filtro" });
  });

  it("mês atual marca a taxa como parcial", () => {
    const b2 = base([["2026-11", 400], ["2026-12", 410]]);
    const t = calcularTaxa([reg("A", "2026-12-01")], periodoDaFaixa("currentMonth", HOJE), SEM_FILTRO, b2, HOJE);
    expect(t).toMatchObject({ ok: true, parcial: true, base: 410, mediaMensal: null });
  });

  it("a média mensal deixa o mês atual (parcial) de fora", () => {
    const b2 = base([["2026-10", 400], ["2026-11", 400], ["2026-12", 410]]);
    const doisMeses = { faixa: "" as const, meses: new Set([11, 12]), ano: 2026, todosAnos: false };
    const regs = [reg("A", "2026-11-03"), reg("B", "2026-11-20"), reg("C", "2026-12-01")];
    const t = calcularTaxa(regs, doisMeses, SEM_FILTRO, b2, HOJE);
    expect(t).toMatchObject({ ok: true, cancelados: 3, base: 400, parcial: true });
    if (t.ok) expect(t.mediaMensal).toBeCloseTo(2 / 400);
  });

  it("evolução: período curto ganha os meses anteriores, taxa só a partir do corte", () => {
    const pontos = evolucaoMensal(cancelados, { ...periodo, meses: new Set([2]) }, SEM_FILTRO, b, HOJE);
    expect(pontos.map((p) => p.mes)).toEqual(["2024-12", "2025-01", "2025-02"]);
    expect(pontos[0].taxa).toBeNull();
    expect(pontos[2]).toMatchObject({ cancelamentos: 2, receitaPerdida: 200, rotulo: "Fev/25" });
    expect(pontos[2].taxa).toBeCloseTo((2 / 110) * 100);
  });
});
