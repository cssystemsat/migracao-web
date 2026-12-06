import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TelaTesteReact } from "./TelaTesteReact";

function respostaJson(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

describe("TelaTesteReact", () => {
  it("mostra quantos usuários estão online", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respostaJson({ ok: true, online: ["a", "b", "c"] }));
    render(<TelaTesteReact />);
    expect(await screen.findByText("3")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/presenca", expect.objectContaining({ credentials: "same-origin" }));
  });

  it("mostra a mensagem de erro do parseJsonResponse quando a resposta não é JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>timeout</html>", { status: 502 }));
    render(<TelaTesteReact />);
    expect(
      await screen.findByText("O servidor demorou para responder. Tente novamente em alguns segundos."),
    ).toBeInTheDocument();
  });
});
