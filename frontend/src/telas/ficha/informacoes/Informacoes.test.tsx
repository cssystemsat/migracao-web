import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbaInformacoes, type PropsInformacoes } from "./AbaInformacoes";
import { completude, corpoSalvar, estadoCadastro, formatarCep, formatarCnpj, podeSairCadastro, zerarCadastro } from "./cadastro";

const VALORES = {
  cliente: "Rastreia Já", idcentral: "123", codigo_idcentral: "9", base_ssx: "SSX_A", data_entrada: "2026-11-01",
  persona: "", csm: "Ana", implantador: "Bia", vendedor: "Caio", decisor_nome: "Dani", decisor_whatsapp: "",
  valor_contrato: "1500", valor_unitario_ur: "", objetivo: "", momento: "", estado: "RJ", cidade: "Niterói",
  cnpj: "12.345.678/0001-90", endereco_cep: "", endereco_logradouro: "", endereco_numero: "", endereco_complemento: "",
  endereco_bairro: "", corresp_cep: "", corresp_logradouro: "", corresp_numero: "", corresp_complemento: "",
  corresp_bairro: "", corresp_cidade: "", corresp_estado: "", implantado: "nao", estagio: "onboarding",
};

let chamadas: { metodo: string; url: string; corpo: unknown }[] = [];
let respostaPut: unknown = { ok: true, cliente: { idcentral: "123" } };

function props(extra: Partial<PropsInformacoes> = {}): PropsInformacoes {
  return {
    clienteId: 7, idcentral: "123", estagioAtual: "implantacao", valores: { ...VALORES },
    leitura: {
      faseVida: "Implantação", faseEntrada: "Implantação", flag: "Sem flag", implantadoSim: "Sim · desde 10/12/2026",
      fasesSempreImplantado: ["onboarding", "ongoing"], migracao: "Nenhuma ativa", objetivos: "Treinar equipe",
      situacao: { status: "Em andamento", etapa: "Marco 2", dias: "20 dias", sem_acao: "3 dias" },
      indicadores: [["Consumo", "R$ 900"]],
    },
    opcoes: {
      estagio: [{ value: "onboarding", label: "Onboarding" }, { value: "ongoing", label: "Ongoing" }],
      persona: [{ value: "p1", label: "Persona 1" }], momento: [{ value: "m1", label: "Momento 1" }],
    },
    queries: { implantador: "carteira=CS&fase=implantacao", comercial: "carteira=Comercial" },
    contatos: [{ rotulo: "CSM", nome: "Ana", whatsapp: "https://wa.me/5521999" }, { rotulo: "Decisor", nome: "", whatsapp: null }],
    iconeWhatsapp: "<svg></svg>",
    documentos: {},
    credencial: { configurada: true, login: "admin@x" },
    acoes: {
      csDaFase: (e) => ({ rotulo: e === "ongoing" ? "CS de ongoing" : "CS de onboarding", query: `carteira=CS&fase=${e}` }),
      buscarUsuarios: vi.fn(async (q: string) => (q.includes("ongoing") ? [{ nome: "Olga" }] : [{ nome: "Ana" }, { nome: "Bia" }, { nome: "Caio" }])),
      carregarEstados: vi.fn(async () => [{ value: "RJ", label: "Rio de Janeiro" }, { value: "SP", label: "São Paulo" }]),
      carregarMunicipios: vi.fn(async (uf: string) => (uf === "RJ" ? [{ value: "Niterói", label: "Niterói" }] : [{ value: "Santos", label: "Santos" }])),
      aposSalvar: vi.fn(), abrirCredencial: vi.fn(), documentosMudaram: vi.fn(),
    },
    ...extra,
  };
}

