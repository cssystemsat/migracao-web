import { describe, expect, it } from "vitest";
import {
  clientesParaEscolha, contarKpis, filtrarProjetos, FILTROS_VAZIOS, textoClienteEscolha,
  type ClienteEscolha, type Projeto,
} from "./dados";

const proj = (p: Partial<Projeto>): Projeto => ({
  id: 1, cliente_id: 1, titulo: "Projeto", status: "em_andamento", ativo: true, progresso: 0, ...p,
});

const LISTA = [
  proj({ id: 1, titulo: "Troca de rastreadores", cliente: { id: 1, idcentral: "10", cliente: "Acme", tem_implantacao: false, estagio: "ongoing", csm: "Ana", vendedor: "Rui" } }),
  proj({ id: 2, titulo: "Instalação", status: "paralisado", sem_movimentacao: true, prazo_vencido: true,
    cliente: { id: 2, idcentral: "20", cliente: "Beta", tem_implantacao: true, implantado: false, csm: "Ana", implantador: "Caio" } }),
  proj({ id: 3, titulo: "Antigo", status: "concluido", ativo: false, cliente: { id: 1, idcentral: "10", cliente: "Acme", tem_implantacao: false } }),
];
const ids = (f: Partial<typeof FILTROS_VAZIOS>) => filtrarProjetos(LISTA, { ...FILTROS_VAZIOS, ...f }).map((p) => p.id);

describe("filtrarProjetos", () => {
  it("busca no título, no cliente e no IdCentral", () => {
    expect(ids({ busca: "troca" })).toEqual([1]);
    expect(ids({ busca: "beta" })).toEqual([2]);
    expect(ids({ busca: "10" })).toEqual([1, 3]);
  });

  it("fase e CSM pelo exibido (implantação mostra o implantador)", () => {
    expect(ids({ fase: "Implantação" })).toEqual([2]);
    expect(ids({ csm: "Caio" })).toEqual([2]);
    expect(ids({ csm: "Ana" })).toEqual([1]);
    expect(ids({ comercial: "Rui" })).toEqual([1]);
  });

  it("status: um status, ativos e os alertas", () => {
    expect(ids({ status: "ativos" })).toEqual([1, 2]);
    expect(ids({ status: "concluido" })).toEqual([3]);
    expect(ids({ status: "sem_movimentacao" })).toEqual([2]);
    expect(ids({ status: "prazo_vencido" })).toEqual([2]);
  });
});

it("contarKpis", () => {
  expect(contarKpis(LISTA)).toEqual({ total: 3, andamento: 1, paralisados: 1, concluidos: 1, semMovimentacao: 1, vencidos: 1 });
});

describe("escolher cliente", () => {
  const clientes: ClienteEscolha[] = [
    { id: 1, cliente: "Zeta", idcentral: "1", tem_implantacao: false, projetos_ativos: 2 },
    { id: 2, cliente: "Alfa", idcentral: "2", tem_implantacao: false, estagio: "ongoing", projetos_ativos: 1 },
    { id: 3, cliente: "Ômega", idcentral: "3", tem_implantacao: true },
  ];

  it("A→Z e busca", () => {
    expect(clientesParaEscolha(clientes, "").map((c) => c.cliente)).toEqual(["Alfa", "Ômega", "Zeta"]);
    expect(clientesParaEscolha(clientes, "zet").map((c) => c.id)).toEqual([1]);
  });

  it("texto com fase e projetos ativos (singular/plural)", () => {
    expect(textoClienteEscolha(clientes[0])).toBe("IdCentral 1 · Onboarding · 2 projetos ativos");
    expect(textoClienteEscolha(clientes[1])).toBe("IdCentral 2 · Ongoing · 1 projeto ativo");
    expect(textoClienteEscolha(clientes[2])).toBe("IdCentral 3 · Implantação");
  });
});
