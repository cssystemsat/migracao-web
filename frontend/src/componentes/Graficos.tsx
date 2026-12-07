import {
  Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

// Gráficos (Recharts) com o visual do sistema: cores e textos pelas
// variáveis de static/css/base.css (tema claro e escuro), grade discreta, uma série por
// gráfico (sem eixo duplo), tooltip no hover e rótulo de valor na barra.

const TEXTO_EIXO = { fill: "var(--cinza-500)", fontSize: 11 };
const GRADE = "var(--cinza-200)";
const ESTILO_TOOLTIP = {
  contentStyle: {
    background: "var(--painel)", border: "1px solid var(--cinza-200)", borderRadius: 6, fontSize: 12,
    color: "var(--cinza-900)",
  },
  labelStyle: { color: "var(--cinza-900)", fontWeight: 700 },
  itemStyle: { color: "var(--cinza-700)" },
  cursor: { fill: "var(--cinza-100)" },
};

export type ItemGrafico = { nome: string; valor: number };

export function SemDados() {
  return <p className="placeholder">Sem dados.</p>;
}

// Barras horizontais: categoria no eixo Y, valor para a direita.
export function BarrasHorizontais({ itens, cor, rotuloValor = "Cancelamentos", larguraRotulo = 130 }: {
  itens: ItemGrafico[]; cor: string; rotuloValor?: string; larguraRotulo?: number;
}) {
  if (!itens.length) return <SemDados />;
  const altura = itens.length * 30 + 30;
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <BarChart data={itens} layout="vertical" margin={{ top: 4, right: 28, bottom: 4, left: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke={GRADE} strokeDasharray="3 3" />
        <XAxis type="number" allowDecimals={false} tick={TEXTO_EIXO} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="nome" width={larguraRotulo} tick={TEXTO_EIXO} axisLine={false} tickLine={false}
          interval={0} />
        <Tooltip {...ESTILO_TOOLTIP} formatter={(v) => [v, rotuloValor]} />
        <Bar dataKey="valor" fill={cor} radius={[0, 4, 4, 0]} isAnimationActive maxBarSize={22}>
          <LabelList dataKey="valor" position="right" style={{ fill: "var(--cinza-900)", fontSize: 11, fontWeight: 700 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// Barras verticais: categoria no eixo X (faixas fixas, ex.: tempo de casa).
export function BarrasVerticais({ itens, cor, rotuloValor = "Cancelamentos" }: {
  itens: ItemGrafico[]; cor: string; rotuloValor?: string;
}) {
  if (!itens.length) return <SemDados />;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={itens} margin={{ top: 18, right: 8, bottom: 4, left: -16 }}>
        <CartesianGrid vertical={false} stroke={GRADE} strokeDasharray="3 3" />
        <XAxis dataKey="nome" tick={TEXTO_EIXO} axisLine={false} tickLine={false} interval={0} />
        <YAxis allowDecimals={false} tick={TEXTO_EIXO} axisLine={false} tickLine={false} />
        <Tooltip {...ESTILO_TOOLTIP} formatter={(v) => [v, rotuloValor]} />
        <Bar dataKey="valor" fill={cor} radius={[4, 4, 0, 0]} maxBarSize={48}>
          <LabelList dataKey="valor" position="top" style={{ fill: "var(--cinza-900)", fontSize: 11, fontWeight: 700 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// Linha mês a mês. `formatar` vale para eixo e tooltip; valor null = sem
// ponto (ex.: taxa antes do corte).
export function LinhaMensal<T extends { rotulo: string }>({ dados, chave, cor, nome, formatar = String }: {
  dados: T[]; chave: keyof T & string; cor: string; nome: string; formatar?: (v: number) => string;
}) {
  if (!dados.length) return <SemDados />;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={dados} margin={{ top: 10, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRADE} strokeDasharray="3 3" />
        <XAxis dataKey="rotulo" tick={TEXTO_EIXO} axisLine={false} tickLine={false} minTickGap={8} />
        <YAxis tick={TEXTO_EIXO} axisLine={false} tickLine={false} width={64}
          tickFormatter={(v: number) => formatar(v)} allowDecimals={chave !== "cancelamentos"} />
        <Tooltip {...ESTILO_TOOLTIP} cursor={{ stroke: "var(--cinza-300)" }}
          formatter={(v) => [typeof v === "number" ? formatar(v) : "—", nome]} />
        <Line type="monotone" dataKey={chave} name={nome} stroke={cor} strokeWidth={2}
          dot={{ r: 3, fill: cor, strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
