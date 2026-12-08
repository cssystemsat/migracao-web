import type { PeriodoUrs } from "./dados";
import { GraficoUrs } from "./GraficoUrs";

// Seção "Evolução" da Visão Geral da Ficha (abaixo dos cards): gráficos
// empilhados, um por bloco, cada um carregando sozinho do seu endpoint.
export function SecaoEvolucao({ clienteId, periodoUrs }: { clienteId: number; periodoUrs: PeriodoUrs }) {
  return (
    <div className="ficha-evolucao">
      <h2 className="ficha-evolucao-titulo">Evolução</h2>
      <GraficoUrs clienteId={clienteId} periodo={periodoUrs} />
    </div>
  );
}
