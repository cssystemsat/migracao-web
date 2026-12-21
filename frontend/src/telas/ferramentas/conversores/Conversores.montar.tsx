import { montarIlha } from "../../../ilhas";
import { CONVERSORES, type TipoConversor } from "./configs";
import { ConversorPlanilha } from "./Conversor";
import { ConversorKml } from "../kml/ConversorKml";

// Os 7 conversores de planilha da Central de Importação. O roteador
// (ILHAS_REACT_POR_SUB no static/js/navegacao.js) chama a cada abertura da
// sub-tela; `versao` só muda quando a tela é aberta pelo card
// (window.limparConversorPlanilha), que começa um conversor limpo. Voltar e
// avançar no navegador mantém o que estava, como na versão antiga.
export function montarConversorKml(container: Element, versao: number) {
  montarIlha(container, <ConversorKml key={versao} />);
}

export function montarConversorPlanilha(container: Element, tipo: TipoConversor, versao: number) {
  const config = CONVERSORES[tipo];
  if (!config) return;
  montarIlha(container, <ConversorPlanilha key={`${tipo}-${versao}`} config={config} />);
}
