import { useEffect, useMemo, useRef, useState, type ComponentProps, type FocusEvent, type KeyboardEvent } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, Pie, PieChart, Rectangle, ReferenceArea, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
  type BarShapeProps, type DotItemDotProps,
} from "recharts";

// Gráficos (Recharts) com o visual do sistema: cores e textos pelas
// variáveis de static/css/base.css (tema claro e escuro), grade discreta, uma série por
// gráfico (sem eixo duplo), tooltip no hover e rótulo de valor na barra.
//
// Seleção (opcional): com `aoSelecionar`, cada barra/ponto vira um botão
// (role="button", aria-pressed). Teclado: um só item de cada gráfico entra no
// Tab (roving tabindex: o selecionado, ou o primeiro); setas, Home e End
// andam entre eles; Enter/Espaço selecionam. A seleção não depende só da cor:
// as outras barras ficam esmaecidas, a escolhida ganha contorno e "✓" no rótulo.
//
// Foco estável: o Recharts recria barras e pontos quando o array de dados muda
// de identidade. Por isso os dados ficam estáveis pelo conteúdo (useEstavel)
// e o "✓" vem do valueAccessor do rótulo, não dos dados. Quando o conteúdo
// muda de verdade, ou quando o Recharts redesenha a camada, o foco volta para
// o item de mesmo nome (useRoving, data-chave).

const TEXTO_EIXO = { fill: "var(--cinza-500)", fontSize: 11 };
const GRADE = "var(--cinza-200)";
const ESTILO_TOOLTIP = {
  contentStyle: {
    background: "var(--painel)", border: "1px solid var(--cinza-200)", borderRadius: 6, fontSize: 12,
    color: "var(--cinza-900)",
  },
  labelStyle: { color: "var(--cinza-900)", fontWeight: 700 },
  itemStyle: { color: "var(--cinza-700)" },
  cursor: { fill: "var(--cinza-100)" },
};
const ESTILO_ROTULO = { fill: "var(--cinza-900)", fontSize: 11, fontWeight: 700 };

export type ItemGrafico = { nome: string; valor: number };
type EntradaRotulo = Parameters<NonNullable<ComponentProps<typeof LabelList>["valueAccessor"]>>[0];

type Selecao = {
  selecionado?: string | null; // nome da barra (ou mês "AAAA-MM") ativo
  aoSelecionar?: (nome: string) => void; // sem ela, o gráfico só mostra
  rotuloAcao?: string; // ex.: "Filtrar por motivo"
};

export function SemDados() {
  return <p className="placeholder">Sem dados.</p>;
}

// Mesmo array enquanto o conteúdo não muda (o Recharts recria os elementos
// quando a identidade dos dados muda).
function useEstavel<T>(valor: T): T {
  const chave = JSON.stringify(valor);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => valor, [chave]);
}

