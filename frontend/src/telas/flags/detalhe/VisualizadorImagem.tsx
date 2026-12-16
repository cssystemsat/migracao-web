import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

// Imagem grande por cima do detalhe da flag, sem sair da página. Fecha no
// Esc, no "Fechar" ou clicando fora da imagem. O Esc é pego na fase de
// captura e marcado (preventDefault), pra o Modal de baixo não fechar junto.
export function VisualizadorImagem({ url, nome, aoFechar }: { url: string; nome: string; aoFechar: () => void }) {
  const fechar = useRef<HTMLButtonElement>(null);
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    fechar.current?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      aoFecharRef.current();
    };
    document.addEventListener("keydown", aoTeclar, true);
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      if (anterior?.isConnected) anterior.focus();
    };
  }, []);

  return createPortal(
    <div className="overlay overlay-imagem" role="dialog" aria-modal="true" aria-label={nome}
      onClick={(e) => {
        const alvo = e.target as HTMLElement;
        if (alvo === e.currentTarget || alvo.classList.contains("visualizador-imagem")) aoFechar();
      }}>
      <figure className="visualizador-imagem">
        <img src={url} alt={nome} />
        <figcaption className="visualizador-imagem-barra">
          <span className="visualizador-imagem-nome" title={nome}>{nome}</span>
          <a className="btn-secondary btn-sm" href={`${url}?baixar=1`}>Baixar</a>
          <a className="btn-secondary btn-sm" href={url} target="_blank" rel="noopener">Abrir em nova aba</a>
          <button ref={fechar} type="button" className="btn-secondary btn-sm" onClick={aoFechar}>Fechar</button>
        </figcaption>
      </figure>
    </div>,
    document.body,
  );
}
