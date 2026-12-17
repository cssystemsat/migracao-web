import { montarIlha } from "../../ilhas";
import { TelaMinhaConta } from "./TelaMinhaConta";

// Chamado pelo roteador (navegacao.js) a cada abertura: `key` novo recarrega.
export function montarMinhaConta(container: Element) {
  const login = container.getAttribute("data-login") || "";
  montarIlha(container, <TelaMinhaConta key={Date.now()} loginInicial={login} />);
}
