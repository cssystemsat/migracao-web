import type { ReactNode } from "react";
import type { SentidoOrdem } from "./tabela/ordenacao";

// Cabeçalho de coluna ordenável: <th aria-sort> com um <button> dentro
// (Enter/Espaço/clique). A seta ▲/▼ mostra o sentido na coluna ativa; nas
// outras, um ↕ discreto indica que dá para ordenar. Quem usa guarda a ordem
// (na Churn, na URL) e anuncia a mudança (aria-live). O conteúdo é um flex:
// botão (flex: 1) + `extra` opcional à direita (lugar do funil de filtro).

export type { SentidoOrdem };

export function CabecalhoOrdenavel<C extends string>({ campo, rotulo, ativo, sentido, aoOrdenar, className, sentidoInicial = "asc", extra }: {
  campo: C;
  rotulo: string;
  ativo: boolean;
  sentido: SentidoOrdem;
  aoOrdenar: (campo: C, sentido: SentidoOrdem) => void;
  className?: string;
  sentidoInicial?: SentidoOrdem; // ao escolher a coluna (ex.: datas e valores começam do maior)
  extra?: ReactNode;
}) {
  const proximo: SentidoOrdem = ativo ? (sentido === "asc" ? "desc" : "asc") : sentidoInicial;
  return (
    <th className={["th-ordenavel", className].filter(Boolean).join(" ")}
      aria-sort={ativo ? (sentido === "asc" ? "ascending" : "descending") : "none"}>
      <div className="th-ordenavel-conteudo">
        <button type="button" className="th-ordenavel-botao" onClick={() => aoOrdenar(campo, proximo)}
          title={`Ordenar por ${rotulo.toLowerCase()}`}>
          {rotulo}
          <span className={`th-ordenavel-seta${ativo ? " ativo" : ""}`} aria-hidden="true">
            {ativo ? (sentido === "asc" ? "▲" : "▼") : "↕"}
          </span>
        </button>
        {extra != null && <span className="th-ordenavel-extra">{extra}</span>}
      </div>
    </th>
  );
}
