import { afterEach, describe, expect, it, vi } from "vitest";
import { abrirAlvo, agruparPorDia, rotuloDia, type Notificacao } from "./dados";
import { irParaFicha, irParaTela } from "../../acoesApp";
import { definirValorInicial, espiarValorInicial } from "../../roteador/valoresIniciais";

const n = (id: number, criado_em: string, extra: Partial<Notificacao> = {}): Notificacao =>
  ({ id, tipo: "x", texto: `N${id}`, lida: false, criado_em, ...extra });

afterEach(() => {
  vi.restoreAllMocks();
  definirValorInicial("focoFeed", null);
});

describe("Notificações — datas", () => {
  const hoje = new Date(2026, 11, 17, 15, 0);
  it("Hoje, Ontem e dia por extenso (com ano só se for outro)", () => {
    expect(rotuloDia(new Date(2026, 11, 17, 9).toISOString(), hoje)).toBe("Hoje");
    expect(rotuloDia(new Date(2026, 11, 16, 9).toISOString(), hoje)).toBe("Ontem");
    expect(rotuloDia(new Date(2026, 11, 14, 9).toISOString(), hoje)).toMatch(/segunda-feira, 14 de dezembro$/);
    expect(rotuloDia(new Date(2025, 11, 14, 9).toISOString(), hoje)).toMatch(/2025/);
  });

  it("agrupa dias seguidos", () => {
    const g = agruparPorDia([
      n(3, new Date(2026, 11, 17, 10).toISOString()), n(2, new Date(2026, 11, 17, 8).toISOString()),
      n(1, new Date(2026, 11, 16, 8).toISOString()),
    ], hoje);
    expect(g.map((x) => [x.rotulo, x.itens.map((i) => i.id)])).toEqual([["Hoje", [3, 2]], ["Ontem", [1]]]);
  });
});

describe("Notificações — para onde o clique leva", () => {
  it("post: Feed focado, comentários abertos em menção", async () => {
    await abrirAlvo(n(1, "", { entidade_tipo: "post", entidade_id: 5, tipo: "mencao" }));
    expect(espiarValorInicial("focoFeed")).toEqual({ postId: 5, abrirComentarios: true });
    expect(irParaTela).toHaveBeenCalledWith("feed");
    await abrirAlvo(n(1, "", { entidade_tipo: "post", entidade_id: 6, tipo: "curtida" }));
    expect(espiarValorInicial("focoFeed")).toEqual({ postId: 6, abrirComentarios: false });
  });

  it("cliente: busca o IdCentral e abre a Ficha; sem id conhecido, nada", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true, idcentral: "70" })));
    await abrirAlvo(n(1, "", { entidade_tipo: "cliente", entidade_id: 7 }));
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/clientes/7/identificacao", expect.anything());
    expect(irParaFicha).toHaveBeenCalledWith("70");
  });

  it("tarefa sem id cai na Minha conta", async () => {
    await abrirAlvo(n(1, "", { entidade_tipo: "tarefa", entidade_id: null }));
    expect(irParaTela).toHaveBeenCalledWith("minha-conta");
  });
});
