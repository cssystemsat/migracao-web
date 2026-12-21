import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataLocalIso } from "../historicoDados";
import { AbaImplantacao, type ClienteImplantacao, type PropsImplantacao } from "./AbaImplantacao";
import {
  aplicarIdsReais, estadoObjetivos, iniciarObjetivos, previsaoConclusao, resumoProgresso, zerarObjetivos, type Objetivo,
} from "./objetivos";

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}
type Rotas = Record<string, (corpo: Record<string, unknown>, metodo: string) => unknown>;
function servidor(rotas: Rotas) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url).split("?")[0];
    const metodo = (init?.method || "GET").toUpperCase();
    const chave = Object.keys(rotas).sort((a, b) => Number(b.includes(" ")) - Number(a.includes(" "))).find((k) => {
      const [m, caminho] = k.includes(" ") ? k.split(" ") : ["", k];
      return u.endsWith(caminho) && (!m || m === metodo);
    });
    if (!chave) throw new Error(`rota inesperada: ${metodo} ${u}`);
    const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    const r = await rotas[chave](corpo, metodo);
    return r instanceof Response ? r : resposta(r);
  });
}
const chamadas = (fim: string, metodo = "PUT") => vi.mocked(fetch).mock.calls
  .filter(([u, init]) => String(u).split("?")[0].endsWith(fim) && ((init as RequestInit)?.method || "GET").toUpperCase() === metodo)
  .map(([, init]) => (typeof (init as RequestInit)?.body === "string" ? JSON.parse(String((init as RequestInit).body)) : null));

const HOJE = dataLocalIso(Date.now());
const ESPERA = { timeout: 3000 };

const DIAGNOSTICO = { classificacao: "parcial", nota: 6.5, possui_equipamentos: true, possui_chips: false, observacoes: "ok" };
const ROTAS: Rotas = {
  "/api/clientes/7/diagnostico-prontidao": () => ({ ok: true, diagnostico: DIAGNOSTICO }),
};

function objetivos(): Objetivo[] {
  return [
    { id: 1, nome: "Treinar equipe", feito: false, universal: true, prazo_dias: 10, dias_impedimento: 2, prazo_ajustado_dias: 12, impedimentos_ativos: 1,
      itens: [{ id: 11, texto: "Agendar", feito: true, concluido_em: "2026-12-01" }, { id: 12, texto: "Executar", feito: false }] },
    { id: 2, nome: "Instalar veículos", feito: true, concluido_em: "2026-12-10", itens: [] },
  ];
}
function cliente(extra: Partial<ClienteImplantacao> = {}): ClienteImplantacao {
  return { id: 7, descricao_implantacao: "Frota leve", objetivos_implantacao_detalhados: objetivos(), ...extra };
}
function props(extra: Partial<PropsImplantacao> = {}): PropsImplantacao {
  return {
    implantacao: cliente(),
    resumo: { status: { label: "Concluído", cor: "verde", desde: "05/12/2026" }, etapa: "Marco 3", linkOnboarding: true, implantador: "Rita" },
    acoes: { irParaOnboarding: vi.fn(), descricaoSalva: vi.fn(), objetivosSalvos: vi.fn() },
    ...extra,
  };
}
function abrir(p = props()) {
  if (p.implantacao) iniciarObjetivos(p.implantacao, p.acoes.objetivosSalvos);
  return render(<AbaImplantacao {...p} />);
}
const cartao = (nome: string) => screen.getAllByText(nome)[0].closest(".ficha-objetivo") as HTMLElement;
const cartaoId = (id: number) => document.querySelector(`.ficha-objetivo[data-objetivo-id="${id}"]`) as HTMLElement;

