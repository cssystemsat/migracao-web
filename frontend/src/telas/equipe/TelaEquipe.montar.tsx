import { montarIlha } from "../../ilhas";
import { TelaEquipe } from "./TelaEquipe";

// Chamado pelo roteador (static/js/navegacao.js) a cada abertura da tela:
// `key` novo recarrega os dados, como a tela antiga fazia.
export function montarEquipe(container: Element, usuarioId?: string) {
  montarIlha(container, <TelaEquipe key={`${usuarioId || ""}-${Date.now()}`} usuarioId={usuarioId || undefined} />);
}
