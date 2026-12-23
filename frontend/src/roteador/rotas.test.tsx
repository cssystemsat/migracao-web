import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROTAS } from "./rotas";
import { limparFerramenta } from "./versoesFerramentas";
import { definirValorInicial, espiarValorInicial } from "./valoresIniciais";
import { definirDadosApp } from "../dadosApp";

// A casca (lateral, topbar) tem testes próprios (casca/Casca.test.tsx).
vi.mock("../casca/Casca", async () => {
  const { Suspense } = await import("react");
  const { Outlet } = await import("react-router");
  return { Casca: () => <main className="conteudo"><Suspense fallback={null}><Outlet /></Suspense></main> };
});
vi.mock("../telas/meu-painel/TelaMeuPainel", () => ({ TelaMeuPainel: () => <p>Meu painel</p> }));
vi.mock("../telas/flags/TelaFlags", () => ({ TelaFlags: () => <p>Quadro de flags</p> }));
vi.mock("../telas/clientes-crm/TelaClientesCrm", () => ({
  TelaClientesCrm: ({ filtrosIniciais }: { filtrosIniciais: unknown }) => <p>Clientes {JSON.stringify(filtrosIniciais)}</p>,
}));
vi.mock("../telas/configuracoes/TelaConfiguracoes", () => ({
  TelaConfiguracoes: (p: { painel: string; sub2: string | null; sub3: string | null }) => <p>Config {p.painel} {p.sub2} {p.sub3}</p>,
}));
vi.mock("../telas/ferramentas/quebra-string/QuebraString", async () => {
  const { useState } = await import("react");
  return {
    QuebraString: () => {
      const [texto, setTexto] = useState("");
      return <input aria-label="string" value={texto} onChange={(e) => setTexto(e.target.value)} />;
    },
  };
});
vi.mock("../telas/ferramentas/conversores/Conversor", async () => {
  const { useState } = await import("react");
  return {
    ConversorPlanilha: ({ config }: { config: { titulo?: string } }) => {
      const [n, setN] = useState(0);
      return <button type="button" onClick={() => setN(n + 1)}>conversor {n}{config ? "" : "?"}</button>;
    },
  };
});

const estadoFicha = { idcentral: null as string | null, dados: null as object | null, aba: "geral" };
const carregarFicha = vi.fn(async (id: string, _aba?: string) => { estadoFicha.idcentral = id; estadoFicha.dados = {}; });
const mostrarAba = vi.fn((aba: string, _opcoes?: unknown) => { estadoFicha.aba = aba; });
const podeSair = vi.fn(() => true);
vi.mock("../telas/ficha/tela/TelaFicha", () => ({ TelaFicha: () => <p>Ficha aberta</p> }));
vi.mock("../telas/ficha/tela/estadoFicha", () => ({
  carregarFicha: (id: string, aba: string) => carregarFicha(id, aba),
  mostrarAba: (aba: string, o: unknown) => mostrarAba(aba, o),
  podeSair: () => podeSair(),
  estadoFicha: () => estadoFicha,
  rotaFichaDaUrl: (caminho: string) => {
    const m = caminho.match(/^\/cliente\/([^/]+)(?:\/([^/]+))?$/);
    return m ? { idcentral: m[1], sub: m[2] || "padrao" } : null;
  },
}));

function abrir(caminho: string) {
  const roteador = createMemoryRouter(ROTAS, { initialEntries: [caminho] });
  render(<RouterProvider router={roteador} />);
  return roteador;
}

beforeEach(() => {
  definirDadosApp({ permissoesCatalogo: {
    grupos: [],
    abas: [{ chave: "clientes-crm", rotulo: "Clientes" }, { chave: "flags-crm", rotulo: "Flags" }],
    ferramentas_por_sub: { "quebra-string": "ferramentas-quebra-string", "conversor-clientes": "ferramentas-central-importacao", comandos: "ferramentas-comandos" },
    ferramentas_abas: ["ferramentas-quebra-string", "ferramentas-central-importacao"],
  } });
  definirDadosApp({ abasLiberadas: ["clientes-crm", "ferramentas-quebra-string", "ferramentas-central-importacao"] });
  definirDadosApp({ configPode: { inicio: true } });
  document.body.dataset.usuarioPerfil = "analista";
  estadoFicha.idcentral = null;
  estadoFicha.dados = null;
  carregarFicha.mockClear();
  mostrarAba.mockClear();
  podeSair.mockReset();
  podeSair.mockReturnValue(true);
});

afterEach(() => {
  definirValorInicial("clientesCrm", null);
});

