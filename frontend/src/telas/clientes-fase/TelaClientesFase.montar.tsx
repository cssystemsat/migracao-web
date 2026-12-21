import { montarIlha } from "../../ilhas";
import { TelaClientesFase, type Fase } from "./TelaClientesFase";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// render de novo = busca a lista de novo (filtros e ordem ficam guardados).
export function montarClientesFase(container: Element, fase: Fase) {
  montarIlha(container, <TelaClientesFase key={Date.now()} fase={fase} />);
}
