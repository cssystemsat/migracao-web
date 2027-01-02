// Linha de comparação de um KPI: "▲ +3 (+27%) vs jul–set/26". A cor diz se
// piorou ou melhorou (classes .variacao-* de static/css/ajustes-gerais.css),
// mas não é o único sinal: seta, sinal ± e um aria-label por extenso.

export type SentidoVariacao = "piora" | "melhora" | "neutro" | "igual";

export function LinhaVariacao({ diferenca, percentual, sentido, contra, formatar, unidadeExtenso }: {
  diferenca: number;
  percentual: number | null;
  sentido: SentidoVariacao;
  contra: string; // ex.: "jul–set/26"
  formatar: (v: number) => string; // valor absoluto da diferença
  unidadeExtenso: string | [string, string]; // ex.: ["cancelamento", "cancelamentos"]
}) {
  const seta = sentido === "igual" ? "=" : diferenca > 0 ? "▲" : "▼";
  const sinal = diferenca > 0 ? "+" : diferenca < 0 ? "−" : "";
  const pct = percentual === null || sentido === "igual"
    ? ""
    : ` (${sinal}${Math.abs(percentual * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%)`;
  const unidade = typeof unidadeExtenso === "string" ? unidadeExtenso
    : Math.abs(diferenca) === 1 ? unidadeExtenso[0] : unidadeExtenso[1];
  const texto = sentido === "igual" ? "igual" : `${sinal}${formatar(Math.abs(diferenca))}${pct}`;
  const extenso = sentido === "igual"
    ? `igual a ${contra}`
    : `${formatar(Math.abs(diferenca))} ${unidade} a ${diferenca > 0 ? "mais" : "menos"} que em ${contra}${pct}`
      + (sentido === "piora" ? ", piora" : sentido === "melhora" ? ", melhora" : "");
  return (
    <div className={`dash-indicador-comparacao variacao-${sentido}`} aria-label={extenso} role="note">
      <span aria-hidden="true">{seta} {texto} <span className="dash-indicador-contra">vs {contra}</span></span>
    </div>
  );
}
