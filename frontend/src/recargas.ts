// "Recarregue o que está aberto" (rodada 3b; antes window.recarregarX que
// cada tela punha no window enquanto montada). A tela registra a sua recarga
// ao montar e tira ao desmontar; quem mudou algo (modal, Ficha) pede pela
// chave, e nada acontece se a tela não estiver aberta.
import { useEffect } from "react";

export type ChaveRecarga =
  | "clientes-crm" | "clientes-fase" | "controle-marcos" | "controle-migracao" | "quadro-flags"
  // Dashboard inicial: recalcular a coluna lateral fixa quando um painel muda de altura.
  | "lateral-dashboard";

const recargas = new Map<ChaveRecarga, () => unknown>();

export function registrarRecarga(chave: ChaveRecarga, fn: () => unknown) {
  recargas.set(chave, fn);
  return () => { if (recargas.get(chave) === fn) recargas.delete(chave); };
}

export function useRecarga(chave: ChaveRecarga, fn: () => unknown) {
  useEffect(() => registrarRecarga(chave, fn), [chave, fn]);
}

export async function recarregar(chave: ChaveRecarga) {
  await recargas.get(chave)?.();
}
