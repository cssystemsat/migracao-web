import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { irParaFicha } from "../../acoesApp";
import { DashboardImplantacao } from "./DashboardImplantacao";
import { FILTRO_VAZIO, memoria, type ClienteHoje, type RespostaResultados } from "./dadosPainelImplantacao";
import { clienteHoje, resultados, travado } from "./exemplosPainel";

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

let clientes: ClienteHoje[];
let result: RespostaResultados;
let porPeriodo: Record<string, RespostaResultados>;
let falha: string;
let urls: string[];

beforeEach(() => {
  memoria.filtro = FILTRO_VAZIO;
  memoria.periodo = 90;
  falha = "";
  urls = [];
  result = resultados();
  porPeriodo = {};
  clientes = [
    travado({ id: 1, nome: "Travada", idcentral: "77", dias: 148, trechos: [["sem_valor", 0, 107], ["travado", 108, 148]] }, 41),
    travado({ id: 2, nome: "Sem dono", implantador: "" }, null),
    clienteHoje({ id: 3, nome: "Em dia" }),
    clienteHoje({ id: 4, nome: "Sem entrada", dias: null, trechos: [] }),
  ];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const u = String(url);
    urls.push(u);
    if (falha && u.includes(falha)) return json({ ok: false, error: "caiu" }, 500);
    if (u.endsWith("/hoje")) return json({ ok: true, data: "2027-01-02", meta_dias: 14, total: clientes.length, clientes });
    if (u.includes("/resultados")) return json({ ok: true, ...(porPeriodo[u.split("dias=")[1]] ?? result) });
    if (u.includes("/objetivo-clientes")) return json({ ok: true, clientes: [{ idcentral: "10", cliente_nome: "Acme", atrasado: true }] });
    return json({ ok: true, impedimentos: [{ idcentral: "10", cliente_nome: "Acme", status: "resolvido" }] });
  });
});

const cardClientes = () => screen.getByRole("region", { name: "Clientes em implantação hoje" });
const cardTtfv = () => screen.getByRole("region", { name: "TTFV, tempo até o primeiro valor" });
const chamadas = (trecho: string) => urls.filter((u) => u.includes(trecho)).length;
const comValor = (v: Partial<RespostaResultados["primeiro_valor"]>) =>
  resultados({ primeiro_valor: { ...resultados().primeiro_valor, ...v } });
const situacao = (nome: RegExp) => within(screen.getByRole("group", { name: "Filtrar por situação" })).getByRole("button", { name: nome });

