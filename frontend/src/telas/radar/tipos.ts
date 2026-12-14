// Integração com o Radar (sistema do Treinamento), 2026-12-14. Formato de
// GET /api/clientes/<id>/radar (rotas/radar.py). As ocorrências vêm como o
// Radar manda (cópia local em radar_ocorrencias), com os nomes de campo da
// API do Radar.

export type SituacaoRadar = {
  suspenso?: boolean;
  cancelado?: boolean;
  riscoChurn?: boolean;
  ongoing?: boolean;
  concluido?: boolean;
  dataSuspensao?: string | null;
  pendencia?: string | null;
};

export type ClienteRadar = {
  radar_id: string;
  nome: string;
  idcentral: string;
  situacao: SituacaoRadar;
  responsavel: string;
  atualizado_em: string | null;
};

export type AtualizacaoOcorrencia = {
  descricao?: string;
  em?: string;
  autor?: string;
  origem?: string;
  sistema?: string;
  idExterno?: string | null;
};

export type Ocorrencia = {
  id: string;
  numero?: number | string;
  cliente?: { id?: string; nome?: string; idCentral?: string };
  tipo?: string;
  departamento?: string;
  descricao?: string;
  responsavel?: string;
  temas?: string[];
  dataOcorrencia?: string;
  criadaEm?: string;
  atualizadaEm?: string;
  atualizacoes?: AtualizacaoOcorrencia[];
};

export type EnvioPendente = {
  id_externo: string;
  ocorrencia_id: string;
  descricao: string;
  autor_nome: string;
  criado_em: string | null;
  enviada_em: string | null;
  erro: string | null;
};

export type DadosRadar = {
  configurado: boolean;
  tem_codigo: boolean;
  pode_registrar: boolean;
  limite_descricao: number;
  situacoes: ClienteRadar[];
  ocorrencias: Ocorrencia[];
  pendentes: EnvioPendente[];
};
