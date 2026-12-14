import type { OpcaoSegmentado } from "../componentes/Segmentado";

// Urgência da tarefa (2026-12-14): 3 níveis, não escala numérica (ver
// HISTORICO_DECISOES). Espelha tarefas_sql.URGENCIAS. Só aparece quando não
// é "normal": selo âmbar (Alta) ou vermelho (Urgente), classes em tarefas.css.

export type Urgencia = "normal" | "alta" | "urgente";

export const OPCOES_URGENCIA: OpcaoSegmentado<Urgencia>[] = [
  { valor: "normal", rotulo: "Normal" },
  { valor: "alta", rotulo: "Alta" },
  { valor: "urgente", rotulo: "Urgente" },
];

const PESO: Record<Urgencia, number> = { urgente: 0, alta: 1, normal: 2 };

// Ordenação: urgente < alta < normal (mais urgente primeiro). Valor ausente
// (resposta antiga) conta como normal.
export function pesoUrgencia(u: Urgencia | undefined | null): number {
  return PESO[u ?? "normal"] ?? PESO.normal;
}

export function SeloUrgencia({ urgencia }: { urgencia?: Urgencia | null }) {
  if (!urgencia || urgencia === "normal") return null;
  return (
    <span className={`tarefa-urgencia tarefa-urgencia-${urgencia}`}>
      {urgencia === "urgente" ? "Urgente" : "Alta"}
    </span>
  );
}
