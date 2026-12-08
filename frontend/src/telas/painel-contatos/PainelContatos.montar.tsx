import { montarIlha } from "../../ilhas";
import { PainelContatos } from "./PainelContatos";

// Chamado por static/js/dashboard.js (coluna lateral do Dashboard inicial).
export function montarPainelContatos(container: Element) {
  const responsavel = document.body.dataset.usuarioResponsavel || "";
  if (!responsavel) {
    container.replaceChildren();
    return;
  }
  montarIlha(container, <PainelContatos key={Date.now()} responsavel={responsavel} />);
}
