import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbaChurn, type PropsChurn } from "./AbaChurn";
import { diasAte, estadoChurn, mesesDeCasa, pendenciasChurn, podeSairChurn, zerarRascunhoChurn } from "./rascunhoChurn";
import { montarChurnFicha } from "../Ficha.montar";

const CHURN = {
  data_saida: "2026-11-20", motivo_cancelamento: "Preço", motivo_detalhe: "Achou caro",
  boleto_valor: 350.5, motivo_cliente: "Cortou custos", motivo_csm: null, motivo_financeiro: null, motivo_comercial: null,
  tipo: "Ongoing", registrado_por: "Ana", registrado_em: "2026-11-18T10:00:00",
};

let chamadas: { metodo: string; url: string; corpo: unknown }[] = [];
let respostaPut: unknown = { ok: true };

function props(extra: Partial<PropsChurn["implantacao"]> = {}, acoes: Partial<PropsChurn["acoes"]> = {}): PropsChurn {
  return {
    implantacao: {
      id: 7, cliente: "Rastreia Já", data_entrada: "2025-01-10", csm: "Bia", vendedor: "Caio",
      churn: { ...CHURN }, flags: [{ id: 42, desfecho: "virou_churn", aberta_em: "2026-11-01T09:00:00" }], ...extra,
    },
    acoes: { salvo: vi.fn(), desfazer: vi.fn(), verFlag: vi.fn(), ...acoes },
  };
}

beforeEach(() => {
  zerarRascunhoChurn();
  chamadas = [];
  respostaPut = { ok: true };
  document.body.dataset.usuarioPerfil = "operador";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const metodo = init?.method || "GET";
    chamadas.push({ metodo, url: String(entrada), corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (metodo === "PUT") return new Response(JSON.stringify(respostaPut));
    return new Response(JSON.stringify({ ok: true, motivos: ["Preço", "Suporte", "Fechou a empresa"] }));
  });
});
afterEach(() => vi.restoreAllMocks());

describe("regras do churn", () => {
  it("conta meses de casa e dias até a saída", () => {
    expect(mesesDeCasa("2025-01-10", "2026-11-20")).toBe(22);
    expect(mesesDeCasa("2025-01-20", "2025-02-10")).toBe(0);
    expect(mesesDeCasa("", "2026-01-01")).toBeNull();
    expect(diasAte("2026-12-25", new Date(2026, 11, 22, 23, 0))).toBe(3);
    expect(diasAte("x")).toBeNull();
  });

  it("lista as pendências", () => {
    expect(pendenciasChurn({ boleto_valor: null, motivo_cancelamento: "" })).toEqual(["valor do boleto", "motivo"]);
    expect(pendenciasChurn({ boleto_valor: 0, motivo_cancelamento: "Preço" })).toEqual([]);
  });
});

