// Aviso curto no canto da tela (some sozinho). DOM puro: funciona mesmo sem
// nenhuma ilha React montada. Classes em static/css/tarefas.css.
const DURACAO_MS = 4000;

export function mostrarAviso(texto: string, tipo: "info" | "erro" = "info") {
  document.querySelector(".tarefa-aviso")?.remove();
  const aviso = document.createElement("div");
  aviso.className = `tarefa-aviso tarefa-aviso-${tipo}`;
  aviso.setAttribute("role", tipo === "erro" ? "alert" : "status");
  aviso.textContent = texto;
  document.body.appendChild(aviso);
  setTimeout(() => aviso.remove(), DURACAO_MS);
}
