import { describe, expect, it } from "vitest";
import {
  agruparPorCliente, categoria, filtrar, filtrarNuncaAvaliaram, linhaResponsavel, maisAvaliam, menoresMedias, metricas, opcoesResponsavel,
  responsavel, rotuloMes, textoAnterior, variacao, type Avaliacao,
} from "./dados";

const cli = (extra: Partial<NonNullable<Avaliacao["cliente"]>> = {}) => ({
  nome: "Acme", idcentral: "10", csm: "Bia", implantador: "Caio", tem_implantacao: true, implantado: true, ...extra,
});
const av = (extra: Partial<Avaliacao> = {}): Avaliacao => ({
  wootric_id: 1, score: 10, texto: "", email: "", idcentral: "10", criado_em: null, cliente: cli(), anterior: null, ...extra,
});

describe("dados NPS", () => {
  it("categoriza pela nota", () => {
    expect([0, 5, 6, 8, 9, 10].map(categoria)).toEqual(
      ["detratores", "detratores", "passivos", "passivos", "promotores", "promotores"]);
  });

  it("responsável: implantador em implantação, CS depois", () => {
    expect(responsavel(cli({ implantado: false }))).toBe("Caio");
    expect(responsavel(cli({ implantado: false, implantador: "" }))).toBe("Sem implantador");
    expect(responsavel(cli({ implantado: false, estagio: "ongoing" }))).toBe("Bia");
    expect(responsavel(cli())).toBe("Bia");
    expect(responsavel(cli({ tem_implantacao: false, implantado: false }))).toBe("Bia");
    expect(responsavel(null)).toBe("");
  });

  it("linha do responsável: sem implantador não leva rótulo", () => {
    expect(linhaResponsavel("Caio", true)).toBe("Implantador: Caio");
    expect(linhaResponsavel("Bia", false)).toBe("CSM: Bia");
    expect(linhaResponsavel("Sem implantador", true)).toBe("Sem implantador");
  });

  it("filtra por responsável e busca sem acento", () => {
    const lista = [av({ texto: "Ótimo atendimento" }), av({ wootric_id: 2, cliente: cli({ csm: "Ana" }) })];
    expect(filtrar(lista, "Ana", "")).toHaveLength(1);
    expect(filtrar(lista, "", "otimo")).toHaveLength(1);
    expect(filtrar(lista, "", "")).toHaveLength(2);
  });

  it("recalcula métricas", () => {
    const m = metricas([av({ score: 10 }), av({ score: 10 }), av({ score: 3 }), av({ score: 7 })]);
    expect(m).toMatchObject({ total: 4, promotores: 2, detratores: 1, passivos: 1, nps: 25, pct_promotores: 50 });
    expect(metricas([]).nps).toBeNull();
  });

  it("variação: boa, ruim, neutra e zero", () => {
    expect(variacao(5, "", true)).toEqual({ texto: "↗ +5", classe: "nps-variacao-boa" });
    expect(variacao(2.25, " p.p.", false)).toEqual({ texto: "↗ +2,3 p.p.", classe: "nps-variacao-ruim" });
    expect(variacao(-1, " p.p.", null)?.classe).toBe("nps-variacao-neutra");
    expect(variacao(0.01, "", true)).toEqual({ texto: "= 0", classe: "nps-variacao-neutra" });
    expect(variacao(null, "", true)).toBeNull();
  });

  it("texto da avaliação anterior", () => {
    expect(textoAnterior(av())).toBeNull();
    expect(textoAnterior(av({ email: "a@b" }))).toBe("Primeira avaliação identificada para este usuário.");
    expect(textoAnterior(av({ email: "a@b", score: 9, anterior: { score: 8, criado_em: "2026-01-05T12:00:00+00:00" } })))
      .toBe("Avaliação anterior deste usuário: 8/10 em 05/01/2026 (+1 ponto).");
  });

  it("opções de responsável sem repetir, em ordem", () => {
    expect(opcoesResponsavel([av(), av({ cliente: null })], ["Ana", "Bia"])).toEqual(["Ana", "Bia"]);
  });

  it("agrupa por cliente e ordena os rankings", () => {
    const grupos = agruparPorCliente([
      av({ score: 10 }), av({ wootric_id: 2, score: 4 }),
      av({ wootric_id: 3, score: 9, cliente: cli({ nome: "Beta", idcentral: "20" }) }),
      av({ wootric_id: 4, score: 2, idcentral: "999", cliente: null }),
    ]);
    expect(grupos).toHaveLength(3);
    const acme = grupos.find((g) => g.nome === "Acme")!;
    expect([acme.qtd, acme.media, acme.nps]).toEqual([2, 7, 0]);
    expect(maisAvaliam(grupos)[0].nome).toBe("Acme");
    expect(menoresMedias(grupos).map((g) => g.nome)).toEqual(["Cliente não identificado", "Acme", "Beta"]);
    expect(grupos.find((g) => g.codigo === "999")!.idcentral).toBeNull();
  });

  it("filtra quem nunca avaliou e formata o mês", () => {
    const lista = [
      { nome: "São Paulo", idcentral: "1", codigo: "100", responsavel: "Bia", em_implantacao: false, estagio: "ongoing" },
      { nome: "Rio", idcentral: "2", codigo: "200", responsavel: "Ana", em_implantacao: true, estagio: "onboarding" },
    ];
    expect(filtrarNuncaAvaliaram(lista, "Ana", "")).toHaveLength(1);
    expect(filtrarNuncaAvaliaram(lista, "", "sao")).toHaveLength(1);
    expect(rotuloMes("2026-02")).toBe("fev de 26");
  });
});
