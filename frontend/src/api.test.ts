import { describe, expect, it } from "vitest";
import { lerRespostaJson } from "./api";

describe("lerRespostaJson (mesmas regras do parseJsonResponse)", () => {
  it("devolve o JSON como veio, inclusive {ok: false}", async () => {
    const r = new Response(JSON.stringify({ ok: false, error: "x" }), { status: 400 });
    await expect(lerRespostaJson(r)).resolves.toEqual({ ok: false, error: "x" });
  });

  it("corpo que não é JSON com 200 vira 'Resposta inesperada do servidor.'", async () => {
    await expect(lerRespostaJson(new Response("oi", { status: 200 }))).rejects.toThrow("Resposta inesperada do servidor.");
  });

  it("redirect para /login-app vira sessão expirada", async () => {
    const r = new Response("<html>login</html>", { status: 200 });
    Object.defineProperty(r, "redirected", { value: true });
    Object.defineProperty(r, "url", { value: "http://127.0.0.1:5052/login-app" });
    await expect(lerRespostaJson(r)).rejects.toThrow("Sua sessão expirou. Entre novamente e repita a operação.");
  });
});
