import { useEffect, useState } from "react";
import {
  CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { api } from "../../api";
import { BlocoEvolucao, EstadoEvolucao, ItemLegenda } from "./BlocoEvolucao";
import {
  dataBr, prepararSerieHealth, subtituloHealth, tempoParaDataCurta,
  type EvolucaoHealth, type PontoGraficoHealth,
} from "./dados";

// "Evolução do Health Score": pontuação calculada pelo sistema
// (cliente_health_registro, origem "sistema") e a linha tracejada da meta da
// fase atual, quando houver meta em Configurações > Health Score. A "Saude"
// antiga da planilha aparece como ponto cinza (histórico anterior).

const COR_SCORE = "var(--violeta)";
const COR_META = "var(--cinza-500)";
const COR_PLANILHA = "var(--cinza-500)";
const TEXTO_EIXO = { fill: "var(--cinza-500)", fontSize: 11 };

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "ok"; evolucao: EvolucaoHealth };

function DicaHealth({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const p = active && payload?.length ? (payload[0].payload as PontoGraficoHealth) : null;
  if (!p) return null;
  return (
    <div className="ficha-evolucao-dica">
      <strong>{dataBr(p.data)}</strong>
      {p.sistema !== null ? <span>Health Score: <b>{p.sistema} pts</b></span> : null}
      {p.planilha !== null ? <span>Saude da planilha: <b>{p.planilha} pts</b></span> : null}
    </div>
  );
}

export function GraficoHealth({ clienteId, recarga = 0 }: { clienteId: number; recarga?: number }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean } & EvolucaoHealth>(`/api/clientes/${clienteId}/evolucao/health`)
      .then((r) => { if (vivo) setEstado(r.ok ? { tipo: "ok", evolucao: r } : { tipo: "erro" }); })
      .catch(() => { if (vivo) setEstado({ tipo: "erro" }); });
    return () => { vivo = false; };
  }, [clienteId, recarga]);

  const ev = estado.tipo === "ok" ? estado.evolucao : null;
  const temPlanilha = !!ev?.registros.some((r) => r.origem === "planilha");
  const legenda = ev ? (
    <>
      <span className="ficha-evolucao-sub">{subtituloHealth(ev)}</span>
      <ItemLegenda cor={COR_SCORE} rotulo="Pontuação" />
      {ev.meta !== null ? <ItemLegenda cor={COR_META} rotulo="Meta da fase" tipo="tracejada" /> : null}
      {temPlanilha ? <ItemLegenda cor={COR_PLANILHA} rotulo="Saude (planilha)" tipo="ponto" /> : null}
    </>
  ) : null;

  let corpo;
  if (estado.tipo === "carregando") corpo = <EstadoEvolucao tipo="carregando" texto="Carregando..." />;
  else if (estado.tipo === "erro") corpo = <EstadoEvolucao tipo="erro" texto="Não foi possível carregar a evolução do Health Score agora." />;
  else if (!estado.evolucao.registros.length) corpo = <EstadoEvolucao texto="Sem histórico ainda" />;
  else {
    const serie = prepararSerieHealth(estado.evolucao.registros);
    const unico = serie.length === 1;
    corpo = (
      <div className="ficha-evolucao-grafico">
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={serie} margin={{ top: 8, right: 24, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--cinza-200)" strokeDasharray="3 3" />
            <XAxis dataKey="t" type="number" scale="time"
              domain={unico ? [serie[0].t - 86400000, serie[0].t + 86400000] : ["dataMin", "dataMax"]}
              tickFormatter={tempoParaDataCurta} tick={TEXTO_EIXO} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tick={TEXTO_EIXO} axisLine={false}
              tickLine={false} width={36} />
            <Tooltip content={DicaHealth} cursor={{ stroke: "var(--cinza-300)" }} />
            {ev?.meta !== null && ev?.meta !== undefined ? (
              <ReferenceLine y={ev.meta} stroke={COR_META} strokeDasharray="6 4" ifOverflow="extendDomain" />
            ) : null}
            <Scatter dataKey="planilha" name="Saude (planilha)" fill={COR_PLANILHA} isAnimationActive={false} />
            <Line dataKey="sistema" name="Pontuação" type="linear" stroke={COR_SCORE} strokeWidth={2} connectNulls
              dot={{ r: 3, fill: COR_SCORE, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return <BlocoEvolucao titulo="Evolução do Health Score" direita={legenda}>{corpo}</BlocoEvolucao>;
}
