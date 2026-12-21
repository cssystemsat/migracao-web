import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONVERSORES } from "./configs";
import { ConversorPlanilha } from "./Conversor";
import {
  aplicarAlterados, destaquesPorCampo, mapeamentoPorOrdem, nomeBaseDosClaims, problemaCombinado, valoresDistintos,
  type Registro,
} from "./dados";

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

type Rotas = Record<string, (corpo: Record<string, unknown>) => unknown>;

// Responde pela terminação da URL; Response pronto passa direto (status).
function servidor(rotas: Rotas) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    const chave = Object.keys(rotas).find((k) => u.endsWith(k));
    if (!chave) throw new Error(`rota inesperada: ${u}`);
    const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    const r = rotas[chave](corpo);
    return r instanceof Response ? r : resposta(r);
  });
}

const chamadas = (fim: string) => vi.mocked(fetch).mock.calls
  .filter(([u]) => String(u).endsWith(fim))
  .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

const REGISTROS: Registro[] = [
  { indice: 1, dados: { iccid: "89 55", operadora: "Vivo" } },
  { indice: 2, dados: { iccid: "", operadora: "Tim" } },
];

const VALIDACAO = {
  ok: true, n_ok: 1, n_erro: 1, total: 2,
  problemas: [{ indice: 2, erros: [{ campo: "ICCID", categoria: "campo_nao_informado", mensagem: "ICCID obrigatório" }], avisos: [] }],
};

const rotasSimcards = (extra: Rotas = {}): Rotas => ({
  "/campos": () => ({ ok: true, campos: [{ chave: "iccid", rotulo: "ICCID", obrigatorio: true }, { chave: "operadora", rotulo: "Operadora" }] }),
  "/upload": () => ({ ok: true, file_id: "f1", colunas: ["ICC", "Op", "Extra"], total_linhas: 2 }),
  "/mapear": () => ({ ok: true, registros: REGISTROS }),
  "/validar": () => VALIDACAO,
  "/api/credenciais": () => ({ credenciais: [{ id: "c1", nome: "Cliente A", login: "joao", senha: "s" }] }),
  ...extra,
});

async function carregarEMapear(rotulo = "Carregar planilha de SIM cards") {
  fireEvent.change(screen.getByLabelText(rotulo), { target: { files: [new File(["x"], "chips.xlsx")] } });
  await screen.findByText("chips.xlsx (2 linha(s))");
  fireEvent.click(screen.getByRole("button", { name: "Aplicar mapeamento" }));
  await screen.findByText("1 de 2 registro(s) válidos para importar.");
}

async function entrarNaSsx() {
  const dialogo = await screen.findByRole("dialog", { name: "Entrar na SSX" });
  await within(dialogo).findByRole("option", { name: "Cliente A" });
  fireEvent.change(within(dialogo).getByLabelText("Login salvo"), { target: { value: "c1" } });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Entrar" }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("dados dos conversores", () => {
  it("mapeamento pela ordem do layout", () => {
    expect(mapeamentoPorOrdem([{ chave: "a", rotulo: "A" }, { chave: "b", rotulo: "B" }, { chave: "c", rotulo: "C" }], ["x", "y"]))
      .toEqual({ a: "x", b: "y", c: "" });
  });

  it("junta validação e SSX; o destaque da SSX ganha do da planilha", () => {
    const local = { erros: [{ campo: "ICCID", categoria: "duplicado_planilha", mensagem: "repetido na planilha" }], avisos: [] };
    const ssx = { erros: [], avisos: [{ campo: "ICCID", categoria: "duplicado_ssx", mensagem: "já existe" }] };
    expect(problemaCombinado(undefined, undefined)).toBeNull();
    const p = problemaCombinado(local, ssx)!;
    expect(p.erros).toHaveLength(1);
    expect(p.avisos).toHaveLength(1);
    expect(destaquesPorCampo(p).ICCID.mensagem).toBe("já existe");
  });

  it("valores distintos em ordem, com categoria separada por vírgula", () => {
    const regs: Registro[] = [
      { indice: 1, dados: { categoria: "B, a", grupo: " G1 " } },
      { indice: 2, dados: { categoria: "b", grupo: "" } },
    ];
    expect(valoresDistintos(regs, ["categoria"], true)).toEqual(["a", "B", "b"]);
    expect(valoresDistintos(regs, ["grupo"])).toEqual(["G1"]);
  });

  it("troca só os registros alterados e acha o nome da base nos claims", () => {
    expect(aplicarAlterados(REGISTROS, [{ indice: 2, dados: { iccid: "1" } }])[1].dados.iccid).toBe("1");
    expect(nomeBaseDosClaims({ sub: 1, CentralName: " Base X " })).toBe("Base X");
    expect(nomeBaseDosClaims(null)).toBe("");
  });

  it("textos por tipo", () => {
    expect(CONVERSORES.simcards.resultadoVerificar(0, 5)).toBe("Nenhum ICCID duplicado encontrado entre os 5 registro(s) verificados.");
    expect(CONVERSORES.simcards.resultadoVerificar(2, 5)).toBe("2 de 5 registro(s) com ICCID já cadastrado na SSX.");
    expect(CONVERSORES.areas.baixar!.texto(1)).toMatch(/^1 área não passou .* rejeitadas .* só as válidas/);
    expect(CONVERSORES.clientes.baixar!.texto(3)).toMatch(/^3 clientes não passaram/);
    expect(CONVERSORES.uo.baixar).toBeNull();
  });
});

