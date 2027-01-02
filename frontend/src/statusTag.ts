import type { AparenciaTag, TomTag } from "./componentes/Tag";
import type { categoria } from "./telas/nps/dados";
import { ROTULO_STATUS, type StatusProjeto } from "./telas/projetos-crm/dados";

// Mapa único status -> tom e texto das tags (2026-12-28). Uso:
// <Tag {...tagDaFlag(f.nivel)} />. Em uso: só as flags; projetos, NPS e
// cancelado já têm o tom decidido e entram quando as telas migrarem. Fase e
// Migração ficam de fora: terão cores de categoria, separadas das de status.

export type StatusTag = AparenciaTag & { texto: string };

const FLAGS: Record<string, StatusTag> = {
  yellow: { tom: "atencao", texto: "Yellow Flag" },
  red: { tom: "perigo", texto: "Red Flag" },
  black: { tom: "critico", texto: "Black Flag" },
};

// `dias` já formatado ("6d", "~12d"), só onde a tela mostra os dias.
export function tagDaFlag(nivel: string, dias?: string): StatusTag {
  const tag = FLAGS[nivel] ?? { tom: "neutro", texto: nivel };
  return dias ? { ...tag, texto: `${tag.texto} · ${dias}` } : tag;
}

export const tagCancelado = (data: string): StatusTag => ({ tom: "perigo", solido: true, texto: `Cancelado em ${data}` });

export const TAG_PROJETO: Record<StatusProjeto, StatusTag> = {
  planejado: { tom: "info", texto: ROTULO_STATUS.planejado },
  em_andamento: { tom: "marca", texto: ROTULO_STATUS.em_andamento },
  paralisado: { tom: "atencao", texto: ROTULO_STATUS.paralisado },
  concluido: { tom: "sucesso", texto: ROTULO_STATUS.concluido },
  cancelado: { tom: "neutro", texto: ROTULO_STATUS.cancelado },
};

// O texto do NPS é a própria nota ("9/10"); aqui só o tom.
export const TOM_NPS: Record<ReturnType<typeof categoria>, TomTag> = {
  promotores: "sucesso", passivos: "atencao", detratores: "perigo",
};
