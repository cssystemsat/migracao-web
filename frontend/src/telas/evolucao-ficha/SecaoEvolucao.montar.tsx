import { desmontarIlha, montarIlha } from "../../ilhas";
import type { PeriodoUrs } from "./dados";
import { SecaoEvolucao } from "./SecaoEvolucao";

// Chamado por static/js/ficha.js (Visão Geral) e static/js/urs.js (troca do
// período no card "URs"). A Visão Geral é redesenhada a cada troca de aba,
// criando um container novo: a raiz do container anterior é desmontada aqui
// pra não ficar viva (com fetch pendente) fora da tela.
let containerAtual: Element | null = null;

export type OpcoesEvolucao = { clienteId: number; periodoUrs: PeriodoUrs; recargaHealth?: number };

export function montarSecaoEvolucao(container: Element, opcoes: OpcoesEvolucao) {
  if (containerAtual && containerAtual !== container) desmontarIlha(containerAtual);
  containerAtual = container;
  montarIlha(container, <SecaoEvolucao clienteId={opcoes.clienteId} periodoUrs={opcoes.periodoUrs}
    recargaHealth={opcoes.recargaHealth} />);
}
