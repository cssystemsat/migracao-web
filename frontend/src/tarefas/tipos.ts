// Tipo único de tarefa das telas React. Espelha tarefas_sql._tarefa_para_dict
// (o que /api/tarefas e as rotas de criar/editar/andamento devolvem).
// Datas são texto "AAAA-MM-DD" (data_limite, concluida_em, criado_em).

export type ResultadoTarefa = "concluida" | "cancelada";

export type Tarefa = {
  id: number;
  titulo: string;
  descricao: string;
  data_limite: string;
  cliente_id: number | null;
  idcentral: string;
  cliente_nome: string;
  responsavel_id: string;
  responsavel_nome: string;
  // "Encerrada": sai das pendentes. O desfecho fica em `resultado`.
  concluida: boolean;
  concluida_em: string;
  criado_por: string | null;
  criado_por_nome: string;
  criado_em: string;
  // Vazio em tarefa aberta; tarefa antiga encerrada sem resultado = concluída.
  resultado: ResultadoTarefa | "" | null;
  resultado_descricao: string;
  finalizada_por_nome: string;
  publica: boolean;
  em_andamento: boolean;
};

// Corpo de POST /api/tarefas e PUT /api/tarefas/<id>. cliente_id "" = sem
// cliente. No PUT, omitir `publica` mantém a visibilidade atual.
export type DadosTarefa = {
  titulo: string;
  descricao: string;
  data_limite: string;
  responsavel_id: string;
  cliente_id: number | "";
  publica?: boolean;
};

// Corpo de POST /api/tarefas/<id>/concluir. Cancelada exige descrição.
export type Finalizacao = { resultado: ResultadoTarefa; descricao: string };

// De onde vem a lista (os filtros que GET /api/tarefas aceita).
export type FonteTarefas =
  | { clienteId: number }
  | { visao: "apenas_minhas" | "minhas_e_criadas" | "publicas" };
