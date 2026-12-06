import { montarIlha } from "../ilhas";
import { TelaTesteReact } from "./TelaTesteReact";

export function montarTesteReact(container: Element) {
  montarIlha(container, <TelaTesteReact />);
}
