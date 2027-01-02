import { mostrarAviso } from "./aviso";
import { avisarTarefasMudou, buscarTarefa, concluirTarefa, editarTarefa, excluirTarefa, marcarAndamento, reabrirTarefa } from "./api";
import type { OpcoesCentral } from "./CentralTarefas";
import { empilhar, fecharPedido, type OpcoesModalTarefa } from "./modais";
import { estadoTarefa, type EstadoTarefa } from "./status";
import { podeOperar, usuarioAtualId } from "./usuario";
import type { Finalizacao, ResultadoTarefa, Tarefa } from "./tipos";

// Fluxos de tarefa usados pelos componentes e pela ponte (window.*). Toda
// mudança chama o aoMudar de quem abriu e dispara "tarefas:mudou".

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function depoisDeMudar(aoMudar?: () => void) {
  aoMudar?.();
  avisarTarefasMudou();
}

export function abrirModalTarefa(opcoes: OpcoesModalTarefa = {}) {
  empilhar({ tipo: "form", opcoes });
}

export async function abrirDetalhesTarefa(tarefaOuId: Tarefa | number | string, aoMudar?: () => void, clienteId?: number) {
  let tarefa: Tarefa | null = typeof tarefaOuId === "object" ? tarefaOuId : null;
  if (!tarefa) {
    try {
      tarefa = await buscarTarefa(Number(tarefaOuId), clienteId);
    } catch (e) {
      mostrarAviso(mensagem(e), "erro");
      return;
    }
    if (!tarefa) {
      mostrarAviso("Essa tarefa não existe mais ou não está com você.");
      abrirCentralTarefas();
      return;
    }
  }
  empilhar({ tipo: "detalhes", tarefa, aoMudar });
}

// Modal Concluída/Cancelada. null = desistiu.
export function pedirFinalizacao(tarefa: Tarefa, resultadoInicial: ResultadoTarefa = "concluida", focarBotao = false) {
  return new Promise<Finalizacao | null>((resolve) => {
    const id = empilhar({
      tipo: "finalizar", tarefa, resultadoInicial, focarBotao,
      resolver: (f) => { fecharPedido(id); resolve(f); },
    });
  });
}

export type OpcoesFinalizar = {
  focarBotao?: boolean;
  // Roda depois de salvar e antes de avisar "tarefas:mudou" (ex.: o Meu
  // painel risca a linha por um instante antes de ela sair da fila).
  antesDeAvisar?: (fim: Finalizacao) => Promise<void> | void;
};

// Encerra (pedindo o desfecho) ou reabre. Também troca o desfecho de uma
// tarefa já encerrada sem reabrir (a rota de concluir aceita).
export async function finalizarTarefa(tarefa: Tarefa, resultadoInicial?: ResultadoTarefa, aoMudar?: () => void, opcoes: OpcoesFinalizar = {}) {
  const fim = await pedirFinalizacao(tarefa, resultadoInicial, opcoes.focarBotao);
  if (!fim) return false;
  try {
    await concluirTarefa(tarefa.id, fim);
  } catch (e) {
    mostrarAviso(mensagem(e), "erro");
    return false;
  }
  await opcoes.antesDeAvisar?.(fim);
  depoisDeMudar(aoMudar);
  return true;
}

export async function reabrir(tarefa: Tarefa, aoMudar?: () => void) {
  try {
    await reabrirTarefa(tarefa.id);
  } catch (e) {
    mostrarAviso(mensagem(e), "erro");
    return false;
  }
  depoisDeMudar(aoMudar);
  return true;
}

// Checkbox do card: aberta → finalizar; encerrada → reabrir.
export function alternarConclusao(tarefa: Tarefa, aoMudar?: () => void) {
  return tarefa.concluida ? reabrir(tarefa, aoMudar) : finalizarTarefa(tarefa, "concluida", aoMudar);
}

export async function excluir(tarefa: Tarefa, aoMudar?: () => void) {
  if (!window.confirm(`Excluir a tarefa "${tarefa.titulo}"?`)) return false;
  try {
    await excluirTarefa(tarefa.id);
  } catch (e) {
    mostrarAviso(mensagem(e), "erro");
    return false;
  }
  depoisDeMudar(aoMudar);
  return true;
}

