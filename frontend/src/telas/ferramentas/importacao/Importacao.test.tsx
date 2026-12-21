import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atalhos } from "./Atalhos";
import { CentralImportacao } from "./CentralImportacao";
import { ImportacaoConsulta } from "./ImportacaoConsulta";
import { pontuarPar, sugerirMapeamento } from "./mapeamento";
import { ModalImportacao } from "./ModalImportacao";

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}
type Rotas = Record<string, (corpo: Record<string, unknown>) => unknown>;
function servidor(rotas: Rotas) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url).split("?")[0];
    const chave = Object.keys(rotas).find((k) => u.endsWith(k));
    if (!chave) throw new Error(`rota inesperada: ${u}`);
    const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    const r = rotas[chave](corpo);
    return r instanceof Response ? r : resposta(r);
  });
}
const chamadas = (fim: string) => vi.mocked(fetch).mock.calls
  .filter(([u]) => String(u).split("?")[0].endsWith(fim))
  .map(([, init]) => (typeof (init as RequestInit)?.body === "string" ? JSON.parse(String((init as RequestInit).body)) : null));

// Ponte da sessão SSX do nucleo.js (aplicarEstadoAuth/lerEstadoAuth).
let sessao = { autenticado: false, idcentral: null as string | null };
beforeEach(() => {
  sessao = { autenticado: false, idcentral: null };
  window.lerEstadoAuth = () => sessao;
  window.aplicarEstadoAuth = (autenticado, idcentral) => {
    sessao = { autenticado, idcentral: idcentral ?? null };
    window.dispatchEvent(new CustomEvent("ssx-auth"));
  };
  document.body.dataset.usuarioPerfil = "adm";
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete window.lerEstadoAuth;
  delete window.aplicarEstadoAuth;
  delete window.irParaTela;
  delete window.limparConversorPlanilha;
});

const CREDENCIAIS = { credenciais: [{ id: "c1", nome: "Cliente A", login: "joao", senha: "s1" }, { id: "c2", nome: "Da Ficha", login: "f", senha: "x", origem: "cliente" }] };

describe("sugestão de mapeamento", () => {
  it("igual, contém e sem preposições; cada coluna numa sugestão só", () => {
    expect(pontuarPar("Login", "login")).toBe(100);
    expect(pontuarPar("Código Integração Cliente", "Código de integração do cliente")).toBe(100);
    expect(pontuarPar("Login", "Login do Cliente")).toBeGreaterThanOrEqual(60);
    expect(sugerirMapeamento(
      [{ nome: "Nome", rotulo: "Nome" }, { nome: "Apelido", rotulo: "Nome fantasia" }, { nome: "X", rotulo: "Placa" }],
      ["NOME", "Nome Fantasia", "Outra"],
    )).toEqual({ Nome: "NOME", Apelido: "Nome Fantasia" });
  });
});

