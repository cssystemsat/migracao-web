import { useSyncExternalStore } from "react";
import { lerRespostaJson } from "../../../api";
import { dataLocalIso } from "../historicoDados";
import { invalidarEventos } from "../registros";

// Objetivos de Implantação da Ficha (aba Implantação). Antes em
// static/js/ficha-abas.js + o estado em implantacao.js.
//
// O rascunho é do cliente aberto e sobrevive à troca de aba (só reinicia ao
// abrir outro cliente). Toda alteração salva sozinha: 600 ms sem mudança nova
// disparam o PUT; com um PUT no ar, a mudança seguinte espera ele terminar e
// salva de novo (nunca dois ao mesmo tempo, senão objetivo novo duplicava).
// Objetivo/sub-atividade novos nascem com id temporário e ganham o id real na
// resposta (aplicarIdsReais).

export type Subatividade = { id: string | number; texto: string; feito: boolean; concluido_em?: string };
export type Objetivo = {
  id: string | number;
  nome: string;
  ordem?: number;
  feito: boolean;
  concluido_em?: string;
  prazo_dias?: number | null;
  origem_template_id?: number | null;
  universal?: boolean;
  itens: Subatividade[];
  dias_impedimento?: number;
  prazo_ajustado_dias?: number;
  impedimentos_ativos?: number;
};
export type ClienteObjetivos = {
  id: number;
  objetivos_implantacao_detalhados?: Objetivo[] | null;
  objetivos_implantacao?: { id?: string | number; texto?: string; feito?: boolean }[] | null;
};
export type TemplateObjetivo = { id: number; nome: string; prazo_dias?: number | null; itens?: { texto: string }[] };
export type Impedimento = {
  id: number;
  categoria: string;
  responsabilidade: string;
  status: string;
  data_inicio?: string | null;
  data_resolucao?: string | null;
  descricao?: string | null;
  proxima_acao?: string | null;
};

export const RESPONSABILIDADE_ROTULOS: Record<string, string> = { cliente: "Cliente", systemsat: "Systemsat", terceiro: "Terceiro" };

