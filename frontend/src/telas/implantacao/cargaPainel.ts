import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export type Carga<T> = { dados: T | null; erro: string; carregando: boolean; recarregar: () => void };

// Carga de uma rota do painel. Trocar a `url` mantém os dados anteriores até a
// resposta nova chegar (`carregando`); se ela falhar, sobra só o erro. `null`
// não busca nada.
export function useCarga<T>(url: string | null): Carga<T> {
  const [estado, setEstado] = useState<{ url: string; dados: T | null; erro: string }>({ url: "", dados: null, erro: "" });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (url === null) return;
    let vivo = true;
    api<T & { ok: boolean; error?: string }>(url)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        if (vivo) setEstado({ url, dados: r, erro: "" });
      })
      .catch((e) => vivo && setEstado({ url, dados: null, erro: e instanceof Error ? e.message : String(e) }));
    return () => { vivo = false; };
  }, [url, tentativa]);

  const recarregar = useCallback(() => {
    setEstado({ url: "", dados: null, erro: "" });
    setTentativa((n) => n + 1);
  }, []);
  return { dados: estado.dados, erro: estado.erro, carregando: estado.url !== url, recarregar };
}
