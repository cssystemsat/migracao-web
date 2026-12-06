// Entrada do build (static/dist/). Registra as telas React como funções
// globais window.montarTela<Nome>(container), que o roteador atual
// (static/js/navegacao.js, montarIlhaReact) chama ao abrir a tela.
//
// Este arquivo vai em toda página, então fica mínimo: o React e a tela só
// são baixados (import dinâmico) quando a tela é aberta. Ele é
// type="module" e roda depois dos <script> comuns; por isso avisa com o
// evento "ilhas-react-prontas" quando as funções já existem.

type MontarTela = (container: Element) => Promise<void>;

declare global {
  interface Window {
    montarTelaTesteReact?: MontarTela;
  }
}

window.montarTelaTesteReact = async (container) => {
  const { montarTesteReact } = await import("./telas/TelaTesteReact.montar");
  montarTesteReact(container);
};

window.dispatchEvent(new Event("ilhas-react-prontas"));

export {};
