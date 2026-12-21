import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as dados from "./historicoDados";

// Regras puras do Histórico da Ficha (historicoDados.ts; antes em
// static/js/ficha-historico-dados.js).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const carregar = () => dados as unknown as Record<string, (...args: any[]) => any>;

// Data local "AAAA-MM-DD" (igual a dataLocalIsoDe do nucleo.js).
const dataLocal = (v: string) => {
  const d = new Date(v);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

describe("nota -> acontecimento", () => {
  it("título = primeira frase, até 80 caracteres sem partir palavra", () => {
    const f = carregar();
    expect(f.primeiraFraseNota("Cliente ligou. Pediu retorno amanhã.")).toBe("Cliente ligou.");
    expect(f.primeiraFraseNota("Primeira linha\nsegunda")).toBe("Primeira linha");
    expect(f.primeiraFraseNota("Versão 2.5 instalada hoje")).toBe("Versão 2.5 instalada hoje");
    const longa = "palavra ".repeat(20).trim();
    const t = f.primeiraFraseNota(longa);
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t.endsWith("palavra")).toBe(true);
    expect(f.primeiraFraseNota("   ")).toBe("");
  });

  it("modal pré-preenchido com data, autor e área da nota", () => {
    const f = carregar();
    const nota = { texto: "Ligou reclamando. Muito.", autor_nome: "Bia", autor_area: "CS", criado_em: "2026-12-10T13:00:00+00:00" };
    expect(f.dadosAcontecimentoDaNota(nota, ["CS", "Suporte"], dataLocal)).toEqual({
      titulo: "Ligou reclamando.", descricao: "Ligou reclamando. Muito.",
      data: dataLocal(nota.criado_em), responsavel: "Bia", setor: "CS",
    });
    expect(f.dadosAcontecimentoDaNota({ ...nota, autor_area: "RH" }, ["CS"], dataLocal).setor).toBe("");
  });

  it("acontecimento que veio de nota ordena pela hora da nota no mesmo dia", () => {
    const f = carregar();
    const notaEm = "2026-12-10T13:00:00+00:00";
    expect(f.horaOrdemEventoChat({ data: dataLocal(notaEm), nota_criado_em: notaEm }, dataLocal)).toBe(notaEm);
    expect(f.horaOrdemEventoChat({ data: "2026-11-01", nota_criado_em: notaEm }, dataLocal)).toBe("");
    expect(f.horaOrdemEventoChat({ data: "2026-11-01" }, dataLocal)).toBe("");
    expect(f.horaOrdemEventoChat({ data: "2026-11-01", criado_em: "x" }, dataLocal)).toBe("x");
  });

  it("acontecimento registrado hoje usa a hora do registro; data retroativa fica sem hora", () => {
    const f = carregar();
    const em = "2026-12-15T15:00:00+00:00";
    expect(f.horaOrdemEventoChat({ data: dataLocal(em), registrado_em: em }, dataLocal)).toBe(em);
    expect(f.horaOrdemEventoChat({ data: "2026-12-01", registrado_em: em }, dataLocal)).toBe("");
    // Hora escolhida vale mais que a da nota; sem ela, vale a da nota.
    const notaEm = "2026-12-15T11:00:00+00:00";
    expect(f.horaOrdemEventoChat({ data: dataLocal(em), registrado_em: em, nota_criado_em: notaEm }, dataLocal)).toBe(em);
    expect(f.horaOrdemEventoChat({ data: dataLocal(em), registrado_em: null, nota_criado_em: notaEm }, dataLocal)).toBe(notaEm);
  });

  it("data + hora local viram instante e voltam como HH:MM", () => {
    const f = carregar();
    const iso = f.isoDeDataHoraLocal("2026-12-10", "09:05");
    expect(f.horaHHMMLocal(iso)).toBe("09:05");
    expect(dataLocal(iso)).toBe("2026-12-10");
    expect(f.isoDeDataHoraLocal("2026-12-10", "")).toBeNull();
    expect(f.horaHHMMLocal("")).toBe("");
  });
});

