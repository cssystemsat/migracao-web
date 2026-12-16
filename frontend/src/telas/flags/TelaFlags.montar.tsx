import { montarIlha } from "../../ilhas";
import { TelaFlags } from "./TelaFlags";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// render de novo = busca os dados de novo (filtros ficam guardados em
// TelaFlags.tsx).
export function montarFlags(container: Element) {
  montarIlha(container, <TelaFlags key={Date.now()} />);
}
