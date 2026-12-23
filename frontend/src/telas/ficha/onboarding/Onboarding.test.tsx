import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataLocalIso } from "../historicoDados";
import { AbaOnboarding, type PropsOnboarding } from "./AbaOnboarding";
import {
  concluidosNoRascunho, estadoMarcos, iniciarMarcos, podeSairMarcos, rascunhoInicial, zerarMarcos, type ClienteMarcosFicha,
} from "./marcosFicha";
import { definirDadosApp } from "../../../dadosApp";

const CHECKLIST = {
  "marco-1": [{ id: "m1-a", texto: "Criar acesso" }],
  "marco-2": [{ id: "m2-a", texto: "Primeiro relatório" }, { id: "m2-b", texto: "Reunião de valor" }],
  "marco-3": [{ id: "m3-a", texto: "Expandir uso" }],
  "marco-4": [],
  "marco-5": [{ id: "m5-a", texto: "Indicar a Systemsat" }],
};
const diasAtras = (n: number) => dataLocalIso(Date.now() - n * 86400000);
const HOJE = dataLocalIso(Date.now());
const brDe = (iso: string) => iso.split("-").reverse().join("/");

function cliente(extra: Partial<ClienteMarcosFicha> = {}): ClienteMarcosFicha {
  return {
    id: 7, idcentral: "123", data_entrada: diasAtras(10), etapa: "marco-2",
    marcos_concluidos: ["marco-1"], marcos_concluidos_manual: [], marcos_concluidos_em: { "marco-1": diasAtras(5) },
    marcos_itens_feitos: ["m1-a", "m2-a"], marcos_itens_datas: { "m1-a": diasAtras(5), "m2-a": diasAtras(1) },
    marcos_itens_extras: { "marco-2": [{ id: "e1", texto: "Treinar o João" }] },
    ...extra,
  };
}
function props(extra: Partial<PropsOnboarding> = {}): PropsOnboarding {
  return { implantacao: cliente(), cancelado: false, acoes: { recarregar: vi.fn() }, ...extra };
}
function abrir(p = props()) {
  if (p.implantacao) iniciarMarcos(p.implantacao);
  return render(<AbaOnboarding {...p} />);
}
const botaoMarco = (n: number) => screen.getAllByRole("button").find((b) => b.classList.contains("modal-sidebar-subitem") && b.textContent!.startsWith(`Marco ${n}`))!;

