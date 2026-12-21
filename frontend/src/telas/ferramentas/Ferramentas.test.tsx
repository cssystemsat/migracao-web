import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Comandos } from "./Comandos";
import { linhasMudancas, SyncPlanilha, valorMudanca } from "./SyncPlanilha";
import { ModalValidador } from "./Validador";

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}
const corpo = (i: number) => JSON.parse(String((vi.mocked(fetch).mock.calls[i][1] as RequestInit).body));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Sincronizar Planilha", () => {
  it("valores e linhas da prévia", () => {
    expect(valorMudanca("valor_contrato", 1500)).toMatch(/R\$\s?1\.500,00/);
    expect(valorMudanca("csm", "  ")).toBe("(vazio)");
    expect(linhasMudancas([{ cliente: "Acme", acao: "criar", mudancas: [
      { campo: "csm", rotulo: "CS", de: "", para: "Ana" }, { campo: "estado", rotulo: "Estado", de: "SP", para: "RJ" },
    ] }])).toEqual([
      { chave: "0-0", cliente: "Acme", acao: "Criar cliente", rotulo: "CS", de: "(vazio)", para: "Ana" },
      { chave: "0-1", cliente: "Acme", acao: "Criar cliente", rotulo: "Estado", de: "SP", para: "RJ" },
    ]);
  });

  it("busca a prévia e só grava ao aplicar, com o sync_id", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => resposta(String(url).endsWith("/preview")
      ? { ok: true, sync_id: "s1", total_linhas: 3, resumo: { criar: 1, atualizar: 0, sem_idcentral: 1 }, sem_idcentral: ["Linha 4"],
        itens: [{ cliente: "Acme", acao: "criar", mudancas: [{ campo: "csm", rotulo: "CS", de: "", para: "Ana" }] }] }
      : { ok: true, criados: 1, atualizados: 0, ignorados: [] }));
    render(<SyncPlanilha />);
    expect(screen.queryByRole("button", { name: "Aplicar sincronização" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Buscar alterações" }));
    await screen.findByText(/3 linhas na planilha — 1 cliente novo, 0 pra atualizar, 1 sem Id central \(ignorado\)/);
    expect(screen.getByText("Sem Id central na planilha: Linha 4")).toBeTruthy();
    expect(within(screen.getByText("Acme").closest("tr")!).getByText("Criar cliente")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar sincronização" }));
    await screen.findByText("Aplicado: 1 criado, 0 atualizados.");
    expect(corpo(1)).toEqual({ sync_id: "s1" });
    expect(screen.queryByText("Acme")).toBeNull();
  });
});

