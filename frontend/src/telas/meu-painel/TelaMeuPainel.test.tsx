import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EVENTO_TAREFAS_MUDOU } from "../../tarefas/api";
import { limparPilha } from "../../tarefas/modais";
import { ModaisTarefas } from "../../tarefas/ModaisTarefas";
import { tarefaFalsa } from "../../testes/tarefa";
import type { ItemContato } from "../contatos/dados";
import {
  colunaContato, colunaUrs, dataPorExtenso, rankingUrgencia, saudacao, textoUrgencia, selos, type Carteira, type Contadores,
  type LinhaCarteira,
} from "./dados";
import { TelaMeuPainel } from "./TelaMeuPainel";

// 08/12/2026 (terça) 09:30 em São Paulo = 12:30 UTC.
const MANHA = new Date(Date.UTC(2026, 11, 8, 12, 30));
const HOJE = "2026-12-08";

function json(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
}

function contato(dias: number | null, prazo = 15, extra: Partial<ItemContato> = {}): ItemContato {
  return {
    cliente_id: 0, idcentral: "", cliente: "", csm: "Ana", implantador: "", responsaveis: ["Ana"], grupo: "onboarding",
    ultimo_contato: dias === null ? null : "2026-12-01", ultimo_por: "Ana", ultima_nota: "", ultima_origem: "manual",
    dias, prazo, status: "verde", em_dia: dias !== null && dias <= prazo, adiamento: null, ...extra,
  };
}

const SEM_TAREFA = { abertas: 0, atrasadas: 0, atraso_dias: 0, vencem_hoje: 0, proxima: null };
let id = 1;
// atencao padrão: true (a regra é do backend; aqui só o que a tela faz com ela).
function linha(cliente: string, extra: Partial<LinhaCarteira> = {}): LinhaCarteira {
  const n = id++;
  return {
    cliente_id: n, cliente, idcentral: String(n * 10), grupo: "onboarding", papeis: ["csm"], cancelado: false,
    tarefas: SEM_TAREFA, flag: null, contato: contato(3), contato_vencido: false, churn_pendente: "", urs_pct: null,
    health: null, urgencia: 0, atencao: true, ...extra,
  };
}

const CONTADORES: Contadores = {
  tarefas_hoje: 0, tarefas_atrasadas: 0, flags: 0, sem_contato: 0, pendencias: 0,
  contato_em_dia_pct: 80, health_medio: { score: 72, cor: "ambar" }, health_vermelho: 0, queda_urs: 0,
};

function carteira(clientes: LinhaCarteira[], extra: Partial<Carteira> = {}): Carteira {
  return { clientes, hoje: HOJE, primeiro_nome: "Ana", contadores: CONTADORES, ...extra };
}

function simular(c: Carteira, tarefas = [] as ReturnType<typeof tarefaFalsa>[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    if (url === "/api/meu-painel/carteira") return json({ ok: true, ...c });
    if (url === "/api/tarefas?apenas_minhas=1") return json({ ok: true, tarefas });
    if (url.startsWith("/api/tarefas/") && init?.method === "PUT") return json({ ok: true, tarefa: tarefas[0] });
    return json({ ok: false });
  });
}

const nomesNaTabela = () => screen.getAllByRole("row").slice(1).map((tr) => tr.querySelector(".carteira-nome")?.textContent);

