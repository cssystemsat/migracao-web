import { montarIlha } from "../../ilhas";
import { TelaAppPersonalizado } from "./TelaAppPersonalizado";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre.
export function montarAppPersonalizado(container: Element) {
  montarIlha(container, <TelaAppPersonalizado key={Date.now()} />);
}
