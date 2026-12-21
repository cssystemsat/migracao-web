import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversorKml } from "./ConversorKml";
import {
  kmlExtrairTextoDeKmz, kmlGerarCsv, kmlGerarKml, kmlMontarResultado, kmlParaLinhaEdicao, kmlProcessar, kmlRevalidarLinha,
} from "./motor";

const placemark = (nome: string, geom: string, extra = "") =>
  `<Placemark><name>${nome}</name>${extra}${geom}</Placemark>`;
const kml = (...pms: string[]) =>
  `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${pms.join("")}</Document></kml>`;

const AREA = "<Polygon><outerBoundaryIs><LinearRing><coordinates>-46,-23,0 -46.1,-23,0 -46.1,-23.1,0 -46,-23,0</coordinates></LinearRing></outerBoundaryIs></Polygon>";
const ROTA = "<LineString><coordinates>-46,-23 -46.1,-23 -46.1,-23.1</coordinates></LineString>";
const PONTO = "<Point><coordinates>-46,-23,0</coordinates></Point>";

// ZIP mínimo sem compressão (método 0) com um arquivo, para testar o .kmz.
function zipSemCompressao(nome: string, conteudo: string): ArrayBuffer {
  const enc = new TextEncoder();
  const n = enc.encode(nome);
  const d = enc.encode(conteudo);
  const local = new Uint8Array(30 + n.length + d.length);
  const vl = new DataView(local.buffer);
  vl.setUint32(0, 0x04034b50, true);
  vl.setUint32(18, d.length, true);
  vl.setUint32(22, d.length, true);
  vl.setUint16(26, n.length, true);
  local.set(n, 30);
  local.set(d, 30 + n.length);
  const central = new Uint8Array(46 + n.length);
  const vc = new DataView(central.buffer);
  vc.setUint32(0, 0x02014b50, true);
  vc.setUint32(20, d.length, true);
  vc.setUint32(24, d.length, true);
  vc.setUint16(28, n.length, true);
  vc.setUint32(42, 0, true);
  central.set(n, 46);
  const fim = new Uint8Array(22);
  const vf = new DataView(fim.buffer);
  vf.setUint32(0, 0x06054b50, true);
  vf.setUint16(8, 1, true);
  vf.setUint16(10, 1, true);
  vf.setUint32(12, central.length, true);
  vf.setUint32(16, local.length, true);
  const tudo = new Uint8Array(local.length + central.length + fim.length);
  tudo.set(local, 0);
  tudo.set(central, local.length);
  tudo.set(fim, local.length + central.length);
  return tudo.buffer;
}

afterEach(() => vi.restoreAllMocks());

describe("motor KML", () => {
  it("tipo pelas coordenadas, padrões de categoria/grupo e código gerado", () => {
    const [area, rota, ponto] = kmlProcessar(kml(placemark("Área Um", AREA), placemark("Rota", ROTA), placemark("P", PONTO)),
      { categoria: "CAT", grupo: "GRP", tolerancia: 20, forcarAreas: false });
    expect(area.tipoFinal).toBe("Polygon");
    expect(area.dados).toMatchObject({ CategoryIntegrationCode: "CAT", GroupIntegrationCode: "GRP", GeoIntegrationCode: "GRP_AREA_UM_001" });
    expect(area.erros).toEqual([]);
    expect(rota.tipoFinal).toBe("LineString");
    expect(ponto.tipoFinal).toBe("Point");
    expect(ponto.dados.Tolerance).toBe("20");
  });

  it("sem categoria/grupo vira erro; forçar áreas fecha a rota; cor fora da tabela sai", () => {
    const [semPadrao] = kmlProcessar(kml(placemark("A", AREA)), { forcarAreas: false });
    expect(semPadrao.erros).toHaveLength(2);
    const [rota] = kmlProcessar(kml(placemark("R", ROTA, "<description>{{||||COD1|99}}</description>")),
      { categoria: "C", grupo: "G", forcarAreas: true });
    expect(rota.tipoFinal).toBe("Polygon");
    expect(rota.convertido).toBe(true);
    expect(rota.pontos[0]).toBe(rota.pontos[rota.pontos.length - 1]);
    expect(rota.dados.GeoIntegrationCode).toBe("COD1");
    expect(rota.dados.ColorCode).toBeUndefined();
    expect(rota.avisos.some((a) => a.includes("fora da tabela"))).toBe(true);
  });

  it("KML inválido e sem Placemark dão erro claro", () => {
    expect(() => kmlProcessar("<kml><Document>", { forcarAreas: false })).toThrow(/não é um XML\/KML válido/);
    expect(() => kmlProcessar(kml(), { forcarAreas: false })).toThrow("Nenhum <Placemark> encontrado no arquivo.");
  });

  it("gera KML com o wrapper do polígono e CSV do manual (sem acento, ;)", () => {
    const regs = kmlProcessar(kml(placemark("Área Ção", AREA)), { categoria: "C", grupo: "G", forcarAreas: false });
    const xml = kmlGerarKml(regs);
    expect(xml).toContain("<outerBoundaryIs>");
    expect(xml).toContain('<Data name="GeoIntegrationCode">');
    const csv = kmlGerarCsv(regs);
    expect(csv.split("\r\n")[0]).toBe("Nome;Descricao;Tipo;Coordenadas;Tolerancia;Cod.integracao;Cod.categoria;Cod.grupo;Cod.cor;");
    expect(csv.split("\r\n")[1]).toMatch(/^Area Cao;;1;-46 -23,-46.1 -23,/);
  });

  it("divide em partes de 1000 e compacta avisos repetidos", () => {
    const muitos = Array.from({ length: 1001 }, (_, i) => ({
      indice: i + 1, nome: `A${i}`, descricao: "", tipoOriginal: "LineString" as const, tipoFinal: "Polygon" as const,
      convertido: true, pontos: [], dados: {}, erros: [], avisos: ["Rota convertida em área: polígono fechado automaticamente (ponto inicial repetido no final)"],
    }));
    const r = kmlMontarResultado(muitos);
    expect(r.nPartes).toBe(2);
    expect(r.avisosCompactados.anelFechado).toBe(1001);
    expect(r.problematicos).toEqual([]);
  });

  it("lê o .kml de dentro do .kmz", async () => {
    expect(await kmlExtrairTextoDeKmz(zipSemCompressao("doc.kml", "<kml/>"))).toBe("<kml/>");
    await expect(kmlExtrairTextoDeKmz(zipSemCompressao("foto.png", "x"))).rejects.toThrow("não contém nenhum .kml");
  });

  it("edição: trocar o tipo revalida e fecha o anel da área", () => {
    const [rota] = kmlProcessar(kml(placemark("R", ROTA)), { categoria: "C", grupo: "G", forcarAreas: false });
    const linha = kmlRevalidarLinha({ ...kmlParaLinhaEdicao(rota), tipo: "Polygon" });
    expect(linha.pontos).toHaveLength(4);
    expect(linha.avisos).toContain("Tipo alterado manualmente: Rota → Área.");
    expect(kmlRevalidarLinha({ ...linha, tipo: "Point" }).erros[0]).toMatch(/'Ponto' aceita só 1 coordenada/);
    expect(kmlRevalidarLinha({ ...linha, nome: " " }).erros).toContain("'Nome' não pode ficar vazio.");
  });
});

