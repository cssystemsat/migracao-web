import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { EstadoVazio } from "../../componentes/EstadoVazio";
import {
  calcularItensPorLinha, corBolinhaTimeline, dataBR, diasEntreDatasIso, distribuirLinhas, FICHA_TIMELINE_RESPIRO_VIRADA,
  montarCaminhoSvgArredondado, type Evento,
} from "./historicoDados";

// "Caminho do cliente": linhas de N acontecimentos em zigue-zague (par da
// esquerda para a direita, ímpar invertida), o marcador "Início" antes do
// primeiro, "N dias" entre cada par e o detalhe ao clicar na bolinha. O
// traçado entre as bolinhas é medido na tela (getBoundingClientRect) e
// redesenhado a cada mudança de tamanho; quantos cabem por linha sai da
// largura real (sem largura ainda, espera).

// Zoom da interface (html { zoom }): medidas da tela / zoom = px de CSS.
function escalaUi() {
  return parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
}

function textoDias(dias: number | null) {
  return dias === null ? "" : `${dias} dia${Math.abs(dias) === 1 ? "" : "s"}`;
}

function Item({ ev }: { ev: Evento }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="ficha-timeline-item">
      <span className="ficha-timeline-item-data">{dataBR(ev.data) || "Sem data"}</span>
      <button type="button" className="ficha-timeline-item-bolinha" style={{ backgroundColor: corBolinhaTimeline(ev) }}
        aria-expanded={aberto} title={`Abrir detalhes: ${ev.titulo}`} onClick={() => setAberto((x) => !x)} />
      <p className="ficha-timeline-item-rotulo">{ev.titulo}</p>
      <div className={`ficha-timeline-item-detalhe${aberto ? "" : " hidden"}`}>
        <p className="ficha-timeline-item-detalhe-titulo">Detalhes do acontecimento</p>
        {([
          ["Setor", ev.setor || "—"],
          ["Tag", ev.tag || "Sem tag"],
          ["Descrição", ev.descricao || "—"],
          ["CSM", ev.responsavel || "Não informado"],
        ] as const).map(([rotulo, valor]) => <p key={rotulo}><strong>{`${rotulo}: `}</strong>{valor}</p>)}
      </div>
    </div>
  );
}

// Redesenha o traçado e reposiciona os "N dias" entre linhas a partir da
// posição real de cada bolinha, na ordem do DOM (já cronológica).
function desenharCaminho(container: HTMLElement) {
  const linhas = [...container.querySelectorAll(".ficha-timeline-linha")];
  const porLinha = linhas.map((l) => [...l.querySelectorAll(".ficha-timeline-inicio-bolinha, .ficha-timeline-item-bolinha")]);
  const bolinhas = porLinha.flat();
  const svg = container.querySelector<SVGSVGElement>(":scope > svg.ficha-timeline-cobrinha-svg");
  const path = svg?.querySelector("path");
  if (!svg || !path) return;
  if (!bolinhas.length) { path.setAttribute("d", ""); return; }
  const z = escalaUi();
  const r0 = container.getBoundingClientRect();
  const largura = r0.width / z, altura = r0.height / z;
  const centro = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - r0.left) / z, y: (r.top + r.height / 2 - r0.top) / z };
  };
  const pontos = bolinhas.map(centro);
  const viradas = new Set<number>();
  let acumulado = -1;
  porLinha.forEach((itens) => {
    acumulado += itens.length;
    if (acumulado < pontos.length - 1) viradas.add(acumulado);
  });
  svg.setAttribute("width", String(largura));
  svg.setAttribute("height", String(altura));
  svg.setAttribute("viewBox", `0 0 ${largura} ${altura}`);
  path.setAttribute("d", montarCaminhoSvgArredondado(pontos, 16, viradas));
  container.querySelectorAll<HTMLElement>(".ficha-timeline-gap-entre-linhas").forEach((gap) => {
    const i = Number(gap.dataset.linha);
    const a = porLinha[i]?.[porLinha[i].length - 1];
    const b = porLinha[i + 1]?.[0];
    if (!a || !b) return;
    const pa = centro(a), pb = centro(b);
    gap.style.left = `${(pa.x + pb.x) / 2}px`;
    gap.style.top = `${(pa.y + pb.y) / 2}px`;
  });
}

export function CaminhoTimeline({ eventos, dataEntrada, filtroAtivo }: {
  eventos: Evento[]; dataEntrada?: string | null; filtroAtivo: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [itensPorLinha, setItensPorLinha] = useState<number | null>(null);
  const larguraRender = useRef<number | null>(null);
  const itensRef = useRef<number | null>(null);
  itensRef.current = itensPorLinha;

  // Largura: mede já na montagem e acompanha pelo ResizeObserver. Só refaz a
  // distribuição se a largura mudou bastante (> 40px, mais que uma barra de
  // rolagem) e isso muda quantos cabem por linha; senão só redesenha o traçado.
  useLayoutEffect(() => {
    const c = container.current;
    if (!c) return;
    const medir = () => {
      const w = c.getBoundingClientRect().width / escalaUi();
      if (w <= 0) return;
      const itens = calcularItensPorLinha(w);
      const anterior = larguraRender.current;
      if (anterior === null || itensRef.current === null
          || (Math.abs(w - anterior) > 40 && itens !== itensRef.current)) {
        larguraRender.current = w;
        setItensPorLinha(itens);
      } else {
        desenharCaminho(c);
      }
    };
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (container.current && itensPorLinha !== null) desenharCaminho(container.current);
  });

  const vazio = !eventos.length && !dataEntrada;
  let conteudo = null;
  if (vazio) {
    conteudo = (
      <EstadoVazio titulo="Nenhum acontecimento ainda"
        texto={filtroAtivo ? "Nenhum acontecimento bate com os filtros marcados." : 'Clique em "Adicionar acontecimento" pra começar a registrar.'} />
    );
  } else if (itensPorLinha !== null) {
    const linhas = distribuirLinhas(eventos, itensPorLinha);
    conteudo = linhas.map((daLinha, idx) => {
      const proxima = linhas[idx + 1];
      return (
        <Fragment key={idx}>
          <div className={`ficha-timeline-linha${idx % 2 === 1 ? " invertida" : ""}`}
            style={{ "--ficha-timeline-respiro-virada": `${FICHA_TIMELINE_RESPIRO_VIRADA}px` } as React.CSSProperties}>
            {idx === 0 && (
              <div className="ficha-timeline-inicio">
                {dataEntrada && <span className="ficha-timeline-inicio-data">{dataBR(dataEntrada)}</span>}
                <span className="ficha-timeline-inicio-bolinha" />
                <span className="ficha-timeline-inicio-rotulo">Início</span>
              </div>
            )}
            {daLinha.map((ev, i) => (
              <Fragment key={String(ev.id)}>
                {i > 0 && <span className="ficha-timeline-gap">{textoDias(diasEntreDatasIso(daLinha[i - 1].data, ev.data))}</span>}
                <Item ev={ev} />
              </Fragment>
            ))}
          </div>
          {proxima && (
            <span className="ficha-timeline-gap ficha-timeline-gap-entre-linhas" data-linha={idx}>
              {textoDias(diasEntreDatasIso(daLinha[daLinha.length - 1].data, proxima[0].data))}
            </span>
          )}
        </Fragment>
      );
    });
  }

  return (
    <div ref={container} className="ficha-timeline-caminho">
      {!vazio && <svg className="ficha-timeline-cobrinha-svg"><path className="ficha-timeline-cobrinha-path" /></svg>}
      {conteudo}
    </div>
  );
}
