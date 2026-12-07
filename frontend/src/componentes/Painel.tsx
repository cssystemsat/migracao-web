import type { CSSProperties, ReactNode } from "react";

// Peças dos dashboards (mesmas classes de static/css/: .stat-tile,
// .status-bar/.status-legenda). Saíram do Dashboard CRM; o Dashboard de
// Implantação reaproveita na migração dele.

export function StatTile({ rotulo, valor, cor, moeda }: {
  rotulo: string; valor: ReactNode; cor?: string; moeda?: boolean;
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
    </div>
  );
}

// Barra segmentada + legenda "qtd (x,x%)" (igual a construirBarraDistribuicao do dashboard.js).
export function BarraDistribuicao({ ordem, cores, contagens, total, rotulos }: {
  ordem: string[]; cores: Record<string, string>; contagens: Record<string, number>; total: number;
  rotulos?: Record<string, string>;
}) {
  const itens = ordem.map((chave) => {
    const qtd = contagens[chave] || 0;
    const pct = total ? (qtd / total) * 100 : 0;
    return { chave, qtd, pct, texto: rotulos?.[chave] || chave };
  });
  return (
    <div>
      <div className="status-bar">
        {itens.filter((i) => i.qtd > 0).map((i) => (
          <div key={i.chave} className="status-bar-seg" title={`${i.texto}: ${i.qtd} (${i.pct.toFixed(1)}%)`}
            style={{ width: `${i.pct}%`, background: cores[i.chave] }} />
        ))}
      </div>
      <div className="status-legenda">
        {itens.map((i) => (
          <div key={i.chave} className="status-legenda-item">
            <span className="status-legenda-dot" style={{ background: cores[i.chave] }} />
            <span>{i.texto}</span>
            <span className="status-legenda-valor">{`${i.qtd} (${i.pct.toFixed(1)}%)`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RankingSimples({ itens }: { itens: [string, number][] }) {
  if (!itens.length) return <div className="status-legenda">Sem dados.</div>;
  return (
    <div className="status-legenda">
      {itens.map(([nome, qtd]) => (
        <div key={nome} className="status-legenda-item">
          <span>{nome}</span>
          <span className="status-legenda-valor">{String(qtd)}</span>
        </div>
      ))}
    </div>
  );
}