describe("Cards do topo", () => {
  it("dentro da meta: total, movimento, TTFV e fundo de sucesso", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("Dentro da meta de 14");
    await vi.waitFor(() => expect(cardClientes()).toHaveTextContent("hoje49 entraram e 7 concluíram nos últimos 90 dias"));
    expect(cardTtfv()).toHaveTextContent("Últimos 90 dias11 diasDentro da meta de 1410 de 13 clientes na meta");
    expect(cardTtfv()).toHaveClass("dash-indicador-fundo", "dash-indicador-sucesso");
    expect(cardTtfv().querySelector<HTMLElement>(".dash-indicador-barra span > span")!.style.width).toMatch(/^76\.9/);
  });

  it("acima da meta: fundo de atenção", async () => {
    result = comValor({ media_dias: 23 });
    render(<DashboardImplantacao />);
    expect(await screen.findByText("9 dias acima da meta de 14")).toBeTruthy();
    expect(cardTtfv()).toHaveClass("dash-indicador-fundo", "dash-indicador-atencao");
  });

  it("sem dados: fundo neutro, sem barra", async () => {
    result = comValor({ media_dias: null, amostra: 0, clientes_na_meta: 0 });
    render(<DashboardImplantacao />);
    expect(await screen.findByText("Nenhum cliente chegou ao primeiro valor no período")).toBeTruthy();
    expect(cardTtfv()).not.toHaveClass("dash-indicador-fundo");
    expect(cardTtfv().querySelector(".dash-indicador-barra")).toBeNull();
  });

  it("não mudam com o implantador nem com o período, que muda só a parte de baixo", async () => {
    porPeriodo["365"] = comValor({ media_dias: 33 });
    porPeriodo["365"].implantacoes = { iniciadas: 50, concluidas: 40, tempo_medio_dias: 60, ajuste_em_massa: 0 };
    render(<DashboardImplantacao />);
    await screen.findByText("Travada");
    await screen.findByText("Dentro da meta de 14");
    const antes = [cardClientes().textContent, cardTtfv().textContent];
    fireEvent.change(screen.getByLabelText("Implantador"), { target: { value: "__sem__" } });
    expect(situacao(/travadas/)).toHaveAccessibleName("1 travadas por impedimento");
    fireEvent.click(screen.getByRole("button", { name: "12 meses" }));
    const baixo = screen.getByRole("region", { name: "Resultados" });
    expect(await within(baixo).findByText("33 dias")).toBeTruthy();
    expect([cardClientes().textContent, cardTtfv().textContent]).toEqual(antes);
  });

  it("com 90 dias há uma chamada só, e voltar para 90 não busca de novo", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("Dentro da meta de 14");
    expect(chamadas("/resultados")).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "30 dias" }));
    await vi.waitFor(() => expect(chamadas("dias=30")).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "90 dias" }));
    expect(chamadas("dias=90")).toBe(1);
  });
});

