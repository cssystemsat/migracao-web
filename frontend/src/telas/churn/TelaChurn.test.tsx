import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TelaChurn } from "./TelaChurn";

const HOJE = new Date(2026, 11, 6);

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

function registro(nome: string, saida: string, extra: Record<string, unknown> = {}) {
  const [a, m, d] = saida.split("-");
  return {
    id: `app-${nome}`, idcentral: `id-${nome}`, nome, tipo: "Ongoing", persona: "Frotista", data_entrada: "01/01/2024",
    data_saida: `${d}/${m}/${a}`, data_saida_iso: saida, meses_casa: 20, csm: "Bia", vendedor: "Caio",
    motivo_cancelamento: "Falha interna", motivo_cliente: "", motivo_csm: "", motivo_financeiro: "",
    motivo_comercial: "", boleto_valor: 150, registrado_por: "Importação da aba CHURNS", ...extra,
  };
}

const CHURN = {
  ok: true,
  aviso: "",
  motivos: ["Falha interna", "Venda de carteira"],
  registros: [
    registro("Alfa", "2026-03-10"),
    registro("Beta", "2026-11-02", { motivo_cancelamento: "" }),
    registro("Futuro", "2026-12-20"),
    registro("Antigo", "2024-10-01"),
  ],
};

const BASE = {
  ok: true, corte: "2025-01", corte_confirmado: false, mes_atual: "2026-12", sem_entrada: 2,
  // Como a rota: do 1º mês com cancelamento (out/2024, antes do corte) até hoje.
  meses: [
    ...["2024-10", "2024-11", "2024-12"].map((mes) => ({ mes, base: 90 })),
    ...Array.from({ length: 24 }, (_, i) => ({ mes: `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, base: 100 })),
  ],
};

function simularApi(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const resposta = extra?.(url, init);
    if (resposta) return resposta;
    if (url === "/api/churn") return json(CHURN);
    if (url === "/api/churn/base-mensal") return json(BASE);
    if (url.startsWith("/api/responsaveis-filtro")) return json({ ok: true, nomes: [] });
    return json({ ok: false }, 404);
  });
}

describe("TelaChurn", () => {
  it("mostra cancelamentos e taxa do ano, deixando a saída futura só na tabela", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    expect(await screen.findByText("Cancelamentos · Esse ano")).toBeInTheDocument();
    const kpiCancel = screen.getByText("Cancelamentos · Esse ano").parentElement!;
    expect(within(kpiCancel).getByText("2")).toBeInTheDocument();
    // 2 cancelados ÷ base 100 em jan/2026; mês atual no período = parcial.
    const kpiTaxa = screen.getByText("Taxa de churn", { selector: ".churn-kpi-label" }).parentElement!;
    expect(within(kpiTaxa).getByText("2,0%")).toBeInTheDocument();
    expect(within(kpiTaxa).getByText(/mês atual parcial, fora da média/)).toBeInTheDocument();
    expect(screen.getByText(/dez\/2026|jan\/2025 \(a confirmar\)/)).toBeInTheDocument();
    expect(screen.getByText(/2 clientes sem data de entrada/)).toBeInTheDocument();
    expect(screen.getByText("20/12/2026 (prevista)")).toBeInTheDocument();
    expect(screen.queryByText("Antigo")).not.toBeInTheDocument();
  });

  it("todos os anos: antes do corte mostra só a contagem", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    fireEvent.click(screen.getAllByRole("button", { name: "Todos" })[1]);
    expect(screen.getByText("Cancelamentos · Todos os anos")).toBeInTheDocument();
    expect(screen.getByText(/Só a partir de jan\/2025 \(a confirmar\)/)).toBeInTheDocument();
    expect(screen.getByText("Antigo")).toBeInTheDocument();
  });

  it("filtro de CSM tira a taxa", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    const csm = screen.getByText("CSM", { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
    fireEvent.change(csm, { target: { value: "Bia" } });
    expect(screen.getByText(/Só sem os filtros de cliente/)).toBeInTheDocument();
  });

  it("clicar na linha abre a Ficha", async () => {
    simularApi();
    const irParaFicha = vi.fn();
    window.irParaFicha = irParaFicha;
    render(<TelaChurn hoje={HOJE} />);
    fireEvent.click(await screen.findByText("Alfa"));
    expect(irParaFicha).toHaveBeenCalledWith("id-Alfa");
    delete window.irParaFicha;
  });

  it("exportar manda os registros filtrados para /api/churn/exportar", async () => {
    let corpo: { registros: { nome: string }[] } | null = null;
    simularApi((url, init) => {
      if (url !== "/api/churn/exportar") return undefined;
      corpo = JSON.parse(String(init?.body));
      return new Response(new Blob(["xlsx"]), { status: 200 });
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    render(<TelaChurn hoje={HOJE} />);
    fireEvent.click(await screen.findByRole("button", { name: "Exportar Excel" }));
    await vi.waitFor(() => expect(corpo).not.toBeNull());
    expect(corpo!.registros.map((r) => r.nome)).toEqual(["Futuro", "Beta", "Alfa"]);
  });

  it("erro da API aparece com a mesma mensagem das telas antigas", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("<html>timeout</html>", { status: 502 }));
    render(<TelaChurn hoje={HOJE} />);
    expect(await screen.findByText("O servidor demorou para responder. Tente novamente em alguns segundos."))
      .toBeInTheDocument();
  });
});
