import { describe, expect, it } from "vitest";
import { calcularPeriodo, detalheDestravar, envelhecimento, motivoDestravar, oQueTrava, queryPeriodo, textoTtfv, textoVencimento, tiposDeTravamento } from "./dadosDashboardImplantacao";
import { atrasados, clientesDoOnboarding, funil, parados, resumoMotivos, SEM_MOTIVO, tempoNosMarcos } from "./dadosDashboardOnboarding";
import type { ClienteMarcos } from "./marcos";

const HOJE = new Date(2026, 11, 21);

describe("Dashboard de Implantação: dados", () => {
  it("período: mês, trimestre e ano correntes; tudo = sem datas", () => {
    expect(calcularPeriodo("mes", HOJE)).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
    expect(calcularPeriodo("trimestre", new Date(2026, 4, 10))).toEqual({ de: "2026-04-01", ate: "2026-06-30" });
    expect(calcularPeriodo("ano", HOJE)).toEqual({ de: "2026-01-01", ate: "2026-12-31" });
    expect(calcularPeriodo("tudo", HOJE)).toEqual({ de: null, ate: null });
    expect(queryPeriodo({ de: "2026-12-01", ate: null })).toBe("?de=2026-12-01");
    expect(queryPeriodo({ de: null, ate: null })).toBe("");
  });

  it("textos do TTFV e do vencimento", () => {
    expect(textoTtfv({ ok: true, ttfv_meta_dias: 14, ttfv_tempo_medio_dias: null })).toBe("Meta: 14 dias");
    expect(textoTtfv({ ok: true, ttfv_meta_dias: 14, ttfv_tempo_medio_dias: 9, ttfv_pct_dentro_meta: 80 }))
      .toBe("Meta: 14 dias · 80% dentro da meta");
    expect(textoVencimento(-1)).toBe("Vencido há 1 dia");
    expect(textoVencimento(3)).toBe("Vence em 3 dias");
  });

  it("por que trava: só ativos, do maior pro menor, e o excesso numa barra só", () => {
    const cat = (categoria: string, ativos: number) => ({ categoria, responsabilidade: "terceiro", total: 9, ativos });
    expect(tiposDeTravamento([cat("A", 1), cat("Resolvida", 0), cat("Outro", 3)]).map((x) => [x.nome, x.valor]))
      .toEqual([["Outro (Terceiro)", 3], ["A", 1]]);
    const seis = [6, 5, 4, 3, 2, 1].map((n) => cat(`T${n}`, n));
    expect(tiposDeTravamento(seis)).toHaveLength(6);
    const sete = tiposDeTravamento([...seis, cat("T0", 1)]);
    expect(sete).toHaveLength(6);
    expect(sete[5]).toEqual({ nome: "Demais tipos (2)", valor: 2, filtro: {} });
  });

  it("o que trava: impedimento ativo primeiro, senão o objetivo mais atrasado", () => {
    const c = { cliente_id: 1, atrasados: 2, maior_atraso_dias: 9, objetivo_mais_atrasado: "Telemetria", impedimentos: [], dias_impedimento: 0 };
    expect(oQueTrava(c)).toBe("Objetivo atrasado: Telemetria");
    const impedimentos = [{ categoria: "Falta de retorno", responsabilidade: "cliente" }];
    expect(oQueTrava({ ...c, impedimentos, dias_impedimento: 3 })).toBe("Falta de retorno (Cliente) · 3 dias de impedimento");
    expect(oQueTrava({ ...c, impedimentos })).toBe("Falta de retorno (Cliente)");
    // Linha da tela: o que gerou o maior número de dias.
    const imp = (dias: number) => ({ ...c, impedimentos, dias_impedimento: dias, maior_impedimento: { ...impedimentos[0], dias } });
    expect(motivoDestravar(c)).toEqual({ motivo: "Objetivo: Telemetria", dias: 9 });
    expect(motivoDestravar(imp(9))).toEqual({ motivo: "Objetivo: Telemetria", dias: 9 });
    expect(motivoDestravar(imp(10))).toEqual({ motivo: "Impedimento: Falta de retorno", dias: 10 });
    expect(motivoDestravar({ ...imp(0), atrasados: 0, maior_atraso_dias: 0 })).toEqual({ motivo: "Impedimento: Falta de retorno", dias: 0 });
    expect(detalheDestravar(imp(10))).toContain("2 objetivos atrasados, o maior: Telemetria (9 dias)\nImpedimento ativo: Falta de retorno (Cliente)");
  });

  it("envelhecimento: só ativos de Implantação com data, por faixa de dias", () => {
    const clientes: ClienteMarcos[] = [
      { id: 1, data_entrada: "2026-12-11" }, // 10 dias
      { id: 2, data_entrada: "2026-11-01" }, // 50 dias
      { id: 3, data_entrada: "2026-01-01" }, // > 90
      { id: 4, data_entrada: "2026-12-01", implantado: true },
      { id: 5, data_entrada: "2026-12-01", em_churn: true },
      { id: 6, data_entrada: "2026-12-01", tem_implantacao: false },
      { id: 7 },
    ];
    const env = envelhecimento(clientes, HOJE);
    expect(env.total).toBe(3);
    expect(env.semData).toBe(1);
    expect(env.faixas.map((f) => f.qtd)).toEqual([1, 0, 1, 0, 1]);
  });
});

