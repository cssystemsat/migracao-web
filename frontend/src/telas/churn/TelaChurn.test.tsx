import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TelaChurn } from "./TelaChurn";
import { abrirCaminhoApp, irParaFicha } from "../../acoesApp";

// Cada teste renderiza a tela inteira (KPIs, sete gráficos Recharts e a
// tabela). Sozinho leva menos de 2 s, mas com a suíte toda rodando em paralelo
// o primeiro render passa dos 5 s padrão. Limite maior só neste arquivo.
vi.setConfig({ testTimeout: 15000 });

const HOJE = new Date(2026, 11, 6);

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

function registro(nome: string, saida: string, extra: Record<string, unknown> = {}) {
  const [a, m, d] = saida.split("-");
  return {
    id: `app-${nome}`, idcentral: `id-${nome}`, nome, tipo: "Ongoing", persona: "Frotista", data_entrada: "01/01/2024",
    data_saida: `${d}/${m}/${a}`, data_saida_iso: saida, meses_casa: 20, csm: "Bia", vendedor: "Caio",
    motivo_cancelamento: "Falha interna", motivo_cliente: "", motivo_csm: "", motivo_financeiro: "",
    motivo_comercial: "", boleto_valor: 150, registrado_por: "Importação da aba CHURNS", ...extra,
  };
}

const CHURN = {
  ok: true,
  aviso: "",
  motivos: ["Falha interna", "Venda de carteira"],
  registros: [
    registro("Alfa", "2026-03-10"),
    registro("Beta", "2026-11-02", { motivo_cancelamento: "" }),
    registro("Futuro", "2026-12-20"),
    registro("Antigo", "2024-10-01"),
  ],
};

