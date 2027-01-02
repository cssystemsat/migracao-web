import type { Urgencia } from "./urgencia";
import type { OpcoesCentral } from "./CentralTarefas";
import type { Finalizacao, ResultadoTarefa, Tarefa } from "./tipos";

// Pilha dos modais de tarefa abertos (Finalizar pode abrir sobre Detalhes).
// Um só componente (ModaisTarefas) desenha a pilha; as ações (acoes.ts) só
// empilham e desempilham.

export type OpcoesModalTarefa = {
  tarefa?: Tarefa | null;
  clienteId?: number | string | null;
  // Opcional: evita esperar a lista de clientes para mostrar a tag.
  clienteNome?: string;
  // Responsável já escolhido na tarefa nova (ex.: Nova tarefa no perfil da Equipe).
  responsavelId?: string;
  // Tarefa nova: o que já foi digitado no formulário curto ("mais opções").
  rascunho?: { titulo?: string; descricao?: string; data_limite?: string; urgencia?: Urgencia };
  // Tarefa nova que é a próxima ação do cliente (Dashboard de Implantação),
  // com o impedimento ou o objetivo que ela resolve. Pede clienteId.
  proximaAcao?: { ligadaA?: string; impedimentoId?: number | null; objetivoId?: number | null };
  aoSalvar?: () => void;
};

export type Pedido =
  | { id: number; tipo: "form"; opcoes: OpcoesModalTarefa }
  | { id: number; tipo: "central"; opcoes: OpcoesCentral }
  | { id: number; tipo: "detalhes"; tarefa: Tarefa; aoMudar?: () => void }
  | {
    id: number; tipo: "finalizar"; tarefa: Tarefa; resultadoInicial: ResultadoTarefa;
    // Foco no botão Finalizar (concluir com um Enter), em vez do motivo.
    focarBotao?: boolean;
    resolver: (f: Finalizacao | null) => void;
  };

type SemId<T> = T extends unknown ? Omit<T, "id"> : never;

let pilha: Pedido[] = [];
let proximoId = 1;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

export function lerPilha() {
  return pilha;
}

export function ouvirPilha(f: () => void) {
  ouvintes.add(f);
  return () => { ouvintes.delete(f); };
}

// Quem desenha a pilha (ModaisTarefas) se registra ao montar. Sem nenhum,
// o primeiro pedido monta a raiz própria (raiz.tsx), uma vez só.
let hosts = 0;
let pedindoRaiz = false;
export function registrarHost() {
  hosts++;
  return () => { hosts--; };
}
function garantirHost() {
  if (hosts || pedindoRaiz) return;
  pedindoRaiz = true;
  void import("./raiz").then((m) => m.montarRaizModais());
}

export function empilhar(p: SemId<Pedido>) {
  garantirHost();
  const pedido = { ...p, id: proximoId++ } as Pedido;
  pilha = [...pilha, pedido];
  avisar();
  return pedido.id;
}

export function fecharPedido(id: number) {
  pilha = pilha.filter((p) => p.id !== id);
  avisar();
}

// Para os testes.
export function limparPilha() {
  pilha = [];
  avisar();
}
