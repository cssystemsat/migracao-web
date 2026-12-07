import { montarIlha } from "../../ilhas";
import { TelaContatos } from "./TelaContatos";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre.
// Filtros iniciais (card do Dashboard, "ver todos") vêm de
// window.contatosFiltrosIniciais e são consumidos aqui.
declare global {
  interface Window {
    contatosFiltrosIniciais?: { responsavel?: string; grupo?: string; status?: string } | null;
  }
}

export function montarContatos(container: Element) {
  const iniciais = window.contatosFiltrosIniciais || null;
  window.contatosFiltrosIniciais = null;
  montarIlha(container, <TelaContatos key={Date.now()} filtrosIniciais={iniciais} />);
}
