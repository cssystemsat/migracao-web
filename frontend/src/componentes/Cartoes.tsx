import type { CSSProperties, ReactNode } from "react";

// Cartões da tela de Churn que viram componente (mesmas classes do
// static/css/crm.css: .churn-kpi-card, .churn-grafico-card). A cor do KPI vem por
// variável CSS (--kpi-cor), como no HTML antigo.

export function CartaoKpi({ rotulo, valor, sub, cor }: {
  rotulo: string; valor: ReactNode; sub?: ReactNode; cor: string;
}) {
  return (
    <div className="churn-kpi-card" style={{ "--kpi-cor": cor } as CSSProperties}>
      <div className="churn-kpi-label">{rotulo}</div>
      <div className="churn-kpi-valor">{valor}</div>
      {sub ? <div className="churn-kpi-sub">{sub}</div> : null}
    </div>
  );
}

export function CartaoGrafico({ titulo, children, nota }: { titulo: string; children: ReactNode; nota?: ReactNode }) {
  return (
    <div className="churn-grafico-card">
      <h3>{titulo}</h3>
      {children}
      {nota ? <p className="churn-grafico-nota">{nota}</p> : null}
    </div>
  );
}
