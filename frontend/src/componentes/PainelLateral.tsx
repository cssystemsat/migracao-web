import { useEffect, useState, type ReactNode } from "react";

// Painel da coluna lateral do Dashboard inicial (2026-12-08): título, resumo
// à direita e botão de recolher (estado no localStorage, por painel). Classes
// em static/css/dashboard.css (.painel-lateral*). Avisa a coluna
// (window.atualizarStickyLateral) quando muda de altura.

declare global {
  interface Window {
    atualizarStickyLateral?: () => void;
  }
}

function lerRecolhido(chave: string) {
  try { return localStorage.getItem(chave) === "1"; } catch { return false; }
}
function gravarRecolhido(chave: string, v: boolean) {
  try { localStorage.setItem(chave, v ? "1" : "0"); } catch { /* sem storage */ }
}

export function PainelLateral({ titulo, chaveRecolhido, resumo, className, children }: {
  titulo: string;
  chaveRecolhido: string;
  // Recebe se está recolhido (o resumo recolhido costuma ser mais completo).
  resumo?: (recolhido: boolean) => ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const [recolhido, setRecolhido] = useState(() => lerRecolhido(chaveRecolhido));
  useEffect(() => { window.atualizarStickyLateral?.(); });
  const alternar = () => { gravarRecolhido(chaveRecolhido, !recolhido); setRecolhido(!recolhido); };
  const rotulo = recolhido ? "Expandir painel" : "Recolher painel";
  return (
    <section className={`painel-lateral${className ? ` ${className}` : ""}${recolhido ? " recolhido" : ""}`} aria-label={titulo}>
      <div className="painel-lateral-topo">
        <h3 className="painel-lateral-titulo">{titulo}</h3>
        {resumo && <span className="painel-lateral-resumo">{resumo(recolhido)}</span>}
        <button type="button" className="btn-ghost btn-icon painel-lateral-recolher" onClick={alternar}
          aria-expanded={!recolhido} aria-label={rotulo} title={rotulo}>
          <span className="material-symbols-outlined" aria-hidden="true">{recolhido ? "expand_more" : "expand_less"}</span>
        </button>
      </div>
      {!recolhido && <div className="painel-lateral-corpo">{children}</div>}
    </section>
  );
}
