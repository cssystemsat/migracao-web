import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataLocalIso } from "../historicoDados";
import { AbaMigracao, separarMigracoes, type MigracaoFicha, type PropsMigracao } from "./AbaMigracao";
import { abrirTelaVeiculos } from "../../migracao/veiculos/TelaVeiculos";

vi.mock("../../migracao/veiculos/TelaVeiculos", () => ({ abrirTelaVeiculos: vi.fn() }));

const CLIENTE = { id: 7, idcentral: "123", cliente: "Rastreia Já" };
const diasAtras = (n: number) => dataLocalIso(Date.now() - n * 86400000);

const ATIVA: MigracaoFicha = {
  id: 30, status: "em_andamento", etapa: "comando_enviado", plataforma_origem: "Plataforma X",
  percentual_migracao: 40, data_inicio: diasAtras(12), link_planilha: "https://planilha/30",
  link_acesso_origem: "https://origem", login_acesso_origem: "usuario1", senha_acesso_origem: "segredo",
};
const CONCLUIDA: MigracaoFicha = {
  id: 10, status: "concluida", resultado: "concluida_pendencias", plataforma_origem: "Antiga",
  data_inicio: "2026-01-01", data_fim: "2026-01-11", encerrado_por: "Duda",
  resumo: "Correu bem", pendencias: "3 veículos sem sinal",
  snapshot_encerramento: { veiculos_validos: 50, comunicando: 47, nao_comunicando: 3, sem_rastreador: 0, percentual_migracao: 94, link_planilha: "https://planilha/10" },
};
const CANCELADA: MigracaoFicha = {
  id: 20, status: "cancelada", plataforma_origem: "Outra", data_inicio: "2026-05-01", data_fim: "2026-05-03", motivo: "",
};

type Rota = { metodo: string; url: RegExp; resposta: unknown };
let rotas: Rota[] = [];
let chamadas: { metodo: string; url: string; corpo: unknown }[] = [];

beforeEach(() => {
  rotas = [];
  chamadas = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const metodo = init?.method || "GET";
    chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const rota = rotas.find((r) => r.metodo === metodo && r.url.test(url));
    return new Response(JSON.stringify(rota ? rota.resposta : { ok: false, error: "sem rota" }));
  });
  vi.spyOn(window, "alert").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function props(extra: Partial<PropsMigracao> = {}): PropsMigracao {
  return {
    implantacao: CLIENTE, migracoes: [ATIVA, CANCELADA, CONCLUIDA], subAba: "ativa",
    acoes: {
      subAbaMudou: vi.fn(), iniciarMigracao: vi.fn(), recarregar: vi.fn(), abrirInformacoes: vi.fn(),
    },
    ...extra,
  };
}

