// Carregada sob demanda pelo main.tsx (window.abrirModalTarefa etc.). A
// raiz dos modais é montada pela própria pilha (modais.ts) no 1º pedido.
export {
  abrirCentralTarefas as ponteAbrirCentralTarefas,
  abrirDetalhesTarefa as ponteAbrirDetalhesTarefa,
  abrirModalTarefa as ponteAbrirModalTarefa,
} from "./acoes";
