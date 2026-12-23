// Navegação do app pelo React Router (rodada 2a). O roteador é criado no
// main.tsx (criarRoteador, rotas.tsx) e guardado aqui para quem não é
// componente (stores como o da Ficha, o JS antigo pela ponte window.navegarApp).
// Sem roteador (testes de unidade), escreve direto no history, no mesmo
// formato que o React Router usa ({ usr: estado }).

export type OpcoesNavegar = { replace?: boolean; state?: unknown };

type RoteadorNavegavel = { navigate: (para: string, opcoes?: OpcoesNavegar) => unknown };

let roteador: RoteadorNavegavel | null = null;

export function definirRoteador(r: RoteadorNavegavel | null) {
  roteador = r;
}

export function navegar(caminho: string, opcoes: OpcoesNavegar = {}) {
  if (roteador) {
    void roteador.navigate(caminho, opcoes);
    return;
  }
  const estado = { usr: opcoes.state ?? null };
  if (opcoes.replace) history.replaceState(estado, "", caminho);
  else history.pushState(estado, "", caminho);
}

// Estado guardado na entrada atual do histórico (o `state` do navegar).
export function estadoDaEntrada<T = Record<string, unknown>>(): Partial<T> {
  const usr = (history.state as { usr?: unknown } | null)?.usr;
  return usr && typeof usr === "object" ? (usr as Partial<T>) : {};
}
