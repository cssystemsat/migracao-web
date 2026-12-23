import { StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

// Raízes React fora do roteador (as telas são rotas desde a rodada 2a): o
// sininho da topbar, o painel de tarefas e os modais avulsos abertos pelas
// pontes do window. Uma raiz por container: montar de novo não empilha.
const raizes = new WeakMap<Element, Root>();

export function montarIlha(container: Element, conteudo: ReactNode) {
  let raiz = raizes.get(container);
  if (!raiz) {
    container.replaceChildren();
    // Marca para a ordenação automática das tabelas antigas (nucleo.js) não
    // mexer nas linhas que o React controla.
    container.setAttribute("data-ilha-react", "");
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

// Modal avulso aberto pelo JS antigo (pontes do window): cria uma raiz React
// própria no <body> e a remove ao fechar. `conteudo` recebe o fechar.
export function abrirAvulso(conteudo: (fechar: () => void) => ReactNode, classe?: string) {
  const host = document.createElement("div");
  if (classe) host.className = classe;
  document.body.appendChild(host);
  const fechar = () => {
    desmontarIlha(host);
    host.remove();
  };
  montarIlha(host, conteudo(fechar));
  return fechar;
}
