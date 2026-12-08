import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PainelContatos } from "./PainelContatos";

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

let proximoId = 1;
function cliente(nome: string, fila: string, dias: number | null, nota: number, extra: Record<string, unknown> = {}) {
  const id = proximoId++;
  return {
    cliente_id: id, idcentral: `id-${id}`, cliente: nome, csm: "Ana", implantador: "", responsaveis: ["Ana"],
    grupo: "ongoing", ultimo_contato: dias === null ? null : "2026-11-01", ultimo_por: "Bia", ultima_nota: "ligou",
    ultima_origem: "app", dias, prazo: 10, status: dias === null ? "critico" : dias > 10 ? "vermelho" : "amarelo",
    em_dia: dias !== null && dias <= 10, adiamento: null, fila, dias_restantes: dias === null ? null : 10 - dias,
    urgencia: {
      nota,
      fatores: [{ chave: "tempo", rotulo: "Tempo", texto: dias === null ? "Nunca contatado" : `${dias} dias (prazo 10)`,
        valor: 0.5, peso: 40, contribuicao: 20 }],
    },
    ...extra,
  };
}

const METRICAS = {
  carteira: 20, em_dia: 11, pct_em_dia: 55, pct_semana: 10, contatados_semana: 2,
  metas: { em_dia: 90, semana: 25, mes: 90 },
};

function painel(fila: unknown[], extra: Record<string, unknown> = {}) {
  return {
    fila, total_fila: fila.length, contatados_hoje: 3, adiados: 0, proximo_vencimento: null,
    metricas: METRICAS, hoje: "2026-12-09", ...extra,
  };
}

function simularPainel(p: unknown) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada) => {
    const url = String(entrada);
    if (url.startsWith("/api/contatos/painel")) return json({ ok: true, eu: "Ana", painel: p });
    return json({ ok: false }, 404);
  });
}

function nomesNaLista() {
  return screen.getAllByRole("listitem").map((li) => li.getAttribute("data-cliente"));
}

describe("PainelContatos", () => {
  beforeEach(() => {
    localStorage.clear();
    proximoId = 1;
  });

  it("padrão Urgência: ordena pela nota, com badge e fatores", async () => {
    const fetch = simularPainel(painel([
      cliente("Nunca Ltda", "nunca", null, 40),
      cliente("Atrasada SA", "atrasado", 15, 85),
      cliente("Vence ME", "vencendo", 8, 62),
    ]));
    render(<PainelContatos responsavel="Ana" />);
    await screen.findByText("Atrasada SA");
    expect(String(fetch.mock.calls[0][0])).toContain("ordem=urgencia");
    expect(nomesNaLista()).toEqual(["Atrasada SA", "Vence ME", "Nunca Ltda"]);
    expect(screen.getByRole("button", { name: "Urgência" })).toHaveAttribute("aria-pressed", "true");
    const linha = screen.getAllByRole("listitem")[0];
    expect(within(linha).getByText("85")).toHaveClass("urgencia-alta");
    expect(within(linha).getByText("15 dias (prazo 10)")).toBeInTheDocument();
    expect(screen.getByText("3 hoje")).toBeInTheDocument();
  });

  it("Tempo: Nunca → Atrasados → Vencendo, com dias, e guarda a escolha", async () => {
    const fetch = simularPainel(painel([
      cliente("Vence ME", "vencendo", 8, 90),
      cliente("Atrasada SA", "atrasado", 15, 85),
      cliente("Nunca Ltda", "nunca", null, 10),
    ]));
    render(<PainelContatos responsavel="Ana" />);
    await screen.findByText("Atrasada SA");
    fireEvent.click(screen.getByRole("button", { name: "Tempo" }));
    await screen.findByText("Nunca contatados");
    expect(String(fetch.mock.calls.at(-1)![0])).toContain("ordem=tempo");
    expect(nomesNaLista()).toEqual(["Nunca Ltda", "Atrasada SA", "Vence ME"]);
    expect(screen.getByText("Nunca")).toBeInTheDocument();
    expect(screen.getByText("15 dias")).toBeInTheDocument();
    expect(screen.getByText("8 / 10 dias")).toBeInTheDocument();
    expect(localStorage.getItem("contatosOrdem")).toBe("tempo");
  });

  it("cliente adiado fica fora da lista e aparece em Adiados (N)", async () => {
    simularPainel(painel([
      cliente("Ativa SA", "atrasado", 15, 70),
      cliente("Adiada ME", "atrasado", 20, 99, {
        adiamento: { id: 1, ate: "2026-12-12", motivo: "férias", usuario_nome: "Ana", criado_em: null },
      }),
    ], { adiados: 1 }));
    render(<PainelContatos responsavel="Ana" />);
    await screen.findByText("Ativa SA");
    expect(screen.queryByText("Adiada ME")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Adiados (1)" })).toBeInTheDocument();
  });

  it("tudo em dia: mostra o próximo vencimento e mantém as métricas", async () => {
    simularPainel(painel([], { proximo_vencimento: { cliente: "Beta", idcentral: "b", dias_restantes: 4 } }));
    render(<PainelContatos responsavel="Ana" />);
    expect(await screen.findByText("Tudo em dia")).toBeInTheDocument();
    expect(screen.getByText("Próximo vencimento: Beta, em 4 dias")).toBeInTheDocument();
    expect(screen.getByText("Em dia hoje")).toBeInTheDocument();
    expect(screen.getByText("faltam 7 clientes")).toBeInTheDocument();
    // quarta-feira: 25% × 3/5 = 15%
    expect(screen.getByText("ritmo esperado hoje: 15%")).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("erro: mensagem curta e Tentar de novo", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ok: false, error: "x" }));
    render(<PainelContatos responsavel="Ana" />);
    expect(await screen.findByText("Não foi possível carregar seus contatos.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });
});