// Roving tabindex de um gráfico: qual item está no Tab e o teclado entre eles.
// `navegavel[i]` = o item i existe (ponto sem valor fica de fora).
//
// Foco que sobrevive ao Recharts: ele recria barras e pontos (camadas de
// z-index por portal) em renders comuns, e o foco cairia no <body>. Um
// MutationObserver vê o item focado sair do DOM e foca o novo de mesmo nome
// (data-chave). Se o usuário saiu de propósito (clicou fora, Tab para outro
// lugar), o item continua no DOM e nada é restaurado.
function useRoving(navegavel: boolean[], indiceSelecionado: number) {
  const raiz = useRef<HTMLDivElement>(null);
  const [foco, setFoco] = useState(-1);
  const elFocado = useRef<Element | null>(null);
  const validos = navegavel.flatMap((ok, i) => (ok ? [i] : []));
  const padrao = navegavel[indiceSelecionado] ? indiceSelecionado : (validos[0] ?? -1);
  const noTab = navegavel[foco] ? foco : padrao;
  const temItens = validos.length > 0;

  useEffect(() => {
    const r = raiz.current;
    if (!r || !temItens) return;
    const observador = new MutationObserver(() => {
      const antigo = elFocado.current;
      if (!antigo || antigo.isConnected) return;
      const ativo = document.activeElement;
      if (ativo && ativo !== document.body) {
        elFocado.current = null;
        return;
      }
      const chave = antigo.getAttribute("data-chave");
      const novo = [...r.querySelectorAll<SVGElement>("[data-chave]")].find((e) => e.getAttribute("data-chave") === chave);
      novo?.focus();
    });
    observador.observe(r, { childList: true, subtree: true });
    return () => observador.disconnect();
  }, [temItens]);

  // Para o onFocus/onBlur de cada item.
  const aoFocar = (i: number, el: Element) => {
    setFoco(i);
    elFocado.current = el;
  };
  const aoDesfocar = (e: FocusEvent<Element>) => {
    if (e.relatedTarget) {
      elFocado.current = null;
      return;
    }
    // Sem destino: saiu da página/clicou no vazio (item segue no DOM) ou o
    // item foi recriado (saiu do DOM; o observador restaura).
    const el = e.currentTarget;
    requestAnimationFrame(() => {
      if (el.isConnected && elFocado.current === el) elFocado.current = null;
    });
  };

  function aoTeclar(i: number, e: KeyboardEvent, acionar: () => void) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      acionar();
      return;
    }
    const pos = validos.indexOf(i);
    const destinos: Record<string, number | undefined> = {
      ArrowDown: validos[pos + 1], ArrowRight: validos[pos + 1], ArrowUp: validos[pos - 1], ArrowLeft: validos[pos - 1],
      Home: validos[0], End: validos[validos.length - 1],
    };
    if (!(e.key in destinos)) return;
    e.preventDefault();
    const n = destinos[e.key];
    if (n === undefined) return;
    setFoco(n);
    raiz.current?.querySelector<SVGElement>(`[data-indice="${n}"]`)?.focus();
  }

  return { raiz, noTab, aoFocar, aoDesfocar, aoTeclar };
}

// Rótulo de valor da barra: "✓ 12" na escolhida (sinal além da cor). O
// espaço é inseparável; o Recharts desenha cada palavra num <tspan>.
export function rotuloDoValor(nome: string | undefined, valor: number | undefined, selecionado?: string | null) {
  const texto = String(valor ?? "");
  return selecionado && nome === selecionado ? `✓ ${texto}` : texto;
}

function rotuloDaBarra(nome: string, valor: number, rotuloValor: string, acao?: string) {
  return `${acao ? `${acao}: ` : ""}${nome}, ${rotuloValor.toLowerCase()}: ${valor}`;
}

// Forma de cada barra: o retângulo (Recharts) dentro de um <g> focável.
function useFormaBarra(itensRecebidos: ItemGrafico[], sel: Selecao, rotuloValor: string, raio: [number, number, number, number]) {
  const { selecionado, aoSelecionar, rotuloAcao } = sel;
  const itens = useEstavel(itensRecebidos);
  const indiceSel = itens.findIndex((i) => i.nome === selecionado);
  const roving = useRoving(itens.map(() => true), indiceSel);
  const temSelecao = indiceSel >= 0;

  const forma = (props: BarShapeProps) => {
    const { index } = props;
    const item = itens[index];
    const ativo = index === indiceSel;
    const visual = {
      radius: raio,
      fillOpacity: temSelecao && !ativo ? 0.35 : 1,
      stroke: ativo ? "var(--cinza-900)" : undefined,
      strokeWidth: ativo ? 2 : 0,
    };
    if (!aoSelecionar || !item) return <Rectangle {...props} {...visual} />;
    const acionar = () => aoSelecionar(item.nome);
    return (
      <g
        className={`grafico-item grafico-barra${ativo ? " ativo" : ""}`}
        role="button"
        tabIndex={index === roving.noTab ? 0 : -1}
        aria-pressed={ativo}
        aria-label={rotuloDaBarra(item.nome, item.valor, rotuloValor, rotuloAcao)}
        data-indice={index}
        data-chave={item.nome}
        onClick={acionar}
        onKeyDown={(e) => roving.aoTeclar(index, e, acionar)}
        onFocus={(e) => roving.aoFocar(index, e.currentTarget)}
        onBlur={roving.aoDesfocar}
      >
        <Rectangle {...props} {...visual} />
      </g>
    );
  };
  const rotulo = (entrada: EntradaRotulo) => {
    const item = (entrada.payload ?? {}) as Partial<ItemGrafico>;
    return rotuloDoValor(item.nome, item.valor, selecionado);
  };
  return { forma, dados: itens, rotulo, raiz: roving.raiz };
}

