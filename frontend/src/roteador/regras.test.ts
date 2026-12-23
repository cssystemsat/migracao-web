import { afterEach, describe, expect, it } from "vitest";
import { configLiberada, resolverConfig, subFerramentaValida, telaLiberada } from "./regras";

afterEach(() => {
  delete window.PERMISSOES_CATALOGO;
  delete window.ABAS_LIBERADAS;
  delete window.CONFIG_PODE;
});

function permissoes(liberadas: string[]) {
  window.PERMISSOES_CATALOGO = {
    grupos: [],
    abas: [{ chave: "clientes-crm", rotulo: "Clientes" }, { chave: "flags-crm", rotulo: "Flags" }],
    ferramentas_por_sub: { comandos: "ferramentas-comandos", "quebra-string": "ferramentas-quebra-string" },
    ferramentas_abas: ["ferramentas-comandos", "ferramentas-quebra-string"],
  };
  window.ABAS_LIBERADAS = liberadas;
}

describe("telaLiberada", () => {
  it("tela do catálogo depende do perfil; fora do catálogo é sempre liberada", () => {
    permissoes(["clientes-crm"]);
    expect(telaLiberada("clientes-crm")).toBe(true);
    expect(telaLiberada("flags-crm")).toBe(false);
    expect(telaLiberada("meu-painel")).toBe(true);
  });

  it("Ferramentas: cada sub-tela é uma aba; a visão geral abre com qualquer uma", () => {
    permissoes(["ferramentas-quebra-string"]);
    expect(telaLiberada("ferramentas")).toBe(true);
    expect(telaLiberada("ferramentas", "quebra-string")).toBe(true);
    expect(telaLiberada("ferramentas", "comandos")).toBe(false);
    permissoes([]);
    expect(telaLiberada("ferramentas")).toBe(false);
  });

  it("só sub-telas conhecidas", () => {
    expect(subFerramentaValida("atalhos")).toBe(true);
    expect(subFerramentaValida("xyz")).toBe(false);
    expect(subFerramentaValida(undefined)).toBe(false);
  });
});

describe("Configurações", () => {
  it("sem início liberado, nada abre", () => {
    window.CONFIG_PODE = { inicio: false };
    expect(configLiberada("health")).toBe(false);
    expect(resolverConfig("health")).toEqual({ redirecionar: "/" });
  });

  it("painel, área e aba válidos abrem; inválidos redirecionam como antes", () => {
    window.CONFIG_PODE = { inicio: true, admin: false, "perfis-acesso": false };
    expect(resolverConfig()).toEqual({ painel: "inicio", sub2: null, sub3: null });
    expect(resolverConfig("templates", "objetivos")).toEqual({ painel: "templates", sub2: "objetivos", sub3: null });
    expect(resolverConfig("integracoes", "api")).toEqual({ painel: "integracoes", sub2: "api", sub3: "documentacao" });
    expect(resolverConfig("integracoes", "api", "chaves")).toEqual({ painel: "integracoes", sub2: "api", sub3: "chaves" });
    expect(resolverConfig("integracoes", "xyz")).toEqual({ redirecionar: "/configuracoes/integracoes" });
    expect(resolverConfig("templates", "xyz")).toEqual({ redirecionar: "/" });
    expect(resolverConfig("templates", "objetivos", "chaves")).toEqual({ redirecionar: "/" });
    expect(resolverConfig("xyz")).toEqual({ redirecionar: "/" });
    // Área não liberada pelo perfil volta para a tela de escolha.
    expect(resolverConfig("admin")).toEqual({ redirecionar: "/configuracoes" });
    expect(resolverConfig("templates", "perfis-acesso")).toEqual({ redirecionar: "/configuracoes" });
  });
});
