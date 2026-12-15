import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotaoContato } from "./BotaoContato";
import { estadoOtimista, textoOutrosHoje, validarData } from "./botaoContatoDados";
import type { ItemContato } from "./dados";

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

const HOJE = "2026-12-15";
const ESTADO = {
  cliente_id: 7, idcentral: "id-7", cliente: "Alfa", status: "vermelho", dias: 12, prazo: 10,
  ultimo_contato: "2026-12-03", ultimo_por: "Bia", ultimo_canal: "ligacao", em_dia: false, hoje: HOJE,
  meu_contato_hoje: null, outros_hoje: [],
} as unknown as ItemContato;

type Chamada = { url: string; metodo: string; corpo: unknown };

function simular(opcoes: { estado?: Partial<ItemContato>; contatos?: unknown[]; falharPost?: string } = {}) {
  const chamadas: Chamada[] = [];
  const estado = { ...ESTADO, ...(opcoes.estado || {}) };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = String(entrada);
    const metodo = init?.method || "GET";
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (metodo === "GET" && url.startsWith("/api/clientes/7/contatos")) {
      return json({ ok: true, contatos: opcoes.contatos || [], estado });
    }
    if (metodo === "POST") {
      if (opcoes.falharPost) return json({ ok: false, error: opcoes.falharPost }, 400);
      return json({ ok: true, estado: { ...estado, status: "hoje", dias: 0, ultimo_contato: HOJE } });
    }
    if (metodo === "DELETE") return json({ ok: true, estado: { ...estado, meu_contato_hoje: null } });
    return json({ ok: false }, 404);
  });
  return chamadas;
}

