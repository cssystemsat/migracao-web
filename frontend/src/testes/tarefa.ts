import type { Tarefa } from "../tarefas/tipos";

// Tarefa de exemplo para os testes: aberta, pública, sem cliente.
export function tarefaFalsa(campos: Partial<Tarefa> = {}): Tarefa {
  return {
    id: 1,
    titulo: "Ligar para o cliente",
    descricao: "",
    data_limite: "2026-12-15",
    cliente_id: null,
    idcentral: "",
    cliente_nome: "",
    responsavel_id: "u1",
    responsavel_nome: "Ana Souza",
    concluida: false,
    concluida_em: "",
    criado_por: "u2",
    criado_por_nome: "Bruno Lima",
    criado_em: "2026-12-01",
    resultado: "",
    resultado_descricao: "",
    finalizada_por_nome: "",
    publica: true,
    em_andamento: false,
    urgencia: "normal",
    ...campos,
  };
}
