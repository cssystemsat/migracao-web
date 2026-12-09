import type { CSSProperties, ReactNode } from "react";
import { Card, EstadoCard } from "../../componentes/Card";

// Um gráfico da seção "Evolução": Card padrão (componentes/Card.tsx), título
// à esquerda e legenda/subtítulo à direita.
export function BlocoEvolucao({ titulo, direita, children }: {
  titulo: string; direita?: ReactNode; children: ReactNode;
}) {
  return <Card titulo={titulo} direita={direita} className="ficha-evolucao-bloco">{children}</Card>;
}

// Carregando/erro/"Sem histórico ainda": estado padrão do Card, centralizado.
export function EstadoEvolucao({ texto, tipo = "vazio" }: { texto: string; tipo?: "carregando" | "vazio" | "erro" }) {
  return <EstadoCard tipo={tipo} texto={texto} grande />;
}

export function ItemLegenda({ cor, rotulo, tipo = "linha" }: {
  cor: string; rotulo: string; tipo?: "linha" | "area" | "tracejada" | "barra" | "ponto";
}) {
  return (
    <span className="ficha-evolucao-legenda-item">
      <span className={`ficha-evolucao-legenda-marca ${tipo}`} style={{ "--cor": cor } as CSSProperties} />
      {rotulo}
    </span>
  );
}
