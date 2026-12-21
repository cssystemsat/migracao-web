import { useSyncExternalStore } from "react";
import { api } from "../../api";
import {
  estadoFiltrosHistoricoDoCliente, type EstadoFiltrosHistorico, type Evento, type ItemHistoricoTarefa, type Nota,
  type OcorrenciaRadar,
} from "./historicoDados";

// Registros do cliente aberto na Ficha, compartilhados pelo cabeçalho
// (contador de Anotações), o painel de Anotações e o Histórico (Timeline e
// Detalhado). Um cache por fonte, sempre de um cliente só; quem grava avisa
// e todos redesenham (useRegistros). Antes eram as variáveis fichaComentarios*,
// fichaTimeline*, fichaTarefasHist* e fichaRadar* de static/js/ficha-historico.js.

type Cache<T> = { clienteId: number | null; lista: T[]; erro: boolean };
const vazio = <T,>(): Cache<T> => ({ clienteId: null, lista: [], erro: false });

const caches = {
  notas: vazio<Nota>(),
  eventos: vazio<Evento>(),
  tarefas: vazio<ItemHistoricoTarefa>(),
  radar: vazio<OcorrenciaRadar>(),
};

let versao = 0;
const ouvintes = new Set<() => void>();
export function avisar() {
  versao += 1;
  ouvintes.forEach((f) => f());
}
function assinar(f: () => void) {
  ouvintes.add(f);
  return () => { ouvintes.delete(f); };
}
// Redesenha quem usa quando qualquer registro muda.
export function useRegistros() {
  return useSyncExternalStore(assinar, () => versao);
}

export function notasDe(clienteId: number): Nota[] | null {
  return caches.notas.clienteId === clienteId ? caches.notas.lista : null;
}
export function eventosDe(clienteId: number): Evento[] | null {
  return caches.eventos.clienteId === clienteId ? caches.eventos.lista : null;
}
export function tarefasDe(clienteId: number) {
  const c = caches.tarefas;
  return c.clienteId === clienteId ? { lista: c.lista, erro: c.erro } : null;
}
export function radarDe(clienteId: number) {
  const c = caches.radar;
  return c.clienteId === clienteId ? { lista: c.lista, erro: c.erro } : null;
}

type RespLista = { ok: boolean; error?: string; comentarios?: Nota[]; eventos?: Evento[]; itens?: ItemHistoricoTarefa[]; ocorrencias?: OcorrenciaRadar[] };
const url = (clienteId: number, resto: string) => `/api/clientes/${encodeURIComponent(clienteId)}/${resto}`;

export async function obterNotas(clienteId: number, forcar = false): Promise<Nota[]> {
  if (!forcar && caches.notas.clienteId === clienteId) return caches.notas.lista;
  const data = await api<RespLista>(url(clienteId, "comentarios"));
  if (!data.ok) throw new Error(data.error || "falha ao carregar comentários");
  caches.notas = { clienteId, lista: data.comentarios || [], erro: false };
  avisar();
  return caches.notas.lista;
}

export async function obterEventos(clienteId: number, forcar = false): Promise<Evento[]> {
  if (!forcar && caches.eventos.clienteId === clienteId) return caches.eventos.lista;
  const data = await api<RespLista>(url(clienteId, "eventos"));
  caches.eventos = { clienteId, lista: data.ok ? (data.eventos || []) : [], erro: false };
  avisar();
  return caches.eventos.lista;
}

// Tarefas e Radar: falha não derruba o Detalhado, vira aviso.
export async function obterTarefas(clienteId: number, forcar = false) {
  if (!forcar && caches.tarefas.clienteId === clienteId) return;
  try {
    const data = await api<RespLista>(url(clienteId, "historico-tarefas"));
    if (!data.ok) throw new Error(data.error || "");
    caches.tarefas = { clienteId, lista: data.itens || [], erro: false };
  } catch {
    caches.tarefas = { clienteId, lista: [], erro: true };
  }
  avisar();
}

