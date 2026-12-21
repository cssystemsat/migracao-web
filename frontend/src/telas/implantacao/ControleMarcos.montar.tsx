import { montarIlha } from "../../ilhas";
import { ControleMarcos } from "./ControleMarcos";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// key nova = busca a lista de novo (filtros e visão ficam guardados no módulo).
export function montarControleMarcos(container: Element) {
  montarIlha(container, <ControleMarcos key={Date.now()} />);
}
