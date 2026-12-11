import { describe, expect, it } from "vitest";
import {
  atalhoDoIntervalo, calcularTaxa, categoriaMotivo, contarPor, evolucaoMensal, filtrarExceto, filtrarRegistros,
  filtroQueTiraTaxa, FILTROS_VAZIOS, periodoDoMes, SEM_VALOR, VISAO_PADRAO,
  calcularKpis, comparacoesDoPeriodo, deslocarDia, faltaNoRegistro, filtrarPorDias, intervaloEfetivo,
  mediaMensalDoPeriodo, pendencias, variacao,
  filtrosAtivos, filtrosDaUrl, filtrosParaUrl, mesesDoPeriodo, NAO_INFORMADO, opcoesContadas, opcoesDeMotivo,
  PERIODO_TUDO, periodoDoAtalho, periodoDoIntervalo, porMotivo, REGISTRADO_PELA_IMPORTACAO, rotuloPeriodo, saidaFutura,
  SEM_MOTIVO, ORDEM_PADRAO, ordenarRegistros, nomeArquivoExcel, detalhesDoRegistro, type BaseMensal, type FiltrosCliente, type Periodo, type RegistroChurn,
} from "./dados";

const HOJE = new Date(2026, 11, 6); // 06/12/2026
const JANEIRO = new Date(2027, 0, 15); // 15/01/2027
const SEM_FILTRO: FiltrosCliente = FILTROS_VAZIOS;
const MOTIVOS = ["Falha interna", "Venda de carteira"];

function reg(nome: string, saida: string, extra: Partial<RegistroChurn> = {}): RegistroChurn {
  return {
    id: nome, idcentral: `id-${nome}`, nome, tipo: "Ongoing", persona: "Frotista", data_entrada: "", data_saida: saida,
    data_saida_iso: saida, meses_casa: 12, csm: "Bia", vendedor: "Caio", motivo_cancelamento: "Falha interna",
    motivo_cliente: "", motivo_csm: "", motivo_financeiro: "", motivo_comercial: "", boleto_valor: 100,
    registrado_por: REGISTRADO_PELA_IMPORTACAO, ...extra,
  };
}

function base(meses: [string, number][], corte = "2025-01", mesAtual = "2026-12"): BaseMensal {
  return { meses: meses.map(([mes, b]) => ({ mes, base: b })), sem_entrada: 0, corte, corte_confirmado: false,
    mes_atual: mesAtual };
}

const intervalo = (de: string, ate: string): Periodo => periodoDoIntervalo(de, ate, HOJE);

