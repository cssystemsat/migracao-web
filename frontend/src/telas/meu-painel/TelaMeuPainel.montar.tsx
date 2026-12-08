import { montarIlha } from "../../ilhas";
import { TelaMeuPainel } from "./TelaMeuPainel";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre.
export function montarMeuPainel(container: Element) {
  montarIlha(container, <TelaMeuPainel key={Date.now()} />);
}
