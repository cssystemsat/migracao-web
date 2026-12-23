// Pelo menu da lateral, o conversor (e os Atalhos) começa limpo; Voltar e
// Avançar do navegador mantêm o que estava. A lateral e a Central chamam
// limparConversorPlanilha(tipo) / limparConversorKml() / limparAtalhos() (acoesApp.ts)
// antes de abrir: a versão nova vira a `key` da sub-tela, que remonta limpa.
import { useSyncExternalStore } from "react";

let versoes: Record<string, number> = {};
const ouvintes = new Set<() => void>();

export function limparFerramenta(chave: string) {
  versoes = { ...versoes, [chave]: (versoes[chave] || 0) + 1 };
  ouvintes.forEach((f) => f());
}

export function useVersoesFerramentas() {
  return useSyncExternalStore(
    (f) => { ouvintes.add(f); return () => ouvintes.delete(f); },
    () => versoes,
  );
}
