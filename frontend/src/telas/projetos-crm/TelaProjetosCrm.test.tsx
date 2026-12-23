import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelaProjetosCrm } from "./TelaProjetosCrm";
import type { Projeto } from "./dados";
import { abrirModalNovoProjeto } from "../ficha/projetos/ModalNovoProjeto";
import { abrirProjetoNaFicha } from "../ficha/tela/estadoFicha";

vi.mock("../ficha/projetos/ModalNovoProjeto", () => ({ abrirModalNovoProjeto: vi.fn() }));
vi.mock("../ficha/tela/estadoFicha", () => ({ abrirProjetoNaFicha: vi.fn() }));

const PROJETOS: Projeto[] = [
  {
    id: 1, cliente_id: 1, titulo: "Troca de rastreadores", status: "em_andamento", ativo: true, progresso: 40,
    prazo: "2026-01-10", prazo_vencido: true, qtd_placas: 12,
    cliente: { id: 1, idcentral: "10", cliente: "Acme", tem_implantacao: false, estagio: "ongoing", csm: "Ana", vendedor: "Rui" },
  },
  {
    id: 2, cliente_id: 2, titulo: "Instalação", status: "paralisado", ativo: true, progresso: 0, motivo_parado: "Aguardando cliente",
    sem_movimentacao: true, dias_sem_movimentacao: 20,
    cliente: { id: 2, idcentral: "20", cliente: "Beta", tem_implantacao: true, implantado: false, implantador: "Caio" },
  },
  {
    id: 3, cliente_id: 1, titulo: "Antigo", status: "concluido", ativo: false, progresso: 100, data_fim: "2026-02-01",
    cliente: { id: 1, idcentral: "10", cliente: "Acme", tem_implantacao: false },
  },
];

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

const kpi = (rotulo: string) =>
  screen.getByText(rotulo, { selector: ".churn-kpi-label" }).closest(".churn-kpi-card")!.querySelector(".churn-kpi-valor")!.textContent;
const select = (rotulo: string) =>
  screen.getByText(rotulo, { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;

let projetosResposta: Projeto[];

beforeEach(() => {
  projetosResposta = PROJETOS;
  document.body.dataset.usuarioPerfil = "operacao";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    if (u.startsWith("/api/responsaveis-filtro")) return resposta({ ok: true, nomes: [] });
    if (u === "/api/clientes") {
      return resposta({ ok: true, clientes: [
        { id: 5, cliente: "Delta", idcentral: "50", tem_implantacao: false, projetos_ativos: 1 },
        { id: 6, cliente: "Churnado", idcentral: "60", em_churn: true },
      ] });
    }
    return resposta({ ok: true, projetos: projetosResposta, dias_sem_movimentacao: 15 });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("TelaProjetosCrm", () => {
  it("mostra KPIs e cartões com os dados do cliente", async () => {
    render(<TelaProjetosCrm />);
    await screen.findByText("Troca de rastreadores");
    expect(kpi("Projetos filtrados")).toBe("3");
    expect(kpi("Em andamento")).toBe("1");
    expect(kpi("Sem movimentação")).toBe("1");
    expect(kpi("Prazo vencido")).toBe("1");
    const beta = screen.getByText("Instalação").closest("article")!;
    expect(within(beta).getByText("Implantação")).toBeTruthy();
    expect(within(beta).getByText("Caio")).toBeTruthy();
    expect(within(beta).getByText("Sem movimentação há 20 dias")).toBeTruthy();
    expect(within(beta).getByText("Parado: Aguardando cliente")).toBeTruthy();
    const antigo = screen.getByText("Antigo").closest("article")!;
    expect(antigo.className).toContain("encerrado");
    expect(within(antigo).getByText("01/02/2026")).toBeTruthy();
  });

  it("filtro de status com alerta recalcula KPIs; sem resultado mostra o vazio", async () => {
    render(<TelaProjetosCrm />);
    await screen.findByText("Troca de rastreadores");
    fireEvent.change(select("Status"), { target: { value: "prazo_vencido" } });
    expect(kpi("Projetos filtrados")).toBe("1");
    expect(screen.queryByText("Instalação")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Projeto ou cliente..."), { target: { value: "zzz" } });
    expect(screen.getByText("Nenhum projeto com esses filtros")).toBeTruthy();
    // Filtros ficam guardados entre montagens (de propósito): limpa para os próximos testes.
    fireEvent.change(screen.getByPlaceholderText("Projeto ou cliente..."), { target: { value: "" } });
    fireEvent.change(select("Status"), { target: { value: "" } });
  });

  it("sem projetos cadastrados", async () => {
    projetosResposta = [];
    render(<TelaProjetosCrm />);
    expect(await screen.findByText("Nenhum projeto cadastrado")).toBeTruthy();
  });

  it("clique e Enter no cartão abrem o projeto na Ficha", async () => {
    const abrir = vi.mocked(abrirProjetoNaFicha);
    abrir.mockClear();
    render(<TelaProjetosCrm />);
    const cartao = (await screen.findByText("Troca de rastreadores")).closest("article")!;
    fireEvent.click(cartao);
    fireEvent.keyDown(cartao, { key: "Enter" });
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(abrir.mock.calls[0][0].id).toBe(1);
  });

  it("+ Novo projeto: escolhe o cliente (sem churn) e abre o modal; ao criar, abre o projeto", async () => {
    const abrir = vi.mocked(abrirProjetoNaFicha);
    abrir.mockClear();
    const novo = vi.mocked(abrirModalNovoProjeto);
    render(<TelaProjetosCrm />);
    await screen.findByText("Troca de rastreadores");
    fireEvent.click(screen.getByRole("button", { name: "+ Novo projeto" }));
    const item = await screen.findByRole("button", { name: /Delta/ });
    expect(screen.getByText("IdCentral 50 · Onboarding · 1 projeto ativo")).toBeTruthy();
    expect(screen.queryByText("Churnado")).toBeNull();
    fireEvent.click(item);
    expect(screen.queryByText("Escolha o cliente.", { exact: false })).toBeNull();
    expect(novo).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), expect.any(Function));
    const aoCriar = novo.mock.calls[0][1]!;
    aoCriar({ id: 99, titulo: "Novo" } as Projeto, { id: 5, idcentral: "50" });
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ id: 99, cliente: expect.objectContaining({ id: 5 }) }));
  });

  it("Visualização não vê + Novo projeto", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<TelaProjetosCrm />);
    await screen.findByText("Troca de rastreadores");
    expect(screen.queryByRole("button", { name: "+ Novo projeto" })).toBeNull();
  });
});
