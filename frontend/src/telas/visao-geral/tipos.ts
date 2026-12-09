// Dados da Visão Geral da Ficha (ilha React, 2026-12-08). O JS da Ficha
// (static/js/ficha.js, propsVisaoGeralReact) continua dono das regras e dos
// carregamentos: entrega aqui os dados prontos para mostrar ("view models") e
// as ações. Estados assíncronos: null = carregando, "erro" = falhou.
import type { PeriodoUrs } from "../evolucao-ficha/dados";

export type Assincrono<T> = T | null | "erro";

export type FlagVM =
  | {
      tipo: "aberta"; nivel: string; nivelRotulo: string; titulo: string; status: string;
      problema: string; responsavel: string; qtdHistorico: number;
    }
  | { tipo: "historico"; texto: string };

export type ContatoVM = {
  chave: string; rotulo: string; valor: string; vazio: string; detalhe?: string;
  whatsappUrl?: string | null; accent: string; icone: "pessoa" | "maleta" | "pin";
};

export type MarcosVM = {
  etapas: { chave: string; nome: string }[];
  // Índice do marco atual; = etapas.length quando todos concluídos.
  idxAtual: number;
  concluido: boolean;
  atrasado: boolean;
  texto: string;
};

export type MigracaoVM = { etapas: { chave: string; rotulo: string }[]; atual: string; pct?: string | null };

export type InfoVM = { rotulo: string; valor: string };
export type GrupoInfoVM = { titulo?: string; itens: InfoVM[] };

export type Chamado = {
  title?: string; status?: string; priority?: string; category?: string;
  ticketNumber?: string | number; createdAt?: string; description?: string;
};
export type Avaliacao = { score: number; created_at?: string; text?: string };

export type FatorHealth = {
  chave: string; nome: string; desconto: number; sem_dados: boolean; texto: string;
};
export type Health = {
  score: number; cor: "verde" | "ambar" | "vermelho"; fase_rotulo: string;
  meta: number | null; fatores: FatorHealth[];
};

export type MedicaoComunicacao = { data: string; total: number; desatualizadas: number };
export type MedicaoBase = { data: string; qtd_atual: number; dif_7d: number | null; pct_7d: number | null };
export type Urs = { comunicacao: MedicaoComunicacao | null; base: MedicaoBase | null };
export type CrescimentoUrs = {
  situacao: string; crescimento_base: number; crescimento_real: number; sem_comunicacao: number;
  pct_real: number; inicio_data: string; fim_data: string; janela_inicio: string; inicio_antes_da_janela: boolean;
};

export type AcoesVisaoGeral = {
  abrirOnboarding: () => void;
  abrirTratativa: () => void;
  abrirListaFlags: () => void;
  trocarPeriodoUrs: (p: PeriodoUrs) => void;
  listaTarefas: (tarefas: Tarefa[], aoMudar: () => void) => HTMLElement;
  novaTarefa: (aoSalvar: () => void) => void;
  abrirTarefasConcluidas: (concluidas: Tarefa[], aoMudar: () => void) => void;
  tarefasRecarregadas: (concluidas: Tarefa[], aoMudar: () => void) => void;
};

// Só o que o card usa; o resto vai inteiro para a lista compartilhada em JS.
export type Tarefa = { id: number | string; concluida?: boolean } & Record<string, unknown>;

export type PropsVisaoGeral = {
  clienteId: number;
  flag: FlagVM | null;
  contatos: ContatoVM[];
  iconeWhatsapp: string;
  iconesContato: Record<ContatoVM["icone"], string>;
  marcos: MarcosVM | null;
  migracao: MigracaoVM | null;
  chamados: Assincrono<{ abertos: Chamado[] }>;
  wootric: Assincrono<Avaliacao[]>;
  health: Assincrono<Health> | undefined;
  urs: Assincrono<Urs> | undefined;
  ursCrescimento: Assincrono<CrescimentoUrs>;
  periodoUrs: PeriodoUrs;
  recargaHealth: number;
  dadosCadastrais: GrupoInfoVM[];
  // Indicadores da planilha de CS ([] = card some).
  indicadores: InfoVM[];
  acoes: AcoesVisaoGeral;
};
