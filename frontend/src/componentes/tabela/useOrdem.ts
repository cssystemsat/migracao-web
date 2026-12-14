import { useCallback, useState } from "react";
import { ordemDoTexto, ordemParaTexto, type OrdemTabela } from "./ordenacao";

// Ordem da tabela guardada na URL (?param=campo-sentido): o link
// compartilhado traz a mesma ordem. Grava com replaceState (não cria
// histórico); a ordem padrão some da URL.
export function useOrdemNaUrl<C extends string>(param: string, padrao: OrdemTabela<C>, idsValidos: readonly C[]) {
  const [ordem, setOrdem] = useState<OrdemTabela<C>>(() =>
    ordemDoTexto(new URLSearchParams(window.location.search).get(param), idsValidos, padrao));
  const mudar = useCallback((nova: OrdemTabela<C>) => {
    setOrdem(nova);
    const url = new URL(window.location.href);
    if (ordemParaTexto(nova) === ordemParaTexto(padrao)) url.searchParams.delete(param);
    else url.searchParams.set(param, ordemParaTexto(nova));
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [param, padrao]);
  return [ordem, mudar] as const;
}

// Ordem guardada no localStorage (preferência pessoal, não vai no link).
// `legado`: converte um valor salvo em formato antigo (ex.: "tempo") antes
// de cair no padrão.
export function useOrdemLocal<C extends string>(
  chave: string, padrao: OrdemTabela<C>, idsValidos?: readonly C[],
  legado?: (salvo: string) => OrdemTabela<C> | null,
) {
  const [ordem, setOrdem] = useState<OrdemTabela<C>>(() => {
    let salvo: string | null = null;
    try { salvo = window.localStorage.getItem(chave); } catch { /* sem storage */ }
    const antigo = salvo !== null && legado ? legado(salvo) : null;
    if (antigo) return antigo;
    return idsValidos ? ordemDoTexto(salvo, idsValidos, padrao) : ordemDoTextoLivre(salvo, padrao);
  });
  const mudar = useCallback((nova: OrdemTabela<C>) => {
    setOrdem(nova);
    try { window.localStorage.setItem(chave, ordemParaTexto(nova)); } catch { /* sem storage */ }
  }, [chave]);
  return [ordem, mudar] as const;
}

function ordemDoTextoLivre<C extends string>(texto: string | null, padrao: OrdemTabela<C>): OrdemTabela<C> {
  const i = (texto ?? "").lastIndexOf("-");
  const sentido = texto?.slice(i + 1);
  return texto && i > 0 && (sentido === "asc" || sentido === "desc") ? { campo: texto.slice(0, i) as C, sentido } : padrao;
}
