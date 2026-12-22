import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbaProjetos, type PropsProjetos } from "./AbaProjetos";
import { mudancasVisiveis, type ProjetoFicha } from "./projetosFicha";

const CLIENTE = { id: 7, idcentral: "123", cliente: "Rastreia Já" };

function projeto(extra: Partial<ProjetoFicha> = {}): ProjetoFicha {
  return {
    id: 1, cliente_id: 7, titulo: "Frota nova", status: "em_andamento", ativo: true, qtd_placas: 40,
    prazo: "2026-12-30", prazo_vencido: false, progresso: 50, hardware: "GT06", o_que_falta: "", anotacoes: "",
    motivo_parado: "", data_inicio: "2026-12-01", criado_em: "2026-12-01T12:00:00Z", criado_por_nome: "Duda",
    etapas: [
      { id: 11, nome: "Instalar", estado: "concluido", data: "2026-12-05", observacao: "", concluida_em: "2026-12-05T10:00:00Z" },
      { id: 12, nome: "Treinar", estado: "pendente", data: null, observacao: "" },
    ],
    etapas_concluidas: 1, etapas_total: 2,
    ...extra,
  };
}
const ENCERRADO = projeto({ id: 2, titulo: "Piloto", status: "concluido", ativo: false, data_fim: "2026-11-20", etapas: [], etapas_concluidas: 0, etapas_total: 0 });

type Rota = { metodo: string; url: RegExp; resposta: unknown };
let rotas: Rota[] = [];
let chamadas: { metodo: string; url: string; corpo: unknown }[] = [];

beforeEach(() => {
  rotas = [{ metodo: "GET", url: /\/historico$/, resposta: { ok: true, historico: [] } }];
  chamadas = [];
  document.body.dataset.usuarioPerfil = "operador";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const metodo = init?.method || "GET";
    chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const rota = rotas.find((r) => r.metodo === metodo && r.url.test(url));
    return new Response(JSON.stringify(rota ? rota.resposta : { ok: false, error: "sem rota" }));
  });
  vi.spyOn(window, "alert").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.body.dataset.usuarioPerfil;
  document.body.innerHTML = "";
});

function props(extra: Partial<PropsProjetos> = {}): PropsProjetos {
  return {
    implantacao: CLIENTE, projetos: [projeto(), ENCERRADO], visao: "ativos", abertoId: null,
    acoes: { navegou: vi.fn(), recarregar: vi.fn(), novoProjeto: vi.fn() },
    ...extra,
  };
}
const escritas = () => chamadas.filter((c) => c.metodo !== "GET");

