import { useEffect, useId, useRef, useState, type ReactNode } from "react";

// Ícone de informação "ⓘ" com um balão de texto (.dica de
// static/css/ajustes-gerais.css). Abre no clique, no toque e com
// Enter/Espaço (não depende de passar o mouse); Esc ou clique fora fecham.
// O texto fica ligado ao botão por aria-describedby enquanto aberto.

export function Dica({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  const raiz = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!aberta) return;
    const fora = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberta(false);
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberta]);

  return (
    <span className="dica" ref={raiz}>
      <button
        type="button"
        className="dica-botao"
        aria-label={rotulo}
        aria-expanded={aberta}
        aria-describedby={aberta ? id : undefined}
        onClick={() => setAberta((a) => !a)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && aberta) {
            e.stopPropagation();
            setAberta(false);
          }
        }}
      >
        ⓘ
      </button>
      {aberta && <span className="dica-balao" role="tooltip" id={id}>{children}</span>}
    </span>
  );
}
