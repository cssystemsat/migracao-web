import type { CSSProperties, ReactNode } from "react";

// Cartões da tela de Churn que viram componente (mesmas classes do
// static/css/crm.css: .churn-kpi-card, .churn-grafico-card). A cor do KPI vem por
// variável CSS (--kpi-cor), como no HTML antigo.

// `info`: ícone ⓘ ao lado do rótulo (componente Dica). `children`: linhas
// abaixo do valor (comparações, nota secundária). `corValor`: só quando o número
// usa um tom que o rótulo pequeno não pode usar (contraste).
export function CartaoKpi({ rotulo, valor, sub, cor, corValor, info, children }: {
  rotulo: string; valor: ReactNode; sub?: ReactNode; cor: string; corValor?: string; info?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className="churn-kpi-card" style={{ "--kpi-cor": cor } as CSSProperties}>
      <div className="churn-kpi-topo">
        <div className="churn-kpi-label">{rotulo}</div>
        {info}
      </div>
      <div className="churn-kpi-valor" style={corValor ? { color: corValor } : undefined}>{valor}</div>
      {sub ? <div className="churn-kpi-sub">{sub}</div> : null}
      {children}
    </div>
  );
}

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
