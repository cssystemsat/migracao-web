import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { regrasMarcos } from "../../implantacao/marcos";
import type { ClienteFicha } from "../dadosFicha";
import { AbaAcoes } from "./AbaAcoes";
import {
  contextoDoCliente, marcadoresPendentes, MARCADORES, MENSAGENS, montarMensagem, trocarMarcadores, urlGmail, valoresIniciais,
  type Valores,
} from "./mensagens";

const COMPLETO = {
  id: 7, cliente: "Transportes X", decisor_nome: "Rui Costa", decisor_whatsapp: "(21) 99999-8888",
  etapa: "marco-3", marcos_concluidos: ["marco-1", "marco-2"], marcos_concluidos_manual: ["marco-1", "marco-2"],
} as unknown as ClienteFicha;
const SEM_DECISOR = { ...COMPLETO, decisor_nome: "", decisor_whatsapp: null } as ClienteFicha;

let copiar: ReturnType<typeof vi.fn>;
let abrir: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  document.body.dataset.usuarioResponsavel = "Bia";
  copiar = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText: copiar }, configurable: true });
  abrir = vi.spyOn(window, "open").mockImplementation(() => null);
  // Meus templates tem os testes dele (MeusTemplates.test.tsx).
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ ok: true, templates: [] })));
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.body.dataset.usuarioResponsavel;
});

function montar(id: string, cliente: ClienteFicha | null = COMPLETO, valores: Partial<Valores> = {}) {
  const ctx = contextoDoCliente(cliente, "Bia");
  return montarMensagem(MENSAGENS.find((m) => m.id === id)!, ctx, { ...valoresIniciais(ctx), ...valores });
}

