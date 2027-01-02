import { useState } from "react";
import { CardsImplantacao } from "./CardsImplantacao";
import { useCarga, type Carga } from "./cargaPainel";
import { memoria, type Periodo, type RespostaHoje, type RespostaResultados } from "./dadosPainelImplantacao";
import { HojeImplantacao } from "./HojeImplantacao";
import { ResultadosImplantacao } from "./ResultadosImplantacao";

const resultadosDe = (dias: Periodo) => `/api/dashboard-implantacao/resultados?dias=${dias}`;

// Onboarding → Dashboard de Implantação (refeito em 2027-01-02). Uma página:
// os dois números da equipe, onde agir primeiro e se estamos entregando valor
// mais rápido. Uma rota falhar não derruba o que vem da outra.
export function DashboardImplantacao() {
  const [periodo, setPeriodo] = useState<Periodo>(memoria.periodo);
  const hoje = useCarga<RespostaHoje>("/api/dashboard-implantacao/hoje");
  // Os cards do topo são sempre de 90 dias; com 90 dias escolhido embaixo, a
  // mesma resposta serve às duas partes.
  const noventa = useCarga<RespostaResultados>(resultadosDe(90));
  const outro = useCarga<RespostaResultados>(periodo === 90 ? null : resultadosDe(periodo));
  const doPeriodo: Carga<RespostaResultados> = periodo === 90 ? noventa
    : { ...outro, dados: outro.dados ?? (outro.erro ? null : noventa.dados) };

  return (
    <div className="dimp">
      <div className="dimp-inicio">
        <CardsImplantacao hoje={hoje} resultados={noventa} />
        <HojeImplantacao carga={hoje} />
      </div>
      <ResultadosImplantacao carga={doPeriodo} periodo={periodo}
        aoMudarPeriodo={(p) => { memoria.periodo = p; setPeriodo(p); }} />
    </div>
  );
}
