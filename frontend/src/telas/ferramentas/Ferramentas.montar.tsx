import { montarIlha } from "../../ilhas";
import { Comandos } from "./Comandos";
import { SyncPlanilha } from "./SyncPlanilha";

// Sub-telas de Ferramentas em React (2026-12-21). O roteador
// (static/js/navegacao.js, ILHAS_REACT_POR_SUB) chama a cada abertura. Sem
// `key` nova: o que estava na tela (saldo da SMS Market, envio em massa em
// andamento, prévia da sincronização) continua ao voltar, como na versão antiga.
export function montarComandos(container: Element) {
  montarIlha(container, <Comandos />);
}

export function montarSyncPlanilha(container: Element) {
  montarIlha(container, <SyncPlanilha />);
}
