import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArvoreAbas } from "../ArvoreAbas";
import { abasDePermissoes, abasPadrao, permissoesDeAbas, type Catalogo } from "../permissoes";
import { TelaConfiguracoes } from "../TelaConfiguracoes";
import { linhasParaItens, nomeDuplicado } from "./objetivos";
import { limparTemplatesObjetivo } from "../../ficha/implantacao/objetivos";

vi.mock("../../ficha/implantacao/objetivos", () => ({ limparTemplatesObjetivo: vi.fn() }));

const CATALOGO: Catalogo = {
  grupos: [{ chave: "crm", rotulo: "CRM", icone: "groups" }],
  abas: [
    { chave: "dashboard", rotulo: "Dashboard" },
    { chave: "clientes-crm", rotulo: "Clientes", grupo: "crm" },
    { chave: "nps-crm", rotulo: "NPS", grupo: "crm" },
    { chave: "config-usuarios", rotulo: "Usuários" },
  ],
  config_abas: ["config-usuarios"],
};

type Rota = (corpo: unknown) => unknown;
let rotas: Record<string, Rota>;
let chamadas: { chave: string; corpo: unknown }[];

beforeEach(() => {
  rotas = {};
  chamadas = [];
  window.PERMISSOES_CATALOGO = CATALOGO;
  window.EQUIPE_REGRAS = { areas: ["CS", "Comercial"] };
  window.irParaTela = vi.fn();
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
  delete window.PERMISSOES_CATALOGO;
  delete window.EQUIPE_REGRAS;
  delete window.irParaTela;
});

describe("regras de permissão e de objetivos", () => {
  it("converte permissões <-> abas e o padrão exclui Configurações", () => {
    expect([...abasDePermissoes({ "nps-crm": ["ver"], "x": ["ver"], dashboard: [] }, CATALOGO)]).toEqual(["nps-crm"]);
    expect(permissoesDeAbas(new Set(["dashboard", "inexistente"]), CATALOGO)).toEqual({ dashboard: ["ver"] });
    expect([...abasPadrao(CATALOGO)]).toEqual(["dashboard", "clientes-crm", "nps-crm"]);
  });

  it("linhas viram itens; nome repetido ignora maiúsculas e o próprio template", () => {
    expect(linhasParaItens(" a \n\n b ")).toEqual([{ texto: "a" }, { texto: "b" }]);
    const ts = [{ id: 1, nome: "Vídeo", itens: [] }];
    expect(nomeDuplicado(ts, " vídeo ", null)).toBe(true);
    expect(nomeDuplicado(ts, "vídeo", 1)).toBe(false);
  });
});

describe("ArvoreAbas", () => {
  it("grupo marca os filhos, fica intermediário com parte, e Liberar todas/Limpar", () => {
    const aoMudar = vi.fn();
    const { rerender } = render(<ArvoreAbas marcadas={new Set(["clientes-crm"])} aoMudar={aoMudar} catalogo={CATALOGO} />);
    expect(screen.getByText("1 de 4 abas liberadas")).toBeTruthy();
    const grupo = screen.getByText("CRM").closest("label")!.querySelector("input")!;
    expect(grupo.indeterminate).toBe(true);
    expect(screen.getByText("1/2")).toBeTruthy();
    fireEvent.click(grupo);
    expect([...aoMudar.mock.calls[0][0]].sort()).toEqual(["clientes-crm", "nps-crm"]);
    fireEvent.click(screen.getByRole("button", { name: "Liberar todas" }));
    expect(aoMudar.mock.calls[1][0].size).toBe(4);
    fireEvent.click(screen.getByRole("button", { name: /Expandir ou recolher CRM/ }));
    expect(screen.getByText("NPS").closest("ul")).toHaveClass("hidden");
    rerender(<ArvoreAbas marcadas={new Set()} aoMudar={aoMudar} catalogo={CATALOGO} desabilitada />);
    expect(screen.getByRole("button", { name: "Limpar" })).toBeDisabled();
  });
});