describe("período", () => {
  it("últimos 3 meses atravessam a virada do ano", () => {
    const p = periodoDoAtalho("ultimos3", JANEIRO);
    expect(p).toEqual({ atalho: "ultimos3", de: "2026-11", ate: "2027-01" });
    expect(mesesDoPeriodo(p)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });

  it("atalhos: mês atual, 6 e 12 meses, esse ano, ano passado e tudo", () => {
    expect(mesesDoPeriodo(periodoDoAtalho("mesAtual", HOJE))).toEqual(["2026-12"]);
    expect(periodoDoAtalho("ultimos6", HOJE)).toMatchObject({ de: "2026-07", ate: "2026-12" });
    expect(mesesDoPeriodo(periodoDoAtalho("ultimos12", JANEIRO))).toHaveLength(12);
    expect(periodoDoAtalho("ultimos12", JANEIRO)).toMatchObject({ de: "2026-02", ate: "2027-01" });
    expect(periodoDoAtalho("esseAno", HOJE)).toMatchObject({ de: "2026-01", ate: "2026-12" });
    expect(periodoDoAtalho("anoPassado", JANEIRO)).toMatchObject({ de: "2026-01", ate: "2026-12" });
    expect(mesesDoPeriodo(PERIODO_TUDO)).toBeNull();
  });

  it("intervalo escolhido à mão reconhece o atalho, troca de/até invertidos e vira personalizado", () => {
    expect(atalhoDoIntervalo("2026-10", "2026-12", HOJE)).toBe("ultimos3");
    expect(atalhoDoIntervalo("2025-01", "2025-12", HOJE)).toBe("anoPassado");
    expect(periodoDoIntervalo("2026-12", "2026-10", HOJE)).toEqual({ atalho: "ultimos3", de: "2026-10", ate: "2026-12" });
    expect(intervalo("2025-11", "2026-02")).toEqual({ atalho: "personalizado", de: "2025-11", ate: "2026-02" });
    expect(mesesDoPeriodo(intervalo("2025-11", "2026-02"))).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });

  it("rótulo: nome do atalho ou o intervalo por extenso", () => {
    expect(rotuloPeriodo(periodoDoAtalho("ultimos3", HOJE))).toBe("Últimos 3 meses");
    expect(rotuloPeriodo(intervalo("2025-11", "2026-02"))).toBe("nov/2025 – fev/2026");
    expect(rotuloPeriodo(intervalo("2025-03", "2025-03"))).toBe("mar/2025");
  });
});

describe("filtros e saída futura", () => {
  it("filtra pelo mês da saída e pelo cliente, ordenando da saída mais recente", () => {
    const lista = [reg("A", "2026-03-01"), reg("B", "2026-05-01"), reg("C", "2025-05-01", { csm: "Rui" })];
    const ano = periodoDoAtalho("esseAno", HOJE);
    expect(filtrarRegistros(lista, ano, SEM_FILTRO, MOTIVOS).map((r) => r.nome)).toEqual(["B", "A"]);
    expect(filtrarRegistros(lista, PERIODO_TUDO, { ...SEM_FILTRO, csm: "Rui" }, MOTIVOS).map((r) => r.nome))
      .toEqual(["C"]);
  });

  it("filtra por motivo (pela categoria, inclusive Não informado e Sem motivo) e por tipo", () => {
    const lista = [
      reg("A", "2026-03-01"),
      reg("B", "2026-03-02", { motivo_cancelamento: "" }),
      reg("C", "2026-03-03", { motivo_cancelamento: "", registrado_por: "Ana", tipo: "Onboarding" }),
    ];
    const nomes = (f: Partial<FiltrosCliente>) =>
      filtrarRegistros(lista, PERIODO_TUDO, { ...SEM_FILTRO, ...f }, MOTIVOS).map((r) => r.nome);
    expect(nomes({ motivo: "Falha interna" })).toEqual(["A"]);
    expect(nomes({ motivo: NAO_INFORMADO })).toEqual(["B"]);
    expect(nomes({ motivo: SEM_MOTIVO })).toEqual(["C"]);
    expect(nomes({ tipo: "Onboarding" })).toEqual(["C"]);
  });

  it("tempo de casa filtra pela faixa; Sem valor filtra o campo vazio", () => {
    const lista = [
      reg("A", "2026-03-01", { meses_casa: 2 }), reg("B", "2026-03-02", { meses_casa: 30, persona: "" }),
      reg("C", "2026-03-03", { meses_casa: 24 }),
    ];
    const nomes = (f: Partial<FiltrosCliente>) =>
      filtrarRegistros(lista, PERIODO_TUDO, { ...SEM_FILTRO, ...f }, MOTIVOS).map((r) => r.nome);
    expect(nomes({ tempo: "0–3" })).toEqual(["A"]);
    expect(nomes({ tempo: "24+" })).toEqual(["C", "B"]);
    expect(nomes({ persona: SEM_VALOR })).toEqual(["B"]);
    expect(contarPor(lista, "persona")).toContainEqual({ nome: SEM_VALOR, valor: 1 });
  });

  it("filtro cruzado: cada gráfico ignora só o próprio filtro", () => {
    const lista = [reg("A", "2026-03-01"), reg("B", "2026-03-02", { tipo: "Onboarding" }),
      reg("C", "2026-03-03", { csm: "Rui" })];
    const filtros = { ...SEM_FILTRO, tipo: "Ongoing", csm: "Bia" };
    expect(filtrarRegistros(lista, PERIODO_TUDO, filtros, MOTIVOS).map((r) => r.nome)).toEqual(["A"]);
    expect(filtrarExceto(lista, PERIODO_TUDO, filtros, MOTIVOS, "tipo").map((r) => r.nome)).toEqual(["B", "A"]);
    expect(filtrarExceto(lista, PERIODO_TUDO, filtros, MOTIVOS, "csm").map((r) => r.nome)).toEqual(["C", "A"]);
  });

  it("clique num mês: período só daquele mês (o atual vira Mês atual)", () => {
    expect(periodoDoMes("2026-03", HOJE)).toEqual({ atalho: "personalizado", de: "2026-03", ate: "2026-03" });
    expect(periodoDoMes("2026-12", HOJE)).toEqual({ atalho: "mesAtual", de: "2026-12", ate: "2026-12" });
  });

  it("saída depois de hoje é cancelamento anunciado", () => {
    expect(saidaFutura(reg("A", "2026-12-07"), HOJE)).toBe(true);
    expect(saidaFutura(reg("A", "2026-12-06"), HOJE)).toBe(false);
  });

  it("opções contadas: só quem tem cancelamento, mais o selecionado com zero", () => {
    const lista = [reg("A", "2026-01-01"), reg("B", "2026-01-01"), reg("C", "2026-01-01", { csm: "Rui" })];
    expect(opcoesContadas(lista, "csm", "")).toEqual([
      { valor: "Bia", rotulo: "Bia (2)" }, { valor: "Rui", rotulo: "Rui (1)" },
    ]);
    expect(opcoesContadas(lista, "csm", "Zé").map((o) => o.rotulo)).toEqual(["Bia (2)", "Rui (1)", "Zé (0)"]);
    expect(opcoesDeMotivo(lista, MOTIVOS, "").map((o) => o.rotulo)).toEqual(["Falha interna (3)", "Venda de carteira (0)"]);
  });

  it("filtros ativos: só o que difere do padrão", () => {
    expect(filtrosAtivos(periodoDoAtalho("esseAno", HOJE), SEM_FILTRO)).toEqual([]);
    expect(filtrosAtivos(periodoDoAtalho("ultimos3", HOJE), { ...SEM_FILTRO, motivo: "Falha interna", csm: "Bia" }))
      .toEqual([
        { chave: "periodo", rotulo: "Período", valor: "Últimos 3 meses" },
        { chave: "motivo", rotulo: "Motivo", valor: "Falha interna" },
        { chave: "csm", rotulo: "CSM", valor: "Bia" },
      ]);
  });
});

describe("URL", () => {
  it("padrão = sem query; atalho vai pelo nome; personalizado por de/até", () => {
    expect(filtrosParaUrl(periodoDoAtalho("esseAno", HOJE), SEM_FILTRO)).toBe("");
    expect(filtrosParaUrl(periodoDoAtalho("ultimos3", HOJE), SEM_FILTRO)).toBe("?periodo=ultimos3");
    expect(filtrosParaUrl(PERIODO_TUDO, SEM_FILTRO)).toBe("?periodo=tudo");
    expect(filtrosParaUrl(intervalo("2025-11", "2026-02"), SEM_FILTRO)).toBe("?de=2025-11&ate=2026-02");
  });

  it("ida e volta mantém período e filtros (com acento e espaço)", () => {
    const filtros: FiltrosCliente = {
      busca: "Alfa", csm: "Ana Souza", vendedor: "Caio", persona: "Frotista", tipo: "Onboarding", motivo: "Preço",
      tempo: "24+", pendencia: "ficha",
    };
    const visao = { tendencia: "taxa", responsavel: "csm", ordem: { campo: "boleto", sentido: "asc" } } as const;
    for (const periodo of [periodoDoAtalho("ultimos6", HOJE), intervalo("2025-11", "2026-02"), PERIODO_TUDO]) {
      expect(filtrosDaUrl(filtrosParaUrl(periodo, filtros, visao), HOJE)).toEqual({ periodo, filtros, visao });
    }
  });

  it("visão (aba da tendência, Comercial/CSM): padrão fica fora da URL; inválida = padrão", () => {
    const ano = periodoDoAtalho("esseAno", HOJE);
    expect(filtrosParaUrl(ano, SEM_FILTRO, VISAO_PADRAO)).toBe("");
    expect(filtrosParaUrl(ano, SEM_FILTRO, { ...VISAO_PADRAO, tendencia: "receita" })).toBe("?tendencia=receita");
    expect(filtrosParaUrl(ano, SEM_FILTRO, { ...VISAO_PADRAO, ordem: { campo: "boleto", sentido: "desc" } })).toBe("?ordem=boleto-desc");
    expect(filtrosDaUrl("?ordem=xpto-desc", HOJE).visao.ordem).toEqual(ORDEM_PADRAO);
    // Link antigo com o termo anterior cai no termo unificado.
    expect(filtrosDaUrl("?motivo=Sem+categoria", HOJE).filtros.motivo).toBe(SEM_MOTIVO);
    expect(filtrosDaUrl("?tendencia=xpto&responsavel=chefe", HOJE).visao).toEqual(VISAO_PADRAO);
    // Visão não é filtro: não aparece nos filtros ativos.
    expect(filtrosAtivos(ano, SEM_FILTRO)).toEqual([]);
  });

  it("atalho na URL é relativo: recalcula no dia em que abre", () => {
    expect(filtrosDaUrl("?periodo=ultimos3", JANEIRO).periodo).toMatchObject({ de: "2026-11", ate: "2027-01" });
  });

  it("valor inválido cai no padrão", () => {
    const padrao = periodoDoAtalho("esseAno", HOJE);
    expect(filtrosDaUrl("?periodo=xpto", HOJE).periodo).toEqual(padrao);
    expect(filtrosDaUrl("?de=2026-13&ate=abc", HOJE).periodo).toEqual(padrao);
    expect(filtrosDaUrl("?de=2026-02", HOJE).periodo).toMatchObject({ de: "2026-02", ate: "2026-02" });
  });
});

describe("motivo", () => {
  it("vazio da importação = Não informado; vazio da Ficha = Sem motivo", () => {
    expect(categoriaMotivo(reg("A", "2026-01-01", { motivo_cancelamento: "" }), MOTIVOS)).toBe(NAO_INFORMADO);
    expect(categoriaMotivo(reg("A", "2026-01-01", { motivo_cancelamento: "", registrado_por: "Ana" }), MOTIVOS))
      .toBe(SEM_MOTIVO);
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
  const periodo = intervalo("2025-01", "2025-02");
  const cancelados = [reg("A", "2025-01-10"), reg("B", "2025-02-10"), reg("C", "2025-02-20")];

  it("cancelados no período ÷ base no início do período, com a média mensal", () => {
    const t = calcularTaxa(cancelados, periodo, SEM_FILTRO, b);
    expect(t).toMatchObject({ ok: true, cancelados: 3, base: 100, parcial: false });
    if (t.ok) {
      expect(t.taxa).toBeCloseTo(0.03);
      expect(t.mediaMensal).toBeCloseTo((1 / 100 + 2 / 110) / 2);
    }
  });

  it("período antes do corte e filtro de cliente ficam sem taxa", () => {
    expect(calcularTaxa(cancelados, intervalo("2024-12", "2024-12"), SEM_FILTRO, b))
      .toEqual({ ok: false, motivo: "antes-do-corte" });
    expect(calcularTaxa(cancelados, periodo, { ...SEM_FILTRO, csm: "Bia" }, b)).toEqual({ ok: false, motivo: "filtro" });
  });

  it("últimos 12 meses e ano passado respeitam o corte: começando antes, só a contagem", () => {
    const meses: [string, number][] = Array.from({ length: 24 }, (_, i) =>
      [`${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, 100]);
    const jun25 = new Date(2025, 5, 10);
    const b2 = base(meses, "2025-01", "2025-06");
    // jul/2024 – jun/2025 começa antes de jan/2025.
    expect(calcularTaxa([], periodoDoAtalho("ultimos12", jun25), SEM_FILTRO, b2))
      .toEqual({ ok: false, motivo: "antes-do-corte" });
    expect(calcularTaxa([], periodoDoAtalho("anoPassado", jun25), SEM_FILTRO, b2))
      .toEqual({ ok: false, motivo: "antes-do-corte" });
    // Esse ano (jan/2025 em diante) já tem taxa.
    expect(calcularTaxa([], periodoDoAtalho("esseAno", jun25), SEM_FILTRO, b2)).toMatchObject({ ok: true });
  });

  it("tipo tira a taxa; motivo não (é a fatia da taxa total), e as fatias somam a taxa", () => {
    expect(filtroQueTiraTaxa({ ...SEM_FILTRO, tipo: "Ongoing" })).toBe(true);
    expect(filtroQueTiraTaxa({ ...SEM_FILTRO, tempo: "0–3" })).toBe(true);
    expect(filtroQueTiraTaxa({ ...SEM_FILTRO, motivo: "Falha interna" })).toBe(false);
    const lista = [
      reg("A", "2025-01-10"), reg("B", "2025-02-10", { motivo_cancelamento: "Venda de carteira" }), reg("C", "2025-02-20"),
    ];
    const taxaDo = (motivo: string) => {
      const filtros = { ...SEM_FILTRO, motivo };
      const t = calcularTaxa(filtrarRegistros(lista, periodo, filtros, MOTIVOS), periodo, filtros, b);
      return t.ok ? t.taxa : NaN;
    };
    expect(taxaDo("Falha interna")).toBeCloseTo(2 / 100);
    expect(taxaDo("Falha interna") + taxaDo("Venda de carteira")).toBeCloseTo(taxaDo(""));
  });

  it("mês atual marca a taxa como parcial", () => {
    const b2 = base([["2026-11", 400], ["2026-12", 410]]);
    const t = calcularTaxa([reg("A", "2026-12-01")], periodoDoAtalho("mesAtual", HOJE), SEM_FILTRO, b2);
    expect(t).toMatchObject({ ok: true, parcial: true, base: 410, mediaMensal: null });
  });

  it("a média mensal deixa o mês atual (parcial) de fora", () => {
    const b2 = base([["2026-10", 400], ["2026-11", 400], ["2026-12", 410]]);
    const regs = [reg("A", "2026-11-03"), reg("B", "2026-11-20"), reg("C", "2026-12-01")];
    const t = calcularTaxa(regs, intervalo("2026-11", "2026-12"), SEM_FILTRO, b2);
    expect(t).toMatchObject({ ok: true, cancelados: 3, base: 400, parcial: true });
    if (t.ok) expect(t.mediaMensal).toBeCloseTo(2 / 400);
  });

  it("evolução: período curto ganha os meses anteriores, taxa só a partir do corte", () => {
    const pontos = evolucaoMensal(cancelados, intervalo("2025-02", "2025-02"), SEM_FILTRO, b);
    expect(pontos.map((p) => p.mes)).toEqual(["2024-12", "2025-01", "2025-02"]);
    expect(pontos[0].taxa).toBeNull();
    expect(pontos[2]).toMatchObject({ cancelamentos: 2, receitaPerdida: 200, rotulo: "Fev/25" });
    expect(pontos[2].taxa).toBeCloseTo((2 / 110) * 100);
  });
});

describe("pendências de dados", () => {
  const ficha = { registrado_por: "Ana" };
  const lista = [
    reg("A", "2026-03-01", { ...ficha, motivo_cancelamento: "", boleto_valor: null }), // falta os dois
    reg("B", "2026-03-02", { ...ficha, motivo_cancelamento: "Texto livre" }), // fora da lista
    reg("C", "2026-03-03", { ...ficha, boleto_valor: 0 }), // boleto 0 é informado
    reg("D", "2026-03-04", { motivo_cancelamento: "", boleto_valor: null }), // importado
    reg("E", "2026-03-05"), // importado completo
  ];

  it("o que falta: motivo fora da lista ou vazio; boleto só quando null", () => {
    expect(faltaNoRegistro(lista[0], MOTIVOS)).toEqual(["motivo", "boleto"]);
    expect(faltaNoRegistro(lista[1], MOTIVOS)).toEqual(["motivo"]);
    expect(faltaNoRegistro(lista[2], MOTIVOS)).toEqual([]);
  });

  it("o aviso conta só os da Ficha; os antigos da planilha ficam à parte", () => {
    expect(pendencias(lista, MOTIVOS)).toEqual({
      fichaSemMotivo: 2, fichaSemBoleto: 1, ficha: 2, planilha: 1, planilhaSemMotivo: 1, planilhaSemBoleto: 1,
    });
  });

  it("filtro de pendência: Ficha (motivo, boleto, qualquer) e antigos da planilha; tira a taxa", () => {
    const nomes = (pendencia: string) =>
      filtrarRegistros(lista, PERIODO_TUDO, { ...SEM_FILTRO, pendencia }, MOTIVOS).map((r) => r.nome).sort();
    expect(nomes("ficha")).toEqual(["A", "B"]);
    expect(nomes("ficha-motivo")).toEqual(["A", "B"]);
    expect(nomes("ficha-boleto")).toEqual(["A"]);
    expect(nomes("planilha")).toEqual(["D"]);
    expect(filtroQueTiraTaxa({ ...SEM_FILTRO, pendencia: "ficha" })).toBe(true);
    expect(filtrosAtivos(periodoDoAtalho("esseAno", HOJE), { ...SEM_FILTRO, pendencia: "planilha" }))
      .toEqual([{ chave: "pendencia", rotulo: "Pendência", valor: "sem motivo ou boleto (antigos da planilha)" }]);
  });

  it("KPIs contam os sem boleto (somam 0)", () => {
    expect(calcularKpis(lista)).toMatchObject({ semBoleto: 2, totalBoletos: 200 });
  });
});

describe("comparação dos KPIs", () => {
  it("período efetivo vai até hoje; Tudo e período futuro não têm", () => {
    expect(intervaloEfetivo(periodoDoAtalho("esseAno", HOJE), HOJE)).toEqual({ ini: "2026-01-01", fim: "2026-12-06" });
    expect(intervaloEfetivo(intervalo("2025-03", "2025-04"), HOJE)).toEqual({ ini: "2025-03-01", fim: "2025-04-30" });
    expect(intervaloEfetivo(PERIODO_TUDO, HOJE)).toBeNull();
    expect(intervaloEfetivo(intervalo("2027-02", "2027-03"), HOJE)).toBeNull();
  });

  it("deslocar dia: dia que não existe vira o último; fim de mês continua fim de mês", () => {
    expect(deslocarDia("2026-03-31", -1)).toBe("2026-02-28");
    expect(deslocarDia("2026-11-30", -3)).toBe("2026-08-31");
    expect(deslocarDia("2026-12-06", -12)).toBe("2025-12-06");
    expect(deslocarDia("2026-01-15", -3)).toBe("2025-10-15");
  });

  it("Esse ano: uma comparação só (o ano anterior até o mesmo dia)", () => {
    const c = comparacoesDoPeriodo(periodoDoAtalho("esseAno", HOJE), HOJE);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({
      tipo: "anterior", intervalo: { ini: "2025-01-01", fim: "2025-12-06" },
      periodoMeses: { de: "2025-01", ate: "2025-12" }, rotulo: "01/01–06/12/25",
    });
  });

  it("Últimos 3 meses em janeiro: anterior e ano anterior, atravessando a virada", () => {
    const c = comparacoesDoPeriodo(periodoDoAtalho("ultimos3", JANEIRO), JANEIRO);
    expect(c.map((x) => x.intervalo)).toEqual([
      { ini: "2026-08-01", fim: "2026-10-15" }, { ini: "2025-11-01", fim: "2026-01-15" },
    ]);
    expect(c.map((x) => x.periodoMeses)).toMatchObject([{ de: "2026-08", ate: "2026-10" }, { de: "2025-11", ate: "2026-01" }]);
  });

  it("mês fechado compara com o mês anterior e o do ano anterior, por mês inteiro", () => {
    const c = comparacoesDoPeriodo(intervalo("2026-03", "2026-03"), HOJE);
    expect(c.map((x) => x.rotulo)).toEqual(["fev/26", "mar/25"]);
    expect(comparacoesDoPeriodo(PERIODO_TUDO, HOJE)).toEqual([]);
  });

  it("o corte no dia tira do período anterior a saída depois do mesmo dia", () => {
    const lista = [reg("A", "2025-12-06"), reg("B", "2025-12-07")];
    const [c] = comparacoesDoPeriodo(periodoDoAtalho("esseAno", HOJE), HOJE);
    expect(filtrarPorDias(lista, c.intervalo, SEM_FILTRO, MOTIVOS).map((r) => r.nome)).toEqual(["A"]);
  });

  it("variação: piora, melhora, neutro, igual e anterior zero sem %", () => {
    expect(variacao(14, 11, "ruim")).toMatchObject({ diferenca: 3, sentido: "piora" });
    expect(variacao(14, 11, "ruim").percentual).toBeCloseTo(3 / 11);
    expect(variacao(8, 10, "ruim")).toMatchObject({ diferenca: -2, sentido: "melhora", percentual: -0.2 });
    expect(variacao(30, 27, "neutro")).toMatchObject({ sentido: "neutro" });
    expect(variacao(5, 5, "ruim")).toMatchObject({ sentido: "igual", diferenca: 0 });
    expect(variacao(3, 0, "ruim")).toMatchObject({ percentual: null, sentido: "piora" });
  });

  describe("média mensal da taxa (mesma calcularTaxa)", () => {
    const b = base([["2024-12", 90], ["2025-01", 100], ["2025-02", 110], ["2025-03", 120]], "2025-01", "2025-03");
    const cancelados = [reg("A", "2025-01-10"), reg("B", "2025-02-10"), reg("C", "2025-02-20")];
    const hoje = new Date(2025, 2, 10);

    it("período fechado: igual à média de calcularTaxa (a fórmula não muda)", () => {
      const p = intervalo("2025-01", "2025-02");
      const t = calcularTaxa(cancelados, p, SEM_FILTRO, b);
      const m = mediaMensalDoPeriodo(cancelados, p, SEM_FILTRO, MOTIVOS, b, hoje);
      expect(t.ok && m.media).toBeCloseTo(t.ok ? t.mediaMensal! : NaN);
    });

    it("Mês atual não tem mês fechado: sem média, então sem comparação", () => {
      expect(mediaMensalDoPeriodo(cancelados, intervalo("2025-03", "2025-03"), SEM_FILTRO, MOTIVOS, b, hoje))
        .toEqual({ media: null, motivo: "sem-mes-fechado" });
    });

    it("antes do corte e com filtro que tira a taxa: sem média", () => {
      expect(mediaMensalDoPeriodo(cancelados, intervalo("2024-12", "2024-12"), SEM_FILTRO, MOTIVOS, b, hoje))
        .toEqual({ media: null, motivo: "antes-do-corte" });
      expect(mediaMensalDoPeriodo(cancelados, intervalo("2025-01", "2025-02"), { ...SEM_FILTRO, csm: "Bia" }, MOTIVOS, b, hoje))
        .toEqual({ media: null, motivo: "filtro" });
    });
  });
});

describe("tabela de cancelamentos", () => {
  const lista = [
    reg("Beta", "2026-02-01", { boleto_valor: null, csm: "" }),
    reg("Álvaro", "2026-03-01", { boleto_valor: 50, csm: "Zé" }),
    reg("Caio", "2026-01-01", { boleto_valor: 0, csm: "ana" }),
  ];
  const nomesEm = (campo: "cliente" | "boleto" | "csm" | "saida", sentido: "asc" | "desc") =>
    ordenarRegistros(lista, { campo, sentido }, MOTIVOS).map((r) => r.nome);

  it("ordena sem acento e deixa vazio no fim nos dois sentidos", () => {
    expect(nomesEm("cliente", "asc")).toEqual(["Álvaro", "Beta", "Caio"]);
    expect(nomesEm("boleto", "desc")).toEqual(["Álvaro", "Caio", "Beta"]);
    expect(nomesEm("boleto", "asc")).toEqual(["Caio", "Álvaro", "Beta"]);
    expect(nomesEm("csm", "desc")).toEqual(["Álvaro", "Caio", "Beta"]);
    expect(nomesEm("saida", "desc")).toEqual(["Álvaro", "Beta", "Caio"]);
  });

  it("nome do Excel leva o período e _filtrado", () => {
    expect(nomeArquivoExcel(PERIODO_TUDO, false)).toBe("churns_tudo.xlsx");
    expect(nomeArquivoExcel(intervalo("2026-03", "2026-03"), false)).toBe("churns_2026-03.xlsx");
    expect(nomeArquivoExcel(intervalo("2026-01", "2026-06"), true)).toBe("churns_2026-01_a_2026-06_filtrado.xlsx");
  });

  it("detalhes só com os textos preenchidos", () => {
    const r = reg("X", "2026-01-01", { motivo_detalhe: " troca ", motivo_cliente: "", motivo_csm: "  ", motivo_financeiro: "atraso" });
    expect(detalhesDoRegistro(r)).toEqual([
      { rotulo: "Detalhe do motivo", texto: "troca" },
      { rotulo: "Motivo Financeiro", texto: "atraso" },
    ]);
  });
});
