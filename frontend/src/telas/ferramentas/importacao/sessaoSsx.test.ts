import { afterEach, describe, expect, it, vi } from "vitest";
import { aplicarSessaoSsx, atualizarSessaoSsx, encerrarSessaoAvulsa, lerSessaoSsx } from "./sessaoSsx";

afterEach(() => { vi.restoreAllMocks(); aplicarSessaoSsx(false, null); });

const resposta = (corpo: unknown) => new Response(JSON.stringify(corpo), { headers: { "Content-Type": "application/json" } });

describe("sessão avulsa da SSX", () => {
  it("lê o estado inicial do /api/status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(resposta({ authenticated: true, idcentral: "77" }));
    await atualizarSessaoSsx();
    expect(lerSessaoSsx()).toEqual({ autenticado: true, idcentral: "77" });
  });

  it("encerrar só mexe na sessão avulsa", () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(resposta({ ok: true }));
    aplicarSessaoSsx(true, "77");
    encerrarSessaoAvulsa();
    expect(f).not.toHaveBeenCalled();
    aplicarSessaoSsx(true, null);
    encerrarSessaoAvulsa();
    expect(f).toHaveBeenCalledWith("/api/logout-avulso", { method: "POST" });
    expect(lerSessaoSsx()).toEqual({ autenticado: false, idcentral: null });
  });
});
