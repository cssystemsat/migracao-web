import { montarIlha } from "../../ilhas";
import { TelaDashboardCrm } from "./TelaDashboardCrm";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// render de novo = busca os dados de novo.
export function montarDashboardCrm(container: Element) {
  montarIlha(container, <TelaDashboardCrm key={Date.now()} />);
}