beforeEach(() => {
  zerarMarcos();
  definirDadosApp({ checklistMarcosPadrao: CHECKLIST });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("regras dos marcos na Ficha", () => {
  it("cliente de antes do checklist: a etapa vira conclusão manual", () => {
    const r = rascunhoInicial({ id: 1, etapa: "marco-3", marcos_concluidos_manual: null, marcos_concluidos: [] });
    expect([...r.manual]).toEqual(["marco-1", "marco-2"]);
    expect([...rascunhoInicial({ id: 1, etapa: "concluido" }).manual]).toHaveLength(5);
  });

  it("marco salvo como concluído que não fecharia pelo checklist atual vira manual", () => {
    const r = rascunhoInicial({ id: 1, marcos_concluidos_manual: [], marcos_concluidos: ["marco-3"], marcos_itens_feitos: [] });
    expect(r.manual.has("marco-3")).toBe(true);
    // Marco sem itens só conclui marcado à mão.
    expect(concluidosNoRascunho(rascunhoInicial({ id: 1, marcos_concluidos_manual: [] }))).toEqual([]);
  });
});

describe("aba Onboarding", () => {
  it("sem registro de Implantação mostra o aviso", () => {
    render(<AbaOnboarding {...props({ implantacao: null })} />);
    expect(screen.getByText("Esse cliente não tem registro em Implantação.")).toBeTruthy();
  });

  it("lista dos marcos com prazo, conclusão e progresso; abre no marco da etapa", () => {
    abrir();
    const m1 = botaoMarco(1);
    expect(within(m1).getByText("✓")).toBeTruthy();
    expect(within(m1).getByText(`Concluído em ${brDe(diasAtras(5))} (dia 5)`)).toBeTruthy();
    const m2 = botaoMarco(2);
    expect(m2.className).toContain("ativo");
    expect(within(m2).getByText("Faltam 11 dias")).toBeTruthy();
    expect(within(m2).getByText("1/3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Marco 2 · Quick Win e Primeiro Valor Percebido" })).toBeTruthy();
    const prazo = new Date(Date.now() - 10 * 86400000);
    prazo.setDate(prazo.getDate() + 21);
    expect(screen.getByText(`Implantação · dias 8–21 · 1 de 3 itens feitos · prazo: ${prazo.toLocaleDateString("pt-BR")}`)).toBeTruthy();
    // Item extra do cliente.
    expect(screen.getByText("Só deste cliente")).toBeTruthy();
    // Marco 4 sem itens.
    fireEvent.click(botaoMarco(4));
    expect(screen.getByText("Nenhum item neste marco.")).toBeTruthy();
  });

  it("marco atrasado e cliente cancelado (sem prazo nem atraso)", () => {
    abrir(props({ implantacao: cliente({ marcos_concluidos: [], marcos_itens_feitos: [], marcos_concluidos_em: {} }) }));
    const m1 = botaoMarco(1);
    expect(within(m1).getByText("Atrasado há 3 dias")).toBeTruthy();
    expect(within(m1).getByText("0/1").className).toContain("atrasado");
    document.body.innerHTML = "";
    zerarMarcos();
    abrir(props({ cancelado: true, implantacao: cliente({ marcos_concluidos: [], marcos_itens_feitos: [], marcos_concluidos_em: {} }) }));
    expect(within(botaoMarco(1)).queryByText(/Atrasado/)).toBeNull();
    expect(within(botaoMarco(2)).queryByText(/Faltam/)).toBeNull();
    expect(screen.queryByText(/prazo:/)).toBeNull();
  });

  it("marcar item pela linha carimba hoje; manual conclui; extra entra e sai", () => {
    abrir();
    fireEvent.click(screen.getByText("Reunião de valor"));
    expect((screen.getByLabelText("Data de finalização de Reunião de valor") as HTMLInputElement).value).toBe(HOJE.split("-").reverse().join("/"));
    expect(estadoMarcos().alterado).toBe(true);
    expect(within(botaoMarco(2)).getByText("2/3")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Adicionar item só para este cliente" }));
    const campo = screen.getByLabelText("Novo item só para este cliente");
    fireEvent.change(campo, { target: { value: "Ligar pro gestor" } });
    fireEvent.submit(campo.closest("form")!);
    expect(screen.getByText("Ligar pro gestor")).toBeTruthy();
    // Continua aberto para o próximo; Esc fecha.
    expect((screen.getByLabelText("Novo item só para este cliente") as HTMLInputElement).value).toBe("");
    fireEvent.keyDown(screen.getByLabelText("Novo item só para este cliente"), { key: "Escape" });
    expect(screen.queryByLabelText("Novo item só para este cliente")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remover Treinar o João" }));
    expect(screen.queryByText("Treinar o João")).toBeNull();

    fireEvent.click(screen.getByLabelText("Marcar este marco como concluído mesmo com itens pendentes"));
    expect(within(botaoMarco(2)).getByText("✓")).toBeTruthy();
    expect(within(botaoMarco(2)).getByText("Concluído · salve para registrar a data")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Finalizado em"), { target: { value: "2026-12-20" } });
    expect(within(botaoMarco(2)).getByText(/Concluído em 20\/12\/2026/)).toBeTruthy();
  });

  it("Salvar marcos manda o rascunho e pede para recarregar a Ficha", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    const p = props();
    abrir(p);
    fireEvent.click(screen.getByLabelText("Reunião de valor"));
    fireEvent.click(screen.getByRole("button", { name: "Salvar marcos" }));
    await waitFor(() => expect(p.acoes.recarregar).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("/api/clientes/7/marcos");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      itens_feitos: ["m1-a", "m2-a", "m2-b"],
      itens_extras: { "marco-1": [], "marco-2": [{ id: "e1", texto: "Treinar o João" }], "marco-3": [], "marco-4": [], "marco-5": [] },
      itens_datas_manual: { "m1-a": diasAtras(5), "m2-a": diasAtras(1), "m2-b": HOJE },
      concluidos_manual: [],
      concluidos_em_manual: { "marco-1": diasAtras(5) },
    });
    expect(estadoMarcos().alterado).toBe(false);
  });

  it("erro ao salvar avisa e mantém o rascunho", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: false, error: "sem permissão" })));
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    const p = props();
    abrir(p);
    fireEvent.click(screen.getByLabelText("Reunião de valor"));
    fireEvent.click(screen.getByRole("button", { name: "Salvar marcos" }));
    await waitFor(() => expect(alerta).toHaveBeenCalledWith("Erro ao salvar: sem permissão"));
    expect(p.acoes.recarregar).not.toHaveBeenCalled();
    expect(estadoMarcos().alterado).toBe(true);
  });

  it("remontar o mesmo cliente volta ao marco aberto; sair com alteração pergunta", () => {
    abrir();
    fireEvent.click(botaoMarco(3));
    act(() => iniciarMarcos(cliente()));
    expect(estadoMarcos().marco).toBe("marco-3");
    act(() => iniciarMarcos(cliente({ id: 8 })));
    expect(estadoMarcos().marco).toBe("marco-2");

    expect(podeSairMarcos()).toBe(true);
    fireEvent.click(screen.getByLabelText("Primeiro relatório"));
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(podeSairMarcos()).toBe(false);
    expect(podeSairMarcos()).toBe(true);
    expect(confirmar).toHaveBeenCalledWith("Há alterações nos marcos que ainda não foram salvas. Descartar?");
    expect(estadoMarcos().rascunho!.feitos.has("m2-a")).toBe(true);
  });
});
