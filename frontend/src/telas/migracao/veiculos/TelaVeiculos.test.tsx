import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelaVeiculos } from "./TelaVeiculos";
import { filtrarNovas, linhaEmBranco, parametrosConsulta, resolverComandoModelo, CONSULTA_INICIAL } from "./dadosVeiculos";

const BASE = "/api/clientes/7/migracoes/30";

const veiculo = (id: number, extra: Record<string, unknown> = {}) => ({
  id, cliente: "Transportes A", veiculo: `ABC${id}`, equipamento: "GT06", id_equipamento: `E${id}`, apn: "", ls_apn: "",
  numero_linha: `1199${id}`, comando: "CMD", ultima_comunicacao: "", status: "Aguardando",
  migracao_confirmada_ssx: false, cliente_ssx: "Transportes A", ...extra,
});

let lista: { veiculos: unknown[]; total: number };
const chamadas: { url: string; metodo: string; corpo: unknown }[] = [];
const resumo = { por_status: { Aguardando: 1, Migrado: 1 }, total: 2, por_cliente: { "Transportes A": { migrado: 1, total: 2 } } };

beforeEach(() => {
  chamadas.length = 0;
  lista = { veiculos: [veiculo(1), veiculo(2, { status: "Migrado", migracao_confirmada_ssx: true, cliente_ssx: null })], total: 2 };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const metodo = init?.method || "GET";
    const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    chamadas.push({ url, metodo, corpo });
    const json = (o: unknown) => new Response(JSON.stringify(o));
    if (url.endsWith("/modelos")) return json({ ok: true, modelos: [{ modelo: "GT06", porta: "5001", comando_template: "SERVER,{porta}#" }, { modelo: "J16", porta: "7000", comando_template: "IP,{porta}" }] });
    if (url.startsWith(`${BASE}/veiculos?`)) return json({ ok: true, ...lista, resumo });
    if (url === `${BASE}/veiculos/item`) return json({ ok: true, veiculo: { ...corpo, id: 99, status: "Aguardando" } });
    if (metodo === "PUT") return json({ ok: true, ...corpo });
    if (metodo === "DELETE") return json({ ok: true });
    if (url.endsWith("/verificar-comunicacao")) return json({ ok: true, job_id: "j1" });
    if (url.includes("/verificar-comunicacao/status/")) return json({ ok: true, status: "concluido", status_por_veiculo: { 1: "desatualizado" } });
    if (url === "/api/comando/enviar") return json({ ok: true, resposta: "OK-SMS" });
    return json({ ok: false, error: "rota inesperada" });
  });
});
afterEach(() => vi.restoreAllMocks());

const abrir = async (extra: { somenteLeitura?: boolean } = {}) => {
  const aoFechar = vi.fn();
  render(<TelaVeiculos clienteId={7} migracaoId={30} titulo="Rastreia Já" aoFechar={aoFechar} {...extra} />);
  await screen.findAllByRole("row");
  await waitFor(() => expect(screen.queryByText("Carregando...")).toBeNull());
  return aoFechar;
};
const linhaDe = (placa: string) => screen.getByDisplayValue(placa).closest("tr")!;
const listagens = () => chamadas.filter((c) => c.metodo === "GET" && c.url.startsWith(`${BASE}/veiculos?`));

describe("dadosVeiculos", () => {
  it("monta a consulta, resolve o comando e filtra linhas novas", () => {
    expect(parametrosConsulta({ ...CONSULTA_INICIAL, busca: " abc ", status: "Enviar", colunas: { apn: "x" }, ordem: { campo: "cliente", asc: false } }))
      .toBe("pagina=0&tamanho=100&busca=abc&status=Enviar&col_apn=x&ordenar_por=cliente&ordem=desc");
    expect(resolverComandoModelo("SERVER,{porta}#", "5001")).toBe("SERVER,5001#");
    const a = { ...linhaEmBranco(), cliente: "João" };
    const b = { ...linhaEmBranco(), status: "Enviar" };
    expect(filtrarNovas([a, b], { ...CONSULTA_INICIAL, busca: "joao" })).toEqual([a]);
    expect(filtrarNovas([a, b], { ...CONSULTA_INICIAL, status: "Enviar" })).toEqual([b]);
  });
});