describe("rotas", () => {
  it("abre a tela da URL dentro da <section> antiga", async () => {
    abrir("/");
    expect(await screen.findByText("Meu painel")).toBeTruthy();
    expect(document.querySelector("main.conteudo > section#tela-meu-painel.panel > #meu-painel-raiz")).toBeTruthy();
  });

  it("aba não liberada e URL desconhecida caem na tela inicial", async () => {
    const r = abrir("/crm/flags");
    expect(await screen.findByText("Meu painel")).toBeTruthy();
    expect(r.state.location.pathname).toBe("/");
    expect(screen.queryByText("Quadro de flags")).toBeNull();
    act(() => { void r.navigate("/nao-existe"); });
    expect(r.state.location.pathname).toBe("/");
  });

  it("filtros iniciais chegam uma vez e são limpos", async () => {
    definirValorInicial("clientesCrm", { estado: "MG" });
    abrir("/crm/clientes");
    expect(await screen.findByText('Clientes {"estado":"MG"}')).toBeTruthy();
    expect(espiarValorInicial("clientesCrm")).toBeNull();
  });

  it("Configurações: URL validada; área não liberada volta para a escolha", async () => {
    definirDadosApp({ configPode: { inicio: true, admin: false } });
    const r = abrir("/configuracoes/integracoes/api");
    expect(await screen.findByText("Config integracoes api documentacao")).toBeTruthy();
    act(() => { void r.navigate("/configuracoes/admin"); });
    expect(await screen.findByText("Config inicio")).toBeTruthy();
    expect(r.state.location.pathname).toBe("/configuracoes");
  });
});

describe("Ferramentas", () => {
  it("cards seguem o perfil de acesso", async () => {
    abrir("/ferramentas");
    expect(await screen.findByText("Quebra-String")).toBeTruthy();
    expect(screen.getByText("Central de Importação SSX")).toBeTruthy();
    expect(screen.queryByText("Envio de Comandos")).toBeNull();
    expect(screen.queryByText("Sincronizar Planilha")).toBeNull();
    expect(screen.queryByText("Validador de Planilha de Importação")).toBeNull();
  });

  it("sub-tela aberta fica montada ao trocar; limpar pelo menu recomeça do zero", async () => {
    const r = abrir("/ferramentas/quebra-string");
    fireEvent.change(await screen.findByLabelText("string"), { target: { value: "7E 01" } });
    act(() => { void r.navigate("/ferramentas/conversor-clientes"); });
    fireEvent.click(await screen.findByText("conversor 0"));
    expect(screen.getByText("conversor 1")).toBeTruthy();
    expect(document.getElementById("ferramentas-sub-quebra-string")?.classList.contains("hidden")).toBe(true);
    act(() => { void r.navigate(-1); });
    expect((screen.getByLabelText("string") as HTMLInputElement).value).toBe("7E 01");
    act(() => { limparFerramenta("clientes"); });
    expect(await screen.findByText("conversor 0")).toBeTruthy();
  });

  it("sub-tela sem permissão ou desconhecida cai na tela inicial", async () => {
    const r = abrir("/ferramentas/comandos");
    expect(await screen.findByText("Meu painel")).toBeTruthy();
    act(() => { void r.navigate("/ferramentas/xyz"); });
    expect(r.state.location.pathname).toBe("/");
  });
});

describe("Ficha", () => {
  it("carrega ao entrar e a cada navegação de fora; troca de aba interna e Voltar só mostram a aba", async () => {
    const r = abrir("/cliente/123/historico");
    expect(await screen.findByText("Ficha aberta")).toBeTruthy();
    expect(carregarFicha).toHaveBeenCalledWith("123", "historico");
    expect(document.querySelector("section#tela-ficha-cliente.panel")).toBeTruthy();

    // A própria Ficha trocou de aba (estado `interna`): não recarrega.
    estadoFicha.aba = "financeiro";
    await act(async () => { await r.navigate("/cliente/123/financeiro", { state: { interna: true } }); });
    expect(carregarFicha).toHaveBeenCalledTimes(1);
    // Voltar do navegador: só mostra a aba.
    await act(async () => { await r.navigate(-1); });
    expect(mostrarAba).toHaveBeenCalledWith("historico", { semHistorico: true });
    expect(carregarFicha).toHaveBeenCalledTimes(1);
    // Vindo de fora (lista, irParaTela): recarrega.
    await act(async () => { await r.navigate("/cliente/123/churn"); });
    expect(carregarFicha).toHaveBeenLastCalledWith("123", "churn");
  });

  it("sair do cliente com alteração não salva pergunta; cancelar fica", async () => {
    const r = abrir("/cliente/123/informacoes");
    await screen.findByText("Ficha aberta");
    podeSair.mockReturnValue(false);
    await act(async () => { await r.navigate("/crm/clientes"); });
    expect(r.state.location.pathname).toBe("/cliente/123/informacoes");
    // Troca de aba não passa pelo bloqueio (o clique na aba já conferiu).
    await act(async () => { await r.navigate("/cliente/123/historico", { state: { interna: true } }); });
    expect(r.state.location.pathname).toBe("/cliente/123/historico");
    podeSair.mockReturnValue(true);
    await act(async () => { await r.navigate("/cliente/456"); });
    expect(r.state.location.pathname).toBe("/cliente/456");
    expect(carregarFicha).toHaveBeenLastCalledWith("456", "padrao");
  });
});
