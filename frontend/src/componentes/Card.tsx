import type { CSSProperties, ReactNode } from "react";

// Card padrão do sistema (2026-12-08, padronização da Visão Geral da Ficha).
// Classes em static/css/cartao.css. Anatomia fixa:
//   topo:   título · contador (chip) · ........ · direita (meta/legenda) · ações
//   corpo:  children (ou um EstadoCard)
//   rodapé: link/ação secundária, separado por linha
// Variantes: "padrao" e "alerta" (fundo vermelho claro, ex.: flag aberta).
// Espaçamentos só pela escala --esp-*.

export type VarianteCard = "padrao" | "alerta";

export function Card({
  titulo, sub, contador, direita, acoes, rodape, variante = "padrao", className, rotulo, children,
}: {
  titulo?: ReactNode;
  // Linha de apoio embaixo do título (ex.: o que o gráfico conta).
  sub?: ReactNode;
  contador?: number | null;
  direita?: ReactNode;
  acoes?: ReactNode;
  rodape?: ReactNode;
  variante?: VarianteCard;
  className?: string;
  // aria-label quando o título não é texto simples.
  rotulo?: string;
  children?: ReactNode;
}) {
  const classes = ["cartao", variante !== "padrao" && `cartao-${variante}`, className].filter(Boolean).join(" ");
  const temTopo = titulo != null || direita != null || acoes != null;
  return (
    <section className={classes} aria-label={rotulo ?? (typeof titulo === "string" ? titulo : undefined)}>
      {temTopo ? (
        <header className="cartao-topo">
          {titulo != null ? (
            <h3 className="cartao-titulo">
              {titulo}
              {contador != null ? <span className="cartao-contador">{contador}</span> : null}
            </h3>
          ) : null}
          {direita != null ? <div className="cartao-direita">{direita}</div> : null}
          {acoes != null ? <div className="cartao-acoes">{acoes}</div> : null}
          {sub != null ? <p className="cartao-sub">{sub}</p> : null}
        </header>
      ) : null}
      {children != null ? <div className="cartao-corpo">{children}</div> : null}
      {rodape != null ? <footer className="cartao-rodape">{rodape}</footer> : null}
    </section>
  );
}

// Estados de um card: mesmo texto padrão em todo lugar, trocável por `texto`.
export type TipoEstado = "carregando" | "vazio" | "erro";
const TEXTO_ESTADO: Record<TipoEstado, string> = {
  carregando: "Carregando...",
  vazio: "Sem dados ainda.",
  erro: "Não foi possível carregar agora.",
};

export function EstadoCard({ tipo, texto, grande }: { tipo: TipoEstado; texto?: string; grande?: boolean }) {
  return (
    <p className={`cartao-estado cartao-estado-${tipo}${grande ? " cartao-estado-grande" : ""}`}
      role={tipo === "erro" ? "alert" : undefined} aria-busy={tipo === "carregando" || undefined}>
      {texto ?? TEXTO_ESTADO[tipo]}
    </p>
  );
}

// Subdivisão interna de um card (ex.: "COMUNICAÇÃO", "MARCOS"): rótulo em
// maiúsculas à esquerda, meta à direita; seções seguidas ganham uma linha.
export function SecaoCard({ titulo, direita, children }: { titulo?: ReactNode; direita?: ReactNode; children?: ReactNode }) {
  return (
    <div className="cartao-secao">
      {titulo != null || direita != null ? (
        <div className="cartao-secao-topo">
          {titulo != null ? <span className="cartao-secao-titulo">{titulo}</span> : null}
          {direita != null ? <span className="cartao-secao-direita">{direita}</span> : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

// Número em destaque + rótulo. `tom` colore o valor (bom/atencao/ruim).
export type TomMetrica = "neutro" | "bom" | "atencao" | "ruim";

export function Metrica({ valor, rotulo, tom = "neutro", grande }: {
  valor: ReactNode; rotulo?: ReactNode; tom?: TomMetrica; grande?: boolean;
}) {
  return (
    <div className={`cartao-metrica cartao-metrica-${tom}${grande ? " cartao-metrica-grande" : ""}`}>
      <span className="cartao-metrica-valor">{valor}</span>
      {rotulo != null ? <span className="cartao-metrica-rotulo">{rotulo}</span> : null}
    </div>
  );
}

// Linha de métricas lado a lado (quebra em telas estreitas).
export function Metricas({ children, colunas }: { children: ReactNode; colunas?: number }) {
  const estilo = colunas ? ({ "--cartao-colunas": String(colunas) } as CSSProperties) : undefined;
  return <div className="cartao-metricas" style={estilo}>{children}</div>;
}

// Linha de lista dentro de um card: título/subtítulo à esquerda, meta à
// direita. Com `aoClicar` vira botão.
export function ItemLista({ titulo, sub, direita, aoClicar }: {
  titulo: ReactNode; sub?: ReactNode; direita?: ReactNode; aoClicar?: () => void;
}) {
  const conteudo = (
    <>
      <span className="cartao-item-textos">
        <span className="cartao-item-titulo">{titulo}</span>
        {sub != null ? <span className="cartao-item-sub">{sub}</span> : null}
      </span>
      {direita != null ? <span className="cartao-item-direita">{direita}</span> : null}
    </>
  );
  return aoClicar
    ? <button type="button" className="cartao-item cartao-item-clicavel" onClick={aoClicar}>{conteudo}</button>
    : <div className="cartao-item">{conteudo}</div>;
}

// Link de rodapé/atalho ("Ver concluídas", "Abrir →").
export function LinkCard({ children, aoClicar }: { children: ReactNode; aoClicar: () => void }) {
  return <button type="button" className="cartao-link" onClick={aoClicar}>{children}</button>;
}
