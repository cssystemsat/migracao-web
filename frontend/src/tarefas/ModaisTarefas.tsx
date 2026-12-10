import { useSyncExternalStore } from "react";
import { fecharPedido, lerPilha, ouvirPilha } from "./modais";
import { TarefaDetalhesModal } from "./TarefaDetalhesModal";
import { TarefaFinalizarModal } from "./TarefaFinalizarModal";
import { TarefaFormModal } from "./TarefaFormModal";

// Desenha os modais de tarefa abertos, na ordem em que foram abertos.
export function ModaisTarefas() {
  const pilha = useSyncExternalStore(ouvirPilha, lerPilha);
  return (
    <>
      {pilha.map((p) => {
        const fechar = () => fecharPedido(p.id);
        if (p.tipo === "form") return <TarefaFormModal key={p.id} opcoes={p.opcoes} aoFechar={fechar} />;
        if (p.tipo === "detalhes") return <TarefaDetalhesModal key={p.id} tarefa={p.tarefa} aoMudar={p.aoMudar} aoFechar={fechar} />;
        return <TarefaFinalizarModal key={p.id} tarefa={p.tarefa} resultadoInicial={p.resultadoInicial} aoResponder={p.resolver} />;
      })}
    </>
  );
}
