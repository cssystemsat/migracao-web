import type { ReactNode } from "react";
import { CampoFiltro } from "./Filtros";

// Período num bloco só: atalho à esquerda ("Esse ano") e o intervalo à
// direita ("Jan 2026 → Dez 2026"). Cada ponta é um <CampoCalendario>: clicar
// abre o calendário, e também dá para digitar.
export function PeriodoFiltro<T extends string>({ rotulo = "Período", valor, atalhos, aoMudar, padrao, textoAtivo, de, ate, aoLimpar }: {
  rotulo?: string;
  valor: T;
  atalhos: { valor: T; rotulo: string; desabilitado?: boolean }[];
  aoMudar: (v: T) => void;
  padrao: T;
  textoAtivo: string; // texto do chip quando não é o padrão
  de?: ReactNode; // sem as pontas, o bloco fica só com o atalho
  ate?: ReactNode;
  aoLimpar?: () => void;
}) {
  return (
    <CampoFiltro rotulo={rotulo} className="filtro-periodo" ativo={valor === padrao ? null : textoAtivo}
      aoLimpar={aoLimpar ?? (() => aoMudar(padrao))}>
      <div className="filtro-periodo-bloco">
        <div className="filtro-controle">
          <select aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value as T)}>
            {atalhos.map((a) => <option key={a.valor} value={a.valor} disabled={a.desabilitado}>{a.rotulo}</option>)}
          </select>
        </div>
        {de && ate && (
          <div className="filtro-periodo-intervalo">
            <span className="material-symbols-outlined" aria-hidden="true">calendar_month</span>
            {de}
            <span className="filtro-periodo-seta" aria-hidden="true">→</span>
            {ate}
          </div>
        )}
      </div>
    </CampoFiltro>
  );
}
