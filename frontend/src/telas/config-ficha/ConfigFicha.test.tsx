import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BarraConfigFicha } from "./BarraConfigFicha";
import { ModalConfigMigracao, corpoMigracao, type PropsConfigMigracao } from "./ModalConfigMigracao";
import { ModalCredencialFicha, abrirModalCredencialFicha, fecharModalCredencialFicha, type PropsCredencialFicha } from "./ModalCredencialFicha";

let chamadas: { metodo: string; url: string; corpo: any }[] = [];
let respostas: Record<string, unknown> = {};

beforeEach(() => {
  chamadas = [];
  respostas = {};
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const metodo = init?.method || "GET";
    chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const chave = `${metodo} ${url}`;
    if (chave in respostas) return new Response(JSON.stringify(respostas[chave]));
    if (url.endsWith("/modelos") && metodo === "GET") {
      return new Response(JSON.stringify({ ok: true, modelos: [{ id: 1, modelo: "J16", porta: "123", comando_template: "ip,{porta}" }] }));
    }
    return new Response(JSON.stringify({ ok: true }));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  fecharModalCredencialFicha();
});

describe("BarraConfigFicha", () => {
  it("mostra só os itens que o cliente tem e troca de painel", () => {
    const trocar = vi.fn();
    render(<BarraConfigFicha ativa="credenciais" lateral={{ temImplantacao: false, temMigracao: true }} trocar={trocar} />);
    expect(screen.queryByText("Implantação")).toBeNull();
    fireEvent.click(screen.getByText("Credenciais SSX"));
    expect(trocar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Migração"));
    expect(trocar).toHaveBeenCalledWith("migracao");
    expect(screen.getByText("Credenciais SSX").className).toContain("ativo");
  });
});

const BASE = "/api/clientes/7/migracoes/3";
function propsMigracao(extra: Partial<PropsConfigMigracao> = {}): PropsConfigMigracao {
  return {
    titulo: "Rastreia Já — Configurações de Migração", baseUrl: BASE, perfilAdm: false, lateral: null,
    migracao: {
      responsavel_operacional: "Duda", etapa: "comando_enviado", plataforma_origem: "iTrack", link_acesso_origem: "https://x",
      login_acesso_origem: "u", senha_acesso_origem: "s", link_planilha: "", qtd_clientes: 3, qtd_placas: null, percentual_migracao: 40,
    },
    acoes: {
      buscarUsuarios: vi.fn(async () => [{ nome: "Duda" }, { nome: "João" }]),
      salvo: vi.fn(), planilhaCriada: vi.fn(), trocarAba: vi.fn(), fechado: vi.fn(),
    },
    ...extra,
  };
}

describe("ModalConfigMigracao", () => {
  it("payload sem idcentral/cs", () => {
    expect(corpoMigracao({
      responsavel_operacional: " Duda ", plataforma_origem: " X ", link_acesso_origem: "", login_acesso_origem: "",
      senha_acesso_origem: " s ", link_planilha: " l ", qtd_clientes: "1", qtd_placas: "0", percentual_migracao: "5",
    })).toEqual({
      responsavel_operacional: "Duda", plataforma_origem: "X", link_acesso_origem: "", login_acesso_origem: "",
      senha_acesso_origem: " s ", link_planilha: "l", qtd_clientes: "1", qtd_placas: "0", percentual_migracao: "5",
    });
  });

  it("mostra os campos, a etapa travada e salva pelo PUT", async () => {
    const p = propsMigracao();
    const fechar = vi.fn();
    render(<ModalConfigMigracao props={p} aoFechar={fechar} />);
    expect(screen.getByText("Rastreia Já — Configurações de Migração")).toBeTruthy();
    const etapa = screen.getByLabelText(/^Etapa/) as HTMLSelectElement;
    expect(etapa.value).toBe("comando_enviado");
    expect(etapa.disabled).toBe(true);
    expect((screen.getByLabelText(/^Quantidade de Placas/) as HTMLInputElement).value).toBe("0");
    expect(await screen.findByText("J16")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Ex: iTrack, Fleety..."), { target: { value: "Fleety" } });
    await act(async () => { fireEvent.click(screen.getByText("Salvar")); });
    const put = chamadas.find((c) => c.metodo === "PUT" && c.url === BASE)!;
    expect(put.corpo).toMatchObject({ plataforma_origem: "Fleety", responsavel_operacional: "Duda", qtd_clientes: "3", percentual_migracao: "40" });
    expect(put.corpo.idcentral).toBeUndefined();
    expect(fechar).toHaveBeenCalled();
    expect(p.acoes.salvo).toHaveBeenCalled();
  });

  it("criar planilha preenche e trava o link; admin libera com confirmação e substitui", async () => {
    respostas[`POST ${BASE}/criar-planilha`] = { ok: true, link: "https://planilha/1" };
    const p = propsMigracao({ perfilAdm: true });
    render(<ModalConfigMigracao props={p} aoFechar={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByText("Criar planilha")); });
    expect(chamadas.find((c) => c.url.endsWith("/criar-planilha"))!.corpo).toEqual({ substituir: false });
    const campo = screen.getByLabelText("Link da planilha de migração") as HTMLInputElement;
    expect(campo.value).toBe("https://planilha/1");
    expect(campo.readOnly).toBe(true);
    expect(p.acoes.planilhaCriada).toHaveBeenCalled();
    expect(screen.queryByText("Criar planilha")).toBeNull();
    fireEvent.click(screen.getByText("Liberar edição"));
    const dialogo = screen.getByText("Liberar edição da planilha").closest(".modal") as HTMLElement;
    fireEvent.click(within(dialogo).getByText("Liberar edição"));
    expect(campo.readOnly).toBe(false);
    respostas[`POST ${BASE}/criar-planilha`] = { ok: true, link: "https://planilha/2" };
    await act(async () => { fireEvent.click(screen.getByText("Criar planilha")); });
    expect(chamadas.filter((c) => c.url.endsWith("/criar-planilha"))[1].corpo).toEqual({ substituir: true });
  });

  it("sem admin, link salvo fica travado e sem 'Liberar edição'", () => {
    render(<ModalConfigMigracao props={propsMigracao({ migracao: { link_planilha: "https://p" } })} aoFechar={vi.fn()} />);
    expect((screen.getByLabelText("Link da planilha de migração") as HTMLInputElement).readOnly).toBe(true);
    expect(screen.queryByText("Liberar edição")).toBeNull();
    expect(screen.queryByText("Criar planilha")).toBeNull();
  });

  it("modelos: adicionar mostra veículos atualizados; editar e excluir", async () => {
    respostas[`POST ${BASE}/modelos`] = { ok: true, veiculos_atualizados: 2 };
    render(<ModalConfigMigracao props={propsMigracao()} aoFechar={vi.fn()} />);
    await screen.findByText("J16");
    fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: " GT06 " } });
    fireEvent.change(screen.getByLabelText("Porta"), { target: { value: "5000" } });
    await act(async () => { fireEvent.submit(screen.getByLabelText("Modelo").closest("form")!); });
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === `${BASE}/modelos`)!.corpo).toEqual({ modelo: "GT06", porta: "5000", comando_template: "" });
    expect(screen.getByText("Comando atualizado em 2 veículo(s) já cadastrado(s) com esse modelo.")).toBeTruthy();
    fireEvent.click(screen.getByText("Editar"));
    expect((screen.getByLabelText("Modelo") as HTMLInputElement).value).toBe("J16");
    expect(screen.getByText("Cancelar edição")).toBeTruthy();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await act(async () => { fireEvent.click(screen.getByText("Excluir")); });
    expect(chamadas.some((c) => c.metodo === "DELETE" && c.url === `${BASE}/modelos/1`)).toBe(true);
  });

  it("barra lateral marca Migração", () => {
    render(<ModalConfigMigracao props={propsMigracao({ lateral: { temImplantacao: true, temMigracao: true } })} aoFechar={vi.fn()} />);
    expect(screen.getByText("Migração").className).toContain("ativo");
    expect(document.querySelector(".modal.tem-sidebar-config.modal-grande")).toBeTruthy();
  });
});

