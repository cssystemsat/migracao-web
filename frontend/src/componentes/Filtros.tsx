import type { ReactNode } from "react";

// Barra de filtros (componente .filtros de static/css/ajustes-gerais.css): um campo = rótulo em
// cima + controle. Chips = botões .filtro-chip (ativo/inativo).

export function BarraFiltros({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={["filtros", className].filter(Boolean).join(" ")}>{children}</div>;
}

type CampoProps = { rotulo: string; children: ReactNode; className?: string; comoLabel?: boolean };

export function CampoFiltro({ rotulo, children, className, comoLabel = true }: CampoProps) {
  const classes = ["filtro", className].filter(Boolean).join(" ");
  const conteudo = (
    <>
      <span className="filtro-rotulo">{rotulo}</span>
      {children}
    </>
  );
  // <label> quando há um controle só; <div> quando há vários (chips).
  return comoLabel ? <label className={classes}>{conteudo}</label> : <div className={classes}>{conteudo}</div>;
}

export function Chip({ ativo, onClick, children, className }: {
  ativo: boolean; onClick: () => void; children: ReactNode; className?: string;
}) {
  return (
    <button
      type="button"
      className={["filtro-chip", className, ativo && "ativo"].filter(Boolean).join(" ")}
      aria-pressed={ativo}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function SelectFiltro({ valor, aoMudar, opcoes, placeholder, rotuloAcessivel }: {
  valor: string; aoMudar: (v: string) => void; opcoes: string[]; placeholder: string; rotuloAcessivel?: string;
}) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)} aria-label={rotuloAcessivel}>
      <option value="">{placeholder}</option>
      {opcoes.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}
