import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TelaContatos } from "./TelaContatos";
import { irParaFicha } from "../../acoesApp";

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

let proximoId = 1;
function cliente(nome: string, resp: string, dias: number | null, nota: number, extra: Record<string, unknown> = {}) {
  const id = proximoId++;
  return {
    cliente_id: id, idcentral: `id-${id}`, cliente: nome, csm: resp, implantador: "", responsavel: resp,
    grupo: "ongoing", ultimo_contato: dias === null ? null : "2026-11-01", ultimo_por: "Bia", ultima_nota: "ligou",
    ultima_origem: "app", dias, prazo: 10, status: dias === null ? "critico" : dias > 10 ? "vermelho" : "verde",
    em_dia: dias !== null && dias <= 10, adiamento: null,
    urgencia: { nota, fatores: [{ chave: "tempo", rotulo: "Tempo", texto: `fator ${nome}`, valor: 0.5, peso: 40, contribuicao: 20 }] },
    ...extra,
  };
}

const METRICA = (responsavel: string) => ({
  responsavel, carteira: 4, em_dia: 2, pct_em_dia: 50, contatados_semana: 1, pct_semana: 25,
  contatados_mes: 2, pct_mes: 50, meta_atingida: false,
});

function simular(contatos: unknown[], extra: Record<string, unknown> = {}, cobertura: Record<string, unknown> = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada) => {
    const url = String(entrada);
    if (url === "/api/contatos") {
      return json({ ok: true, contatos, eu: "Ana", responsaveis: ["Ana", "Bia", "Caio"], pode_supervisionar: true,
        hoje: "2026-12-11", ...extra });
    }
    if (url.startsWith("/api/contatos/adiados")) {
      return json({ ok: true, adiados: (contatos as { adiamento: unknown }[]).filter((c) => c.adiamento) });
    }
    if (url.startsWith("/api/contatos/cobertura")) {
      const implantacao = cobertura.fechada ? ["Sem implantador"] : [];
      const grupo = (linhas: string[]) => ({ rotulo: "", linhas: linhas.map(METRICA), total: METRICA("TOTAL") });
      return json({ ok: true, grupos: { implantacao: grupo(implantacao), onboarding: grupo(["Ana"]), ongoing: grupo(["Bia", "Sem responsável"]) },
        geral: METRICA("Geral"), metas: { em_dia: 90, semana: 25, mes: 90 }, semana_inicio: "2026-12-07",
        semana_fim: "2026-12-13", semana_atual: "2026-12-07", fechada: false, ...cobertura });
    }
    return json({ ok: false }, 404);
  });
}

const LISTA = () => [
  cliente("Alfa", "Ana", 5, 30),
  cliente("Beta", "Ana", null, 80),
  cliente("Gama", "Bia", 20, 50),
  cliente("Delta", "Ana", 15, 10),
];
const nomes = () => screen.getAllByRole("row").slice(1).map((l) => l.querySelector(".contatos-link")?.textContent);
const filtro = (rotulo: string) => screen.getByRole("combobox", { name: rotulo });
const switchModo = (nome: string) => within(screen.getByRole("group", { name: "Ordenar por" })).getByRole("button", { name: nome });

