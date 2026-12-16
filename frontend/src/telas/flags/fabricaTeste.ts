// Fábrica de ocorrências para os testes do quadro de Flags.
import type { FlagQuadro } from "./dados";

export function flag(extra: Partial<FlagQuadro> = {}, cliente: Partial<FlagQuadro["cliente"]> = {}): FlagQuadro {
  return {
    id: 1, cliente_id: 1, nivel: "yellow", flag: "Yellow Flag", status: "nova", aberta: true, desfecho: null, prazo: null,
    encerrada_em: null, data_aproximada: false, dias_em_flag: 5, dias_no_status: 2, responsavel_nome: null, acompanhantes: [],
    ...extra,
    cliente: { id: 1, nome: "Acme", idcentral: "100", estagio: "ongoing", csm: "Bia", persona: "Gestor", implantador: "", ...cliente },
  };
}
