import { montarIlha } from "../../ilhas";
import { TelaDashboard } from "./TelaDashboard";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// key nova = indicadores, cards e painéis buscados de novo.
export function montarDashboard(container: Element) {
  montarIlha(container, <TelaDashboard key={Date.now()} />);
}
