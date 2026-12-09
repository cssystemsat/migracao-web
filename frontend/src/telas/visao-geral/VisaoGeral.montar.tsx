import { desmontarIlha, montarIlha } from "../../ilhas";
import type { PropsVisaoGeral } from "./tipos";
import { VisaoGeral } from "./VisaoGeral";

// Chamado por static/js/ficha.js a cada mudança (dados em segundo plano,
// troca de período). A Visão Geral é redesenhada a cada troca de aba num
// container novo: a raiz do anterior é desmontada aqui. A `key` por cliente
// zera o estado interno (página do NPS, chamado aberto) ao trocar de cliente.
let containerAtual: Element | null = null;

export function montarVisaoGeral(container: Element, props: PropsVisaoGeral) {
  if (containerAtual && containerAtual !== container) desmontarIlha(containerAtual);
  containerAtual = container;
  montarIlha(container, <VisaoGeral key={props.clienteId} {...props} />);
}