describe("aba Migração da Ficha", () => {
  it("separa a ativa e ordena as encerradas da mais recente para a mais antiga", () => {
    const { ativa, encerradas } = separarMigracoes([CONCLUIDA, ATIVA, CANCELADA]);
    expect(ativa?.id).toBe(30);
    expect(encerradas.map((m) => m.id)).toEqual([20, 10]);
  });

  it("sem cadastro mostra o aviso", () => {
    render(<AbaMigracao {...props({ implantacao: null })} />);
    expect(screen.getByText(/não tem cadastro/)).toBeTruthy();
  });

  it("ativa: dados, resumo da planilha e ações que chamam o ficha.js", async () => {
    rotas.push({ metodo: "GET", url: /resumo-planilha$/, resposta: { ok: true, percentual_migracao: 55, resumo_modelos: [{ modelo: "GT06", percentual: "80", total: 10 }] } });
    const p = props();
    render(<AbaMigracao {...p} />);
    expect(screen.getByText("Comando enviado")).toBeTruthy();
    expect(screen.getByText("12 dias")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Histórico (2)" })).toBeTruthy();
    expect(await screen.findByText("GT06")).toBeTruthy();
    expect(screen.getByText("55%")).toBeTruthy();
    expect(chamadas[0].url).toBe("/api/clientes/7/migracoes/30/resumo-planilha");

    fireEvent.click(screen.getByRole("button", { name: "Ver veículos" }));
    expect(abrirTelaVeiculos).toHaveBeenLastCalledWith({ clienteId: 7, migracaoId: 30, titulo: "Rastreia Já" });
    fireEvent.click(screen.getByRole("button", { name: "Informações da migração" }));
    expect(p.acoes.abrirInformacoes).toHaveBeenCalledWith(ATIVA);
  });

  it("importar da planilha atualiza o resumo e o progresso", async () => {
    rotas.push({ metodo: "GET", url: /resumo-planilha$/, resposta: { ok: true, resumo_modelos: [] } });
    rotas.push({ metodo: "POST", url: /importar-planilha$/, resposta: { ok: true, importados: 5, qtd_clientes: 2, qtd_placas: 5, percentual_migracao: 70, resumo_modelos: [{ modelo: "ST310" }] } });
    render(<AbaMigracao {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Importar da planilha" }));
    expect(await screen.findByText("ST310")).toBeTruthy();
    expect(screen.getByText("70%")).toBeTruthy();
    expect(window.alert).toHaveBeenCalledWith("Importação concluída: 5 veículo(s) (2 cliente(s), 5 placa(s)).");
  });

  it("sem planilha: não busca resumo nem mostra Importar e avisa ao abrir", () => {
    render(<AbaMigracao {...props({ migracoes: [{ ...ATIVA, link_planilha: null }] })} />);
    expect(screen.queryByRole("button", { name: "Importar da planilha" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Planilha de Migração" }));
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining("Nenhuma planilha vinculada"));
    expect(chamadas).toHaveLength(0);
  });

  it("acesso à origem: senha mascarada até clicar no olho", () => {
    rotas.push({ metodo: "GET", url: /resumo-planilha$/, resposta: { ok: true } });
    render(<AbaMigracao {...props()} />);
    expect(screen.getByText("usuario1")).toBeTruthy();
    expect(screen.queryByText("segredo")).toBeNull();
    fireEvent.click(screen.getByTitle("Mostrar/ocultar"));
    expect(screen.getByText("segredo")).toBeTruthy();
  });

  it("cancelar pede confirmação e motivo e volta para o Histórico", async () => {
    rotas.push({ metodo: "GET", url: /resumo-planilha$/, resposta: { ok: true } });
    rotas.push({ metodo: "POST", url: /cancelar$/, resposta: { ok: true } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(window, "prompt").mockReturnValue("Desistiu");
    const p = props();
    render(<AbaMigracao {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar migração" }));
    await waitFor(() => expect(p.acoes.recarregar).toHaveBeenCalledWith("historico"));
    expect(chamadas.find((c) => c.metodo === "POST")).toMatchObject({ url: "/api/clientes/7/migracoes/30/cancelar", corpo: { motivo: "Desistiu" } });
  });

  it("finalizar valida o formulário e envia", async () => {
    rotas.push({ metodo: "GET", url: /resumo-planilha$/, resposta: { ok: true } });
    rotas.push({ metodo: "POST", url: /finalizar$/, resposta: { ok: true, aviso: "Veículos sem sinal." } });
    const p = props();
    render(<AbaMigracao {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Finalizar migração" }));
    const modal = screen.getByRole("dialog");
    expect(within(modal).getByText("Finalizar migração — Rastreia Já")).toBeTruthy();
    const enviar = within(modal).getByRole("button", { name: "Finalizar migração" });

    fireEvent.click(enviar);
    expect(window.alert).toHaveBeenLastCalledWith("Escolha o resultado da migração.");
    fireEvent.click(within(modal).getByLabelText(/com pendências/));
    fireEvent.change(within(modal).getByPlaceholderText(/Como foi o processo/), { target: { value: "Tudo migrado" } });
    fireEvent.click(enviar);
    expect(window.alert).toHaveBeenLastCalledWith("Descreva as pendências encontradas.");
    fireEvent.change(within(modal).getByPlaceholderText(/O que ficou pendente/), { target: { value: "2 placas" } });
    fireEvent.click(enviar);

    await waitFor(() => expect(p.acoes.recarregar).toHaveBeenCalledWith("historico"));
    expect(window.alert).toHaveBeenLastCalledWith("Veículos sem sinal.");
    expect(chamadas.find((c) => c.metodo === "POST")?.corpo).toEqual({
      resultado: "concluida_pendencias", resumo: "Tudo migrado", pendencias: "2 placas", data_fim: dataLocalIso(Date.now()),
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sem migração ativa: botão Iniciar chama a ação do ficha.js", () => {
    const p = props({ migracoes: [CONCLUIDA] });
    render(<AbaMigracao {...p} />);
    expect(screen.getByText("As migrações anteriores (1) estão na aba Histórico.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Iniciar migração" }));
    expect(p.acoes.iniciarMigracao).toHaveBeenCalled();
  });

  it("histórico: cards numerados com números congelados, motivo e planilha usada", () => {
    const p = props({ subAba: "historico" });
    render(<AbaMigracao {...p} />);
    const cards = screen.getAllByRole("article");
    expect(within(cards[0]).getByText("Migração 2 · Outra")).toBeTruthy();
    expect(within(cards[0]).getByText("Cancelada")).toBeTruthy();
    expect(within(cards[0]).getByText("Não informado.")).toBeTruthy();
    const antiga = cards[1];
    expect(within(antiga).getByText("Concluída com pendências")).toBeTruthy();
    expect(within(antiga).getByText("01/01/2026 → 11/01/2026 (10 dias) · finalizada por Duda")).toBeTruthy();
    expect(within(antiga).getByText("47")).toBeTruthy();
    expect(within(antiga).getByText("94%")).toBeTruthy();
    expect(within(antiga).getByRole("link", { name: "Planilha usada" }).getAttribute("href")).toBe("https://planilha/10");
    fireEvent.click(within(antiga).getByRole("button", { name: "Ver veículos" }));
    expect(abrirTelaVeiculos).toHaveBeenLastCalledWith({ clienteId: 7, migracaoId: 10, titulo: "Rastreia Já (Migração 1)", somenteLeitura: true });
  });

  it("trocar de sub-aba avisa o ficha.js", () => {
    rotas.push({ metodo: "GET", url: /resumo-planilha$/, resposta: { ok: true } });
    const p = props();
    render(<AbaMigracao {...p} />);
    fireEvent.click(screen.getByRole("tab", { name: "Histórico (2)" }));
    expect(p.acoes.subAbaMudou).toHaveBeenCalledWith("historico");
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });
});
