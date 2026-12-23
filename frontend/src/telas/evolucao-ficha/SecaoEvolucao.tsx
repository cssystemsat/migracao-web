import type { PeriodoUrs } from "./dados";
import { GraficoFinanceiro } from "./GraficoFinanceiro";
import { GraficoHealth } from "./GraficoHealth";
import { GraficoUrs } from "./GraficoUrs";

// Seção "Evolução" da Visão Geral da Ficha (abaixo dos cards): gráficos
// empilhados, um por bloco, cada um carregando sozinho do seu endpoint.
// `recargaHealth` muda quando o score do dia é recalculado (carregarHealth, ficha/tela/estadoFicha.ts).
export function SecaoEvolucao({ clienteId, periodoUrs, recargaHealth = 0 }: {
  clienteId: number; periodoUrs: PeriodoUrs; recargaHealth?: number;
}) {
  return (
    <div className="ficha-evolucao">
      <h2 className="ficha-evolucao-titulo">Evolução</h2>
      <GraficoUrs clienteId={clienteId} periodo={periodoUrs} />
      <GraficoFinanceiro clienteId={clienteId} />
      <GraficoHealth clienteId={clienteId} recarga={recargaHealth} />
    </div>
  );
}
