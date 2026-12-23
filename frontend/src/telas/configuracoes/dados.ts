import { api } from "../../api";

// Configurações (React desde 2026-12-17; antes em static/js/usuarios.js,
// config-integracoes.js, contatos.js, health.js e urs.js). A URL e as
// permissões ficam no roteador (roteador/regras.ts, resolverConfig): ele
// valida /configuracoes/<painel>/<área>/<aba> e monta esta tela com o que
// valeu.

export type Painel = "inicio" | "admin" | "integracoes" | "templates" | "contatos" | "health" | "atualizacoes";

// window.CONFIG_PODE (rotas/paginas.py, _config_pode): o que o usuário pode.
export type ConfigPode = Partial<Record<Painel | "perfis-acesso", boolean>>;

declare global {
  interface Window {
    CONFIG_PODE?: ConfigPode;
    irParaTela?: (tela: string, opcoes?: unknown) => void;
  }
}

export const irParaConfig = (sub: string, sub2?: string, sub3?: string) =>
  window.irParaTela?.("configuracoes", { sub, sub2, sub3 });

export type Resposta<T> = T & { ok: boolean; error?: string };

// {ok:false} vira exceção com a mensagem do servidor.
export async function pedir<T>(url: string, init?: RequestInit, falha = "Falha ao carregar."): Promise<Resposta<T>> {
  const data = await api<Resposta<T>>(url, init);
  if (!data.ok) throw new Error(data.error || falha);
  return data;
}

export const json = (method: string, corpo: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
});

export const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

// "2026-12-17" -> "17/12/2026"; outro formato volta como veio.
export function dataBr(iso: string | null | undefined) {
  const p = String(iso || "").split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso || "");
}

export const numeroBr = (n: number | null | undefined) => (Number(n) || 0).toLocaleString("pt-BR");

export function dataHoraBr(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}

export const semAcento = (t: string | null | undefined) =>
  String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
