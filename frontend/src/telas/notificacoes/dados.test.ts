import { afterEach, describe, expect, it, vi } from "vitest";
import { abrirAlvo, agruparPorDia, rotuloDia, type Notificacao } from "./dados";

const n = (id: number, criado_em: string, extra: Partial<Notificacao> = {}): Notificacao =>
  ({ id, tipo: "x", texto: `N${id}`, lida: false, criado_em, ...extra });

afterEach(() => {
  vi.restoreAllMocks();
  delete window.irParaTela;
  delete window.irParaFicha;
  delete window.feedPostParaFocar;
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
    window.irParaTela = vi.fn();
    await abrirAlvo(n(1, "", { entidade_tipo: "post", entidade_id: 5, tipo: "mencao" }));
    expect(window.feedPostParaFocar).toEqual({ postId: 5, abrirComentarios: true });
    expect(window.irParaTela).toHaveBeenCalledWith("feed");
    await abrirAlvo(n(1, "", { entidade_tipo: "post", entidade_id: 6, tipo: "curtida" }));
    expect(window.feedPostParaFocar).toEqual({ postId: 6, abrirComentarios: false });
  });

  it("cliente: busca o IdCentral e abre a Ficha; sem id conhecido, nada", async () => {
    window.irParaFicha = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true, idcentral: "70" })));
    await abrirAlvo(n(1, "", { entidade_tipo: "cliente", entidade_id: 7 }));
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/clientes/7/identificacao", expect.anything());
    expect(window.irParaFicha).toHaveBeenCalledWith("70");
  });

  it("tarefa sem id cai na Minha conta", async () => {
    window.irParaTela = vi.fn();
    await abrirAlvo(n(1, "", { entidade_tipo: "tarefa", entidade_id: null }));
    expect(window.irParaTela).toHaveBeenCalledWith("minha-conta");
  });
});
