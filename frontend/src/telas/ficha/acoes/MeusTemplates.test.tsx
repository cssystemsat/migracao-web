import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteFicha } from "../dadosFicha";
import { AbaAcoes } from "./AbaAcoes";
import {
  abrirTemplate, contextoDoCliente, mensagemComoTemplate, marcadoresPendentes, MENSAGENS, montarMensagem, valoresIniciais,
  variaveisDesconhecidas, type CorpoTemplate, type MeuTemplate,
} from "./mensagens";

const COMPLETO = { id: 7, cliente: "Transportes X", decisor_nome: "Rui Costa", decisor_whatsapp: "(21) 99999-8888" } as unknown as ClienteFicha;
const SEM_DECISOR = { ...COMPLETO, decisor_nome: "", decisor_whatsapp: null } as ClienteFicha;
const ZAP: MeuTemplate = { id: 1, nome: "retorno", canal: "whatsapp", assunto: "", corpo: "Oi, {contato}!\n\nAqui é {usuario}, sobre a {empresa}." };
const EMAIL: MeuTemplate = { id: 2, nome: "Ágil", canal: "email", assunto: "Para a {empresa}", corpo: "Olá, {contato}!" };

let salvos: MeuTemplate[];
let falhaGet: string | null;
let respostaEscrita: { status: number; corpo: unknown };
let escritas: { metodo: string; url: string; corpo: unknown }[];
let copiar: ReturnType<typeof vi.fn>;

beforeEach(() => {
  salvos = [ZAP, EMAIL];
  falhaGet = null;
  respostaEscrita = { status: 200, corpo: { ok: true } };
  escritas = [];
  document.body.dataset.usuarioResponsavel = "Bia";
  copiar = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText: copiar }, configurable: true });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const metodo = init?.method || "GET";
    if (metodo === "GET") return new Response(JSON.stringify(falhaGet ? { ok: false, error: falhaGet } : { ok: true, templates: salvos }));
    escritas.push({ metodo, url: String(url), corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(respostaEscrita.corpo), { status: respostaEscrita.status });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.body.dataset.usuarioResponsavel;
  delete document.body.dataset.usuarioPerfil;
});

async function abrirAba(cliente = COMPLETO) {
  await act(async () => { render(<AbaAcoes cliente={cliente} />); });
}
const secao = () => within(screen.getByRole("region", { name: "Meus templates" }));
const clicar = (nome: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
const noMenu = async (titulo: string, item: string) => {
  await clicar(`Mais opções: ${titulo}`);
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: item })); });
};
const campo = (rotulo: string) => screen.getByLabelText(rotulo) as HTMLInputElement;
const mudar = (rotulo: string, value: string) => fireEvent.change(campo(rotulo), { target: { value } });
const previa = () => screen.getByRole("region", { name: "Prévia" }).textContent;

const preencher = (t: CorpoTemplate, cliente = COMPLETO, usuario = "Bia") => {
  const ctx = contextoDoCliente(cliente, usuario);
  return montarMensagem(abrirTemplate(t, ctx), ctx, valoresIniciais(ctx));
};

describe("variáveis", () => {
  it("cliente completo e sem decisor", () => {
    expect(preencher(ZAP)).toBe("Oi, Rui!\n\nAqui é Bia, sobre a Transportes X.");
    const semDecisor = preencher(ZAP, SEM_DECISOR);
    expect(semDecisor).toContain("Oi, [NOME DO CONTATO]!");
    expect(marcadoresPendentes(semDecisor)).toEqual(["NOME DO CONTATO"]);
  });

  it("troca numa passada só e deixa a desconhecida como está", () => {
    const cliente = { ...COMPLETO, cliente: "{usuario} Ltda" } as ClienteFicha;
    expect(preencher({ ...ZAP, corpo: "{empresa} {telefone} {Contato}" }, cliente)).toBe("{usuario} Ltda {telefone} {Contato}");
    expect(variaveisDesconhecidas("{contato} {telefone} {telefone} {} {Contato}")).toEqual(["{telefone}", "{Contato}"]);
  });

  it("mensagem padrão vira template com as variáveis; senha e campos próprios ficam de fora", () => {
    for (const m of MENSAGENS.filter((x) => !x.semTemplate)) {
      const t = mensagemComoTemplate(m);
      expect(t.corpo).toContain("Olá, {contato}!");
      expect(t.corpo).toContain("{empresa}");
      expect(t.corpo).not.toMatch(/senha/i);
      // Usado de volta no mesmo cliente, dá o texto padrão.
      const ctx = contextoDoCliente(COMPLETO, "Bia");
      expect(preencher(t)).toBe(montarMensagem(m, ctx, valoresIniciais(ctx)));
    }
    expect(MENSAGENS.filter((m) => m.semTemplate).map((m) => m.id)).toEqual(["boas-vindas-email", "conclusao-marco"]);
  });
});