describe("Conversor KML (tela)", () => {
  const arquivo = (conteudo: string) => new File([conteudo], "areas.kml");

  async function converter(conteudo: string, config?: { categoria?: string; grupo?: string }) {
    render(<ConversorKml />);
    fireEvent.change(screen.getByLabelText("Carregar arquivo KML ou KMZ"), { target: { files: [arquivo(conteudo)] } });
    if (config?.categoria) fireEvent.change(screen.getByPlaceholderText("Cód. de integração da categoria"), { target: { value: config.categoria } });
    if (config?.grupo) fireEvent.change(screen.getByPlaceholderText("Cód. de integração do grupo"), { target: { value: config.grupo } });
    fireEvent.click(screen.getByRole("button", { name: "Converter arquivo" }));
  }

  it("converte e baixa direto quando não há erro, com o nome do arquivo", async () => {
    const criado = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL: criado, revokeObjectURL: vi.fn() });
    const nomes: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { nomes.push(this.download); });
    await converter(kml(placemark("A", AREA)), { categoria: "C", grupo: "G" });
    await screen.findByText("1 de 1 registro(s) válidos para importar.");
    fireEvent.click(screen.getByRole("button", { name: "Baixar CSV" }));
    expect(nomes).toEqual(["areas_SSX.csv"]);
  });

  it("com erro, pergunta antes de baixar; lista os registros com problema", async () => {
    await converter(kml(placemark("Sem cat", AREA)));
    await screen.findByText("0 de 1 registro(s) válidos para importar.");
    expect(screen.getByText("Registros com erro/aviso (1)")).toBeTruthy();
    expect(screen.getByText("#1 · Sem cat")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Baixar KML" }));
    const aviso = await screen.findByRole("alertdialog", { name: "Tem registro com erro nessa parte" });
    fireEvent.click(within(aviso).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("edição manual: corrigir e aplicar atualiza o resumo; reverter volta ao original", async () => {
    await converter(kml(placemark("Sem cat", AREA)));
    await screen.findByText("0 de 1 registro(s) válidos para importar.");
    fireEvent.click(screen.getByRole("button", { name: "✎ Edição manual" }));
    const modal = await screen.findByRole("dialog", { name: "Edição manual — 1 registro(s)" });
    for (const [rotulo, valor] of [["Cod.categoria", "C"], ["Cod.grupo", "G"]]) {
      const campo = within(modal).getByLabelText(`${rotulo}, registro 1`);
      fireEvent.change(campo, { target: { value: valor } });
      fireEvent.blur(campo);
    }
    await waitFor(() => expect(within(modal).getByText("OK")).toBeTruthy());
    fireEvent.click(within(modal).getByRole("button", { name: "Aplicar alterações" }));
    expect(within(modal).getByRole("status").textContent).toContain("1 registro(s) pronto(s) para importar.");
    expect(screen.getByText("1 de 1 registro(s) válidos para importar.")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Reverter para original" }));
    expect(screen.getByText("0 de 1 registro(s) válidos para importar.")).toBeTruthy();
    expect((within(modal).getByLabelText("Cod.categoria, registro 1") as HTMLInputElement).value).toBe("");
  });
});
