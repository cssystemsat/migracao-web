// Pontes da @menção, que continua no static/js/equipe.js (autocomplete
// vanilla anexado a um campo não controlado). Usadas pelo Feed e pelos
// comentários de tarefa. Ausentes em teste (jsdom) ou antes do equipe.js
// carregar: o campo funciona sem o autocomplete.

export type UsuarioMencao = { id: string; nome: string };
export type OpcoesMencao = { carregarUsuarios?: () => Promise<UsuarioMencao[]>; dica?: string };
export type CampoMencao = HTMLTextAreaElement | HTMLInputElement;

declare global {
  interface Window {
    attachMentionAutocomplete?: (campo: CampoMencao, opcoes?: OpcoesMencao) => void;
    mentionColetarIds?: (campo: CampoMencao) => string[];
    mentionLimparCampo?: (campo: CampoMencao) => void;
    mentionCarregarUsuarios?: () => Promise<UsuarioMencao[]>;
  }
}

// O autocomplete cria o dropdown a cada chamada: anexa uma vez por elemento
// (o StrictMode roda os efeitos duas vezes no mesmo elemento).
const anexados = new WeakSet<CampoMencao>();

export function anexarMencao(campo: CampoMencao | null, opcoes?: OpcoesMencao) {
  if (!campo || anexados.has(campo) || !window.attachMentionAutocomplete) return;
  anexados.add(campo);
  window.attachMentionAutocomplete(campo, opcoes);
}

export const idsMencionados = (campo: CampoMencao) => window.mentionColetarIds?.(campo) ?? [];
export const limparMencoes = (campo: CampoMencao) => window.mentionLimparCampo?.(campo);