beforeEach(() => {
  zerarCadastro();
  chamadas = [];
  respostaPut = { ok: true, cliente: { idcentral: "123" } };
  document.body.dataset.usuarioPerfil = "operador";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const metodo = init?.method || "GET";
    chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (metodo === "PUT") return new Response(JSON.stringify(respostaPut));
    if (metodo === "POST") return new Response(JSON.stringify({ ok: true, documento: { nome_arquivo: "c.pdf", tamanho: 2048, enviado_em: "21/12/2026" } }));
    if (metodo === "DELETE") return new Response(JSON.stringify({ ok: true }));
    return new Response("{}");
  });
  vi.spyOn(window, "alert").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.body.dataset.usuarioPerfil;
  document.body.innerHTML = "";
});

const campo = (rotulo: string) => screen.getByText(rotulo, { selector: ".ficha-cad-rotulo" }).closest(".ficha-cad-campo") as HTMLElement;
const editar = () => fireEvent.click(screen.getByRole("button", { name: "Editar" }));
const salvar = () => fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

describe("regras da ficha cadastral", () => {
  it("máscaras, completude e payload", () => {
    expect(formatarCnpj("12345678000190")).toBe("12.345.678/0001-90");
    expect(formatarCep("24020000")).toBe("24020-000");
    const c = completude({ ...VALORES, persona: "", decisor_whatsapp: "", momento: "", valor_contrato: "0" });
    expect(c.feitos).toBe(7);
    expect(c.faltando).toEqual(["Persona", "WhatsApp do Decisor", "Valor de contrato", "Momento do Cliente"]);
    const corpo = corpoSalvar({ ...VALORES, base_ssx: " ssx_b ", corresp_cep: "1" }, false) as Record<string, string>;
    expect(corpo.base_ssx).toBe("SSX_B");
    expect(corpo.corresp_cep).toBe("");
  });
});

