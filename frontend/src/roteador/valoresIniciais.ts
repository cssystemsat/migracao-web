// Valor que uma tela recebe ao ser aberta por outra (rodada 3b; antes
// window.clientesCrmFiltrosIniciais / contatosFiltrosIniciais /
// feedPostParaFocar): quem abre guarda, a rota lê uma vez e limpa.
import type { FiltrosClientes } from "../telas/clientes-crm/dados";
import type { PostParaFocar } from "../telas/feed/TelaFeed";

export type ValoresIniciais = {
  clientesCrm: Partial<FiltrosClientes>;
  contatos: { responsavel?: string; grupo?: string; status?: string };
  focoFeed: PostParaFocar;
};

const valores: { [K in keyof ValoresIniciais]?: ValoresIniciais[K] | null } = {};

export function definirValorInicial<K extends keyof ValoresIniciais>(chave: K, valor: ValoresIniciais[K] | null) {
  valores[chave] = valor;
}

// Lê e limpa (a próxima abertura começa sem).
export function tomarValorInicial<K extends keyof ValoresIniciais>(chave: K): ValoresIniciais[K] | null {
  const v = valores[chave] ?? null;
  valores[chave] = null;
  return v as ValoresIniciais[K] | null;
}

export const espiarValorInicial = <K extends keyof ValoresIniciais>(chave: K) => (valores[chave] ?? null) as ValoresIniciais[K] | null;