export async function obterRadar(clienteId: number, forcar = false) {
  if (!forcar && caches.radar.clienteId === clienteId) return;
  try {
    const data = await api<RespLista>(url(clienteId, "radar"));
    if (!data.ok) throw new Error(data.error || "");
    caches.radar = { clienteId, lista: data.ocorrencias || [], erro: false };
  } catch {
    caches.radar = { clienteId, lista: [], erro: true };
  }
  avisar();
}

// Acontecimentos mudaram fora daqui (Linha do tempo da Implantação, App
// Personalizado, Projetos): a próxima leitura busca de novo.
export function invalidarEventos(clienteId: number) {
  if (caches.eventos.clienteId !== null && caches.eventos.clienteId !== clienteId) return;
  caches.eventos = vazio();
}

// Acontecimentos (e talvez notas) mudaram: recarrega e avisa todo mundo.
export async function registrosMudaram(clienteId: number, opcoes: { recarregarNotas?: boolean } = {}) {
  invalidarEventos(clienteId);
  const tarefas: Promise<unknown>[] = [obterEventos(clienteId, true)];
  if (opcoes.recarregarNotas) tarefas.push(obterNotas(clienteId, true));
  try { await Promise.all(tarefas); } catch { /* quem desenhar mostra o erro */ }
  avisar();
}

// Tarefa mudou em qualquer lugar: o Detalhado aberto recarrega as tarefas.
export function tarefasMudaram() {
  const id = caches.tarefas.clienteId;
  caches.tarefas = vazio();
  if (id !== null) void obterTarefas(id, true);
}

// Registrou atualização numa ocorrência do Radar.
export function radarMudou(clienteId: number) {
  caches.radar = vazio();
  void obterRadar(clienteId, true);
}

// --- Gravações ------------------------------------------------------------------

type RespNota = { ok: boolean; error?: string; comentario?: Nota };
const json = (metodo: string, corpo?: unknown): RequestInit => ({
  method: metodo,
  ...(corpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
});

function trocarNotas(clienteId: number, f: (lista: Nota[]) => Nota[]) {
  if (caches.notas.clienteId === clienteId) caches.notas = { ...caches.notas, lista: f(caches.notas.lista) };
  avisar();
}

export async function salvarNota(clienteId: number, texto: string): Promise<Nota> {
  const data = await api<RespNota>(url(clienteId, "comentarios"), json("POST", { texto }));
  if (!data.ok || !data.comentario) throw new Error(data.error || "falha desconhecida");
  const nota = data.comentario;
  trocarNotas(clienteId, (l) => l.concat([nota]));
  return nota;
}

export async function editarNota(clienteId: number, nota: Nota, texto: string) {
  const data = await api<RespNota>(url(clienteId, `comentarios/${nota.id}`), json("PUT", { texto }));
  if (!data.ok || !data.comentario) throw new Error(data.error || "falha desconhecida");
  const nova = data.comentario;
  trocarNotas(clienteId, (l) => l.map((c) => (c.id === nota.id ? nova : c)));
}

// Excluir nota: confirma, apaga e avisa. Erro vira alerta (como antes).
export async function excluirNota(clienteId: number, nota: Nota) {
  if (!window.confirm("Excluir esta nota?")) return false;
  try {
    const data = await api<RespNota>(url(clienteId, `comentarios/${nota.id}`), json("DELETE"));
    if (!data.ok) { window.alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`); return false; }
    trocarNotas(clienteId, (l) => l.filter((c) => c.id !== nota.id));
    return true;
  } catch (err) {
    window.alert(`Erro ao excluir: ${String(err)}`);
    return false;
  }
}

export function notaTransformada(clienteId: number, notaId: number) {
  trocarNotas(clienteId, (l) => l.filter((c) => c.id !== notaId));
}

// "Voltar a ser nota": o acontecimento sai da Timeline e a nota volta.
export async function voltarEventoANota(clienteId: number, ev: Evento) {
  if (!window.confirm("Voltar a ser nota?\n\nO título, o setor e a tag deste acontecimento serão descartados. "
    + "A descrição (ou, se estiver vazia, o texto original) volta como nota, e ele sai da Timeline.")) return false;
  try {
    const data = await api<RespNota>(url(clienteId, `eventos/${ev.id}/voltar-nota`), json("POST"));
    if (!data.ok || !data.comentario) { window.alert(`Erro: ${data.error || "falha desconhecida"}`); return false; }
    const nota = data.comentario;
    trocarNotas(clienteId, (l) => l.filter((c) => c.id !== nota.id).concat([nota]));
    await registrosMudaram(clienteId);
    return true;
  } catch (err) {
    window.alert(`Erro: ${String(err)}`);
    return false;
  }
}

// Excluir acontecimento. Se veio de uma nota, a nota volta a aparecer.
export async function excluirEvento(clienteId: number, ev: Evento) {
  const aviso = ev.nota_id
    ? "\n\nEle veio de uma nota: a nota volta a aparecer nas Anotações e no Detalhado."
    : "\n\nEle sai da Timeline e do Histórico.";
  if (!window.confirm(`Excluir o acontecimento "${ev.titulo}"?${aviso}`)) return false;
  try {
    const data = await api<{ ok: boolean; error?: string }>(url(clienteId, `eventos/${ev.id}`), json("DELETE"));
    if (!data.ok) { window.alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`); return false; }
    await registrosMudaram(clienteId, { recarregarNotas: !!ev.nota_id });
    return true;
  } catch (err) {
    window.alert(`Erro ao excluir: ${String(err)}`);
    return false;
  }
}

