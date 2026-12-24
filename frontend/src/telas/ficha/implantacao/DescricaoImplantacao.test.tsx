import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { carregarFicha, cliqueAba, estadoFicha, mostrarAba, podeSair, zerarFicha } from "../tela/estadoFicha";
import {
  estadoDescricao, iniciarDescricao, mudarDescricao, editarDescricao, zerarDescricao, type ClienteDescricao,
} from "./descricao";
import { DescricaoImplantacao } from "./DescricaoImplantacao";
import { estadoObjetivos, mudarObjetivos, zerarObjetivos } from "./objetivos";
import { interpretarDescricao } from "./textoDescricao";

const CLIENTE: ClienteDescricao = {
  id: 7, descricao_implantacao: "Frota leve", descricao_implantacao_por: "Ana", descricao_implantacao_em: "2026-12-20",
};
const aoSalvar = vi.fn();

function abrir(extra: Partial<ClienteDescricao> = {}, podeEditar = true) {
  iniciarDescricao({ ...CLIENTE, ...extra }, aoSalvar);
  return render(<DescricaoImplantacao clienteId={7} podeEditar={podeEditar} />);
}
const botao = (nome: string) => screen.queryByRole("button", { name: nome });
const clicar = (nome: string) => fireEvent.click(screen.getByRole("button", { name: nome }));
const campo = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const digitar = (value: string) => fireEvent.change(campo(), { target: { value } });
const responder = (corpo: unknown, status = 200) => vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } }));

beforeEach(() => {
  zerarDescricao();
  zerarObjetivos();
  zerarFicha();
  aoSalvar.mockReset();
});

describe("interpretarDescricao", () => {
  it("linha em branco separa parágrafos e a quebra simples fica", () => {
    expect(interpretarDescricao("Um\ndois\n\n  \nTrês\r\nquatro\n")).toEqual([
      { tipo: "paragrafo", texto: "Um\ndois" },
      { tipo: "paragrafo", texto: "Três\nquatro" },
    ]);
    expect(interpretarDescricao("  \n")).toEqual([]);
  });

  it('linhas seguidas com "- " ou "• " viram lista, mesmo coladas no texto', () => {
    expect(interpretarDescricao("Objetivos:\n- Reduzir custo\n• Ver rotas\nFim")).toEqual([
      { tipo: "paragrafo", texto: "Objetivos:" },
      { tipo: "lista", itens: ["Reduzir custo", "Ver rotas"] },
      { tipo: "paragrafo", texto: "Fim" },
    ]);
  });

  it("traço sem espaço ou sem texto não é lista", () => {
    expect(interpretarDescricao("-10% de custo\n- ")).toEqual([{ tipo: "paragrafo", texto: "-10% de custo\n-" }]);
  });
});