describe("BotaoContato", () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.dataset.usuarioId = "u1";
    document.body.dataset.usuarioPerfil = "analista";
  });
  afterEach(() => vi.restoreAllMocks());

  it("compacto: clique abre o modal; Enter registra com WhatsApp/falei/hoje e o botão vira ✓", async () => {
    const chamadas = simular();
    const aoMudar = vi.fn();
    render(<BotaoContato item={ESTADO} aoMudar={aoMudar} />);
    const botao = screen.getByRole("button", { name: "Registrar contato" });
    expect(botao).toHaveClass("contato-compacto", "contato-status-vermelho");
    fireEvent.click(botao);
    const modal = await screen.findByRole("dialog", { name: "Registrar contato · Alfa" });
    expect(within(modal).getByRole("radio", { name: "WhatsApp" })).toHaveAttribute("aria-checked", "true");
    const enviar = within(modal).getByRole("button", { name: "Registrar" });
    await waitFor(() => expect(enviar).toHaveFocus());
    // Enter num campo do formulário registra (no botão, o Enter nativo já clica).
    fireEvent.keyDown(within(modal).getByRole("radio", { name: "WhatsApp" }), { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.url).toBe("/api/clientes/7/contatos");
    expect(post.corpo).toEqual({ canal: "whatsapp", resultado: "falei", data: HOJE, nota: "" });
    expect(botao).toHaveClass("contato-status-hoje", "contato-feito");
    expect(botao.querySelector(".contato-icone")).toHaveTextContent("check");
    expect(aoMudar).toHaveBeenCalled();
    expect(localStorage.getItem("contatoUltimoCanal:u1")).toBe("whatsapp");
  });

  it("servidor recusa: volta o estado e reabre o modal com o erro e os valores", async () => {
    simular({ falharPost: "Cliente fora do controle." });
    render(<BotaoContato item={ESTADO} />);
    fireEvent.click(screen.getByRole("button", { name: "Registrar contato" }));
    const modal = await screen.findByRole("dialog");
    fireEvent.click(within(modal).getByRole("radio", { name: "Ligação" }));
    fireEvent.change(within(modal).getByRole("textbox"), { target: { value: "  retorno  " } });
    fireEvent.click(within(modal).getByRole("button", { name: "Registrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cliente fora do controle.");
    expect(screen.getByRole("radio", { name: "Ligação" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("textbox")).toHaveValue("retorno");
    expect(document.querySelector(".contato-compacto")).toHaveClass("contato-status-vermelho");
  });

  it("com o meu registro de hoje: abre preenchido, Salvar e Desfazer", async () => {
    const meu = { id: 99, cliente_id: 7, data: HOJE, usuario_id: "u1", usuario_nome: "Ana", nota: "oi",
      origem: "app", canal: "email", resultado: "sem_resposta" };
    const chamadas = simular({ estado: { meu_contato_hoje: meu } as Partial<ItemContato> });
    render(<BotaoContato item={{ ...ESTADO, meu_contato_hoje: meu } as ItemContato} />);
    fireEvent.click(screen.getByRole("button", { name: "Registrar contato" }));
    const modal = await screen.findByRole("dialog");
    expect(within(modal).getByRole("radio", { name: "E-mail" })).toHaveAttribute("aria-checked", "true");
    expect(within(modal).getByRole("radio", { name: "Sem resposta" })).toBeChecked();
    expect(within(modal).getByRole("textbox")).toHaveValue("oi");
    expect(within(modal).getByRole("button", { name: "Salvar" })).toBeInTheDocument();
    await act(async () => { fireEvent.click(within(modal).getByRole("button", { name: "Desfazer" })); });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(chamadas.find((c) => c.metodo === "DELETE")!.url).toBe("/api/contatos/99");
  });

  it("completo (Ficha): só com cliente_id busca o estado; chevron abre os últimos contatos", async () => {
    simular({ contatos: [
      { id: 1, cliente_id: 7, data: "2026-12-03", usuario_id: "u2", usuario_nome: "Bia", nota: "pediu retorno",
        origem: "app", canal: "ligacao", resultado: "sem_resposta" },
    ] });
    render(<BotaoContato item={{ cliente_id: 7 }} variante="completo" />);
    expect(await screen.findByText("Contato · há 12 dias")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Últimos contatos" }));
    const pop = await screen.findByRole("dialog", { name: "Últimos contatos" });
    expect(await within(pop).findByText("pediu retorno")).toBeInTheDocument();
    expect(within(pop).getByText("Sem resposta")).toBeInTheDocument();
    expect(within(pop).getByText("03/12/2026")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("perfil Visualização não abre o modal", () => {
    document.body.dataset.usuarioPerfil = "visualizacao";
    simular();
    render(<BotaoContato item={ESTADO} />);
    const botao = screen.getByRole("button");
    expect(botao).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(botao);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("regras do botão de contato", () => {
  it("valida a data: nem futura, nem antes de 7 dias", () => {
    expect(validarData("2026-12-16", HOJE)).toMatch(/futuro/);
    expect(validarData("2026-12-07", HOJE)).toMatch(/7 dias/);
    expect(validarData("2026-12-08", HOJE)).toBe("");
  });
  it("otimista só com 'falei' hoje", () => {
    const v = { canal: "whatsapp" as const, resultado: "falei" as const, data: HOJE, nota: "" };
    expect(estadoOtimista(ESTADO, v, HOJE)?.status).toBe("hoje");
    expect(estadoOtimista(ESTADO, { ...v, resultado: "sem_resposta" }, HOJE)).toBeNull();
    expect(estadoOtimista(ESTADO, { ...v, data: "2026-12-14" }, HOJE)).toBeNull();
  });
  it("texto de outras pessoas hoje", () => {
    expect(textoOutrosHoje([{ usuario_nome: "Beto", canal: "whatsapp", resultado: "falei" }]))
      .toBe("Beto já registrou contato hoje (WhatsApp)");
    expect(textoOutrosHoje([
      { usuario_nome: "Beto", canal: "whatsapp", resultado: "falei" },
      { usuario_nome: "Carla", canal: "ligacao", resultado: "sem_resposta" },
    ])).toBe("Beto (WhatsApp) e Carla (Ligação · sem resposta) já registraram contato hoje");
  });
});
