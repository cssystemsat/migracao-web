import { api } from "../../api";
import type { Adiamento, ItemContato, Ordem, Painel } from "./dados";

// Chamadas de API do controle de contatos (painel do Dashboard e página).

type Resposta<T> = T & { ok: boolean; error?: string };

async function exigir<T>(promessa: Promise<Resposta<T>>, falha: string) {
  const r = await promessa;
  if (!r.ok) throw new Error(r.error || falha);
  return r;
}

export function carregarPainel(responsavel: string, ordem: Ordem) {
  const q = new URLSearchParams({ responsavel, ordem });
  return exigir(api<Resposta<{ painel: Painel | null }>>(`/api/contatos/painel?${q}`), "Falha ao carregar.");
}

export function listarAdiados(responsavel: string) {
  const q = responsavel ? `?${new URLSearchParams({ responsavel })}` : "";
  return exigir(api<Resposta<{ adiados: ItemContato[] }>>(`/api/contatos/adiados${q}`), "Falha ao carregar os adiados.");
}

export function adiarCliente(clienteId: number, ate: string, motivo: string) {
  return exigir(api<Resposta<{ adiamento: Adiamento }>>(`/api/clientes/${clienteId}/adiamento`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ate, motivo }),
  }), "Falha ao adiar.");
}

export function cancelarAdiamento(clienteId: number) {
  return exigir(api<Resposta<{ cancelado: boolean }>>(`/api/clientes/${clienteId}/adiamento`, { method: "DELETE" }),
    "Falha ao cancelar o adiamento.");
}
