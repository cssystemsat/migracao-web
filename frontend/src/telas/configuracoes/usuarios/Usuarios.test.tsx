import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definirOnlineParaTeste } from "../../../presenca";
import type { Catalogo } from "../permissoes";
import { TelaConfiguracoes } from "../TelaConfiguracoes";
import { atribuicoes, chipsAtribuicoes, rotuloUltimoAcesso, type Usuario } from "./regras";
import { definirDadosApp } from "../../../dadosApp";

const CATALOGO: Catalogo = {
  grupos: [],
  abas: [{ chave: "dashboard", rotulo: "Dashboard" }, { chave: "nps-crm", rotulo: "NPS" }, { chave: "config-usuarios", rotulo: "Usuários" }],
  config_abas: ["config-usuarios"],
};

const ANA: Usuario = {
  id: "u1", usuario: "ana", nome: "Ana", sobrenome: "Souza", nome_responsavel: "Ana Souza", perfil: "analista",
  area: "CS", cargo: "Analista", ativo: true, tem_carteira: true, carteira_fases: ["onboarding"],
  clientes: { csm: 3 }, ultimo_acesso: new Date().toISOString(), perfil_acesso_id: 7, permissoes_personalizadas: null,
};
const BRUNO: Usuario = { id: "u2", usuario: "bruno", perfil: "adm", ativo: false, ultimo_acesso: null, senha_provisoria: true };

type Rota = (corpo: unknown) => unknown;
let rotas: Record<string, Rota>;
let chamadas: { chave: string; corpo: unknown }[];

