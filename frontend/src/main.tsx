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
    montarTelaChurn?: MontarTela;
    montarTelaDashboardCrm?: MontarTela;
    montarTelaContatos?: MontarTela;
    montarTelaAppPersonalizado?: MontarTela;
    montarTelaMeuPainel?: MontarTela;
  }
}

window.montarTelaChurn = async (container) => {
  const { montarChurn } = await import("./telas/churn/TelaChurn.montar");
  montarChurn(container);
};

window.montarTelaDashboardCrm = async (container) => {
  const { montarDashboardCrm } = await import("./telas/dashboard-crm/TelaDashboardCrm.montar");
  montarDashboardCrm(container);
};

window.montarTelaContatos = async (container) => {
  const { montarContatos } = await import("./telas/contatos/TelaContatos.montar");
  montarContatos(container);
};

window.montarTelaAppPersonalizado = async (container) => {
  const { montarAppPersonalizado } = await import("./telas/app-personalizado/TelaAppPersonalizado.montar");
  montarAppPersonalizado(container);
};

// Meu painel: tela inicial ("/").
window.montarTelaMeuPainel = async (container) => {
  const { montarMeuPainel } = await import("./telas/meu-painel/TelaMeuPainel.montar");
  montarMeuPainel(container);
};

window.dispatchEvent(new Event("ilhas-react-prontas"));

export {};