export function abrirCentralTarefas(opcoes: OpcoesCentral = {}) {
  empilhar({ tipo: "central", opcoes });
}

// Quadro: só o responsável muda o status (a rota de andamento devolve 403
// para os outros). Devolve o motivo do bloqueio, ou null se pode mover.
export function motivoBloqueioMover(tarefa: Tarefa) {
  if (!podeOperar()) return "Seu perfil é só de visualização";
  if (tarefa.responsavel_id !== usuarioAtualId()) return "Só o responsável pela tarefa pode mudar o status";
  return null;
}

// Arrastar no Quadro ou "Mover para…": Pendente/Em andamento pela rota de
// andamento (reabre se estava encerrada); Concluída/Cancelada pelo Finalizar
// com o desfecho marcado (troca direta, sem reabrir; Cancelada pede motivo).
// Desistir do modal não muda nada: o card continua na coluna de origem.
export async function moverTarefa(tarefa: Tarefa, destino: EstadoTarefa, aoMudar?: () => void) {
  if (destino === estadoTarefa(tarefa) || motivoBloqueioMover(tarefa)) return false;
  if (destino === "concluida" || destino === "cancelada") {
    return finalizarTarefa(tarefa, destino, aoMudar, { focarBotao: destino === "concluida" });
  }
  try {
    await marcarAndamento(tarefa.id, destino === "andamento");
  } catch (e) {
    mostrarAviso(mensagem(e), "erro");
    return false;
  }
  depoisDeMudar(aoMudar);
  return true;
}

// Concluir em um clique (checkbox do Meu painel, 2026-12-14): encerra como
// "concluída" sem abrir o modal de desfecho e mostra "Desfazer" (reabre).
// Cancelar continua pelo modal da tarefa, que pede o motivo.
export async function concluirRapido(tarefa: Tarefa, opcoes: Pick<OpcoesFinalizar, "antesDeAvisar"> = {}) {
  const fim: Finalizacao = { resultado: "concluida", descricao: "" };
  try {
    await concluirTarefa(tarefa.id, fim);
  } catch (e) {
    mostrarAviso(mensagem(e), "erro");
    return false;
  }
  await opcoes.antesDeAvisar?.(fim);
  depoisDeMudar();
  mostrarAviso(`Tarefa concluída: ${tarefa.titulo}`, "info", {
    rotulo: "Desfazer", aoClicar: () => { void reabrir(tarefa); },
  });
  return true;
}

// Mesmo prazo para várias tarefas ("Mover todas para…" das Atrasadas):
// um PUT por tarefa e um único "tarefas:mudou" no fim. Devolve quantas mudaram.
export async function mudarPrazoEmLote(tarefas: Tarefa[], dataLimite: string, aoMudar?: () => void) {
  let ok = 0;
  let falha = "";
  for (const t of tarefas) {
    if (t.data_limite === dataLimite) continue;
    try {
      await editarTarefa(t.id, {
        titulo: t.titulo, descricao: t.descricao, data_limite: dataLimite,
        responsavel_id: t.responsavel_id, cliente_id: t.cliente_id ?? "",
      });
      ok += 1;
    } catch (e) {
      falha = mensagem(e);
    }
  }
  if (ok) depoisDeMudar(aoMudar);
  if (falha) mostrarAviso(`${ok} de ${tarefas.length} movidas. Erro: ${falha}`, "erro");
  return ok;
}

// Muda só o prazo (menu "Hoje / Amanhã / Escolher data" do Meu painel). Usa
// o PUT normal da tarefa com os outros campos como estão (sem `publica`, que
// fica como está).
export async function mudarPrazo(tarefa: Tarefa, dataLimite: string, aoMudar?: () => void) {
  if (!dataLimite || dataLimite === tarefa.data_limite) return false;
  try {
    await editarTarefa(tarefa.id, {
      titulo: tarefa.titulo, descricao: tarefa.descricao, data_limite: dataLimite,
      responsavel_id: tarefa.responsavel_id, cliente_id: tarefa.cliente_id ?? "",
    });
  } catch (e) {
    mostrarAviso(mensagem(e), "erro");
    return false;
  }
  depoisDeMudar(aoMudar);
  return true;
}