describe("painel de Anotações", () => {
  const hoje = "2026-12-15";
  const nota = (dia: string, id = 1) => ({ id, texto: "n", criado_em: `${dia}T12:00:00` });
  const eventos = [
    { id: 1, data: "2026-12-15", titulo: "hoje" },
    { id: 2, data: "2026-12-09", titulo: "6 dias atrás" },
    { id: 3, data: "2026-12-08", titulo: "7 dias atrás" },
    { id: 4, data: "2026-12-15", titulo: "radar", origem_tipo: "radar_evento" },
  ];

  it("Hoje mostra só o dia; 7 dias = hoje e os 6 anteriores; Radar fica de fora", () => {
    const f = carregar();
    const h = f.itensPainelAnotacoes(eventos, [nota("2026-12-15"), nota("2026-12-14", 2)], "hoje", hoje, dataLocal);
    expect(h.eventos.map((e: { titulo: string }) => e.titulo)).toEqual(["hoje"]);
    expect(h.notas.map((n: { id: number }) => n.id)).toEqual([1]);
    const s = f.itensPainelAnotacoes(eventos, [nota("2026-12-15"), nota("2026-12-14", 2)], "7dias", hoje, dataLocal);
    expect(s.eventos.map((e: { titulo: string }) => e.titulo)).toEqual(["hoje", "6 dias atrás"]);
    expect(s.notas).toHaveLength(2);
  });

  it("sem nada hoje devolve o dia do último registro", () => {
    const f = carregar();
    const r = f.itensPainelAnotacoes([{ id: 9, data: "2026-11-20" }], [nota("2026-12-01")], "hoje", hoje, dataLocal);
    expect(r.eventos).toEqual([]);
    expect(r.notas).toEqual([]);
    expect(r.ultimoDia).toBe("2026-12-01");
    expect(f.itensPainelAnotacoes([], [], "hoje", hoje, dataLocal).ultimoDia).toBe("");
  });

  it("virada de mês e ano no 7 dias", () => {
    const f = carregar();
    expect(f.diaIsoMenos("2027-01-03", 6)).toBe("2026-12-28");
    expect(f.diaIsoMenos("2026-03-01", 1)).toBe("2026-02-28");
  });
});

