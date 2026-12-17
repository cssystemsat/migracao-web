import { desmontarIlha, montarIlha } from "../../ilhas";
import { TelaConfiguracoes, type PropsConfiguracoes } from "./TelaConfiguracoes";

// Chamado pelo roteador (mostrarConfigPainel em navegacao.js) a cada
// navegação dentro de Configurações; `key` nova recarrega o painel, como os
// carregar* antigos.
export function montarConfiguracoes(container: Element, props: PropsConfiguracoes) {
  montarIlha(container, <TelaConfiguracoes key={Date.now()} {...props} />);
}

// Ao sair de Configurações: a chave da API recém-criada não fica no DOM.
export function desmontarConfiguracoes(container: Element) {
  desmontarIlha(container);
}
