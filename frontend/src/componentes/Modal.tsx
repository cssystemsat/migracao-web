import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Modal padrão das telas React: portal no <body>, mesmas classes dos modais
// antigos (.overlay/.modal/.modal-header/.modal-body, static/css/base.css) e
// rodapé .modal-rodape. X com aria-label "Fechar"; Esc fecha só o modal de
// cima quando há mais de um aberto (ex.: Finalizar sobre Detalhes).

const pilha: string[] = [];

export function Modal({ titulo, subtitulo, lateral, aoFechar, rodape, estreito, className, classeOverlay, classeCorpo, focarCampo = true, children }: {
  titulo: ReactNode;
  // Linha de apoio abaixo do título (.modal-subtitulo).
  subtitulo?: ReactNode;
  // Barra lateral (.modal-sidebar-config): fica antes do cabeçalho, filha
  // direta do .modal, como a grade de .tem-sidebar-config espera.
  lateral?: ReactNode;
  aoFechar: () => void;
  rodape?: ReactNode;
  estreito?: boolean;
  className?: string;
  // Classes extras do fundo (.overlay) e do corpo (.modal-body).
  classeOverlay?: string;
  classeCorpo?: string;
  // false: abre com foco no próprio modal (ex.: Detalhes da tarefa, para o
  // campo de comentário no fim não puxar a rolagem para baixo).
  focarCampo?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    pilha.push(id);
    const anterior = document.activeElement as HTMLElement | null;
    // Foco no campo marcado com data-autofoco; senão no primeiro campo; sem
    // campo, no próprio modal.
    const primeiro = focarCampo
      ? caixa.current?.querySelector<HTMLElement>(".modal-body [data-autofoco]")
        ?? caixa.current?.querySelector<HTMLElement>(".modal-body :is(input:not([type=hidden]), textarea, select, button)")
      : null;
    (primeiro ?? caixa.current)?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || pilha[pilha.length - 1] !== id || e.defaultPrevented) return;
      e.preventDefault();
      fechar.current();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      pilha.splice(pilha.indexOf(id), 1);
      if (anterior?.isConnected) anterior.focus();
    };
  }, [id]);

  return createPortal(
    <div className={["overlay", classeOverlay].filter(Boolean).join(" ")}>
      <div ref={caixa} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${id}-titulo`}
        className={["modal", estreito && "modal-estreito", className].filter(Boolean).join(" ")}>
        {lateral}
        <div className="modal-header">
          {subtitulo != null ? (
            <div>
              <h3 id={`${id}-titulo`}>{titulo}</h3>
              <p className="modal-subtitulo">{subtitulo}</p>
            </div>
          ) : <h3 id={`${id}-titulo`}>{titulo}</h3>}
          <button type="button" className="btn-ghost btn-sm modal-fechar" aria-label="Fechar" onClick={aoFechar}>
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        <div className={["modal-body", classeCorpo].filter(Boolean).join(" ")}>{children}</div>
        {rodape != null ? <div className="modal-rodape">{rodape}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
