import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { carregarFicha, cliqueAba, estadoFicha, mostrarAba, podeSair, zerarFicha } from "../tela/estadoFicha";
import { editarDescricao, estadoDescricao, mudarDescricao, zerarDescricao } from "./descricao";
import {
  carregarDiagnostico, editarDiagnostico, estadoDiagnostico, iniciarDiagnostico, responder, salvarDiagnostico,
  textoResumoDiagnostico, zerarDiagnostico, type Diagnostico,
} from "./diagnostico";
import { DiagnosticoImplantacao } from "./DiagnosticoImplantacao";
import { estadoObjetivos, mudarObjetivos, zerarObjetivos } from "./objetivos";

const COMPLETO: Diagnostico = {
  classificacao: "parcial", nota: 6.7, observacoes: "Linha 1\nLinha 2", atualizado_por: "Ana Souza",
  atualizado_em: "2026-12-21T01:30:00+00:00", // ainda dia 20 em Brasília
  possui_equipamentos: true, possui_chips: false, possui_operacao_definida: true,
  possui_clientes_proprios: true, equipe_disponivel_treinamento: false, estrutura_para_operar: true,
};
const INCOMPLETO: Diagnostico = {
  ...COMPLETO, classificacao: "incompleto", nota: null, possui_equipamentos: null, estrutura_para_operar: null,
};
const NAO_AVALIADO: Diagnostico = { classificacao: "nao_avaliado", nota: null, observacoes: "", atualizado_em: "", atualizado_por: "" };

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
type Rota = (corpo: Record<string, unknown>) => Response | Promise<Response>;
function servidor(get: Rota, put: Rota = () => json({ ok: false })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) =>
    (init?.method === "PUT" ? put(JSON.parse(String(init.body))) : get({})));
}
const puts = () => vi.mocked(fetch).mock.calls.filter(([, i]) => i?.method === "PUT").map(([, i]) => JSON.parse(String(i!.body)));

async function abrir(d: Diagnostico = COMPLETO, { podeEditar = true, put }: { podeEditar?: boolean; put?: Rota } = {}) {
  servidor(() => json({ ok: true, diagnostico: d }), put);
  await carregarDiagnostico(7);
  return render(<DiagnosticoImplantacao clienteId={7} podeEditar={podeEditar} />);
}
const clicar = (nome: string) => fireEvent.click(screen.getByRole("button", { name: nome }));
const linha = (pergunta: string) => within(screen.getByRole("group", { name: pergunta }));
const marcar = (pergunta: string, opcao: string) => fireEvent.click(linha(pergunta).getByRole("button", { name: opcao }));
const marcada = (pergunta: string) => linha(pergunta).getByRole("button", { pressed: true });

beforeEach(() => {
  zerarDiagnostico();
  zerarDescricao();
  zerarObjetivos();
  zerarFicha();
});

