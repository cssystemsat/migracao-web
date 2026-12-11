import { useRef, type KeyboardEvent } from "react";

// Botões em grupo (.segmentado de static/css/base.css). Dois usos:
// - comoAbas: role="tablist"/"tab" (aria-selected), setas/Home/End trocam de
//   aba e só a ativa entra no Tab; o painel fica com quem usa (idPainel liga
//   cada aba a ele por aria-controls).
// - alternância: botões com aria-pressed, Tab normal.

export type OpcaoSegmentado<T extends string> = { valor: T; rotulo: string };

export function Segmentado<T extends string>({ opcoes, valor, aoMudar, rotulo, comoAbas = false, idPainel }: {
  opcoes: OpcaoSegmentado<T>[]; valor: T; aoMudar: (v: T) => void; rotulo: string; comoAbas?: boolean; idPainel?: string;
}) {
  const raiz = useRef<HTMLDivElement>(null);

  function aoTeclar(e: KeyboardEvent, i: number) {
    if (!comoAbas) return;
    const n = opcoes.length;
    const destino = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    aoMudar(opcoes[destino].valor);
    raiz.current?.querySelectorAll<HTMLButtonElement>("button")[destino]?.focus();
  }

  return (
    <div ref={raiz} className="segmentado" role={comoAbas ? "tablist" : "group"} aria-label={rotulo}>
      {opcoes.map((o, i) => {
        const ativo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            className={ativo ? "ativo" : undefined}
            onClick={() => aoMudar(o.valor)}
            onKeyDown={(e) => aoTeclar(e, i)}
            {...(comoAbas
              ? { role: "tab", "aria-selected": ativo, "aria-controls": idPainel, tabIndex: ativo ? 0 : -1 }
              : { "aria-pressed": ativo })}
          >
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}
