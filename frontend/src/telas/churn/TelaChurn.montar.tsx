import { montarIlha } from "../../ilhas";
import { TelaChurn } from "./TelaChurn";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// render de novo = busca os dados de novo.
export function montarChurn(container: Element) {
  montarIlha(container, <TelaChurn key={Date.now()} />);
}
