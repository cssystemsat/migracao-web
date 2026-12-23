import type { CSSProperties, ReactNode } from "react";

// Peças dos dashboards (classes de static/css/base.css e dashboard.css).
// Saíram do Dashboard CRM; o Dashboard de Implantação reaproveita na migração
// dele. Cor de fase/categoria vem por classe (`fase-<chave>` define --fase-cor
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

// Carteira por fase: um bloco clicável por fase, largura proporcional à
// quantidade; as faixas coloridas do topo formam juntas a barra de distribuição.
export type ItemFase = { chave: string; rotulo: string; qtd: number; pctTexto: string };

export function FaixaFases({ itens, aoClicar }: { itens: ItemFase[]; aoClicar?: (chave: string) => void }) {
  return (
    <div className="painel-fases">
      {itens.map((i) => (
        <button key={i.chave} type="button" className={`painel-fase fase-${i.chave}`}
          style={{ flexGrow: Math.max(i.qtd, 1) }} onClick={() => aoClicar?.(i.chave)}
          title={`Ver clientes em ${i.rotulo}`}>
          <span className="painel-fase-nome">{i.rotulo}</span>
          <span className="painel-fase-qtd">{i.qtd}</span>
          <span className="painel-fase-pct">{i.pctTexto} da carteira</span>
        </button>
      ))}
    </div>
  );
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
        <button key={l.chave} type="button" className={`painel-barra-linha ${classeCor || ""}`}
          onClick={() => aoClicar?.(l.chave)} title={l.titulo}>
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
        </button>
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

// Barra segmentada + legenda "qtd (x.x%)" (antes construirBarraDistribuicao do static/js/dashboard.js).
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
