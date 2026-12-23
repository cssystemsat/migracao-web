// --- CLIENTES (listas em cache) ---
// O Controle de Marcos, os dashboards, o modal de cadastro do cliente e a
// Ficha são React (frontend/src/telas/). Aqui ficam os caches das listas de
// clientes que as telas React devolvem (busca global da topbar e as abas da
// Ficha antes da API responder) e o recarregar da lista da tela aberta.

let implantacaoClientesCache = [];

// Recarregar o Controle (depois de salvar o modal de cliente, importar
// planilha etc.): pede à tela React, se estiver montada.
function carregarImplantacaoClientes() {
  if (typeof window.recarregarControleMarcos === "function") window.recarregarControleMarcos();
}

// A tela React (Controle de Marcos e Dashboard de Implantação) devolve a lista
// de /api/clientes: a Ficha e a busca global da topbar leem daqui.
function guardarImplantacaoClientesCache(lista) {
  implantacaoClientesCache = lista || [];
  buscaGlobalClientes = implantacaoClientesCache;
}

// Depois de criar/editar pelo modal fora da Ficha: recarrega a lista da tela
// em que a pessoa está (chamado pelo modal React, telas/config-ficha/abrirConfig.ts).
async function recarregarListaClientesTelaAtual() {
  if (telaNavAtual === "clientes-crm") return carregarClientesCrm();
  if (telaNavAtual === "clientes-ongoing") return window.recarregarClientesFase?.();
  return carregarImplantacaoClientes();
}

// Ongoing → Clientes em Ongoing (React) preenche pela ponte
// window.guardarClientesFaseCache.
let clientesFaseCache = [];
function guardarClientesFaseCache(lista) {
  clientesFaseCache = lista || [];
}

// Listas ativas filtram por em_churn: o registro de churn (React) acerta o
// cache sem recarregar tudo.
function churnMarcarNoCache(clienteId, emChurn) {
  const c = implantacaoClientesCache.find((x) => x.id === clienteId);
  if (c) c.em_churn = emChurn;
}

// Listas já carregadas, para a Ficha (React) mostrar as abas do cliente antes
// de /api/ficha responder.
window.listasClientesConhecidas = () => [buscaGlobalClientes, implantacaoClientesCache, crmClientesCache, clientesFaseCache];
