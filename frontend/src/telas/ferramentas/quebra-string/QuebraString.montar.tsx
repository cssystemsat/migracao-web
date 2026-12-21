import { montarIlha } from "../../../ilhas";
import { QuebraString } from "./QuebraString";

// Ferramentas → Quebra-String (2026-12-21), num pacote próprio por causa do
// tamanho do motor. O roteador (ILHAS_REACT_POR_SUB no static/js/navegacao.js)
// chama a cada abertura; sem `key` nova, o que foi colado continua ao voltar,
// como na versão antiga.
export function montarQuebraString(container: Element) {
  montarIlha(container, <QuebraString />);
}
