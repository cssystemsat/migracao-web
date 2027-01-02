import { describe, expect, it } from "vitest";
import { clientesDaEtapa, clientesDoControle, contagens, ESTADO_INICIAL, filtrarBoard, somaPlacas } from "./controle";
import type { ClienteMarcos } from "./marcos";

const HOJE = new Date(2026, 11, 21);

const CLIENTES: ClienteMarcos[] = [
  // Atrasado no Marco 1, Red Flag.
  { id: 1, cliente: "Ácme", idcentral: "10", data_entrada: "2026-11-01", etapa: "marco-1", flag: "Red Flag", csm: "Ana", ultima_acao_data: "2026-12-20" },
  // No prazo, parado (sem atividade desde a entrada, 20 dias).
  { id: 2, cliente: "Beta", idcentral: "20", data_entrada: "2026-12-01", etapa: "marco-2", implantador: "Caio", csm: "Ana", dados_planilha: { "7 - UR's": "40" } },
  { id: 3, cliente: "Gama", idcentral: "30", data_entrada: "2026-12-20", etapa: "concluido" },
  { id: 4, cliente: "Só migração", tem_implantacao: false },
  { id: 5, cliente: "Churn", em_churn: true },
];

describe("Controle de Marcos: filtros", () => {
  it("tira só-Migração e churn; busca sem acento por nome ou IdCentral; responsável principal e CS", () => {
    expect(clientesDoControle(CLIENTES, ESTADO_INICIAL).map((c) => c.id)).toEqual([1, 2, 3]);
    expect(clientesDoControle(CLIENTES, { busca: "acme", responsavel: "", cs: "" }).map((c) => c.id)).toEqual([1]);
    expect(clientesDoControle(CLIENTES, { busca: "20", responsavel: "", cs: "" }).map((c) => c.id)).toEqual([2]);
    expect(clientesDoControle(CLIENTES, { busca: "", responsavel: "Caio", cs: "" }).map((c) => c.id)).toEqual([2]);
    // Em implantação o CS não é o responsável, mas acompanha os marcos (filtro CS).
    expect(clientesDoControle(CLIENTES, { busca: "", responsavel: "Ana", cs: "" }).map((c) => c.id)).toEqual([]);
    expect(clientesDoControle(CLIENTES, { busca: "", responsavel: "", cs: "Ana" }).map((c) => c.id)).toEqual([1, 2]);
    expect(clientesDoControle(CLIENTES, { busca: "", responsavel: "Sem implantador", cs: "Ana" }).map((c) => c.id)).toEqual([1]);
    expect(clientesDoControle([{ ...CLIENTES[1], implantado: true }], { busca: "", responsavel: "Ana", cs: "" })).toHaveLength(1);
  });

  it("barra de números conta antes do filtro do board; o board filtra por status, flag e parado", () => {
    const lista = clientesDoControle(CLIENTES, ESTADO_INICIAL);
    expect(contagens(lista, HOJE)).toEqual({
      total: 3, noPrazo: 2, atrasados: 1, parados: 1, flags: { "Yellow Flag": 0, "Red Flag": 1, "Black Flag": 0 },
    });
    const ids = (e: Partial<typeof ESTADO_INICIAL>) => filtrarBoard(lista, { ...ESTADO_INICIAL, ...e }, HOJE).map((c) => c.id);
    expect(ids({ status: "atrasado" })).toEqual([1]);
    expect(ids({ status: "ok" })).toEqual([2, 3]);
    expect(ids({ flag: "Red Flag" })).toEqual([1]);
    expect(ids({ parado: true })).toEqual([2]);
  });

  it("coluna do Kanban (etapa vazia = Marco 1) e soma de placas", () => {
    const semEtapa: ClienteMarcos = { id: 9, cliente: "Novo" };
    expect(clientesDaEtapa([...CLIENTES.slice(0, 3), semEtapa], "marco-1").map((c) => c.id)).toEqual([1, 9]);
    expect(somaPlacas(CLIENTES)).toBe(40);
  });
});