describe("Onde agir primeiro", () => {
  it("total, situações, linha e Ficha; no ritmo recolhido com o aviso à vista", async () => {
    render(<DashboardImplantacao />);
    expect(await screen.findByRole("group", { name: "Filtrar por situação" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Onde agir primeiro" })).toBeTruthy();
    expect(situacao(/travadas/)).toHaveAccessibleName("2 travadas por impedimento");
    expect(screen.getByRole("img", { name: "148 dias em implantação. Dependência do suporte, Systemsat, parado há 41 dias" })).toBeTruthy();
    expect(screen.getByText("Systemsat, sem data de início")).toBeTruthy();
    expect(screen.queryByText("Em dia")).toBeNull();
    expect(screen.getByRole("button", { name: "1 sem data de entrada" })).toBeTruthy();
    fireEvent.click(screen.getByText("Travada"));
    expect(irParaFicha).toHaveBeenCalledWith("77");
  });

  it("aviso do no ritmo abre o grupo só com quem corrigir, e sai ao clicar de novo", async () => {
    render(<DashboardImplantacao />);
    fireEvent.click(await screen.findByRole("button", { name: "1 sem data de entrada" }));
    expect(screen.getByText("Sem entrada")).toBeTruthy();
    expect(screen.getByText("Sem data de entrada")).toBeTruthy();
    expect(screen.queryByText("Em dia")).toBeNull();
    expect(screen.queryByText("Travada")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "1 sem data de entrada" }));
    expect(screen.getByText("Travada")).toBeTruthy();
    expect(screen.queryByText("Sem entrada")).toBeNull();
  });

  it("clicar na situação filtra e clicar de novo limpa; Mostrar abre o no ritmo", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("Travada");
    fireEvent.click(situacao(/no ritmo/));
    expect(screen.getByText("Em dia")).toBeTruthy();
    expect(screen.queryByText("Travada")).toBeNull();
    fireEvent.click(situacao(/no ritmo/));
    expect(screen.getByText("Travada")).toBeTruthy();
    expect(screen.queryByText("Em dia")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(screen.getByText("Em dia")).toBeTruthy();
  });

  it("implantador muda os números; situação vazia oferece limpar", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("Travada");
    fireEvent.click(situacao(/no ritmo/));
    fireEvent.change(screen.getByLabelText("Implantador"), { target: { value: "__sem__" } });
    expect(situacao(/travadas/)).toHaveAccessibleName("1 travadas por impedimento");
    expect(situacao(/no ritmo/)).toHaveAttribute("aria-pressed", "true"); // zerou, mas dá para desfazer
    expect(screen.getByText("Nenhum cliente com este filtro.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(situacao(/travadas/)).toHaveAccessibleName("2 travadas por impedimento");
  });

  it("10 por grupo, com Mostrar mais", async () => {
    clientes = Array.from({ length: 23 }, (_, i) => travado({ id: i, nome: `Cliente ${i}` }, i));
    render(<DashboardImplantacao />);
    const linhas = () => screen.getAllByTitle(/^Abrir a ficha/).length;
    fireEvent.click(await screen.findByRole("button", { name: "Mostrar mais 10 de 13" }));
    expect(linhas()).toBe(20);
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais 3" }));
    expect(linhas()).toBe(23);
  });

  it("sem clientes", async () => {
    clientes = [];
    render(<DashboardImplantacao />);
    expect(await screen.findByText("Nenhum cliente em implantação hoje.")).toBeTruthy();
  });
});

describe("Resultados", () => {
  it("90 dias por padrão; trocar busca de novo só os resultados", async () => {
    render(<DashboardImplantacao />);
    expect(await screen.findByText("Dentro da meta de 14")).toBeTruthy();
    expect(screen.getByText("10 de 13 clientes na meta")).toBeTruthy();
    expect(screen.queryByText(/sem data real/)).toBeNull();
    result = resultados({ implantacoes: { iniciadas: 9, concluidas: 7, tempo_medio_dias: null, ajuste_em_massa: 84 } });
    fireEvent.click(screen.getByRole("button", { name: "12 meses" }));
    expect(await screen.findByText("84 implantações sem data real ficaram fora")).toBeTruthy();
    expect(urls.filter((u) => u.includes("/resultados"))).toEqual([
      "/api/dashboard-implantacao/resultados?dias=90", "/api/dashboard-implantacao/resultados?dias=365"]);
    expect(urls.filter((u) => u.endsWith("/hoje"))).toHaveLength(1);
  });

  it("mês null interrompe a linha: sem ponto nem zero, e o leitor de tela ouve sem clientes", async () => {
    const { container } = render(<DashboardImplantacao />);
    await screen.findByText("jun de 2026: sem clientes");
    await vi.waitFor(() => expect(container.querySelectorAll(".recharts-line-dots circle")).toHaveLength(11));
    expect(container.querySelectorAll(".recharts-reference-area path")).toHaveLength(1); // faixa do período
    const caminho = container.querySelector(".recharts-line-curve")!.getAttribute("d")!;
    expect(caminho.match(/M/g)).toHaveLength(2);
  });

  it("setas do teclado mostram os clientes de cada mês", async () => {
    const { container } = render(<DashboardImplantacao />);
    await screen.findByText("jun de 2026: sem clientes");
    const grafico = container.querySelector<SVGElement>("svg.recharts-surface[tabindex]")!;
    fireEvent.focus(grafico);
    expect(await screen.findByRole("status")).toHaveTextContent("fev de 2026: 20 dias, 1 cliente");
    fireEvent.keyDown(grafico, { key: "ArrowRight" });
    await vi.waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("mar de 2026: 19 dias, 3 clientes"));
  });

  it("ranking: ordem, 5 com Ver todos e a lista do objetivo", async () => {
    result = resultados({ ranking_objetivos: Array.from({ length: 7 }, (_, i) => (
      { nome: `Obj ${i}`, usados: 10 - i, concluidos: 1, pct_conclusao: 10, atrasados: 0, tempo_medio_dias: i + 1 })) });
    render(<DashboardImplantacao />);
    const nomes = () => within(screen.getByRole("region", { name: "Ranking de objetivos" })).getAllByText(/^Obj \d$/).map((e) => e.textContent);
    await screen.findByText("Obj 0");
    expect(nomes()).toEqual(["Obj 0", "Obj 1", "Obj 2", "Obj 3", "Obj 4"]);
    fireEvent.click(screen.getByRole("button", { name: "Mais demorados" }));
    expect(nomes()[0]).toBe("Obj 6");
    fireEvent.click(screen.getByRole("button", { name: "Ver todos (7)" }));
    expect(nomes()).toHaveLength(7);
    fireEvent.click(screen.getByTitle("Ver clientes com o objetivo Obj 6"));
    const dialogo = await screen.findByRole("dialog", { name: 'Clientes com o objetivo "Obj 6" (todos os períodos)' });
    expect(await within(dialogo).findByText("Atrasado")).toBeTruthy();
  });

  it("causa abre os impedimentos com status, dizendo que é de todos os períodos", async () => {
    render(<DashboardImplantacao />);
    fireEvent.click(await screen.findByTitle("Ver impedimentos: Equipamento (Cliente)"));
    const dialogo = await screen.findByRole("dialog", { name: "Equipamento (Cliente): todos os períodos, com os resolvidos" });
    expect(await within(dialogo).findByText("Resolvido")).toBeTruthy();
    expect(urls).toContain("/api/dashboard-implantacao/impedimentos?responsabilidade=cliente&categoria=Equipamento");
  });

  it("vazio em cada bloco", async () => {
    const serie = result.primeiro_valor.serie.map((m) => ({ ...m, media_dias: null, clientes: 0 }));
    result = resultados({ ranking_objetivos: [], causas_impedimento: [],
      primeiro_valor: { meta_dias: 14, media_dias: null, clientes_na_meta: 0, amostra: 0, serie } });
    render(<DashboardImplantacao />);
    expect(await screen.findByText("Nenhum primeiro valor nos últimos 12 meses.")).toBeTruthy();
    expect(screen.getByText("Nenhum dia parado no período.")).toBeTruthy();
  });
});

describe("falha de uma rota não derruba a outra", () => {
  it("hoje falha: TTFV e resultados aparecem, e tentar de novo recupera", async () => {
    falha = "/hoje";
    render(<DashboardImplantacao />);
    expect(await screen.findByText(/Não foi possível carregar os clientes em implantação: caiu/)).toBeTruthy();
    expect(await screen.findByText("Dentro da meta de 14")).toBeTruthy();
    expect(cardClientes()).toHaveTextContent("–Não foi possível carregar o total.9 entraram e 7 concluíram");
    falha = "";
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Travada")).toBeTruthy();
    expect(cardClientes()).toHaveTextContent("hoje4");
  });

  it("resultados falham: o card de clientes continua com o total, e recarregar recupera os dois", async () => {
    falha = "/resultados";
    render(<DashboardImplantacao />);
    expect(await screen.findByText("Travada")).toBeTruthy();
    expect(await screen.findByText(/Não foi possível carregar os resultados: caiu/)).toBeTruthy();
    expect(cardClientes()).toHaveTextContent("hoje4Entradas e conclusões indisponíveis agora");
    expect(cardTtfv()).not.toHaveClass("dash-indicador-fundo");
    falha = "";
    fireEvent.click(screen.getByRole("button", { name: "Recarregar TTFV" }));
    expect(await screen.findByText("Dentro da meta de 14")).toBeTruthy();
    expect(screen.queryByText(/Não foi possível/)).toBeNull();
  });

  it("só o período escolhido falha: os cards ficam", async () => {
    falha = "dias=30";
    render(<DashboardImplantacao />);
    await screen.findByText("Dentro da meta de 14");
    fireEvent.click(screen.getByRole("button", { name: "30 dias" }));
    expect(await screen.findByText(/Não foi possível carregar os resultados: caiu/)).toBeTruthy();
    expect(cardTtfv()).toHaveTextContent("11 dias");
  });
});
