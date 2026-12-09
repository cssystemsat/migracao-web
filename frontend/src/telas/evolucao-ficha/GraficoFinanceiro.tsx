import { useEffect, useState } from "react";
import {
  Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { api } from "../../api";
import { BlocoEvolucao, EstadoEvolucao, ItemLegenda } from "./BlocoEvolucao";
import {
  formatarMoeda, formatarMoedaCurta, prepararSerieFinanceira,
  type EvolucaoFinanceira, type PontoGraficoFinanceiro,
} from "./dados";

// "Evolução financeira": barras = boleto mensal, linha = valor mínimo, nos
// últimos 12 meses (mês sem valor fica no eixo, sem barra). Boleto com
// registro real (cliente_financeiro_mensal) em cor cheia; estimado pelo mês
// de contrato (colunas 1º–12º mês da planilha) mais claro, marcado no tooltip.

const COR_BOLETO = "var(--azul)";
const COR_MINIMO = "var(--laranja)";
const TEXTO_EIXO = { fill: "var(--cinza-500)", fontSize: 11 };

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "ok"; evolucao: EvolucaoFinanceira };

function DicaFinanceiro({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const p = active && payload?.length ? (payload[0].payload as PontoGraficoFinanceiro) : null;
  if (!p) return null;
  return (
    <div className="ficha-evolucao-dica">
      <strong>{p.rotulo}</strong>
      <span>Boleto mensal: <b>{p.boleto !== null ? formatarMoeda(p.boleto) : "sem valor"}</b></span>
      {p.origem === "estimado" ? (
        <span className="ficha-evolucao-dica-nota">estimado pelo mês de contrato ({p.mes_contrato}º mês)</span>
      ) : null}
      <span>Valor mínimo: <b>{p.minimo !== null ? formatarMoeda(p.minimo) : "sem registro"}</b></span>
    </div>
  );
}

export function GraficoFinanceiro({ clienteId }: { clienteId: number }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  useEffect(() => {
    let vivo = true;
    setEstado({ tipo: "carregando" });
    api<{ ok: boolean } & EvolucaoFinanceira>(`/api/clientes/${clienteId}/evolucao/financeiro`)
      .then((r) => { if (vivo) setEstado(r.ok ? { tipo: "ok", evolucao: r } : { tipo: "erro" }); })
      .catch(() => { if (vivo) setEstado({ tipo: "erro" }); });
    return () => { vivo = false; };
  }, [clienteId]);

  const ev = estado.tipo === "ok" ? estado.evolucao : null;
  const temEstimado = !!ev?.meses.some((m) => m.origem === "estimado");
  const legenda = (
    <>
      <span className="ficha-evolucao-sub">
        Últimos 12 meses{ev?.minimo_atual !== null && ev?.minimo_atual !== undefined
          ? ` · mínimo atual ${formatarMoeda(ev.minimo_atual)}` : ""}
      </span>
      <ItemLegenda cor={COR_BOLETO} rotulo="Boleto mensal" tipo="barra" />
      {temEstimado ? <ItemLegenda cor={COR_BOLETO} rotulo="Estimado (mês de contrato)" tipo="area" /> : null}
      <ItemLegenda cor={COR_MINIMO} rotulo="Valor mínimo" />
    </>
  );

  let corpo;
  if (estado.tipo === "carregando") corpo = <EstadoEvolucao tipo="carregando" texto="Carregando..." />;
  else if (estado.tipo === "erro") corpo = <EstadoEvolucao tipo="erro" texto="Não foi possível carregar a evolução financeira agora." />;
  else if (!estado.evolucao.tem_dados) corpo = <EstadoEvolucao texto="Sem histórico ainda" />;
  else {
    const serie = prepararSerieFinanceira(estado.evolucao.meses);
    corpo = (
      <div className="ficha-evolucao-grafico">
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={serie} margin={{ top: 8, right: 24, bottom: 4, left: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--cinza-200)" strokeDasharray="3 3" />
            <XAxis dataKey="rotulo" tick={TEXTO_EIXO} axisLine={false} tickLine={false} interval={0} />
            <YAxis tick={TEXTO_EIXO} axisLine={false} tickLine={false} width={72} tickFormatter={formatarMoedaCurta} />
            <Tooltip content={DicaFinanceiro} cursor={{ fill: "var(--cinza-100)" }} />
            <Bar dataKey="boletoRegistro" name="Boleto mensal" stackId="boleto" fill={COR_BOLETO}
              radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            <Bar dataKey="boletoEstimado" name="Boleto estimado" stackId="boleto" fill={COR_BOLETO} fillOpacity={0.35}
              radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            <Line dataKey="minimo" name="Valor mínimo" type="linear" stroke={COR_MINIMO} strokeWidth={2}
              dot={{ r: 3, fill: COR_MINIMO, strokeWidth: 0 }} connectNulls={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return <BlocoEvolucao titulo="Evolução financeira" direita={legenda}>{corpo}</BlocoEvolucao>;
}