beforeEach(() => {
  zerarObjetivos();
  document.body.dataset.usuarioPerfil = "adm";
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("funções dos objetivos", () => {
  it("progresso geral: concluído vale 1, os outros pela fração das sub-atividades", () => {
    expect(resumoProgresso(objetivos())).toEqual({
      objetivosConcluidos: 1, totalObjetivos: 2, subatividadesConcluidas: 1, totalSubatividades: 2, percentual: 75,
    });
    expect(resumoProgresso([]).percentual).toBe(0);
  });

  it("troca ids temporários pelos reais sem perder o que mudou durante o PUT", () => {
    const enviados: Objetivo[] = [{ id: "x-a", nome: "Novo", feito: false, itens: [{ id: "x-b", texto: "s", feito: false }] }];
    const vivo: Objetivo[] = [{ id: "x-a", nome: "Novo (editado)", feito: true, itens: [{ id: "x-b", texto: "s", feito: true }] }];
    const { rascunho, mapa } = aplicarIdsReais(vivo, enviados, [{ id: 50, nome: "Novo", feito: false, itens: [{ id: 51, texto: "s", feito: false }] }]);
    expect(rascunho[0]).toMatchObject({ id: 50, nome: "Novo (editado)", feito: true });
    expect(rascunho[0].itens[0]).toMatchObject({ id: 51, feito: true });
    expect(mapa.get("x-a")).toBe(50);
  });

  it("previsão de conclusão só com prazo válido", () => {
    expect(previsaoConclusao("", new Date(2026, 0, 1))).toBe("");
    expect(previsaoConclusao("0")).toBe("");
    expect(previsaoConclusao("5", new Date(2026, 0, 1))).toBe("Previsão de conclusão: 06/01/2026 (5 dias a partir de hoje).");
  });
});

describe("aba Implantação", () => {
  it("sem registro de Implantação mostra o aviso", () => {
    render(<AbaImplantacao {...props({ implantacao: null, resumo: null })} />);
    expect(screen.getByText("Esse cliente não tem registro em Implantação.")).toBeTruthy();
  });

  it("resumo: status, etapa com atalho para o Onboarding, implantador e score", async () => {
    servidor(ROTAS);
    const p = props();
    abrir(p);
    expect(screen.getByText("Concluído").parentElement!.className).toContain("info-item-status-verde");
    expect(screen.getByText("desde 05/12/2026")).toBeTruthy();
    expect(screen.getByText("Rita")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver onboarding →" }));
    expect(p.acoes.irParaOnboarding).toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByText("Nota 6.5/10 — Parcialmente preparado")).toHaveLength(2));
  });

  it("descrição salva pelo endpoint próprio e avisa o JS antigo", async () => {
    servidor({ ...ROTAS, "/descricao-implantacao": (c) => ({ ok: true, descricao_implantacao: c.descricao_implantacao }) });
    const p = props();
    abrir(p);
    fireEvent.change(screen.getByLabelText("Descrição da implantação"), { target: { value: "  Frota pesada  " } });
    fireEvent.click(within(document.querySelector(".ficha-descricao-implantacao") as HTMLElement).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(p.acoes.descricaoSalva).toHaveBeenCalledWith("Frota pesada"));
    expect(chamadas("/descricao-implantacao")).toEqual([{ descricao_implantacao: "Frota pesada" }]);
  });

  it("diagnóstico abre, salva as respostas e fecha de novo", async () => {
    servidor({
      ...ROTAS,
      "PUT /api/clientes/7/diagnostico-prontidao": () => ({ ok: true, diagnostico: { ...DIAGNOSTICO, classificacao: "pronto", nota: 9 } }),
    });
    abrir();
    const botao = await screen.findByRole("button", { name: /Ver\/editar/ });
    await waitFor(() => expect((botao as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(botao);
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    fireEvent.change(screen.getByLabelText("Possui chips/SIM cards?"), { target: { value: "true" } });
    fireEvent.change(screen.getByLabelText("Possui operação definida?"), { target: { value: "false" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar diagnóstico" }));
    await waitFor(() => expect(botao.getAttribute("aria-expanded")).toBe("false"));
    expect(screen.getAllByText("Nota 9.0/10 — Pronto para iniciar")).toHaveLength(2);
    expect(chamadas("/diagnostico-prontidao")[0]).toEqual({
      observacoes: "ok", possui_equipamentos: true, possui_chips: true, possui_operacao_definida: false,
      possui_clientes_proprios: null, equipe_disponivel_treinamento: null, estrutura_para_operar: null,
    });
  });

  it("objetivos: progresso, prazo ajustado e Universal", () => {
    servidor(ROTAS);
    abrir();
    expect(screen.getByText("1 de 2 objetivos concluídos · 1 de 2 sub-atividades")).toBeTruthy();
    expect(screen.getByText("75%")).toBeTruthy();
    const treinar = cartao("Treinar equipe");
    expect(within(treinar).getByText("Universal")).toBeTruthy();
    expect(within(treinar).getByText("Prazo ajustado: 12 dias")).toBeTruthy();
    expect(within(treinar).getByText("1 de 2 sub-atividades concluídas (50%)")).toBeTruthy();
    expect(within(treinar).getByRole("button", { name: "Impedimentos (1 ativo)" })).toBeTruthy();
    // Objetivo concluído não mostra impedimentos.
    expect(within(cartao("Instalar veículos")).queryByRole("button", { name: /Impedimentos/ })).toBeNull();
    expect(within(cartao("Instalar veículos")).getByText("Concluído em 10/12/2026")).toBeTruthy();
    expect(screen.getByText("Tudo salvo")).toBeTruthy();
  });

  it("marcar objetivo concluído carimba hoje e salva sozinho depois de uma pausa", async () => {
    servidor({ ...ROTAS, "PUT /objetivos-implantacao-detalhados": (c) => ({ ok: true, objetivos: c.objetivos }) });
    const p = props();
    abrir(p);
    fireEvent.click(screen.getByLabelText('Marcar objetivo "Treinar equipe" como concluído'));
    expect(screen.getByText("Salvando alterações...")).toBeTruthy();
    expect(within(cartao("Treinar equipe")).getByText(`Concluído em ${HOJE.split("-").reverse().join("/")}`)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Marcar "Executar" como concluída'));
    await waitFor(() => expect(screen.getByText("Tudo salvo")).toBeTruthy(), ESPERA);
    const puts = chamadas("/objetivos-implantacao-detalhados");
    expect(puts).toHaveLength(1);
    expect(puts[0].objetivos[0]).toMatchObject({ feito: true, concluido_em: HOJE });
    expect(puts[0].objetivos[0].itens[1]).toMatchObject({ feito: true, concluido_em: HOJE });
    expect(p.acoes.objetivosSalvos).toHaveBeenCalled();
  });

  it("editar: renomear, nova sub-atividade, mover e Concluir edição (ids reais voltam do servidor)", async () => {
    let proximo = 100;
    servidor({
      ...ROTAS,
      "PUT /objetivos-implantacao-detalhados": (c) => ({
        ok: true,
        objetivos: (c.objetivos as Objetivo[]).map((o) => ({
          ...o, itens: o.itens.map((s) => ({ ...s, id: String(s.id).startsWith("x-") ? proximo++ : s.id })),
        })),
      }),
    });
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Editar objetivo Treinar equipe" }));
    const treinar = cartaoId(1);
    const nome = within(treinar).getByLabelText("Nome do objetivo");
    fireEvent.change(nome, { target: { value: "" } });
    fireEvent.blur(nome);
    expect((nome as HTMLInputElement).value).toBe("Treinar equipe");
    fireEvent.change(nome, { target: { value: "Treinar time" } });
    fireEvent.blur(nome);
    fireEvent.change(within(treinar).getByLabelText("Nova sub-atividade para Treinar time"), { target: { value: "Avaliar" } });
    fireEvent.click(within(treinar).getByRole("button", { name: "Adicionar etapa" }));
    expect(within(treinar).getAllByLabelText("Descrição da sub-atividade").map((i) => (i as HTMLInputElement).value))
      .toEqual(["Agendar", "Executar", "Avaliar"]);
    fireEvent.click(within(treinar).getAllByRole("button", { name: "Mover sub-atividade para cima" })[2]);
    expect(within(treinar).getAllByLabelText("Descrição da sub-atividade").map((i) => (i as HTMLInputElement).value))
      .toEqual(["Agendar", "Avaliar", "Executar"]);
    // Universal não pode ser excluído.
    expect(within(treinar).queryByRole("button", { name: "Excluir objetivo" })).toBeNull();
    fireEvent.click(within(treinar).getByRole("button", { name: "Concluir edição" }));
    await waitFor(() => expect(within(cartaoId(1)).queryByLabelText("Nome do objetivo")).toBeNull(), ESPERA);
    expect(within(cartaoId(1)).getByText("Treinar time")).toBeTruthy();
    const puts = chamadas("/objetivos-implantacao-detalhados");
    expect(puts).toHaveLength(1);
    expect(puts[0].objetivos[0].nome).toBe("Treinar time");
    expect(estadoObjetivos().rascunho[0].itens.map((s) => s.id)).toEqual([11, 100, 12]);
  });

  it("um PUT de cada vez: mudança durante o salvamento sai num segundo PUT", async () => {
    let liberar: () => void = () => {};
    let n = 0;
    servidor({
      ...ROTAS,
      "PUT /objetivos-implantacao-detalhados": async (c) => {
        n += 1;
        if (n === 1) await new Promise<void>((r) => { liberar = r; });
        return { ok: true, objetivos: c.objetivos };
      },
    });
    abrir();
    fireEvent.click(screen.getByLabelText('Marcar "Executar" como concluída'));
    await waitFor(() => expect(n).toBe(1), ESPERA);
    fireEvent.click(screen.getByLabelText('Marcar "Agendar" como pendente'));
    await new Promise((r) => setTimeout(r, 700));
    expect(n).toBe(1);
    liberar();
    await waitFor(() => expect(n).toBe(2), ESPERA);
    await waitFor(() => expect(screen.getByText("Tudo salvo")).toBeTruthy(), ESPERA);
    expect(chamadas("/objetivos-implantacao-detalhados")[1].objetivos[0].itens[0].feito).toBe(false);
  });

  it("excluir objetivo pede confirmação", async () => {
    servidor({ ...ROTAS, "PUT /objetivos-implantacao-detalhados": (c) => ({ ok: true, objetivos: c.objetivos }) });
    abrir(props({ implantacao: cliente({ objetivos_implantacao_detalhados: [objetivos()[1]] }) }));
    fireEvent.click(screen.getByRole("button", { name: "Editar objetivo Instalar veículos" }));
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Excluir objetivo" }));
    expect(cartaoId(2)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Excluir objetivo" }));
    expect(confirmar).toHaveBeenLastCalledWith('Excluir o objetivo "Instalar veículos" e todas as suas sub-atividades?');
    expect(screen.getByText("Nenhum objetivo cadastrado")).toBeTruthy();
    await waitFor(() => expect(chamadas("/objetivos-implantacao-detalhados")).toEqual([{ objetivos: [] }]), ESPERA);
  });

  it("impedimentos: lista, registra e resolve, recarregando os objetivos", async () => {
    let lista = [{ id: 9, categoria: "Equipamento", responsabilidade: "cliente", status: "ativo", data_inicio: "2026-12-02", descricao: "Sem rastreador", proxima_acao: "Cobrar" }];
    servidor({
      ...ROTAS,
      "GET /objetivos/1/impedimentos": () => ({ ok: true, impedimentos: lista }),
      "POST /objetivos/1/impedimentos": (c) => {
        lista = [...lista, { id: 10, categoria: String(c.categoria), responsabilidade: String(c.responsabilidade), status: "ativo", data_inicio: HOJE, descricao: String(c.descricao), proxima_acao: "" }];
        return { ok: true };
      },
      "/api/impedimentos/categorias": () => ({ ok: true, categorias: { systemsat: ["Atraso logístico"], cliente: ["Equipamento"] } }),
      "PUT /api/impedimentos/9/resolver": () => {
        lista = lista.map((i) => (i.id === 9 ? { ...i, status: "resolvido", data_resolucao: HOJE } : i));
        return { ok: true };
      },
      "GET /objetivos-implantacao-detalhados": () => ({ ok: true, objetivos: objetivos().map((o) => (o.id === 1 ? { ...o, impedimentos_ativos: 2 } : o)) }),
    });
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Impedimentos (1 ativo)" }));
    expect(await screen.findByText("Equipamento — Cliente")).toBeTruthy();
    expect(screen.getByText("De 02/12/2026 até em aberto")).toBeTruthy();
    expect(screen.getByText("Próxima ação: Cobrar")).toBeTruthy();

    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Registrar impedimento" }));
    expect(alerta).toHaveBeenCalledWith("Selecione a responsabilidade e a categoria do impedimento.");
    fireEvent.change(screen.getByLabelText("Responsabilidade do impedimento"), { target: { value: "systemsat" } });
    await screen.findByRole("option", { name: "Atraso logístico" });
    fireEvent.change(screen.getByLabelText("Categoria do impedimento"), { target: { value: "Atraso logístico" } });
    fireEvent.change(screen.getByLabelText("Descrição do impedimento"), { target: { value: "Correios" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar impedimento" }));
    expect(await screen.findByText("Atraso logístico — Systemsat")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Impedimentos (2 ativos)" })).toBeTruthy();
    expect(chamadas("/objetivos/1/impedimentos", "POST")).toEqual([{ responsabilidade: "systemsat", categoria: "Atraso logístico", descricao: "Correios", data_inicio: "" }]);

    fireEvent.click(screen.getAllByRole("button", { name: "Marcar como resolvido" })[0]);
    expect(await screen.findByText("Resolvido")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reabrir" })).toBeTruthy();
  });

  it("modal Adicionar objetivo: templates (vários) e do zero", async () => {
    servidor({
      ...ROTAS,
      "/api/objetivos-templates": () => ({ ok: true, templates: [
        { id: 3, nome: "Rastrear frota", prazo_dias: 20, itens: [{ texto: "Instalar" }, { texto: "Testar" }] },
        { id: 4, nome: "Treinar gestores", itens: [] },
      ] }),
      "PUT /objetivos-implantacao-detalhados": (c) => ({ ok: true, objetivos: c.objetivos }),
    });
    abrir(props({ implantacao: cliente({ objetivos_implantacao_detalhados: [] }) }));
    expect(screen.getByText("Nenhum objetivo cadastrado")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar objetivo" }));
    const modal = screen.getByRole("dialog");
    expect(within(modal).getByRole("button", { name: /Aplicar template selecionado/ })).toHaveProperty("disabled", true);
    fireEvent.click(await within(modal).findByRole("checkbox", { name: /Rastrear frota/ }));
    expect(within(modal).getByText("2 sub-atividades")).toBeTruthy();
    expect(within(modal).getByText("Sem sub-atividades")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("checkbox", { name: /Treinar gestores/ }));
    fireEvent.click(within(modal).getByRole("button", { name: /Aplicar 2 templates selecionados/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Rastrear frota")).toBeTruthy();
    expect(screen.getByText("Treinar gestores")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Adicionar objetivo" }));
    fireEvent.click(screen.getByRole("tab", { name: /Criar do Zero/ }));
    fireEvent.change(screen.getByPlaceholderText("Ex: 15"), { target: { value: "3" } });
    expect(screen.getByText(/Previsão de conclusão: .* \(3 dias a partir de hoje\)\./)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Validar instalação/), { target: { value: "Go-live" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Adicionar objetivo/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(chamadas("/objetivos-implantacao-detalhados")).toHaveLength(1), ESPERA);
    const enviados = chamadas("/objetivos-implantacao-detalhados")[0].objetivos;
    expect(enviados.map((o: Objetivo) => [o.nome, o.ordem, o.prazo_dias, o.origem_template_id])).toEqual([
      ["Rastrear frota", 0, 20, 3], ["Treinar gestores", 1, null, 4], ["Go-live", 2, 3, null],
    ]);
    expect(enviados[0].itens.map((s: { texto: string }) => s.texto)).toEqual(["Instalar", "Testar"]);
  });

  it("visualização não edita nada", () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    servidor(ROTAS);
    abrir();
    expect(screen.queryByRole("button", { name: /Editar objetivo/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Adicionar objetivo" })).toBeNull();
    expect(screen.queryByText("Tudo salvo")).toBeNull();
    expect((screen.getByLabelText("Descrição da implantação") as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByLabelText('Marcar objetivo "Treinar equipe" como concluído') as HTMLInputElement).disabled).toBe(true);
  });

  it("ponte para o JS antigo: sair com alteração pendente pergunta e descarta", () => {
    servidor(ROTAS);
    abrir();
    expect(window.objetivosFicha?.podeSair()).toBe(true);
    fireEvent.click(screen.getByLabelText('Marcar "Executar" como concluída'));
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(window.objetivosFicha?.podeSair()).toBe(false);
    expect(window.objetivosFicha?.podeSair()).toBe(true);
    expect(confirmar).toHaveBeenCalledWith("Há alterações nos objetivos de Implantação que ainda não foram salvas. Descartar?");
    expect(estadoObjetivos().alterado).toBe(false);
    expect(estadoObjetivos().rascunho[0].itens[1].feito).toBe(false);
  });
});
