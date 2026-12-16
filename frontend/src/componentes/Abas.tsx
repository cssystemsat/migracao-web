import { useRef, type KeyboardEvent } from "react";

// Os dois componentes de abas do sistema (2026-12-16), versões React dos do
// JS antigo (construirAbasNavegador / construirAbasSimples em
// static/js/ficha.js), com as mesmas classes:
// - AbasNavegador: estilo navegador / fichário (.ficha-subabas-navegador,
//   static/css/ficha.css) — as abas da Ficha do cliente.
// - AbasSimples: sublinhadas (.abas-simples, static/css/base.css) — telas
//   NPS e Contatos.
// Nunca montar barra de abas à mão. Acessibilidade: role="tablist"/"tab",
// aria-selected, aria-controls para o painel (idPainel); setas, Home e End
// trocam de aba e só a ativa entra no Tab. `contador`: número em pílula ao
// lado do rótulo (ex.: pendências).

export type Aba<T extends string> = { valor: T; rotulo: string; icone?: string; contador?: number; desabilitada?: boolean };

type Props<T extends string> = {
  abas: Aba<T>[]; valor: T; aoMudar: (v: T) => void; rotulo: string; idPainel?: string; className?: string;
};

const ESTILOS = {
  navegador: { barra: "ficha-subabas ficha-subabas-navegador", aba: "ficha-subaba", icone: "ficha-subaba-icone", texto: "ficha-subaba-texto" },
  simples: { barra: "abas-simples", aba: "aba-simples", icone: "aba-simples-icone", texto: "aba-simples-texto" },
};

function BarraAbas<T extends string>({ estilo, abas, valor, aoMudar, rotulo, idPainel, className }: Props<T> & {
  estilo: keyof typeof ESTILOS;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const classes = ESTILOS[estilo];
  const habilitadas = abas.map((a, i) => (a.desabilitada ? -1 : i)).filter((i) => i >= 0);

  function aoTeclar(e: KeyboardEvent, i: number) {
    const pos = habilitadas.indexOf(i);
    const n = habilitadas.length;
    const destinoPos = { ArrowRight: (pos + 1) % n, ArrowLeft: (pos - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (destinoPos === undefined || !n) return;
    e.preventDefault();
    const destino = habilitadas[destinoPos];
    aoMudar(abas[destino].valor);
    raiz.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[destino]?.focus();
  }

  return (
    <div ref={raiz} role="tablist" aria-label={rotulo} className={[classes.barra, className].filter(Boolean).join(" ")}>
      {abas.map((a, i) => {
        const ativa = a.valor === valor;
        return (
          <button key={a.valor} type="button" role="tab" aria-selected={ativa} aria-controls={idPainel}
            tabIndex={ativa ? 0 : -1} disabled={a.desabilitada} className={`${classes.aba}${ativa ? " ativo" : ""}`}
            onClick={() => { if (!ativa) aoMudar(a.valor); }} onKeyDown={(e) => aoTeclar(e, i)}>
            {a.icone && <span className={`material-symbols-outlined ${classes.icone}`} aria-hidden="true">{a.icone}</span>}
            {/* data-texto reserva a largura do texto em negrito (a aba não "pula" ao ativar). */}
            <span className={classes.texto} data-texto={a.rotulo}>{a.rotulo}</span>
            {a.contador !== undefined && <span className="aba-contador">{a.contador}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function AbasNavegador<T extends string>(props: Props<T>) {
  return <BarraAbas estilo="navegador" {...props} />;
}

export function AbasSimples<T extends string>(props: Props<T>) {
  return <BarraAbas estilo="simples" {...props} />;
}
