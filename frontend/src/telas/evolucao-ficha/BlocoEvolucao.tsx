import type { CSSProperties, ReactNode } from "react";

// Um gráfico da seção "Evolução": card padrão da Ficha (.ficha-painel), título
// à esquerda e legenda/subtítulo à direita.
export function BlocoEvolucao({ titulo, direita, children }: {
  titulo: string; direita?: ReactNode; children: ReactNode;
}) {
  return (
    <section className="ficha-painel ficha-evolucao-bloco" aria-label={titulo}>
      <div className="ficha-evolucao-topo">
        <h3>{titulo}</h3>
        {direita ? <div className="ficha-evolucao-direita">{direita}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function EstadoEvolucao({ texto }: { texto: string }) {
  return <p className="placeholder ficha-evolucao-vazio">{texto}</p>;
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
