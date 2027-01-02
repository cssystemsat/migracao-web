import { describe, expect, it } from "vitest";
import {
  boletoNumero, boletoTexto, dataBr, etapaExibida, FILTRO_SEM_CSM, FILTRO_SEM_VENDEDOR, filtrarClientes,
  FILTROS_VAZIOS, responsavelExibido, rotuloEtapa, type ClienteCrm,
} from "./dados";

const cli = (c: Partial<ClienteCrm>): ClienteCrm => ({ id: 1, tem_implantacao: false, ...c });

describe("fase e responsável exibidos", () => {
  it("implantação em andamento sobrepõe Onboarding e mostra o implantador", () => {
    const c = cli({ tem_implantacao: true, implantado: false, estagio: "onboarding", csm: "Ana", implantador: "Caio" });
    expect(etapaExibida(c)).toBe("implantacao");
    expect(rotuloEtapa(c)).toBe("Implantação");
    expect(responsavelExibido(c)).toBe("Caio");
  });

  it("sem implantador durante a implantação fica 'Sem implantador', nunca o CS", () => {
    expect(responsavelExibido(cli({ tem_implantacao: true, csm: "Ana" }))).toBe("Sem implantador");
  });

  it("ligar e desligar 'Implantado' troca o responsável; Ongoing nunca está em implantação", () => {
    const c = cli({ tem_implantacao: true, implantado: false, csm: "Ana", implantador: "Caio" });
    expect(responsavelExibido(c)).toBe("Caio");
    expect(responsavelExibido({ ...c, implantado: true })).toBe("Ana");
    expect(responsavelExibido({ ...c, estagio: "ongoing" })).toBe("Ana");
    expect(etapaExibida({ ...c, estagio: "ongoing" })).toBe("ongoing");
  });

  it("implantado segue a fase do banco; 'implantacao' antigo vira Onboarding", () => {
    expect(etapaExibida(cli({ tem_implantacao: true, implantado: true, estagio: "ongoing" }))).toBe("ongoing");
    expect(etapaExibida(cli({ estagio: "implantacao" }))).toBe("onboarding");
    expect(responsavelExibido(cli({ implantado: true, csm: "Ana", implantador: "Caio" }))).toBe("Ana");
  });
});

describe("boleto e data", () => {
  it("'-' da planilha conta como vazio; valor vira número para ordenar", () => {
    expect(boletoTexto(cli({ dados_planilha: { "6 - Ultimo boleto": " - " } }))).toBe("");
    expect(boletoNumero(cli({ dados_planilha: { "6 - Ultimo boleto": "R$ 1.234,50" } }))).toBe(1234.5);
    expect(boletoNumero(cli({}))).toBeNull();
  });

  it("data ISO em dd/mm/aaaa", () => {
    expect(dataBr("2026-03-09")).toBe("09/03/2026");
    expect(dataBr(null)).toBe("");
  });
});

describe("filtrarClientes", () => {
  const LISTA = [
    cli({ id: 1, cliente: "São João Transportes", idcentral: "101", estado: "MG", csm: "Ana", vendedor: "Rui", estagio: "ongoing" }),
    cli({ id: 2, cliente: "MG Setel", idcentral: "202", estado: "SP", csm: null, vendedor: null }),
    cli({ id: 3, cliente: "Beta", idcentral: "303", estado: "MG", tem_implantacao: true, implantador: "Caio", csm: "Ana" }),
  ];
  const ids = (f: Partial<typeof FILTROS_VAZIOS>) => filtrarClientes(LISTA, { ...FILTROS_VAZIOS, ...f }).map((c) => c.id);

  it("busca sem acento em nome, IdCentral e estado", () => {
    expect(ids({ busca: "sao joao" })).toEqual([1]);
    expect(ids({ busca: "202" })).toEqual([2]);
  });

  it("estado usa o filtro próprio (não casa 'MG' no nome)", () => {
    expect(ids({ estado: "MG" })).toEqual([1, 3]);
  });

  it("etapa pela fase exibida", () => {
    expect(ids({ etapa: "implantacao" })).toEqual([3]);
    expect(ids({ etapa: "onboarding" })).toEqual([2]);
  });

  it("CS pelo responsável exibido e 'Sem CSM'", () => {
    expect(ids({ csm: "Ana" })).toEqual([1]);
    expect(ids({ csm: "Caio" })).toEqual([3]);
    expect(ids({ csm: FILTRO_SEM_CSM })).toEqual([2]);
  });

  it("Comercial e 'Sem comercial'", () => {
    expect(ids({ vendedor: "Rui" })).toEqual([1]);
    expect(ids({ vendedor: FILTRO_SEM_VENDEDOR })).toEqual([2, 3]);
  });
});
