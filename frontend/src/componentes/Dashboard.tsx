import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { EstadoCard } from "./Card";
import { Tabela, type Coluna } from "./Tabela";
import type { OrdemTabela } from "./tabela/ordenacao";

// Padrão dos dashboards das áreas (2026-12-28): Implantação, Onboarding,
// Ongoing, Migração e CRM. O Dashboard inicial (Modo TV) fica de fora e tem o
// seu (.kpi-*). Toda tela segue a mesma ordem e as mesmas peças:
//   1. GradeIndicadores com Indicador ou IndicadorClicavel (os cards de KPI);
//   2. GradePaineis com Card (título, `sub`, conteúdo).
// Dentro do Card: Metricas (números secundários), TabelaPainel (listas),
// BarraDistribuicao (partes de um total) ou BarrasRanking (comparar itens),
// as duas em Painel.tsx. CSS: bloco .dash-* de static/css/dashboard.css.

export function PaginaDashboard({ children }: { children: ReactNode }) {
  return <div className="dash">{children}</div>;
}

// `colunas`: quantas cabem em tela larga (em telas menores a grade reduz).
export function GradeIndicadores({ colunas, children }: { colunas: number; children: ReactNode }) {
  return <div className="dash-indicadores" style={{ "--dash-colunas": colunas } as CSSProperties}>{children}</div>;
}

export function GradePaineis({ children }: { children: ReactNode }) {
  return <div className="dash-paineis">{children}</div>;
}

// Card de KPI: todo dashboard usa Indicador (não clica) ou IndicadorClicavel.
// O que cada tom quer dizer (docs/HISTORICO_DECISOES.md, 2027-01-02):
//   perigo = problema ou perda; atencao = parado ou perto do limite;
//   marca = em andamento e no ritmo; sucesso = concluído ou meta atingida;
//   sem tom = contagem, valor ou nota.
export type TomIndicador = "atencao" | "perigo" | "sucesso" | "marca" | "info";

export type PropsIndicador = {
  rotulo: string;
  valor: string | number;
  tom?: TomIndicador; // cor do número e, no clicável, do fundo e da borda
  fundo?: TomIndicador; // situação fixa no fundo do card; o número fica na cor do texto
  apoio?: ReactNode;
  tamanho?: "grande" | "pequeno"; // pequeno: vários lado a lado numa coluna estreita
  marcador?: string; // cor do quadradinho antes do rótulo, igual à do gráfico; o número fica na cor do texto
  rotuloAoLado?: boolean; // rótulo à direita do número, em vez de em cima
  info?: ReactNode; // à direita do rótulo: Dica ou um texto curto
  complemento?: ReactNode; // ao lado do número: comparação ou situação
  barra?: { pct: number; texto: ReactNode }; // quanto da meta foi atingido
  children?: ReactNode; // comparações (LinhaVariacao), ApoioIndicador ou gráfico
};

type Botao = { titulo?: string; nome: string; selecionado?: boolean; aoClicar: () => void };

const SEM_VALOR: (string | number)[] = ["", "–", "—"];
const zerado = (valor: string | number) => valor === 0 || valor === "0";

function Caixa({ rotulo, valor, tom, fundo, apoio, tamanho, marcador, rotuloAoLado, info, complemento, barra, children, botao }: PropsIndicador & { botao?: Botao }) {
  const idRotulo = useId();
  const grande = tamanho === "grande";
  const Raiz = grande ? "section" : "article";
  const Rotulo = rotuloAoLado ? "span" : grande ? "h2" : "h3";
  // Zero atrasado não é alerta; e "–" não tem situação.
  const neutro = !!fundo || !!marcador || SEM_VALOR.includes(valor) || (zerado(valor) && (tom === "perigo" || tom === "atencao"));
  const classes = ["dash-indicador", tom && `dash-indicador-${tom}`, fundo && `dash-indicador-fundo dash-indicador-${fundo}`,
    neutro && "dash-indicador-neutro", tamanho && `dash-indicador-${tamanho}`, rotuloAoLado && "dash-indicador-lado",
    botao && "dash-indicador-clicavel", botao?.selecionado && "dash-indicador-selecionado"];
  // --chars: o CSS reduz a fonte quando o valor é comprido (moeda).
  const numero = { className: "dash-indicador-valor", style: { "--chars": String(valor).length } as CSSProperties };
  const cabecalho = <Rotulo className="dash-indicador-rotulo" id={idRotulo}>{marcador && <span className="dash-indicador-marcador" style={{ background: marcador }} />}{rotulo}</Rotulo>;
  return (
    <Raiz className={classes.filter(Boolean).join(" ")} aria-labelledby={grande ? idRotulo : undefined}>
      {!rotuloAoLado && (info ? <div className="dash-indicador-topo">{cabecalho}<span className="dash-indicador-info">{info}</span></div> : cabecalho)}
      <div className="dash-indicador-linha">
        {botao
          ? <button type="button" {...numero} title={botao.titulo} aria-label={botao.nome} aria-pressed={botao.selecionado}
              onClick={botao.aoClicar}>{valor}</button>
          : <strong {...numero}>{valor}</strong>}
        {rotuloAoLado && cabecalho}
        {complemento && <span className="dash-indicador-complemento">{complemento}</span>}
      </div>
      {apoio ? <p className="dash-indicador-apoio">{apoio}</p> : null}
      {children}
      {barra && (
        <div className="dash-indicador-barra">
          <span aria-hidden="true"><span style={{ width: `${barra.pct}%` }} /></span>
          <span>{barra.texto}</span>
        </div>
      )}
    </Raiz>
  );
}

