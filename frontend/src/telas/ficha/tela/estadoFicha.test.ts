import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tituloPedido } from "../../../casca/estadoCasca";
import {
  abasConhecidas, abrirProjetoNaFicha, carregarFicha, cliqueAba, estadoFicha, flagsAtualizar, irParaAbaChurn,
  mostrarAba, recarregarAposChurn, recarregarProjetos, rotaFichaDaUrl, trocarPeriodoUrs, zerarFicha,
} from "./estadoFicha";
import { irParaTela } from "../../../acoesApp";
import { guardarClientesCrmCache, guardarClientesFaseCache, guardarImplantacaoClientesCache } from "../../../casca/listasClientes";
import { irParaTela as irParaTelaCasca } from "../../../casca/navegacao";
import { definirDadosApp } from "../../../dadosApp";

type Rotas = Record<string, (corpo: unknown, metodo: string) => unknown>;

function servidor(rotas: Rotas) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url).split("?")[0];
    const metodo = (init?.method || "GET").toUpperCase();
    const chave = Object.keys(rotas).sort((a, b) => Number(b.includes(" ")) - Number(a.includes(" "))).find((k) => {
      const [m, caminho] = k.includes(" ") ? k.split(" ") : ["", k];
      return u.endsWith(caminho) && (!m || m === metodo);
    });
    const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    const r = chave ? rotas[chave](corpo, metodo) : { ok: true };
    return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  });
}

const cliente = (extra: Record<string, unknown> = {}) => ({
  id: 7, cliente: "Transportes X", idcentral: "123", data_entrada: "2026-12-01", etapa: "marco-1",
  tem_implantacao: true, estagio: "onboarding", flags: [], ...extra,
});

const ficha = (extra: Record<string, unknown> = {}, impl: Record<string, unknown> = {}) => ({
  ok: true, idcentral: "123", implantacao: cliente(impl), migracao: null, migracoes: [], projetos: [], ...extra,
});

const ROTAS_FUNDO: Rotas = {
  "/api/clientes/7/chamados": () => ({ ok: true, abertos: [{ title: "A" }], concluidos: [] }),
  "/api/clientes/7/wootric": () => ({ ok: true, avaliacoes: [{ score: 9 }] }),
  "/api/clientes/7/urs": () => ({ ok: true, comunicacao: null, base: null }),
  "/api/clientes/7/urs/crescimento": () => ({ ok: true, crescimento: { situacao: "estavel" } }),
  "/api/clientes/7/health": () => ({ ok: true, score: 80, fatores: [] }),
};

const esperar = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  zerarFicha();
  history.replaceState(null, "", "/cliente/123");
  definirDadosApp({ fichaAbasIniciais: null });
  guardarImplantacaoClientesCache([]);
  guardarClientesCrmCache([]);
  guardarClientesFaseCache([]);
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("URL", () => {
  it("lê IdCentral e aba do caminho", () => {
    expect(rotaFichaDaUrl("/cliente/12%203")).toEqual({ idcentral: "12 3", sub: "padrao" });
    expect(rotaFichaDaUrl("/cliente/123/onboarding")).toEqual({ idcentral: "123", sub: "marcos" });
    expect(rotaFichaDaUrl("/cliente/123/xyz")).toEqual({ idcentral: "123", sub: "geral" });
    expect(rotaFichaDaUrl("/crm/flags")).toBeNull();
  });
});

describe("carregar", () => {
  it("abre na aba padrão, guarda as abas do cliente, o título e dispara o segundo plano", async () => {
    servidor({ "/api/ficha/123": () => ficha(), ...ROTAS_FUNDO });
    await carregarFicha("123", "padrao");
    const e = estadoFicha();
    expect(e.dados?.implantacao?.id).toBe(7);
    expect(e.aba).toBe("geral");
    expect(e.abas).toMatchObject({ implantacao: true, marcos: true, migracao: false, churn: false, projetos: true });
    expect(tituloPedido("/cliente/123/financeiro")).toBe("Transportes X (#123)");
    expect(location.pathname).toBe("/cliente/123/visao-geral");
    await esperar();
    const depois = estadoFicha();
    expect(depois.chamados).toMatchObject({ clienteId: 7, valor: { abertos: [{ title: "A" }] } });
    expect(depois.wootric.valor).toEqual([{ score: 9 }]);
    expect(depois.urs.crescimento).toEqual({ situacao: "estavel" });
    expect(depois.health).toMatchObject({ clienteId: 7, recarga: 1 });
  });

  it("cliente cancelado abre no Churn; aba que o cliente não tem cai na Visão geral", async () => {
    servidor({ "/api/ficha/123": () => ficha({}, { churn: { data_saida: "2026-12-10" } }), ...ROTAS_FUNDO });
    await carregarFicha("123", "padrao");
    expect(estadoFicha().aba).toBe("churn");
    history.replaceState(null, "", "/cliente/123/migracao");
    await carregarFicha("123", "migracao");
    expect(estadoFicha().aba).toBe("geral");
    expect(location.pathname).toBe("/cliente/123/visao-geral");
  });

  it("antes da API responder usa as abas que o servidor mandou na página", async () => {
    definirDadosApp({ fichaAbasIniciais: { idcentral: "123", implantacao: false, marcos: false, ongoing: false, migracao: true, projetos: true, projetos_ativos: 0, churn: false } });
    let responder: (r: Response) => void = () => {};
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((r) => { responder = r; }));
    const carga = carregarFicha("123", "migracao");
    expect(estadoFicha().abas.migracao).toBe(true);
    expect(estadoFicha().aba).toBe("migracao");
    expect(estadoFicha().dados).toBeNull();
    responder(new Response(JSON.stringify({ ok: false, error: "Cliente não encontrado." })));
    await carga;
    expect(estadoFicha().erro).toBe("Cliente não encontrado.");
    expect(estadoFicha().abas.migracao).toBe(false);
  });

  it("abas conhecidas pelas listas já carregadas", () => {
    guardarClientesFaseCache([{ idcentral: 123, tem_implantacao: false, fase_entrada: "ongoing", tem_migracoes: true }]);
    expect(abasConhecidas("123")).toMatchObject({ implantacao: false, marcos: false, migracao: true });
    expect(abasConhecidas("999")).toBeNull();
  });
});