describe("aba Informações da Ficha", () => {
  it("leitura: valores, textos calculados, indicadores e lateral", () => {
    render(<AbaInformacoes {...props()} />);
    expect(within(campo("Fase de vida")).getByText("Implantação")).toBeTruthy();
    expect(within(campo("Data de entrada")).getByText("01/11/2026")).toBeTruthy();
    expect(within(campo("Valor de contrato")).getByText(/R\$\s?1\.500,00/)).toBeTruthy();
    expect(within(campo("Cliente implantado?")).getByText("Não")).toBeTruthy();
    expect(within(campo("Persona")).getByText("—")).toBeTruthy();
    expect(screen.getByText("Marco 2")).toBeTruthy();
    expect(screen.getByText("R$ 900")).toBeTruthy();
    expect(screen.queryByText("Endereço de correspondência")).toBeNull();
    expect(screen.getByText("não definido")).toBeTruthy();
    expect(screen.getByLabelText("WhatsApp: CSM").getAttribute("href")).toBe("https://wa.me/5521999");
    expect(screen.getByText("8/11")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("não-admin: IdCentral, Código e Base SSX ficam travados na edição", () => {
    render(<AbaInformacoes {...props()} />);
    editar();
    expect(screen.getByText("Modo edição — as alterações só valem depois de salvar.")).toBeTruthy();
    expect(within(campo("IdCentral")).getByText("Só administradores alteram este campo.")).toBeTruthy();
    expect(within(campo("Cliente")).getByRole("textbox")).toBeTruthy();
  });

  it("salvar manda o cadastro completo e avisa o implantado que mudou", async () => {
    document.body.dataset.usuarioPerfil = "adm";
    const p = props({ valores: { ...VALORES, estagio: "implantacao" } });
    render(<AbaInformacoes {...p} />);
    editar();
    fireEvent.change(within(campo("Cliente")).getByRole("textbox"), { target: { value: "Rastreia Mais" } });
    fireEvent.change(within(campo("CNPJ")).getByRole("textbox"), { target: { value: "11222333000144" } });
    expect((within(campo("CNPJ")).getByRole("textbox") as HTMLInputElement).value).toBe("11.222.333/0001-44");
    fireEvent.change(within(campo("Cliente implantado?")).getByRole("combobox"), { target: { value: "sim" } });
    salvar();
    await waitFor(() => expect(p.acoes.aposSalvar).toHaveBeenCalledWith("123", true));
    expect(chamadas[0]).toMatchObject({ metodo: "PUT", url: "/api/clientes/7", corpo: { cliente: "Rastreia Mais", cnpj: "11.222.333/0001-44", idcentral: "123" } });
    expect(estadoCadastro().clienteId).toBeNull();
  });

  it("sem alteração, salvar só sai da edição; IdCentral vazio é barrado", async () => {
    document.body.dataset.usuarioPerfil = "adm";
    render(<AbaInformacoes {...props()} />);
    editar();
    salvar();
    expect(chamadas).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Editar" })).toBeTruthy();
    editar();
    fireEvent.change(within(campo("IdCentral")).getByRole("textbox"), { target: { value: " " } });
    salvar();
    expect(window.alert).toHaveBeenCalledWith("Informe o IdCentral do cliente.");
    expect(chamadas).toHaveLength(0);
  });

  it("erro do servidor mantém o rascunho para tentar de novo", async () => {
    respostaPut = { ok: false, error: "IdCentral já existe" };
    const p = props();
    render(<AbaInformacoes {...p} />);
    editar();
    fireEvent.change(within(campo("Nome do Decisor")).getByRole("textbox"), { target: { value: "Edu" } });
    salvar();
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith("Erro ao salvar: IdCentral já existe"));
    expect((within(campo("Nome do Decisor")).getByRole("textbox") as HTMLInputElement).value).toBe("Edu");
    expect((screen.getByRole("button", { name: "Salvar alterações" }) as HTMLButtonElement).disabled).toBe(false);
    expect(p.acoes.aposSalvar).not.toHaveBeenCalled();
  });

  it("rascunho sobrevive a redesenho; sair pede confirmação", () => {
    const { unmount } = render(<AbaInformacoes {...props()} />);
    editar();
    fireEvent.change(within(campo("Nome do Decisor")).getByRole("textbox"), { target: { value: "Edu" } });
    unmount();
    render(<AbaInformacoes {...props()} />);
    expect((within(campo("Nome do Decisor")).getByRole("textbox") as HTMLInputElement).value).toBe("Edu");
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    expect(podeSairCadastro()).toBe(false);
    expect(confirmar).toHaveBeenCalledWith("Há alterações na ficha cadastral que ainda não foram salvas. Descartar?");
    confirmar.mockReturnValue(true);
    let pode = false;
    act(() => { pode = podeSairCadastro(); });
    expect(pode).toBe(true);
    expect(screen.getByRole("button", { name: "Editar" })).toBeTruthy();
  });

  it("trocar a fase lista o CS da fase nova e deixa pendente quem não atende", async () => {
    render(<AbaInformacoes {...props()} />);
    editar();
    const csm = () => campo("CS de onboarding") ?? campo("CS de ongoing");
    await waitFor(() => expect(within(csm()).getAllByRole("option").map((o) => o.textContent)).toContain("Bia"));
    fireEvent.change(within(campo("Fase de vida")).getByRole("combobox"), { target: { value: "ongoing" } });
    await waitFor(() => expect(within(campo("CS de ongoing")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Deixar pendente (sem CSM)", "Olga"]));
    expect(estadoCadastro().valores.csm).toBe("");
  });

  it("usuário fora da carteira continua na lista com aviso", async () => {
    render(<AbaInformacoes {...props({ valores: { ...VALORES, vendedor: "Zé" } })} />);
    editar();
    await waitFor(() => expect(within(campo("Consultor Comercial")).getByText("⚠ Zé (não elegível)")).toBeTruthy());
  });

  it("estado e cidade: trocar o estado limpa a cidade; sem lista de cidades vira texto livre", async () => {
    const p = props();
    render(<AbaInformacoes {...p} />);
    editar();
    const endereco = screen.getByText("Endereço", { selector: "h4" }).closest("section")!;
    const [estado] = within(endereco).getAllByRole("combobox").filter((c) => (c as HTMLInputElement).placeholder === "Digite o estado...");
    await waitFor(() => expect((estado as HTMLInputElement).value).toBe("Rio de Janeiro"));
    fireEvent.change(estado, { target: { value: "São" } });
    expect(estadoCadastro().valores).toMatchObject({ estado: "", cidade: "" });
    fireEvent.mouseDown(await within(endereco).findByText("São Paulo"));
    expect(estadoCadastro().valores.estado).toBe("SP");
    await waitFor(() => expect(p.acoes.carregarMunicipios).toHaveBeenCalledWith("SP"));

    (p.acoes.carregarMunicipios as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("fora"));
    fireEvent.change(estado, { target: { value: "Rio de Janeiro" } });
    const livre = await within(endereco).findByPlaceholderText("Digite a cidade (busca indisponível agora)");
    fireEvent.change(livre, { target: { value: "Maricá" } });
    expect(estadoCadastro().valores).toMatchObject({ estado: "RJ", cidade: "Maricá" });
  });

  it("endereço de correspondência: adicionar e remover (remover apaga os campos)", () => {
    render(<AbaInformacoes {...props()} />);
    editar();
    fireEvent.click(screen.getByRole("button", { name: "+ Adicionar endereço de correspondência" }));
    const sec = screen.getByText("Endereço de correspondência").closest("section")!;
    fireEvent.change(within(sec).getAllByRole("textbox")[1], { target: { value: "Rua B" } });
    expect(estadoCadastro().valores.corresp_logradouro).toBe("Rua B");
    fireEvent.click(screen.getByRole("button", { name: "Remover endereço de correspondência" }));
    expect(estadoCadastro().valores.corresp_logradouro).toBe("");
    expect(screen.queryByText("Endereço de correspondência")).toBeNull();
  });

  it("documentos: enviar PDF e remover", async () => {
    const p = props();
    render(<AbaInformacoes {...p} />);
    const input = screen.getByLabelText("Enviar PDF: Contrato") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["%PDF"], "c.pdf", { type: "application/pdf" })] } });
    expect(await screen.findByText(/c\.pdf · 2 KB · enviado em 21\/12\/2026/)).toBeTruthy();
    expect(chamadas.find((c) => c.metodo === "POST")?.url).toBe("/api/clientes/7/documentos/contrato");
    expect(p.acoes.documentosMudaram).toHaveBeenCalledWith({ contrato: expect.objectContaining({ nome_arquivo: "c.pdf" }) });

    fireEvent.change(screen.getByLabelText("Enviar PDF: Ficha de entrada"), { target: { files: [new File(["x"], "a.txt", { type: "text/plain" })] } });
    expect(window.alert).toHaveBeenCalledWith("Envie um arquivo em PDF.");

    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    await waitFor(() => expect(screen.getAllByText("Nenhum arquivo enviado")).toHaveLength(2));
  });

  it("credencial: só admin vê o login e o botão", () => {
    const { unmount } = render(<AbaInformacoes {...props()} />);
    expect(screen.getByText("🟢 Credencial SSX — Cadastrada")).toBeTruthy();
    expect(screen.queryByText("admin@x")).toBeNull();
    unmount();
    document.body.dataset.usuarioPerfil = "adm";
    const p = props();
    render(<AbaInformacoes {...p} />);
    expect(screen.getByText("admin@x")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Editar credencial" }));
    expect(p.acoes.abrirCredencial).toHaveBeenCalled();
  });

  it("fase sempre implantada: campo travado com o texto do Sim", () => {
    render(<AbaInformacoes {...props({ estagioAtual: "ongoing" })} />);
    expect(within(campo("Cliente implantado?")).getByText("Sim · desde 10/12/2026")).toBeTruthy();
    editar();
    expect(within(campo("Cliente implantado?")).getByText("Automático: cliente em Onboarding/Ongoing já é implantado.")).toBeTruthy();
  });
});