describe("Área de Importação e Consulta", () => {
  it("Cliente salvo só preenche; Autenticar entra, mostra a sessão e lista; Exportar e Limpar", async () => {
    servidor({
      "/api/credenciais": () => CREDENCIAIS,
      "/api/login": () => ({ ok: true }),
      "/api/list/veiculos": () => ({ ok: true, headers: ["Placa", "Km"], rows: [["BBB1", 20], ["AAA1", 100]] }),
    });
    render(<ImportacaoConsulta entrada={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Listar Veículos" }));
    expect(screen.getByText("Erro: Autentique-se primeiro.")).toBeTruthy();

    await screen.findByRole("option", { name: "Cliente A" });
    fireEvent.change(screen.getByLabelText("Cliente salvo"), { target: { value: "c1" } });
    expect((screen.getByLabelText("Login") as HTMLInputElement).value).toBe("joao");
    expect(chamadas("/api/login")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Autenticar" }));
    await screen.findByText("Autenticado com sucesso! Escolha uma consulta ou importação.");
    expect(chamadas("/api/login")).toEqual([{ login: "joao", senha: "s1" }]);
    expect(screen.getByText("Autenticado").className).toContain("status-on");

    fireEvent.click(screen.getByRole("button", { name: "Listar Veículos" }));
    const tabela = await screen.findByRole("table");
    expect(within(tabela).getAllByRole("row")[1].textContent).toBe("BBB120");
    fireEvent.click(within(tabela).getByRole("button", { name: /Placa/ }));
    expect(within(tabela).getAllByRole("row")[1].textContent).toBe("AAA1100");

    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(screen.getByText("Saída limpa.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Exportar Excel" })).toBeNull();
  });

  it("vinculado a cliente, Sair encerra só a sessão avulsa; reentrar limpa a Saída", async () => {
    sessao = { autenticado: true, idcentral: "123" };
    const sair = vi.fn(() => ({ ok: true }));
    servidor({ "/api/credenciais": () => CREDENCIAIS, "/api/logout-avulso": sair });
    const { rerender } = render(<ImportacaoConsulta entrada={1} />);
    expect(screen.getByText("Vinculado ao cliente 123")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    await screen.findByText("Sessão encerrada.");
    expect(sair).toHaveBeenCalled();
    expect(screen.getByText("Não autenticado")).toBeTruthy();
    rerender(<ImportacaoConsulta entrada={2} />);
    expect(screen.getByText("Autentique-se e escolha uma consulta ou importação.")).toBeTruthy();
  });

  it("visualização não vê a importação nem Gerenciar logins", () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    servidor({ "/api/credenciais": () => CREDENCIAIS });
    render(<ImportacaoConsulta entrada={1} />);
    expect(screen.queryByText("Área de Importação")).toBeNull();
    expect(screen.queryByRole("button", { name: "Gerenciar logins" })).toBeNull();
    expect(screen.getByRole("button", { name: "Listar Clientes" })).toBeTruthy();
  });

  it("Logins salvos: o da Ficha não edita; Usar autentica com ele", async () => {
    servidor({ "/api/credenciais": () => CREDENCIAIS, "/api/login": () => ({ ok: true }) });
    render(<ImportacaoConsulta entrada={1} />);
    await screen.findByRole("option", { name: "Cliente A" });
    fireEvent.click(screen.getByRole("button", { name: "Gerenciar logins" }));
    const modal = screen.getByRole("dialog", { name: "Logins salvos" });
    const linhaFicha = within(modal).getByText("Da Ficha").closest("tr")!;
    expect(within(linhaFicha).queryByRole("button", { name: "Editar" })).toBeNull();
    fireEvent.click(within(modal).getByRole("button", { name: "Mostrar/ocultar senha de Cliente A" }));
    expect(within(modal).getByText("s1")).toBeTruthy();
    fireEvent.click(within(within(modal).getByText("Cliente A").closest("tr")!).getByRole("button", { name: "Usar" }));
    await screen.findByText("Autenticado com sucesso! Escolha uma consulta ou importação.");
    expect(screen.queryByRole("dialog", { name: "Logins salvos" })).toBeNull();
  });
});

describe("modal de importação", () => {
  it("upload, mapeamento sugerido, job com progresso e resumo final", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let consultas = 0;
    servidor({
      "/api/import/params/cliente": () => ({ ok: true, titulo: "Clientes", campos: [{ nome: "Nome", rotulo: "Nome" }, { nome: "Doc", rotulo: "CPF/CNPJ" }] }),
      "/api/import/upload": () => ({ ok: true, file_id: "f1", colunas: ["NOME", "Outra"], total_linhas: 3 }),
      "/api/import/run": () => ({ ok: true, job_id: "j1" }),
      "/api/import/run/status/j1": () => {
        consultas += 1;
        return consultas === 1
          ? { ok: true, status: "rodando", atual: 1, total: 3, sucessos: 1, erros: 0, logs: ["linha 1 ok"], logs_total: 1 }
          : { ok: true, status: "concluido", atual: 3, total: 3, sucessos: 3, erros: 0, logs: ["linha 3 ok"], logs_total: 2 };
      },
    });
    render(<ModalImportacao tipo="cliente" aoFechar={() => undefined} />);
    const modal = await screen.findByRole("dialog", { name: "Mapeamento: Clientes" });
    fireEvent.change(within(modal).getByLabelText("Carregar Excel"), { target: { files: [new File(["x"], "base.xlsx")] } });
    await within(modal).findByText("base.xlsx (3 linhas)");
    expect((within(modal).getByLabelText("Nome") as HTMLSelectElement).value).toBe("NOME");
    expect((within(modal).getByLabelText("CPF/CNPJ") as HTMLSelectElement).value).toBe("");
    fireEvent.click(within(modal).getByRole("button", { name: "Iniciar Importação" }));
    await waitFor(() => expect(chamadas("/api/import/run")).toEqual([{ tipo: "cliente", idcentral: null, file_id: "f1", mapping: { Nome: "NOME" } }]));
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    await within(modal).findByText("linha 1 ok");
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    await within(modal).findByRole("button", { name: "Concluído — clique em Fechar" });
    expect(within(modal).getAllByText("Concluído! Sucessos: 3 | Erros: 0")).toHaveLength(2);
  });

  it("sem coluna mapeada não inicia", async () => {
    servidor({
      "/api/import/params/uo": () => ({ ok: true, titulo: "UO", campos: [{ nome: "Nome", rotulo: "Nome" }] }),
      "/api/import/upload": () => ({ ok: true, file_id: "f1", colunas: ["Outra"], total_linhas: 1 }),
    });
    render(<ModalImportacao tipo="uo" aoFechar={() => undefined} />);
    const modal = await screen.findByRole("dialog", { name: "Mapeamento: UO" });
    fireEvent.change(within(modal).getByLabelText("Carregar Excel"), { target: { files: [new File(["x"], "u.xlsx")] } });
    await within(modal).findByText("u.xlsx (1 linhas)");
    fireEvent.click(within(modal).getByRole("button", { name: "Iniciar Importação" }));
    expect(within(modal).getByRole("alert").textContent).toBe("Erro: Mapeie ao menos uma coluna antes de iniciar.");
  });
});

describe("Central de Importação", () => {
  it("o card limpa o conversor e abre a sub-tela", () => {
    const ir = vi.fn();
    const limpar = vi.fn();
    window.irParaTela = ir;
    window.limparConversorPlanilha = limpar;
    render(<CentralImportacao />);
    fireEvent.click(screen.getByRole("button", { name: /Veículos/ }));
    expect(limpar).toHaveBeenCalledWith("veiculos");
    expect(ir).toHaveBeenCalledWith("ferramentas", { sub: "conversor-veiculos" });
    fireEvent.click(screen.getByRole("button", { name: /Área de Importação e Consulta/ }));
    expect(ir).toHaveBeenLastCalledWith("ferramentas", { sub: "importacao-consulta" });
  });
});

describe("Operações em massa (Atalhos)", () => {
  const REGISTROS = [
    { nome: "Carlos", codigo: "C3", elegivel: true },
    { nome: "Ana", codigo: "A1", elegivel: true },
    { nome: "Sem código", codigo: "", elegivel: false },
    { nome: "Bia", codigo: "B2", elegivel: true },
  ];

  async function abrirLista() {
    render(<Atalhos />);
    fireEvent.click(screen.getByRole("button", { name: "Exclusão" }));
    const login = await screen.findByRole("dialog", { name: "Entrar na SSX" });
    fireEvent.change(within(login).getByLabelText("Login"), { target: { value: "op" } });
    fireEvent.change(within(login).getByLabelText("Senha"), { target: { value: "x" } });
    fireEvent.click(within(login).getByRole("button", { name: "Entrar" }));
    return screen.findByRole("table");
  }

  it("exige login, lista, marca intervalo com Shift (pulando o sem código) e conta", async () => {
    servidor({
      "/api/credenciais": () => ({ credenciais: [] }),
      "/api/login": () => ({ ok: true, claims: { CentralName: "Base X" } }),
      "/api/atalhos/listar/cliente": () => ({ ok: true, registros: REGISTROS }),
    });
    await abrirLista();
    expect(screen.getByText("Autenticado na SSX (op — Base X)")).toBeTruthy();
    expect(screen.getByText("4 de 4 registro(s) exibido(s) — 3 elegível(eis), 1 sem código de integração.")).toBeTruthy();
    expect((screen.getByLabelText("Selecionar Sem código") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Selecionar Carlos"));
    fireEvent.click(screen.getByLabelText("Selecionar Bia"), { shiftKey: true });
    expect(screen.getByText("3 selecionado(s)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Excluir selecionados (3)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desmarcar todos" }));
    expect(screen.getByText("0 selecionado(s)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar elegíveis filtrados" }));
    expect(screen.getByText("3 selecionado(s)")).toBeTruthy();
  });

  it("Áreas avisa que não dá pra listar; sessão expirada pede login de novo", async () => {
    let listou = 0;
    servidor({
      "/api/credenciais": () => ({ credenciais: [] }),
      "/api/login": () => ({ ok: true }),
      "/api/atalhos/listar/cliente": () => ({ ok: true, registros: REGISTROS }),
      "/api/atalhos/listar/veiculo": () => {
        listou += 1;
        return resposta({ ok: false, error: "expirou" }, 401);
      },
    });
    await abrirLista();
    fireEvent.click(screen.getByLabelText("Áreas"));
    expect(screen.getByText(/Não é possível listar Áreas/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Veículos"));
    await screen.findByRole("dialog", { name: "Entrar na SSX" });
    expect(listou).toBe(1);
    expect(screen.getByText("Não autenticado na SSX")).toBeTruthy();
  });

  it("excluir: confirma, acompanha o job e recarrega a lista", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let listagens = 0;
    servidor({
      "/api/credenciais": () => ({ credenciais: [] }),
      "/api/login": () => ({ ok: true }),
      "/api/atalhos/listar/cliente": () => {
        listagens += 1;
        return { ok: true, registros: listagens === 1 ? REGISTROS : REGISTROS.filter((r) => r.codigo !== "A1") };
      },
      "/api/atalhos/excluir/executar": () => ({ ok: true, job_id: "e1" }),
      "/api/atalhos/excluir/status/e1": () => ({ ok: true, status: "concluido", atual: 1, total: 1, sucessos: 1, erros: 0, logs: ["A1 excluído"], logs_total: 1 }),
    });
    await abrirLista();
    fireEvent.click(screen.getByLabelText("Selecionar Ana"));
    fireEvent.click(screen.getByRole("button", { name: "Excluir selecionados (1)" }));
    const aviso = screen.getByRole("alertdialog", { name: "Confirmar exclusão em massa" });
    expect(aviso.textContent).toContain("Isso vai excluir permanentemente 1 cliente(s) da SSX.");
    fireEvent.click(within(aviso).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(chamadas("/api/atalhos/excluir/executar")).toEqual([{ tipo: "cliente", codigos: ["A1"] }]));
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    await within(aviso).findByText("Concluído! Excluídos: 1 | Erros: 0");
    await waitFor(() => expect(listagens).toBe(2));
    await waitFor(() => expect(screen.queryByLabelText("Selecionar Ana")).toBeNull());
    fireEvent.click(within(aviso).getAllByRole("button", { name: "Fechar" })[0]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
