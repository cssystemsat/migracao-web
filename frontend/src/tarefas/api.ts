import { api } from "../api";
import type { ComentarioTarefa, DadosTarefa, Finalizacao, FonteTarefas, Tarefa } from "./tipos";

// Funções tipadas sobre as rotas de tarefa que já existem (rotas/equipe.py).
// Resposta {ok: false, error} vira exceção com a mensagem do servidor, para
// quem chama tratar tudo num catch só.

type Resposta<T> = { ok: boolean; error?: string } & Partial<T>;

async function chamar<T>(url: string, init?: RequestInit, falha = "Falha na operação."): Promise<Resposta<T>> {
  const r = await api<Resposta<T>>(url, init);
  if (!r.ok) throw new Error(r.error || falha);
  return r;
}

const json = (metodo: string, corpo?: unknown): RequestInit => ({
  method: metodo,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(corpo ?? {}),
});

export function urlLista(fonte: FonteTarefas) {
  if ("clienteId" in fonte) return `/api/tarefas?cliente_id=${encodeURIComponent(fonte.clienteId)}`;
  return `/api/tarefas?${fonte.visao}=1`;
}

export async function listarTarefas(fonte: FonteTarefas): Promise<Tarefa[]> {
  const r = await chamar<{ tarefas: Tarefa[] }>(urlLista(fonte), undefined, "Falha ao carregar as tarefas.");
  return r.tarefas ?? [];
}

// Não há GET /api/tarefas/<id>. Quem abre uma tarefa por id (notificação do
// sininho) costuma ser o responsável ou quem criou (minhas_e_criadas); quem
// foi marcado num comentário só pode ser marcado em tarefa pública.
// Com `clienteId`, procura antes nas tarefas da Ficha dele.
export async function buscarTarefa(id: number, clienteId?: number): Promise<Tarefa | null> {
  if (clienteId) {
    const doCliente = (await listarTarefas({ clienteId })).find((t) => t.id === id);
    if (doCliente) return doCliente;
  }
  const minhas = await listarTarefas({ visao: "minhas_e_criadas" });
  const achada = minhas.find((t) => t.id === id);
  if (achada) return achada;
  const publicas = await listarTarefas({ visao: "publicas" });
  return publicas.find((t) => t.id === id) ?? null;
}

export async function criarTarefa(dados: DadosTarefa): Promise<Tarefa> {
  const r = await chamar<{ tarefa: Tarefa }>("/api/tarefas", json("POST", dados), "Falha ao salvar.");
  return r.tarefa as Tarefa;
}

export async function editarTarefa(id: number, dados: DadosTarefa): Promise<Tarefa> {
  const r = await chamar<{ tarefa: Tarefa }>(`/api/tarefas/${id}`, json("PUT", dados), "Falha ao salvar.");
  return r.tarefa as Tarefa;
}

export async function excluirTarefa(id: number): Promise<void> {
  await chamar(`/api/tarefas/${id}`, { method: "DELETE" });
}

export async function concluirTarefa(id: number, fim: Finalizacao): Promise<void> {
  await chamar(`/api/tarefas/${id}/concluir`, json("POST", fim));
}

export async function reabrirTarefa(id: number): Promise<void> {
  await chamar(`/api/tarefas/${id}/reabrir`, json("POST"));
}

// Só o responsável pode (403 para os outros). Reabre se estava encerrada.
export async function marcarAndamento(id: number, emAndamento: boolean): Promise<Tarefa> {
  const r = await chamar<{ tarefa: Tarefa }>(`/api/tarefas/${id}/andamento`, json("POST", { em_andamento: emAndamento }));
  return r.tarefa as Tarefa;
}

// Opções do formulário (as mesmas rotas que o modal antigo usava).
export async function listarComentarios(tarefaId: number): Promise<ComentarioTarefa[]> {
  const r = await chamar<{ comentarios: ComentarioTarefa[] }>(`/api/tarefas/${tarefaId}/comentarios`, undefined, "Falha ao carregar os comentários.");
  return r.comentarios ?? [];
}

export async function criarComentario(tarefaId: number, texto: string, mencionados: string[]): Promise<ComentarioTarefa> {
  const r = await chamar<{ comentario: ComentarioTarefa }>(`/api/tarefas/${tarefaId}/comentarios`, json("POST", { texto, mencionados }), "Falha ao comentar.");
  return r.comentario as ComentarioTarefa;
}

export async function editarComentario(id: number, texto: string): Promise<ComentarioTarefa> {
  const r = await chamar<{ comentario: ComentarioTarefa }>(`/api/tarefas/comentarios/${id}`, json("PUT", { texto }), "Falha ao salvar o comentário.");
  return r.comentario as ComentarioTarefa;
}

export async function removerComentario(id: number): Promise<ComentarioTarefa> {
  const r = await chamar<{ comentario: ComentarioTarefa }>(`/api/tarefas/comentarios/${id}`, { method: "DELETE" }, "Falha ao apagar o comentário.");
  return r.comentario as ComentarioTarefa;
}

export type OpcaoUsuario = { id: string; nome: string };
export type OpcaoCliente = { id: number; cliente: string; idcentral: string };

export async function listarResponsaveis(): Promise<OpcaoUsuario[]> {
  const r = await chamar<{ usuarios: OpcaoUsuario[] }>("/api/app-usuarios/opcoes");
  return r.usuarios ?? [];
}

export async function listarClientes(): Promise<OpcaoCliente[]> {
  const r = await chamar<{ clientes: OpcaoCliente[] }>("/api/clientes");
  return (r.clientes ?? []).filter((c) => c.cliente);
}

// Avisa painéis, Central, Quadro, Meu painel e Visão Geral para recarregar.
export const EVENTO_TAREFAS_MUDOU = "tarefas:mudou";
export function avisarTarefasMudou() {
  window.dispatchEvent(new CustomEvent(EVENTO_TAREFAS_MUDOU));
}

// Equipe (Quadro): área de cada pessoa vem do cadastro atual, não da tarefa.
export type PessoaEquipe = { id: string; nome: string; area?: string };
export async function listarEquipe(): Promise<PessoaEquipe[]> {
  const r = await chamar<{ usuarios: PessoaEquipe[] }>("/api/equipe");
  return r.usuarios ?? [];
}

export type ItemHistoricoTarefa = {
  id: number;
  acao: string;
  autor_nome: string;
  criado_em: string;
  mudancas: { rotulo: string; valor_de: string; valor_para: string }[];
};

export async function listarHistoricoTarefa(tarefaId: number): Promise<ItemHistoricoTarefa[]> {
  const r = await chamar<{ itens: ItemHistoricoTarefa[] }>(`/api/tarefas/${tarefaId}/historico`, undefined, "Falha ao carregar o histórico.");
  return r.itens ?? [];
}
