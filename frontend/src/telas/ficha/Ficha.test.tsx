import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cabecalho, type PropsCabecalho } from "./Cabecalho";
import { Historico, type PropsHistorico } from "./Historico";
import { dataLocalIso } from "./historicoDados";
import { abrirModalAcontecimento } from "./ModalAcontecimento";
import { definirVisaoHistorico, registrosMudaram, zerarRegistros } from "./registros";

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}
type Rotas = Record<string, (corpo: Record<string, unknown>, metodo: string) => unknown>;
function servidor(rotas: Rotas) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url).split("?")[0];
    const metodo = (init?.method || "GET").toUpperCase();
    // Rotas com método valem antes das sem método.
    const chave = Object.keys(rotas).sort((a, b) => Number(b.includes(" ")) - Number(a.includes(" "))).find((k) => {
      const [m, caminho] = k.includes(" ") ? k.split(" ") : ["", k];
      return u.endsWith(caminho) && (!m || m === metodo);
    });
    if (!chave) throw new Error(`rota inesperada: ${metodo} ${u}`);
    const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    const r = rotas[chave](corpo, metodo);
    return r instanceof Response ? r : resposta(r);
  });
}
const chamadas = (fim: string, metodo = "POST") => vi.mocked(fetch).mock.calls
  .filter(([u, init]) => String(u).split("?")[0].endsWith(fim) && ((init as RequestInit)?.method || "GET").toUpperCase() === metodo)
  .map(([, init]) => (typeof (init as RequestInit)?.body === "string" ? JSON.parse(String((init as RequestInit).body)) : null));

const HOJE = dataLocalIso(Date.now());
const AGORA = new Date().toISOString();

