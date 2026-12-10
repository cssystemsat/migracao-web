import { montarIlha } from "../ilhas";
import { ModaisTarefas } from "./ModaisTarefas";

// Raiz React própria dos modais de tarefa, presa ao <body>. Montada pela
// pilha (modais.ts) no primeiro pedido.
let montada = false;
export function montarRaizModais() {
  if (montada) return;
  montada = true;
  const raiz = document.createElement("div");
  raiz.id = "tarefas-modais-raiz";
  document.body.appendChild(raiz);
  montarIlha(raiz, <ModaisTarefas />);
}
