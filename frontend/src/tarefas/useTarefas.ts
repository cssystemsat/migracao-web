import { useCallback, useEffect, useState } from "react";
import { EVENTO_TAREFAS_MUDOU, listarTarefas, urlLista } from "./api";
import type { EstadoLista } from "./TarefaLista";
import type { FonteTarefas } from "./tipos";

// Carrega as tarefas de uma fonte e recarrega sozinho quando qualquer tela
// avisa "tarefas:mudou". Recarga em segundo plano mantém a lista na tela
// (sem piscar "Carregando...").
// `recarga`: muda quando quem montou a ilha pede dados novos (ex.: voltar à tela).
export function useTarefas(fonte: FonteTarefas, recarga = 0) {
  const [estado, setEstado] = useState<EstadoLista>({ tipo: "carregando" });
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const chave = urlLista(fonte);

  useEffect(() => {
    window.addEventListener(EVENTO_TAREFAS_MUDOU, recarregar);
    return () => window.removeEventListener(EVENTO_TAREFAS_MUDOU, recarregar);
  }, [recarregar]);

  useEffect(() => {
    let vivo = true;
    listarTarefas(fonte)
      .then((tarefas) => { if (vivo) setEstado({ tipo: "ok", tarefas }); })
      .catch((e) => { if (vivo) setEstado({ tipo: "erro", texto: e instanceof Error ? e.message : "Não foi possível carregar as tarefas agora." }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, versao, recarga]);

  return { estado, recarregar };
}
