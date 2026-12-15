import { desmontarIlha, montarIlha } from "../../ilhas";
import { BotaoContato, type Variante } from "./BotaoContato";
import type { ItemContato } from "./dados";

// Ponte para as telas em JS comum (hoje só o cabeçalho da Ficha,
// static/js/ficha.js): window.montarBotaoContato(container, opcoes). A Ficha
// redesenha o cabeçalho criando um container novo; a raiz do anterior é
// desmontada aqui para não ficar viva fora da tela.
export type OpcoesBotaoContato = {
  clienteId: number; variante?: Variante; aoMudar?: (estado: ItemContato) => void;
};

let containerAtual: Element | null = null;

export function montarBotaoContato(container: Element, opcoes: OpcoesBotaoContato) {
  if (containerAtual && containerAtual !== container) desmontarIlha(containerAtual);
  containerAtual = container;
  montarIlha(container, (
    <BotaoContato item={{ cliente_id: opcoes.clienteId }} variante={opcoes.variante} aoMudar={opcoes.aoMudar} />
  ));
}
