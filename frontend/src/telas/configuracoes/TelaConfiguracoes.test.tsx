import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelaConfiguracoes } from "./TelaConfiguracoes";
import { Urs } from "./integracoes/Urs";

type Rota = (corpo: unknown) => unknown;
let rotas: Record<string, Rota>;
let chamadas: { chave: string; corpo: unknown }[];

beforeEach(() => {
  rotas = {};
  chamadas = [];
  window.irParaTela = vi.fn();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const chave = `${init?.method || "GET"} ${String(url)}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ chave, corpo });
    const rota = rotas[chave];
    return new Response(JSON.stringify(rota ? rota(corpo) : { ok: false, error: `sem rota ${chave}` }), { status: 200 });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  delete window.irParaTela;
});

describe("Configurações — início", () => {
  it("mostra só os cards liberados e navega pelo roteador", () => {
    render(<TelaConfiguracoes painel="inicio" pode={{ inicio: true, admin: true, health: true, integracoes: false }} />);
    expect(screen.getByRole("button", { name: /Usuários/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Health Score/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Integrações/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Usuários/ }));
    expect(window.irParaTela).toHaveBeenCalledWith("configuracoes", { sub: "admin", sub2: undefined, sub3: undefined });
  });

  it("painéis ainda antigos (Usuários, Templates) não desenham nada", () => {
    const { container } = render(<TelaConfiguracoes painel="admin" pode={{}} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("Contatos ativos e Health Score", () => {
  it("carrega, edita e salva com PUT; o retorno substitui os valores", async () => {
    rotas["GET /api/contatos/config"] = () => ({ ok: true, config: { prazo_padrao_dias: 30, prazo_ongoing_dias: null, meta_em_dia: 80 } });
    rotas["PUT /api/contatos/config"] = (c) => ({ ok: true, config: { ...(c as object), prazo_padrao_dias: 45 } });
    render(<TelaConfiguracoes painel="contatos" />);
    const prazo = await screen.findByLabelText(/Prazo padrão/) as HTMLInputElement;
    expect(prazo.value).toBe("30");
    expect((screen.getByLabelText(/Prazo — Ongoing/) as HTMLInputElement).value).toBe("");
    expect(screen.getByLabelText(/Meta de clientes em dia/)).toHaveAttribute("max", "100");
    fireEvent.change(prazo, { target: { value: "44" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Salvo.")).toBeTruthy();
    const put = chamadas.find((c) => c.chave === "PUT /api/contatos/config")!.corpo as Record<string, string>;
    expect(put.prazo_padrao_dias).toBe("44");
    expect(Object.keys(put)).toHaveLength(11);
    expect(prazo.value).toBe("45");
  });

  it("Health em grupos; erro do servidor aparece no status", async () => {
    rotas["GET /api/health/config"] = () => ({ ok: true, config: { flags_maximo: 15 } });
    rotas["PUT /api/health/config"] = () => ({ ok: false, error: "Valor inválido." });
    render(<TelaConfiguracoes painel="health" />);
    const grupo = (await screen.findByText("Flags abertas nos últimos 12 meses")).closest("fieldset")!;
    expect((within(grupo).getByLabelText(/^Máximo/) as HTMLInputElement).value).toBe("15");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Valor inválido.")).toBeTruthy();
  });
});

describe("Últimas atualizações", () => {
  it("lista com data em pt-BR e itens", async () => {
    rotas["GET /api/atualizacoes"] = () => ({ ok: true, atualizacoes: [{ data: "2026-12-17", titulo: "Equipe em React", itens: ["Sininho novo"] }] });
    render(<TelaConfiguracoes painel="atualizacoes" />);
    expect(await screen.findByText("Equipe em React")).toBeTruthy();
    expect(screen.getByText("17/12/2026")).toBeTruthy();
    expect(screen.getByText("Sininho novo")).toBeTruthy();
  });
});

describe("Integrações", () => {
  it("cards de escolha levam à área", () => {
    render(<TelaConfiguracoes painel="integracoes" />);
    fireEvent.click(screen.getByRole("button", { name: /Bases SSX sem cliente/ }));
    expect(window.irParaTela).toHaveBeenCalledWith("configuracoes", { sub: "integracoes", sub2: "bases-sem-cliente", sub3: undefined });
  });

  it("API → Documentação: estado ligada e campos; abas navegam", async () => {
    rotas["GET /api/admin/api-externa"] = () => ({ ok: true, ligada: true, sistemas: ["treino"], base: "/api/externa/v1",
      campos: [{ campo: "idcentral", tipo: "texto", descricao: "ID Central" }] });
    render(<TelaConfiguracoes painel="integracoes" sub2="api" sub3="documentacao" />);
    expect(await screen.findByText("API ligada")).toBeTruthy();
    expect(screen.getByText(/sistemas com acesso: treino/)).toBeTruthy();
    expect(screen.getByText("idcentral")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Chaves/ }));
    expect(window.irParaTela).toHaveBeenCalledWith("configuracoes", { sub: "integracoes", sub2: "api", sub3: "chaves" });
  });

  it("API → Chaves: cria (mostra uma vez), revoga com confirmação", async () => {
    let lista = [{ id: 1, nome: "velho", prefixo: "ab12", ativa: true, origem: "banco", criada_por: "Ana", criada_em: "2026-12-01T12:00:00Z" },
      { id: 0, nome: "render", prefixo: "zz99", ativa: true, origem: "variavel", tambem_no_banco: true }];
    rotas["GET /api/admin/api-externa/chaves"] = () => ({ ok: true, chaves: lista });
    rotas["POST /api/admin/api-externa/chaves"] = (c) => ({ ok: true, item: { nome: (c as { nome: string }).nome }, chave: "SEGREDO123" });
    rotas["POST /api/admin/api-externa/chaves/1/revogar"] = () => { lista = [{ ...lista[0], ativa: false }, lista[1]]; return { ok: true }; };
    render(<TelaConfiguracoes painel="integracoes" sub2="api" sub3="chaves" />);
    expect(await screen.findByText("velho")).toBeTruthy();
    expect(screen.getByText("não registrado")).toBeTruthy();
    expect(screen.getByText(/Mesmo nome na tela e na variável/)).toBeTruthy();
    // Só a chave do banco tem Revogar.
    expect(screen.getAllByRole("button", { name: "Revogar" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Criar chave" }));
    expect(await screen.findByText("Informe o nome do sistema.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nome do sistema"), { target: { value: "novo" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar chave" }));
    expect(await screen.findByText("SEGREDO123")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Já copiei, fechar" }));
    expect(screen.queryByText("SEGREDO123")).toBeNull();

    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Revogar" }));
    expect(await screen.findByText('Chave de "velho" revogada.')).toBeTruthy();
    expect(await screen.findByText("Revogada")).toBeTruthy();
  });

  it("Bases sem cliente: busca cliente e vincula; já vinculado fica desabilitado", async () => {
    let bases = [{ base_ssx: "base-x", linhas: 1200, ultima_data: "2026-12-10" }];
    rotas["GET /api/admin/urs/sem-cliente"] = () => ({ ok: true, bases });
    rotas["GET /api/clientes"] = () => ({ ok: true, clientes: [
      { id: 1, idcentral: "10", cliente: "Acme Logística" }, { id: 2, idcentral: "20", cliente: "Acme Outra", base_ssx: "b2" },
    ] });
    rotas["POST /api/admin/urs/vincular"] = () => { bases = []; return { ok: true }; };
    render(<TelaConfiguracoes painel="integracoes" sub2="bases-sem-cliente" />);
    expect(await screen.findByText("1.200")).toBeTruthy();
    expect(screen.getByText("10/12/2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Vincular" }));
    const busca = await screen.findByPlaceholderText(/Buscar cliente para base-x/);
    await waitFor(() => expect(chamadas.some((c) => c.chave === "GET /api/clientes")).toBe(true));
    fireEvent.change(busca, { target: { value: "acme" } });
    expect(await screen.findByRole("button", { name: /Acme Outra · 20 \(já vinculado a b2\)/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Acme Logística · 10" }));
    expect(await screen.findByText("Todas as bases importadas estão vinculadas a um cliente.")).toBeTruthy();
    expect(chamadas.find((c) => c.chave === "POST /api/admin/urs/vincular")!.corpo).toEqual({ base_ssx: "base-x", cliente_id: 1 });
  });

  it("URs: importa em segundo plano e avisa das bases sem cliente", async () => {
    let consultas = 0;
    rotas["POST /api/admin/urs/importar"] = () => ({ ok: true, job_id: "j1" });
    rotas["GET /api/admin/urs/importar/j1"] = () => (++consultas < 2 ? { ok: true, status: "rodando" }
      : { ok: true, status: "concluido", resumo: { comunicacao: { gravadas: 1500 }, base: { gravadas: 3 }, sem_cliente: ["a", "b"] } });
    render(<Urs intervaloMs={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Importar URs" }));
    expect(screen.getByRole("button", { name: "Importar URs" })).toBeDisabled();
    expect(await screen.findByText(/Importação concluída: 1\.500 linha\(s\)/)).toBeTruthy();
    expect(screen.getByText(/2 base\(s\) SSX sem cliente/)).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Ver lista" }));
    expect(window.irParaTela).toHaveBeenCalledWith("configuracoes", { sub: "integracoes", sub2: "bases-sem-cliente", sub3: undefined });
  });
});
