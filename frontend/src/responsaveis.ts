import { api } from "./api";

// Nomes para os filtros de responsável (GET /api/responsaveis-filtro?tipo=),
// a mesma fonte do buscarNomesFiltroResponsaveis do static/js/crm.js: quem
// tem carteira entra no filtro mesmo sem item na lista atual. Buscado uma vez
// por página e por tipo; em erro, volta lista vazia e tenta de novo depois.

const cache: Record<string, Promise<string[]> | undefined> = {};

export function buscarNomesResponsaveis(tipo = "cs"): Promise<string[]> {
  cache[tipo] ??= api<{ ok: boolean; nomes?: string[] }>(`/api/responsaveis-filtro?tipo=${encodeURIComponent(tipo)}`)
    .then((d) => (d.ok ? d.nomes || [] : []))
    .catch(() => {
      delete cache[tipo];
      return [];
    });
  return cache[tipo]!;
}

// Depois de transferir carteira os nomes mudam: a próxima busca vai ao servidor.
export function limparCacheResponsaveis() {
  Object.keys(cache).forEach((tipo) => delete cache[tipo]);
}

// Valores da lista + nomes com carteira, sem repetir, em ordem alfabética.
export function opcoesDistintas(valores: (string | null | undefined)[], extras: string[] = []) {
  return [...new Set([...valores, ...extras].filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

// Perfil Visualização só lê (mesma regra do podeOperarFicha do JS antigo).
export function podeOperar() {
  return document.body.dataset.usuarioPerfil !== "visualizacao";
}
