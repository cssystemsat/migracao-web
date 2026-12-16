// Detalhe de uma flag (GET /api/flags/<id>, flags_sql.obter + pode_remover
// dos anexos em rotas/crm.py).
import type { Nivel } from "../dados";

export type EventoFlag = {
  id: number;
  tipo: string;
  de: string | null;
  para: string | null;
  autor_nome: string | null;
  data: string;
  texto: string | null;
};

export type AnexoFlag = {
  id: number;
  nome_arquivo: string;
  tipo_mime: string;
  tamanho: number;
  imagem: boolean;
  enviado_por_nome: string | null;
  enviado_em: string;
  pode_remover?: boolean;
};

export type FlagDetalhe = {
  id: number;
  cliente_id: number;
  nivel: Nivel;
  status: string;
  problema: string;
  plano_acao: string | null;
  prazo: string | null;
  aberta_por_nome: string | null;
  aberta_em: string;
  data_aproximada: boolean;
  responsavel_nome: string | null;
  encerrada_em: string | null;
  aberta: boolean;
  resolucao: string | null;
  desfecho: string | null;
  caminho: string | null;
  retirada_quadro_em: string | null;
  dias_em_flag: number;
  dias_no_status: number;
  acompanhantes?: { id: string; nome: string }[]; // id do usuário (texto)
  eventos?: EventoFlag[];
  anexos?: AnexoFlag[];
  cliente: { id: number; nome: string; idcentral: string } | null;
};

// Id do usuário é texto (Usuario.id, hex do uuid), não número.
export type UsuarioOpcao = { id: string; nome: string | null };
