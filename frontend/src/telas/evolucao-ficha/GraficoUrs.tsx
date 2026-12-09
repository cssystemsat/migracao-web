import { useEffect, useState } from "react";
import {
  Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { api } from "../../api";
import { BlocoEvolucao, EstadoEvolucao, ItemLegenda } from "./BlocoEvolucao";
import {
  dataBr, dataCurta, formatarNumero, formatarPct, prepararSerieUrs, rotuloPeriodoUrs, tempoParaDataCurta,
  type EvolucaoUrs, type PeriodoUrs, type PontoGraficoUrs,
} from "./dados";

// "Evolução de URs": total da base x atualizadas (ur_comunicacao), em degrau
// — a planilha só registra dias com variação, então o valor vale até a
// próxima medição (sem interpolar). Área âmbar = sem comunicação.

const COR_TOTAL = "var(--azul)";
const COR_ATUALIZADAS = "var(--verde)";
const COR_SEM_COMUNICACAO = "var(--amarelo)";
const TEXTO_EIXO = { fill: "var(--cinza-500)", fontSize: 11 };

// Eixo Y em volta dos valores, com marcas arredondadas (começar em 0
// achataria a variação, que é o que interessa aqui).
const DOMINIO_Y_URS: ["auto", "auto"] = ["auto", "auto"];

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "ok"; evolucao: EvolucaoUrs };

function DicaUrs({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const p = active && payload?.length ? (payload[0].payload as PontoGraficoUrs) : null;
  if (!p) return null;
  return (
    <div className="ficha-evolucao-dica">
      <strong>{dataBr(p.data)}</strong>
      {!p.medicao ? <span className="ficha-evolucao-dica-nota">valor medido em {dataCurta(p.medido_em)}</span> : null}
      <span>Total da base: <b>{formatarNumero(p.total)}</b></span>
      <span>Atualizadas: <b>{formatarNumero(p.atualizadas)}</b></span>
      <span>Sem comunicação: <b>{formatarNumero(p.sem_comunicacao)}</b></span>
      <span>Desatualizadas: <b>{formatarPct(p.pct_desatualizadas)}</b></span>
    </div>
  );
}

// Bolinha só nas medições reais (os pontos de degrau não são medição).
function pontoSeMedicao(cor: string) {
  return (props: { cx?: number; cy?: number; payload?: PontoGraficoUrs; index?: number }) => {
    const { cx, cy, payload, index } = props;
    if (!payload?.medicao || cx === undefined || cy === undefined) return <g key={`v-${index}`} />;
    return <circle key={`p-${index}`} cx={cx} cy={cy} r={3} fill={cor} />;
  };
}

export function GraficoUrs({ clienteId, periodo }: { clienteId: number; periodo: PeriodoUrs }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  useEffect(() => {
    let vivo = true;
    setEstado({ tipo: "carregando" });
    api<{ ok: boolean } & EvolucaoUrs>(`/api/clientes/${clienteId}/evolucao/urs?dias=${periodo}`)
      .then((r) => { if (vivo) setEstado(r.ok ? { tipo: "ok", evolucao: r } : { tipo: "erro" }); })
      .catch(() => { if (vivo) setEstado({ tipo: "erro" }); });
    return () => { vivo = false; };
  }, [clienteId, periodo]);

  const legenda = (
    <>
      <span className="ficha-evolucao-sub">{rotuloPeriodoUrs(periodo)}</span>
      <ItemLegenda cor={COR_TOTAL} rotulo="Total da base" />
      <ItemLegenda cor={COR_ATUALIZADAS} rotulo="Atualizadas" />
      <ItemLegenda cor={COR_SEM_COMUNICACAO} rotulo="Sem comunicação" tipo="area" />
    </>
  );

  let corpo;
  if (estado.tipo === "carregando") corpo = <EstadoEvolucao tipo="carregando" texto="Carregando..." />;
  else if (estado.tipo === "erro") corpo = <EstadoEvolucao tipo="erro" texto="Não foi possível carregar a evolução das URs agora." />;
  else if (!estado.evolucao.pontos.length) corpo = <EstadoEvolucao texto="Sem histórico ainda" />;
  else {
    const serie = prepararSerieUrs(estado.evolucao.pontos);
    corpo = (
      <div className="ficha-evolucao-grafico">
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={serie} margin={{ top: 8, right: 24, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--cinza-200)" strokeDasharray="3 3" />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]}
              tickFormatter={tempoParaDataCurta} tick={TEXTO_EIXO} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tick={TEXTO_EIXO} axisLine={false} tickLine={false} width={56} allowDecimals={false}
              domain={DOMINIO_Y_URS} tickFormatter={formatarNumero} />
            <Tooltip content={DicaUrs} cursor={{ stroke: "var(--cinza-300)" }} />
            <Area dataKey="faixa" type="stepAfter" fill={COR_SEM_COMUNICACAO} fillOpacity={0.18} stroke="none"
              isAnimationActive={false} activeDot={false} />
            <Line dataKey="total" name="Total da base" type="stepAfter" stroke={COR_TOTAL} strokeWidth={2}
              dot={pontoSeMedicao(COR_TOTAL)} activeDot={{ r: 4 }} isAnimationActive={false} />
            <Line dataKey="atualizadas" name="Atualizadas" type="stepAfter" stroke={COR_ATUALIZADAS} strokeWidth={2}
              dot={pontoSeMedicao(COR_ATUALIZADAS)} activeDot={{ r: 4 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return <BlocoEvolucao titulo="Evolução de URs" direita={legenda}>{corpo}</BlocoEvolucao>;
}
