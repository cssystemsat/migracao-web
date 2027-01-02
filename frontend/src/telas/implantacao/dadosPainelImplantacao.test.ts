import { describe, expect, it } from "vitest";
import {
  agrupar, avisosDoGrupo, blocosDaBarra, descricaoBarra, faixaDoPeriodo, FILTRO_SEM_IMPLANTADOR, FILTRO_VAZIO, fimDoDia,
  opcoesImplantador, oQueResolver, naMetaDoMes, ordenarRanking, rascunhoDaAcao, textoPrazo, textoResumo, pontosDaSerie, subCliente, textoAjuste, textoDiasCliente, textoMeta, textoMovimento,
} from "./dadosPainelImplantacao";
import { acao, clienteHoje, resultados, travado } from "./exemplosPainel";

const LARGURA_DIA = 82 / 91; // % da barra por dia
const motivo = (situacao: "vencido" | "sem_valor" | "no_ritmo", dias: number) =>
  clienteHoje({ situacao, motivo: { objetivo: "Telemetria", prazo: "2027-01-10", dias } });

describe("barra de dias", () => {
  it("largura = fim - início + 1, e um trecho começa onde o outro termina", () => {
    const { blocos, corte, fim } = blocosDaBarra([["sem_valor", 0, 9], ["com_valor", 10, 10], ["travado", 11, 20]], 20);
    expect(blocos.map((b) => b.largura / LARGURA_DIA)).toEqual([10, 1, 10].map((n) => expect.closeTo(n, 6)));
    expect(blocos[1].esquerda).toBeCloseTo(blocos[0].esquerda + blocos[0].largura, 6);
    expect(blocos[2].esquerda).toBeCloseTo(blocos[1].esquerda + blocos[1].largura, 6);
    expect(corte).toBeNull();
    expect(fim).toBeCloseTo(fimDoDia(20), 6);
  });

  it("no dia da entrada já tem 1 dia de largura", () => {
    expect(blocosDaBarra([["sem_valor", 0, 0]], 0).blocos[0].largura).toBeCloseTo(LARGURA_DIA, 6);
  });

  it("90 dias ocupa a escala inteira, sem corte; 91 já corta", () => {
    const noventa = blocosDaBarra([["com_valor", 0, 90]], 90);
    expect(noventa.corte).toBeNull();
    expect(noventa.blocos[0].largura).toBeCloseTo(82, 6);
    expect(blocosDaBarra([["com_valor", 0, 91]], 91).corte?.estado).toBe("com_valor");
  });

  it("acima de 90, trecho posterior some e o bloco curto leva o último estado", () => {
    const { blocos, corte } = blocosDaBarra([["sem_valor", 0, 40], ["com_valor", 41, 120], ["travado", 121, 148]], 148);
    expect(blocos.map((b) => b.estado)).toEqual(["sem_valor", "com_valor"]);
    expect(blocos[1].esquerda + blocos[1].largura).toBeCloseTo(82, 6);
    expect(corte?.estado).toBe("travado");
    expect(corte!.esquerda).toBeGreaterThan(82);
  });
});

describe("o que resolver", () => {
  it("os quatro sentidos de motivo.dias", () => {
    expect(oQueResolver(travado({}, 41))).toEqual({ titulo: "Dependência do suporte", sub: "Systemsat, parado há 41 dias" });
    expect(oQueResolver(motivo("vencido", 1))).toEqual({ titulo: "Telemetria", sub: "Venceu há 1 dia" });
    expect(oQueResolver(motivo("sem_valor", 10))).toEqual({ titulo: "Nenhum objetivo concluído", sub: "10 dias além da meta" });
    expect(oQueResolver(motivo("no_ritmo", 8))).toEqual({ titulo: "Telemetria", sub: "Vence em 8 dias" });
    expect(oQueResolver(motivo("no_ritmo", 0)).sub).toBe("Vence hoje");
  });

  it("impedimento sem data de início", () => {
    expect(oQueResolver(travado({}, null)).sub).toBe("Systemsat, sem data de início");
  });

  it("no ritmo sem prazo e sem objetivo", () => {
    expect(oQueResolver(clienteHoje()).sub).toBe("Objetivos abertos sem prazo");
    expect(oQueResolver(clienteHoje({ objetivos_feitos: 3 })).sub).toBe("Todos os objetivos concluídos");
    expect(oQueResolver(clienteHoje({ objetivos_total: 0, objetivos_feitos: 0 }))).toEqual({ titulo: "Nenhum objetivo cadastrado", sub: "" });
  });

  it("linha do nome e texto alternativo", () => {
    expect(subCliente(clienteHoje())).toBe("Ana · 1 de 3 objetivos");
    expect(subCliente(clienteHoje({ implantador: "", objetivos_total: 1 }))).toBe("Sem implantador · 1 de 1 objetivo");
    expect(subCliente(travado({ objetivos_total: 0 }))).toBe("Ana · Nenhum objetivo cadastrado");
    expect(textoDiasCliente(clienteHoje({ dias: null }))).toBe("Sem data de entrada");
    expect(descricaoBarra(travado({ dias: 148 }, 41)))
      .toBe("148 dias em implantação. Dependência do suporte, Systemsat, parado há 41 dias");
  });
});

