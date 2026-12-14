import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useOrdemLocal, useOrdemNaUrl } from "./useOrdem";

const PADRAO = { campo: "nome", sentido: "asc" } as const;
const IDS = ["nome", "data-saida"] as const;

describe("useOrdemLocal", () => {
  afterEach(() => localStorage.clear());

  it("lê, grava e cai no padrão com valor inválido", () => {
    localStorage.setItem("k", "data-saida-desc");
    const { result } = renderHook(() => useOrdemLocal("k", PADRAO, IDS));
    expect(result.current[0]).toEqual({ campo: "data-saida", sentido: "desc" });
    act(() => result.current[1]({ campo: "nome", sentido: "desc" }));
    expect(localStorage.getItem("k")).toBe("nome-desc");
    localStorage.setItem("k", "lixo");
    expect(renderHook(() => useOrdemLocal("k", PADRAO, IDS)).result.current[0]).toEqual(PADRAO);
  });

  it("legado converte o formato antigo antes do padrão", () => {
    localStorage.setItem("k", "tempo");
    const legado = (s: string) => (s === "tempo" ? { campo: "data-saida" as const, sentido: "desc" as const } : null);
    expect(renderHook(() => useOrdemLocal("k", PADRAO, IDS, legado)).result.current[0])
      .toEqual({ campo: "data-saida", sentido: "desc" });
  });
});

describe("useOrdemNaUrl", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("lê da URL e tira o parâmetro quando volta ao padrão", () => {
    window.history.replaceState(null, "", "/x?a=1&ordem=data-saida-desc");
    const { result } = renderHook(() => useOrdemNaUrl("ordem", PADRAO, IDS));
    expect(result.current[0]).toEqual({ campo: "data-saida", sentido: "desc" });
    act(() => result.current[1](PADRAO));
    expect(window.location.search).toBe("?a=1");
  });
});