describe("AbaChurn", () => {
  it("sem churn mostra o aviso", () => {
    render(<AbaChurn {...props({ churn: null })} />);
    expect(screen.getByText("Este cliente não tem cancelamento registrado.")).toBeTruthy();
  });

  it("mostra resumo, motivo, áreas, origem e rodapé", () => {
    const p = props();
    render(<AbaChurn {...p} />);
    expect(screen.getByText("20/11/2026")).toBeTruthy();
    expect(screen.getByText("22 meses")).toBeTruthy();
    expect(screen.getByText("R$ 350,50")).toBeTruthy();
    expect(screen.getByText("Preço")).toBeTruthy();
    expect(screen.getByText("Achou caro")).toBeTruthy();
    expect(screen.getByText("Cortou custos")).toBeTruthy();
    expect(screen.getAllByText(/^Não preenchido/)).toHaveLength(3);
    expect(screen.getByText("Veio de uma flag aberta em 01/11/2026")).toBeTruthy();
    expect(screen.getByText("Registrado por Ana em 18/11/2026")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(screen.getByText("ver flag"));
    expect(p.acoes.verFlag).toHaveBeenCalledWith(42);
    fireEvent.click(screen.getByText("Desfazer cancelamento"));
    expect(p.acoes.desfazer).toHaveBeenCalled();
  });

  it("saída futura mostra 'Sai em' e os dias que faltam; pendências aparecem", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 22, 10));
    render(<AbaChurn {...props({ churn: { ...CHURN, data_saida: "2026-12-23", boleto_valor: null, motivo_cancelamento: "" } })} />);
    vi.useRealTimers();
    expect(screen.getByText("Sai em 23/12/2026")).toBeTruthy();
    expect(screen.getByText("faltam 1 dia")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Falta: valor do boleto, motivo");
    expect(screen.getByText("Sem motivo")).toBeTruthy();
  });

  it("perfil visualização só lê", () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    render(<AbaChurn {...props()} />);
    expect(screen.queryByText("Editar")).toBeNull();
    expect(screen.queryByText("Adicionar")).toBeNull();
    expect(screen.queryByText("Desfazer cancelamento")).toBeNull();
  });

  it("edita e salva com o mesmo payload de antes", async () => {
    const p = props();
    render(<AbaChurn {...p} />);
    fireEvent.click(screen.getByText("Editar"));
    await waitFor(() => expect(screen.getByRole("option", { name: "Suporte" })).toBeTruthy());
    expect(screen.getByText("automática")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Motivo do cancelamento"), { target: { value: "Suporte" } });
    fireEvent.change(screen.getByLabelText("Valor do boleto"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("Motivo CSM"), { target: { value: "Pouco contato" } });
    fireEvent.click(screen.getByText("Salvar alterações"));
    await waitFor(() => expect(p.acoes.salvo).toHaveBeenCalled());
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/clientes/7/churn");
    expect(put.corpo).toEqual({
      data_saida: "2026-11-20", motivo_cancelamento: "Suporte", motivo_detalhe: "Achou caro", boleto_valor: "400",
      motivo_cliente: "Cortou custos", motivo_csm: "Pouco contato", motivo_financeiro: "", motivo_comercial: "",
    });
    expect(estadoChurn().clienteId).toBeNull();
  });

  it("sem data de saída avisa na aba e não envia", async () => {
    render(<AbaChurn {...props()} />);
    fireEvent.click(screen.getByText("Editar"));
    fireEvent.change(screen.getByLabelText("Data de saída"), { target: { value: "" } });
    fireEvent.click(screen.getByText("Salvar alterações"));
    expect((await screen.findByRole("alert")).textContent).toBe("Informe a data de saída.");
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
  });

  it("erro do servidor mantém a edição e mostra a mensagem", async () => {
    respostaPut = { ok: false, error: "Data inválida." };
    const p = props();
    render(<AbaChurn {...p} />);
    fireEvent.click(screen.getByText("Editar"));
    fireEvent.change(screen.getByLabelText("Detalhe do motivo"), { target: { value: "Outro texto" } });
    fireEvent.click(screen.getByText("Salvar alterações"));
    expect((await screen.findByRole("alert")).textContent).toBe("Data inválida.");
    expect((screen.getByLabelText("Detalhe do motivo") as HTMLTextAreaElement).value).toBe("Outro texto");
    expect(p.acoes.salvo).not.toHaveBeenCalled();
  });

  it("motivo atual fora da lista continua como opção", async () => {
    render(<AbaChurn {...props({ churn: { ...CHURN, motivo_cancelamento: "Motivo antigo" } })} />);
    fireEvent.click(screen.getByText("Editar"));
    await waitFor(() => expect(screen.getByRole("option", { name: "Suporte" })).toBeTruthy());
    const opcoes = screen.getAllByRole("option").map((o) => o.textContent);
    expect(opcoes.slice(0, 2)).toEqual(["Sem motivo", "Motivo antigo"]);
  });

  it("'Adicionar' entra na edição com o campo em foco", async () => {
    render(<AbaChurn {...props()} />);
    fireEvent.click(screen.getAllByText("Adicionar")[1]);
    await waitFor(() => expect(document.activeElement?.getAttribute("data-campo")).toBe("motivo_financeiro"));
  });

  it("sair com alteração pede confirmação; Cancelar volta à leitura", () => {
    render(<AbaChurn {...props()} />);
    fireEvent.click(screen.getByText("Editar"));
    fireEvent.change(screen.getByLabelText("Detalhe do motivo"), { target: { value: "Mudou" } });
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(podeSairChurn()).toBe(false);
    expect(confirmar).toHaveBeenCalledWith("Há alterações no cancelamento que ainda não foram salvas. Descartar?");
    fireEvent.click(screen.getByText("Cancelar"));
    expect(screen.getByText("Editar")).toBeTruthy();
    expect(window.churnFicha?.podeSair()).toBe(true);
  });

  it("rascunho de outro cliente é descartado ao montar", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(<AbaChurn {...props()} />);
    fireEvent.click(screen.getByText("Editar"));
    expect(estadoChurn().clienteId).toBe(7);
    montarChurnFicha(container, props({ id: 8 }));
    expect(estadoChurn().clienteId).toBeNull();
  });
});
