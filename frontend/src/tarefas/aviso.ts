// Aviso curto no canto da tela (some sozinho). DOM puro: funciona mesmo sem
// nenhuma ilha React montada. Classes em static/css/tarefas.css.
// Com `acao` (ex.: "Desfazer", 2026-12-14) ganha um botão e fica um pouco mais.
const DURACAO_MS = 4000;
const DURACAO_COM_ACAO_MS = 6000;

export type AcaoAviso = { rotulo: string; aoClicar: () => void };

export function mostrarAviso(texto: string, tipo: "info" | "erro" = "info", acao?: AcaoAviso) {
  document.querySelector(".tarefa-aviso")?.remove();
  const aviso = document.createElement("div");
  aviso.className = `tarefa-aviso tarefa-aviso-${tipo}`;
  aviso.setAttribute("role", tipo === "erro" ? "alert" : "status");
  const span = document.createElement("span");
  span.textContent = texto;
  aviso.appendChild(span);
  if (acao) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "tarefa-aviso-acao";
    botao.textContent = acao.rotulo;
    botao.addEventListener("click", () => { aviso.remove(); acao.aoClicar(); });
    aviso.appendChild(botao);
  }
  document.body.appendChild(aviso);
  setTimeout(() => aviso.remove(), acao ? DURACAO_COM_ACAO_MS : DURACAO_MS);
}
