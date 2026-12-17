import { describe, expect, it } from "vitest";
import { agruparPorSetor, filtrarEquipe, formatarAniversario, linkTelefone, linkWhatsapp, rotuloCargoArea, subtituloCliente, type MembroEquipe } from "./dados";

const m = (id: string, nome: string, area: string, extra: Partial<MembroEquipe> = {}): MembroEquipe => ({ id, nome, area, ...extra });

describe("Equipe — regras", () => {
  it("aniversário por extenso e inválido vazio", () => {
    expect(formatarAniversario("07-05")).toBe("5 de julho");
    expect(formatarAniversario("13-01")).toBe("");
    expect(formatarAniversario("")).toBe("");
  });

  it("WhatsApp com DDI 55 quando não vem, e tel só com dígitos", () => {
    expect(linkWhatsapp("(81) 99999-1234")).toBe("https://wa.me/5581999991234");
    expect(linkWhatsapp("+351 912 345 678")).toBe("https://wa.me/351912345678");
    expect(linkWhatsapp("")).toBe("");
    expect(linkTelefone("+55 (81) 9999-1234")).toBe("tel:+558199991234");
  });

  it("cargo · área, ou o aviso quando não tem nenhum", () => {
    expect(rotuloCargoArea({ cargo: "Analista", area: "CS" })).toBe("Analista · CS");
    expect(rotuloCargoArea({ area: "Comercial" })).toBe("Comercial");
    expect(rotuloCargoArea({ area: "" })).toBe("Sem área definida");
  });

  it("busca em nome/setor/cargo e esconde inativos", () => {
    const lista = [m("1", "Ana", "CS", { cargo: "Gerente" }), m("2", "Rui", "Comercial"), m("3", "Zé", "CS", { ativo: false })];
    expect(filtrarEquipe(lista, "").map((u) => u.id)).toEqual(["1", "2"]);
    expect(filtrarEquipe(lista, "comer").map((u) => u.id)).toEqual(["2"]);
    expect(filtrarEquipe(lista, "GERENTE").map((u) => u.id)).toEqual(["1"]);
  });

  it("setores na ordem fixa, outros por nome, Sem setor por último; pessoas A→Z", () => {
    const grupos = agruparPorSetor([
      m("1", "Zuleica", "CS"), m("2", "Bia", ""), m("3", "Ana", "CS"), m("4", "Rui", "Marketing"),
      m("5", "Lia", "Comercial"), m("6", "Téo", "Administrativo"),
    ]);
    expect(grupos.map((g) => g.setor)).toEqual(["CS", "Comercial", "Administrativo", "Marketing", "Sem setor"]);
    expect(grupos[0].membros.map((u) => u.nome)).toEqual(["Ana", "Zuleica"]);
  });

  it("subtítulo do cliente na carteira", () => {
    expect(subtituloCliente({ id: 1, idcentral: "10", cliente: "Acme", estagio: "ongoing", cidade: "Recife", estado: "PE", papeis: ["responsavel", "comercial"] }))
      .toBe("Ongoing · Recife/PE · CS + Comercial");
    expect(subtituloCliente({ id: 1, idcentral: "10", cliente: "Acme", estagio: null, cidade: null, estado: "SP", papeis: ["implantador"] }))
      .toBe("SP · Implantador");
  });
});
