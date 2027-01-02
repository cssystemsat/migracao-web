import type { ReactNode } from "react";

// Cartão de gráfico da tela de Churn (.churn-grafico-card, static/css/crm.css).
// O card de KPI é o Indicador (Dashboard.tsx).

// `acoes`: à direita do título (abas, alternância). `className`: ex. o cartão
// em destaque que ocupa duas colunas.
export function CartaoGrafico({ titulo, children, nota, acoes, className }: {
  titulo: string; children: ReactNode; nota?: ReactNode; acoes?: ReactNode; className?: string;
}) {
  return (
    <div className={["churn-grafico-card", className].filter(Boolean).join(" ")}>
      {acoes
        ? <div className="churn-grafico-topo"><h3>{titulo}</h3>{acoes}</div>
        : <h3>{titulo}</h3>}
      {children}
      {nota ? <p className="churn-grafico-nota">{nota}</p> : null}
    </div>
  );
}
