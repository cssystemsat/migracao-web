import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// O chip "Treinamento" do Histórico (Timeline e Detalhado) é JS antigo
// (static/js/ficha-historico.js). Este teste carrega de lá as funções reais
// de filtro por setor e confere que os acontecimentos do Radar (setor
// Treinamento) entram e saem com o chip nas duas visões.
const FONTE = readFileSync(resolve(__dirname, "../../../../static/js/ficha-historico.js"), "utf8");

function trecho(inicio: string): string {
  const i = FONTE.indexOf(inicio);
  if (i < 0) throw new Error(`não achei ${inicio}`);
  let profundidade = 0;
  for (let j = FONTE.indexOf(inicio.endsWith("[") ? "[" : "{", i); j < FONTE.length; j += 1) {
    const c = FONTE[j];
    if (c === "{" || c === "[") profundidade += 1;
    if (c === "}" || c === "]") profundidade -= 1;
    if (profundidade === 0) return FONTE.slice(i, j + 1);
  }
  throw new Error(`trecho sem fim: ${inicio}`);
}

type Ev = { setor: string; tag?: string; titulo: string };

function carregar() {
  const codigo = [
    "let fichaTimelineSetoresExcluidos = new Set();",
    "let fichaTimelineTagsExcluidas = new Set();",
    "let fichaSuporteFiltroCategoria = '';",
    "const FICHA_TIMELINE_SEM_TAG = '__sem_tag__';",
    "function categoriaSuporteDoEvento() { return 'registrado'; }",
    trecho("function eventoHistoricoExterno("),
    trecho("const FICHA_HISTORICO_SETORES = ["),
    trecho("function chaveSetorHistorico("),
    trecho("function setorHistoricoExcluido("),
    trecho("function filtrarFichaDetalhado("),
    trecho("function construirEventosSinteticosRadar("),
    // Mesmo filtro de setor da Timeline (renderFichaTimelineCaminho).
    "function filtrarTimeline(eventos, excluidos) { return eventos.filter((ev) => !setorHistoricoExcluido(ev.setor, excluidos)); }",
    "return { excluidos: fichaTimelineSetoresExcluidos, filtrarFichaDetalhado, filtrarTimeline, FICHA_HISTORICO_SETORES, construirEventosSinteticosRadar };",
  ].join("\n");
  return new Function(codigo)() as {
    excluidos: Set<string>;
    filtrarFichaDetalhado: (eventos: Ev[], notas: unknown[]) => { tudo: { eventos: Ev[] }; acontecimentos: { eventos: Ev[] } };
    construirEventosSinteticosRadar: (ocorrencias: unknown[], clienteId: number) => (Ev & { radar: unknown })[];
    filtrarTimeline: (eventos: Ev[], excluidos: Set<string>) => Ev[];
    FICHA_HISTORICO_SETORES: [string, string, string[]][];
  };
}

const EVENTOS: Ev[] = [
  { setor: "Treinamento", tag: "Treinamento", titulo: "Suspenso na trilha de treinamento" },
  { setor: "Treinamento", tag: "Risco de cancelamento", titulo: "Treinamento sinalizou risco de churn" },
  { setor: "CS", tag: "", titulo: "Ligação" },
];

describe("chip Treinamento do Histórico", () => {
  it("existe e agrupa o setor Treinamento", () => {
    const { FICHA_HISTORICO_SETORES } = carregar();
    expect(FICHA_HISTORICO_SETORES).toContainEqual(["treinamento", "Treinamento", ["Treinamento"]]);
  });

  it("filtra os avisos do Radar na Timeline e no Detalhado", () => {
    const f = carregar();
    expect(f.filtrarTimeline(EVENTOS, f.excluidos)).toHaveLength(3);
    expect(f.filtrarFichaDetalhado(EVENTOS, []).acontecimentos.eventos).toHaveLength(3);
    // Só o chip Treinamento ligado = todos os outros grupos excluídos.
    f.FICHA_HISTORICO_SETORES.filter(([chave]) => chave && chave !== "treinamento").forEach(([chave]) => f.excluidos.add(chave));
    expect(f.filtrarTimeline(EVENTOS, f.excluidos).map((e) => e.titulo))
      .toEqual(["Suspenso na trilha de treinamento", "Treinamento sinalizou risco de churn"]);
    expect(f.filtrarFichaDetalhado(EVENTOS, []).acontecimentos.eventos.map((e) => e.titulo))
      .toEqual(["Suspenso na trilha de treinamento", "Treinamento sinalizou risco de churn"]);
    // Chip Treinamento desligado: somem das duas visões.
    f.excluidos.clear();
    f.excluidos.add("treinamento");
    expect(f.filtrarTimeline(EVENTOS, f.excluidos).map((e) => e.titulo)).toEqual(["Ligação"]);
    expect(f.filtrarFichaDetalhado(EVENTOS, []).acontecimentos.eventos.map((e) => e.titulo)).toEqual(["Ligação"]);
  });

  it("ocorrências do Radar entram em Tudo e no chip Treinamento, não em Acontecimentos", () => {
    const f = carregar();
    const ocorrencias = f.construirEventosSinteticosRadar([
      { id: "o1", numero: 42, tipo: "Falta em aula", descricao: "Faltou", dataOcorrencia: "2026-12-10",
        responsavel: "Treinador", atualizacoes: [{ descricao: "x" }] },
    ], 7);
    expect(ocorrencias[0]).toMatchObject({
      setor: "Treinamento", titulo: "Ocorrência do Radar #42: Falta em aula", data: "2026-12-10",
      descricao: "Faltou — 1 atualização", radar: { clienteId: 7, ocorrenciaId: "o1" },
    });
    const todos = EVENTOS.concat(ocorrencias);
    expect(f.filtrarFichaDetalhado(todos, []).tudo.eventos).toHaveLength(4);
    expect(f.filtrarFichaDetalhado(todos, []).acontecimentos.eventos).toHaveLength(3);
    f.excluidos.add("treinamento");
    expect(f.filtrarFichaDetalhado(todos, []).tudo.eventos.map((e) => e.titulo)).toEqual(["Ligação"]);
  });
});