const BASE = {
  ok: true, corte: "2025-01", corte_confirmado: false, mes_atual: "2026-12", sem_entrada: 2,
  // Como a rota: do 1º mês com cancelamento (out/2024, antes do corte) até hoje.
  meses: [
    ...["2024-10", "2024-11", "2024-12"].map((mes) => ({ mes, base: 90 })),
    ...Array.from({ length: 24 }, (_, i) => ({ mes: `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, base: 100 })),
  ],
};

function simularApi(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const resposta = extra?.(url, init);
    if (resposta) return resposta;
    if (url === "/api/churn") return json(CHURN);
    if (url === "/api/churn/base-mensal") return json(BASE);
    return json({ ok: false }, 404);
  });
}

// Célula do cliente: nome + etiquetas de Tipo/Persona.
const cliente = (nome: string) => new RegExp(`^${nome}\\b`);
const linhaDe = (nome: string) => screen.getByRole("cell", { name: cliente(nome) }).closest("tr")!;

function kpi(rotulo: string) {
  return screen.getByText(rotulo, { selector: ".churn-kpi-label" }).closest(".churn-kpi-card") as HTMLElement;
}

function abrirDica(rotulo: string) {
  fireEvent.click(screen.getByRole("button", { name: rotulo }));
  return screen.getByRole("tooltip");
}

function campo(rotulo: string) {
  return screen.getByText(rotulo, { selector: ".filtro-rotulo" }).parentElement!.querySelector("select")!;
}

// Funil das colunas Motivo/CSM/Vendedor/Tempo de casa (escolha única: clicar aplica).
const funil = (coluna: string) => screen.getByRole("button", { name: `Filtrar ${coluna}` });
function escolherNoFunil(coluna: string, valor: string) {
  fireEvent.click(funil(coluna));
  fireEvent.click(within(screen.getByRole("dialog", { name: `Filtrar ${coluna}` }))
    .getByRole("radio", { name: new RegExp(`^${valor}\\b`) }));
}
function opcoesDoFunil(coluna: string) {
  fireEvent.click(funil(coluna));
  const nomes = within(screen.getByRole("dialog")).getAllByRole("radio").map((o) => o.closest("label")!.textContent);
  fireEvent.keyDown(document, { key: "Escape" });
  return nomes;
}

describe("TelaChurn", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
    vi.useRealTimers();
  });

  it("mostra cancelamentos e taxa do ano, deixando a saída futura só na tabela", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    expect(await screen.findByText("Cancelamentos · Esse ano")).toBeInTheDocument();
    const kpiCancel = kpi("Cancelamentos · Esse ano");
    expect(within(kpiCancel).getByText("2")).toBeInTheDocument();
    expect(within(kpiCancel).getByText("+1 prevista (ainda não conta)")).toBeInTheDocument();
    // 2 cancelados ÷ base 100 em jan/2026; mês atual no período = parcial.
    const kpiTaxa = kpi("Taxa de churn");
    expect(within(kpiTaxa).getByText("2,0%")).toBeInTheDocument();
    expect(within(kpiTaxa).getByText(/mês atual parcial, fora da média/)).toBeInTheDocument();
    // O que era o parágrafo acima dos KPIs agora está nos ⓘ.
    expect(document.querySelector(".churn-nota")).toBeNull();
    const dicaTaxa = abrirDica("Sobre a taxa de churn");
    expect(dicaTaxa).toHaveTextContent("cancelados ÷ base ativa no início do período");
    expect(dicaTaxa).toHaveTextContent("Calculada a partir de jan/2025 (a confirmar); antes, só a contagem.");
    expect(dicaTaxa).toHaveTextContent("2 clientes sem data de entrada contam na base desde sempre.");
    expect(dicaTaxa).toHaveTextContent(/"Mês atual" não tem mês fechado/);
    fireEvent.keyDown(screen.getByRole("button", { name: "Sobre a taxa de churn" }), { key: "Escape" });
    expect(abrirDica("Sobre cancelamentos"))
      .toHaveTextContent('1 cancelamento com saída futura ("cancelamento anunciado") aparece na tabela como "prevista", mas só conta quando a data chegar.');
    expect(within(linhaDe("Futuro")).getByText("Prevista")).toBeInTheDocument();
    expect(screen.queryByText(/cancelamentos · /)).not.toBeInTheDocument();
    expect(screen.queryByText("Antigo")).not.toBeInTheDocument();
  });

  it("tudo: antes do corte mostra só a contagem", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "tudo" } });
    expect(screen.getByText("Cancelamentos · Tudo")).toBeInTheDocument();
    expect(screen.getByText(/Só a partir de jan\/2025 \(a confirmar\)/)).toBeInTheDocument();
    expect(screen.getByText("Antigo")).toBeInTheDocument();
  });

  it("corte confirmado: sem o \"(a confirmar)\"", async () => {
    simularApi((url) => (url === "/api/churn/base-mensal" ? json({ ...BASE, corte_confirmado: true }) : undefined));
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    expect(abrirDica("Sobre a taxa de churn")).toHaveTextContent("Calculada a partir de jan/2025; antes, só a contagem.");
    expect(screen.queryByText(/a confirmar/)).not.toBeInTheDocument();
  });

  it("filtro de CSM tira a taxa", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    escolherNoFunil("CSM", "Bia");
    expect(screen.getByText(/Só sem os filtros de cliente/)).toBeInTheDocument();
  });

  it("filtro de tipo tira a taxa; filtro de motivo mostra a fatia do motivo", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    escolherNoFunil("Motivo", "Falha interna");
    const kpiTaxa = kpi("Taxa de churn · só Falha interna");
    // Alfa (mar) é Falha interna; Beta (nov) é "Não informado".
    expect(within(kpiTaxa).getByText("1,0%")).toBeInTheDocument();
    expect(within(kpiTaxa).getByText(/Fatia da taxa total/)).toBeInTheDocument();
    fireEvent.change(campo("Fase"), { target: { value: "Ongoing" } });
    expect(screen.getByText(/Só sem os filtros de cliente, fase/)).toBeInTheDocument();
  });

  it("CSM e vendedor: só quem tem cancelamento no período, com a contagem", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    // Esse ano: Alfa, Beta e Futuro (Antigo é de 2024).
    expect(opcoesDoFunil("CSM")).toEqual(["Bia 3"]);
    expect(opcoesDoFunil("Vendedor")).toEqual(["Caio 3"]);
  });

  it("em janeiro, últimos 3 meses mostram de nov até jan", async () => {
    simularApi();
    render(<TelaChurn hoje={new Date(2027, 0, 15)} />);
    await screen.findByText("Cancelamentos · Esse ano");
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "ultimos3" } });
    expect(screen.getByLabelText("Mês (de)")).toHaveValue("11");
    expect(screen.getByLabelText("Ano (de)")).toHaveValue("2026");
    expect(screen.getByLabelText("Mês (até)")).toHaveValue("1");
    expect(screen.getByLabelText("Ano (até)")).toHaveValue("2027");
    // Beta (nov/2026) e Futuro (dez/2026) entram.
    expect(screen.getByRole("cell", { name: cliente("Beta") })).toBeInTheDocument();
    expect(screen.queryByText("Alfa")).not.toBeInTheDocument();
  });

  it("abre com os filtros da URL", async () => {
    window.history.replaceState(null, "", "/crm/churn?periodo=tudo&csm=Bia&motivo=Falha%20interna");
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    expect(await screen.findByText("Cancelamentos · Tudo")).toBeInTheDocument();
    expect(funil("CSM")).toHaveClass("ativo");
    expect(funil("Motivo")).toHaveClass("ativo");
    expect(screen.getByText("Antigo")).toBeInTheDocument();
    expect(screen.queryByText("Beta")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("CSM: Bia");
  });

  it("mudar um filtro regrava a URL sem criar entrada no histórico", async () => {
    window.history.replaceState(null, "", "/crm/churn");
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    const entradas = window.history.length;
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "ultimos6" } });
    escolherNoFunil("Motivo", "Não informado");
    await vi.waitFor(() => expect(window.location.search).toBe("?periodo=ultimos6&motivo=N%C3%A3o+informado"));
    expect(window.location.pathname).toBe("/crm/churn");
    expect(window.history.length).toBe(entradas);
  });

  it("chip remove um filtro e Limpar filtros volta ao padrão com a URL limpa", async () => {
    window.history.replaceState(null, "", "/crm/churn?periodo=tudo&csm=Bia&tipo=Ongoing");
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Tudo");
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro CSM: Bia" }));
    expect(funil("CSM")).not.toHaveClass("ativo");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText("Cancelamentos · Esse ano")).toBeInTheDocument();
    expect(campo("Fase")).toHaveValue("");
    expect(screen.queryByRole("group", { name: "Filtros ativos" })).not.toBeInTheDocument();
    await vi.waitFor(() => expect(window.location.search).toBe(""));
  });

  it("clicar na linha abre a Ficha", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    fireEvent.click(await screen.findByText("Alfa"));
    expect(irParaFicha).toHaveBeenCalledWith("id-Alfa");
  });

  it("exportar manda os registros filtrados para /api/churn/exportar", async () => {
    let corpo: { registros: { nome: string }[] } | null = null;
    simularApi((url, init) => {
      if (url !== "/api/churn/exportar") return undefined;
      corpo = JSON.parse(String(init?.body));
      // Texto, não Blob: o Response do Node não aceita o Blob do jsdom.
      return new Response("xlsx", { status: 200 });
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    let baixado = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { baixado = this.download; });
    render(<TelaChurn hoje={HOJE} />);
    fireEvent.click(await screen.findByRole("button", { name: "Exportar Excel" }));
    await vi.waitFor(() => expect(corpo).not.toBeNull());
    expect(corpo!.registros.map((r) => r.nome)).toEqual(["Futuro", "Beta", "Alfa"]);
    await vi.waitFor(() => expect(baixado).toBe("churns_2026-01_a_2026-12.xlsx"));
  });

  it("clicar numa barra de motivo filtra a tela; o gráfico continua com todas as barras; de novo tira", async () => {
    window.history.replaceState(null, "", "/crm/churn");
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    const barra = await screen.findByRole("button", { name: /^Filtrar por motivo: Falha interna, cancelamentos: 1$/ });
    fireEvent.click(barra);
    expect(funil("Motivo")).toHaveClass("ativo");
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Motivo: Falha interna");
    expect(screen.queryByText("Beta")).not.toBeInTheDocument();
    // Filtro cruzado: "Não informado" (Beta) continua no gráfico de motivo.
    expect(screen.getByRole("button", { name: /^Filtrar por motivo: Não informado, cancelamentos: 1$/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /^Filtrar por motivo: Falha interna/ })).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() => expect(window.location.search).toBe("?motivo=Falha+interna"));
    fireEvent.click(screen.getByRole("button", { name: /^Filtrar por motivo: Falha interna/ }));
    expect(funil("Motivo")).not.toHaveClass("ativo");
    expect(screen.getByRole("cell", { name: cliente("Beta") })).toBeInTheDocument();
  });

  it("barra de tempo de casa filtra e tira a taxa", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Filtrar por tempo de casa: 12–24, / }));
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Tempo de casa (meses): 12–24");
    expect(screen.getByText(/Só sem os filtros de cliente, fase, tempo de casa/)).toBeInTheDocument();
  });

  it("Comercial e CSM lado a lado; cada barra filtra o próprio campo; Fase mostra Implantação", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    expect(await screen.findByRole("button", { name: /^Filtrar por vendedor: Caio/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Filtrar por fase: Implantação, cancelamentos: 0/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Filtrar por CSM: Bia/ }));
    expect(funil("CSM")).toHaveClass("ativo");
    expect(funil("Vendedor")).not.toHaveClass("ativo");
    await vi.waitFor(() => expect(window.location.search).toBe("?csm=Bia"));
  });

  it("barra sem Motivo/CSM/Vendedor; funil de tempo de casa e Pendência na barra filtram a tela", async () => {
    window.history.replaceState(null, "", "/crm/churn");
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    const rotulosBarra = [...document.querySelectorAll(".filtro-rotulo")].map((e) => e.textContent);
    expect(rotulosBarra).not.toContain("Motivo");
    expect(rotulosBarra).not.toContain("CSM");
    expect(rotulosBarra).toContain("Pendência");
    escolherNoFunil("Tempo de casa", "12–24");
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Tempo de casa (meses): 12–24");
    expect(screen.getByRole("button", { name: /^Filtrar por tempo de casa: 12–24/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro Tempo de casa (meses): 12–24" }));
    expect(funil("Tempo de casa")).not.toHaveClass("ativo");
    fireEvent.change(campo("Pendência"), { target: { value: "planilha" } });
    expect(screen.getByRole("group", { name: "Filtros ativos" }))
      .toHaveTextContent("Pendência: sem motivo ou boleto (antigos da planilha)");
    await vi.waitFor(() => expect(window.location.search).toBe("?pendencia=planilha"));
  });

  it("tendência: abas, uma medida por vez; setas trocam de aba", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    const abaCancel = await screen.findByRole("tab", { name: "Cancelamentos" });
    expect(abaCancel).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Cancelamentos mês a mês" })).toBeInTheDocument();
    fireEvent.keyDown(abaCancel, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Receita perdida" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Receita perdida" })).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Receita perdida mês a mês (boletos)" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cancelamentos mês a mês" })).not.toBeInTheDocument();
  });

  it("clicar num mês da tendência filtra o mês; de novo volta ao período anterior", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    fireEvent.change(await screen.findByLabelText("Período"), { target: { value: "ultimos6" } });
    fireEvent.click(await screen.findByRole("button", { name: /^Ver só o mês: Mar.26/ }));
    expect(screen.getByText("Cancelamentos · mar/2026")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: cliente("Alfa") })).toBeInTheDocument();
    expect(screen.queryByText("Beta")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Ver só o mês: Mar.26/, pressed: true }));
    expect(screen.getByText("Cancelamentos · Últimos 6 meses")).toBeInTheDocument();
  });

  it("KPIs comparam com o período anterior e o ano anterior, com seta e texto por extenso", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    fireEvent.change(await screen.findByLabelText("Período"), { target: { value: "ultimos3" } });
    // out–06/12/2026: Beta. Anterior 01/07–06/09/26 e out–06/12/25: nenhum.
    const linhas = within(kpi("Cancelamentos · Últimos 3 meses")).getAllByRole("note");
    expect(linhas.map((l) => l.getAttribute("aria-label"))).toEqual([
      "1 cancelamento a mais que em 01/07–06/09/26, piora",
      "1 cancelamento a mais que em 01/10–06/12/25, piora",
    ]);
    expect(linhas[0]).toHaveClass("variacao-piora");
    expect(linhas[0]).toHaveTextContent("▲ +1 vs 01/07–06/09/26");
    // Tempo de casa: seta sem cor de bom/ruim.
    expect(within(kpi("Tempo médio de casa")).getAllByRole("note")[0]).toHaveClass("variacao-neutro");
  });

  it("taxa: compara a média mensal; Mês atual fica sem comparação (sem mês fechado)", async () => {
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByText("Cancelamentos · Esse ano");
    // Esse ano (jan–nov fechados) × 2025 inteiro: Alfa e Beta (base 100) em 11 meses = 0,18%/mês × nenhum.
    const linhaTaxa = within(kpi("Taxa de churn")).getByRole("note");
    expect(linhaTaxa.getAttribute("aria-label")).toMatch(/^0,18 p\.p\. na média mensal a mais que em jan–dez\/25, piora$/);
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "mesAtual" } });
    expect(within(kpi("Taxa de churn")).getByText("Sem comparação: o período não tem mês fechado.")).toBeInTheDocument();
    expect(within(kpi("Taxa de churn")).queryByRole("note")).not.toBeInTheDocument();
    // Ano passado (2025) × 2024: antes do corte.
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "anoPassado" } });
    expect(within(kpi("Taxa de churn")).getByText("Média mensal vs jan–dez/24: sem base antes de jan/2025 (a confirmar)"))
      .toBeInTheDocument();
  });

  it("aviso de pendências: só os da Ficha acendem; os antigos ficam no ⓘ; Ver na tabela e Completar", async () => {
    simularApi((url) => (url === "/api/churn" ? json({
      ...CHURN,
      registros: [
        ...CHURN.registros,
        registro("Gama", "2026-06-01", { registrado_por: "Ana", motivo_cancelamento: "", boleto_valor: null }),
        registro("Delta", "2026-07-01", { registrado_por: "Ana", boleto_valor: 0 }),
      ],
    }) : undefined));
    render(<TelaChurn hoje={HOJE} />);
    const aviso = await screen.findByRole("status");
    expect(aviso).toHaveTextContent("1 cancelamento sem motivo · 1 sem boleto");
    // Beta (importado, sem motivo) não entra no aviso, só no ⓘ.
    expect(abrirDica("Sobre as pendências")).toHaveTextContent("Além disso, 1 antigo da planilha sem motivo/boleto");
    // Receita: Gama sem boleto conta 0; Delta tem boleto 0 (informado).
    expect(within(kpi("Receita mensal perdida")).getByText("1 sem boleto (conta R$ 0)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver na tabela" }));
    expect(screen.getByRole("group", { name: "Filtros ativos" })).toHaveTextContent("Pendência: sem motivo ou boleto (Ficha)");
    expect(within(linhaDe("Gama")).getByText("Sem motivo")).toHaveClass("selo-churn-pendente");
    expect(within(linhaDe("Gama")).getByText("Sem boleto")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: cliente("Gama") })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: cliente("Beta") })).not.toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: cliente("Delta") })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Completar" }));
    expect(abrirCaminhoApp).toHaveBeenCalledWith("/cliente/id-Gama/churn");
    expect(irParaFicha).not.toHaveBeenCalled();
  });

  it("Completar aparece sempre nas linhas da Ficha com pendência; importados têm selo cinza e só a ›", async () => {
    simularApi((url) => (url === "/api/churn" ? json({
      ...CHURN, registros: [...CHURN.registros, registro("Gama", "2026-06-01", { registrado_por: "Ana", boleto_valor: null })],
    }) : undefined));
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByRole("cell", { name: cliente("Gama") });
    expect(within(linhaDe("Gama")).getByRole("button", { name: "Completar" })).toBeInTheDocument();
    expect(within(linhaDe("Beta")).queryByRole("button", { name: "Completar" })).not.toBeInTheDocument();
    expect(within(linhaDe("Beta")).getByText("Não informado")).toHaveClass("selo-churn-historico");
  });

  it("perfil Visualização não vê o Completar", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    simularApi((url) => (url === "/api/churn" ? json({
      ...CHURN, registros: [registro("Gama", "2026-06-01", { registrado_por: "Ana", boleto_valor: null })],
    }) : undefined));
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByRole("cell", { name: cliente("Gama") });
    expect(screen.queryByRole("button", { name: "Completar" })).not.toBeInTheDocument();
    delete document.body.dataset.usuarioPerfil;
  });

  it("expandir mostra os detalhes sem abrir a Ficha", async () => {
    simularApi((url) => (url === "/api/churn" ? json({
      ...CHURN, registros: [registro("Gama", "2026-06-01", { registrado_por: "Ana", motivo_csm: "Sem uso" })],
    }) : undefined));
    render(<TelaChurn hoje={HOJE} />);
    const botao = await screen.findByRole("button", { name: "Ver detalhes de Gama" });
    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Sem uso")).toBeInTheDocument();
    expect(screen.getByText("Registrado por")).toBeInTheDocument();
    expect(irParaFicha).not.toHaveBeenCalled();
  });

  it("ordenar pelo cabeçalho muda a ordem, o aria-sort e a URL", async () => {
    window.history.replaceState(null, "", "/crm/churn");
    simularApi();
    render(<TelaChurn hoje={HOJE} />);
    await screen.findByRole("cell", { name: cliente("Alfa") });
    fireEvent.click(screen.getByRole("button", { name: /^Cliente/ }));
    const nomes = () => screen.getAllByRole("row").slice(1).map((l) => l.querySelector(".churn-cliente-nome")?.textContent);
    expect(nomes()).toEqual(["Alfa", "Beta", "Futuro"]);
    expect(screen.getByRole("columnheader", { name: /^Cliente/ })).toHaveAttribute("aria-sort", "ascending");
    await vi.waitFor(() => expect(window.location.search).toContain("ordem=cliente-asc"));
  });

  it("boleto 0 aparece como R$ 0,00; mais antigo vira linha do cartão de tempo", async () => {
    simularApi((url) => (url === "/api/churn" ? json({
      ...CHURN, registros: [registro("Delta", "2026-07-01", { boleto_valor: 0, meses_casa: 40 }), ...CHURN.registros],
    }) : undefined));
    render(<TelaChurn hoje={HOJE} />);
    const linha = (await screen.findByRole("cell", { name: cliente("Delta") })).closest("tr")!;
    expect(within(linha).getByText(/R\$\s0,00/)).toBeInTheDocument();
    expect(within(kpi("Tempo médio de casa")).getByText("Mais antigo: Delta · 40 meses")).toBeInTheDocument();
    expect(screen.queryByText("Cliente mais antigo")).not.toBeInTheDocument();
  });

  it("erro da API aparece com a mesma mensagem das telas antigas", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("<html>timeout</html>", { status: 502 }));
    render(<TelaChurn hoje={HOJE} />);
    expect(await screen.findByText("O servidor demorou para responder. Tente novamente em alguns segundos."))
      .toBeInTheDocument();
  });
});
