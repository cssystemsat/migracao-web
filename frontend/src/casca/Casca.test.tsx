import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definirRoteador } from "../roteador/navegar";
import { aplicarSessaoSsx, lerSessaoSsx } from "../telas/ferramentas/importacao/sessaoSsx";
import { Casca } from "./Casca";
import { definirTituloTela, definirUsuarioNaCasca } from "./estadoCasca";
import { irParaFicha, reiniciarNavegacaoParaTeste } from "./navegacao";
import { definirDadosApp } from "../dadosApp";

vi.mock("../telas/notificacoes/Sininho", () => ({ Sininho: () => <button type="button">sininho</button> }));
vi.mock("../telas/notificacoes/estado", () => ({ iniciarSininho: vi.fn() }));

const Tela = ({ nome }: { nome: string }) => <p>tela {nome}</p>;

function abrir(caminho: string, state?: unknown) {
  const roteador = createMemoryRouter([{
    element: <Casca />,
    children: [
      { path: "/", element: <Tela nome="inicial" /> },
      { path: "/crm/clientes", element: <Tela nome="clientes" /> },
      { path: "/crm/nps", element: <Tela nome="nps" /> },
      { path: "/cliente/:id/:seg?", element: <Tela nome="ficha" /> },
      { path: "/ferramentas/:sub?", element: <Tela nome="ferramentas" /> },
      { path: "/implantacao", element: <Tela nome="marcos" /> },
      { path: "/minha-conta", element: <Tela nome="conta" /> },
      { path: "/configuracoes/:p?", element: <Tela nome="config" /> },
    ],
  }], { initialEntries: [{ pathname: caminho.split("?")[0], search: caminho.includes("?") ? `?${caminho.split("?")[1]}` : "", state }] });
  definirRoteador(roteador);
  render(<RouterProvider router={roteador} />);
  return roteador;
}

beforeEach(() => {
  definirDadosApp({ permissoesCatalogo: {
    grupos: [],
    abas: [{ chave: "clientes-crm", rotulo: "Clientes" }, { chave: "nps-crm", rotulo: "NPS" }, { chave: "flags-crm", rotulo: "Flags" }],
    ferramentas_por_sub: { "quebra-string": "ferramentas-quebra-string", "importacao-consulta": "ferramentas-central-importacao" },
    ferramentas_abas: ["ferramentas-quebra-string", "ferramentas-central-importacao"],
  } });
  definirDadosApp({ abasLiberadas: ["clientes-crm", "nps-crm", "implantacao", "ferramentas-quebra-string", "ferramentas-central-importacao"] });
  definirDadosApp({ configPode: { inicio: true, integracoes: true } });
  definirDadosApp({ casca: {
    usuario: { nome: "duda", perfil: "analista", temFoto: false, foto: "/foto" },
    gruposVisiveis: { crm: true, onboarding: true, ferramentas: true },
    versao: "1.4.43",
    sair: "/logout-app",
  } });
  document.body.dataset.usuarioPerfil = "analista";
  localStorage.clear();
  reiniciarNavegacaoParaTeste();
});

afterEach(() => {
  definirRoteador(null);
  document.body.classList.remove("tela-lista-compacta");
});