describe("Histórico > Detalhado", () => {
  const hoje = "2026-12-15";
  type E = { id: string | number; setor: string; tag?: string; data: string; tarefa?: unknown; categoriaChamado?: string; titulo?: string };
  const EVENTOS: E[] = [
    { id: 1, setor: "CS", tag: "Fricção", data: "2026-12-14" },
    { id: 2, setor: "Implantação", tag: "", data: "2026-01-10" },
    { id: "sintetico-tarefa-1", setor: "", tag: "", data: "2026-12-01", tarefa: {} },
    { id: "sintetico-chamado-1", setor: "Suporte", tag: "Suporte", data: "2026-12-10", categoriaChamado: "Geral" },
    { id: "sintetico-chamado-2", setor: "Suporte", tag: "Suporte", data: "2026-12-10", categoriaChamado: "Atendimento Chat" },
    { id: "sintetico-chamado-3", setor: "Suporte", tag: "Suporte", data: "2026-12-10", categoriaChamado: "Atendimento Chat" },
    { id: "sintetico-wootric-1", setor: "NPS", tag: "NPS", data: "2025-11-01" },
    { id: "sintetico-radar-1", setor: "Treinamento", tag: "Treinamento", data: "2026-09-01" },
  ];
  const NOTAS = [
    { id: 10, autor_area: "CS", criado_em: "2026-12-15T12:00:00" },
    { id: 11, autor_area: null, criado_em: "2025-06-01T12:00:00" },
  ];
  const conta = (g: { eventos: unknown[]; notas: unknown[] }) => g.eventos.length + g.notas.length;
  const filtros = (extra: Record<string, unknown> = {}) => ({ hoje, dataLocal, ...extra });

  it("contadores fecham: Tudo = Equipe + Tarefas + Outras áreas; Equipe = Acontecimentos + Notas", () => {
    const f = carregar();
    const r = f.filtrarFichaDetalhado(EVENTOS, NOTAS, filtros());
    expect(conta(r.acontecimentos)).toBe(2);
    expect(conta(r.notas)).toBe(2);
    expect(conta(r.equipe)).toBe(4);
    expect(conta(r.tarefas)).toBe(1);
    expect(conta(r.outras)).toBe(5);
    expect(conta(r.tudo)).toBe(conta(r.equipe) + conta(r.tarefas) + conta(r.outras));
  });

  it("período: 30 dias, 90 dias e este ano", () => {
    const f = carregar();
    const t30 = f.filtrarFichaDetalhado(EVENTOS, NOTAS, filtros({ periodo: "30" }));
    expect(t30.tudo.eventos.map((e: E) => e.id)).toEqual([1, "sintetico-tarefa-1", "sintetico-chamado-1", "sintetico-chamado-2", "sintetico-chamado-3"]);
    expect(t30.tudo.notas.map((n: { id: number }) => n.id)).toEqual([10]);
    const t90 = f.filtrarFichaDetalhado(EVENTOS, NOTAS, filtros({ periodo: "90" }));
    expect(t90.tudo.eventos.map((e: E) => e.id)).not.toContain("sintetico-radar-1");
    const ano = f.filtrarFichaDetalhado(EVENTOS, NOTAS, filtros({ periodo: "ano" }));
    expect(ano.tudo.eventos.map((e: E) => e.id)).toContain(2);
    expect(ano.tudo.eventos.map((e: E) => e.id)).not.toContain("sintetico-wootric-1");
    expect(f.inicioPeriodoHistorico("30", hoje)).toBe("2026-11-16");
    expect(f.inicioPeriodoHistorico("tudo", hoje)).toBe("");
  });

  it("nota com filtro de tag se comporta como (Sem tag)", () => {
    const f = carregar();
    // Desmarcar outra tag (Fricção) não esconde as notas.
    const r = f.filtrarFichaDetalhado(EVENTOS, NOTAS, filtros({ tagsExcluidas: new Set(["Fricção"]) }));
    expect(r.notas.notas).toHaveLength(2);
    expect(r.acontecimentos.eventos.map((e: E) => e.id)).toEqual([2]);
    // Desmarcar "(Sem tag)" esconde as notas e os acontecimentos sem tag.
    const s = f.filtrarFichaDetalhado(EVENTOS, NOTAS, filtros({ tagsExcluidas: new Set([""]) }));
    expect(s.notas.notas).toHaveLength(0);
    expect(s.acontecimentos.eventos.map((e: E) => e.id)).toEqual([1]);
  });

  it("select do Suporte só em Tudo/Outras áreas e com registro do Suporte", () => {
    const f = carregar();
    expect(f.mostrarFiltroSuporte("tudo", EVENTOS, new Set())).toBe(true);
    expect(f.mostrarFiltroSuporte("outras", EVENTOS, new Set())).toBe(true);
    expect(f.mostrarFiltroSuporte("equipe", EVENTOS, new Set())).toBe(false);
    expect(f.mostrarFiltroSuporte("tudo", EVENTOS, new Set(["suporte"]))).toBe(false);
    expect(f.mostrarFiltroSuporte("tudo", EVENTOS.slice(0, 3), new Set())).toBe(false);
  });

  it("dois ou mais atendimentos de chat do mesmo dia viram uma linha; chamado não agrupa", () => {
    const f = carregar();
    const lista = f.agruparAtendimentosChat(EVENTOS);
    const grupo = lista.find((e: { id: string }) => e.id === "grupo-atendimentos-2026-12-10");
    expect(grupo.titulo).toBe("2 atendimentos de chat");
    expect(grupo.grupoAtendimentos).toHaveLength(2);
    expect(lista.map((e: E) => e.id)).toContain("sintetico-chamado-1");
    expect(lista).toHaveLength(EVENTOS.length - 1);
    // Um atendimento sozinho no dia fica como está.
    const sozinho = f.agruparAtendimentosChat([EVENTOS[4]]);
    expect(sozinho.map((e: E) => e.id)).toEqual(["sintetico-chamado-2"]);
    // O grupo continua em Outras áreas e com subfiltro "atendimento".
    expect(f.eventoHistoricoExterno(grupo)).toBe(true);
    expect(f.categoriaSuporteDoEvento(grupo)).toBe("atendimento");
  });

  it("filtros são limpos ao trocar de cliente e mantidos na mesma Ficha", () => {
    const f = carregar();
    const a = f.estadoFiltrosHistoricoDoCliente(null, 1);
    a.tipo = "notas";
    a.tagsExcluidas.add("Fricção");
    expect(f.estadoFiltrosHistoricoDoCliente(a, 1)).toBe(a);
    const b = f.estadoFiltrosHistoricoDoCliente(a, 2);
    expect(b).not.toBe(a);
    expect(b).toMatchObject({ clienteId: 2, tipo: "tudo", periodo: "tudo", categoriaSuporte: "" });
    expect(b.tagsExcluidas.size).toBe(0);
    expect(b.setoresExcluidos.size).toBe(0);
  });

  it("leitura do texto do Radar: com nota, sem nota e fora do formato", () => {
    const f = carregar();
    const com = "Participantes: Felipe e Gabriela\n\nNOTA: 10\n\nRelatório de treinamento:\n\n• Cliente atento? Sim";
    expect(f.lerTextoRadar(com)).toEqual({ participantes: "Felipe e Gabriela", nota: "10" });
    const sem = "Participantes: Paulo - Jeff\n\nNOTA: \n\nRelatório de treinamento:\n...";
    expect(f.lerTextoRadar(sem)).toEqual({ participantes: "Paulo - Jeff", nota: "Sem nota" });
    expect(f.lerTextoRadar("Participantes: Ana\n\nRelatório do atendimento: ...")).toEqual({ participantes: "Ana", nota: "Sem nota" });
    expect(f.lerTextoRadar("Cliente faltou à aula de hoje.")).toBeNull();
    expect(f.lerTextoRadar("")).toBeNull();
  });

  it("número do Radar com e sem #", () => {
    const f = carregar();
    expect(f.numeroOcorrenciaRadar("#17508")).toBe("17508");
    expect(f.numeroOcorrenciaRadar("##17508")).toBe("17508");
    expect(f.numeroOcorrenciaRadar(17508)).toBe("17508");
    expect(f.numeroOcorrenciaRadar(null)).toBe("");
  });
});

describe("cores de setor e tag", () => {
  it("são as mesmas do static/js/implantacao.js (a Linha do tempo da Implantação usa as de lá)", () => {
    const fonte = readFileSync(resolve(__dirname, "../../../../static/js/implantacao.js"), "utf8");
    const trecho = (inicio: string) => {
      const i = fonte.indexOf(inicio);
      return fonte.slice(i, fonte.indexOf("};", i) + 2).replace(/^const \w+ = /, "return ");
    };
    const tags = fonte.slice(fonte.indexOf("const EVENTO_TAGS = ["), fonte.indexOf("];", fonte.indexOf("const EVENTO_TAGS = [")) + 2)
      .replace("const EVENTO_TAGS = ", "return ");
    expect(new Function(tags)()).toEqual(dados.EVENTO_TAGS);
    expect(new Function(trecho("const EVENTO_TAG_CHIP = {"))()).toEqual(dados.EVENTO_TAG_CHIP);
    expect(fonte).toContain(`const EVENTO_TAG_COR_PADRAO = "${dados.EVENTO_TAG_COR_PADRAO}"`);
    expect(fonte).toContain('"Implantação": "var(--amarelo-escuro)"');
    expect(fonte).toContain('"CS": "var(--violeta)"');
  });
});
