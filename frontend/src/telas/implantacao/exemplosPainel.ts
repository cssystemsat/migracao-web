import type { ClienteHoje, ProximaAcao, RespostaResultados } from "./dadosPainelImplantacao";

// Exemplos para os testes do Dashboard de Implantação.
export const clienteHoje = (c: Partial<ClienteHoje> = {}): ClienteHoje => ({
  id: 1, idcentral: "10", nome: "Acme", implantador: "Ana", implantador_id: "ana", proxima_acao: null, objetivos_feitos: 1, objetivos_total: 3, dias: 20,
  situacao: "no_ritmo", motivo: null, trechos: [["sem_valor", 0, 20]],
  conclusao_sem_data: false, impedimento_sem_data: false, ...c,
});

export const acao = (a: Partial<ProximaAcao> = {}): ProximaAcao => ({
  tarefa: null, texto: "", ligada_a: "Dependência do suporte", impedimento_id: 7, objetivo_id: null, ...a,
});

export const travado = (c: Partial<ClienteHoje> = {}, dias: number | null = 5) => clienteHoje({
  situacao: "travado", motivo: { causa: "Dependência do suporte", responsabilidade: "systemsat", objetivo: "Telemetria", dias }, proxima_acao: acao(), ...c,
});

export const resultados = (r: Partial<RespostaResultados> = {}): RespostaResultados => ({
  dias: 90, de: "2026-10-05", ate: "2027-01-02",
  primeiro_valor: {
    meta_dias: 14, media_dias: 11, clientes_na_meta: 10, amostra: 13,
    serie: ["2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]
      .map((mes, i) => (i === 4 ? { mes, media_dias: null, clientes: 0, na_meta: 0 } : { mes, media_dias: 20 - i, clientes: i === 0 ? 1 : 3, na_meta: i === 0 ? 0 : 2 })),
  },
  implantacoes: { iniciadas: 9, concluidas: 7, tempo_medio_dias: 40, ajuste_em_massa: 0 },
  ranking_objetivos: [
    { nome: "Telemetria", usados: 30, concluidos: 27, pct_conclusao: 90, atrasados: 1, tempo_medio_dias: 12 },
    { nome: "Relatórios", usados: 20, concluidos: 5, pct_conclusao: 25, atrasados: 0, tempo_medio_dias: 31 },
    { nome: "Bloqueio", usados: 4, concluidos: 0, pct_conclusao: 0, atrasados: 0, tempo_medio_dias: null },
  ],
  causas_impedimento: [{ causa: "Equipamento", responsabilidade: "cliente", dias_parados: 88, clientes: 5 }],
  dias_por_responsavel: { cliente: 88, systemsat: 0, terceiro: 0 },
  ...r,
});
