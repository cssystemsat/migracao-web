import type { HTMLAttributes, MouseEvent } from "react";

// Tag de status do sistema (2026-12-28). Visual em static/css/tag.css; qual
// status usa qual tom e texto, em src/statusTag.ts. `texto` é obrigatório: a
// cor nunca é a única informação. Com `aoClicar` vira <button> (Enter, Espaço
// e foco nativos). Botão de filtro não é tag: usar o Chip (Filtros.tsx).

export type TomTag = "neutro" | "info" | "marca" | "sucesso" | "atencao" | "perigo" | "critico";

// `solido` só existe com perigo (hoje, só cliente cancelado).
export type AparenciaTag = { tom: "perigo"; solido?: boolean } | { tom: Exclude<TomTag, "perigo">; solido?: never };

type Props = AparenciaTag & {
  texto: string;
  tamanho?: "pequeno" | "medio";
  // Nome do ícone na fonte Material Symbols.
  icone?: string;
  aoClicar?: (e: MouseEvent<HTMLButtonElement>) => void;
} & Omit<HTMLAttributes<HTMLElement>, "children" | "className" | "style" | "onClick">;

export function Tag({ texto, tom, solido, tamanho = "pequeno", icone, aoClicar, ...resto }: Props) {
  const className = `tag tag--${tamanho} tag--${tom}${solido ? " tag--solido" : ""}`;
  const conteudo = (
    <>
      {icone && <span className="material-symbols-outlined" aria-hidden="true">{icone}</span>}
      <span>{texto}</span>
    </>
  );
  return aoClicar
    ? <button {...resto} type="button" className={className} onClick={aoClicar}>{conteudo}</button>
    : <span {...resto} className={className}>{conteudo}</span>;
}
