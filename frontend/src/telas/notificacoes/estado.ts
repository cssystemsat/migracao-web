import { useSyncExternalStore } from "react";
import { abrirAlvo, buscarNotificacoes, LIMITE_SININHO, marcarLida, marcarTodasLidas, type Notificacao } from "./dados";

// Estado do sininho (contador de não lidas + as mais recentes), compartilhado
// com a página Notificações: a página atualiza o contador quando carrega, e
// abrir uma notificação em qualquer um dos dois recarrega o sininho.

type EstadoSininho = { total: number; recentes: Notificacao[] | null };

const INTERVALO_MS = 60000;
let estado: EstadoSininho = { total: 0, recentes: null };
const ouvintes = new Set<() => void>();
let iniciado = false;

function definir(novo: Partial<EstadoSininho>) {
  estado = { ...estado, ...novo };
  ouvintes.forEach((avisar) => avisar());
}

function assinar(avisar: () => void) {
  ouvintes.add(avisar);
  return () => { ouvintes.delete(avisar); };
}

export const useSininho = () => useSyncExternalStore(assinar, () => estado);

export const definirTotalNaoLidas = (total: number) => definir({ total });

export async function atualizarSininho() {
  try {
    const data = await buscarNotificacoes({ limite: LIMITE_SININHO });
    if (!data.ok) return;
    definir({ total: data.total_nao_lidas || 0, recentes: data.notificacoes || [] });
  } catch {
    // Silencioso de propósito: o sininho não incomoda com erro de rede.
  }
}

export function iniciarSininho() {
  if (iniciado) return;
  iniciado = true;
  void atualizarSininho();
  setInterval(atualizarSininho, INTERVALO_MS);
}

// Clique numa notificação (sininho ou página): marca como lida (sem
// bloquear a navegação se a rede falhar) e leva ao assunto.
export async function abrirNotificacao(n: Notificacao) {
  if (!n.lida) {
    try { await marcarLida(n.id); } catch { /* não bloqueia */ }
    void atualizarSininho();
  }
  await abrirAlvo(n);
}

export async function lerTodas() {
  definir({ total: 0, recentes: estado.recentes?.map((n) => ({ ...n, lida: true })) ?? null });
  try { await marcarTodasLidas(); } catch { /* o próximo polling mostra o estado real */ }
  await atualizarSininho();
}

// Só para testes.
export function reiniciarSininhoParaTeste() {
  estado = { total: 0, recentes: null };
}