describe("TelaContatos", () => {
  beforeEach(() => {
    localStorage.clear();
    proximoId = 1;
  });

  it("padrão: responsável = usuário logado (já selecionado) e ordem por urgência", async () => {
    simular(LISTA());
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    expect(nomes()).toEqual(["Beta", "Alfa", "Delta"]);
    expect(switchModo("Urgência")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("columnheader", { name: /^Urgência/ })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByText("fator Beta")).toBeInTheDocument();
    expect(filtro("Responsável")).toHaveValue("Ana");
    expect(screen.queryByRole("button", { name: /^Filtrar / })).not.toBeInTheDocument();
  });

  it("barra de filtros (modelo antigo): Responsável troca a lista; Todos mostra todos", async () => {
    simular(LISTA());
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.change(filtro("Responsável"), { target: { value: "Bia" } });
    expect(nomes()).toEqual(["Gama"]);
    fireEvent.change(filtro("Responsável"), { target: { value: "" } });
    expect(nomes()).toHaveLength(4);
  });

  it("filtros iniciais do painel; Busca e Status na barra", async () => {
    simular(LISTA());
    render(<TelaContatos filtrosIniciais={{ responsavel: "", status: "atrasados" }} />);
    await screen.findByText("Gama");
    expect(nomes()).toEqual(["Beta", "Gama", "Delta"]);
    expect(filtro("Status")).toHaveValue("atrasados");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "id-3" } });
    expect(nomes()).toEqual(["Gama"]);
  });

  it("switch Tempo = ordem atraso-desc sem coluna; cabeçalho Dias ordena pelos dias e desmarca o switch", async () => {
    simular(LISTA(), { eu: "" });
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.click(switchModo("Tempo"));
    // dias ÷ prazo: Nunca, 20/10, 15/10, 5/10.
    expect(nomes()).toEqual(["Beta", "Gama", "Delta", "Alfa"]);
    expect(localStorage.getItem("contatosOrdem")).toBe("atraso-desc");
    expect(switchModo("Tempo")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("columnheader").filter((th) => th.getAttribute("aria-sort") !== "none"
      && th.hasAttribute("aria-sort"))).toEqual([]);
    expect(screen.queryByText("fator Beta")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Dias/ }));
    // Dias puros, do maior para o menor; Nunca (sem dias) no fim.
    expect(nomes()).toEqual(["Gama", "Delta", "Alfa", "Beta"]);
    expect(localStorage.getItem("contatosOrdem")).toBe("dias-desc");
    expect(switchModo("Tempo")).toHaveAttribute("aria-pressed", "false");
    expect(switchModo("Urgência")).toHaveAttribute("aria-pressed", "false");
  });

  it("aceita o valor antigo do localStorage (tempo = atraso-desc)", async () => {
    localStorage.setItem("contatosOrdem", "tempo");
    simular(LISTA(), { eu: "" });
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    expect(switchModo("Tempo")).toHaveAttribute("aria-pressed", "true");
    expect(nomes()).toEqual(["Beta", "Gama", "Delta", "Alfa"]);
  });

  it("sem ninguém cobrado: 'Sem implantador' e 'Sem responsável' filtram a lista", async () => {
    simular([...LISTA(), cliente("Novo", "Sem implantador", 1, 5), cliente("Solto", "Sem responsável", 1, 5)]);
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.change(filtro("Responsável"), { target: { value: "Sem implantador" } });
    expect(nomes()).toEqual(["Novo"]);
    fireEvent.change(filtro("Responsável"), { target: { value: "Sem responsável" } });
    expect(nomes()).toEqual(["Solto"]);
  });

  it("semana fechada com foto da regra antiga: aviso e linha Sem implantador que abre a lista", async () => {
    simular([...LISTA(), cliente("Novo", "Sem implantador", 1, 5, { grupo: "implantacao" })], {},
      { fechada: true, foto: true, regra_antiga: true });
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    expect(screen.queryByText(/contava para o implantador e para o CS/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Cobertura de Base" }));
    expect(await screen.findByText(/contava para o implantador e para o CS/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sem implantador" }));
    expect(nomes()).toEqual(["Novo"]);
  });

  it("nome abre a Ficha; Adiar abre o próprio popover", async () => {
    simular(LISTA());
    render(<TelaContatos />);
    fireEvent.click(await screen.findByRole("button", { name: "Alfa" }));
    expect(irParaFicha).toHaveBeenCalledWith("id-1");
    const adiar = screen.getByRole("button", { name: "Adiar Alfa" });
    fireEvent.click(adiar);
    expect(adiar).toHaveAttribute("aria-expanded", "true");
    expect(irParaFicha).toHaveBeenCalledTimes(1);
  });

  it("Adiados: com um responsável, só os dele", async () => {
    const ate = { id: 1, ate: "2026-12-20", motivo: "férias", usuario_nome: "Ana", criado_em: null };
    const fetch = simular([...LISTA(), cliente("Adiado Ana", "Ana", 3, 1, { adiamento: ate }),
      cliente("Adiado Caio", "Caio", 3, 1, { adiamento: ate }), cliente("Adiado Bia", "Bia", 3, 1, { adiamento: ate })]);
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.click(screen.getByRole("button", { name: "Adiados (1)" }));
    await screen.findByRole("dialog", { name: "Clientes adiados" });
    expect(fetch.mock.calls.map((c) => String(c[0])).some((u) => u.startsWith("/api/contatos/adiados"))).toBe(true);
  });

  it("Cobertura de Base: tabela por grupo com total; nome abre a Lista filtrada", async () => {
    simular(LISTA());
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.click(screen.getByRole("tab", { name: "Cobertura de Base" }));
    const secao = (await screen.findByRole("heading", { name: "Ongoing", level: 3 })).closest("section")!;
    const total = secao.querySelector("tr.total")!;
    expect(total).toHaveTextContent("TOTAL");
    expect(within(total as HTMLElement).queryByRole("button")).not.toBeInTheDocument();
    expect(within(secao).queryByRole("button", { name: "Sem responsável" })).not.toBeInTheDocument();
    expect(screen.getByText("Nenhum cliente neste grupo.")).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole("button", { name: "Bia" }));
    expect(await screen.findByText("Gama")).toBeInTheDocument();
    expect(nomes()).toEqual(["Gama"]);
    expect(filtro("Responsável")).toHaveValue("Bia");
    expect(filtro("Grupo")).toHaveValue("ongoing");
  });
});
