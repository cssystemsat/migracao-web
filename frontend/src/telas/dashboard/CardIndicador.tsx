import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  classeVariacao, escalaGrafico, GRAFICO, numero, sufixoUnidade, textoVariacao, type CardIndicador,
} from "./indicadores";

// Card de um indicador do Dashboard inicial (antes kpiCard/kpiGrafico do
// static/js/dashboard.js). O número e os mini-indicadores com `lista` abrem a
// lista de clientes (os dados já vêm em card.listas).

function Variacao({ variacao, melhor, titulo }: { variacao?: number | null; melhor?: string; titulo?: string }) {
  if (variacao === null || variacao === undefined) {
    return <span className="kpi-variacao" title="Sem base de comparação">—</span>;
  }
  const classe = classeVariacao(variacao, melhor);
  return <span className={`kpi-variacao${classe ? ` ${classe}` : ""}`} title={titulo}>{textoVariacao(variacao)}</span>;
}

// Div clicável (Enter/Espaço também) quando há lista para abrir.
function Clicavel({ className, rotulo, aoAbrir, children }: {
  className: string; rotulo: string; aoAbrir?: () => void; children: ReactNode;
}) {
  if (!aoAbrir) return <div className={className}>{children}</div>;
  const tecla = (ev: KeyboardEvent) => {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); aoAbrir(); }
  };
  return (
    <div className={`${className} kpi-clicavel`} role="button" tabIndex={0} title={`Ver os clientes · ${rotulo}`}
      onClick={aoAbrir} onKeyDown={tecla}>
      {children}
    </div>
  );
}

export function Grafico({ card }: { card: CardIndicador }) {
  const { W, H } = GRAFICO;
  const escala = escalaGrafico(card);
  const serie = card.serie || [];
  const degraus = card.forma === "degraus";
  const svgRef = useRef<SVGSVGElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const dicaRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ i: number; px: number; top: number | null } | null>(null);

  // A dica nunca passa da borda do quadro (a área corta o que sair).
  useLayoutEffect(() => {
    const dica = dicaRef.current;
    const plot = plotRef.current;
    if (!hover || !dica || !plot) return;
    const meia = dica.offsetWidth / 2;
    dica.style.left = `${Math.max(meia + 2, Math.min(plot.clientWidth - meia - 2, hover.px))}px`;
  });

  const cabecalho = (
    <div className="kpi-grafico-cab">
      <span>Evolução</span>
      <span>{serie.length ? `${serie[0].rotulo} – ${degraus ? "agora" : serie[serie.length - 1].rotulo}` : ""}</span>
    </div>
  );
  if (!escala) {
    return <div className="kpi-grafico">{cabecalho}<div className="kpi-grafico-vazio">Sem histórico ainda</div></div>;
  }

  const mover = (ev: React.MouseEvent) => {
    const svg = svgRef.current;
    const plot = plotRef.current;
    if (!svg || !plot) return;
    const ret = svg.getBoundingClientRect();
    const i = escala.indice(((ev.clientX - ret.left) / ret.width) * W);
    const v = serie[i].valor;
    // Em px de CSS do contêiner (clientWidth): o app usa zoom de CSS, então
    // as medidas do getBoundingClientRect não servem para o "left".
    setHover({
      i,
      px: (escala.x(i) / W) * plot.clientWidth,
      top: v === null || v === undefined ? null : (escala.y(v) / H) * plot.clientHeight,
    });
  };

  const ponto = hover ? serie[hover.i] : null;
  const temValor = ponto && ponto.valor !== null && ponto.valor !== undefined;
  const xGuia = hover ? escala.x(hover.i) : 0;

  return (
    <div className="kpi-grafico">
      {cabecalho}
      <div className={`kpi-grafico-area${hover ? " hover" : ""}`} onMouseMove={mover} onMouseLeave={() => setHover(null)}>
        <div className="kpi-grafico-eixo">
          {[escala.max, (escala.max + escala.min) / 2, escala.min].map((v, i) => <span key={i}>{numero(v)}</span>)}
        </div>
        {/* SVG, ponto e dica no mesmo contêiner: a posição do ponto sai da
            escala do gráfico. Ponto e dica em HTML (o SVG estica). */}
        <div className="kpi-grafico-plot" ref={plotRef}>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Evolução de ${card.titulo}`}>
            {escala.meta !== null && <line x1={0} x2={W} y1={escala.y(escala.meta)} y2={escala.y(escala.meta)} className="kpi-linha-meta" />}
            <path d={escala.caminho} className="kpi-linha" />
            <line x1={xGuia} x2={xGuia} y1={0} y2={H} className="kpi-guia" />
          </svg>
          <span className="kpi-ponto" style={hover && temValor ? { left: `${hover.px}px`, top: `${hover.top}px` } : { display: hover ? "none" : undefined }} />
          <div className="kpi-dica" ref={dicaRef}>
            {ponto && `${degraus ? `desde ${ponto.rotulo}` : ponto.rotulo}: ${temValor ? `${numero(ponto.valor)}${sufixoUnidade(card.unidade)}` : "sem dado"}`}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CardIndicadorKpi({ card, aoAbrirLista }: { card: CardIndicador; aoAbrirLista: (card: CardIndicador, chave: string) => void }) {
  const titulo = (
    <h3 className="kpi-card-titulo">
      {card.titulo}
      {card.meta?.texto && <span className="kpi-card-meta">{` (meta: ${card.meta.texto})`}</span>}
    </h3>
  );
  if (card.erro) {
    return <article className="kpi-card" data-status={card.status || undefined}>{titulo}<p className="placeholder">{card.erro}</p></article>;
  }
  const tituloVariacao = card.chave === "cobertura" ? "Comparado ao mesmo dia do mês anterior" : card.variacao_titulo || "Comparado a 30 dias atrás";
  return (
    <article className="kpi-card" data-status={card.status || undefined}>
      {titulo}
      <Clicavel className="kpi-card-numero" rotulo={card.titulo} aoAbrir={card.lista ? () => aoAbrirLista(card, card.lista!) : undefined}>
        <span className="kpi-card-valor">{numero(card.valor)}</span>
        <span className="kpi-card-lado">
          <span className="kpi-card-unidade">{card.unidade}</span>
          {card.complemento && <span className="kpi-card-complemento">{card.complemento}</span>}
          <Variacao variacao={card.variacao} melhor={card.melhor} titulo={tituloVariacao} />
        </span>
      </Clicavel>
      <Grafico card={card} />
      <div className="kpi-subs">
        {(card.subs || []).map((s) => (
          <Clicavel key={s.rotulo} className="kpi-sub" rotulo={s.rotulo} aoAbrir={s.lista ? () => aoAbrirLista(card, s.lista!) : undefined}>
            <div className="kpi-sub-rotulo">{s.rotulo}</div>
            <div className="kpi-sub-valor">
              <strong>{`${numero(s.valor)}${s.valor !== null && s.unidade ? sufixoUnidade(s.unidade) : ""}`}</strong>
              {s.variacao !== undefined && s.variacao !== null && <Variacao variacao={s.variacao} melhor={s.melhor} />}
            </div>
          </Clicavel>
        ))}
      </div>
      {card.detalhe && <p className="kpi-card-detalhe">{card.detalhe}</p>}
    </article>
  );
}
