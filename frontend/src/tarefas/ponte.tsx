import { montarIlha } from "../ilhas";
import { abrirDetalhesTarefa, abrirModalTarefa } from "./acoes";
import { ModaisTarefas } from "./ModaisTarefas";
import type { OpcoesModalTarefa } from "./modais";
import type { Tarefa } from "./tipos";

// Carregada sob demanda pelo main.tsx (window.abrirModalTarefa etc.). Monta,
// uma vez, a raiz React que desenha os modais de tarefa.
let montado = false;
function garantirRaiz() {
  if (montado) return;
  const raiz = document.createElement("div");
  raiz.id = "tarefas-modais-raiz";
  document.body.appendChild(raiz);
  montarIlha(raiz, <ModaisTarefas />);
  montado = true;
}

export function ponteAbrirModalTarefa(opcoes?: OpcoesModalTarefa) {
  garantirRaiz();
  abrirModalTarefa(opcoes);
}

export function ponteAbrirDetalhesTarefa(tarefa: Tarefa | number | string, aoMudar?: () => void) {
  garantirRaiz();
  return abrirDetalhesTarefa(tarefa, aoMudar);
}
