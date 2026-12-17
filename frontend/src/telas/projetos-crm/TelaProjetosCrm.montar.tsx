import { montarIlha } from "../../ilhas";
import { TelaProjetosCrm } from "./TelaProjetosCrm";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// render de novo = busca os projetos de novo (filtros ficam guardados em
// TelaProjetosCrm.tsx).
export function montarProjetosCrm(container: Element) {
  montarIlha(container, <TelaProjetosCrm key={Date.now()} />);
}
