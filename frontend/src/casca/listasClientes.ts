// Listas de clientes já carregadas pelas telas (rodada 2b; antes
// static/js/crm.js e implantacao.js). A busca global da topbar e a Ficha
// (abas antes da API responder) leem daqui; as telas guardam a lista que
// carregaram (guardar*Cache).
import { recarregar } from "../recargas";
import { estadoNavegacao } from "./navegacao";

export type ClienteLista = { id?: number; idcentral?: string | number | null; cliente?: string | null; em_churn?: boolean; tem_migracoes?: boolean } & Record<string, unknown>;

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
export function guardarBuscaGlobalClientes(l: unknown[]) { buscaGlobal = lista(l); }
export function guardarClientesCrmCache(l: unknown[]) { crm = lista(l); }
// Controle de Marcos e Dashboard de Implantação.
export function guardarImplantacaoClientesCache(l: unknown[]) { implantacao = lista(l); buscaGlobal = implantacao; }
export function guardarClientesFaseCache(l: unknown[]) { fase = lista(l); }

// Recarregar o Controle de Marcos, se estiver aberto (depois de salvar o
// modal do cliente, importar planilha etc.).
export const carregarImplantacaoClientes = () => recarregar("controle-marcos");

// Depois de criar/editar pelo modal fora da Ficha: recarrega a lista da tela aberta.
export function recarregarListaClientesTelaAtual() {
  const tela = estadoNavegacao().rota.tela;
  if (tela === "clientes-crm") return recarregar("clientes-crm");
  if (tela === "clientes-ongoing") return recarregar("clientes-fase");
  return carregarImplantacaoClientes();
}

// Listas ativas filtram por em_churn: o registro de churn acerta o cache sem recarregar.
export function churnMarcarNoCache(clienteId: number, emChurn: boolean) {
  const c = implantacao.find((x) => x.id === clienteId);
  if (c) c.em_churn = emChurn;
}

// Para a Ficha mostrar as abas do cliente antes de /api/ficha responder.
export const listasClientesConhecidas = () => [buscaGlobal || [], implantacao, crm, fase];
