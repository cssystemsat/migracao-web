import { StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

// Uma raiz React por container: o roteador pode chamar montarTela<Nome> de
// novo (voltar à tela) sem empilhar raízes.
const raizes = new WeakMap<Element, Root>();

export function montarIlha(container: Element, conteudo: ReactNode) {
  let raiz = raizes.get(container);
  if (!raiz) {
    container.replaceChildren();
    raiz = createRoot(container);
    raizes.set(container, raiz);
  }
  raiz.render(<StrictMode>{conteudo}</StrictMode>);
}

export function desmontarIlha(container: Element) {
  const raiz = raizes.get(container);
  if (!raiz) return;
  raiz.unmount();
  raizes.delete(container);
}
