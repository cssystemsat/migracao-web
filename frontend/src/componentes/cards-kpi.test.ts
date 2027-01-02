import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Regra da Duda (2027-01-02, CLAUDE.md): card de KPI de dashboard é sempre
// Indicador ou IndicadorClicavel. Falha se uma tela criar o próprio.
const TELAS = resolve(__dirname, "../telas");
const CSS = resolve(__dirname, "../../../static/css");
const DASHBOARDS: Record<string, string[]> = {
  "Implantação": ["implantacao/DashboardImplantacao.tsx", "implantacao/CardsImplantacao.tsx", "implantacao/HojeImplantacao.tsx", "implantacao/ResultadosImplantacao.tsx"],
  Onboarding: ["implantacao/DashboardOnboarding.tsx"],
  Ongoing: ["dashboard-ongoing/TelaDashboardOngoing.tsx"],
  "Migração": ["migracao/DashboardMigracao.tsx"],
  CRM: ["dashboard-crm/TelaDashboardCrm.tsx"],
  Churn: ["churn/TelaChurn.tsx"],
  NPS: ["nps/TelaNps.tsx", "nps/DashboardNps.tsx"],
  Projetos: ["projetos-crm/TelaProjetosCrm.tsx"],
};

const css = readdirSync(CSS).filter((f) => f.endsWith(".css"))
  .map((f) => readFileSync(join(CSS, f), "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

// Números no meio de gráfico (pizza e mapa): não são card.
const NUMERO_DE_GRAFICO = ["mig-graf-centro-valor", "crm-mapa-total"];

// Classe de número de card: letra de 21px ou mais, em negrito. O .dash-indicador
// é do componente; ícone não é número.
const numeroGrande = new Set<string>();
for (const [, seletores, corpo] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const [, n, un] = corpo.match(/font-size:\s*([\d.]+)(px|rem)/) ?? [];
  const peso = Number(corpo.match(/font-weight:\s*(\d+)/)?.[1] ?? 0);
  if (!n || Number(n) * (un === "rem" ? 14 : 1) < 21 || (peso < 600 && !/strong/.test(seletores))) continue;
  for (const s of seletores.split(",")) for (const [, c] of s.matchAll(/\.([\w-]+)/g)) numeroGrande.add(c);
}

const problemas = (codigo: string) => {
  const classes = [...codigo.matchAll(/className=(?:"([^"]*)"|\{([^}]*)\})/g)].flatMap((m) => (m[1] ?? m[2]).match(/[\w-]+/g) ?? []);
  return [
    ...classes.filter((c) => c.startsWith("dash-indicador") || (numeroGrande.has(c) && !NUMERO_DE_GRAFICO.includes(c))),
    ...(codigo.match(/<(StatTile|CartaoKpi|KpiCard)\b/g) ?? []),
    ...(codigo.match(/fontSize/g) ?? []),
  ];
};

describe("cards de KPI dos dashboards", () => {
  it.each(Object.entries(DASHBOARDS))("%s usa só os componentes", (_, arquivos) => {
    const codigos = arquivos.map((a) => readFileSync(join(TELAS, a), "utf8"));
    expect(codigos.some((c) => /<Indicador(Clicavel)?\b/.test(c))).toBe(true);
    expect(codigos.flatMap(problemas)).toEqual([]);
  });

  it("o detector pega card próprio", () => {
    expect(problemas('<div className="stat-tile"><b className="stat-tile-valor">3</b></div>')).toEqual(["stat-tile-valor"]);
    expect(problemas("<StatTile rotulo=\"x\" valor={1} />")).toEqual(["<StatTile"]);
  });
});
