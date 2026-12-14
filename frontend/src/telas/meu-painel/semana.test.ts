import { describe, expect, it } from "vitest";
import { tarefaFalsa } from "../../testes/tarefa";
import { agruparPorCliente, domingoDaSemana, montarSemana, ROTULO_OUTROS, rotuloDia } from "./semana";

describe("regras da Semana", () => {
  it("domingo que fecha a semana e rótulo do dia", () => {
    expect(domingoDaSemana("2026-12-08")).toBe("2026-12-13"); // terça
    expect(domingoDaSemana("2026-12-13")).toBe("2026-12-13"); // domingo
    expect(rotuloDia("2026-12-09", "2026-12-08")).toBe("Amanhã");
    expect(rotuloDia("2026-12-11", "2026-12-08")).toBe("Sexta, 11/12");
  });

  it("num domingo, amanhã (segunda) fica nos próximos dias e o resto vai para Próximas", () => {
    const s = montarSemana([
      tarefaFalsa({ id: 1, data_limite: "2026-12-14" }),
      tarefaFalsa({ id: 2, data_limite: "2026-12-15" }),
    ], new Map(), "2026-12-13");
    expect(s.proximosDias.map((d) => d.rotulo)).toEqual(["Amanhã"]);
    expect(s.proximas.map((d) => d.data)).toEqual(["2026-12-15"]);
  });

  it("grupos: atrasada mais antiga primeiro, depois urgência; fora da carteira em outros, no fim", () => {
    const g = agruparPorCliente([
      tarefaFalsa({ id: 1, cliente_id: 1, cliente_nome: "Calmo", data_limite: "2026-12-08" }),
      tarefaFalsa({ id: 2, cliente_id: 2, cliente_nome: "Crítico", data_limite: "2026-12-08" }),
      tarefaFalsa({ id: 3, cliente_id: 3, cliente_nome: "Atrasado", data_limite: "2026-12-01" }),
      tarefaFalsa({ id: 4, cliente_id: 99, cliente_nome: "De outro CSM", data_limite: "2026-11-01" }),
    ], new Map([[1, 10], [2, 80], [3, 0]]), "2026-12-08");
    expect(g.map((x) => x.nome)).toEqual(["Atrasado", "Crítico", "Calmo", ROTULO_OUTROS]);
  });

  it("urgência da tarefa: atrasadas primeiro, depois urgente > alta > normal, depois a nota do cliente", () => {
    const g = agruparPorCliente([
      tarefaFalsa({ id: 1, cliente_id: 1, cliente_nome: "Nota alta", data_limite: "2026-12-08" }),
      tarefaFalsa({ id: 2, cliente_id: 2, cliente_nome: "Alta", data_limite: "2026-12-08", urgencia: "alta" }),
      tarefaFalsa({ id: 3, cliente_id: 3, cliente_nome: "Urgente", data_limite: "2026-12-08", urgencia: "urgente" }),
      tarefaFalsa({ id: 4, cliente_id: 4, cliente_nome: "Atrasada normal", data_limite: "2026-12-07" }),
    ], new Map([[1, 90], [2, 0], [3, 0], [4, 0]]), "2026-12-08");
    expect(g.map((x) => x.nome)).toEqual(["Atrasada normal", "Urgente", "Alta", "Nota alta"]);

    const [grupo] = agruparPorCliente([
      tarefaFalsa({ id: 1, cliente_id: 1, data_limite: "2026-12-08" }),
      tarefaFalsa({ id: 2, cliente_id: 1, data_limite: "2026-12-08", urgencia: "urgente" }),
      tarefaFalsa({ id: 3, cliente_id: 1, data_limite: "2026-12-05" }),
    ], new Map([[1, 0]]), "2026-12-08");
    expect(grupo.tarefas.map((t) => t.id)).toEqual([3, 2, 1]);
  });
});