describe("Dashboard de Onboarding: dados", () => {
  const CLIENTES: ClienteMarcos[] = [
    { id: 1, cliente: "A", data_entrada: "2026-11-01", etapa: "marco-1", ultima_acao_data: "2026-12-20",
      motivo_atraso: { marco: "marco-1", motivo: "nao_responde" } },
    { id: 2, cliente: "B", data_entrada: "2026-10-01", etapa: "marco-2", ultima_acao_data: "2026-12-20" },
    // Marco 1 feito, no prazo do Marco 2, mas sem atividade há 20 dias.
    { id: 3, cliente: "C", data_entrada: "2026-12-01", etapa: "marco-2", marcos_concluidos: ["marco-1"],
      marcos_concluidos_em: { "marco-1": "2026-12-05" } },
    { id: 4, cliente: "D", data_entrada: "2026-06-01", etapa: "concluido",
      marcos_concluidos_em: { "marco-1": "2026-06-06", "marco-2": "2026-06-21" } },
    { id: 5, cliente: "Ongoing direto", tem_implantacao: false, fase_entrada: "ongoing" },
    { id: 6, cliente: "Churn", em_churn: true },
  ];
  const lista = clientesDoOnboarding(CLIENTES);

  it("só quem usa marcos e não está em churn", () => {
    expect(lista.map((c) => c.id)).toEqual([1, 2, 3, 4]);
  });

  it("atrasados do maior atraso para o menor, com resumo por motivo", () => {
    const atr = atrasados(lista, HOJE);
    expect(atr.map((a) => [a.c.id, a.dias])).toEqual([[2, 81 - 21], [1, 50 - 7]]);
    // Empate fica na ordem em que apareceram (maior atraso primeiro), como no JS antigo.
    expect(resumoMotivos(atr)).toEqual([[SEM_MOTIVO, 1], ["Não responde", 1]]);
    expect(resumoMotivos([...atr, atr[0]])).toEqual([[SEM_MOTIVO, 2], ["Não responde", 1]]);
  });

  it("parados (sem atividade há mais de 15 dias), do mais parado ao menos", () => {
    expect(parados(lista, HOJE).map((p) => [p.c.id, p.dias])).toEqual([[3, 20]]);
  });

  it("tempo nos marcos: TTV até o Marco 2 e tempo de cada marco desde o anterior", () => {
    const t = tempoNosMarcos(lista, HOJE);
    expect(t.ttv).toEqual({ media: 20, qtd: 1 });
    expect(t.marcos[0]).toEqual({ marco: "marco-1", media: 5, qtd: 2, meta: 7 });
    expect(t.marcos[1]).toEqual({ marco: "marco-2", media: 15, qtd: 1, meta: 14 });
    expect(t.semDados).toBe(false);
    expect(tempoNosMarcos([], HOJE).semDados).toBe(true);
  });

  it("funil conta cada etapa (etapa desconhecida = Marco 1)", () => {
    const f = funil([...lista, { id: 9, etapa: "xyz" }]);
    expect(f).toEqual({ "marco-1": 2, "marco-2": 2, "marco-3": 0, "marco-4": 0, "marco-5": 0, concluido: 1 });
  });
});
