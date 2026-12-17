import { montarIlha } from "../../ilhas";
import { iniciarSininho } from "./estado";
import { Sininho } from "./Sininho";
import { TelaNotificacoes } from "./TelaNotificacoes";

// Página /notificacoes: montada pelo roteador (static/js/navegacao.js) a cada
// abertura; `key` novo recarrega (o cache do módulo mostra a lista na hora).
export function montarNotificacoes(container: Element) {
  montarIlha(container, <TelaNotificacoes key={Date.now()} />);
}

// Sininho da topbar: montado uma vez, ao carregar o bundle (main.tsx).
export function montarSininho(container: Element) {
  montarIlha(container, <Sininho />);
  iniciarSininho();
}
