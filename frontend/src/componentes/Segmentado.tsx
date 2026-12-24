import { useRef, type KeyboardEvent } from "react";

// Botões em grupo (.segmentado de static/css/base.css). Dois usos:
// - comoAbas: role="tablist"/"tab" (aria-selected), setas/Home/End trocam de
//   aba e só a ativa entra no Tab; o painel fica com quem usa (idPainel liga
//   cada aba a ele por aria-controls).
// - alternância: botões com aria-pressed, Tab normal.
// Opção com `icone` (Material Symbols) e/ou `contador` (pílula); `pequeno` =
// 28px, para cabeçalho de card; `cor` pinta a opção quando ativa (sempre com
// ícone: a cor não pode ser a única pista). Tela nenhuma monta o seu à mão.

type Valor = string | number;
export type OpcaoSegmentado<T extends Valor> = { valor: T; rotulo: string; icone?: string; contador?: number | string; cor?: "sucesso" | "perigo" };

export function Segmentado<T extends Valor>({ opcoes, valor, aoMudar, rotulo, comoAbas = false, idPainel, pequeno = false }: {
  opcoes: OpcaoSegmentado<T>[]; valor: T; aoMudar: (v: T) => void; rotulo: string; comoAbas?: boolean; idPainel?: string; pequeno?: boolean;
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
    <div ref={raiz} className={pequeno ? "segmentado segmentado-sm" : "segmentado"} role={comoAbas ? "tablist" : "group"} aria-label={rotulo}>
      {opcoes.map((o, i) => {
        const ativo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            className={ativo ? (o.cor ? `ativo segmentado-${o.cor}` : "ativo") : undefined}
            onClick={() => aoMudar(o.valor)}
            onKeyDown={(e) => aoTeclar(e, i)}
            {...(comoAbas
              ? { role: "tab", "aria-selected": ativo, "aria-controls": idPainel, tabIndex: ativo ? 0 : -1 }
              : { "aria-pressed": ativo })}
          >
            {o.icone && <span className="material-symbols-outlined" aria-hidden="true">{o.icone}</span>}
            {o.rotulo}
            {o.contador != null && <span className="segmentado-contador">{o.contador}</span>}
          </button>
        );
      })}
    </div>
  );
}
