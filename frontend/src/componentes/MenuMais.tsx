import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Botao } from "./Botao";

// Menu "⋯" de uma linha de lista: botão + .app-menu-dropdown. Fecha ao
// escolher, com Esc ou clicando fora. Sem espaço embaixo, abre para cima.
export type ItemMenuMais = { rotulo: string; aoClicar: () => void; perigo?: boolean };

export function MenuMais({ rotulo, itens }: { rotulo: string; itens: ItemMenuMais[] }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [acima, setAcima] = useState(false);

  useLayoutEffect(() => {
    setAcima(aberto && !!lista.current && lista.current.getBoundingClientRect().bottom > window.innerHeight - 16);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  return (
    <span ref={raiz} className="menu-mais" onKeyDown={(e) => {
      if (e.key !== "Escape" || !aberto) return;
      e.stopPropagation();
      setAberto(false);
      botao.current?.focus();
    }}>
      <Botao ref={botao} papel="ghost" title="Mais opções" aria-label={rotulo} aria-haspopup="menu" aria-expanded={aberto}
        onClick={() => setAberto((x) => !x)}>
        <span className="material-symbols-outlined" aria-hidden="true">more_horiz</span>
      </Botao>
      {aberto ? (
        <div ref={lista} className={`app-menu-dropdown${acima ? " acima" : ""}`} role="menu">
          {itens.map((item) => (
            <button key={item.rotulo} type="button" role="menuitem" className={`app-menu-item${item.perigo ? " app-menu-perigo" : ""}`}
              onClick={() => {
                // O foco volta ao "⋯" antes: é para lá que o modal o devolve ao fechar.
                botao.current?.focus();
                setAberto(false);
                item.aoClicar();
              }}>{item.rotulo}</button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
