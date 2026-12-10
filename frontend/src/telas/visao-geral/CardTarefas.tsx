import { useState } from "react";
import { Botao } from "../../componentes/Botao";
import { Card, LinkCard } from "../../componentes/Card";
import { abrirDetalhesTarefa, abrirModalTarefa, alternarConclusao } from "../../tarefas/acoes";
import { ordenarTarefas } from "../../tarefas/status";
import { TarefaLista } from "../../tarefas/TarefaLista";
import { useTarefas } from "../../tarefas/useTarefas";

// Card "Tarefas" da Visão Geral: as pendentes do cliente com o card padrão
// do módulo de tarefas (frontend/src/tarefas/). Recarrega sozinho com
// "tarefas:mudou". Histórico completo (concluídas/canceladas) fica na
// Central, já filtrada pelo cliente.
const LIMITE_INICIAL = 4;

export function CardTarefas({ clienteId }: { clienteId: number }) {
  const { estado } = useTarefas({ clienteId });
  const [todasPendentes, setTodasPendentes] = useState(false);

  const tarefas = estado.tipo === "ok" ? estado.tarefas : [];
  const pendentes = ordenarTarefas(tarefas.filter((t) => !t.concluida));
  const visiveis = todasPendentes ? pendentes : pendentes.slice(0, LIMITE_INICIAL);
  const restantes = pendentes.length - visiveis.length;

  const rodape = (
    <>
      {restantes ? <LinkCard aoClicar={() => setTodasPendentes(true)}>Ver mais {restantes} pendente{restantes === 1 ? "" : "s"}</LinkCard> : null}
      {tarefas.length ? <LinkCard aoClicar={() => window.abrirCentralTarefas?.({ clienteId })}>Ver todas as tarefas do cliente</LinkCard> : null}
    </>
  );

  return (
    <Card titulo="Tarefas" contador={estado.tipo === "ok" ? pendentes.length : null} className="vg-tarefas"
      acoes={<Botao papel="primary" tamanho="sm" onClick={() => abrirModalTarefa({ clienteId, clienteNome: tarefas[0]?.cliente_nome })}>+ Nova tarefa</Botao>}
      rodape={tarefas.length ? rodape : undefined}>
      <TarefaLista estado={estado.tipo === "ok" ? { tipo: "ok", tarefas: visiveis } : estado} semOrdenar
        vazio={tarefas.length ? "Nenhuma tarefa pendente." : "Nenhuma tarefa."}
        compacto mostrarResponsavel mostrarCheckbox onAlternar={(t) => alternarConclusao(t)} onAbrir={(t) => abrirDetalhesTarefa(t)} />
    </Card>
  );
}
