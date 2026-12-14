import { useEffect, useState } from "react";
import { listarHistoricoTarefa, type ItemHistoricoTarefa } from "./api";
import { dataHora } from "./TarefaComentarios";
import type { Tarefa } from "./tipos";

// Histórico completo da tarefa (2026-12-14). O Detalhado da Ficha mostra só
// uma linha-resumo por tarefa; aqui fica cada passo (edições, em andamento,
// reaberturas). Fechado por padrão para não empurrar os comentários.
const ROTULO_ACAO: Record<string, string> = {
  criar: "Criou a tarefa",
  editar: "Editou",
  concluir: "Concluiu",
  cancelar: "Cancelou",
  reabrir: "Reabriu",
  vincular_cliente: "Vinculou ao cliente",
  desvincular_cliente: "Desvinculou do cliente",
  excluir: "Excluiu",
};

const valor = (v: string) => (v === "" ? "—" : v === "True" ? "Sim" : v === "False" ? "Não" : v);

function textoItem(h: ItemHistoricoTarefa) {
  if (h.acao === "editar" && !h.mudancas.length) return "Mudou o status (em andamento / pendente)";
  return ROTULO_ACAO[h.acao] ?? h.acao;
}

export function TarefaHistorico({ tarefa: t }: { tarefa: Tarefa }) {
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<ItemHistoricoTarefa[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!aberto || lista !== null) return;
    listarHistoricoTarefa(t.id)
      .then(setLista)
      .catch((e) => setErro(e instanceof Error ? e.message : String(e)));
  }, [aberto, lista, t.id]);

  return (
    <details className="tarefa-historico" onToggle={(e) => setAberto((e.target as HTMLDetailsElement).open)}>
      <summary className="tarefa-comentarios-titulo">Histórico da tarefa</summary>
      {erro ? <p className="tarefa-comentarios-vazio" role="alert">{erro}</p>
        : lista === null ? <p className="tarefa-comentarios-vazio">Carregando…</p>
        : !lista.length ? <p className="tarefa-comentarios-vazio">Nada registrado.</p>
        : (
          <ol className="tarefa-historico-lista">
            {lista.map((h) => (
              <li key={h.id}>
                <div className="tarefa-comentario-cabeca">
                  <strong>{h.autor_nome || "Alguém"}</strong>
                  <span>{textoItem(h)}</span>
                  <time dateTime={h.criado_em}>{dataHora(h.criado_em)}</time>
                </div>
                {h.mudancas.length ? (
                  <ul className="tarefa-historico-mudancas">
                    {h.mudancas.map((m, i) => (
                      <li key={i}>{m.rotulo}: {valor(m.valor_de)} → {valor(m.valor_para)}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
        )}
    </details>
  );
}
