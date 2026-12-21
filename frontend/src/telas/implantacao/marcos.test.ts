import { describe, expect, it } from "vitest";
import {
  atrasadoNoMarco, clienteParado, clienteUsaMarcos, diasDeAtraso, diasDesde, diasEntre, diasSemAtividade,
  marcoAtrasado, motivoAtrasoAtual, nomeCurtoEtapa, placas, possivelRisco, type ClienteMarcos,
} from "./marcos";

const HOJE = new Date(2026, 11, 21, 15, 30); // 21/12/2026, à tarde (a hora não conta)

const cli = (extra: Partial<ClienteMarcos>): ClienteMarcos => ({ id: 1, cliente: "Acme", ...extra });

describe("marcos", () => {
  it("diasDesde e diasEntre contam dias corridos sem hora; data inválida = null", () => {
    expect(diasDesde("2026-12-21", HOJE)).toBe(0);
    expect(diasDesde("2026-12-01", HOJE)).toBe(20);
    expect(diasDesde("", HOJE)).toBeNull();
    expect(diasDesde("21/12/2026", HOJE)).toBeNull();
    expect(diasEntre("2026-12-01", "2026-12-11", HOJE)).toBe(10);
  });

  it("marco atrasado: passou do prazo (Marco 1 = 7 dias) e não está concluído", () => {
    expect(marcoAtrasado("2026-12-14", "marco-1", [], HOJE)).toBe(false); // 7 dias: ainda no prazo
    expect(marcoAtrasado("2026-12-13", "marco-1", [], HOJE)).toBe(true); // 8 dias
    expect(marcoAtrasado("2026-12-13", "marco-1", ["marco-1"], HOJE)).toBe(false);
  });

  it("atrasadoNoMarco: cancelado e 'concluido' nunca estão atrasados", () => {
    const base = { data_entrada: "2026-11-01", etapa: "marco-1" };
    expect(atrasadoNoMarco(cli(base), HOJE)).toBe(true);
    expect(atrasadoNoMarco(cli({ ...base, em_churn: true }), HOJE)).toBe(false);
    expect(atrasadoNoMarco(cli({ ...base, etapa: "concluido" }), HOJE)).toBe(false);
    expect(diasDeAtraso(cli(base), HOJE)).toBe(50 - 7);
  });

  it("parado: última atividade (acontecimento, checklist ou entrada) há mais de 15 dias", () => {
    const c = cli({ data_entrada: "2026-10-01", ultima_acao_data: "2026-12-01", marcos_atualizado_em: "2026-12-10T08:00:00" });
    expect(diasSemAtividade(c, HOJE)).toBe(11);
    expect(clienteParado(c, HOJE)).toBe(false);
    expect(clienteParado(cli({ data_entrada: "2026-12-01" }), HOJE)).toBe(true);
    expect(clienteParado(cli({ data_entrada: "2026-12-01", etapa: "concluido" }), HOJE)).toBe(false);
  });

  it("motivo do atraso só vale para o marco em que foi registrado", () => {
    expect(motivoAtrasoAtual(cli({ etapa: "marco-2", motivo_atraso: { marco: "marco-2", motivo: "nao_responde" } }))?.rotulo)
      .toBe("Não responde");
    expect(motivoAtrasoAtual(cli({ etapa: "marco-3", motivo_atraso: { marco: "marco-2", motivo: "nao_responde" } }))).toBeNull();
    expect(motivoAtrasoAtual(cli({ etapa: "marco-2", motivo_atraso: { marco: "marco-2", motivo: "inexistente" } }))).toBeNull();
  });

  it("placas e possível risco (mais de 60 dias e menos de 30 placas)", () => {
    expect(placas(cli({ dados_planilha: { "7 - UR's": "12" } }))).toBe(12);
    expect(placas(cli({ dados_planilha: { "7 - UR's": "-" } }))).toBeNull();
    expect(possivelRisco(cli({ data_entrada: "2026-09-01", dados_planilha: { "7 - UR's": "12" } }), HOJE)).toBe(true);
    expect(possivelRisco(cli({ data_entrada: "2026-12-01", dados_planilha: { "7 - UR's": "12" } }), HOJE)).toBe(false);
    expect(possivelRisco(cli({ data_entrada: "2026-09-01" }), HOJE)).toBe(false);
  });

  it("usa marcos: passou pela Implantação ou entrou direto em Onboarding", () => {
    expect(clienteUsaMarcos(cli({}))).toBe(true);
    expect(clienteUsaMarcos(cli({ tem_implantacao: false }))).toBe(false);
    expect(clienteUsaMarcos(cli({ tem_implantacao: false, fase_entrada: "onboarding" }))).toBe(true);
  });

  it("nome curto da etapa tira o prazo", () => {
    expect(nomeCurtoEtapa("marco-3")).toBe("Marco 3");
    expect(nomeCurtoEtapa("concluido")).toBe("Marcos concluídos");
  });
});
