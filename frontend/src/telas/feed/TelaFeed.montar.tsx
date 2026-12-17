import { montarIlha } from "../../ilhas";
import { TelaFeed, type PostParaFocar } from "./TelaFeed";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// `key` novo recarrega tudo, como a tela antiga fazia. A publicação a
// destacar (clique numa notificação) vem de window.feedPostParaFocar,
// gravada pelo clique na notificação (telas/notificacoes/dados.ts) e
// consumida aqui.
declare global {
  interface Window {
    feedPostParaFocar?: PostParaFocar | null;
  }
}

export function montarFeed(container: Element) {
  const foco = window.feedPostParaFocar || null;
  window.feedPostParaFocar = null;
  montarIlha(container, <TelaFeed key={Date.now()} postParaFocar={foco} />);
}