describe("dados do Meu painel", () => {
  it("saudação pela hora de São Paulo e data por extenso", () => {
    expect(saudacao(MANHA)).toBe("Bom dia");
    expect(saudacao(new Date(Date.UTC(2026, 11, 9, 2)))).toBe("Boa noite");
    expect(dataPorExtenso(MANHA)).toBe("Terça-feira, 8 de dezembro");
  });

  it("selos só de exceções (contato não é selo); flag pela gravidade", () => {
    const l = linha("Alfa", {
      tarefas: { abertas: 3, atrasadas: 1, atraso_dias: 4, vencem_hoje: 1, proxima: HOJE },
      flag: { id: 1, nivel: "black", dias: 12 }, contato: contato(40), contato_vencido: true, churn_pendente: "motivo e boleto",
    });
    expect(selos(l).map((s) => (s.tag ? [s.tag.texto, s.tag.tom] : [s.texto, s.gravidade]))).toEqual([
      ["tarefa atrasada 4d", "vermelho"], ["tarefa hoje", "amarelo"], ["Black Flag · 12d", "critico"], ["churn sem motivo/boleto", "amarelo"],
    ]);
    expect(selos(linha("B", { flag: { id: 2, nivel: "yellow", dias: 1 } }))[0].tag?.tom).toBe("atencao");
  });

  it("cores das colunas Último contato e URs 30d", () => {
    expect(colunaContato(contato(20, 15))).toEqual({ texto: "há 20d", tom: "vermelho" });
    expect(colunaContato(contato(13, 15))).toEqual({ texto: "há 13d", tom: "ambar" });
    expect(colunaContato(contato(5, 15))).toEqual({ texto: "há 5d", tom: "neutro" });
    expect(colunaContato(contato(null))).toEqual({ texto: "nunca", tom: "ambar" });
    expect(colunaContato(contato(30, 15, { adiamento: { id: 1, ate: "2026-12-20", motivo: "x", usuario_nome: "", criado_em: null } })))
      .toEqual({ texto: "adiado até 20/12", tom: "cinza" });
    expect(colunaUrs(-25)).toEqual({ texto: "−25%", tom: "vermelho" });
    expect(colunaUrs(-7.5)).toEqual({ texto: "−7,5%", tom: "ambar" });
    expect(colunaUrs(3)).toEqual({ texto: "+3%", tom: "verde" });
    expect(colunaUrs(null)).toEqual({ texto: "sem medição", tom: "cinza" });
  });

  it("ranking de urgência: maior nota primeiro, empate pelo tempo, nota 0 também tem posição", () => {
    const a = linha("A", { urgencia: 30, contato: contato(20), contato_vencido: true });
    const b = linha("B", { urgencia: 60, contato: contato(16), contato_vencido: true });
    const nunca = linha("Nunca", { urgencia: 30, contato: contato(null), contato_vencido: true });
    const zero = linha("Zero", { urgencia: 0, atencao: false });
    const r = rankingUrgencia([zero, a, b, nunca]);
    // Empate A x Nunca (30): nunca contatado vem antes.
    expect([b, nunca, a, zero].map((l) => r.get(l.cliente_id) ?? "—")).toEqual([1, 2, 3, 4]);
  });

  it("tooltip da urgência: nota, fatores e aviso da Black Flag", () => {
    const l = linha("A", { urgencia: 45, urgencia_fatores: [{ texto: "tarefa atrasada", pontos: 20 }, { texto: "Black Flag", pontos: 25 }],
      flag: { id: 1, nivel: "black", dias: 3 } });
    expect(textoUrgencia(l)).toBe("Nota 45: tarefa atrasada +20 · Black Flag +25 (Black Flag: pesa só a flag)");
  });
});