describe("seção", () => {
  it("vazia", async () => {
    salvos = [];
    await abrirAba();
    expect(secao().getByText("Você ainda não criou nenhum template.")).toBeTruthy();
  });

  it("lista em ordem alfabética, com o começo do texto numa linha", async () => {
    await abrirAba();
    expect(secao().getAllByRole("button", { name: /^Gerar/ }).map((b) => b.getAttribute("aria-label")))
      .toEqual(["Gerar e-mail: Ágil", "Gerar mensagem: retorno"]);
    expect(secao().getByText("Oi, {contato}! Aqui é {usuario}, sobre a {empresa}.")).toBeTruthy();
  });

  it("com erro, as mensagens padrão continuam, e dá para tentar de novo", async () => {
    falhaGet = "Banco fora do ar.";
    await abrirAba();
    expect(secao().getByRole("alert").textContent).toContain("Banco fora do ar.");
    expect(screen.getByRole("button", { name: "Gerar e-mail: E-mail de boas-vindas" })).toBeTruthy();
    falhaGet = null;
    await clicar("Tentar de novo");
    expect(secao().getByText("retorno")).toBeTruthy();
  });

  it("perfil de visualização não vê a seção nem o menu, e nada é buscado", async () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    await abrirAba();
    expect(screen.queryByRole("region", { name: "Meus templates" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Mais opções/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Gerar/ })).toHaveLength(MENSAGENS.length);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("excluir pede confirmação", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    await abrirAba();
    await noMenu("retorno", "Excluir");
    expect(confirmar).toHaveBeenCalledWith('Excluir o template "retorno"?');
    expect(escritas).toEqual([]);
    confirmar.mockReturnValue(true);
    salvos = [EMAIL];
    await noMenu("retorno", "Excluir");
    expect(escritas).toEqual([{ metodo: "DELETE", url: "/api/mensagem-templates/1", corpo: undefined }]);
    expect(secao().queryByText("retorno")).toBeNull();
  });

  it("menu fecha com Esc e clicando fora", async () => {
    await abrirAba();
    await clicar("Mais opções: retorno");
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Editar" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    await clicar("Mais opções: retorno");
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("usar um template", () => {
  it("e-mail: assunto e texto preenchidos", async () => {
    await abrirAba();
    await clicar("Gerar e-mail: Ágil");
    expect(campo("Assunto").value).toBe("Para a Transportes X");
    expect(campo("Mensagem").value).toBe("Olá, Rui!");
    expect(screen.getByText("Copiar e abrir o Gmail")).toBeTruthy();
  });

  it("editar no envio não altera o template", async () => {
    await abrirAba();
    await clicar("Gerar mensagem: retorno");
    mudar("Mensagem", "Só para este cliente");
    await clicar("Copiar mensagem");
    expect(copiar).toHaveBeenCalledWith("Só para este cliente");
    await clicar("Fechar");
    expect(escritas).toEqual([]);
    await clicar("Gerar mensagem: retorno");
    expect(campo("Mensagem").value).toContain("Oi, Rui!");
  });

  it("sem decisor, o contato entra no aviso de pendência", async () => {
    await abrirAba(SEM_DECISOR);
    await clicar("Gerar mensagem: retorno");
    await clicar("Copiar mensagem");
    expect(screen.getByText("Ainda falta preencher: NOME DO CONTATO. Continuar mesmo assim?")).toBeTruthy();
    expect(copiar).not.toHaveBeenCalled();
  });

  it("link da pesquisa vazio é pendência também no template pessoal", async () => {
    salvos = [{ ...EMAIL, corpo: "Responda: [LINK DA PESQUISA]" }];
    await abrirAba();
    await clicar("Gerar e-mail: Ágil");
    await clicar("Copiar mensagem");
    expect(screen.getByText(/Ainda falta preencher: LINK DA PESQUISA/)).toBeTruthy();
  });
});

describe("formulário", () => {
  it("do zero: e-mail com assinatura, obrigatórios, prévia e gravação", async () => {
    await abrirAba();
    await clicar("Criar template");
    expect(campo("Mensagem").value).toBe("\n\nAtenciosamente,\n{usuario}\nSucesso do Cliente");
    await clicar("Salvar");
    expect(screen.getByRole("alert").textContent).toBe("Informe o nome do template.");
    mudar("Nome", "Novo");
    await clicar("Salvar");
    expect(screen.getByRole("alert").textContent).toBe("Informe o assunto do e-mail.");
    mudar("Assunto", "Oi, {empresa}");
    expect(previa()).toContain("Oi, Transportes X");
    expect(previa()).toContain("Atenciosamente,\nBia");
    await clicar("Salvar");
    expect(escritas[0]).toMatchObject({ metodo: "POST", url: "/api/mensagem-templates", corpo: { nome: "Novo", canal: "email", assunto: "Oi, {empresa}" } });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("insere a variável no cursor do último campo focado", async () => {
    await abrirAba();
    await clicar("Criar template");
    mudar("Mensagem", "Olá, ! Tudo bem?");
    const texto = campo("Mensagem");
    texto.focus();
    texto.setSelectionRange(5, 5);
    await clicar("Nome do contato");
    expect(texto.value).toBe("Olá, {contato}! Tudo bem?");
    expect(document.activeElement).toBe(texto);
    expect(texto.selectionStart).toBe(14);
    mudar("Assunto", "Para ABC");
    campo("Assunto").focus();
    campo("Assunto").setSelectionRange(5, 8);
    await clicar("Empresa");
    expect(campo("Assunto").value).toBe("Para {empresa}");
    expect(texto.value).toBe("Olá, {contato}! Tudo bem?");
  });

  it("trocar de canal guarda o assunto, que vai vazio no WhatsApp", async () => {
    await abrirAba();
    await noMenu("Ágil", "Editar");
    await clicar("WhatsApp");
    expect(screen.queryByLabelText("Assunto")).toBeNull();
    await clicar("E-mail");
    expect(campo("Assunto").value).toBe("Para a {empresa}");
    await clicar("WhatsApp");
    await clicar("Salvar");
    expect(escritas).toEqual([{ metodo: "PUT", url: "/api/mensagem-templates/2",
      corpo: { nome: "Ágil", canal: "whatsapp", assunto: "", corpo: "Olá, {contato}!" } }]);
  });

  it("variável desconhecida avisa, mas não bloqueia", async () => {
    await abrirAba();
    await noMenu("retorno", "Editar");
    mudar("Mensagem", "Ligue {telefone}");
    expect(screen.getByText("Variável não reconhecida: {telefone}. Ela vai aparecer assim no texto.")).toBeTruthy();
    await clicar("Salvar");
    expect(escritas).toHaveLength(1);
  });

  it("duplicar abre a cópia sem gravar; erro do servidor aparece no formulário", async () => {
    await abrirAba();
    await noMenu("retorno", "Duplicar");
    expect(campo("Nome").value).toBe("Cópia de retorno");
    expect(escritas).toEqual([]);
    respostaEscrita = { status: 409, corpo: { ok: false, error: "Você já tem um template com esse nome." } };
    await clicar("Salvar");
    expect(escritas[0].metodo).toBe("POST");
    expect(screen.getByRole("alert").textContent).toBe("Você já tem um template com esse nome.");
    expect(campo("Nome").value).toBe("Cópia de retorno");
  });

  it("salvar como meu template leva as variáveis, não os dados do cliente", async () => {
    await abrirAba();
    await noMenu("Finalização e CSAT", "Salvar como meu template");
    expect(campo("Nome").value).toBe("Finalização e CSAT");
    expect(campo("Mensagem").value).toContain("Olá, {contato}!\n\nA implantação da {empresa}");
    expect(campo("Mensagem").value).toContain("[LINK DA PESQUISA]");
    expect(campo("Mensagem").value).not.toMatch(/Rui|Transportes X|Bia/);
    expect(screen.queryByRole("button", { name: "Mais opções: E-mail de boas-vindas" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mais opções: Conclusão de marco" })).toBeNull();
  });

  it("fechar com alteração pede confirmação; sem alteração, não", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    await abrirAba();
    await noMenu("retorno", "Editar");
    await clicar("Cancelar");
    expect(confirmar).not.toHaveBeenCalled();
    await noMenu("retorno", "Editar");
    mudar("Nome", "x");
    await clicar("Fechar");
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
