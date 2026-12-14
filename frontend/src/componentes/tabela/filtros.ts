import { useCallback, useMemo, useState } from "react";
import type { ItemFiltroAtivo } from "../Filtros";
import { semAcento } from "./ordenacao";

// Filtros das tabelas (barra no topo e funil da coluna). Generaliza o que a
// Churn faz com CAMPOS_FILTRO/filtrosAtivos/filtrosParaUrl: cada filtro é uma
// definição (chave, rótulo, como casa com a linha); o estado é uma lista de
// valores por chave. Vários valores na mesma chave = OU; chaves diferentes =
// E. Na URL, um parâmetro por valor (?csm=Ana&csm=Pedro, lido com getAll).

export const VALOR_VAZIO = "(vazio)";

export type OpcaoFiltro = { valor: string; rotulo?: string; contagem?: number };

export type DefFiltro<T> = {
  chave: string;
  rotulo: string;
  tipo: "busca" | "select";
  // Opções do select/funil: lista pronta ou calculada das linhas. Sem elas,
  // saem de `valorDaLinha` (com a contagem de cada valor e "(vazio)").
  opcoes?: OpcaoFiltro[] | ((linhas: readonly T[]) => OpcaoFiltro[]);
  valorDaLinha?: (linha: T) => string | null | undefined;
  // Sem `casa`: busca procura em valorDaLinha; select compara com ele.
  casa?: (linha: T, valor: string) => boolean;
  rotuloValor?: (valor: string) => string; // chip de filtro ativo
  placeholder?: string; // busca da barra
  multiplo?: boolean; // select: padrão true; busca é sempre um valor
};

export type ValoresFiltro = Record<string, string[]>;

export const contemSemAcento = (texto: string | null | undefined, busca: string) =>
  semAcento(texto ?? "").includes(semAcento(busca.trim()));

export const ehMultiplo = <T,>(d: DefFiltro<T>) => d.tipo === "select" && d.multiplo !== false;

function casaDef<T>(d: DefFiltro<T>, linha: T, valor: string) {
  if (d.casa) return d.casa(linha, valor);
  const v = d.valorDaLinha?.(linha) ?? "";
  if (d.tipo === "busca") return contemSemAcento(v, valor);
  return valor === VALOR_VAZIO ? !v : v === valor;
}

const limpos = (vs: readonly string[] | undefined) => (vs ?? []).map((v) => v.trim()).filter(Boolean);

// E entre filtros, OU entre os valores de um filtro. `exceto` ignora uma chave
// (contagem do funil sem o próprio filtro).
export function filtrarLinhas<T>(linhas: readonly T[], defs: readonly DefFiltro<T>[], valores: ValoresFiltro, exceto?: string): T[] {
  const ativos = defs.filter((d) => d.chave !== exceto && limpos(valores[d.chave]).length);
  if (!ativos.length) return [...linhas];
  return linhas.filter((l) => ativos.every((d) => limpos(valores[d.chave]).some((v) => casaDef(d, l, v))));
}

// Opções com contagem: as da definição ou as que aparecem nas linhas
// (ordem alfabética, "(vazio)" no fim). O que está selecionado entra mesmo
// com zero, para o filtro não sumir sem aviso.
export function opcoesDoFiltro<T>(d: DefFiltro<T>, linhas: readonly T[], selecionados: readonly string[] = []): OpcaoFiltro[] {
  let lista: OpcaoFiltro[];
  if (typeof d.opcoes === "function") lista = d.opcoes(linhas);
  else if (d.opcoes) lista = d.opcoes;
  else if (d.valorDaLinha) {
    const contagem = new Map<string, number>();
    linhas.forEach((l) => {
      const v = d.valorDaLinha!(l) || VALOR_VAZIO;
      contagem.set(v, (contagem.get(v) ?? 0) + 1);
    });
    lista = [...contagem]
      .sort(([a], [b]) => (a === VALOR_VAZIO ? 1 : b === VALOR_VAZIO ? -1 : a.localeCompare(b, "pt-BR")))
      .map(([valor, n]) => ({ valor, contagem: n }));
  } else lista = [];
  const faltando = selecionados.filter((s) => !lista.some((o) => o.valor === s));
  return [...lista, ...faltando.map((valor) => ({ valor, contagem: 0 }))];
}

export function filtrosAtivosDe<T>(defs: readonly DefFiltro<T>[], valores: ValoresFiltro): ItemFiltroAtivo[] {
  return defs.flatMap((d) => {
    const vs = limpos(valores[d.chave]);
    if (!vs.length) return [];
    return [{ chave: d.chave, rotulo: d.rotulo, valor: vs.map((v) => d.rotuloValor?.(v) ?? v).join(", ") }];
  });
}

export function valoresDaUrl<T>(search: string, defs: readonly DefFiltro<T>[]): ValoresFiltro {
  const q = new URLSearchParams(search);
  const valores: ValoresFiltro = {};
  defs.forEach((d) => {
    const vs = limpos(q.getAll(d.chave));
    if (vs.length) valores[d.chave] = ehMultiplo(d) ? [...new Set(vs)] : [vs[0]];
  });
  return valores;
}

// Regrava só os parâmetros dos filtros; o resto da query fica.
export function valoresParaUrl<T>(search: string, defs: readonly DefFiltro<T>[], valores: ValoresFiltro): string {
  const q = new URLSearchParams(search);
  defs.forEach((d) => {
    q.delete(d.chave);
    limpos(valores[d.chave]).forEach((v) => q.append(d.chave, v));
  });
  const texto = q.toString();
  return texto ? `?${texto}` : "";
}

// Estado dos filtros de uma tabela. `url: true` lê a query ao montar e
// regrava com replaceState (não cria histórico) a cada mudança.
export function useFiltrosTabela<T>(defs: readonly DefFiltro<T>[], { url = false }: { url?: boolean } = {}) {
  const [valores, setValores] = useState<ValoresFiltro>(() => (url ? valoresDaUrl(window.location.search, defs) : {}));

  const gravar = useCallback((novos: ValoresFiltro) => {
    setValores(novos);
    if (!url) return;
    const busca = valoresParaUrl(window.location.search, defs, novos);
    window.history.replaceState(window.history.state, "", window.location.pathname + busca + window.location.hash);
  }, [url, defs]);

  const mudar = useCallback((chave: string, valor: string | string[]) => {
    const lista = (Array.isArray(valor) ? valor : [valor]).filter((v) => v.trim() !== "");
    gravar({ ...valores, [chave]: lista });
  }, [gravar, valores]);

  const limpar = useCallback((chave?: string) => {
    gravar(chave ? { ...valores, [chave]: [] } : {});
  }, [gravar, valores]);

  // Troca vários filtros de uma vez (ex.: valores iniciais vindos de outra tela).
  const definir = useCallback((novos: ValoresFiltro) => gravar(novos), [gravar]);

  const ativos = useMemo(() => filtrosAtivosDe(defs, valores), [defs, valores]);
  const filtrar = useCallback((linhas: readonly T[]) => filtrarLinhas(linhas, defs, valores), [defs, valores]);

  return { valores, mudar, limpar, definir, ativos, filtrar };
}
