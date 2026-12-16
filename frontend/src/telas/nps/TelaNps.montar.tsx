import { montarIlha } from "../../ilhas";
import { limparCacheDashboardNps } from "./DashboardNps";
import { TelaNps } from "./TelaNps";

// Chamado pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// render de novo = busca os dados de novo (período e filtros ficam guardados
// em TelaNps.tsx, estadoGuardado).
export function montarNps(container: Element) {
  limparCacheDashboardNps();
  montarIlha(container, <TelaNps key={Date.now()} />);
}