describe("Envio de Comandos", () => {
  it("comandos dependem do modelo; gerar manda os campos (sem o protocolo)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => resposta({ ok: true, texto: "SERVER,1,x,9000#" }));
    render(<Comandos />);
    const [modelo, comando] = screen.getAllByRole("combobox");
    fireEvent.change(modelo, { target: { value: "JC181" } });
    expect(within(comando).getAllByRole("option").map((o) => o.textContent)).toEqual(
      ["Selecione o comando...", "COREKITSW,0", "APN", "URLTYPE,2", "SERVER"]);
    fireEvent.change(comando, { target: { value: "SERVER" } });
    fireEvent.change(screen.getByLabelText("Porta"), { target: { value: "9000" } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar" }));
    await screen.findByText("SERVER,1,x,9000#");
    expect(corpo(0)).toEqual({ modelo: "JC181", comando: "SERVER", operadora: "Vivo", id: "", apn: "", loginapn: "", porta: "9000" });
  });

  it("autenticar mostra o saldo; erro aparece na tela; enviar exige número", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(resposta({ ok: false, error: "Senha errada" }))
      .mockResolvedValueOnce(resposta({ ok: true, saldo: 42 }))
      .mockResolvedValueOnce(resposta({ ok: true, resposta: "enviado", saldo: 41 }));
    render(<Comandos />);
    fireEvent.change(screen.getByLabelText("Login:"), { target: { value: "joao" } });
    fireEvent.change(screen.getByLabelText("Senha:"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Autenticar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Erro: Senha errada");
    fireEvent.click(screen.getByRole("button", { name: "Autenticar" }));
    await screen.findByText("Saldo: 42");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByLabelText("Texto do comando"), { target: { value: "STATUS#" } });
    const [, enviarLivre] = screen.getAllByRole("button", { name: "Enviar" });
    fireEvent.click(enviarLivre);
    expect(screen.getByRole("alert").textContent).toBe("Erro: Informe o texto e o N° linha.");
    fireEvent.change(screen.getByLabelText("N° linha:"), { target: { value: "5511999" } });
    fireEvent.click(enviarLivre);
    await screen.findByText("Resposta: enviado");
    expect(screen.getByText("Saldo: 41")).toBeTruthy();
    expect(corpo(2)).toEqual({ numero: "5511999", conteudo: "STATUS#", campaign_id: "Envio de comando livre" });
  });

  it("envio em massa: sobe a planilha, acompanha o job e libera um novo envio no fim", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const u = String(url);
      if (u.endsWith("/upload-massa")) return resposta({ ok: true, file_id: "f1", total_linhas: 2 });
      if (u.endsWith("/enviar-massa")) return resposta({ ok: true, job_id: "j1" });
      return resposta({ ok: true, status: "concluido", atual: 2, total: 2, sucessos: 2, erros: 0, logs: ["linha 1 ok", "linha 2 ok"], logs_total: 2, saldo: 10 });
    });
    const { container } = render(<Comandos />);
    const arquivo = new File(["x"], "lote.xlsx");
    fireEvent.change(container.querySelector("#comando-input-arquivo")!, { target: { files: [arquivo] } });
    await screen.findByText("lote.xlsx (~2 linhas)");
    const [, , enviarMassa] = screen.getAllByRole("button", { name: "Enviar" });
    fireEvent.click(enviarMassa);
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    await screen.findByText("Concluído! Sucessos: 2 | Erros: 0");
    expect(screen.getByText("linha 2 ok")).toBeTruthy();
    expect(screen.getByText("Saldo: 10")).toBeTruthy();
    expect(screen.getByText("Nenhum arquivo selecionado")).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u) === "/api/comando/enviar-massa/status/j1?logs_desde=0")).toBe(true);
  });
});

describe("Validador de Planilha", () => {
  it("mapeia pela ordem das colunas, avisa a contagem diferente e mostra os problemas", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const u = String(url);
      if (u.endsWith("/tipos")) return resposta({ ok: true, tipos: [{ chave: "veiculos", titulo: "Veículos" }] });
      if (u.includes("/campos/")) return resposta({ ok: true, campos: [
        { chave: "placa", rotulo: "Placa", obrigatorio: true }, { chave: "cor", rotulo: "Cor", obrigatorio: "condicional" },
        { chave: "obs", rotulo: "Observação" },
      ] });
      if (u.endsWith("/upload")) return resposta({ ok: true, file_id: "v1", colunas: ["PLACA", "COR"], total_linhas: 5 });
      return resposta({ ok: true, total_linhas: 5, linhas_com_erro: 1, total_erros: 1,
        erros: [{ linha: 3, campo: "Placa", categoria: "formato_incorreto", mensagem: "Placa inválida" }] });
    });
    const { container } = render(<ModalValidador aoFechar={() => {}} />);
    await screen.findByText("Placa *");
    expect(screen.getByText("Cor (condicional)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Validar planilha" })).toHaveProperty("disabled", true);
    fireEvent.change(container.ownerDocument.querySelector("#validador-input-arquivo")!, { target: { files: [new File(["x"], "p.xlsx")] } });
    await screen.findByText("p.xlsx (5 linhas)");
    expect(screen.getByText("Sua planilha tem 2 coluna(s); o layout de Veículos tem 3.")).toBeTruthy();
    expect(screen.getByText("→ PLACA")).toBeTruthy();
    expect(screen.getByText("→ (sem coluna nessa posição)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Validar planilha" }));
    const linha = (await screen.findByText("Placa inválida")).closest("tr")!;
    expect(within(linha).getByText("Formato incorreto")).toBeTruthy();
    expect(screen.getByText("Problemas encontrados (1)")).toBeTruthy();
    const ultimo = vi.mocked(fetch).mock.calls.at(-1)!;
    expect(JSON.parse(String((ultimo[1] as RequestInit).body))).toEqual({ tipo: "veiculos", file_id: "v1" });
  });
});