export function Indicador(props: PropsIndicador) {
  return <Caixa {...props} />;
}

// O número é o botão e a área dele cobre o cartão inteiro; os links do apoio
// (LinkIndicador) e a Dica ficam por cima e continuam clicáveis.
//   `selecionado` (true ou false): só quando o clique filtra algo na tela.
//   `acao`: o que o clique faz, no title e para leitor de tela.
//   `vazio`: não há o que abrir. Padrão: valor zero ou sem valor. Sem
//   `aoClicar` ou vazio, aparece como o Indicador; selecionado, continua
//   clicável, para dar para desfazer o filtro.
export function IndicadorClicavel({ aoClicar, selecionado, acao, vazio, ...props }: PropsIndicador & {
  aoClicar?: () => void; selecionado?: boolean; acao?: string; vazio?: boolean;
}) {
  const { rotulo, valor } = props;
  const semLista = vazio ?? (zerado(valor) || SEM_VALOR.includes(valor));
  if (!aoClicar || (semLista && !selecionado)) return <Caixa {...props} />;
  const titulo = acao ?? (selecionado === undefined ? "Ver a lista" : undefined);
  return <Caixa {...props} botao={{ titulo, selecionado, aoClicar, nome: titulo ? `${rotulo}: ${valor}. ${titulo}` : `${valor} ${rotulo}` }} />;
}

// Linha de apoio a mais, embaixo das comparações.
export function ApoioIndicador({ children }: { children: ReactNode }) {
  return <p className="dash-indicador-apoio">{children}</p>;
}

export function LinkIndicador({ children, aoClicar }: { children: ReactNode; aoClicar: () => void }) {
  return <button type="button" className="dash-indicador-link" title="Ver a lista" onClick={aoClicar}>{children}</button>;
}

const POR_PAGINA = 10;

// Lista dentro de um card: a Tabela padrão, ordenável, com páginas só quando
// passa de 10 linhas. Sem linhas, mostra o texto de vazio no lugar.
export function TabelaPainel<T>({ linhas, colunas, chave, vazio, aoClicarLinha, tituloLinha, rotuloItens }: {
  linhas: readonly T[]; colunas: readonly Coluna<T>[]; chave: (linha: T) => string; vazio: string;
  aoClicarLinha?: (linha: T) => void; tituloLinha?: string | ((linha: T) => string); rotuloItens?: string;
}) {
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(POR_PAGINA);
  if (!linhas.length) return <EstadoCard tipo="vazio" texto={vazio} />;
  return (
    <Tabela<T> densa linhas={linhas} colunas={colunas} chave={chave} ordem={ordem}
      aoOrdenar={(o) => { setOrdem(o); setPagina(1); }} aoClicarLinha={aoClicarLinha} tituloLinha={tituloLinha}
      paginacao={linhas.length > POR_PAGINA ? {
        pagina, porPagina, rotuloItens, aoMudarPagina: setPagina,
        aoMudarPorPagina: (n) => { setPorPagina(n); setPagina(1); },
      } : undefined} />
  );
}

// Percentual com barrinha, para célula de tabela.
export function CelulaPct({ pct }: { pct: number }) {
  return (
    <span className="dash-pct">
      <span className="painel-barra-trilho" aria-hidden="true">
        <span className="painel-barra-preench" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}>
          {pct > 0 && <span className="painel-barra-seg" style={{ flexGrow: 1 }} />}
        </span>
      </span>
      {pct}%
    </span>
  );
}
