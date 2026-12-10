import { montarIlha } from "../ilhas";
import { QuadroTarefas } from "./QuadroTarefas";

// Chamado pelo roteador (static/js/navegacao.js) ao entrar no Quadro; montado
// direto na <section id="tela-quadro-tarefas"> (o layout em crm.css usa
// seletores de filho direto). Voltar à tela recarrega sem desmontar, então
// os filtros ficam como estavam.
const recargas = new WeakMap<Element, number>();

export function montarQuadroTarefas(container: Element) {
  const recarga = (recargas.get(container) ?? -1) + 1;
  recargas.set(container, recarga);
  montarIlha(container, <QuadroTarefas recarga={recarga} />);
}
