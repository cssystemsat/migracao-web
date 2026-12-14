import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TelaContatos } from "./TelaContatos";

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

let proximoId = 1;
function cliente(nome: string, resp: string[], dias: number | null, nota: number, extra: Record<string, unknown> = {}) {
  const id = proximoId++;
  return {
    cliente_id: id, idcentral: `id-${id}`, cliente: nome, csm: resp[0] ?? "", implantador: "", responsaveis: resp,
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

function simular(contatos: unknown[], extra: Record<string, unknown> = {}) {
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
      const grupo = (linhas: string[]) => ({ rotulo: "", linhas: linhas.map(METRICA), total: METRICA("TOTAL") });
      return json({ ok: true, grupos: { implantacao: grupo([]), onboarding: grupo(["Ana"]), ongoing: grupo(["Bia", "Sem responsável"]) },
        geral: METRICA("Geral"), metas: { em_dia: 90, semana: 25, mes: 90 }, semana_inicio: "2026-12-07",
        semana_fim: "2026-12-13", semana_atual: "2026-12-07", fechada: false });
    }
    return json({ ok: false }, 404);
  });
}

const LISTA = () => [
  cliente("Alfa", ["Ana"], 5, 30),
  cliente("Beta", ["Ana"], null, 80),
  cliente("Gama", ["Bia"], 20, 50),
  cliente("Delta", ["Ana", "Caio"], 15, 10),
];
const nomes = () => screen.getAllByRole("row").slice(1).map((l) => l.querySelector(".contatos-link")?.textContent);
const funil = (coluna: string) => screen.getByRole("button", { name: `Filtrar ${coluna}` });
const painelFunil = (coluna: string) => screen.getByRole("dialog", { name: `Filtrar ${coluna}` });
const switchModo = (nome: string) => within(screen.getByRole("group", { name: "Ordenar por" })).getByRole("button", { name: nome });

describe("TelaContatos", () => {
  beforeEach(() => {
    localStorage.clear();
    proximoId = 1;
  });

  it("padrão: responsável = usuário logado (funil já marcado) e ordem por urgência", async () => {
    simular(LISTA());
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    expect(nomes()).toEqual(["Beta", "Alfa", "Delta"]);
    expect(screen.getByText("3 de 4 clientes ativos · da maior para a menor urgência")).toHaveAttribute("aria-live", "polite");
    expect(switchModo("Urgência")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("columnheader", { name: /^Urgência/ })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByText("fator Beta")).toBeInTheDocument();
    expect(funil("Responsáveis")).toHaveClass("ativo");
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Responsável: Ana");
    fireEvent.click(funil("Responsáveis"));
    expect(within(painelFunil("Responsáveis")).getByRole("checkbox", { name: /^Ana/ })).toBeChecked();
    expect(within(painelFunil("Responsáveis")).getByRole("checkbox", { name: /^Bia/ })).not.toBeChecked();
  });

  it("funil aceita vários responsáveis; Limpar filtros mostra todos", async () => {
    simular(LISTA());
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.click(funil("Responsáveis"));
    fireEvent.click(within(painelFunil("Responsáveis")).getByRole("checkbox", { name: /^Bia/ }));
    fireEvent.click(within(painelFunil("Responsáveis")).getByRole("button", { name: "Aplicar" }));
    expect(nomes()).toEqual(["Beta", "Gama", "Alfa", "Delta"]);
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Responsável: Ana, Bia");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(funil("Responsáveis")).not.toHaveClass("ativo");
    expect(nomes()).toHaveLength(4);
  });

  it("filtros iniciais do painel; Busca e Status ficam na barra da tabela", async () => {
    simular(LISTA());
    render(<TelaContatos filtrosIniciais={{ responsavel: "", status: "atrasados" }} />);
    await screen.findByText("Gama");
    expect(nomes()).toEqual(["Beta", "Gama", "Delta"]);
    const barra = document.querySelector(".tabela-ferramentas")!;
    expect(within(barra as HTMLElement).getByRole("combobox")).toHaveValue("atrasados");
    fireEvent.change(within(barra as HTMLElement).getByRole("searchbox"), { target: { value: "id-3" } });
    expect(nomes()).toEqual(["Gama"]);
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Status: Precisam de contato");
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
    expect(screen.getByText("4 de 4 clientes ativos")).toBeInTheDocument();
  });

  it("aceita o valor antigo do localStorage (tempo = atraso-desc)", async () => {
    localStorage.setItem("contatosOrdem", "tempo");
    simular(LISTA(), { eu: "" });
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    expect(switchModo("Tempo")).toHaveAttribute("aria-pressed", "true");
    expect(nomes()).toEqual(["Beta", "Gama", "Delta", "Alfa"]);
  });

  it("nome abre a Ficha; Adiar abre o próprio popover", async () => {
    const irParaFicha = vi.fn();
    window.irParaFicha = irParaFicha;
    simular(LISTA());
    render(<TelaContatos />);
    fireEvent.click(await screen.findByRole("button", { name: "Alfa" }));
    expect(irParaFicha).toHaveBeenCalledWith("id-1");
    const adiar = screen.getByRole("button", { name: "Adiar Alfa" });
    fireEvent.click(adiar);
    expect(adiar).toHaveAttribute("aria-expanded", "true");
    expect(irParaFicha).toHaveBeenCalledTimes(1);
    delete window.irParaFicha;
  });

  it("Adiados com vários responsáveis: busca todos e filtra pelos marcados", async () => {
    const ate = { id: 1, ate: "2026-12-20", motivo: "férias", usuario_nome: "Ana", criado_em: null };
    const fetch = simular([...LISTA(), cliente("Adiado Ana", ["Ana"], 3, 1, { adiamento: ate }),
      cliente("Adiado Caio", ["Caio"], 3, 1, { adiamento: ate }), cliente("Adiado Bia", ["Bia"], 3, 1, { adiamento: ate })]);
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.click(funil("Responsáveis"));
    fireEvent.click(within(painelFunil("Responsáveis")).getByRole("checkbox", { name: /^Caio/ }));
    fireEvent.click(within(painelFunil("Responsáveis")).getByRole("button", { name: "Aplicar" }));
    fireEvent.click(screen.getByRole("button", { name: "Adiados (2)" }));
    const lista = await screen.findByRole("dialog", { name: "Clientes adiados" });
    await within(lista).findByText("Adiado Ana");
    expect(within(lista).getByText("Adiado Caio")).toBeInTheDocument();
    expect(within(lista).queryByText("Adiado Bia")).not.toBeInTheDocument();
    expect(fetch.mock.calls.map((c) => String(c[0]))).toContain("/api/contatos/adiados");
  });

  it("Supervisão: tabela por grupo com total; nome abre a Lista filtrada", async () => {
    simular(LISTA());
    render(<TelaContatos />);
    await screen.findByText("Alfa");
    fireEvent.click(screen.getByRole("tab", { name: "Supervisão" }));
    const secao = (await screen.findByRole("heading", { name: "Ongoing", level: 3 })).closest("section")!;
    const total = secao.querySelector("tr.total")!;
    expect(total).toHaveTextContent("TOTAL");
    expect(within(total as HTMLElement).queryByRole("button")).not.toBeInTheDocument();
    expect(within(secao).queryByRole("button", { name: "Sem responsável" })).not.toBeInTheDocument();
    expect(screen.getByText("Nenhum cliente neste grupo.")).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole("button", { name: "Bia" }));
    expect(await screen.findByText("Gama")).toBeInTheDocument();
    expect(nomes()).toEqual(["Gama"]);
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Responsável: Bia");
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Grupo: Ongoing");
  });
});
