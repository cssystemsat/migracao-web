import type { ReactNode } from "react";

// Card de área das telas de escolha (.area-card de static/css/base.css):
// Configurações, Integrações, Templates. Ícone = nome do Material Symbols ou
// um SVG pronto.
export function AreaCard({ titulo, descricao, icone, className, onClick }: {
  titulo: string; descricao: string; icone: string | ReactNode; className?: string; onClick: () => void;
}) {
  return (
    <button type="button" className={["area-card", className].filter(Boolean).join(" ")} onClick={onClick}>
      <div className="area-card-topo">
        <span className="area-card-icone">
          {typeof icone === "string" ? <span className="material-symbols-outlined" aria-hidden="true">{icone}</span> : icone}
        </span>
        <h3 className="area-card-titulo">{titulo}</h3>
      </div>
      <p className="area-card-desc">{descricao}</p>
      <svg className="area-card-seta" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
      </svg>
    </button>
  );
}

export function GradeAreaCards({ children }: { children: ReactNode }) {
  return <div className="area-cards">{children}</div>;
}