describe("Templates", () => {
  it("escolha esconde Perfis de acesso sem permissão", () => {
    render(<TelaConfiguracoes painel="templates" pode={{ templates: true }} />);
    expect(screen.queryByRole("button", { name: /Perfis de acesso/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Objetivos de implantação/ }));
    expect(window.irParaTela).toHaveBeenCalledWith("configuracoes", { sub: "templates", sub2: "objetivos", sub3: undefined });
  });

  it("objetivos: cria com sub-atividades (várias de uma vez), valida vazio e avisa a Ficha", async () => {
    rotas["GET /api/objetivos-templates"] = () => ({ ok: true, templates: [{ id: 1, nome: "Universal", universal: true, prazo_dias: 1, itens: [] }] });
    rotas["POST /api/objetivos-templates"] = (c) => ({ ok: true, template: { id: 2, ...(c as object) } });
    render(<TelaConfiguracoes painel="templates" sub2="objetivos" pode={{}} />);
    const card = (await screen.findByText("Universal")).closest("article")!;
    expect(within(card).getByText("Objetivo universal")).toBeTruthy();
    expect(within(card).getByText("Prazo padrão: 1 dia")).toBeTruthy();
    expect(within(card).queryByRole("button", { name: "Excluir" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Criar template de objetivo" }));
    const modal = screen.getByRole("dialog", { name: "Criar template" });
    fireEvent.change(within(modal).getByPlaceholderText("Ex.: Vídeo Telemetria"), { target: { value: "universal" } });
    fireEvent.click(within(modal).getByRole("button", { name: "+ Adicionar sub-atividade" }));
    fireEvent.click(within(modal).getByRole("button", { name: "Salvar template" }));
    expect(await within(modal).findByText("Preencha ou remova as sub-atividades vazias.")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Excluir sub-atividade" }));
    fireEvent.click(within(modal).getByRole("button", { name: "Salvar template" }));
    expect(await within(modal).findByText("Já existe um template com esse nome.")).toBeTruthy();

    fireEvent.change(within(modal).getByPlaceholderText("Ex.: Vídeo Telemetria"), { target: { value: "Telemetria" } });
    fireEvent.change(within(modal).getByPlaceholderText("Sem prazo padrão"), { target: { value: "10" } });
    fireEvent.click(within(modal).getByRole("button", { name: "+ Adicionar várias de uma vez" }));
    fireEvent.change(within(modal).getByLabelText("Uma sub-atividade por linha"), { target: { value: "Instalar\nTreinar" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Adicionar linhas" }));
    const inputs = within(modal).getAllByLabelText("Descrição da sub-atividade") as HTMLInputElement[];
    expect(inputs.map((i) => i.value)).toEqual(["Instalar", "Treinar"]);
    fireEvent.click(within(modal).getAllByRole("button", { name: "Mover sub-atividade para baixo" })[0]);
    fireEvent.click(within(modal).getByRole("button", { name: "Salvar template" }));
    expect(await screen.findByText("Template criado.")).toBeTruthy();
    expect(chamadas.find((c) => c.chave === "POST /api/objetivos-templates")!.corpo).toEqual({
      nome: "Telemetria", prazo_dias: 10, itens: [{ id: null, texto: "Treinar" }, { id: null, texto: "Instalar" }],
    });
    expect(screen.getByText("Telemetria")).toBeTruthy();
    expect(limparTemplatesObjetivo).toHaveBeenCalled();
  });

  it("perfis: edita com aviso de quem segue, duplica e mostra quem usa ao excluir", async () => {
    const perfil = { id: 5, nome: "CS", area: "CS", descricao: "Time de CS", permissoes: { "nps-crm": ["ver"] }, n_abas: 1, n_usuarios: 2,
      usuarios: [{ nome: "Ana" }, { nome: "Rui", personalizado: true }] };
    rotas["GET /api/perfis-acesso"] = () => ({ ok: true, templates: [perfil] });
    rotas["PUT /api/perfis-acesso/5"] = () => ({ ok: true });
    rotas["POST /api/perfis-acesso"] = () => ({ ok: true });
    rotas["DELETE /api/perfis-acesso/5"] = () => ({ ok: false, error: "Template em uso.", usuarios: [{ nome: "Ana" }] });
    render(<TelaConfiguracoes painel="templates" sub2="perfis-acesso" pode={{}} />);
    const card = (await screen.findByText("Time de CS")).closest("article")!;
    expect(within(card).getByText("2 usuários")).toHaveAttribute("title", "Ana, Rui (personalizado)");

    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(within(card).getByRole("button", { name: "Editar" }));
    const modal = screen.getByRole("dialog", { name: "Editar perfil de acesso" });
    expect((within(modal).getByRole("checkbox", { name: /NPS/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(modal).getByRole("checkbox", { name: /Dashboard/ }));
    fireEvent.click(within(modal).getByRole("button", { name: "Salvar template" }));
    expect(await screen.findByText("Perfil de acesso salvo.")).toBeTruthy();
    expect(confirmar).toHaveBeenCalledWith("Isso muda o acesso de 1 usuário. Continuar?");
    expect(chamadas.find((c) => c.chave === "PUT /api/perfis-acesso/5")!.corpo).toEqual({
      nome: "CS", area: "CS", descricao: "Time de CS", permissoes: { dashboard: ["ver"], "nps-crm": ["ver"] },
    });

    fireEvent.click(screen.getByRole("button", { name: "Duplicar" }));
    expect((screen.getByDisplayValue("CS (cópia)"))).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar template" }));
    await waitFor(() => expect(chamadas.some((c) => c.chave === "POST /api/perfis-acesso")).toBe(true));

    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    expect(await screen.findByText("Template em uso. Usam este template: Ana.")).toBeTruthy();
  });
});
