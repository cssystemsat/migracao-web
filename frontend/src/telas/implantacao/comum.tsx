import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import type { ClienteMarcos } from "./marcos";

declare global {
  interface Window {
    abrirModalImplantacaoCliente?: (cliente: ClienteMarcos) => void;
    // O JS antigo chama depois de salvar o modal de cliente, importar etc.
    recarregarControleMarcos?: () => void;
    // Cache da lista no JS antigo (Ficha e busca global da topbar).
    guardarImplantacaoClientesCache?: (lista: ClienteMarcos[]) => void;
  }
}

// Abre a Ficha do cliente (todo cliente tem IdCentral; ver
// docs/HISTORICO_DECISOES.md, 2026-12-22).
export function abrirCliente(c: ClienteMarcos) {
  if (c.idcentral) window.irParaFicha?.(c.idcentral);
}

// Linha/tile clicável dos dashboards de Implantação e Onboarding: div com
// papel de botão (o CSS de .di-ranking-linha, .lista-atrasados-item e
// .stat-tile é de div; um <button> herdaria o estilo de botão).
export function LinhaClicavel({ className, aoClicar, rotulo, estilo, children }: {
  className: string; aoClicar?: () => void; rotulo?: string; estilo?: CSSProperties; children: ReactNode;
}) {
  if (!aoClicar) return <div className={className} style={estilo}>{children}</div>;
  const teclar = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aoClicar(); }
  };
  const extra = className.includes("di-ranking-linha") ? " di-ranking-linha-clicavel" : "";
  return (
    <div className={`${className}${extra}`} role="button" tabIndex={0} aria-label={rotulo} style={estilo}
      onClick={aoClicar} onKeyDown={teclar}>
      {children}
    </div>
  );
}
