// --- CRM ---
// O Dashboard CRM, Clientes, Churn, NPS, Flags e Projetos são telas React
// (frontend/src/telas/). Os modais de flag e de churn e as pontes que eles
// usavam aqui (retirar do quadro, ir para a aba Churn, desfazer churn) são
// React desde 2026-12-23 (frontend/src/telas/flags/api.ts e
// telas/ficha/tela/estadoFicha.ts). Aqui ficam o cache da lista de CRM →
// Clientes e as pontes que o roteador antigo usa.

let crmClientesCache = [];

// Ponte React -> antigo: cliques do Dashboard CRM (React) abrem CRM > Clientes
// filtrada. Tudo opcional; o que não vier limpa o filtro. `estagio` vazio =
// todas as etapas; `csm`/`vendedor` aceitam "__sem_csm__" / "__sem_vendedor__"
// (FILTRO_SEM_CSM / FILTRO_SEM_VENDEDOR em frontend/src/telas/dashboard-crm/dados.ts).
// O estado vai pro filtro próprio de Estado (não pra busca livre, que também
// casava nome de cliente — ex.: "MG" em "MG SETEL").
window.abrirClientesCrmFiltrados = ({ uf = "", estagio = "", csm = "", vendedor = "" } = {}) => {
  window.clientesCrmFiltrosIniciais = { busca: "", etapa: estagio || "", estado: uf, csm, vendedor };
  irParaTela("clientes-crm");
};

// A tela React guarda aqui a lista carregada: a Ficha (React) usa para mostrar
// as abas sem esperar a API (window.listasClientesConhecidas, implantacao.js).
window.guardarClientesCrmCache = (lista) => { crmClientesCache = lista || []; };

// Abre/recarrega a tela (roteador) ou só recarrega a lista mantendo os
// filtros, quando ela já está aberta (ex.: depois de salvar o modal de
// cliente, recarregarListaClientesTelaAtual).
function carregarClientesCrm() {
  if (window.recarregarClientesCrm && el("clientes-crm-raiz").hasAttribute("data-ilha-react")) {
    window.recarregarClientesCrm();
    return;
  }
  montarIlhaReact("ClientesCrm", "clientes-crm-raiz");
}

NAV_BOTOES["projetos-crm"]?.addEventListener("click", () => irParaTela("projetos-crm"));
