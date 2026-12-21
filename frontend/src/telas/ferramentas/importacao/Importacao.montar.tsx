import { montarIlha } from "../../../ilhas";
import { Atalhos } from "./Atalhos";
import { CentralImportacao } from "./CentralImportacao";
import { ImportacaoConsulta } from "./ImportacaoConsulta";

// Central de Importação, Área de Importação e Consulta e Operações em massa
// (2026-12-21). O roteador (ILHAS_REACT_POR_SUB no static/js/navegacao.js)
// chama a cada abertura da sub-tela.

export function montarCentralImportacao(container: Element) {
  montarIlha(container, <CentralImportacao />);
}

// `entrada` muda a cada abertura: a Saída começa limpa, como antes; o login
// e o resto do formulário continuam.
let entradas = 0;
export function montarImportacaoConsulta(container: Element) {
  entradas += 1;
  montarIlha(container, <ImportacaoConsulta entrada={entradas} />);
}

// `versao` só muda quando a tela é aberta pelo card (window.limparAtalhos):
// começa sem login e sem lista. Voltar/Avançar mantém o que estava.
export function montarAtalhos(container: Element, versao: number) {
  montarIlha(container, <Atalhos key={versao} />);
}