describe("Conversor de planilha", () => {
  it("carrega, mapeia pela ordem, valida e mostra a tabela editável", async () => {
    servidor(rotasSimcards());
    render(<ConversorPlanilha config={CONVERSORES.simcards} />);
    fireEvent.change(screen.getByLabelText("Carregar planilha de SIM cards"), { target: { files: [new File(["x"], "chips.xlsx")] } });
    await screen.findByText("chips.xlsx (2 linha(s))");
    expect((screen.getByLabelText("Coluna para ICCID") as HTMLSelectElement).value).toBe("ICC");
    expect((screen.getByLabelText("Coluna para Operadora") as HTMLSelectElement).value).toBe("Op");

    fireEvent.click(screen.getByRole("button", { name: "Limpar mapeamento" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar mapeamento" }));
    expect(screen.getByRole("alert").textContent).toBe("Erro: Mapeie ao menos uma coluna antes de continuar.");
    fireEvent.click(screen.getByRole("button", { name: "Mapear automaticamente" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar mapeamento" }));

    await screen.findByText("1 de 2 registro(s) válidos para importar.");
    expect(chamadas("/mapear")[0]).toEqual({ file_id: "f1", mapping: { iccid: "ICC", operadora: "Op" } });
    expect(screen.getByText("2 campos mapeados.")).toBeTruthy();
    expect((screen.getByLabelText("ICCID, linha 1") as HTMLInputElement).value).toBe("89 55");
    expect(screen.getByLabelText("ICCID, linha 2").closest("tr")!.className).toContain("conversor-edicao-linha-erro");
    expect(screen.getByLabelText("ICCID, linha 2").closest("tr")!.title).toBe("⛔ ICCID obrigatório");
  });

  it("ajuste em massa e edição de célula vão para o servidor e revalidam", async () => {
    servidor(rotasSimcards({
      "/transformar": () => ({ ok: true, registros: [{ indice: 1, dados: { iccid: "8955", operadora: "Vivo" } }], ajustados: 1 }),
      "/editar": () => ({ ok: true }),
    }));
    render(<ConversorPlanilha config={CONVERSORES.simcards} />);
    await carregarEMapear();

    fireEvent.click(screen.getByRole("button", { name: "Limpar ICCID" }));
    await screen.findByText("1 ICCID limpo(s).");
    expect(chamadas("/transformar")[0]).toEqual({ file_id: "f1", acao: "limpar_campo", params: { campo: "iccid" } });
    expect((screen.getByLabelText("ICCID, linha 1") as HTMLInputElement).value).toBe("8955");

    const celula = screen.getByLabelText("ICCID, linha 2");
    fireEvent.change(celula, { target: { value: "123" } });
    fireEvent.blur(celula);
    await waitFor(() => expect(chamadas("/editar")).toEqual([{ file_id: "f1", indice: 2, campo: "iccid", valor: "123" }]));

    fireEvent.click(screen.getAllByRole("button", { name: "Preencher todas" })[0]);
    expect(screen.getByRole("alert").textContent).toBe("Erro: Informe o domínio da APN a ser preenchido.");
  });

  it("Verificar na SSX pede login, verifica depois de entrar e marca o campo", async () => {
    servidor(rotasSimcards({
      "/api/login": () => ({ ok: true, claims: { CentralName: "Base X" } }),
      "/verificar-duplicidade": () => ({
        ok: true, total_duplicados: 1, total_verificados: 2,
        problemas: [{ indice: 1, erros: [], avisos: [{ campo: "ICCID", categoria: "duplicado_ssx", mensagem: "Já existe na SSX" }] }],
      }),
    }));
    render(<ConversorPlanilha config={CONVERSORES.simcards} />);
    await carregarEMapear();
    fireEvent.click(screen.getByRole("button", { name: "Verificar na SSX" }));
    await entrarNaSsx();
    await screen.findByText("1 de 2 registro(s) com ICCID já cadastrado na SSX.");
    expect(chamadas("/api/login")[0]).toEqual({ login: "joao", senha: "s" });
    expect(screen.getByText("Autenticado na SSX (joao — Base X)")).toBeTruthy();
    const celula = screen.getByLabelText("ICCID, linha 1");
    expect(celula.className).toBe("convcli-campo-duplicado");
    expect(celula.title).toBe("Já existe na SSX");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sessão da SSX expirada (409) pede login de novo", async () => {
    servidor(rotasSimcards({
      "/api/login": () => ({ ok: true }),
      "/verificar-duplicidade": () => resposta({ ok: false, error: "sessão" }, 409),
    }));
    render(<ConversorPlanilha config={CONVERSORES.simcards} />);
    await carregarEMapear();
    fireEvent.click(screen.getByRole("button", { name: "Verificar na SSX" }));
    await entrarNaSsx();
    await screen.findByRole("dialog", { name: "Entrar na SSX" });
    expect(screen.getByText("Não autenticado na SSX")).toBeTruthy();
  });

  it("baixar com linha com erro pergunta antes; só os válidos usa /validos", async () => {
    servidor(rotasSimcards());
    const baixados: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      baixados.push(this.getAttribute("href") || "");
    });
    render(<ConversorPlanilha config={CONVERSORES.simcards} />);
    await carregarEMapear();
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo para importação" }));
    const aviso = await screen.findByRole("alertdialog", { name: "Tem SIM card com erro na planilha" });
    expect(aviso.textContent).toContain("1 SIM card não passou na validação");
    fireEvent.click(within(aviso).getByRole("button", { name: "Baixar só os válidos" }));
    expect(baixados).toEqual(["/api/conversor-simcards/exportar/f1/validos"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Importar via API entra na SSX e abre o modal de importação com o arquivo do conversor", async () => {
    servidor(rotasSimcards({
      "/api/login": () => ({ ok: true }),
      "/api/import/params/simcard": () => ({ ok: true, titulo: "SIM Cards", campos: [{ nome: "Iccid", rotulo: "ICCID" }] }),
      "/api/conversor-simcards/usar-como-upload": () => ({ ok: true, file_id: "u9", colunas: ["ICCID"], total_linhas: 2, mapeamento_sugerido: { Iccid: "ICCID" } }),
    }));
    render(<ConversorPlanilha config={CONVERSORES.simcards} />);
    await carregarEMapear();
    fireEvent.click(screen.getByRole("button", { name: "Importar via API" }));
    await entrarNaSsx();
    const modal = await screen.findByRole("dialog", { name: "Mapeamento: SIM Cards" });
    await within(modal).findByText("Usando a planilha do Conversor de SIM Cards (2 linha(s))");
    expect(chamadas("/usar-como-upload")).toEqual([{ file_id: "f1" }]);
    expect((within(modal).getByLabelText("ICCID") as HTMLSelectElement).value).toBe("ICCID");
    expect(chamadas("/verificar-duplicidade")).toEqual([]);
  });

  it("Importar via API: erro ao preparar volta para o conversor e fecha o modal", async () => {
    servidor(rotasSimcards({
      "/api/login": () => ({ ok: true }),
      "/api/import/params/simcard": () => ({ ok: true, titulo: "SIM Cards", campos: [] }),
      "/api/conversor-simcards/usar-como-upload": () => ({ ok: false, error: "Planilha expirou." }),
    }));
    render(<ConversorPlanilha config={CONVERSORES.simcards} />);
    await carregarEMapear();
    fireEvent.click(screen.getByRole("button", { name: "Importar via API" }));
    await entrarNaSsx();
    await screen.findByText(/Planilha expirou\./);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Mapeamento: SIM Cards" })).toBeNull());
  });

  it("Unidade Organizacional não tem arquivo para baixar", async () => {
    servidor(rotasSimcards());
    render(<ConversorPlanilha config={CONVERSORES.uo} />);
    await carregarEMapear("Carregar planilha de Unidades Organizacionais");
    expect(screen.queryByRole("button", { name: "Baixar arquivo para importação" })).toBeNull();
    expect(screen.getByRole("button", { name: "Importar via API" })).toBeTruthy();
  });

  it("Templates lista o que a planilha usa e marca o que falta na SSX", async () => {
    servidor(rotasSimcards({
      "/campos": () => ({ ok: true, campos: [{ chave: "template_cliente", rotulo: "Template" }, { chave: "perfil_acesso", rotulo: "Perfil" }] }),
      "/mapear": () => ({ ok: true, registros: [
        { indice: 1, dados: { template_cliente: "Padrão", perfil_acesso: "Admin" } },
        { indice: 2, dados: { template_cliente: "Padrão", perfil_acesso: "" } },
      ] }),
      "/api/login": () => ({ ok: true }),
      "/listar-templates-perfis": () => ({ ok: true, templates: [{ valor: "Padrão", cadastrado: false }], uos: [], perfis: [{ valor: "Admin", cadastrado: true }] }),
    }));
    render(<ConversorPlanilha config={CONVERSORES.clientes} />);
    await carregarEMapear("Carregar planilha de clientes");
    fireEvent.click(screen.getByRole("button", { name: "Templates" }));
    const modal = await screen.findByRole("dialog", { name: "Templates, UO e Perfis de acesso usados na planilha" });
    expect(within(within(modal).getByRole("list", { name: "Template de Cliente" })).getByText("Padrão")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Verificar cadastro na SSX" }));
    await entrarNaSsx();
    await within(modal).findByText("⚠ Padrão");
    expect(within(modal).getByText("✓ Admin")).toBeTruthy();
    expect(within(modal).getByText("⚠ em vermelho = falta cadastrar na SSX; ✓ = já cadastrado.")).toBeTruthy();
  });

  it("padrão GT06 de veículos: lista os templates e exige um marcado para aplicar", async () => {
    servidor(rotasSimcards({
      "/campos": () => ({ ok: true, campos: [{ chave: "placa", rotulo: "Placa" }, { chave: "rastreador1_template", rotulo: "Template R1" }] }),
      "/mapear": () => ({ ok: true, registros: [
        { indice: 1, dados: { placa: "ABC1234", rastreador1_template: "GT06" } },
        { indice: 2, dados: { placa: "XYZ9876", rastreador1_template: "J16" } },
      ] }),
      "/transformar": () => ({ ok: true, registros: [], ajustados: 1, ajustados_codigo_integracao: 1 }),
    }));
    render(<ConversorPlanilha config={CONVERSORES.veiculos} />);
    await carregarEMapear("Carregar planilha de veículos");
    const gt06 = screen.getByRole("group", { name: "Padrão GT06" });
    fireEvent.click(within(gt06).getByRole("button", { name: "Aplicar padrão GT06" }));
    expect(screen.getByRole("alert").textContent).toBe("Erro: Selecione ao menos um template antes de aplicar o padrão GT06.");
    fireEvent.click(within(gt06).getByLabelText("GT06"));
    fireEvent.click(within(gt06).getByRole("button", { name: "Aplicar padrão GT06" }));
    await screen.findByText("1 identificação(ões) e 1 código(s) de integração de Rastreador 1 ajustado(s) (zero inicial) para o(s) template(s): GT06.");
    expect(chamadas("/transformar")[0]).toEqual({ file_id: "f1", acao: "aplicar_gt06", params: { templates: ["GT06"] } });
  });
});
