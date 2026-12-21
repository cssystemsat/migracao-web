import { montarIlha } from "../../ilhas";
import { ControleMigracao } from "./ControleMigracao";
import { DashboardMigracao } from "./DashboardMigracao";

// Cada abertura remonta a tela (key nova), então os dados vêm de novo; os
// filtros do Controle ficam guardados no módulo.
export function montarControleMigracao(container: Element) {
  montarIlha(container, <ControleMigracao key={Date.now()} />);
}

export function montarDashboardMigracao(container: Element) {
  montarIlha(container, <DashboardMigracao key={Date.now()} />);
}