describe("aba Projetos da Ficha", () => {
  it("lista ativos e histórico, e abre um projeto avisando o ficha.js", async () => {
    const p = props();
    render(<AbaProjetos {...p} />);
    expect(screen.getByText("Frota nova")).toBeTruthy();
    expect(screen.queryByText("Piloto")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Histórico (1)" }));
    expect(p.acoes.navegou).toHaveBeenLastCalledWith({ visao: "historico", abertoId: null });
    expect(screen.getByText("Piloto")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Piloto/ }));
    expect(p.acoes.navegou).toHaveBeenLastCalledWith({ visao: "historico", abertoId: 2 });
    expect(await screen.findByText(/Projeto concluído em 20\/11\/2026 — só leitura/)).toBeTruthy();
  });

  it("estado vazio e + Novo projeto (escondido para visualização)", () => {
    const p = props({ projetos: [ENCERRADO] });
    const { unmount } = render(<AbaProjetos {...p} />);
    expect(screen.getByText("Nenhum projeto ativo")).toBeTruthy();
    expect(screen.getByText("Os projetos encerrados (1) estão em Histórico.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "+ Novo projeto" }));
    expect(p.acoes.novoProjeto).toHaveBeenCalled();
    unmount();
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<AbaProjetos {...p} />);
    expect(screen.queryByRole("button", { name: "+ Novo projeto" })).toBeNull();
  });

  it("detalhe: KPIs, voltar e histórico do projeto", async () => {
    rotas = [{ metodo: "GET", url: /\/historico$/, resposta: { ok: true, historico: [
      { acao: "criar", titulo: "Projeto criado", timestamp: "2026-12-01T12:00:00Z", usuario_nome: "Duda",
        mudancas: [{ rotulo: "Título", valor_para: "Frota nova" }, { rotulo: "Hardware", valor_para: "" }] },
      { acao: "editar", titulo: "Dados alterados", timestamp: "2026-12-02T12:00:00Z", mudancas: [{ rotulo: "Placas", valor_de: "30", valor_para: "40" }] },
    ] } }];
    const p = props({ abertoId: 1 });
    render(<AbaProjetos {...p} />);
    expect(screen.getByText("1/2")).toBeTruthy();
    expect(screen.getByText("30/12/2026")).toBeTruthy();
    expect(await screen.findByText("Projeto criado")).toBeTruthy();
    expect(screen.queryByText("Hardware:", { exact: false })).toBeNull();
    expect(screen.getByText("30").tagName).toBe("S");
    expect(chamadas[0].url).toBe("/api/clientes/7/projetos/1/historico");
    fireEvent.click(screen.getByRole("button", { name: "← Projetos" }));
    expect(p.acoes.navegou).toHaveBeenLastCalledWith({ visao: "ativos", abertoId: null });
    expect(screen.getByRole("tab", { name: "Ativos" })).toBeTruthy();
  });

  it("salvar dados: paralisado exige o motivo; depois faz PUT e recarrega", async () => {
    rotas.push({ metodo: "PUT", url: /\/projetos\/1$/, resposta: { ok: true } });
    const p = props({ abertoId: 1 });
    render(<AbaProjetos {...p} />);
    const dados = screen.getByRole("heading", { name: "Dados do projeto" }).closest("section")!;
    expect(within(dados).getByText("Por que parou").closest("label")!.classList.contains("hidden")).toBe(true);
    fireEvent.change(within(dados).getByLabelText("Estado atual"), { target: { value: "paralisado" } });
    expect(within(dados).getByText("Por que parou *").closest("label")!.classList.contains("hidden")).toBe(false);
    fireEvent.click(within(dados).getByRole("button", { name: "Salvar dados" }));
    expect(window.alert).toHaveBeenCalledWith("Informe por que o projeto parou.");
    expect(escritas()).toHaveLength(0);
    fireEvent.change(within(dados).getByLabelText("Por que parou *"), { target: { value: "Sem verba" } });
    fireEvent.click(within(dados).getByRole("button", { name: "Salvar dados" }));
    await waitFor(() => expect(p.acoes.recarregar).toHaveBeenCalled());
    expect(escritas()[0]).toMatchObject({ metodo: "PUT", url: "/api/clientes/7/projetos/1", corpo: { status: "paralisado", motivo_parado: "Sem verba", titulo: "Frota nova", qtd_placas: "40" } });
  });

  it("etapas: salvar, excluir e adicionar", async () => {
    rotas.push({ metodo: "PUT", url: /etapas\/12$/, resposta: { ok: true } });
    rotas.push({ metodo: "DELETE", url: /etapas\/11$/, resposta: { ok: true } });
    rotas.push({ metodo: "POST", url: /etapas$/, resposta: { ok: true } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const p = props({ abertoId: 1 });
    render(<AbaProjetos {...p} />);
    const nomes = screen.getAllByLabelText("Nome da etapa");
    fireEvent.change(nomes[1], { target: { value: "Treinar equipe" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Salvar" })[1]);
    await waitFor(() => expect(escritas()).toHaveLength(1));
    expect(escritas()[0]).toMatchObject({ metodo: "PUT", url: "/api/clientes/7/projetos/1/etapas/12", corpo: { nome: "Treinar equipe", estado: "pendente" } });

    fireEvent.click(screen.getAllByRole("button", { name: "Excluir etapa" })[0]);
    expect(window.confirm).toHaveBeenCalledWith('Excluir a etapa "Instalar"?');
    await waitFor(() => expect(escritas()).toHaveLength(2));

    fireEvent.change(screen.getByLabelText("Nome da nova etapa"), { target: { value: "Entregar" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar etapa" }));
    await waitFor(() => expect(escritas()).toHaveLength(3));
    expect(escritas()[2]).toMatchObject({ metodo: "POST", corpo: { nome: "Entregar", data: "" } });
    expect(p.acoes.recarregar).toHaveBeenCalledTimes(3);
  });

  it("concluir e cancelar pedem confirmação; erro mostra a mensagem", async () => {
    rotas.push({ metodo: "POST", url: /encerrar$/, resposta: { ok: false, error: "Etapas pendentes." } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(window, "prompt").mockReturnValue(null);
    const p = props({ abertoId: 1 });
    render(<AbaProjetos {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar projeto" }));
    expect(escritas()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Concluir projeto" }));
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("Etapas pendentes."));
    expect(escritas()[0].corpo).toEqual({ status: "concluido" });
    expect(p.acoes.recarregar).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Concluir projeto" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("encerrado: só leitura com Reabrir; reabrir guarda a visão Ativos", async () => {
    rotas.push({ metodo: "POST", url: /reabrir$/, resposta: { ok: true } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const p = props({ abertoId: 2, visao: "historico" });
    render(<AbaProjetos {...p} />);
    expect((screen.getByLabelText("Estado atual") as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Salvar dados" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Adicionar etapa" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Excluir" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(p.acoes.recarregar).toHaveBeenCalled());
    expect(p.acoes.navegou).toHaveBeenCalledWith({ visao: "ativos", abertoId: 2 });
  });

  it("administrador vê Excluir; excluir fecha o projeto", async () => {
    document.body.dataset.usuarioPerfil = "adm";
    rotas.push({ metodo: "DELETE", url: /projetos\/1$/, resposta: { ok: true } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const p = props({ abertoId: 1 });
    render(<AbaProjetos {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(p.acoes.recarregar).toHaveBeenCalled());
    expect(p.acoes.navegou).toHaveBeenCalledWith({ visao: "ativos", abertoId: null });
  });

  it("na criação o histórico mostra só os campos preenchidos", () => {
    expect(mudancasVisiveis({ acao: "criar", timestamp: "", mudancas: [{ rotulo: "A", valor_para: "x" }, { rotulo: "B", valor_para: "" }] })).toHaveLength(1);
    expect(mudancasVisiveis({ acao: "editar", timestamp: "", mudancas: [{ rotulo: "B", valor_de: "y", valor_para: "" }] })).toHaveLength(1);
  });
});