beforeEach(() => {
  zerarRegistros();
  document.body.dataset.usuarioPerfil = "adm";
  document.body.dataset.usuarioResponsavel = "Bia";
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function acoes(): PropsCabecalho["acoes"] {
  return {
    abrirConfig: vi.fn(), irParaAba: vi.fn(), iniciarMigracao: vi.fn(), novoProjeto: vi.fn(),
    registrarCancelamento: vi.fn(), flagsMudaram: vi.fn(), tarefaSalva: vi.fn(),
  };
}
function propsCabecalho(extra: Partial<PropsCabecalho> = {}): PropsCabecalho {
  return {
    implantacao: { id: 7, cliente: "Transportes Alfa", idcentral: "123", momento: "Sumido", persona: "Gestor", flags: [] },
    migracao: null, usaMarcos: true, atrasado: true, diasAtraso: 3, momentoCritico: true, cancelado: false,
    painelNotas: true, acoes: acoes(), ...extra,
  };
}
const ROTAS_CABECALHO: Rotas = {
  "/api/clientes/7/comentarios": () => ({ ok: true, comentarios: [{ id: 1, texto: "Ligou hoje", criado_em: AGORA, autor_nome: "Bia", pode_excluir: true }] }),
  "/api/clientes/7/eventos": () => ({ ok: true, eventos: [] }),
  "/api/clientes/7/radar": () => ({ ok: true, situacoes: [], ocorrencias: [] }),
  "/contatos": () => ({ ok: true }),
};

describe("cabeçalho da Ficha", () => {
  it("nome, IdCentral e as tags de Momento, Persona, Atrasado e Migração", async () => {
    servidor({ ...ROTAS_CABECALHO, "/estado": () => ({ ok: true }) });
    render(<Cabecalho {...propsCabecalho({ migracao: { nome: "x", idcentral: "123" } })} />);
    expect(screen.getByRole("heading", { name: "Transportes Alfa" })).toBeTruthy();
    expect(screen.getByText("IdCentral: 123")).toBeTruthy();
    expect(screen.getByText("Sumido").className).toContain("tag-momento-critico");
    expect(screen.getByText("Gestor")).toBeTruthy();
    expect(screen.getByText("Atrasado há 3 dias")).toBeTruthy();
    expect(screen.getByText("Migração")).toBeTruthy();
    // Com migração ativa, "Iniciar migração" some do Adicionar.
    fireEvent.click(screen.getByRole("button", { name: /Adicionar/ }));
    expect(screen.queryByRole("menuitem", { name: "Iniciar migração" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Novo projeto" })).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Anotações (1)")).toBeTruthy());
  });

  it("cliente cancelado: tag leva à aba Churn, sem Sinalizar nem Registrar cancelamento", async () => {
    servidor({ ...ROTAS_CABECALHO });
    const p = propsCabecalho({ cancelado: true });
    p.implantacao!.churn = { data_saida: "2026-12-01", motivo_cancelamento: "Preço", tipo: "Ongoing" };
    render(<Cabecalho {...p} />);
    fireEvent.click(screen.getByText("Cancelado em 01/12/2026"));
    expect(p.acoes.irParaAba).toHaveBeenCalledWith("churn");
    expect(screen.queryByText("Sinalizar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(screen.getByRole("menuitem", { name: "Copiar IdCentral" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Registrar cancelamento" })).toBeNull();
    await waitFor(() => expect(screen.getByText("Anotações (1)")).toBeTruthy());
  });

  it("Sinalizar abre a flag com nível e problema e avisa a Ficha", async () => {
    servidor({ ...ROTAS_CABECALHO, "POST /api/flags": () => ({ ok: true }) });
    const p = propsCabecalho();
    render(<Cabecalho {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /Sinalizar/ }));
    const pop = screen.getByRole("dialog", { name: "Sinalizar flag" });
    fireEvent.change(within(pop).getByRole("combobox"), { target: { value: "red" } });
    fireEvent.change(within(pop).getByPlaceholderText("Qual é o problema do cliente?"), { target: { value: "Sem sinal" } });
    fireEvent.click(within(pop).getByRole("button", { name: "Abrir flag" }));
    await waitFor(() => expect(p.acoes.flagsMudaram).toHaveBeenCalled());
    expect(chamadas("/api/flags")).toEqual([{ cliente_id: 7, nivel: "red", problema: "Sem sinal" }]);
  });

  it("flag aberta: menu com tratativa, escalar/rebaixar e encerrar", async () => {
    servidor({ ...ROTAS_CABECALHO, "PUT /api/flags/5/nivel": () => ({ ok: true }) });
    const p = propsCabecalho();
    p.implantacao!.flags = [{
      id: 5, nivel: "yellow", flag: "Yellow Flag", status: "nova", aberta: true, problema: "x", dias_em_flag: 4,
      dias_no_status: 2, data_aproximada: false,
    }];
    window.abrirOcorrenciaFlag = vi.fn();
    render(<Cabecalho {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /Yellow Flag · 4d/ }));
    expect(screen.getByRole("menuitem", { name: "Escalar para Black" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Encerrar flag" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Escalar para Red" }));
    await waitFor(() => expect(p.acoes.flagsMudaram).toHaveBeenCalled());
    expect(chamadas("/api/flags/5/nivel", "PUT")).toEqual([{ nivel: "red" }]);
    fireEvent.click(screen.getByRole("button", { name: /Yellow Flag · 4d/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Ver tratativa" }));
    expect(window.abrirOcorrenciaFlag).toHaveBeenCalledWith(5, { aoMudar: p.acoes.flagsMudaram });
    delete window.abrirOcorrenciaFlag;
  });

  it("perfil Visualização não vê Adicionar", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    servidor({ ...ROTAS_CABECALHO });
    render(<Cabecalho {...propsCabecalho()} />);
    expect(screen.queryByRole("button", { name: /Adicionar/ })).toBeNull();
    expect(screen.queryByText("Sinalizar")).toBeNull();
    await waitFor(() => expect(screen.getByText("Anotações (1)")).toBeTruthy());
  });

  it("painel de Anotações: notas de hoje, salvar nota atualiza o contador e Esc fecha", async () => {
    servidor({
      ...ROTAS_CABECALHO,
      "POST /api/clientes/7/comentarios": (c) => ({ ok: true, comentario: { id: 2, texto: c.texto, criado_em: AGORA, autor_nome: "Bia" } }),
    });
    const p = propsCabecalho();
    render(<Cabecalho {...p} />);
    await waitFor(() => expect(screen.getByText("Anotações (1)")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Anotações do cliente/ }));
    const painel = screen.getByRole("dialog", { name: /Anotações/ });
    expect(await within(painel).findByText("Ligou hoje")).toBeTruthy();
    fireEvent.change(within(painel).getByLabelText("Nova nota"), { target: { value: "Pediu boleto" } });
    fireEvent.click(within(painel).getByRole("button", { name: "Salvar nota" }));
    await waitFor(() => expect(screen.getByText("Anotações (2)")).toBeTruthy());
    expect(within(painel).getByText("Pediu boleto")).toBeTruthy();
    fireEvent.click(within(painel).getByRole("button", { name: "Ver histórico completo" }));
    expect(p.acoes.irParaAba).toHaveBeenCalledWith("historico");
    expect(screen.queryByRole("dialog", { name: /Anotações/ })).toBeNull();
  });
});

// O "Caminho do cliente" precisa de largura: o jsdom mede 0.
function comLargura(largura: number) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const w = this.classList.contains("ficha-timeline-caminho") ? largura : 10;
    return { width: w, height: 10, top: 0, left: 0, right: w, bottom: 10, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  });
}