describe("card do diagnóstico", () => {
  it("fechado: nota, selo, respostas (Não, Não avaliado, Sim), observações e autor", async () => {
    const { container } = await abrir();
    expect(screen.getByText("6,7/10")).toBeTruthy();
    expect(screen.getByText("Parcialmente preparado")).toBeTruthy();
    const itens = screen.getAllByRole("listitem");
    expect(itens.map((li) => li.lastElementChild!.textContent)).toEqual([
      "Sem chips", "Sem equipe para treinar", "Equipamentos", "Operação definida", "Clientes para iniciar", "Estrutura para operar",
    ]);
    expect(itens.every((li) => li.querySelector(".material-symbols-outlined"))).toBe(true);
    expect(container.querySelector(".ficha-diagnostico-observacoes")!.textContent).toBe("Linha 1\nLinha 2");
    expect(screen.getByText("Avaliado por Ana Souza em 20/12/2026")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("incompleto: contagem no lugar da nota e o que falta entre o Não e o Sim", async () => {
    await abrir(INCOMPLETO);
    expect(screen.getByText("4 de 6 respondidas")).toBeTruthy();
    expect(screen.getByText("Avaliação incompleta")).toBeTruthy();
    expect(screen.queryByText(/\/10/)).toBeNull();
    expect(screen.getAllByRole("listitem").map((li) => li.lastElementChild!.textContent)).toEqual([
      "Sem chips", "Sem equipe para treinar", "Equipamentos não avaliado", "Estrutura para operar não avaliado",
      "Operação definida", "Clientes para iniciar",
    ]);
  });

  it("não avaliado: convite, observações salvas e Avaliar cliente", async () => {
    await abrir({ ...NAO_AVALIADO, observacoes: "Falar com o sócio" });
    expect(screen.getByText("Seis perguntas rápidas para saber se o cliente está pronto para começar.")).toBeTruthy();
    expect(screen.getByText("Falar com o sócio")).toBeTruthy();
    clicar("Avaliar cliente");
    expect(screen.getByText("0 de 6 respondidas")).toBeTruthy();
  });

  it.each([["avaliado", COMPLETO], ["não avaliado", NAO_AVALIADO]])("visualização só lê (%s)", async (_nome, d) => {
    await abrir(d, { podeEditar: false });
    expect(screen.getByRole("region", { name: "Diagnóstico de Implantação" })).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("score do topo segue a mesma regra", () => {
    expect(textoResumoDiagnostico(COMPLETO)).toBe("Nota 6,7/10 — Parcialmente preparado");
    expect(textoResumoDiagnostico(INCOMPLETO)).toBe("4 de 6 respondidas — Avaliação incompleta");
    expect(textoResumoDiagnostico(NAO_AVALIADO)).toBe("Não avaliado");
  });

  it("edição: contador na hora, cor com ícone e salvar fecha", async () => {
    await abrir(INCOMPLETO, { put: (c) => json({ ok: true, diagnostico: { ...COMPLETO, ...c, nota: 8.3 } }) });
    clicar("Editar");
    expect(marcada("Possui equipamentos?").textContent).toContain("Não avaliado");
    expect(screen.queryByText("Alterações não salvas")).toBeNull();
    marcar("Possui equipamentos?", "Sim");
    expect(marcada("Possui equipamentos?").className).toBe("ativo segmentado-sucesso");
    expect(marcada("Possui equipamentos?").querySelector(".material-symbols-outlined")).toBeTruthy();
    expect(marcada("Possui chips/SIM cards?").className).toBe("ativo segmentado-perigo");
    expect(screen.getByText("5 de 6 respondidas")).toBeTruthy();
    expect(screen.getByText("Alterações não salvas")).toBeTruthy();
    marcar("Possui chips/SIM cards?", "Não avaliado");
    expect(screen.getByText("4 de 6 respondidas")).toBeTruthy();
    marcar("Possui chips/SIM cards?", "Sim");
    marcar("Já possui estrutura para começar a operar?", "Sim");
    fireEvent.change(screen.getByLabelText("Observações"), { target: { value: "  Tudo certo " } });
    clicar("Salvar");
    expect(await screen.findByText("8,3/10")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(puts()).toEqual([{
      possui_equipamentos: true, possui_chips: true, possui_operacao_definida: true, possui_clientes_proprios: true,
      equipe_disponivel_treinamento: false, estrutura_para_operar: true, observacoes: "Tudo certo",
    }]);
  });

  it("salvar sem mudança só fecha", async () => {
    await abrir();
    clicar("Editar");
    clicar("Salvar");
    expect(screen.getByText("6,7/10")).toBeTruthy();
    expect(puts()).toEqual([]);
  });

  it("cancelar só pergunta quando há alteração", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await abrir();
    clicar("Editar");
    clicar("Cancelar");
    expect(confirmar).not.toHaveBeenCalled();
    clicar("Editar");
    marcar("Possui chips/SIM cards?", "Sim");
    clicar("Cancelar");
    expect(marcada("Possui chips/SIM cards?").textContent).toContain("Sim");
    clicar("Cancelar");
    expect(screen.getByText("Sem chips")).toBeTruthy();
    expect(confirmar).toHaveBeenCalledTimes(2);
  });

  it("erro ao salvar aparece no card e mantém as respostas", async () => {
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    await abrir(COMPLETO, { put: () => json({ ok: false, error: "Banco fora do ar." }, 500) });
    clicar("Editar");
    marcar("Possui chips/SIM cards?", "Sim");
    clicar("Salvar");
    expect((await screen.findByRole("alert")).textContent).toContain("Banco fora do ar.");
    expect(marcada("Possui chips/SIM cards?").textContent).toContain("Sim");
    expect((screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(false);
    expect(alerta).not.toHaveBeenCalled();
  });

  it("erro ao carregar: mensagem e Tentar de novo, sem editar", async () => {
    let falhar = true;
    servidor(() => (falhar ? json({ ok: false, error: "Sem conexão." }, 500) : json({ ok: true, diagnostico: COMPLETO })));
    await carregarDiagnostico(7);
    render(<DiagnosticoImplantacao clienteId={7} podeEditar />);
    expect(screen.getByRole("alert").textContent).toContain("Sem conexão.");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Tentar de novo"]);
    editarDiagnostico();
    expect(estadoDiagnostico().rascunho).toBeNull();
    falhar = false;
    clicar("Tentar de novo");
    expect(await screen.findByText("6,7/10")).toBeTruthy();
  });

  it("resposta atrasada de outro cliente é ignorada", async () => {
    const pendentes: ((r: Response) => void)[] = [];
    servidor(() => new Promise((r) => { pendentes.push(r); }));
    const a = carregarDiagnostico(7);
    const b = carregarDiagnostico(8);
    pendentes[1](json({ ok: true, diagnostico: NAO_AVALIADO }));
    await b;
    pendentes[0](json({ ok: true, diagnostico: COMPLETO }));
    await a;
    expect(estadoDiagnostico()).toMatchObject({ clienteId: 8, salvo: { classificacao: "nao_avaliado" } });
  });
});

describe("saída da aba e do cliente", () => {
  const ficha = (id: number, idcentral: string) => ({
    ok: true, idcentral, migracao: null, migracoes: [], projetos: [],
    implantacao: {
      id, cliente: `Cliente ${id}`, idcentral, etapa: "marco-1", tem_implantacao: true, estagio: "onboarding", flags: [],
      descricao_implantacao: "Frota leve", objetivos_implantacao_detalhados: [{ id: 1, nome: "Treinar", feito: false, itens: [] }],
    },
  });
  async function abrirFicha(idcentral: string, id: number) {
    history.replaceState(null, "", `/cliente/${idcentral}/implantacao`);
    await carregarFicha(idcentral, "implantacao");
    await carregarDiagnostico(id);
  }
  const mexer = () => { editarDiagnostico(); responder("possui_chips", "sim"); };

  beforeEach(async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const u = String(url);
      if (u.endsWith("/api/ficha/123")) return json(ficha(7, "123"));
      if (u.endsWith("/api/ficha/456")) return json(ficha(8, "456"));
      if (u.endsWith("/7/diagnostico-prontidao")) return json({ ok: true, diagnostico: COMPLETO });
      if (u.endsWith("/8/diagnostico-prontidao")) return json({ ok: true, diagnostico: NAO_AVALIADO });
      return json({ ok: false });
    });
    await abrirFicha("123", 7);
  });

  it("os três rascunhos: uma pergunta só; desistir de sair não perde nenhum", () => {
    mexer();
    editarDescricao();
    mudarDescricao("Rascunho");
    mudarObjetivos((l) => l.map((o) => ({ ...o, feito: true })));
    const foto = () => [estadoDescricao().rascunho, estadoDiagnostico().rascunho, estadoObjetivos().rascunho];
    const antes = foto();
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    cliqueAba("financeiro");
    expect(estadoFicha().aba).toBe("implantacao");
    expect(foto()).toEqual(antes);
    expect(confirmar.mock.calls).toEqual([[
      "Há alterações na descrição da implantação, no diagnóstico de implantação e nos objetivos de Implantação que ainda não foram salvas. Descartar?",
    ]]);
    cliqueAba("financeiro");
    expect(estadoFicha().aba).toBe("financeiro");
    expect(estadoDescricao().rascunho).toBeNull();
    expect(estadoDiagnostico().rascunho).toBeNull();
    expect(estadoObjetivos().alterado).toBe(false);
  });

  it("só o diagnóstico; edição aberta sem mudança não pergunta", () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    editarDiagnostico();
    expect(podeSair()).toBe(true);
    expect(confirmar).not.toHaveBeenCalled();
    mexer();
    expect(podeSair()).toBe(false);
    expect(confirmar).toHaveBeenCalledWith("Há alterações no diagnóstico de implantação que ainda não foram salvas. Descartar?");
  });

  it("Voltar do navegador entre abas guarda o rascunho; sair do cliente ainda pergunta", () => {
    mexer();
    mostrarAba("financeiro", { semHistorico: true });
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    expect(podeSair({ doCliente: true })).toBe(false);
    expect(confirmar).toHaveBeenCalledTimes(1);
    mostrarAba("implantacao");
    iniciarDiagnostico(7);
    expect(estadoDiagnostico().rascunho?.respostas.possui_chips).toBe("sim");
  });

  it("com salvamento em andamento espera, sem perguntar", async () => {
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    let responderPut: (r: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation(() => new Promise((r) => { responderPut = r; }));
    mexer();
    const salvando = salvarDiagnostico();
    expect(podeSair()).toBe(false);
    expect(alerta).toHaveBeenCalledWith("Aguarde o salvamento do diagnóstico de implantação terminar.");
    await act(async () => { responderPut(json({ ok: true, diagnostico: COMPLETO })); await salvando; });
    await waitFor(() => expect(podeSair()).toBe(true));
  });

  it("o rascunho de um cliente não aparece em outro", async () => {
    mexer();
    // Troca sem passar pela confirmação: o pior caso.
    await abrirFicha("456", 8);
    expect(estadoDiagnostico()).toMatchObject({ clienteId: 8, rascunho: null, salvo: { classificacao: "nao_avaliado" } });
    await abrirFicha("123", 7);
    expect(estadoDiagnostico()).toMatchObject({ clienteId: 7, rascunho: null, salvo: { possui_chips: false } });
  });
});
