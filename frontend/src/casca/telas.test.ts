import { beforeEach, describe, expect, it } from "vitest";
import { caminhoDaTela, destinoVoltar, resolverCaminho, tituloDaRota, tituloDoDestino, voltarEscondido } from "./telas";
import { definirDadosApp } from "../dadosApp";

beforeEach(() => {
  definirDadosApp({ permissoesCatalogo: {
    grupos: [],
    abas: [{ chave: "clientes-crm", rotulo: "Clientes" }, { chave: "flags-crm", rotulo: "Flags" }],
    ferramentas_por_sub: { "quebra-string": "ferramentas-quebra-string" },
    ferramentas_abas: ["ferramentas-quebra-string"],
  } });
  definirDadosApp({ abasLiberadas: ["clientes-crm", "ferramentas-quebra-string"] });
  definirDadosApp({ configPode: { inicio: true, integracoes: true, admin: false } });
  document.body.dataset.usuarioPerfil = "analista";
});

describe("resolverCaminho", () => {
  it("lê Ficha, Equipe, Ferramentas e Configurações da URL", () => {
    expect(resolverCaminho("/cliente/12%2F3")).toMatchObject({ tela: "ficha", idcentral: "12/3" });
    expect(resolverCaminho("/cliente/123/financeiro")).toMatchObject({ tela: "ficha", sub: "financeiro" });
    expect(resolverCaminho("/equipe/7")).toEqual({ tela: "equipe", usuarioId: "7" });
    expect(resolverCaminho("/ferramentas/quebra-string")).toEqual({ tela: "ferramentas", sub: "quebra-string" });
    expect(resolverCaminho("/configuracoes/integracoes/api")).toMatchObject({ tela: "configuracoes", sub: "integracoes", sub2: "api" });
    expect(resolverCaminho("/crm/clientes")).toEqual({ tela: "clientes-crm" });
  });

  it("tela não liberada ou desconhecida vira a inicial", () => {
    expect(resolverCaminho("/crm/flags")).toEqual({ tela: "meu-painel" });
    expect(resolverCaminho("/nao-existe")).toEqual({ tela: "meu-painel" });
    definirDadosApp({ configPode: { inicio: false } });
    expect(resolverCaminho("/configuracoes")).toEqual({ tela: "meu-painel" });
  });
});

describe("caminhoDaTela", () => {
  it("monta a URL de cada tela", () => {
    expect(caminhoDaTela("clientes-crm", { busca: "?q=a" })).toEqual({ tela: "clientes-crm", caminho: "/crm/clientes?q=a" });
    expect(caminhoDaTela("ficha", { idcentral: 123, sub: "financeiro" }).caminho).toBe("/cliente/123/financeiro");
    expect(caminhoDaTela("equipe", { usuarioId: 7 }).caminho).toBe("/equipe/7");
    expect(caminhoDaTela("ferramentas", { sub: "quebra-string" }).caminho).toBe("/ferramentas/quebra-string");
  });

  it("Ficha sem aba pedida mantém a aba aberta", () => {
    expect(caminhoDaTela("ficha", { idcentral: 9 }, "financeiro").caminho).toBe("/cliente/9/financeiro");
  });

  it("aplica as permissões", () => {
    expect(caminhoDaTela("flags-crm")).toEqual({ tela: "meu-painel", caminho: "/" });
    expect(caminhoDaTela("configuracoes", { sub: "admin" }).caminho).toBe("/configuracoes");
  });
});

describe("título e Voltar", () => {
  it("título da tela e da sub-tela de Ferramentas", () => {
    expect(tituloDaRota({ tela: "clientes-crm" })).toBe("Clientes");
    expect(tituloDaRota({ tela: "ferramentas", sub: "quebra-string" })).toBe("Quebra-String");
  });

  it("Voltar sem página anterior: lista de origem, Central, Configurações", () => {
    expect(destinoVoltar({ tela: "ficha" }, "nps-crm", "?x=1")).toEqual({ tela: "nps-crm", busca: "?x=1" });
    expect(destinoVoltar({ tela: "ferramentas", sub: "conversor-uo" }, "", "")).toEqual({ tela: "ferramentas", sub: "central-importacao" });
    expect(destinoVoltar({ tela: "ferramentas", sub: "quebra-string" }, "", "")).toEqual({ tela: "ferramentas" });
    expect(destinoVoltar({ tela: "configuracoes", sub: "integracoes", sub2: "api" }, "", "")).toEqual({ tela: "configuracoes", sub: "integracoes" });
    expect(destinoVoltar({ tela: "configuracoes", sub: "inicio" }, "", "")).toEqual({ tela: "meu-painel" });
    expect(destinoVoltar({ tela: "clientes-crm" }, "", "")).toBeNull();
    expect(tituloDoDestino({ tela: "ferramentas", sub: "central-importacao" })).toBe("Central de Importação SSX");
    expect(voltarEscondido("ficha")).toBe(true);
    expect(voltarEscondido("clientes-crm")).toBe(false);
  });
});