const IMPL = { id: 7, cliente: "Transportes Alfa", data_entrada: "2026-01-10", flags: [] };
const EVENTOS = [
  { id: 1, setor: "CS", tag: "Fricção", titulo: "Reclamou do app", data: "2026-02-01", responsavel: "Ana" },
  { id: 2, setor: "Implantação", tag: "", titulo: "Treinamento feito", data: "2026-01-20", descricao: "Tudo certo" },
];
function propsHistorico(extra: Partial<PropsHistorico> = {}): PropsHistorico {
  return {
    implantacao: IMPL, migracoes: [{ id: 3, data_inicio: "2026-03-01", status: "em_andamento" }],
    chamados: { concluidos: [
      { id: 9, title: "Sem sinal", category: "Geral", createdAt: "2026-03-05T10:00:00Z", description: "Antena" },
      { id: 10, title: "Dúvida", category: "Atendimento Chat", createdAt: "2026-03-06T10:00:00Z" },
    ] },
    wootric: [{ wootric_id: 4, score: 9, created_at: "2026-04-01T12:00:00Z", text: "Bom" }],
    ...extra,
  };
}
const ROTAS_HISTORICO: Rotas = {
  "/api/clientes/7/eventos": () => ({ ok: true, eventos: EVENTOS }),
  "/api/clientes/7/comentarios": () => ({ ok: true, comentarios: [{ id: 11, texto: "Nota interna. Mais texto.", criado_em: "2026-02-02T15:00:00Z", autor_nome: "Bia", autor_area: "CS", pode_excluir: true }] }),
  "/api/clientes/7/historico-tarefas": () => ({ ok: true, itens: [] }),
  "/api/clientes/7/radar": () => ({ ok: true, ocorrencias: [] }),
};

describe("Histórico → Timeline", () => {
  it("caminho em ordem de data com Início, chamados Geral e NPS; filtro de Tags", async () => {
    comLargura(800);
    servidor(ROTAS_HISTORICO);
    const { container } = render(<Historico {...propsHistorico()} />);
    await waitFor(() => expect(screen.getByText("4 acontecimentos")).toBeTruthy());
    const rotulos = [...container.querySelectorAll(".ficha-timeline-item-rotulo")].map((e) => e.textContent);
    expect(rotulos).toEqual(["Treinamento feito", "Reclamou do app", "Sem sinal", "Avaliação NPS: 9/10"]);
    expect(screen.getByText("Início")).toBeTruthy();
    expect(container.querySelector(".ficha-timeline-gap")?.textContent).toBe("12 dias");
    // Detalhe ao clicar na bolinha.
    fireEvent.click(screen.getByTitle("Abrir detalhes: Treinamento feito"));
    expect(screen.getByText("Tudo certo")).toBeTruthy();
    // Desmarcar "(Sem tag)" tira o acontecimento sem tag.
    fireEvent.click(screen.getByRole("button", { name: /^Tags/ }));
    fireEvent.click(screen.getByLabelText("(Sem tag)"));
    expect(screen.getByText("3 acontecimentos")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tags \(\d+\/\d+\)/ })).toBeTruthy();
  });

  it("sem Implantação mostra o aviso", () => {
    render(<Historico {...propsHistorico({ implantacao: null })} />);
    expect(screen.getByText("Sem Implantação")).toBeTruthy();
  });
});

