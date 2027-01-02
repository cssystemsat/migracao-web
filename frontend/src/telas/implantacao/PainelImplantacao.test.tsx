import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { irParaFicha } from "../../acoesApp";
import { DashboardImplantacao } from "./DashboardImplantacao";
import { FILTRO_VAZIO, gruposIniciais, memoria, type ClienteHoje, type RespostaResultados } from "./dadosPainelImplantacao";
import { avisarTarefasMudou } from "../../tarefas/api";
import { ModaisTarefas } from "../../tarefas/ModaisTarefas";
import { limparPilha } from "../../tarefas/modais";
import { acao, clienteHoje, resultados, travado } from "./exemplosPainel";

const tarefaDoCliente = { id: 50, titulo: "Cobrar retorno", descricao: "Detalhe", data_limite: "2027-01-01", cliente_id: 1, responsavel_nome: "Bruno", urgencia: "normal" };
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

let clientes: ClienteHoje[];
let result: RespostaResultados;
let porPeriodo: Record<string, RespostaResultados>;
let falha: string;
let urls: string[];
let criadas: Record<string, unknown>[];

beforeEach(() => {
  memoria.filtro = FILTRO_VAZIO;
  memoria.periodo = 90;
  memoria.grupos = gruposIniciais();
  falha = "";
  urls = [];
  criadas = [];
  limparPilha();
  document.body.dataset.usuarioId = "eu";
  document.body.dataset.usuarioPerfil = "analista";
  result = resultados();
  porPeriodo = {};
  clientes = [
    travado({ id: 1, nome: "Travada", idcentral: "77", dias: 148, trechos: [["sem_valor", 0, 107], ["travado", 108, 148]] }, 41),
    travado({ id: 2, nome: "Sem dono", implantador: "" }, null),
    clienteHoje({ id: 3, nome: "Em dia" }),
    clienteHoje({ id: 4, nome: "Sem entrada", dias: null, trechos: [] }),
  ];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    urls.push(u);
    if (u === "/api/tarefas" && init?.method === "POST") { criadas.push(JSON.parse(String(init.body))); return json({ ok: true, tarefa: {} }); }
    if (u.includes("/api/tarefas")) return json({ ok: true, tarefas: u.includes("cliente_id=1") ? [tarefaDoCliente] : [] });
    if (u.includes("/opcoes")) return json({ ok: true, usuarios: [{ id: "ana", nome: "Ana" }, { id: "eu", nome: "Eu" }] });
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
    fireEvent.click(screen.getByRole("button", { name: "Mostrar no ritmo" }));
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

  const travados = (n: number) => Array.from({ length: n }, (_, i) => travado({ id: 100 + i, nome: `Cliente ${i}` }, 90 - i));
  const nomes = () => screen.queryAllByText(/^Cliente \d+$/).map((e) => e.textContent);

  it("5 clientes no grupo: todos à mostra, sem Ver mais", async () => {
    clientes = travados(5);
    render(<DashboardImplantacao />);
    await screen.findByText("Cliente 0");
    expect(nomes()).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /^Ver mais/ })).toBeNull();
  });

  it("6 clientes: os 5 primeiros, Ver mais e Ver menos", async () => {
    clientes = travados(6);
    render(<DashboardImplantacao />);
    const mais = await screen.findByRole("button", { name: "Ver mais 1 cliente" });
    expect(nomes()).toEqual([0, 1, 2, 3, 4].map((i) => `Cliente ${i}`));
    expect(mais).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(mais);
    expect(nomes()).toHaveLength(6);
    const menos = screen.getByRole("button", { name: "Ver menos" });
    expect(menos).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(menos);
    expect(nomes()).toHaveLength(5);
  });

  it("com o card ligado aparecem todos, sem Ver mais; sem ele, volta aos 5", async () => {
    clientes = travados(7);
    render(<DashboardImplantacao />);
    await screen.findByText("Cliente 0");
    fireEvent.click(situacao(/travadas/));
    expect(nomes()).toHaveLength(7);
    expect(screen.queryByRole("button", { name: /^Ver (mais|menos)/ })).toBeNull();
    fireEvent.click(situacao(/travadas/));
    expect(nomes()).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Ver mais 2 clientes" })).toBeTruthy();
  });

  it("ocultar deixa título, quantidade e avisos, e vale ao voltar para a tela", async () => {
    const { unmount } = render(<DashboardImplantacao />);
    await screen.findByText("Travada");
    const ocultar = screen.getByRole("button", { name: "Ocultar travadas por impedimento" });
    expect(ocultar).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(ocultar);
    expect(screen.queryByText("Travada")).toBeNull();
    expect(screen.getByRole("heading", { name: "Travadas por impedimento (2)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "1 sem implantador" })).toBeTruthy();
    expect(situacao(/travadas/)).toHaveAccessibleName("2 travadas por impedimento");
    unmount();
    render(<DashboardImplantacao />);
    const mostrar = await screen.findByRole("button", { name: "Mostrar travadas por impedimento" });
    expect(mostrar).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(mostrar);
    expect(screen.getByText("Travada")).toBeTruthy();
  });

  it("card e aviso mostram o grupo oculto, sem Ocultar; tirar o filtro volta ao que estava", async () => {
    render(<DashboardImplantacao />);
    await screen.findByText("Travada");
    fireEvent.click(screen.getByRole("button", { name: "Ocultar travadas por impedimento" }));
    for (const alvo of [() => situacao(/travadas/), () => screen.getByRole("button", { name: "1 sem implantador" })]) {
      fireEvent.click(alvo());
      expect(screen.getByText("Sem dono")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^(Ocultar|Mostrar) / })).toBeNull();
      fireEvent.click(alvo());
      expect(screen.queryByText("Sem dono")).toBeNull();
      expect(screen.getByRole("button", { name: "Mostrar travadas por impedimento" })).toBeTruthy();
    }
  });

  it("sem clientes", async () => {
    clientes = [];
    render(<DashboardImplantacao />);
    expect(await screen.findByText("Nenhum cliente em implantação hoje.")).toBeTruthy();
  });
});

