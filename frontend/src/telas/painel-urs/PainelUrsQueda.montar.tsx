import { montarIlha } from "../../ilhas";
import { PainelUrsQueda } from "./PainelUrsQueda";

// Chamado por static/js/dashboard.js (coluna lateral do Dashboard inicial).
export function montarPainelUrsQueda(container: Element) {
  const responsavel = document.body.dataset.usuarioResponsavel || "";
  if (!responsavel) {
    container.replaceChildren();
    return;
  }
  montarIlha(container, <PainelUrsQueda key={Date.now()} responsavel={responsavel} />);
}
