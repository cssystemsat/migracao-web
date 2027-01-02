import type { CSSProperties, ReactNode } from "react";

// Peças dos dashboards (classes de static/css/base.css e dashboard.css).
// Usadas pelos dashboards das áreas junto com Dashboard.tsx; o StatTile é dos
// Conversores e do Validador (nos dashboards, o cartão é o Indicador). Cor de fase/categoria vem por classe (`fase-<chave>` define --fase-cor
// no CSS do assunto); inline só o que é dado (largura, flex-grow).

export function StatTile({ rotulo, valor, cor, moeda, sub }: {
  rotulo: string; valor: ReactNode; cor?: string; moeda?: boolean; sub?: ReactNode;
}) {
  const estilo = cor ? ({ "--tile-accent": cor } as CSSProperties) : undefined;
  // Valor em dinheiro: o CSS (.stat-tile-valor-moeda) usa --chars para a fonte caber no card.
  // Antes de carregar (valor nulo) mostra "–", sem title nem --chars.
  const texto = valor == null ? "–" : String(valor);
  const carregado = valor != null;
  return (
    <div className="stat-tile" style={estilo}>
      <div className="stat-tile-label">{rotulo}</div>
      {moeda ? (
        <div className="stat-tile-valor stat-tile-valor-moeda" title={carregado ? texto : undefined}
          style={carregado ? ({ "--chars": String(Math.max(texto.length, 8)) } as CSSProperties) : undefined}>{texto}</div>
      ) : (
        <div className="stat-tile-valor">{valor}</div>
      )}
      {sub ? <div className="stat-tile-sub">{sub}</div> : null}
    </div>
  );
}

function LinhaOuBotao({ className, titulo, aoClicar, children }: {
  className: string; titulo?: string; aoClicar?: () => void; children: ReactNode;
}) {
  return aoClicar
    ? <button type="button" className={className} title={titulo} onClick={aoClicar}>{children}</button>
    : <div className={className} title={titulo}>{children}</div>;
}

// Linha de ranking em barra: nome | barra (largura relativa ao maior,
// opcionalmente em segmentos por categoria) | valor | extra.
export type Segmento = { chave: string; qtd: number };
export type LinhaBarra = { chave: string; nome: string; total: number; segmentos?: Segmento[]; extra?: ReactNode; titulo?: string };

export function BarrasRanking({ linhas, maior, classeCor, aoClicar, vazio = "Sem dados." }: {
  linhas: LinhaBarra[]; maior?: number; classeCor?: string; aoClicar?: (chave: string) => void; vazio?: string;
}) {
  if (!linhas.length) return <p className="painel-vazio">{vazio}</p>;
  const max = maior ?? Math.max(...linhas.map((l) => l.total));
  return (
    <div className={`painel-barras${linhas.some((l) => l.extra != null) ? " painel-barras-extra" : ""}`}>
      {linhas.map((l) => (
        <LinhaOuBotao key={l.chave} className={`painel-barra-linha ${classeCor || ""}`}
          aoClicar={aoClicar && (() => aoClicar(l.chave))} titulo={l.titulo}>
          <span className="painel-barra-nome">{l.nome}</span>
          <span className="painel-barra-trilho">
            <span className="painel-barra-preench" style={{ width: `${max ? (l.total / max) * 100 : 0}%` }}>
              {(l.segmentos ?? [{ chave: "", qtd: l.total }]).filter((s) => s.qtd > 0).map((s) => (
                <span key={s.chave} className={`painel-barra-seg${s.chave ? ` fase-${s.chave}` : ""}`}
                  style={{ flexGrow: s.qtd }} />
              ))}
            </span>
          </span>
          <span className="painel-barra-valor">{l.total}</span>
          {l.extra != null && <span className="painel-barra-extra">{l.extra}</span>}
        </LinhaOuBotao>
      ))}
    </div>
  );
}

export function LegendaFases({ itens }: { itens: { chave: string; rotulo: string }[] }) {
  return (
    <div className="painel-legenda">
      {itens.map((i) => (
        <span key={i.chave} className={`painel-legenda-item fase-${i.chave}`}>
          <span className="painel-legenda-dot" />{i.rotulo}
        </span>
      ))}
    </div>
  );
}

// Aviso amarelo no topo de um card (ex.: "9 clientes sem CS definido.").
export function AvisoPainel({ children, acao, aoClicar }: { children: ReactNode; acao: string; aoClicar: () => void }) {
  return (
    <div className="painel-aviso" role="status">
      <span>{children}</span>
      <button type="button" className="painel-aviso-acao" onClick={aoClicar}>{acao}</button>
    </div>
  );
}

// Partes de um total: barra segmentada + legenda "qtd (x,x%)". Sem `cor`, usa
// a --fase-cor da classe fase-<chave>. Com `aoClicar`, a legenda vira botão.
// `semLegenda`: quem usa já mostra os valores ao lado.
export type ItemDistribuicao = { chave: string; rotulo: string; qtd: number; cor?: string; titulo?: string };

export function BarraDistribuicao({ itens, total, aoClicar, semLegenda }: {
  itens: ItemDistribuicao[]; total: number; aoClicar?: (chave: string) => void; semLegenda?: boolean;
}) {
  const linhas = itens.map((i) => {
    const pct = total ? (i.qtd / total) * 100 : 0;
    const pctTexto = `${pct.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    return { ...i, pct, pctTexto, fundo: i.cor ?? "var(--fase-cor)" };
  });
  return (
    <div>
      <div className="status-bar" aria-hidden="true">
        {linhas.filter((i) => i.qtd > 0).map((i) => (
          <div key={i.chave} className={`status-bar-seg fase-${i.chave}`} title={`${i.rotulo}: ${i.qtd} (${i.pctTexto})`}
            style={{ width: `${i.pct}%`, background: i.fundo }} />
        ))}
      </div>
      {!semLegenda && <div className="status-legenda">
        {linhas.map((i) => (
          <LinhaOuBotao key={i.chave} className={`status-legenda-item fase-${i.chave}`} titulo={i.titulo}
            aoClicar={aoClicar && (() => aoClicar(i.chave))}>
            <span className="status-legenda-dot" style={{ background: i.fundo }} />
            <span>{i.rotulo}</span>
            <span className="status-legenda-valor">{`${i.qtd} (${i.pctTexto})`}</span>
          </LinhaOuBotao>
        ))}
      </div>}
    </div>
  );
}