describe("Próxima ação", () => {
  const tarefa = { id: 50, titulo: "Cobrar retorno", responsavel: "Bruno", prazo: "2027-01-01" };
  const abrir = () => render(<><DashboardImplantacao /><ModaisTarefas /></>);

  it("com tarefa: o que, quem e prazo em vermelho se venceu; clicar abre a tarefa", async () => {
    clientes = [travado({ id: 1, proxima_acao: acao({ tarefa, texto: "Texto antigo" }) })];
    abrir();
    expect(await screen.findByText("Bruno · venceu ontem")).toHaveClass("dimp-tarefa-vencida");
    expect(screen.queryByText("Texto antigo")).toBeNull();
    fireEvent.click(screen.getByTitle("Abrir a tarefa: Cobrar retorno"));
    expect(await within(await screen.findByRole("dialog")).findByText("Detalhe")).toBeTruthy();
    expect(urls).toContain("/api/tarefas?cliente_id=1");
  });

  it("com texto: Criar tarefa abre o formulário preenchido e cria ligada ao impedimento", async () => {
    clientes = [travado({ id: 1, nome: "Rota Livre", proxima_acao: acao({ texto: "Cobrar previsão" }) })];
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Criar tarefa para Rota Livre" }));
    const modal = await screen.findByRole("dialog", { name: "Próxima ação de Rota Livre" });
    expect(within(modal).getByText("Ligada a: Dependência do suporte")).toBeTruthy();
    expect(within(modal).getByText(/Quem acessa o Dashboard de Implantação ou a Ficha do cliente vê esta tarefa/)).toBeTruthy();
    expect(within(modal).getByLabelText("Título")).toHaveValue("Cobrar previsão");
    await vi.waitFor(() => expect(within(modal).getByLabelText("Responsável")).toHaveValue("ana"));
    const antes = chamadas("/hoje");
    fireEvent.click(within(modal).getByRole("button", { name: "Criar tarefa" }));
    await vi.waitFor(() => expect(criadas).toHaveLength(1));
    expect(criadas[0]).toMatchObject({ titulo: "Cobrar previsão", cliente_id: 1, responsavel_id: "ana", publica: false,
      proxima_acao: true, impedimento_id: 7, objetivo_id: null });
    await vi.waitFor(() => expect(chamadas("/hoje")).toBe(antes + 1));
  });

  it("sem nada e sem implantador: Definir próxima ação pede o responsável", async () => {
    clientes = [travado({ id: 1, implantador: "", implantador_id: null })];
    abrir();
    expect(await screen.findByText("1 de 1 cliente precisa de ação, 1 sem próxima ação definida")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Definir próxima ação/ }));
    const modal = await screen.findByRole("dialog");
    await within(modal).findByRole("option", { name: "Ana" });
    expect(within(modal).getByLabelText("Responsável")).toHaveValue("");
    fireEvent.change(within(modal).getByLabelText("Título"), { target: { value: "Ligar" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Criar tarefa" }));
    expect(await within(modal).findByText("Escolha o responsável.")).toBeTruthy();
    expect(criadas).toEqual([]);
  });

  it("no ritmo não mostra, visualização não cria, e o resumo segue o implantador", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    clientes = [travado({ id: 1 }), travado({ id: 2, implantador: "", proxima_acao: acao({ texto: "Ligar" }) }), clienteHoje({ id: 3, nome: "Em dia" })];
    abrir();
    expect(await screen.findByText("2 de 3 clientes precisam de ação, 1 sem próxima ação definida")).toBeTruthy();
    expect(screen.getByText("Não definida")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar no ritmo" }));
    expect(screen.getByText("Em dia")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Criar tarefa|Definir próxima ação/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Implantador"), { target: { value: "__sem__" } });
    expect(screen.getByText("1 de 1 cliente precisa de ação, 0 sem próxima ação definida")).toBeTruthy();
  });

  it("tarefa mudou: atualiza sem esvaziar a tela, e falha mantém o que havia", async () => {
    clientes = [travado({ id: 1, nome: "Acme", proxima_acao: acao({ tarefa }) })];
    abrir();
    await screen.findByText("Cobrar retorno");
    clientes = [travado({ id: 1, nome: "Acme" })];
    avisarTarefasMudou();
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(await screen.findByRole("button", { name: /^Definir próxima ação/ })).toBeTruthy();
    falha = "/hoje";
    const antes = chamadas("/hoje");
    avisarTarefasMudou();
    await vi.waitFor(() => expect(chamadas("/hoje")).toBe(antes + 1));
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.queryByText(/Não foi possível/)).toBeNull();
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
    expect(await screen.findByRole("status")).toHaveTextContent("fev de 2026: 20 dias, 0 de 1 cliente na meta");
    fireEvent.keyDown(grafico, { key: "ArrowRight" });
    await vi.waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("mar de 2026: 19 dias, 2 de 3 clientes na meta"));
  });

  it("ranking: ordem, 6 com Ver todos e a lista do objetivo", async () => {
    result = resultados({ ranking_objetivos: Array.from({ length: 7 }, (_, i) => (
      { nome: `Obj ${i}`, usados: 10 - i, concluidos: 1, pct_conclusao: 10, atrasados: 0, tempo_medio_dias: i + 1 })) });
    render(<DashboardImplantacao />);
    const nomes = () => within(screen.getByRole("region", { name: "Ranking de objetivos" })).getAllByText(/^Obj \d$/).map((e) => e.textContent);
    await screen.findByText("Obj 0");
    expect(nomes()).toEqual(["Obj 0", "Obj 1", "Obj 2", "Obj 3", "Obj 4", "Obj 5"]);
    fireEvent.click(screen.getByRole("button", { name: "Mais demorados" }));
    expect(nomes()[0]).toBe("Obj 6");
    fireEvent.click(screen.getByRole("button", { name: "Ver todos (7)" }));
    expect(nomes()).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Menos concluídos" })); // trocar a ordem mantém aberta
    expect(nomes()).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Ver menos" }));
    expect(nomes()).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Ver todos (7)" }));
    fireEvent.click(screen.getByTitle("Ver clientes com o objetivo Obj 6"));
    const dialogo = await screen.findByRole("dialog", { name: 'Clientes com o objetivo "Obj 6" (todos os períodos)' });
    expect(await within(dialogo).findByText("Atrasado")).toBeTruthy();
  });

  it("o que mais trava: total por responsável filtra as causas", async () => {
    result = resultados({ dias_por_responsavel: { cliente: 88, systemsat: 40, terceiro: 0 }, causas_impedimento: [
      ...resultados().causas_impedimento, { causa: "Suporte", responsabilidade: "systemsat", dias_parados: 40, clientes: 2 }] });
    render(<DashboardImplantacao />);
    const grupo = within(await screen.findByRole("group", { name: "Filtrar por responsável" }));
    expect(grupo.queryByRole("button", { name: /Terceiro/ })).toBeNull(); // zerado não filtra
    const systemsat = () => grupo.getByRole("button", { name: "40 dias Systemsat" });
    fireEvent.click(systemsat());
    expect(systemsat()).toHaveAttribute("aria-pressed", "true");
    expect(systemsat().closest("article")).toHaveClass("dash-indicador-selecionado", "dash-indicador-info");
    expect(screen.getByText("Suporte")).toBeTruthy();
    expect(screen.queryByText("Equipamento")).toBeNull();
    fireEvent.click(systemsat());
    expect(screen.getByText("Equipamento")).toBeTruthy();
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