describe("TelaVeiculos", () => {
  it("mostra a página, os chips, a contagem por cliente e os avisos da SSX", async () => {
    await abrir();
    expect(screen.getByRole("heading", { name: "Veículos — Rastreia Já" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Todos (2)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Migrado (1)" })).toBeTruthy();
    expect(within(linhaDe("ABC1")).getByText("(1/2)")).toBeTruthy();
    expect(within(linhaDe("ABC1")).getByText("Ainda não confirmada")).toBeTruthy();
    expect(within(linhaDe("ABC2")).getByText("Confirmada")).toBeTruthy();
    expect(within(linhaDe("ABC2")).getByText("não cadastrado na SSX")).toBeTruthy();
    expect(linhaDe("ABC2").className).toBe("linha-status-migrado");
    expect(screen.getByText("1–2 de 2 veículos")).toBeTruthy();
    expect(screen.getByText("Página 1 de 1")).toBeTruthy();
  });

  it("grava o campo ao sair da célula, só se mudou", async () => {
    await abrir();
    const apn = within(linhaDe("ABC1")).getByLabelText("APN");
    fireEvent.blur(apn);
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    fireEvent.change(apn, { target: { value: "zap.vivo" } });
    await act(async () => { fireEvent.blur(apn); });
    expect(chamadas.find((c) => c.metodo === "PUT")).toEqual({ url: `${BASE}/veiculos/1`, metodo: "PUT", corpo: { apn: "zap.vivo" } });
  });

  it("escolher o modelo grava o equipamento e o comando juntos", async () => {
    await abrir();
    await act(async () => { fireEvent.change(within(linhaDe("ABC1")).getByLabelText("Equipamento"), { target: { value: "J16" } }); });
    expect(chamadas.find((c) => c.metodo === "PUT")?.corpo).toEqual({ equipamento: "J16", comando: "IP,7000" });
    expect((within(linhaDe("ABC1")).getByLabelText("Comando") as HTMLTextAreaElement).value).toBe("IP,7000");
  });

  it("status grava e busca de novo; chip filtra no servidor; ordenar pela coluna", async () => {
    await abrir();
    await act(async () => { fireEvent.change(within(linhaDe("ABC1")).getByLabelText("Status"), { target: { value: "Enviado" } }); });
    expect(chamadas.find((c) => c.metodo === "PUT")?.corpo).toEqual({ status: "Enviado" });
    await waitFor(() => expect(listagens().length).toBeGreaterThanOrEqual(2));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Migrado (1)" })); });
    await waitFor(() => expect(listagens().at(-1)?.url).toContain("status=Migrado"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Veículo/ })); });
    await waitFor(() => expect(listagens().at(-1)?.url).toContain("ordenar_por=veiculo&ordem=asc"));
  });

  it("migração vazia abre com 10 linhas em branco; Cliente + Veículo criam o veículo", async () => {
    lista = { veiculos: [], total: 0 };
    await abrir();
    const linhas = screen.getAllByLabelText("Cliente");
    expect(linhas).toHaveLength(10);
    expect(screen.getByText("10 linha(s) nova(s) ainda não salva(s).")).toBeTruthy();
    const tr = linhas[0].closest("tr")!;
    expect((within(tr).getByLabelText("Status") as HTMLSelectElement).disabled).toBe(true);
    fireEvent.change(within(tr).getByLabelText("Cliente"), { target: { value: "Fulano" } });
    fireEvent.blur(within(tr).getByLabelText("Cliente"));
    expect(chamadas.some((c) => c.url.endsWith("/veiculos/item"))).toBe(false);
    fireEvent.change(within(tr).getByLabelText("Veículo"), { target: { value: "XYZ1" } });
    await act(async () => { fireEvent.blur(within(tr).getByLabelText("Veículo")); });
    const item = chamadas.find((c) => c.url.endsWith("/veiculos/item"))!;
    expect(item.corpo).toMatchObject({ cliente: "Fulano", veiculo: "XYZ1" });
    expect(String((item.corpo as { id: string }).id)).toMatch(/^novo-/);
    expect((within(linhaDe("XYZ1")).getByLabelText("Status") as HTMLSelectElement).disabled).toBe(false);
  });

  it("excluir pede confirmação e apaga no servidor", async () => {
    await abrir();
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(within(linhaDe("ABC1")).getByLabelText("Excluir veículo"));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    await act(async () => { fireEvent.click(within(linhaDe("ABC1")).getByLabelText("Excluir veículo")); });
    expect(confirmar).toHaveBeenCalledWith('Excluir o veículo "ABC1"? Essa ação não pode ser desfeita.');
    expect(chamadas.find((c) => c.metodo === "DELETE")?.url).toBe(`${BASE}/veiculos/1`);
    expect(screen.queryByDisplayValue("ABC1")).toBeNull();
  });

  it("envia o comando das linhas marcadas", async () => {
    await abrir();
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(alerta).toHaveBeenCalledWith("Marque ao menos um veículo pra enviar.");
    fireEvent.click(screen.getByRole("button", { name: "Selecionar todos" }));
    expect(screen.getByRole("button", { name: "Desmarcar todos" })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })); });
    const envios = chamadas.filter((c) => c.url === "/api/comando/enviar");
    expect(envios.map((c) => c.corpo)).toEqual([
      { numero: "11991", conteudo: "CMD", campaign_id: "Comando avulso - migração" },
      { numero: "11992", conteudo: "CMD", campaign_id: "Comando avulso - migração" },
    ]);
    expect(screen.getByText("Concluído! Sucessos: 2 | Erros: 0")).toBeTruthy();
  });

  it("verificar comunicação espera o job, recarrega e mostra o status da SSX como dica", async () => {
    await abrir();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Verificar comunicação" })); });
    await waitFor(() => expect(within(linhaDe("ABC1")).getByText("Ainda não confirmada").title).toBe("Status na SSX agora: desatualizado"));
    expect(chamadas.some((c) => c.url === `${BASE}/veiculos/verificar-comunicacao/status/j1`)).toBe(true);
  });

  it("somente leitura: sem ações, sem linhas em branco e sem edição", async () => {
    lista = { veiculos: [veiculo(1)], total: 1 };
    const aoFechar = await abrir({ somenteLeitura: true });
    expect(screen.getByText("— somente leitura (migração encerrada)", { exact: false })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Verificar comunicação" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Enviar" })).toBeNull();
    expect((within(linhaDe("ABC1")).getByLabelText("APN") as HTMLInputElement).readOnly).toBe(true);
    expect((within(linhaDe("ABC1")).getByLabelText("Excluir veículo") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(aoFechar).toHaveBeenCalled();
  });
});
