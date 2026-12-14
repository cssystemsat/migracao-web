import { montarIlha } from "../../ilhas";
import { TagsRadar } from "./TagsRadar";

// Chamado pelo cabeçalho da Ficha (static/js/ficha.js) a cada redesenho.
export function montarTagsRadar(container: Element, clienteId: number) {
  montarIlha(container, <TagsRadar key={clienteId} clienteId={clienteId} />);
}
