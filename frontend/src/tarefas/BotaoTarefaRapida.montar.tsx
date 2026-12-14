import { montarIlha } from "../ilhas";
import { BotaoTarefaRapida, type OpcoesTarefaRapidaFicha } from "./BotaoTarefaRapida";

// Chamado pelo cabeçalho da Ficha (static/js/ficha.js) a cada redesenho.
export function montarTarefaRapidaFicha(container: Element, opcoes: OpcoesTarefaRapidaFicha) {
  montarIlha(container, <BotaoTarefaRapida {...opcoes} />);
}
