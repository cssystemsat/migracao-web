import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelaDashboard } from "./TelaDashboard";
import {
  caminhoSuave, classeVariacao, contarFlagsCarteira, dataSimples, escalaGrafico, naCarteira, numero, rotuloStatusFlag,
  type CardIndicador,
} from "./indicadores";
import { aplicarTema, irParaFicha } from "../../acoesApp";
import { listasClientesConhecidas } from "../../casca/listasClientes";

vi.mock("../painel-contatos/PainelContatos", () => ({ PainelContatos: ({ responsavel }: { responsavel: string }) => <section>contatos de {responsavel}</section> }));
vi.mock("../painel-urs/PainelUrsQueda", () => ({ PainelUrsQueda: () => null }));

const CARD_FLAGS: CardIndicador = {
  chave: "flags", titulo: "Clientes em flag", meta: { valor: 10, texto: "até 10" }, status: "ruim", valor: 1234.5, unidade: "clientes",
  variacao: 12, melhor: "menor", lista: "red", forma: "degraus",
  serie: [{ rotulo: "01/12", valor: 8 }, { rotulo: "10/12", valor: 12 }],
  subs: [{ rotulo: "Yellow", valor: 3, lista: "yellow" }, { rotulo: "Tempo médio", valor: 4.25, unidade: "dias", variacao: -5, melhor: "menor" }],
  listas: {
    red: [{ cliente: "Acme", idcentral: "100", aberta_em: "2026-12-01", dias: 1, responsavel: "Ana", status: "tratativa", problema: "Atraso" }],
    yellow: [],
  },
  detalhe: "Atualizado a cada 5 min",
};
const CARD_ERRO: CardIndicador = { chave: "nps", titulo: "NPS", unidade: "", erro: "Sem dados do NPS." };
const CARD_VAZIO: CardIndicador = { chave: "cobertura", titulo: "Cobertura", unidade: "%", valor: null, variacao: null, serie: [] };

let indicadores: unknown;
beforeEach(() => {
  document.body.dataset.usuarioResponsavel = "Ana";
  indicadores = { ok: true, cards: [CARD_FLAGS, CARD_ERRO, CARD_VAZIO] };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada) => {
    const url = String(entrada);
    const json = (o: unknown) => new Response(JSON.stringify(o));
    if (url === "/api/dashboard/indicadores") return json(indicadores);
    if (url === "/api/dashboard") return json({ ok: true, total_veiculos: 4, por_status: { Aguardando: 1, Migrado: 3 } });
    if (url === "/api/clientes") {
      return json({ ok: true, clientes: [
        { estagio: "ongoing", csm: "Ana", flag: "Red Flag" },
        { estagio: "onboarding", implantador: "Ana", csm: "Caio", flag: "Yellow Flag" },
        { estagio: "ongoing", csm: "Ana", flag: "Black Flag", em_churn: true },
        { estagio: "ongoing", csm: "Caio", flag: "Red Flag" },
      ] });
    }
    return json({ ok: false });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.body.dataset.usuarioResponsavel;
  document.body.className = "";
});

describe("indicadores", () => {
  it("formata, colore a variação e monta a curva", () => {
    expect(numero(1234.56)).toBe("1.234,6");
    expect(numero(null)).toBe("–");
    expect(classeVariacao(5)).toBe("bom");
    expect(classeVariacao(5, "menor")).toBe("ruim");
    expect(classeVariacao(0)).toBe("");
    expect(caminhoSuave([[0, 0], [10, 10], null, [20, 5]])).toBe("M0,0 C1.6666666666666667,1.6666666666666667 8.333333333333334,8.333333333333334 10,10M20,5");
    expect(dataSimples("2026-12-01T10:00")).toBe("01/12/2026");
    expect(rotuloStatusFlag("tratativa")).toBe("Em tratativa");
    expect(rotuloStatusFlag("outro")).toBe("outro");
  });

  it("escala começa no zero quando o menor é menos da metade do maior; degraus vão até a borda", () => {
    const e = escalaGrafico({ ...CARD_FLAGS, meta: null, serie: [{ rotulo: "a", valor: 2 }, { rotulo: "b", valor: 10 }] })!;
    expect([e.min, e.max]).toEqual([0, 10]);
    expect(e.caminho.endsWith("H292")).toBe(true);
    expect(escalaGrafico({ ...CARD_FLAGS, serie: [{ rotulo: "a", valor: null }] })).toBeNull();
  });

  it("carteira: em implantação conta Implantador e CS; depois só o CS; cancelado fica fora", () => {
    expect(naCarteira({ estagio: "onboarding", implantador: "Ana", csm: "Caio" }, "Ana")).toBe(true);
    expect(naCarteira({ estagio: "onboarding", implantado: true, implantador: "Ana", csm: "Caio" }, "Ana")).toBe(false);
    expect(naCarteira({ estagio: "ongoing", implantador: "Ana", csm: "Caio" }, "Ana")).toBe(false);
    expect(contarFlagsCarteira([
      { estagio: "ongoing", csm: "Ana", flag: "Red Flag" },
      { estagio: "ongoing", csm: "Ana", flag: "Red Flag", churn: true },
    ], "Ana")).toEqual({ "Yellow Flag": 0, "Red Flag": 1, "Black Flag": 0 });
  });
});

