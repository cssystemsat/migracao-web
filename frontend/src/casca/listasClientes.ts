// Listas de clientes já carregadas pelas telas (rodada 2b; antes
// static/js/crm.js e implantacao.js). A busca global da topbar e a Ficha
// (abas antes da API responder) leem daqui. As telas devolvem a lista pelas
// pontes window.guardar*Cache (viram imports na rodada 3).
import { estadoNavegacao, irParaTela } from "./navegacao";

type ClienteLista = { id?: number; idcentral?: string | number | null; cliente?: string | null; em_churn?: boolean } & Record<string, unknown>;

declare global {
  interface Window {
    recarregarClientesFase?: () => void;
    recarregarControleMarcos?: () => void;
  }
}

let buscaGlobal: ClienteLista[] | null = null;
let implantacao: ClienteLista[] = [];
let crm: ClienteLista[] = [];
let fase: ClienteLista[] = [];

const lista = (l: unknown[] | null | undefined) => (l || []) as ClienteLista[];

// Clientes da busca global: lista já carregada por alguma tela ou /api/clientes.
let carregando: Promise<ClienteLista[]> | null = null;
export async function clientesDaBusca(): Promise<ClienteLista[]> {
  if (buscaGlobal) return buscaGlobal;
  if (implantacao.length) return (buscaGlobal = implantacao);
  carregando ??= fetch("/api/clientes")
    .then((r) => r.json())
    .then((d: { ok?: boolean; clientes?: ClienteLista[] }) => (buscaGlobal = d.ok ? (d.clientes || []) : []))
    .catch(() => [] as ClienteLista[])
    .finally(() => { carregando = null; });
  return carregando;
}
export const buscaJaCarregada = () => buscaGlobal !== null;

// O Dashboard já busca /api/clientes: guarda para a busca não reler.
window.guardarBuscaGlobalClientes = (l: unknown[]) => { buscaGlobal = lista(l); };
window.guardarClientesCrmCache = (l: unknown[]) => { crm = lista(l); };
// Controle de Marcos e Dashboard de Implantação.
window.guardarImplantacaoClientesCache = (l: unknown[]) => { implantacao = lista(l); buscaGlobal = implantacao; };
window.guardarClientesFaseCache = (l: unknown[]) => { fase = lista(l); };

// Recarregar o Controle de Marcos, se estiver aberto (depois de salvar o
// modal do cliente, importar planilha etc.).
window.carregarImplantacaoClientes = () => window.recarregarControleMarcos?.();

// Depois de criar/editar pelo modal fora da Ficha: recarrega a lista da tela aberta.
window.recarregarListaClientesTelaAtual = () => {
  const tela = estadoNavegacao().rota.tela;
  if (tela === "clientes-crm") return window.recarregarClientesCrm?.();
  if (tela === "clientes-ongoing") return window.recarregarClientesFase?.();
  return window.carregarImplantacaoClientes?.();
};

// Listas ativas filtram por em_churn: o registro de churn acerta o cache sem recarregar.
window.churnMarcarNoCache = (clienteId: number, emChurn: boolean) => {
  const c = implantacao.find((x) => x.id === clienteId);
  if (c) c.em_churn = emChurn;
};

// Para a Ficha mostrar as abas do cliente antes de /api/ficha responder.
window.listasClientesConhecidas = () => [buscaGlobal || [], implantacao, crm, fase] as never;

// Cliques do Dashboard CRM abrem CRM → Clientes filtrada. O que não vier
// limpa o filtro; `estagio` vazio = todas as etapas. O estado vai no filtro
// próprio de Estado (não na busca livre, que casava nome de cliente).
type FiltroDashboardCrm = { uf?: string; estagio?: string; csm?: string; vendedor?: string };
window.abrirClientesCrmFiltrados = ({ uf = "", estagio = "", csm = "", vendedor = "" }: FiltroDashboardCrm = {}) => {
  window.clientesCrmFiltrosIniciais = { busca: "", etapa: estagio || "", estado: uf, csm, vendedor };
  irParaTela("clientes-crm");
};