// Barras horizontais: categoria no eixo Y, valor para a direita.
export function BarrasHorizontais({ itens, cor, rotuloValor = "Cancelamentos", larguraRotulo = 130, ...sel }: {
  itens: ItemGrafico[]; cor: string; rotuloValor?: string; larguraRotulo?: number;
} & Selecao) {
  const { forma, dados, rotulo, raiz } = useFormaBarra(itens, sel, rotuloValor, [0, 4, 4, 0]);
  if (!itens.length) return <SemDados />;
  const altura = itens.length * 30 + 30;
  return (
    <div ref={raiz} className={sel.aoSelecionar ? "grafico-selecionavel" : undefined}>
      <ResponsiveContainer width="100%" height={altura}>
        <BarChart data={dados} layout="vertical" margin={{ top: 4, right: 36, bottom: 4, left: 4 }} barCategoryGap={6}
          accessibilityLayer={!sel.aoSelecionar}>
          <CartesianGrid horizontal={false} stroke={GRADE} strokeDasharray="3 3" />
          <XAxis type="number" allowDecimals={false} tick={TEXTO_EIXO} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="nome" width={larguraRotulo} tick={TEXTO_EIXO} axisLine={false} tickLine={false}
            interval={0} />
          <Tooltip {...ESTILO_TOOLTIP} formatter={(v) => [v, rotuloValor]} />
          <Bar dataKey="valor" fill={cor} isAnimationActive maxBarSize={22} shape={forma}>
            <LabelList dataKey="valor" valueAccessor={rotulo} position="right" style={ESTILO_ROTULO} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Barras verticais: categoria no eixo X (faixas fixas, ex.: tempo de casa).
export function BarrasVerticais({ itens, cor, rotuloValor = "Cancelamentos", ...sel }: {
  itens: ItemGrafico[]; cor: string; rotuloValor?: string;
} & Selecao) {
  const { forma, dados, rotulo, raiz } = useFormaBarra(itens, sel, rotuloValor, [4, 4, 0, 0]);
  if (!itens.length) return <SemDados />;
  return (
    <div ref={raiz} className={sel.aoSelecionar ? "grafico-selecionavel" : undefined}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={dados} margin={{ top: 18, right: 8, bottom: 4, left: -16 }} accessibilityLayer={!sel.aoSelecionar}>
          <CartesianGrid vertical={false} stroke={GRADE} strokeDasharray="3 3" />
          <XAxis dataKey="nome" tick={TEXTO_EIXO} axisLine={false} tickLine={false} interval={0} />
          <YAxis allowDecimals={false} tick={TEXTO_EIXO} axisLine={false} tickLine={false} />
          <Tooltip {...ESTILO_TOOLTIP} formatter={(v) => [v, rotuloValor]} />
          <Bar dataKey="valor" fill={cor} maxBarSize={48} shape={forma}>
            <LabelList dataKey="valor" valueAccessor={rotulo} position="top" style={ESTILO_ROTULO} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Linha mês a mês. `formatar` vale para eixo e tooltip; valor null = sem
// ponto (ex.: taxa antes do corte). Seleção por mês (`mes` de cada ponto).
// `referencia`: linha tracejada horizontal com rótulo (ex.: meta de NPS).
// `dominio`: eixo Y fixo (ex.: [-100, 100] no NPS); sem ele, automático.
// `espacoMinimoX`: espaço mínimo (px) entre rótulos do eixo X; rótulos
// longos (ex.: "fev de 26") pulam meses em vez de encavalar.
// `simples`: reta entre os meses, sem eixo Y nem grade, com o valor em cada ponto.
// `faixa`: fundo destacado entre dois meses (rótulos), incluídos.
// `detalhe`: frase do balão no lugar de "nome: valor", também no mês sem valor
// (mouse, ou setas do teclado com o gráfico em foco).
// `subEixo`: segunda linha embaixo de cada mês, [texto, versão para tela estreita].
export function LinhaMensal<T extends { rotulo: string; mes?: string }>({
  dados: dadosRecebidos, chave, cor, nome, formatar = String, referencia, dominio, espacoMinimoX = 8, simples = false,
  faixa, detalhe, subEixo, ...sel
}: {
  dados: T[]; chave: keyof T & string; cor: string; nome: string; formatar?: (v: number) => string;
  referencia?: { valor: number; rotulo: string }; dominio?: [number, number]; espacoMinimoX?: number;
  simples?: boolean; faixa?: { de: string; ate: string }; detalhe?: (d: T) => string;
  subEixo?: (d: T) => [string, string];
} & Selecao) {
  const { selecionado, aoSelecionar, rotuloAcao } = sel;
  const dados = useEstavel(dadosRecebidos);
  const temValor = dados.map((d) => typeof d[chave] === "number");
  const indiceSel = dados.findIndex((d) => d.mes !== undefined && d.mes === selecionado);
  const roving = useRoving(temValor, indiceSel);
  if (!dados.length) return <SemDados />;

  const ponto = (props: DotItemDotProps) => {
    const { cx, cy, index, value } = props;
    if (typeof value !== "number" || cx == null || cy == null) return <g key={`p-${index}`} />;
    const d = dados[index];
    const ativo = index === indiceSel;
    const circulo = (
      <circle cx={cx} cy={cy} r={ativo ? 6 : 3} fill={cor}
        stroke={ativo ? "var(--cinza-900)" : "none"} strokeWidth={ativo ? 2 : 0} />
    );
    if (!aoSelecionar || !d?.mes) return <g key={`p-${index}`}>{circulo}</g>;
    const mes = d.mes;
    const acionar = () => aoSelecionar(mes);
    return (
      <g
        key={`p-${index}`}
        className={`grafico-item grafico-ponto${ativo ? " ativo" : ""}`}
        role="button"
        tabIndex={index === roving.noTab ? 0 : -1}
        aria-pressed={ativo}
        aria-label={`${rotuloAcao ? `${rotuloAcao}: ` : ""}${d.rotulo}, ${nome.toLowerCase()} ${formatar(value)}`}
        data-indice={index}
        data-chave={mes}
        onClick={acionar}
        onKeyDown={(e) => roving.aoTeclar(index, e, acionar)}
        onFocus={(e) => roving.aoFocar(index, e.currentTarget)}
        onBlur={roving.aoDesfocar}
      >
        {/* Área de clique maior que o ponto. */}
        <circle cx={cx} cy={cy} r={10} fill="transparent" />
        {circulo}
      </g>
    );
  };

  const tickDuplo = ({ x, y, width, index }: { x?: number | string; y?: number | string; width?: number | string; index?: number }) => {
    const d = dados[index ?? -1];
    if (!d || !subEixo) return <g />;
    const [longo, curto] = subEixo(d);
    return (
      <text x={x} y={Number(y) + 8} textAnchor="middle" {...TEXTO_EIXO}>
        {d.rotulo}
        <tspan x={x} dy={17}>{Number(width) / dados.length < 44 ? curto : longo}</tspan>
      </text>
    );
  };

  return (
    <div ref={roving.raiz} className={aoSelecionar ? "grafico-selecionavel" : undefined}>
      <ResponsiveContainer width="100%" height={subEixo ? 258 : 240}>
        <LineChart data={dados} margin={{ top: 10, right: simples ? 0 : 12, bottom: 4, left: 0 }} accessibilityLayer={!aoSelecionar}>
          {/* "hidden": no padrão, um arredondamento na borda descarta a faixa inteira em algumas larguras. */}
          {faixa && <ReferenceArea x1={faixa.de} x2={faixa.ate} ifOverflow="hidden" fill="var(--crm-marca-bg)" fillOpacity={1} radius={6} />}
          {!simples && <CartesianGrid vertical={false} stroke={GRADE} strokeDasharray="3 3" />}
          <XAxis dataKey="rotulo" tick={subEixo ? tickDuplo : TEXTO_EIXO} height={subEixo ? 48 : undefined}
            axisLine={false} tickLine={false} minTickGap={espacoMinimoX}
            scale={simples ? "band" : undefined} interval={simples ? 0 : undefined} />
          <YAxis hide={simples} tick={TEXTO_EIXO} axisLine={false} tickLine={false} width={64}
            tickFormatter={(v: number) => formatar(v)} allowDecimals={chave !== "cancelamentos"}
            domain={dominio} ticks={dominio ? ticksDoDominio(dominio) : undefined} />
          {referencia && simples && (
            <ReferenceLine y={referencia.valor} stroke="var(--cinza-700)" strokeDasharray="4 4"
              label={{ value: referencia.rotulo, position: "insideTopLeft", fill: "var(--cinza-700)", fontSize: 12, fontWeight: 600 }} />
          )}
          {referencia && !simples && (
            <ReferenceLine y={referencia.valor} stroke="var(--vermelho)" strokeDasharray="5 4" ifOverflow="extendDomain"
              label={{ value: referencia.rotulo, position: "insideTopRight", fill: "var(--vermelho)", fontSize: 11 }} />
          )}
          <Tooltip {...ESTILO_TOOLTIP} cursor={{ stroke: "var(--cinza-300)" }}
            formatter={(v) => [typeof v === "number" ? formatar(v) : "—", nome]}
            content={detalhe ? ({ active, label }) => {
              const d = active ? dados.find((x) => x.rotulo === label) : undefined;
              return d ? <div className="grafico-balao" role="status">{detalhe(d)}</div> : null;
            } : undefined} />
          <Line type={simples ? "linear" : "monotone"} dataKey={chave} name={nome} stroke={cor} strokeWidth={2}
            dot={ponto} activeDot={aoSelecionar ? false : { r: 5 }} connectNulls={false} isAnimationActive={false}>
            {simples && (
              <LabelList dataKey={chave} content={({ x, y, value, index }) => {
                if (typeof value !== "number" || index === undefined) return null;
                // Embaixo do ponto quando em cima cruzaria a referência ou a própria linha (vizinhos mais altos).
                const vizinhos = [dados[index - 1]?.[chave], dados[index + 1]?.[chave]].filter((v) => typeof v === "number");
                const embaixo = (referencia && value < referencia.valor) || (vizinhos.length > 0 && vizinhos.every((v) => v > value));
                return (
                  <text x={Number(x)} y={Number(y) + (embaixo ? 20 : -10)} textAnchor="middle" {...ESTILO_ROTULO}>{formatar(value)}</text>
                );
              }} />
            )}
          </Line>
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// Cinco marcas iguais no eixo fixo (ex.: -100, -50, 0, 50, 100).
function ticksDoDominio([min, max]: [number, number]) {
  return [0, 1, 2, 3, 4].map((i) => min + ((max - min) * i) / 4);
}

// Rosca (distribuição de um total em poucas fatias, ex.: promotores,
// passivos e detratores). Legenda embaixo com bolinha e nome na cor da
// fatia; contagem e percentual no tooltip e no title da legenda. Fatia
// zerada some do desenho mas fica na legenda. Cor por variável CSS do tema.
export type FatiaRosca = { nome: string; valor: number; cor: string };

export function Rosca({ fatias, rotuloValor = "Respostas" }: { fatias: FatiaRosca[]; rotuloValor?: string }) {
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  if (!total) return <SemDados />;
  const pct = (v: number) => `${((v * 100) / total).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return (
    <div className="grafico-rosca">
      <ResponsiveContainer width="100%" height={240}>
        <PieChart>
          <Pie data={fatias.filter((f) => f.valor > 0)} dataKey="valor" nameKey="nome" innerRadius="58%" outerRadius="88%"
            paddingAngle={2} stroke="var(--painel)" strokeWidth={2} isAnimationActive={false}>
            {fatias.filter((f) => f.valor > 0).map((f) => <Cell key={f.nome} fill={f.cor} />)}
          </Pie>
          <Tooltip {...ESTILO_TOOLTIP} formatter={(v, n) => [typeof v === "number" ? `${v} (${pct(v)})` : "—", n]} />
        </PieChart>
      </ResponsiveContainer>
      <ul className="grafico-rosca-legenda" aria-label={rotuloValor}>
        {fatias.map((f) => (
          <li key={f.nome} style={{ color: f.cor }} title={`${f.valor} (${pct(f.valor)})`}>
            <span className="grafico-rosca-cor" style={{ background: f.cor }} aria-hidden="true" />
            {f.nome}<span className="sr-only">: {f.valor} ({pct(f.valor)})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