beforeEach(() => {
  rotas = {
    "GET /api/app-usuarios": () => ({ ok: true, usuarios: [ANA, BRUNO] }),
    "GET /api/perfis-acesso": () => ({ ok: true, templates: [{ id: 7, nome: "Time CS", area: "CS", permissoes: { "nps-crm": ["ver"] }, n_abas: 1, n_usuarios: 1 }] }),
  };
  chamadas = [];
  definirDadosApp({ permissoesCatalogo: CATALOGO });
  definirDadosApp({ equipeRegras: {
    areas: ["CS", "Comercial", "Financeiro"], cargos: ["Analista", "Supervisor"],
    fases: [{ valor: "implantacao", rotulo: "Implantação" }, { valor: "onboarding", rotulo: "Onboarding" }],
    area_carteira_com_fases: "CS", area_carteira_sem_fases: "Comercial",
  } });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const chave = `${init?.method || "GET"} ${String(url)}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ chave, corpo });
    const rota = rotas[chave];
    return new Response(JSON.stringify(rota ? rota(corpo) : { ok: false, error: `sem rota ${chave}` }));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  definirOnlineParaTeste([]);
});

describe("regras de usuário", () => {
  it("carteira de CS exige fase; supervisão só para Supervisor de CS", () => {
    definirDadosApp({ equipeRegras: { area_carteira_com_fases: "CS", area_carteira_sem_fases: "Comercial" } });
    expect(atribuicoes({ area: "CS", cargo: "", temCarteira: true, fases: [] })).toEqual({ erro: "Marque pelo menos uma fase da carteira." });
    expect(atribuicoes({ area: "Comercial", cargo: "", temCarteira: true, fases: ["x"], supervisiona: ["x"] }))
      .toEqual({ payload: { tem_carteira: true, carteira_fases: [], supervisiona: [] } });
    expect(atribuicoes({ area: "Financeiro", cargo: "", temCarteira: true, fases: [] })).toEqual({ payload: { tem_carteira: false, carteira_fases: [] } });
    expect(atribuicoes({ area: "CS", cargo: "Supervisor", temCarteira: false, fases: [], supervisiona: ["a"] }))
      .toEqual({ payload: { tem_carteira: false, carteira_fases: [], supervisiona: ["a"] } });
  });

  it("rótulos de último acesso e chips", () => {
    const agora = Date.parse("2026-12-17T12:00:00Z");
    expect(rotuloUltimoAcesso("2026-12-17T11:59:00Z", agora)).toBe("Online agora");
    expect(rotuloUltimoAcesso("2026-12-17T11:30:00Z", agora)).toBe("há 30 min");
    expect(rotuloUltimoAcesso("2026-12-16T11:00:00Z", agora)).toBe("ontem");
    expect(rotuloUltimoAcesso("2026-09-01T11:00:00Z", agora)).toBe("há 3 meses");
    expect(chipsAtribuicoes({ ...ANA, supervisiona: ["implantacao"] })).toEqual(["Supervisiona: Implantação", "Carteira: Onboarding"]);
  });
});

describe("Configurações → Usuários", () => {
  it("lista com abas, carteira, online e inativo", async () => {
    definirOnlineParaTeste(["u1"]);
    render(<TelaConfiguracoes painel="admin" pode={{ admin: true }} />);
    const linhaAna = (await screen.findByText("ana")).closest("tr")!;
    expect(within(linhaAna).getByText("Time CS")).toBeTruthy();
    expect(within(linhaAna).getByText("Carteira: Onboarding")).toBeTruthy();
    expect(within(linhaAna).getByText("3")).toBeTruthy();
    expect(within(linhaAna).getByText("Online agora").className).toBe("online");
    const linhaBruno = screen.getByText("bruno").closest("tr")!;
    expect(linhaBruno.className).toContain("usuario-inativo");
    expect(within(linhaBruno).getByText("Acesso total")).toBeTruthy();
    expect(within(linhaBruno).getByText("senha provisória")).toBeTruthy();
    expect(within(linhaBruno).getByText("Nunca acessou")).toBeTruthy();
  });

  it("desativar com clientes pendentes mostra a lista e Transferir agora", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    rotas["PUT /api/app-usuarios/u1/ativo"] = () => ({
      ok: false, codigo: "clientes_pendentes", error: "Ana ainda tem clientes.",
      clientes: [{ cliente_id: 10, cliente: "Frota X", idcentral: "123", vinculo: "csm", fase: "onboarding" }],
    });
    render(<TelaConfiguracoes painel="admin" pode={{ admin: true }} />);
    fireEvent.click(await screen.findByLabelText("Ativo: Ana Souza"));
    expect(await screen.findByText("Ana ainda tem clientes.")).toBeTruthy();
    expect(screen.getByText(/Frota X \(123\) — CSM · Onboarding/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Transferir agora" })).toBeTruthy();
  });

  it("editar: personalizar abas manda permissões e deixa de seguir o template", async () => {
    rotas["PUT /api/app-usuarios/u1"] = () => ({ ok: true });
    render(<TelaConfiguracoes painel="admin" pode={{ admin: true }} />);
    fireEvent.click(await screen.findByLabelText("Editar Ana Souza"));
    expect(screen.getByRole("button", { name: "Transferir carteira" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Perfil de acesso" }));
    await waitFor(() => expect((screen.getByRole("checkbox", { name: /NPS/ }) as HTMLInputElement).checked).toBe(true));
    fireEvent.click(screen.getByRole("checkbox", { name: /Dashboard/ }));
    expect(screen.getByText("Este usuário vai deixar de seguir o template Time CS.")).toBeTruthy();
    expect(screen.getByText("Personalizado (baseado em Time CS)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar edição" }));
    await waitFor(() => expect(chamadas.some((c) => c.chave === "PUT /api/app-usuarios/u1")).toBe(true));
    const corpo = chamadas.find((c) => c.chave === "PUT /api/app-usuarios/u1")!.corpo as Record<string, unknown>;
    expect(corpo.perfil_acesso_id).toBe(7);
    expect(corpo.permissoes_personalizadas).toEqual({ dashboard: ["ver"], "nps-crm": ["ver"] });
    expect(corpo.carteira_fases).toEqual(["onboarding"]);
  });

  it("criar: área sugere o template; sem fase na carteira de CS dá erro", async () => {
    render(<TelaConfiguracoes painel="admin" pode={{ admin: true }} />);
    await screen.findByText("ana");
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar usuário" }));
    const modal = screen.getByRole("dialog");
    fireEvent.change(within(modal).getByLabelText("Login"), { target: { value: "caio" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Senha padrão" }));
    fireEvent.change(within(modal).getByLabelText("Área"), { target: { value: "CS" } });
    expect(await within(modal).findByText("Sugerido pela área CS.")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Adicionar" }));
    expect(await within(modal).findByText("Marque pelo menos uma fase da carteira.")).toBeTruthy();
    rotas["POST /api/app-usuarios"] = () => ({ ok: true });
    fireEvent.click(within(modal).getByRole("checkbox", { name: /Implantação/ }));
    fireEvent.click(within(modal).getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const corpo = chamadas.find((c) => c.chave === "POST /api/app-usuarios")!.corpo as Record<string, unknown>;
    expect(corpo).toMatchObject({ usuario: "caio", senha: "123456", area: "CS", perfil_acesso_id: 7, permissoes_personalizadas: null, tem_carteira: true, carteira_fases: ["implantacao"] });
  });

  it("cadastro em massa mostra os logins criados", async () => {
    rotas["POST /api/app-usuarios/lote"] = () => ({ ok: true, criados: [{ nome_responsavel: "João", usuario: "joao" }], ignorados: ["Maria"] });
    render(<TelaConfiguracoes painel="admin" pode={{ admin: true }} />);
    await screen.findByText("ana");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar vários de uma vez" }));
    fireEvent.change(screen.getByLabelText("Nomes, um por linha"), { target: { value: "João\nMaria\n" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar usuários" }));
    expect(await screen.findByText(/1 usuário\(s\) criado\(s\):/)).toBeTruthy();
    const corpo = chamadas.find((c) => c.chave === "POST /api/app-usuarios/lote")!.corpo as Record<string, unknown>;
    expect(corpo).toMatchObject({ nomes: ["João", "Maria"], perfil: "visualizacao", area: "Comercial", tem_carteira: true, carteira_fases: [] });
  });
});
