import { describe, expect, it } from "vitest";
import { modoDaOrdem, ordemDoPainel, ordemTabelaDoLegado, filtrarItens, ordenarPorAtraso, rotuloSemana, semanasRecentes, textoDias, type ItemContato } from "./dados";

function item(p: Partial<ItemContato>): ItemContato {
  return {
    cliente_id: 1, idcentral: "x", cliente: "X", csm: "Ana", implantador: "", responsaveis: ["Ana"],
    grupo: "onboarding", ultimo_contato: null, ultimo_por: "", ultima_nota: "", ultima_origem: null,
    dias: null, prazo: 10, status: "critico", em_dia: false, ...p,
  };
}

describe("contatos/dados", () => {
  it("ordena Nunca primeiro e depois por dias/prazo", () => {
    const lista = [
      item({ cliente_id: 1, cliente: "B", dias: 5, ultimo_contato: "2026-12-02" }),
      item({ cliente_id: 2, cliente: "A" }),
      item({ cliente_id: 3, cliente: "C", dias: 20, prazo: 30, ultimo_contato: "2026-11-17" }),
      item({ cliente_id: 4, cliente: "D", dias: 12, ultimo_contato: "2026-11-25" }),
    ];
    expect(ordenarPorAtraso(lista).map((i) => i.cliente_id)).toEqual([2, 4, 3, 1]);
  });

  it("filtra por responsável (qualquer carteira), status agrupado e busca sem acento", () => {
    const lista = [
      item({ cliente_id: 1, cliente: "São João", responsaveis: ["Beto", "Ana"], status: "amarelo" }),
      item({ cliente_id: 2, cliente: "Outro", status: "verde" }),
    ];
    expect(filtrarItens(lista, { responsavel: "Beto", grupo: "", status: "", busca: "" })).toHaveLength(1);
    expect(filtrarItens(lista, { responsavel: "", grupo: "", status: "atrasados", busca: "" })).toHaveLength(1);
    expect(filtrarItens(lista, { responsavel: "", grupo: "", status: "", busca: "sao joao" })[0].cliente_id).toBe(1);
  });

  it("textos e semanas", () => {
    expect(textoDias({ dias: null, ultimo_contato: null })).toBe("Nunca");
    expect(textoDias({ dias: 0, ultimo_contato: "2026-12-07" })).toBe("Hoje");
    expect(semanasRecentes("2026-12-07", 3)).toEqual(["2026-12-07", "2026-11-30", "2026-11-23"]);
    expect(rotuloSemana("2026-11-30", "2026-12-07")).toBe("30/11 a 06/12");
  });

  it("ordem compartilhada: o painel lê os dois formatos; a página converte o antigo", () => {
    expect(ordemDoPainel(null)).toBe("urgencia");
    expect(ordemDoPainel("urgencia")).toBe("urgencia");
    expect(ordemDoPainel("urgencia-desc")).toBe("urgencia");
    expect(ordemDoPainel("tempo")).toBe("tempo");
    expect(ordemDoPainel("atraso-desc")).toBe("tempo");
    expect(ordemDoPainel("dias-desc")).toBe("urgencia");
    expect(ordemDoPainel("cliente-asc")).toBe("urgencia");
    expect(ordemTabelaDoLegado("tempo")).toEqual({ campo: "atraso", sentido: "desc" });
    expect(ordemTabelaDoLegado("urgencia")).toEqual({ campo: "urgencia", sentido: "desc" });
    expect(ordemTabelaDoLegado("dias-desc")).toBeNull();
    expect(modoDaOrdem({ campo: "atraso", sentido: "desc" })).toBe("tempo");
    expect(modoDaOrdem({ campo: "dias", sentido: "desc" })).toBeNull();
  });
});