describe("filtros, avisos e ordem", () => {
  it("mais dias primeiro; no ritmo, prazo mais próximo; sem dias vai ao fim", () => {
    const grupos = agrupar([
      travado({ id: 1 }, 3), travado({ id: 2 }, null), travado({ id: 3 }, 40),
      clienteHoje({ id: 4 }), { ...motivo("no_ritmo", 9), id: 5 }, { ...motivo("no_ritmo", 0), id: 6 },
    ], FILTRO_VAZIO);
    expect(grupos.map((g) => g.visiveis.map((c) => c.id))).toEqual([[3, 1, 2], [], [], [6, 5, 4]]);
  });

  it("números seguem o implantador, não a situação clicada", () => {
    const lista = [travado({ id: 1 }), travado({ id: 2, implantador: "" }), clienteHoje({ id: 3, implantador: "" })];
    const grupos = agrupar(lista, { implantador: FILTRO_SEM_IMPLANTADOR, situacao: "travado", aviso: null });
    expect(grupos.map((g) => g.todos.length)).toEqual([1, 0, 0, 1]);
    expect(grupos.map((g) => g.visiveis.length)).toEqual([1, 0, 0, 0]);
    expect(opcoesImplantador(lista).map((o) => o.rotulo)).toEqual(["Ana", "Sem implantador"]);
    expect(opcoesImplantador([travado()]).map((o) => o.rotulo)).toEqual(["Ana"]);
  });

  it("avisos contam e filtram o cadastro incompleto", () => {
    const lista = [clienteHoje({ id: 1, dias: null }), clienteHoje({ id: 2, objetivos_total: 0 }), clienteHoje({ id: 3, implantador: "" }), clienteHoje({ id: 4 })];
    expect(avisosDoGrupo(lista).map((a) => [a.id, a.qtd])).toEqual([["sem_entrada", 1], ["sem_objetivo", 1], ["sem_implantador", 1]]);
    expect(agrupar(lista, { implantador: "", situacao: "no_ritmo", aviso: "sem_objetivo" })[3].visiveis.map((c) => c.id)).toEqual([2]);
  });
});

describe("resultados", () => {
  it("mês sem dado continua null e diz sem clientes", () => {
    const pontos = pontosDaSerie(resultados().primeiro_valor.serie);
    expect(pontos[4]).toMatchObject({ media_dias: null, rotulo: "jun", detalhe: "jun de 2026: sem clientes" });
    expect(pontos[0].detalhe).toBe("fev de 2026: 20 dias, 0 de 1 cliente na meta");
  });

  it("faixa marca os meses que o período alcança", () => {
    const pontos = pontosDaSerie(resultados().primeiro_valor.serie);
    expect(faixaDoPeriodo(pontos, "2026-10-05", "2027-01-02")).toEqual({ de: "out", ate: "jan" });
    expect(faixaDoPeriodo(pontos, "2026-01-03", "2027-01-02")).toEqual({ de: "fev", ate: "jan" });
  });

  it("meta, ajuste em massa e ranking", () => {
    expect(textoMeta(14, 14)).toBe("Dentro da meta de 14");
    expect(textoMeta(17, 14)).toBe("3 dias acima da meta de 14");
    expect(textoMovimento(1, 1)).toBe("1 entrou e 1 concluiu nos últimos 90 dias");
    expect(textoMovimento(17, 0)).toBe("17 entraram e 0 concluíram nos últimos 90 dias");
    expect(textoAjuste(1)).toBe("1 implantação sem data real ficou fora");
    expect(textoAjuste(84)).toBe("84 implantações sem data real ficaram fora");
    const r = resultados().ranking_objetivos;
    expect(ordenarRanking(r, "usados").map((o) => o.nome)).toEqual(["Telemetria", "Relatórios", "Bloqueio"]);
    expect(ordenarRanking(r, "demorados").map((o) => o.nome)).toEqual(["Relatórios", "Telemetria"]);
    expect(ordenarRanking(r, "atrasados").map((o) => o.nome)).toEqual(["Telemetria"]);
    expect(ordenarRanking(r, "menos_concluidos").map((o) => o.nome)).toEqual(["Bloqueio", "Relatórios", "Telemetria"]);
  });

  it("na meta embaixo do mês, vazio sem clientes", () => {
    const pontos = pontosDaSerie(resultados().primeiro_valor.serie);
    expect([pontos[0], pontos[1], pontos[4]].map((p) => naMetaDoMes(p)[0])).toEqual(["0 de 1", "2 de 3", ""]);
  });
});

describe("próxima ação", () => {
  it("resumo conta quem precisa de ação e quem não tem tarefa nem texto", () => {
    const tarefa = { id: 1, titulo: "x", responsavel: "Ana", prazo: "2027-01-02" };
    const lista = [travado(), travado({ proxima_acao: acao({ texto: "Ligar" }) }), travado({ proxima_acao: acao({ tarefa }) }), clienteHoje()];
    expect(textoResumo(lista)).toBe("3 de 4 clientes precisam de ação, 1 sem próxima ação definida");
    expect(textoResumo([travado()])).toBe("1 de 1 cliente precisa de ação, 1 sem próxima ação definida");
    expect(textoResumo([clienteHoje()])).toBe("0 de 1 cliente precisam de ação");
  });

  it("prazo", () => {
    const t = (p: string) => textoPrazo(p, "2027-01-02");
    expect([t("2027-01-01"), t("2026-12-28")].map((x) => [x.texto, x.vencido])).toEqual([["venceu ontem", true], ["venceu há 5 dias", true]]);
    expect([t("2027-01-02"), t("2027-01-03"), t("2027-01-05")].map((x) => [x.texto, x.vencido])).toEqual([["hoje", false], ["amanhã", false], ["05/01", false]]);
  });

  it("texto maior que o título vai inteiro para a descrição", () => {
    expect(rascunhoDaAcao("Ligar")).toEqual({ titulo: "Ligar" });
    const r = rascunhoDaAcao("a".repeat(300));
    expect([r.titulo.length, r.descricao?.length]).toEqual([200, 300]);
  });
});
