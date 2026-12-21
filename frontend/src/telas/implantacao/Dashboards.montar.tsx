import { montarIlha } from "../../ilhas";
import { DashboardImplantacao } from "./DashboardImplantacao";
import { DashboardOnboarding } from "./DashboardOnboarding";

// Chamados pelo roteador (static/js/navegacao.js) toda vez que a tela abre:
// key nova = dados de novo (o período do Dashboard de Implantação fica
// guardado no módulo).
export function montarDashboardImplantacao(container: Element) {
  montarIlha(container, <DashboardImplantacao key={Date.now()} />);
}

export function montarDashboardOnboarding(container: Element) {
  montarIlha(container, <DashboardOnboarding key={Date.now()} />);
}