// Mesmo formato do novoIdItemMarco do implantacao.js (o servidor reconhece
// o prefixo "x-" como id novo).
export function novoId() {
  return `x-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function hojeIso() {
  return dataLocalIso(Date.now());
}

// Conclusão do objetivo é sempre manual e independente das sub-atividades
// (decisão do Dashboard de Implantação, ver docs/HISTORICO_DECISOES.md).
export const objetivoFeito = (o: Objetivo) => o.feito === true;

export function rascunhoDoCliente(cliente: ClienteObjetivos): Objetivo[] {
  const detalhados = cliente.objetivos_implantacao_detalhados;
  if (Array.isArray(detalhados)) {
    return detalhados.map((o) => ({ ...o, itens: (o.itens || []).map((s) => ({ ...s })) }));
  }
  return (cliente.objetivos_implantacao || []).map((o, ordem) => ({
    id: o.id || novoId(),
    nome: o.texto || "",
    ordem,
    feito: o.feito === true,
    origem_template_id: null,
    itens: [],
  }));
}

export function resumoProgresso(objetivos: Objetivo[]) {
  let objetivosConcluidos = 0;
  let totalSubatividades = 0;
  let subatividadesConcluidas = 0;
  let acumulado = 0;
  objetivos.forEach((o) => {
    const itens = o.itens || [];
    const concluidas = itens.filter((s) => s.feito).length;
    totalSubatividades += itens.length;
    subatividadesConcluidas += concluidas;
    if (objetivoFeito(o)) objetivosConcluidos += 1;
    acumulado += objetivoFeito(o) ? 1 : itens.length ? concluidas / itens.length : 0;
  });
  return {
    objetivosConcluidos,
    totalObjetivos: objetivos.length,
    subatividadesConcluidas,
    totalSubatividades,
    percentual: objetivos.length ? Math.round(acumulado / objetivos.length * 100) : 0,
  };
}

// Troca os ids temporários pelos reais no rascunho AO VIVO: "enviados" é o
// clone exato do que foi no PUT (mesma ordem da resposta) e só serve para
// casar posição a posição; o rascunho pode ter mudado enquanto o PUT estava
// no ar e essas mudanças ficam.
export function aplicarIdsReais(rascunho: Objetivo[], enviados: Objetivo[], recebidos: Objetivo[]) {
  const mapa = new Map<string, string | number>();
  enviados.forEach((enviado, i) => {
    const recebido = recebidos[i];
    if (!recebido) return;
    if (String(enviado.id) !== String(recebido.id)) mapa.set(String(enviado.id), recebido.id);
    (enviado.itens || []).forEach((item, j) => {
      const itemRecebido = (recebido.itens || [])[j];
      if (itemRecebido && String(item.id) !== String(itemRecebido.id)) mapa.set(String(item.id), itemRecebido.id);
    });
  });
  if (!mapa.size) return { rascunho, mapa };
  const trocar = <T extends { id: string | number }>(x: T): T => (mapa.has(String(x.id)) ? { ...x, id: mapa.get(String(x.id))! } : x);
  return {
    rascunho: rascunho.map((o) => ({ ...trocar(o), itens: (o.itens || []).map(trocar) })),
    mapa,
  };
}

// Chave estável para o React: o id temporário continua valendo depois que o
// objetivo/sub-atividade ganha o id real (senão o campo em edição era
// recriado e perdia o foco no meio da digitação).
const chaves = new Map<string, string>();
export const chaveDe = (id: string | number) => chaves.get(String(id)) ?? String(id);

export function previsaoConclusao(prazoTexto: string, hoje = new Date()) {
  const dias = Number(prazoTexto);
  if (!prazoTexto.trim() || !Number.isInteger(dias) || dias <= 0 || dias > 3650) return "";
  const data = new Date(hoje);
  data.setHours(0, 0, 0, 0);
  data.setDate(data.getDate() + dias);
  return `Previsão de conclusão: ${data.toLocaleDateString("pt-BR")} (${dias} dias a partir de hoje).`;
}

export function objetivoDeTemplate(t: TemplateObjetivo, ordem: number): Objetivo {
  return {
    id: novoId(),
    nome: t.nome,
    ordem,
    feito: false,
    concluido_em: "",
    prazo_dias: t.prazo_dias ?? null,
    origem_template_id: t.id,
    itens: (t.itens || []).map((s) => ({ id: novoId(), texto: s.texto, feito: false, concluido_em: "" })),
  };
}

// ---------------------------------------------------------------------------
// Store do cliente aberto.

type Estado = {
  clienteId: number | null;
  rascunho: Objetivo[];
  alterado: boolean;
  salvando: boolean;
  erro: boolean;
  emEdicao: ReadonlySet<string>;
};

let estado: Estado = { clienteId: null, rascunho: [], alterado: false, salvando: false, erro: false, emEdicao: new Set() };
let origem: ClienteObjetivos | null = null;
let aoSalvarExterno: ((lista: Objetivo[]) => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let reSalvarPendente = false;
let reSalvarFecharId: string | null = null;
const ouvintes = new Set<() => void>();

function definir(parcial: Partial<Estado>) {
  estado = { ...estado, ...parcial };
  ouvintes.forEach((f) => f());
}

export function useObjetivos() {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => estado);
}

export const estadoObjetivos = () => estado;

// Chamado a cada montagem da aba. Só reinicia o rascunho ao trocar de cliente.
export function iniciarObjetivos(cliente: ClienteObjetivos, aoSalvar?: (lista: Objetivo[]) => void) {
  aoSalvarExterno = aoSalvar ?? null;
  if (estado.clienteId === cliente.id) return;
  reiniciar(cliente);
}

function reiniciar(cliente: ClienteObjetivos) {
  if (timer) { clearTimeout(timer); timer = null; }
  origem = cliente;
  impedimentosAbertos.clear();
  impedimentosCache.clear();
  chaves.clear();
  definir({ clienteId: cliente.id, rascunho: rascunhoDoCliente(cliente), alterado: false, erro: false, emEdicao: new Set() });
}

// Sair da aba Implantação (podeSairDaAbaFicha, pelo shim
// confirmarDescartarObjetivosImplantacao do ficha.js).
export function podeSairObjetivos() {
  if (estado.salvando) {
    alert("Aguarde o salvamento dos objetivos de Implantação terminar.");
    return false;
  }
  if (!estado.alterado) return true;
  if (!confirm("Há alterações nos objetivos de Implantação que ainda não foram salvas. Descartar?")) return false;
  if (origem) reiniciar(origem);
  return true;
}

// Toda alteração passa por aqui.
export function mudarObjetivos(fn: (lista: Objetivo[]) => Objetivo[]) {
  definir({ rascunho: fn(estado.rascunho), alterado: true, erro: false });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void salvarObjetivos(); }, 600);
}

export function mudarObjetivo(id: string | number, fn: (o: Objetivo) => Objetivo) {
  mudarObjetivos((lista) => lista.map((o) => (String(o.id) === String(id) ? fn(o) : o)));
}

export function editarObjetivo(id: string | number) {
  definir({ emEdicao: new Set([...estado.emEdicao, String(id)]) });
}

function semEdicao(id: string | number) {
  const nova = new Set(estado.emEdicao);
  nova.delete(String(id));
  return nova;
}

export function excluirObjetivo(o: Objetivo) {
  if (!confirm(`Excluir o objetivo "${o.nome}" e todas as suas sub-atividades?`)) return;
  definir({ emEdicao: semEdicao(o.id) });
  mudarObjetivos((lista) => lista.filter((x) => x.id !== o.id));
}

export function adicionarObjetivos(novos: Objetivo[]) {
  const validos = novos.filter((o) => o && o.nome);
  if (validos.length) mudarObjetivos((lista) => [...lista, ...validos]);
}

// "Concluir edição": as alterações já salvam sozinhas; isso fecha o modo de
// edição depois que o salvamento pendente terminar.
export async function salvarObjetivos(fecharEdicaoId: string | number | null = null) {
  const clienteId = estado.clienteId;
  if (clienteId == null) return;
  const fecharId = fecharEdicaoId === null ? null : String(fecharEdicaoId);
  if (estado.salvando) {
    reSalvarPendente = true;
    if (fecharId !== null) reSalvarFecharId = fecharId;
    return;
  }
  if (!estado.alterado) {
    if (fecharId !== null) definir({ emEdicao: semEdicao(fecharId) });
    return;
  }
  if (timer) { clearTimeout(timer); timer = null; }
  const enviados: Objetivo[] = JSON.parse(JSON.stringify(estado.rascunho));
  definir({ salvando: true });
  let sucesso = false;
  try {
    const resp = await fetch(`/api/clientes/${clienteId}/objetivos-implantacao-detalhados`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objetivos: enviados }),
    });
    const data = await lerRespostaJson<{ ok: boolean; error?: string; objetivos?: Objetivo[] }>(resp);
    if (estado.clienteId !== clienteId) return;
    if (!data.ok) {
      alert(`Erro ao salvar objetivos: ${data.error || "falha desconhecida"}`);
      definir({ erro: true });
      return;
    }
    invalidarEventos(clienteId);
    const { rascunho, mapa } = aplicarIdsReais(estado.rascunho, enviados, data.objetivos || []);
    mapa.forEach((real, temporario) => chaves.set(String(real), chaveDe(temporario)));
    const emEdicao = new Set<string>();
    estado.emEdicao.forEach((id) => emEdicao.add(mapa.has(id) ? String(mapa.get(id)) : id));
    if (fecharId !== null) emEdicao.delete(mapa.has(fecharId) ? String(mapa.get(fecharId)) : fecharId);
    if (reSalvarFecharId && mapa.has(reSalvarFecharId)) reSalvarFecharId = String(mapa.get(reSalvarFecharId));
    definir({ rascunho, emEdicao });
    aoSalvarExterno?.(rascunho);
    sucesso = true;
  } catch (e) {
    alert(`Erro ao salvar objetivos: ${String(e instanceof Error ? e.message : e)}`);
    definir({ erro: true });
  } finally {
    definir({ salvando: false });
    if (reSalvarPendente) {
      reSalvarPendente = false;
      const id = reSalvarFecharId;
      reSalvarFecharId = null;
      void salvarObjetivos(id);
    } else if (sucesso) {
      definir({ alterado: false });
    }
  }
}

// ---------------------------------------------------------------------------
// Impedimentos (por objetivo), templates e categorias.

export const impedimentosAbertos = new Set<string>();
export const impedimentosCache = new Map<string, Impedimento[]>();

export async function carregarImpedimentos(objetivoId: string | number): Promise<Impedimento[]> {
  const chave = String(objetivoId);
  const cache = impedimentosCache.get(chave);
  if (cache) return cache;
  const data = await fetch(`/api/clientes/${estado.clienteId}/objetivos/${objetivoId}/impedimentos`, { credentials: "same-origin" })
    .then((r) => lerRespostaJson<{ ok: boolean; error?: string; impedimentos: Impedimento[] }>(r));
  if (!data.ok) throw new Error(data.error || "Falha ao carregar impedimentos.");
  impedimentosCache.set(chave, data.impedimentos);
  return data.impedimentos;
}

// Depois de criar/resolver/reabrir: prazo ajustado e contagem de ativos
// mudaram, então busca os objetivos de novo no servidor. Falha é silenciosa
// (a próxima abertura traz o estado certo).
export async function impedimentosMudaram(objetivoId: string | number) {
  impedimentosCache.delete(String(objetivoId));
  const clienteId = estado.clienteId;
  try {
    const data = await fetch(`/api/clientes/${clienteId}/objetivos-implantacao-detalhados`, { credentials: "same-origin" })
      .then((r) => lerRespostaJson<{ ok: boolean; objetivos: Objetivo[] }>(r));
    if (!data.ok || estado.clienteId !== clienteId) return;
    definir({ rascunho: data.objetivos });
  } catch {
    // Silencioso.
  }
}

let categorias: Record<string, string[]> | null = null;
export async function obterCategoriasImpedimento() {
  if (categorias) return categorias;
  const data = await fetch("/api/impedimentos/categorias", { credentials: "same-origin" })
    .then((r) => lerRespostaJson<{ ok: boolean; categorias: Record<string, string[]> }>(r));
  categorias = data.ok ? data.categorias : {};
  return categorias;
}

let templates: TemplateObjetivo[] | null = null;
let templatesReq: Promise<TemplateObjetivo[]> | null = null;
export function obterTemplatesObjetivo(): Promise<TemplateObjetivo[]> {
  if (templates) return Promise.resolve(templates);
  if (!templatesReq) {
    templatesReq = fetch("/api/objetivos-templates", { credentials: "same-origin" })
      .then((r) => lerRespostaJson<{ ok: boolean; error?: string; templates?: TemplateObjetivo[] }>(r))
      .then((data) => {
        if (!data.ok) throw new Error(data.error || "Falha ao carregar templates.");
        templates = data.templates || [];
        return templates;
      })
      .finally(() => { templatesReq = null; });
  }
  return templatesReq;
}

// Configurações → Templates avisa por window.limparCacheObjetivosTemplates.
export function limparTemplatesObjetivo() {
  templates = null;
}

// Pontes para o JS antigo: podeSairDaAbaFicha (shim
// confirmarDescartarObjetivosImplantacao) e Configurações → Templates (shim
// limparCacheObjetivosTemplates), ambos no ficha.js.
declare global {
  interface Window {
    objetivosFicha?: { podeSair: () => boolean; limparTemplates: () => void };
  }
}
window.objetivosFicha = { podeSair: podeSairObjetivos, limparTemplates: limparTemplatesObjetivo };

// Para os testes.
export function zerarObjetivos() {
  if (timer) clearTimeout(timer);
  timer = null;
  reSalvarPendente = false;
  reSalvarFecharId = null;
  origem = null;
  aoSalvarExterno = null;
  templates = null;
  categorias = null;
  impedimentosAbertos.clear();
  impedimentosCache.clear();
  estado = { clienteId: null, rascunho: [], alterado: false, salvando: false, erro: false, emEdicao: new Set() };
}