describe("TelaDashboard", () => {
  it("mostra os indicadores, os cards de baixo e a coluna lateral", async () => {
    render(<TelaDashboard />);
    const card = (await screen.findByRole("heading", { name: /Clientes em flag/ })).closest("article")!;
    expect(within(card).getByText("(meta: até 10)")).toBeTruthy();
    expect(within(card).getByText("1.234,5")).toBeTruthy();
    expect(within(card).getByText("+12%").className).toBe("kpi-variacao ruim");
    expect(within(card).getByText("4,3 dias")).toBeTruthy();
    expect(within(card).getByText("01/12 – agora")).toBeTruthy();
    expect(screen.getByText("Sem dados do NPS.")).toBeTruthy();
    expect(screen.getByText("Sem histórico ainda")).toBeTruthy();
    expect(await screen.findByText("Red Flag: 1")).toBeTruthy();
    expect(screen.getByText("Yellow Flag: 1")).toBeTruthy();
    expect(screen.queryByText(/Black Flag/)).toBeNull();
    expect(screen.getByText("3 (75.0%)")).toBeTruthy();
    expect(listasClientesConhecidas()[0]).toEqual(expect.arrayContaining([expect.objectContaining({ csm: "Caio" })]));
    expect(screen.getByText("contatos de Ana")).toBeTruthy();
  });

  it("o número abre a lista; a linha abre a Ficha", async () => {
    const ficha = vi.fn();
    vi.mocked(irParaFicha).mockImplementation(ficha as never);
    render(<TelaDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: /1\.234,5/ }));
    const modal = screen.getByRole("dialog");
    expect(within(modal).getByText("Red flags abertas · 1 cliente")).toBeTruthy();
    expect(within(modal).getByText("01/12/2026")).toBeTruthy();
    expect(within(modal).getByText("Em tratativa")).toBeTruthy();
    fireEvent.click(within(modal).getByText("Acme"));
    expect(ficha).toHaveBeenCalledWith("100");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: /Yellow/ }), { key: "Enter" });
    expect(screen.getByText("Yellow flags abertas · 0 clientes")).toBeTruthy();
  });

  it("Modo TV liga a camada e sai com Esc; o botão noturno troca o tema", async () => {
    const tema = vi.fn();
    vi.mocked(aplicarTema).mockImplementation(tema as never);
    render(<TelaDashboard />);
    await screen.findByRole("heading", { name: /Clientes em flag/ });
    act(() => { fireEvent.click(screen.getByRole("button", { name: "Modo TV" })); });
    expect(document.body.classList.contains("modo-tv")).toBe(true);
    act(() => { fireEvent.mouseMove(document); });
    expect(document.body.classList.contains("modo-tv-mouse")).toBe(true);
    act(() => { fireEvent.keyDown(document, { key: "Escape" }); });
    expect(document.body.classList.contains("modo-tv")).toBe(false);
    fireEvent.click(screen.getAllByRole("button", { name: /Modo noturno/ })[0]);
    expect(tema).toHaveBeenCalledWith(true);
    act(() => { document.documentElement.setAttribute("data-theme", "dark"); });
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Modo claro/ })).toHaveLength(2));
    document.documentElement.removeAttribute("data-theme");
  });

  it("falha nos indicadores mostra o erro", async () => {
    indicadores = { ok: false, error: "Banco fora" };
    render(<TelaDashboard />);
    expect(await screen.findByText("Não foi possível carregar os indicadores: Banco fora")).toBeTruthy();
  });
});