describe("Casca", () => {
  it("lateral só com o que está liberado e item ativo pela URL", async () => {
    abrir("/crm/clientes");
    expect(await screen.findByText("tela clientes")).toBeTruthy();
    expect(document.getElementById("nav-sub-clientes-crm")?.classList.contains("ativo")).toBe(true);
    expect(document.getElementById("nav-sub-nps-crm")).toBeTruthy();
    expect(document.getElementById("nav-sub-flags-crm")).toBeNull();
    expect(document.getElementById("sidebar-grupo-equipe")).toBeNull();
    expect(document.getElementById("sidebar-grupo-crm")?.classList.contains("ativo")).toBe(true);
    expect(document.getElementById("topbar-titulo")?.textContent).toBe("Clientes");
    expect(screen.getByText("v1.4.43")).toBeTruthy();
  });

  it("grupo abre e fecha; o item navega", async () => {
    const r = abrir("/");
    await screen.findByText("tela inicial");
    const subnav = document.getElementById("sidebar-subnav-crm")!;
    expect(subnav.classList.contains("hidden")).toBe(true);
    fireEvent.click(document.getElementById("sidebar-grupo-crm")!);
    expect(subnav.classList.contains("hidden")).toBe(false);
    fireEvent.click(document.getElementById("nav-sub-nps-crm")!);
    expect(await screen.findByText("tela nps")).toBeTruthy();
    expect(r.state.location.pathname).toBe("/crm/nps");
  });

  it("recolher fica guardado", async () => {
    abrir("/");
    await screen.findByText("tela inicial");
    fireEvent.click(document.getElementById("sidebar-toggle")!);
    expect(document.getElementById("sidebar")?.classList.contains("recolhida")).toBe(true);
    expect(localStorage.getItem("sidebar_state")).toBe("collapsed");
  });

  it("Ficha: destaca a lista de origem, breadcrumb volta para ela com a busca, título do cliente", async () => {
    const r = abrir("/crm/nps?resp=ana");
    await screen.findByText("tela nps");
    // No navegador a URL é a do roteador; aqui o roteador é em memória.
    window.history.replaceState(null, "", "/crm/nps?resp=ana");
    act(() => irParaFicha("123", "financeiro"));
    expect(await screen.findByText("tela ficha")).toBeTruthy();
    expect(r.state.location.pathname).toBe("/cliente/123/financeiro");
    expect(document.getElementById("nav-sub-nps-crm")?.classList.contains("ativo")).toBe(true);
    expect(document.getElementById("sidebar-subnav-crm")?.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("topbar-titulo")?.textContent).toBe("Ficha do cliente");
    act(() => definirTituloTela("ACME (#123)", "/cliente/123"));
    expect(document.getElementById("topbar-titulo")?.textContent).toBe("ACME (#123)");
    const raiz = document.getElementById("topbar-breadcrumb-raiz")!;
    expect(raiz.classList.contains("hidden")).toBe(false);
    fireEvent.click(raiz);
    expect(await screen.findByText("tela nps")).toBeTruthy();
    expect(r.state.location.pathname + r.state.location.search).toBe("/crm/nps?resp=ana");
    expect(document.getElementById("topbar-breadcrumb-raiz")?.classList.contains("hidden")).toBe(true);
  });

  it("Ficha aberta por link direto conta como vinda de Clientes", async () => {
    abrir("/cliente/9");
    await screen.findByText("tela ficha");
    expect(document.getElementById("nav-sub-clientes-crm")?.classList.contains("ativo")).toBe(true);
  });

  it("Voltar sem página anterior vai para o destino da tela", async () => {
    const r = abrir("/ferramentas/importacao-consulta");
    await screen.findByText("tela ferramentas");
    const voltar = document.getElementById("sidebar-voltar")!;
    expect(voltar.getAttribute("title")).toBe("Voltar para Central de Importação SSX");
    fireEvent.click(voltar);
    await waitFor(() => expect(r.state.location.pathname).toBe("/ferramentas/central-importacao"));
  });

  it("sair da Importação e Consulta encerra a sessão avulsa", async () => {
    aplicarSessaoSsx(true, null);
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const r = abrir("/ferramentas/importacao-consulta");
    await screen.findByText("tela ferramentas");
    act(() => { void r.navigate("/crm/clientes"); });
    await screen.findByText("tela clientes");
    expect(fetchMock).toHaveBeenCalledWith("/api/logout-avulso", { method: "POST" });
    expect(lerSessaoSsx()).toEqual({ autenticado: false, idcentral: null });
    vi.unstubAllGlobals();
  });

  it("Controle de Marcos liga o layout compacto", async () => {
    const r = abrir("/implantacao");
    await screen.findByText("tela marcos");
    expect(document.body.classList.contains("tela-lista-compacta")).toBe(true);
    act(() => { void r.navigate("/"); });
    await screen.findByText("tela inicial");
    expect(document.body.classList.contains("tela-lista-compacta")).toBe(false);
  });

  it("tema: botão e switch do menu mexem no mesmo estado", async () => {
    abrir("/");
    await screen.findByText("tela inicial");
    fireEvent.click(document.getElementById("topbar-tema-toggle")!);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect((document.getElementById("chk-tema-escuro") as HTMLInputElement).checked).toBe(true);
    expect(localStorage.getItem("tema")).toBe("dark");
    fireEvent.click(document.getElementById("chk-tema-escuro")!);
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();
  });

  it("menu do usuário: abre, Minha conta navega, clique fora fecha; nome e foto novos aparecem", async () => {
    const r = abrir("/");
    await screen.findByText("tela inicial");
    const menu = document.getElementById("app-menu-dropdown")!;
    expect(menu.classList.contains("hidden")).toBe(true);
    expect(document.getElementById("topbar-usuario-cargo")?.textContent).toBe("Analista");
    fireEvent.click(document.getElementById("btn-app-menu")!);
    expect(menu.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("btn-configuracoes")).toBeTruthy();
    fireEvent.click(document.body);
    expect(menu.classList.contains("hidden")).toBe(true);
    fireEvent.click(document.getElementById("btn-app-menu")!);
    fireEvent.click(document.getElementById("btn-minha-conta")!);
    await waitFor(() => expect(r.state.location.pathname).toBe("/minha-conta"));
    act(() => definirUsuarioNaCasca({ nome: "Duda Melo", foto: "data:x" }));
    expect(document.querySelector(".topbar-usuario-nome")?.textContent).toBe("Duda Melo");
    expect(document.getElementById("topbar-avatar-img")?.classList.contains("hidden")).toBe(false);
  });

  it("busca global: digita, aparece o cliente, Enter abre a Ficha", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, clientes: [
      { idcentral: 2, cliente: "Beta Alfa" }, { idcentral: 1, cliente: "Alfa Transportes" }, { idcentral: 3, cliente: "Gama" },
    ] }))));
    const r = abrir("/crm/clientes");
    await screen.findByText("tela clientes");
    const input = document.getElementById("topbar-busca-input") as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "alfa" } });
    await waitFor(() => expect(document.querySelectorAll("#topbar-busca-resultados .busca-global-item").length).toBe(2));
    // Nome que começa com o termo vem antes.
    expect(document.querySelector("#topbar-busca-resultados .busca-global-item")?.textContent).toContain("Alfa Transportes");
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(r.state.location.pathname).toBe("/cliente/1"));
    vi.unstubAllGlobals();
  });
});