function abrirModal(titulo: string, cliente: ClienteFicha = COMPLETO) {
  render(<AbaAcoes cliente={cliente} />);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Gerar .*: ${titulo}$`) }));
  return screen.getByRole("dialog", { name: titulo });
}
const clicar = (nome: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
const mudar = (rotulo: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });
const mensagem = () => (screen.getByLabelText("Mensagem") as HTMLTextAreaElement).value;

describe("textos", () => {
  it.each(MENSAGENS.map((m) => [m.id, m.canal] as const))("%s: cliente completo e sem decisor", (id, canal) => {
    const completo = montar(id);
    const semDecisor = montar(id, SEM_DECISOR);
    if (id !== "boas-vindas-email") {
      expect(completo).toContain("Transportes X");
      expect(completo.startsWith(canal === "email" ? "Olá, Rui!\n\n" : "Olá, Rui! Tudo bem?\n\n")).toBe(true);
      expect(semDecisor.startsWith(canal === "email" ? "Olá!\n\n" : "Olá, tudo bem?\n\n")).toBe(true);
    }
    if (canal === "email") expect(completo.endsWith("Atenciosamente,\nBia\nSucesso do Cliente")).toBe(true);
    for (const texto of [completo, semDecisor]) expect(texto).not.toMatch(/undefined|null|\n{3}/);
    // O que falta no cadastro do decisor não vira marcador.
    expect(marcadoresPendentes(semDecisor)).toEqual(marcadoresPendentes(completo));
  });

  it("nenhum texto de WhatsApp leva senha", () => {
    for (const m of MENSAGENS.filter((x) => x.canal === "whatsapp")) expect(montar(m.id)).not.toMatch(/senha|123456|admin/i);
  });

  it("boas-vindas: e-mail entra no login da plataforma e no da universidade", () => {
    expect(marcadoresPendentes(montar("boas-vindas-email"))).toEqual(["E-MAIL DO CLIENTE"]);
    const texto = montar("boas-vindas-email", COMPLETO, { email: " a@b.com " });
    expect(texto).toContain("LOGIN: a@b.com\nSENHA: admin");
    expect(texto).toContain("E-mail: a@b.com\nSenha provisória: 123456");
    expect(marcadoresPendentes(texto)).toEqual([]);
  });

  it("sem usuário ou empresa, ficam marcadores", () => {
    const ctx = contextoDoCliente(null, "");
    const texto = montarMensagem(MENSAGENS.find((m) => m.id === "boas-vindas-whatsapp")!, ctx, valoresIniciais(ctx));
    expect(marcadoresPendentes(texto)).toEqual(["NOME DA EMPRESA", "SEU NOME"]);
  });

  it("colchetes digitados pela pessoa não são pendência, e $ no valor entra como está", () => {
    expect(marcadoresPendentes("ver [anexo]")).toEqual([]);
    expect(trocarMarcadores(MARCADORES.linkCsat, { email: "", linkCsat: "https://x/$&", marco: "", avancos: "" })).toBe("https://x/$&");
  });

  it("conclusão de marco: próximo passo e avanços", () => {
    const { info } = regrasMarcos();
    const texto = montar("conclusao-marco", COMPLETO, { avancos: "Equipe treinada\n\n  Base conferida " });
    expect(texto).toContain(`concluiu o *Marco 2: ${info["marco-2"].nome}*! 🎉`);
    expect(texto).toContain("Principais avanços:\nEquipe treinada\nBase conferida\n\n");
    expect(texto).toContain(`O próximo passo é o Marco 3: ${info["marco-3"].nome}.`);
    const ultimo = montar("conclusao-marco", COMPLETO, { marco: "marco-5" });
    expect(ultimo).toContain("Com isso, vocês concluíram todos os marcos do plano de sucesso.");
    expect(ultimo).not.toContain("próximo passo");
    expect(ultimo).not.toContain("Principais avanços");
  });

  it("marco inicial: último concluído, ou o primeiro", () => {
    expect(contextoDoCliente(COMPLETO, "").marco).toBe("marco-2");
    expect(contextoDoCliente({ id: 1, cliente: "Y", etapa: "marco-1" } as ClienteFicha, "").marco).toBe("marco-1");
    expect(contextoDoCliente({ id: 1, cliente: "Y", etapa: "concluido" } as ClienteFicha, "").marco).toBe("marco-5");
  });

  it("URL do Gmail: sem destinatário não tem to", () => {
    expect(urlGmail(" a+b@c.com ", "Olá & tal")).toBe("https://mail.google.com/mail/?view=cm&fs=1&to=a%2Bb%40c.com&su=Ol%C3%A1%20%26%20tal");
    expect(urlGmail("", "x")).toBe("https://mail.google.com/mail/?view=cm&fs=1&su=x");
  });
});

describe("lista", () => {
  it("mostra os tópicos na ordem, com as mensagens de cada um", () => {
    render(<AbaAcoes cliente={COMPLETO} />);
    const regioes = screen.getAllByRole("region");
    expect(regioes.map((t) => t.getAttribute("aria-label"))).toEqual(["Implantação", "Migração", "Onboarding", "Meus templates"]);
    const topicos = regioes.slice(0, 3);
    expect(topicos.map((t) => within(t).getAllByRole("button", { name: /^Gerar/ }).map((b) => b.getAttribute("aria-label")))).toEqual([
      ["Gerar e-mail: E-mail de boas-vindas", "Gerar mensagem: Mensagem de boas-vindas",
        "Gerar mensagem: Orientações sobre a Universidade", "Gerar e-mail: Finalização e CSAT"],
      ["Gerar e-mail: Orientações sobre a migração"],
      ["Gerar mensagem: Conclusão de marco"],
    ]);
  });

  it.each(MENSAGENS.map((m) => [m.titulo, m] as const))("%s abre o modal certo, com o rodapé do canal", (titulo, m) => {
    const modal = within(abrirModal(titulo));
    const email = m.canal === "email";
    expect(modal.getByText(`${email ? "E-mail" : "WhatsApp"} · Transportes X`)).toBeTruthy();
    expect(!!modal.queryByLabelText("Assunto")).toBe(email);
    expect(!!modal.queryByText("Copiar e abrir o Gmail")).toBe(email);
    expect(!!modal.queryByText("Copiar assunto")).toBe(email);
    expect(!!modal.queryByText("Abrir no WhatsApp")).toBe(!email);
    expect(modal.getByText("Copiar mensagem")).toBeTruthy();
    for (const campo of m.campos) expect(modal.getByLabelText(campo.rotulo)).toBeTruthy();
    fireEvent.click(modal.getByLabelText("Fechar"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("modal", () => {
  it("marcador pendente pede confirmação antes de copiar ou abrir", async () => {
    abrirModal("E-mail de boas-vindas");
    await clicar("Copiar e abrir o Gmail");
    expect(screen.getByText("Ainda falta preencher: E-MAIL DO CLIENTE. Continuar mesmo assim?")).toBeTruthy();
    await clicar("Cancelar");
    expect(copiar).not.toHaveBeenCalled();
    expect(abrir).not.toHaveBeenCalled();
    await clicar("Copiar mensagem");
    await clicar("Continuar");
    expect(copiar).toHaveBeenCalledWith(mensagem());
    // O assunto não tem marcador: copia direto.
    await clicar("Copiar assunto");
    expect(copiar).toHaveBeenLastCalledWith("Sejam bem-vindos à Systemsat!");
  });

  it("Gmail: copia a mensagem e abre só com destinatário e assunto", async () => {
    abrirModal("E-mail de boas-vindas");
    mudar(/login na plataforma/, "cliente@x.com");
    await clicar("Copiar e abrir o Gmail");
    expect(copiar).toHaveBeenCalledWith(expect.stringContaining("LOGIN: cliente@x.com"));
    expect(abrir).toHaveBeenCalledWith(urlGmail("cliente@x.com", "Sejam bem-vindos à Systemsat!"), "_blank", "noopener");
    expect(decodeURIComponent(String(abrir.mock.calls[0][0]))).not.toMatch(/senha|admin|123456|body=/i);
    expect(screen.getByText("Mensagem copiada. Cole no corpo do e-mail.")).toBeTruthy();
  });

  it("e-mail do cadastro já vem no campo, no texto e no destinatário", async () => {
    abrirModal("E-mail de boas-vindas", { ...COMPLETO, email: "contato@x.com" });
    expect((screen.getByLabelText(/login na plataforma/) as HTMLInputElement).value).toBe("contato@x.com");
    expect(mensagem()).toContain("LOGIN: contato@x.com");
    await clicar("Copiar e abrir o Gmail");
    expect(String(abrir.mock.calls[0][0])).toContain("&to=contato%40x.com&");
  });

  it("destinatário vazio não é pendência quando o e-mail não aparece no texto", async () => {
    abrirModal("Orientações sobre a migração");
    await clicar("Copiar e abrir o Gmail");
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir.mock.calls[0][0]).not.toContain("&to=");
  });

  it("WhatsApp: abre a conversa com o texto", async () => {
    abrirModal("Mensagem de boas-vindas");
    await clicar("Abrir no WhatsApp");
    expect(abrir).toHaveBeenCalledWith(`https://wa.me/5521999998888?text=${encodeURIComponent(mensagem())}`, "_blank", "noopener");
  });

  it("sem WhatsApp do decisor, só copia", async () => {
    abrirModal("Mensagem de boas-vindas", SEM_DECISOR);
    expect(screen.getByText("Cliente sem WhatsApp do decisor cadastrado.")).toBeTruthy();
    expect(screen.queryByText("Abrir no WhatsApp")).toBeNull();
    await clicar("Copiar mensagem");
    expect(copiar).toHaveBeenCalledWith(mensagem());
    expect(screen.getByText("Copiado ✓")).toBeTruthy();
  });

  it("edição à mão é preservada; o campo só troca o marcador, mesmo letra a letra", async () => {
    abrirModal("Finalização e CSAT");
    expect(screen.queryByText("Refazer texto")).toBeNull();
    mudar("Mensagem", `${mensagem()}\nPS: [anexo]`);
    mudar("Link da pesquisa", "h");
    mudar("Link da pesquisa", "https://pesquisa/1");
    expect(mensagem()).toContain("implantações:\nhttps://pesquisa/1\n\n");
    expect(mensagem()).toContain("PS: [anexo]");
    // Depois de editar o texto já preenchido, o campo não mexe mais nele.
    mudar("Mensagem", `${mensagem()}!`);
    mudar("Link da pesquisa", "https://outro");
    expect(mensagem()).toContain("https://pesquisa/1");
    await clicar("Refazer texto");
    await clicar("Cancelar");
    expect(mensagem()).toContain("PS: [anexo]");
    await clicar("Refazer texto");
    await clicar("Refazer");
    expect(mensagem()).toContain("https://outro");
    expect(mensagem()).not.toContain("PS:");
    expect(screen.queryByText("Refazer texto")).toBeNull();
  });

  it("sem edição, mudar o campo refaz o texto", () => {
    abrirModal("Conclusão de marco");
    expect((screen.getByLabelText("Marco concluído") as HTMLSelectElement).value).toBe("marco-2");
    mudar("Marco concluído", "marco-5");
    mudar("Principais avanços", "Tudo certo");
    expect(mensagem()).toContain("concluiu o *Marco 5: ");
    expect(mensagem()).toContain("Principais avanços:\nTudo certo");
  });

  it("falha ao copiar avisa e não abre o Gmail", async () => {
    copiar.mockRejectedValue(new Error("negado"));
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    abrirModal("Orientações sobre a migração");
    await clicar("Copiar e abrir o Gmail");
    expect(alerta).toHaveBeenCalledWith("Não foi possível copiar: Error: negado");
    expect(abrir).not.toHaveBeenCalled();
  });
});