describe("TelaMeuPainel", () => {
  // A maioria dos testes é da Carteira; o padrão (Semana) tem teste próprio.
  beforeEach(() => { localStorage.clear(); localStorage.setItem("meuPainel.aba", "carteira"); document.body.dataset.usuarioId = "u1"; });
  afterEach(() => act(() => limparPilha()));

  it("sem escolha salva abre na Semana, que é a primeira aba", async () => {
    localStorage.clear();
    simular(carteira([linha("Alfa")]));
    render(<TelaMeuPainel agora={MANHA} />);
    const abas = await screen.findAllByRole("tab");
    expect(abas.map((t) => t.textContent)).toEqual(["Semana", "Carteira"]);
    expect(abas[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: /^Hoje/ })).toBeInTheDocument();
  });

  it("padrão: Minha carteira numa tabela só, na ordem de urgência, com posição fixa", async () => {
    simular(carteira([
      linha("Alfa", { urgencia: 45, tarefas: { ...SEM_TAREFA, abertas: 2, atrasadas: 1, atraso_dias: 3 },
        urs_pct: -7.5, health: { score: 32, cor: "vermelho" }, contato: contato(20), contato_vencido: true }),
      linha("Beta", { atencao: false, health: { score: 90, cor: "verde" } }),
      linha("Gama", { urgencia: 60, health: { score: 50, cor: "ambar" } }),
    ]));
    render(<TelaMeuPainel agora={MANHA} />);
    expect(await screen.findByText("Bom dia, Ana")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Minha carteira · 3" })).toBeInTheDocument();
    const cab = screen.getAllByRole("columnheader").map((th) => th.textContent?.replace(/[▲▼↕]/g, "").trim());
    expect(cab).toEqual(["Detalhes", "Urgência", "Cliente", "Último contato", "Health", "URs 30d", "Atenção"]);
    expect(nomesNaTabela()).toEqual(["Gama", "Alfa", "Beta"]);
    const alfa = screen.getByRole("button", { name: "Alfa" }).closest("tr")!;
    expect(within(alfa).getByText("2º")).toBeInTheDocument();
    expect(within(alfa).getByText("Onboarding · CSM")).toBeInTheDocument();
    expect(within(alfa).getByText("há 20d")).toHaveClass("tom-vermelho");
    expect(within(alfa).getByText("32")).toHaveClass("cor-vermelho");
    expect(within(alfa).getByText("−7,5%")).toHaveClass("tom-ambar");
    expect(within(alfa).getByText("tarefa atrasada 3d")).toHaveClass("selo-vermelho");
    const beta = screen.getByRole("button", { name: "Beta" }).closest("tr")!;
    expect(beta).toHaveClass("carteira-sem-excecao");
    expect(within(beta).getByText("3º").closest("td")).toHaveClass("carteira-col-urgencia");
    // Sem switch, sem "Ver carteira completa"
    expect(screen.queryByRole("button", { name: "Tempo" })).toBeNull();
    expect(screen.queryByText(/Ver carteira completa/)).toBeNull();
    // Ordenar por Health não muda a posição de urgência.
    fireEvent.click(screen.getByTitle("Ordenar por health"));
    expect(nomesNaTabela()).toEqual(["Alfa", "Gama", "Beta"]);
    expect(within(screen.getByRole("button", { name: "Alfa" }).closest("tr")!).getByText("2º")).toBeInTheDocument();
    expect(localStorage.getItem("meuPainel.ordem")).toBe("health-asc");
  });

  it("paginação: 10 por padrão, troca de tamanho guardada, filtro volta para a página 1", async () => {
    simular(carteira([
      ...Array.from({ length: 23 }, (_, n) => linha(`Cliente ${String(n).padStart(2, "0")}`, { urgencia: 100 - n })),
      linha("Com flag", { urgencia: 1, flag: { id: 3, nivel: "red", dias: 1 } }),
    ], { contadores: { ...CONTADORES, flags: 1 } }));
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByRole("button", { name: "Cliente 00" });
    expect(nomesNaTabela()).toHaveLength(10);
    expect(screen.getByText("1–10 de 24 clientes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página 3" }));
    expect(screen.getByText("21–24 de 24 clientes")).toBeInTheDocument();
    expect(nomesNaTabela()).toContain("Com flag");
    // Filtro vale para a carteira inteira e volta para a página 1.
    fireEvent.click(within(screen.getByRole("group", { name: "Resumo" })).getByRole("button", { name: "Flags abertas: 1" }));
    expect(nomesNaTabela()).toEqual(["Com flag"]);
    expect(screen.getByText("1–1 de 1 clientes")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "Resumo" })).getByRole("button", { name: "Flags abertas: 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(screen.getByText("11–20 de 24 clientes")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "cliente" } });
    expect(screen.getByText("1–10 de 23 clientes")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "Itens por página" })).getByRole("button", { name: "40" }));
    expect(nomesNaTabela()).toHaveLength(23);
    expect(localStorage.getItem("meuPainel.porPagina")).toBe("40");
  });

  it("faixa de indicadores filtra a tabela; clicar de novo limpa; busca ignora acento", async () => {
    simular(carteira([
      linha("São João", { flag: { id: 9, nivel: "red", dias: 2 }, urgencia: 25 }),
      linha("Outro", { churn_pendente: "motivo", urgencia: 10 }),
    ], { contadores: { ...CONTADORES, flags: 1, pendencias: 1, tarefas_hoje: 3, tarefas_atrasadas: 1 } }));
    render(<TelaMeuPainel agora={MANHA} />);
    const faixa = await screen.findByRole("group", { name: "Resumo" });
    expect(within(faixa).getByRole("button", { name: "Tarefas hoje: 3, 1 atrasada" })).toBeInTheDocument();
    expect(within(faixa).getByRole("button", { name: "Contato em dia: 80%" })).toBeInTheDocument();
    expect(within(faixa).getByRole("button", { name: "Health médio: 72" })).toBeInTheDocument();
    const flags = within(faixa).getByRole("button", { name: "Flags abertas: 1" });
    fireEvent.click(flags);
    expect(flags).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Outro" })).toBeNull();
    fireEvent.click(flags);
    expect(screen.getByRole("button", { name: "Outro" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "sao joao" } });
    expect(screen.queryByRole("button", { name: "Outro" })).toBeNull();
  });

  it("ordem salva pelo switch antigo ('tempo') vira ordenar por Último contato", async () => {
    localStorage.setItem("meuPainel.ordem", "tempo");
    simular(carteira([
      linha("Urgente", { urgencia: 70, contato: contato(16), contato_vencido: true }),
      linha("Antigo", { urgencia: 30, contato: contato(40), contato_vencido: true }),
    ]));
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByRole("button", { name: "Urgente" });
    expect(nomesNaTabela()).toEqual(["Antigo", "Urgente"]);
    fireEvent.click(screen.getByTitle("Ordenar por urgência"));
    expect(nomesNaTabela()).toEqual(["Urgente", "Antigo"]);
  });
  it("clicar na linha expande: minhas tarefas do cliente e menu de prazo", async () => {
    const l = linha("Alfa", { tarefas: { ...SEM_TAREFA, abertas: 1, vencem_hoje: 1, proxima: HOJE } });
    const t = tarefaFalsa({ id: 7, titulo: "Enviar proposta", cliente_id: l.cliente_id, data_limite: HOJE });
    const fetch = simular(carteira([l]), [t, tarefaFalsa({ id: 8, titulo: "De outro cliente", cliente_id: 999 })]);
    render(<TelaMeuPainel agora={MANHA} />);
    fireEvent.click((await screen.findByText("Onboarding · CSM")).closest("tr")!);
    expect(await screen.findByText("Enviar proposta")).toBeInTheDocument();
    expect(screen.queryByText("De outro cliente")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mudar prazo: Enviar proposta" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Amanhã" }));
    await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]) === "/api/tarefas/7")).toBe(true));
    const corpo = fetch.mock.calls.find((c) => String(c[0]) === "/api/tarefas/7")?.[1]?.body;
    expect(JSON.parse(String(corpo))).toMatchObject({ data_limite: "2026-12-09" });
    expect(JSON.parse(String(corpo))).not.toHaveProperty("publica");
  });

  it("+ Tarefa abre o modal Nova tarefa com o cliente fixo, sem formulário na linha nem expandir", async () => {
    simular(carteira([linha("Alfa")]));
    render(<><TelaMeuPainel agora={MANHA} /><ModaisTarefas /></>);
    fireEvent.click(await screen.findByRole("button", { name: "Nova tarefa para Alfa" }));
    const modal = await screen.findByRole("dialog");
    expect(within(modal).getByText("Nova tarefa")).toBeInTheDocument();
    expect(within(modal).getByText("Alfa")).toHaveClass("tarefa-form-tag");
    expect(screen.queryByRole("form", { name: "Nova tarefa para Alfa" })).toBeNull();
    expect(screen.queryByText("Nenhuma tarefa aberta sua neste cliente.")).toBeNull();
    limparPilha();
  });

  it("switch Carteira | Semana fica guardado; a faixa e o + Nova tarefa ficam nas duas abas", async () => {
    simular(carteira([linha("Alfa")]), [tarefaFalsa({ id: 5, titulo: "Ligar", cliente_id: null, data_limite: HOJE })]);
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByRole("heading", { name: /Minha carteira/ });
    fireEvent.click(screen.getByRole("tab", { name: "Semana" }));
    expect(screen.getByRole("tab", { name: "Semana" })).toHaveAttribute("aria-selected", "true");
    expect(localStorage.getItem("meuPainel.aba")).toBe("semana");
    expect(screen.getByRole("heading", { name: /^Hoje/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Minha carteira/ })).toBeNull();
    expect(screen.getByRole("group", { name: "Resumo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nova tarefa" })).toBeInTheDocument();
    // "Outras tarefas" saiu da Carteira: tarefa sem cliente vive na Semana.
    expect(await screen.findByText("Ligar")).toBeInTheDocument();
    // Uma tarefa só na seção: sem o cabeçalho "Sem cliente / outros clientes".
    expect(screen.queryByText("Sem cliente / outros clientes")).toBeNull();
  });

  it("Tarefas hoje abre a Semana; os outros indicadores voltam para a Carteira com o filtro", async () => {
    simular(carteira([
      linha("Com flag", { flag: { id: 1, nivel: "red", dias: 1 }, urgencia: 25 }),
      linha("Sem flag", { churn_pendente: "motivo", urgencia: 10 }),
    ], { contadores: { ...CONTADORES, flags: 1, tarefas_hoje: 2 } }));
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByRole("button", { name: "Com flag" });
    fireEvent.click(screen.getByRole("button", { name: /^Tarefas hoje/ }));
    expect(screen.getByRole("tab", { name: "Semana" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: /^Hoje/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Flags abertas/ }));
    expect(screen.getByRole("tab", { name: "Carteira" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: /^Flags abertas/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Com flag" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sem flag" })).toBeNull();
  });

  it("selo de tarefa na Carteira abre a Semana com as tarefas do cliente em destaque", async () => {
    const alfa = linha("Alfa", { tarefas: { ...SEM_TAREFA, abertas: 1, vencem_hoje: 1, proxima: HOJE } });
    const beta = linha("Beta");
    simular(carteira([alfa, beta]), [
      tarefaFalsa({ id: 1, titulo: "Da Alfa", cliente_id: alfa.cliente_id, cliente_nome: "Alfa", idcentral: alfa.idcentral, data_limite: HOJE }),
      tarefaFalsa({ id: 2, titulo: "Da Beta", cliente_id: beta.cliente_id, cliente_nome: "Beta", idcentral: beta.idcentral, data_limite: HOJE }),
    ]);
    render(<TelaMeuPainel agora={MANHA} />);
    fireEvent.click(await screen.findByRole("button", { name: "tarefa hoje" }));
    expect(screen.getByRole("tab", { name: "Semana" })).toHaveAttribute("aria-selected", "true");
    const grupoAlfa = (await screen.findByText("Da Alfa")).closest(".semana-grupo")!;
    expect(grupoAlfa).toHaveClass("destacado");
    expect(screen.getByText("Da Beta").closest(".semana-grupo")).not.toHaveClass("destacado");
  });

  it("Semana: Hoje com atrasadas primeiro, próximos dias por dia, Próximas e Sem prazo recolhidos", async () => {
    // 08/12/2026 é terça: até domingo 13/12.
    const alfa = linha("Alfa", { urgencia: 10 });
    simular(carteira([alfa]), [
      tarefaFalsa({ id: 1, titulo: "Vence hoje", data_limite: HOJE, cliente_id: alfa.cliente_id, cliente_nome: "Alfa", idcentral: alfa.idcentral }),
      tarefaFalsa({ id: 2, titulo: "Atrasada", data_limite: "2026-12-03", cliente_id: null }),
      tarefaFalsa({ id: 3, titulo: "Amanhã mesmo", data_limite: "2026-12-09" }),
      tarefaFalsa({ id: 4, titulo: "Na sexta", data_limite: "2026-12-11" }),
      tarefaFalsa({ id: 5, titulo: "Mês que vem", data_limite: "2027-01-10" }),
      tarefaFalsa({ id: 6, titulo: "Quando der", data_limite: "" }),
    ]);
    localStorage.setItem("meuPainel.aba", "semana");
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByText("Atrasada");
    const titulo = screen.getByRole("heading", { name: /^Hoje/ });
    expect(titulo).toHaveTextContent("Hoje · 1 atrasada");
    const hoje = titulo.closest("section")!;
    // Atrasadas primeiro (mesmo sem cliente), depois as que vencem hoje.
    const blocos = [...hoje.querySelectorAll(".semana-dia-titulo")].map((h) => h.textContent);
    expect(blocos).toEqual(["Atrasadas 1", "Vence hoje 1"]);
    // Uma tarefa por cliente: sem cabeçalho de grupo, o nome vai no card.
    expect(hoje.querySelectorAll(".semana-grupo-cliente")).toHaveLength(0);
    expect(within(hoje).getByText("Vence hoje", { selector: ".tarefa-card-titulo" }).closest("article"))
      .toHaveTextContent("Alfa");
    expect(within(hoje).getByText("Atrasada").closest("li")).toHaveClass("atrasada");
    const proximos = screen.getByRole("heading", { name: "Próximos dias" }).closest("section")!;
    const dias = [...proximos.querySelectorAll(".semana-dia-titulo")].map((h) => h.textContent);
    expect(dias).toEqual(["Amanhã 1", "Sexta, 11/12 1"]);
    expect(within(proximos).queryByText("Mês que vem")).toBeNull();
    fireEvent.click(within(proximos).getByRole("button", { name: /Próximas/ }));
    expect(within(proximos).getByText("Mês que vem")).toBeInTheDocument();
    fireEvent.click(within(proximos).getByRole("button", { name: /Sem prazo/ }));
    expect(within(proximos).getByText("Quando der")).toBeInTheDocument();
  });

  it("Semana: concluir risca a tarefa; mudar prazo pelo menu (Sexta) recarrega a carteira", async () => {
    const t = tarefaFalsa({ id: 9, titulo: "Enviar proposta", data_limite: HOJE });
    const fetch = simular(carteira([linha("Alfa")]), [t]);
    fetch.mockImplementation(async (entrada, init) => {
      const url = String(entrada);
      if (url === "/api/meu-painel/carteira") return json({ ok: true, ...carteira([linha("Alfa")]) });
      if (url === "/api/tarefas?apenas_minhas=1") return json({ ok: true, tarefas: [t] });
      if (url === "/api/tarefas/9" && init?.method === "PUT") return json({ ok: true, tarefa: t });
      if (url === "/api/tarefas/9/concluir") return json({ ok: true });
      return json({ ok: false });
    });
    localStorage.setItem("meuPainel.aba", "semana");
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByText("Enviar proposta");
    const contar = () => fetch.mock.calls.filter((c) => String(c[0]) === "/api/meu-painel/carteira").length;
    fireEvent.click(screen.getByRole("button", { name: "Mudar prazo: Enviar proposta" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sexta" }));
    await waitFor(() => expect(contar()).toBe(2));
    const corpo = fetch.mock.calls.find((c) => String(c[0]) === "/api/tarefas/9")?.[1]?.body;
    expect(JSON.parse(String(corpo)).data_limite).toBe("2026-12-11");

    // Um clique conclui (sem modal) e o aviso oferece "Desfazer" (reabre).
    fireEvent.click(screen.getByRole("checkbox", { name: "Concluir tarefa: Enviar proposta" }));
    await waitFor(() => expect(screen.getByText("Enviar proposta").closest("li")).toHaveClass("concluindo"));
    expect(screen.queryByRole("dialog")).toBeNull();
    const desfazer = await screen.findByRole("button", { name: "Desfazer" }, { timeout: 2000 });
    expect(fetch.mock.calls.find((c) => String(c[0]) === "/api/tarefas/9/concluir")?.[1]?.body).toContain('"concluida"');
    fireEvent.click(desfazer);
    await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]) === "/api/tarefas/9/reabrir")).toBe(true));
  });

  it("Semana: cabeçalho de cliente só com 2+ tarefas na seção", async () => {
    const alfa = linha("Alfa");
    const doAlfa = { cliente_id: alfa.cliente_id, cliente_nome: "Alfa", idcentral: alfa.idcentral };
    simular(carteira([alfa]), [
      tarefaFalsa({ id: 1, titulo: "Uma", data_limite: HOJE, ...doAlfa }),
      tarefaFalsa({ id: 2, titulo: "Duas", data_limite: HOJE, ...doAlfa }),
    ]);
    localStorage.setItem("meuPainel.aba", "semana");
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByText("Uma");
    const hoje = screen.getByRole("heading", { name: /^Hoje/ }).closest("section")!;
    expect([...hoje.querySelectorAll(".semana-grupo-cliente")].map((g) => g.textContent)).toEqual(["Alfa"]);
  });

  it("Semana: 'Também pedem atenção' conta só motivos que não são tarefa e abre a Carteira na ordem de urgência", async () => {
    simular(carteira([
      linha("Com flag", { flag: { id: 1, nivel: "red", dias: 2 } }),
      linha("Sem contato", { contato_vencido: true }),
      linha("Só tarefa", { tarefas: { ...SEM_TAREFA, atrasadas: 1, atraso_dias: 2 } }),
    ]));
    localStorage.setItem("meuPainel.aba", "semana");
    render(<TelaMeuPainel agora={MANHA} />);
    fireEvent.click(await screen.findByRole("button", { name: "Também pedem atenção: 2 clientes →" }));
    expect(screen.getByRole("tab", { name: "Carteira" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: /Minha carteira/ })).toBeInTheDocument();
    expect(localStorage.getItem("meuPainel.ordem")).toBe("urgencia-asc");
  });

  it("Semana: sem cliente pedindo atenção fora de tarefa, a linha não aparece", async () => {
    simular(carteira([linha("Só tarefa", { tarefas: { ...SEM_TAREFA, vencem_hoje: 1 } })]));
    localStorage.setItem("meuPainel.aba", "semana");
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByRole("heading", { name: /^Hoje/ });
    expect(screen.queryByRole("button", { name: /Também pedem atenção/ })).toBeNull();
  });

  it("Semana: 'Mover todas para…' pede confirmação e move as atrasadas", async () => {
    const fetch = simular(carteira([linha("Alfa")]), [
      tarefaFalsa({ id: 1, titulo: "Velha 1", data_limite: "2026-12-01" }),
      tarefaFalsa({ id: 2, titulo: "Velha 2", data_limite: "2026-12-05" }),
    ]);
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(true);
    localStorage.setItem("meuPainel.aba", "semana");
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByText("Velha 1");
    fireEvent.click(screen.getByRole("button", { name: "Mover todas para…" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Amanhã" }));
    expect(confirmar).toHaveBeenCalledWith("Mover 2 tarefas para amanhã?");
    await waitFor(() => {
      const puts = fetch.mock.calls.filter((c) => c[1]?.method === "PUT");
      expect(puts.map((c) => [String(c[0]), JSON.parse(String(c[1]!.body)).data_limite])).toEqual([
        ["/api/tarefas/1", "2026-12-09"], ["/api/tarefas/2", "2026-12-09"],
      ]);
    });
  });

  it("recarrega a carteira com o evento tarefas:mudou", async () => {
    const fetch = simular(carteira([linha("Alfa")]));
    render(<TelaMeuPainel agora={MANHA} />);
    await screen.findByRole("button", { name: "Alfa" });
    const contar = () => fetch.mock.calls.filter((c) => String(c[0]) === "/api/meu-painel/carteira").length;
    act(() => { window.dispatchEvent(new CustomEvent(EVENTO_TAREFAS_MUDOU)); });
    await waitFor(() => expect(contar()).toBe(2));
  });

  it("Nova tarefa abre o formulário do módulo de tarefas", async () => {
    simular(carteira([]));
    render(<TelaMeuPainel agora={MANHA} />);
    expect(await screen.findByText("Nenhum cliente na sua carteira.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nova tarefa" }));
    expect(await screen.findByRole("dialog", { name: "Nova tarefa" })).toBeInTheDocument();
  });
});
