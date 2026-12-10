import type { ReactNode } from "react";

// Switch liga/desliga com o visual do switch do tema (.switch-tema, base.css).
export function Switch({ ligado, aoMudar, rotulo, dica, desabilitado }: {
  ligado: boolean; aoMudar: (v: boolean) => void; rotulo: ReactNode; dica?: ReactNode; desabilitado?: boolean;
}) {
  return (
    <label className="campo-switch">
      <span className="switch-tema">
        <input type="checkbox" role="switch" checked={ligado} disabled={desabilitado} onChange={(e) => aoMudar(e.target.checked)} />
        <span className="switch-tema-trilho" />
      </span>
      <span className="campo-switch-textos">
        <span className="campo-switch-rotulo">{rotulo}</span>
        {dica != null ? <span className="campo-switch-dica">{dica}</span> : null}
      </span>
    </label>
  );
}
