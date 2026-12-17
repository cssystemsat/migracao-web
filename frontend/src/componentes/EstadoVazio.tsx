// Estado vazio (ícone de relógio + título + texto opcional), mesmas classes
// do construirFichaHistoricoVazio (static/js/ficha-historico.js).
export function EstadoVazio({ titulo, texto }: { titulo: string; texto?: string }) {
  return (
    <div className="ficha-historico-vazio">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
      <p className="ficha-historico-vazio-titulo">{titulo}</p>
      {texto && <p className="ficha-historico-vazio-texto">{texto}</p>}
    </div>
  );
}