// --- Estado da tela que sobrevive ao redesenho da aba ----------------------------------

export type VisaoHistorico = "timeline" | "detalhado";
export type EstadoFiltros = EstadoFiltrosHistorico;

const tela = {
  visao: "timeline" as VisaoHistorico,
  filtros: null as EstadoFiltros | null,
  // Texto digitado e não salvo (Detalhado e painel), por cliente.
  rascunhos: new Map<string, string>(),
};

export function visaoHistorico() { return tela.visao; }
export function definirVisaoHistorico(v: VisaoHistorico) { tela.visao = v; avisar(); }

// Filtros do Histórico valem enquanto for o mesmo cliente.
export function filtrosDoCliente(clienteId: number | null): EstadoFiltros {
  tela.filtros = estadoFiltrosHistoricoDoCliente(tela.filtros, clienteId);
  return tela.filtros!;
}
export function mudarFiltros(f: (atual: EstadoFiltros) => Partial<EstadoFiltros>) {
  if (!tela.filtros) return;
  tela.filtros = { ...tela.filtros, ...f(tela.filtros) };
  avisar();
}

export function lerRascunho(chave: string) { return tela.rascunhos.get(chave) || ""; }
export function gravarRascunho(chave: string, texto: string) { tela.rascunhos.set(chave, texto); }

// Pontes para o JS antigo (static/js/ficha.js mantém funções de mesmo nome
// que repassam para cá): a Linha do tempo da Implantação, os Projetos e o
// App Personalizado mudam acontecimentos fora da Ficha.
declare global {
  interface Window {
    registrosFicha?: {
      invalidar: (clienteId: number) => void;
      mudaram: (clienteId: number, opcoes?: { recarregarNotas?: boolean }) => Promise<void>;
    };
  }
}
window.registrosFicha = { invalidar: invalidarEventos, mudaram: registrosMudaram };
window.addEventListener("tarefas:mudou", tarefasMudaram);

// Só para os testes.
export function zerarRegistros() {
  caches.notas = vazio(); caches.eventos = vazio(); caches.tarefas = vazio(); caches.radar = vazio();
  tela.visao = "timeline"; tela.filtros = null; tela.rascunhos.clear();
  versao = 0;
}