describe("Histórico → Detalhado", () => {
  beforeEach(() => { definirVisaoHistorico("detalhado"); });

  it("contadores, avisos, filtro de tipo e o select do Suporte", async () => {
    servidor(ROTAS_HISTORICO);
    render(<Historico {...propsHistorico({ wootric: "erro" })} />);
    await waitFor(() => expect(screen.getByText("Reclamou do app")).toBeTruthy());
    const contador = (rotulo: string) => screen.getByRole("tab", { name: new RegExp(`^${rotulo}`) }).querySelector(".ficha-detalhado-filtro-contador")?.textContent;
    // 2 acontecimentos + migração iniciada + 1 nota + 2 do SSXDesk.
    expect(contador("Tudo")).toBe("6");
    expect(contador("Equipe")).toBe("4");
    expect(contador("Acontecimentos")).toBe("3");
    expect(contador("Notas")).toBe("1");
    expect(contador("Outras áreas")).toBe("2");
    expect(screen.getByText(/Não foi possível carregar as avaliações da Wootric/)).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Tipo no suporte" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /^Notas/ }));
    expect(screen.queryByText("Reclamou do app")).toBeNull();
    expect(screen.getByText("Nota interna. Mais texto.")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Tipo no suporte" })).toBeNull();
  });

  it("escrever nota, excluir acontecimento e transformar nota em acontecimento", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    let eventos = [...EVENTOS];
    servidor({
      ...ROTAS_HISTORICO,
      "GET /api/clientes/7/eventos": () => ({ ok: true, eventos }),
      "POST /api/clientes/7/comentarios": (c) => ({ ok: true, comentario: { id: 12, texto: c.texto, criado_em: AGORA, autor_nome: "Bia", pode_excluir: true } }),
      "DELETE /api/clientes/7/eventos/1": () => { eventos = eventos.filter((e) => e.id !== 1); return { ok: true }; },
      "POST /api/clientes/7/comentarios/11/transformar": () => ({ ok: true }),
    });
    render(<Historico {...propsHistorico()} />);
    await waitFor(() => expect(screen.getByText("Reclamou do app")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Nova nota"), { target: { value: "Cliente satisfeito" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));
    await waitFor(() => expect(screen.getByText("Cliente satisfeito")).toBeTruthy());

    const cartao = screen.getByText("Reclamou do app").closest(".ficha-chat-mensagem") as HTMLElement;
    fireEvent.click(within(cartao).getByRole("button", { name: "Excluir acontecimento" }));
    await waitFor(() => expect(screen.queryByText("Reclamou do app")).toBeNull());

    fireEvent.click(screen.getAllByRole("button", { name: "Transformar em acontecimento" })[0]);
    const modal = screen.getByRole("dialog", { name: "Transformar em acontecimento" });
    expect((within(modal).getByPlaceholderText(/Reunião de alinhamento/) as HTMLInputElement).value).toBe("Nota interna.");
    expect((within(modal).getByLabelText("CS") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(modal).getByRole("button", { name: "Registrar acontecimento" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Transformar em acontecimento" })).toBeNull());
    expect(chamadas("/api/clientes/7/comentarios/11/transformar")[0]).toMatchObject({ titulo: "Nota interna.", setor: "CS", data: dataLocalIso("2026-02-02T15:00:00Z") });
    expect(screen.queryByText("Nota interna. Mais texto.")).toBeNull();
  });

  it("editar nota no próprio balão", async () => {
    servidor({
      ...ROTAS_HISTORICO,
      "PUT /api/clientes/7/comentarios/11": (c) => ({ ok: true, comentario: { id: 11, texto: c.texto, criado_em: "2026-02-02T15:00:00Z", autor_nome: "Bia", pode_excluir: true, editado_em: AGORA } }),
    });
    render(<Historico {...propsHistorico()} />);
    await waitFor(() => expect(screen.getByText("Nota interna. Mais texto.")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Editar nota" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Editar nota" }), { target: { value: "Texto novo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByText("Texto novo")).toBeTruthy());
    expect(screen.getByText("(editado)")).toBeTruthy();
  });
});

describe("modal Novo acontecimento", () => {
  it("registra com setor, tag, data e hora; o responsável vem do usuário", async () => {
    servidor({ ...ROTAS_HISTORICO, "POST /api/clientes/7/eventos": () => ({ ok: true }) });
    const aoSalvar = vi.fn();
    act(() => abrirModalAcontecimento({ id: 7 }, null, { setor: "Suporte", aoSalvar }));
    const modal = await screen.findByRole("dialog", { name: "Novo acontecimento" });
    expect((within(modal).getByPlaceholderText("Quem conduziu") as HTMLInputElement).value).toBe("Bia");
    expect((within(modal).getByLabelText("Suporte") as HTMLInputElement).checked).toBe(true);
    fireEvent.change(within(modal).getByPlaceholderText(/Reunião de alinhamento/), { target: { value: "Visita" } });
    fireEvent.click(within(modal).getByLabelText("Fricção"));
    fireEvent.change(within(modal).getByLabelText("Data"), { target: { value: "2026-12-10" } });
    fireEvent.change(within(modal).getByLabelText("Hora (opcional)"), { target: { value: "" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Registrar acontecimento" }));
    await waitFor(() => expect(aoSalvar).toHaveBeenCalled());
    expect(chamadas("/api/clientes/7/eventos")).toEqual([{
      setor: "Suporte", titulo: "Visita", tag: "Fricção", descricao: "", data: "2026-12-10", registrado_em: null, responsavel: "Bia",
    }]);
    expect(screen.queryByRole("dialog", { name: "Novo acontecimento" })).toBeNull();
  });

  it("editar manda PUT e mostra os dados do acontecimento", async () => {
    servidor({ ...ROTAS_HISTORICO, "PUT /api/clientes/7/eventos/1": () => ({ ok: true }) });
    act(() => abrirModalAcontecimento({ id: 7 }, { ...EVENTOS[0] }));
    const modal = await screen.findByRole("dialog", { name: "Editar acontecimento" });
    expect((within(modal).getByLabelText("Fricção") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(modal).getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(chamadas("/api/clientes/7/eventos/1", "PUT")).toHaveLength(1));
  });

  it("registrosMudaram recarrega os acontecimentos", async () => {
    servidor(ROTAS_HISTORICO);
    await registrosMudaram(7);
    expect(chamadas("/api/clientes/7/eventos", "GET")).toHaveLength(1);
    void HOJE;
  });
});
