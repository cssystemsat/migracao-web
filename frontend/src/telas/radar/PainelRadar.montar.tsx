import { montarIlha } from "../../ilhas";
import { PainelRadar } from "./PainelRadar";

// Configurações → Integrações → Radar (static/js/config-integracoes.js).
export function montarPainelRadar(container: Element) {
  montarIlha(container, <PainelRadar key={Date.now()} />);
}