function propsCredencial(extra: Partial<PropsCredencialFicha> = {}): PropsCredencialFicha {
  return { idcentral: "12 3", loginAtual: "admin@x", lateral: null, acoes: { salvo: vi.fn(), trocarAba: vi.fn(), fechado: vi.fn() }, ...extra };
}

describe("ModalCredencialFicha", () => {
  it("salva login e senha e recarrega", async () => {
    const p = propsCredencial();
    const fechar = vi.fn();
    render(<ModalCredencialFicha props={p} aoFechar={fechar} />);
    expect((screen.getByLabelText("Login") as HTMLInputElement).value).toBe("admin@x");
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "nova" } });
    await act(async () => { fireEvent.click(screen.getByText("Salvar")); });
    expect(chamadas[0]).toMatchObject({ metodo: "PUT", url: "/api/ficha/12%203/credencial", corpo: { login: "admin@x", senha: "nova" } });
    expect(fechar).toHaveBeenCalled();
    expect(p.acoes.salvo).toHaveBeenCalled();
  });

  it("erro avisa e não fecha", async () => {
    respostas["PUT /api/ficha/12%203/credencial"] = { ok: false, error: "Login inválido." };
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    const fechar = vi.fn();
    render(<ModalCredencialFicha props={propsCredencial()} aoFechar={fechar} />);
    await act(async () => { fireEvent.click(screen.getByText("Salvar")); });
    expect(alerta).toHaveBeenCalledWith("Erro ao salvar: Login inválido.");
    expect(fechar).not.toHaveBeenCalled();
  });

  it("pela ponte: Fechar avisa (limpa o contexto); troca de painel não", async () => {
    const p = propsCredencial({ lateral: { temImplantacao: true, temMigracao: false } });
    abrirModalCredencialFicha(p);
    fireEvent.click(await screen.findByText("Implantação"));
    expect(p.acoes.trocarAba).toHaveBeenCalledWith("implantacao");
    fecharModalCredencialFicha();
    await waitFor(() => expect(screen.queryByText("Credencial SSX do cliente")).toBeNull());
    expect(p.acoes.fechado).not.toHaveBeenCalled();
    abrirModalCredencialFicha(p);
    fireEvent.click(await screen.findByLabelText("Fechar"));
    await waitFor(() => expect(screen.queryByText("Credencial SSX do cliente")).toBeNull());
    expect(p.acoes.fechado).toHaveBeenCalled();
  });
});
