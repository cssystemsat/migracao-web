import { describe, expect, it } from "vitest";
import { colunaDe, diasTexto, fase, filtrar, FILTROS_VAZIOS, ordenarColuna, prazoVencido } from "./dados";
import { flag } from "./fabricaTeste";

describe("dados do quadro de Flags", () => {
  it("filtra por busca (sem acento, nome ou IdCentral), fase, responsável, flag, persona e acompanho", () => {
    const lista = [
      flag({ id: 1 }, { nome: "São João" }),
      flag({ id: 2, flag: "Red Flag", responsavel_nome: "Caio", acompanhantes: [{ id: "u7", nome: "Eu" }] }, { idcentral: "777", estagio: "", csm: "Ana", persona: "Dono" }),
    ];
    const ids = (f: Partial<typeof FILTROS_VAZIOS>) => filtrar(lista, { ...FILTROS_VAZIOS, ...f }, "u7").map((x) => x.id);
    expect(ids({ busca: "sao" })).toEqual([1]);
    expect(ids({ busca: "777" })).toEqual([2]);
    expect(ids({ fase: "onboarding" })).toEqual([2]); // estágio vazio conta como onboarding
    expect(ids({ responsavel: "Bia" })).toEqual([1]);
    expect(ids({ responsavel: "Caio" })).toEqual([2]);
    expect(ids({ responsavel: "Ana" })).toEqual([]); // CS de cliente em implantação só apoia
    expect(ids({ flag: "Red Flag" })).toEqual([2]);
    expect(ids({ persona: "Gestor" })).toEqual([1]);
    expect(ids({ acompanho: true })).toEqual([2]);
    expect(ids({})).toEqual([1, 2]);
  });

  it("coluna: status do quadro, reserva para status antigo aberto, Resolvida para encerrada", () => {
    expect(colunaDe(flag({ status: "plano" }))).toBe("plano");
    expect(colunaDe(flag({ status: "escalonar" }))).toBe("tratativa");
    expect(colunaDe(flag({ status: "escalonar", aberta: false }))).toBe("resolvida");
  });

  it("ordena: mais dias em flag (empate: dias no status); Resolvida pela mais recente", () => {
    const abertas = [flag({ id: 1, dias_em_flag: 3 }), flag({ id: 2, dias_em_flag: 9 }), flag({ id: 3, dias_em_flag: 9, dias_no_status: 5 })];
    expect(ordenarColuna("nova", abertas).map((f) => f.id)).toEqual([3, 2, 1]);
    const enc = [flag({ id: 1, encerrada_em: "2026-12-01T10:00:00+00:00" }), flag({ id: 2, encerrada_em: "2026-12-10T10:00:00+00:00" })];
    expect(ordenarColuna("resolvida", enc).map((f) => f.id)).toEqual([2, 1]);
  });

  it("textos e prazo", () => {
    expect(diasTexto(flag())).toBe("5d");
    expect(diasTexto(flag({ data_aproximada: true }))).toBe("~5d");
    expect(fase("ongoing")).toBe("ongoing");
    expect(prazoVencido("2026-12-01", "2026-12-16")).toBe(true);
    expect(prazoVencido("2026-12-16", "2026-12-16")).toBe(false);
  });
});