describe("abas", () => {
  it("trocar de aba grava a URL canônica no histórico; Onboarding não redesenha ao clicar de novo", async () => {
    servidor({ "/api/ficha/123": () => ficha(), ...ROTAS_FUNDO });
    await carregarFicha("123", "geral");
    const tamanho = history.length;
    mostrarAba("marcos");
    expect(location.pathname).toBe("/cliente/123/onboarding");
    // Entrada nova, marcada como troca de aba da própria Ficha (a rota não recarrega).
    expect(history.length).toBe(tamanho + 1);
    expect(history.state).toMatchObject({ usr: { interna: true } });
    const montagem = estadoFicha().montagem;
    cliqueAba("marcos");
    expect(estadoFicha().montagem).toBe(montagem);
    cliqueAba("financeiro");
    expect(estadoFicha().aba).toBe("financeiro");
    cliqueAba("financeiro");
    expect(estadoFicha().montagem).toBe(montagem + 2);
  });

  it("período das URs busca só o crescimento de novo", async () => {
    servidor({ "/api/ficha/123": () => ficha(), ...ROTAS_FUNDO });
    await carregarFicha("123", "geral");
    await esperar();
    const busca = trocarPeriodoUrs(90);
    expect(estadoFicha().urs).toMatchObject({ periodo: 90, crescimento: null });
    await busca;
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).endsWith("crescimento?dias=90"))).toBe(true);
    expect(estadoFicha().urs.crescimento).toEqual({ situacao: "estavel" });
  });
});

describe("projetos", () => {
  it("projeto vindo do CRM abre direto; recarregar atualiza a contagem e as abas", async () => {
    let projetos = [{ id: 5, ativo: true }];
    servidor({
      "/api/ficha/123": () => ficha({ projetos }),
      "/api/clientes/7/projetos": () => ({ ok: true, projetos }),
      ...ROTAS_FUNDO,
    });
    abrirProjetoNaFicha({ id: 5, cliente: { idcentral: "123" } });
    expect(irParaTela).toHaveBeenCalledWith("ficha", { idcentral: "123", origem: "projetos-crm", sub: "projetos" });
    history.replaceState(null, "", "/cliente/123/projetos");
    await carregarFicha("123", "projetos");
    expect(estadoFicha().projetos).toMatchObject({ clienteId: 7, abertoId: 5 });
    await esperar();
    expect(location.search).toBe("?projeto=5");
    projetos = [{ id: 5, ativo: true }, { id: 6, ativo: true }];
    await recarregarProjetos(7);
    expect(estadoFicha().abas.projetos_ativos).toBe(2);
    expect(estadoFicha().dados?.implantacao?.projetos_ativos).toBe(2);
  });
});

describe("flags e churn", () => {
  it("flags atualizadas sem recarregar a Ficha", async () => {
    servidor({
      "/api/ficha/123": () => ficha(),
      "/api/clientes/7/flags": () => ({ ok: true, flags: [{ id: 1, aberta: true, flag: "Red Flag" }] }),
      ...ROTAS_FUNDO,
    });
    await carregarFicha("123", "geral");
    await flagsAtualizar();
    expect(estadoFicha().dados?.implantacao).toMatchObject({ flag: "Red Flag", flags: [{ id: 1 }] });
  });

  it("depois do churn recarrega na aba pedida", async () => {
    servidor({ "/api/ficha/123": () => ficha({}, { churn: {} }), ...ROTAS_FUNDO });
    await carregarFicha("123", "geral");
    recarregarAposChurn("churn");
    await esperar();
    await esperar();
    expect(estadoFicha().aba).toBe("churn");
    expect(location.pathname).toBe("/cliente/123/churn");
  });

  it("ir para a aba Churn com a Ficha fechada passa pelo roteador", () => {
    irParaAbaChurn("123");
    expect(irParaTela).toHaveBeenCalledWith("ficha", { idcentral: "123", sub: "churn" });
    irParaAbaChurn(null);
    expect(irParaTela).toHaveBeenCalledTimes(1);
  });
});

describe("casca", () => {
  it("abrir a Ficha sem aba pedida mantém a aba aberta", async () => {
    servidor({ "/api/ficha/123": () => ficha(), ...ROTAS_FUNDO });
    // A aba da URL vale mais que a pedida (F5, link direto).
    history.replaceState(null, "", "/cliente/123/historico");
    await carregarFicha("123", "geral");
    irParaTelaCasca("ficha", { idcentral: "123" });
    expect(location.pathname).toBe("/cliente/123/historico");
  });
});