describe("card da descrição", () => {
  it("leitura: texto formatado, autor, data e Editar", () => {
    abrir({ descricao_implantacao: "Transportadora\n\n- Um\n- Dois" });
    expect(screen.getByText("Transportadora").tagName).toBe("P");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Um", "Dois"]);
    expect(screen.getByText("Atualizada por Ana em 20/12/2026")).toBeTruthy();
    expect(botao("Editar")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(botao("Ver tudo")).toBeNull();
  });

  it("sem registro não mostra autor nem data", () => {
    abrir({ descricao_implantacao_por: "", descricao_implantacao_em: "" });
    expect(screen.queryByText(/Atualizada/)).toBeNull();
  });

  it("HTML digitado aparece como texto", () => {
    const html = '<img src=x onerror="alert(1)"> <b>oi</b>';
    const { container } = abrir({ descricao_implantacao: `${html}\n\n- <i>item</i>` });
    expect(screen.getByText(html)).toBeTruthy();
    expect(screen.getByText("<i>item</i>")).toBeTruthy();
    expect(container.querySelector("img, b, i")).toBeNull();
  });

  it("texto que passa da altura recolhe com Ver tudo / Ver menos", () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(900);
    const { container } = abrir();
    const recolhida = () => container.querySelector(".ficha-descricao-recolhida");
    expect(recolhida()).toBeTruthy();
    clicar("Ver tudo");
    expect(recolhida()).toBeNull();
    clicar("Ver menos");
    expect(recolhida()).toBeTruthy();
  });

  it("vazio: convida a escrever e abre a edição", () => {
    abrir({ descricao_implantacao: "" });
    expect(screen.getByText("Ainda sem o resumo do kickoff: quem é o cliente e o que ele quer alcançar.")).toBeTruthy();
    clicar("Escrever resumo");
    expect(campo().value).toBe("");
  });

  it("perfil visualização só lê, com texto ou vazio", () => {
    const { unmount } = abrir({}, false);
    expect(screen.getByText("Frota leve")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
    unmount();
    abrir({ descricao_implantacao: "" }, false);
    expect(screen.getByText(/Ainda sem o resumo/)).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("edição: aviso só com mudança e contador só perto do limite", () => {
    abrir();
    clicar("Editar");
    expect(campo().value).toBe("Frota leve");
    expect(screen.getByText('Comece a linha com "-" para criar uma lista')).toBeTruthy();
    expect(screen.queryByText("Alterações não salvas")).toBeNull();
    digitar("a".repeat(3499));
    expect(screen.getByText("Alterações não salvas")).toBeTruthy();
    expect(screen.queryByText(/de 4000/)).toBeNull();
    digitar("a".repeat(3500));
    expect(screen.getByText("3500 de 4000 caracteres")).toBeTruthy();
    digitar("Frota leve");
    expect(screen.queryByText("Alterações não salvas")).toBeNull();
  });

  it("cancelar só pergunta quando há alteração", () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    abrir();
    clicar("Editar");
    clicar("Cancelar");
    expect(confirmar).not.toHaveBeenCalled();
    clicar("Editar");
    digitar("Outra");
    clicar("Cancelar");
    expect(campo().value).toBe("Outra");
    clicar("Cancelar");
    expect(screen.getByText("Frota leve")).toBeTruthy();
    expect(confirmar).toHaveBeenCalledTimes(2);
  });

  it("salvou: volta para a leitura com autor e data novos", async () => {
    const nova = { descricao_implantacao: "Frota pesada", descricao_implantacao_por: "Bia", descricao_implantacao_em: "2026-12-23" };
    const busca = responder({ ok: true, ...nova });
    abrir();
    clicar("Editar");
    digitar("  Frota pesada  ");
    clicar("Salvar");
    expect(await screen.findByText("Atualizada por Bia em 23/12/2026")).toBeTruthy();
    expect(screen.getByText("Frota pesada")).toBeTruthy();
    expect(aoSalvar).toHaveBeenCalledWith(7, nova);
    expect(String(busca.mock.calls[0][0])).toBe("/api/clientes/7/descricao-implantacao");
    expect(JSON.parse(String(busca.mock.calls[0][1]!.body))).toEqual({ descricao_implantacao: "Frota pesada" });
  });

  it("salvar sem mudança só fecha a edição", () => {
    const busca = responder({ ok: true });
    abrir();
    clicar("Editar");
    clicar("Salvar");
    expect(screen.getByText("Frota leve")).toBeTruthy();
    expect(busca).not.toHaveBeenCalled();
  });

  it("erro ao salvar aparece no card e mantém a edição e o texto", async () => {
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    responder({ ok: false, error: "Cliente não encontrado." }, 404);
    abrir();
    clicar("Editar");
    digitar("Frota pesada");
    clicar("Salvar");
    const card = screen.getByRole("region", { name: "Descrição da implantação" });
    expect((await within(card).findByRole("alert")).textContent).toContain("Cliente não encontrado.");
    expect(campo().value).toBe("Frota pesada");
    expect((botao("Salvar") as HTMLButtonElement).disabled).toBe(false);
    expect(alerta).not.toHaveBeenCalled();
  });
});

describe("saída da aba e do cliente", () => {
  const objetivo = { id: 1, nome: "Treinar", feito: false, itens: [] };
  const ficha = (id: number, idcentral: string, texto: string) => ({
    ok: true, idcentral, migracao: null, migracoes: [], projetos: [],
    implantacao: {
      id, cliente: `Cliente ${id}`, idcentral, etapa: "marco-1", tem_implantacao: true, estagio: "onboarding", flags: [],
      descricao_implantacao: texto, objetivos_implantacao_detalhados: [objetivo],
    },
  });

  async function abrirFicha(idcentral = "123") {
    history.replaceState(null, "", `/cliente/${idcentral}/implantacao`);
    await carregarFicha(idcentral, "implantacao");
  }
  const mexerDescricao = () => { editarDescricao(); mudarDescricao("Rascunho"); };
  const mexerObjetivos = () => mudarObjetivos((l) => l.map((o) => ({ ...o, feito: true })));

  beforeEach(async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const u = String(url);
      const corpo = u.endsWith("/api/ficha/123") ? ficha(7, "123", "Frota leve")
        : u.endsWith("/api/ficha/456") ? ficha(8, "456", "Outro cliente") : { ok: false };
      return new Response(JSON.stringify(corpo), { status: 200 });
    });
    await abrirFicha();
  });

  it("sem alteração sai direto, mesmo com a edição aberta", () => {
    const confirmar = vi.spyOn(window, "confirm");
    editarDescricao();
    cliqueAba("financeiro");
    expect(estadoFicha().aba).toBe("financeiro");
    expect(confirmar).not.toHaveBeenCalled();
  });

  it.each([
    ["da descrição", mexerDescricao, "Há alterações na descrição da implantação que ainda não foram salvas. Descartar?"],
    ["dos objetivos", mexerObjetivos, "Há alterações nos objetivos de Implantação que ainda não foram salvas. Descartar?"],
    ["dos dois", () => { mexerDescricao(); mexerObjetivos(); },
      "Há alterações na descrição da implantação e nos objetivos de Implantação que ainda não foram salvas. Descartar?"],
  ])("rascunho %s: uma pergunta só; desistir de sair não perde nada", (_nome, mexer, pergunta) => {
    mexer();
    const antes = { descricao: estadoDescricao().rascunho, objetivos: estadoObjetivos().rascunho };
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    cliqueAba("financeiro");
    expect(estadoFicha().aba).toBe("implantacao");
    expect({ descricao: estadoDescricao().rascunho, objetivos: estadoObjetivos().rascunho }).toEqual(antes);
    expect(confirmar.mock.calls).toEqual([[pergunta]]);
    cliqueAba("financeiro");
    expect(estadoFicha().aba).toBe("financeiro");
    expect(confirmar).toHaveBeenCalledTimes(2);
    expect(estadoDescricao().rascunho).toBeNull();
    expect(estadoObjetivos()).toMatchObject({ alterado: false, rascunho: [{ feito: false }] });
  });

  it("Voltar do navegador entre abas guarda o rascunho; sair do cliente ainda pergunta", () => {
    mexerDescricao();
    mostrarAba("financeiro", { semHistorico: true });
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    expect(podeSair()).toBe(true);
    expect(podeSair({ doCliente: true })).toBe(false);
    expect(confirmar).toHaveBeenCalledTimes(1);
    mostrarAba("implantacao");
    expect(estadoDescricao().rascunho).toBe("Rascunho");
  });

  it("com salvamento em andamento espera, sem perguntar", async () => {
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    iniciarDescricao({ id: 7, descricao_implantacao: "Frota leve" });
    let responderPut: (r: Response) => void = () => {};
    vi.mocked(fetch).mockImplementation(() => new Promise((r) => { responderPut = r; }));
    render(<DescricaoImplantacao clienteId={7} podeEditar />);
    clicar("Editar");
    digitar("Frota pesada");
    clicar("Salvar");
    expect(podeSair()).toBe(false);
    expect(alerta).toHaveBeenCalledWith("Aguarde o salvamento da descrição da implantação terminar.");
    await act(async () => { responderPut(new Response(JSON.stringify({ ok: true, descricao_implantacao: "Frota pesada" }))); });
    await waitFor(() => expect(podeSair()).toBe(true));
  });

  it("o rascunho de um cliente não aparece em outro", async () => {
    mexerDescricao();
    // Troca sem passar pela confirmação: o pior caso.
    await abrirFicha("456");
    expect(estadoDescricao()).toMatchObject({ clienteId: 8, rascunho: null, salva: { texto: "Outro cliente" } });
    await abrirFicha("123");
    expect(estadoDescricao()).toMatchObject({ clienteId: 7, rascunho: null, salva: { texto: "Frota leve" } });
  });
});
