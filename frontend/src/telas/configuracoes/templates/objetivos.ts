// Templates de objetivos de implantação (GET/POST/PUT/DELETE
// /api/objetivos-templates): copiados para a Ficha do cliente.
export type ItemTemplate = { id?: number | string | null; texto: string };
export type TemplateObjetivo = { id: number; nome: string; prazo_dias?: number | null; universal?: boolean; itens: ItemTemplate[] };

declare global {
  interface Window {
    // Ponte para o JS antigo (implantacao.js): a Ficha guarda os templates
    // em cache; depois de mudar um, ela busca de novo.
    limparCacheObjetivosTemplates?: () => void;
  }
}

export const avisarFicha = () => window.limparCacheObjetivosTemplates?.();

// "Uma sub-atividade por linha": linhas vazias saem.
export const linhasParaItens = (texto: string): ItemTemplate[] =>
  texto.split("\n").map((l) => l.trim()).filter(Boolean).map((t) => ({ texto: t }));

export function nomeDuplicado(templates: TemplateObjetivo[], nome: string, ignorarId: number | null) {
  const alvo = nome.trim().toLowerCase();
  return templates.some((t) => t.id !== ignorarId && t.nome.trim().toLowerCase() === alvo);
}

export const textoPrazo = (dias: number) => `Prazo padrão: ${dias} dia${dias === 1 ? "" : "s"}`;
