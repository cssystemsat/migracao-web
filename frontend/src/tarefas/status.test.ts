import { describe, expect, it } from "vitest";
import { tarefaFalsa } from "../testes/tarefa";
import {
  agruparPorUrgencia, diasAtePrazo, estadoTarefa, formatarData, grupoTarefa, hojeSP, ordenarTarefas, resultadoTarefa, statusTarefa,
} from "./status";

const HOJE = "2026-12-10";

describe("statusTarefa", () => {
  it("cancelada vence tudo, depois concluída", () => {
    expect(statusTarefa(tarefaFalsa({ concluida: true, resultado: "cancelada", data_limite: "2026-01-01" }), HOJE))
      .toEqual({ chave: "cancelada", texto: "Cancelada" });
    expect(statusTarefa(tarefaFalsa({ concluida: true, resultado: "concluida", em_andamento: true }), HOJE).chave).toBe("concluida");
  });

  it("encerrada sem resultado (antiga) conta como concluída", () => {
    expect(statusTarefa(tarefaFalsa({ concluida: true, resultado: "" }), HOJE).chave).toBe("concluida");
    expect(resultadoTarefa({ resultado: null })).toBe("concluida");
  });

  it("atrasada e vence hoje passam na frente de em andamento", () => {
    expect(statusTarefa(tarefaFalsa({ data_limite: "2026-12-09", em_andamento: true }), HOJE))
      .toEqual({ chave: "atrasada", texto: "Atrasada há 1 dia" });
    expect(statusTarefa(tarefaFalsa({ data_limite: "2026-12-07" }), HOJE).texto).toBe("Atrasada há 3 dias");
    expect(statusTarefa(tarefaFalsa({ data_limite: HOJE, em_andamento: true }), HOJE))
      .toEqual({ chave: "hoje", texto: "Vence hoje" });
  });

  it("em andamento antes de pendente; pendente mostra quanto falta", () => {
    expect(statusTarefa(tarefaFalsa({ data_limite: "2026-12-20", em_andamento: true }), HOJE))
      .toEqual({ chave: "andamento", texto: "Em andamento" });
    expect(statusTarefa(tarefaFalsa({ data_limite: "2026-12-11" }), HOJE)).toEqual({ chave: "pendente", texto: "Faltam 1 dia" });
    expect(statusTarefa(tarefaFalsa({ data_limite: "2026-12-15" }), HOJE).texto).toBe("Faltam 5 dias");
  });

  it("prazo inválido fica como Pendente", () => {
    expect(statusTarefa(tarefaFalsa({ data_limite: "" }), HOJE)).toEqual({ chave: "pendente", texto: "Pendente" });
  });
});

describe("datas", () => {
  it("diasAtePrazo atravessa mês e ano", () => {
    expect(diasAtePrazo("2027-01-02", "2026-12-31")).toBe(2);
    expect(diasAtePrazo("2026-11-30", "2026-12-01")).toBe(-1);
    expect(diasAtePrazo("x", HOJE)).toBeNull();
  });

  it("hojeSP usa o fuso de São Paulo", () => {
    // 02:00 UTC do dia 11 ainda é dia 10 em São Paulo (UTC-3).
    expect(hojeSP(new Date("2026-12-11T02:00:00Z"))).toBe("2026-12-10");
  });

  it("formatarData", () => {
    expect(formatarData("2026-12-05")).toBe("05/12/2026");
    expect(formatarData("")).toBe("");
  });
});

describe("estado e grupos", () => {
  it("estadoTarefa ignora o prazo", () => {
    expect(estadoTarefa(tarefaFalsa({ data_limite: "2020-01-01" }))).toBe("pendente");
    expect(estadoTarefa(tarefaFalsa({ em_andamento: true }))).toBe("andamento");
    expect(estadoTarefa(tarefaFalsa({ concluida: true, resultado: "cancelada" }))).toBe("cancelada");
  });

  it("grupoTarefa: atrasadas, hoje, 7 dias, depois, encerradas", () => {
    expect(grupoTarefa(tarefaFalsa({ data_limite: "2026-12-09" }), HOJE)).toBe("atrasadas");
    expect(grupoTarefa(tarefaFalsa({ data_limite: HOJE }), HOJE)).toBe("hoje");
    expect(grupoTarefa(tarefaFalsa({ data_limite: "2026-12-17" }), HOJE)).toBe("semana");
    expect(grupoTarefa(tarefaFalsa({ data_limite: "2026-12-18" }), HOJE)).toBe("depois");
    expect(grupoTarefa(tarefaFalsa({ concluida: true, data_limite: "2026-12-01" }), HOJE)).toBe("encerradas");
  });

  it("agrupa só os grupos com tarefa, em ordem, abertas por prazo", () => {
    const grupos = agruparPorUrgencia([
      tarefaFalsa({ id: 1, data_limite: "2026-12-30" }),
      tarefaFalsa({ id: 2, data_limite: "2026-12-08" }),
      tarefaFalsa({ id: 3, data_limite: "2026-12-05" }),
      tarefaFalsa({ id: 4, concluida: true }),
    ], HOJE);
    expect(grupos.map((g) => g.chave)).toEqual(["atrasadas", "depois", "encerradas"]);
    expect(grupos[0].tarefas.map((t) => t.id)).toEqual([3, 2]);
  });

  it("ordenarTarefas: abertas por prazo, encerradas mais recentes primeiro", () => {
    const r = ordenarTarefas([
      tarefaFalsa({ id: 1, concluida: true, concluida_em: "2026-12-01" }),
      tarefaFalsa({ id: 2, data_limite: "2026-12-20" }),
      tarefaFalsa({ id: 3, concluida: true, concluida_em: "2026-12-09" }),
      tarefaFalsa({ id: 4, data_limite: "2026-12-11" }),
    ]);
    expect(r.map((t) => t.id)).toEqual([4, 2, 3, 1]);
  });
});
