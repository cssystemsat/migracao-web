import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ModalCadastroCliente, abrirModalCadastroCliente, corpoCadastro, fecharModalCadastroCliente, textoImplantado,
  type PropsCadastroCliente,
} from "./ModalCadastroCliente";

const CLIENTE = {
  id: 7, idcentral: "123", codigo_idcentral: "9", cliente: "Rastreia Já", data_entrada: "2026-11-01", estagio: "onboarding",
  csm: "Ana", implantador: "Bia", objetivo: "Crescer", valor_contrato: 1500, momento: "Starter", vendedor: "Caio",
  persona: "Associação", decisor_nome: "Dani", decisor_whatsapp: "21999", estado: "RJ", cidade: "Niterói",
  implantado: true, implantado_em: "2026-12-10", implantado_por: "Ana",
};

let chamadas: { metodo: string; url: string; corpo: any }[] = [];
let resposta: unknown = { ok: true, cliente: { id: 7, idcentral: "123" } };

function props(extra: Partial<PropsCadastroCliente> = {}, acoes: Partial<PropsCadastroCliente["acoes"]> = {}): PropsCadastroCliente {
  return {
    cliente: { ...CLIENTE }, estagio: "onboarding", perfilAdm: false, implantadoTravado: false, lateral: null,
    queries: { implantador: "carteira=CS&fase=implantacao", comercial: "carteira=Comercial", csDaFase: (f) => `carteira=CS&fase=${f}` },
    acoes: {
      buscarUsuarios: vi.fn(async (q: string) => (q.includes("ongoing") ? [{ nome: "Olga" }] : [{ nome: "Ana" }, { nome: "Bia" }, { nome: "Caio" }])),
      carregarEstados: vi.fn(async () => [{ value: "RJ", label: "Rio de Janeiro" }, { value: "SP", label: "São Paulo" }]),
      carregarMunicipios: vi.fn(async (uf: string) => (uf === "RJ" ? [{ value: "Niterói", label: "Niterói" }] : [{ value: "Santos", label: "Santos" }])),
      salvarImplantado: vi.fn(async (v: boolean) => ({ implantado: v, implantado_em: v ? "2026-12-22" : null, implantado_por: v ? "Bia" : null })),
      salvo: vi.fn(), trocarAba: vi.fn(), fechado: vi.fn(),
      ...acoes,
    },
    ...extra,
  };
}

