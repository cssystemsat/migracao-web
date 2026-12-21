import { describe, expect, it } from "vitest";
import {
  dataMigracao, diasNaEtapa, ESTADO_INICIAL, etapaDe, filtrarMigracoes, numeros, progresso, responsaveisDasMigracoes,
  SEM_RESPONSAVEL, textoDiasNaEtapa, urlAcao, type MigracaoControle,
} from "./dados";
import {
  arco, fatiasPorPlataforma, MAX_FATIAS, pct, resumoTempoMedio, textoDias, todasTentativas, type TentativaMigracao,
} from "./dadosDashboard";

const M: MigracaoControle[] = [
  { id: 1, migracao_id: 1, cliente_id: 10, nome: "Acme", idcentral: "100", cs: "Ana", responsavel_operacional: "João",
    etapa: "analise", placas_migradas: 5, placas_total: 10 },
  { id: 2, migracao_id: 2, cliente_id: 20, nome: "Beta São", idcentral: "200", cs: "Caio", etapa: "paralisada",
    placas_migradas: 0, placas_total: 4 },
  { id: 3, migracao_id: 3, cliente_id: null, fora_crm: true, nome: "Fora", etapa: "etapa-velha", responsavel_operacional: "Duda" },
];

describe("Controle de Migração — regras", () => {
  it("etapa desconhecida ou vazia cai na primeira coluna", () => {
    expect(etapaDe(M[2])).toBe("analise");
    expect(etapaDe({ ...M[0], etapa: null })).toBe("analise");
    expect(etapaDe(M[1])).toBe("paralisada");
  });

  it("filtra por busca sem acento, CSM e responsável (inclusive 'sem responsável')", () => {
    expect(filtrarMigracoes(M, { ...ESTADO_INICIAL, busca: "sao" }).map((c) => c.id)).toEqual([2]);
    expect(filtrarMigracoes(M, { ...ESTADO_INICIAL, busca: "100" }).map((c) => c.id)).toEqual([1]);
    expect(filtrarMigracoes(M, { ...ESTADO_INICIAL, cs: "Caio" }).map((c) => c.id)).toEqual([2]);
    expect(filtrarMigracoes(M, { ...ESTADO_INICIAL, responsavel: "Duda" }).map((c) => c.id)).toEqual([3]);
    expect(filtrarMigracoes(M, { ...ESTADO_INICIAL, responsavel: SEM_RESPONSAVEL }).map((c) => c.id)).toEqual([2]);
    expect(responsaveisDasMigracoes(M)).toEqual(["Duda", "João"]);
  });

  it("números da barra e progresso de placas", () => {
    expect(numeros(M)).toEqual({ total: 3, andamento: 2, paralisadas: 1, placas: "5/14", semCsm: 0 });
    expect(numeros([M[2]]).placas).toBe("0");
    expect(progresso(M[0])).toEqual({ migradas: 5, total: 10, pct: 50 });
    expect(progresso(M[2])).toEqual({ migradas: 0, total: 0, pct: 0 });
  });

  it("dias na etapa: data simples e data-hora contam pelo dia local", () => {
    const hoje = new Date(2026, 11, 21, 15, 0);
    expect(diasNaEtapa("2026-12-11", hoje)).toBe(10);
    expect(diasNaEtapa(new Date(2026, 11, 21, 1, 0).toISOString(), hoje)).toBe(0);
    expect(diasNaEtapa(null, hoje)).toBeNull();
    expect(diasNaEtapa("lixo", hoje)).toBeNull();
    expect([0, 1, 5].map(textoDiasNaEtapa)).toEqual(["menos de 1 dia", "1 dia", "5 dias"]);
  });

  it("rota da ação: cliente do CRM ou empresa fora do CRM", () => {
    expect(urlAcao(M[0], "etapa")).toBe("/api/clientes/10/migracoes/1/etapa");
    expect(urlAcao(M[2], "cancelar")).toBe("/api/migracoes/3/cancelar");
    expect(dataMigracao("2026-01-31")).toBe("31/01/2026");
    expect(dataMigracao("")).toBe("-");
  });
});

describe("Dashboard de Migração — regras", () => {
  it("tempo médio: texto do valor e da base", () => {
    expect(textoDias(30)).toBe("30 dias");
    expect(textoDias(1)).toBe("1 dia");
    expect(textoDias(12.5)).toBe("12,5 dias");
    expect(resumoTempoMedio({ ano: 2026, dias: 30, qtd: 2, sem_datas: 1 }, 2026)).toEqual({
      ano: 2026, rotulo: "Tempo médio em 2026", valor: "30 dias",
      sub: "Base: 2 migrações finalizadas em 2026 · 1 sem data inicial fora da conta",
    });
    expect(resumoTempoMedio(null, 2027)).toMatchObject({ valor: "–", sub: "Nenhuma migração finalizada em 2027 com datas" });
  });

  it("tentativas de todos os grupos levam a situação; fatias juntam a mesma plataforma sem acento/caixa", () => {
    const todas = todasTentativas({
      em_andamento: [{ id: 1, migracao_id: 1, plataforma_origem: "Rastrosat" }],
      canceladas: [{ id: 2, migracao_id: 2, plataforma_origem: "rastrosat " }, { id: 3, migracao_id: 3, plataforma_origem: "" }],
    });
    expect(todas.map((t) => t.situacao)).toEqual(["em_andamento", "canceladas", "canceladas"]);
    const fatias = fatiasPorPlataforma(todas);
    expect(fatias).toHaveLength(1);
    expect(fatias[0]).toMatchObject({ nome: "Rastrosat", cor: "var(--mig-serie-1)" });
    expect(fatias[0].itens).toHaveLength(2);
  });

  it("a partir da 8ª plataforma junta em 'Outras' (cinza), com o detalhe", () => {
    const tentativas: TentativaMigracao[] = [];
    "ABCDEFGHI".split("").forEach((p, i) => {
      for (let n = 0; n < 9 - i; n += 1) tentativas.push({ id: `${p}${n}`, migracao_id: `${p}${n}`, plataforma_origem: p });
    });
    const fatias = fatiasPorPlataforma(tentativas);
    expect(fatias).toHaveLength(MAX_FATIAS);
    expect(fatias.map((f) => f.nome).slice(0, 6)).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(fatias[6]).toMatchObject({ nome: "Outras (3)", cor: "var(--mig-serie-outras)", detalhe: "G: 3 · H: 2 · I: 1" });
    expect(fatias[6].itens).toHaveLength(6);
  });

  it("arco e percentual", () => {
    expect(arco(100, 100, 92, 58, 0, Math.PI * 2)).toContain("A92,92 0 1 1 100,192");
    expect(arco(100, 100, 92, 58, 0, Math.PI / 2)).toMatch(/^M100,8 A92,92 0 0 1 192,100/);
    expect(pct(1, 3)).toBe("33%");
    expect(pct(1, 20)).toBe("5%");
    expect(pct(1, 30)).toBe("3,3%");
    expect(pct(0, 0)).toBe("0%");
  });
});