beforeEach(() => {
  chamadas = [];
  resposta = { ok: true, cliente: { id: 7, idcentral: "123" } };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    chamadas.push({ metodo: init?.method || "GET", url: String(entrada), corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(resposta));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  fecharModalCadastroCliente();
});

describe("regras do cadastro", () => {
  it("monta o mesmo payload de antes", () => {
    expect(corpoCadastro({
      idcentral: " 12 ", cliente: " X ", data_entrada: "2026-01-01", objetivo: "", valor_contrato: "10", csm: "Ana",
      implantador: "", estagio: "ongoing", momento: "", vendedor: "", persona: "", decisor_nome: "", decisor_whatsapp: "",
      estado: "RJ", cidade: " Niterói ", codigo_idcentral: "",
    })).toEqual({
      idcentral: "12", cliente: "X", data_entrada: "2026-01-01", objetivo: "", valor_contrato: "10", csm: "Ana", implantador: "",
      estagio: "ongoing", momento: "", vendedor: "", persona: "", decisor_nome: "", decisor_whatsapp: "", estado: "RJ",
      cidade: "Niterói", codigo_idcentral: "",
    });
  });

  it("texto do implantado", () => {
    expect(textoImplantado({ implantado: true, implantado_em: "2026-12-10", implantado_por: "Ana" })).toBe("desde 10/12/2026 · Ana");
    expect(textoImplantado({ implantado: true, implantado_em: null, implantado_por: null })).toBe("");
    expect(textoImplantado({ implantado: false, implantado_em: "2026-12-10", implantado_por: null })).toBe("");
  });
});

describe("ModalCadastroCliente", () => {
  it("criar: só o essencial, IdCentral obrigatório e POST", async () => {
    const p = props({ cliente: null, estagio: "ongoing" });
    render(<ModalCadastroCliente props={p} aoFechar={vi.fn()} />);
    expect(screen.getByText("Adicionar cliente")).toBeTruthy();
    expect(screen.getByText("Só o IdCentral é obrigatório — complete o resto quando quiser.")).toBeTruthy();
    expect(screen.queryByText("Cliente implantado?")).toBeNull();
    expect(screen.queryByText("Código IdCentral")).toBeNull();
    expect((screen.getByLabelText("Fase de vida") as HTMLSelectElement).value).toBe("ongoing");
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    fireEvent.submit(screen.getByText("Adicionar").closest("form")!);
    expect(alerta).toHaveBeenCalledWith("Informe o IdCentral do cliente.");
    fireEvent.change(screen.getByPlaceholderText("Ex.: 1234"), { target: { value: "555" } });
    fireEvent.change(screen.getByPlaceholderText("Nome da central"), { target: { value: "Nova" } });
    await act(async () => { fireEvent.click(screen.getByText("Adicionar")); });
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.url).toBe("/api/clientes");
    expect(post.corpo).toMatchObject({ idcentral: "555", cliente: "Nova", estagio: "ongoing" });
    expect(p.acoes.salvo).toHaveBeenCalledWith({ id: 7, idcentral: "123" }, null);
  });

  it("editar: campos completos, travas por perfil e PUT", async () => {
    const p = props();
    const fechar = vi.fn();
    render(<ModalCadastroCliente props={p} aoFechar={fechar} />);
    expect(screen.getByText("Editar cliente")).toBeTruthy();
    expect((screen.getByPlaceholderText("Ex.: 1234") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Código IdCentral") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("desde 10/12/2026 · Ana")).toBeTruthy();
    await waitFor(() => expect(screen.getByDisplayValue("Rio de Janeiro")).toBeTruthy());
    await waitFor(() => expect(screen.getByDisplayValue("Niterói")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Objetivo"), { target: { value: "Dobrar" } });
    await act(async () => { fireEvent.click(screen.getByText("Salvar edição")); });
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/clientes/7");
    expect(put.corpo).toMatchObject({ objetivo: "Dobrar", csm: "Ana", estado: "RJ", cidade: "Niterói", persona: "Associação", valor_contrato: "1500" });
    expect(fechar).toHaveBeenCalled();
    expect(p.acoes.salvo).toHaveBeenCalledWith({ id: 7, idcentral: "123" }, 7);
  });

  it("admin edita IdCentral e código", () => {
    render(<ModalCadastroCliente props={props({ perfilAdm: true })} aoFechar={vi.fn()} />);
    expect((screen.getByPlaceholderText("Ex.: 1234") as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText("Código IdCentral") as HTMLInputElement).disabled).toBe(false);
  });

  it("erro do servidor avisa e mantém o modal", async () => {
    resposta = { ok: false, error: "IdCentral já existe." };
    const fechar = vi.fn();
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    const p = props();
    render(<ModalCadastroCliente props={p} aoFechar={fechar} />);
    await act(async () => { fireEvent.click(screen.getByText("Salvar edição")); });
    expect(alerta).toHaveBeenCalledWith("Erro ao salvar: IdCentral já existe.");
    expect(fechar).not.toHaveBeenCalled();
    expect(p.acoes.salvo).not.toHaveBeenCalled();
  });

  it("trocar a fase refaz a lista de CS e mantém o atual com aviso", async () => {
    const p = props();
    render(<ModalCadastroCliente props={p} aoFechar={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Fase de vida"), { target: { value: "ongoing" } });
    await waitFor(() => expect(p.acoes.buscarUsuarios).toHaveBeenCalledWith("carteira=CS&fase=ongoing"));
    expect(await screen.findByText("⚠ Ana (não elegível)")).toBeTruthy();
  });

  it("'Cliente implantado?' salva na hora; Ongoing trava", async () => {
    const p = props();
    const { unmount } = render(<ModalCadastroCliente props={p} aoFechar={vi.fn()} />);
    await act(async () => { fireEvent.change(screen.getByLabelText(/^Cliente implantado\?/), { target: { value: "nao" } }); });
    expect(p.acoes.salvarImplantado).toHaveBeenCalledWith(false);
    expect((screen.getByLabelText(/^Cliente implantado\?/) as HTMLSelectElement).value).toBe("nao");
    unmount();
    render(<ModalCadastroCliente props={props({ implantadoTravado: true, cliente: { ...CLIENTE, implantado: false } })} aoFechar={vi.fn()} />);
    const sel = screen.getByLabelText(/^Cliente implantado\?/) as HTMLSelectElement;
    expect(sel.value).toBe("sim");
    expect(sel.disabled).toBe(true);
  });

  it("barra lateral da Ficha troca de painel", () => {
    const p = props({ lateral: { temImplantacao: true, temMigracao: false } });
    render(<ModalCadastroCliente props={p} aoFechar={vi.fn()} />);
    expect(screen.queryByText("Migração")).toBeNull();
    fireEvent.click(screen.getByText("Credenciais SSX"));
    expect(p.acoes.trocarAba).toHaveBeenCalledWith("credenciais");
    expect(document.querySelector(".modal.tem-sidebar-config")).toBeTruthy();
  });

  it("abrir pela ponte: fechar avisa; fechar pela troca de painel não", async () => {
    const p = props();
    abrirModalCadastroCliente(p);
    expect(await screen.findByText("Editar cliente")).toBeTruthy();
    fecharModalCadastroCliente();
    await waitFor(() => expect(screen.queryByText("Editar cliente")).toBeNull());
    expect(p.acoes.fechado).not.toHaveBeenCalled();
    abrirModalCadastroCliente(p);
    fireEvent.click(await screen.findByText("Cancelar"));
    await waitFor(() => expect(screen.queryByText("Editar cliente")).toBeNull());
    expect(p.acoes.fechado).toHaveBeenCalled();
  });
});
