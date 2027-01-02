import { useState, type CSSProperties, type ReactNode } from "react";
import { EstadoCard } from "./Card";
import { Tabela, type Coluna } from "./Tabela";
import type { OrdemTabela } from "./tabela/ordenacao";

// Padrão dos dashboards das áreas (2026-12-28): Implantação, Onboarding,
// Ongoing, Migração e CRM. O Dashboard inicial (Modo TV) fica de fora e tem o
// seu (.kpi-*). Toda tela segue a mesma ordem e as mesmas peças:
//   1. GradeIndicadores com Indicador (rótulo, número, linha de apoio);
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

// Com `aoClicar`, o número é o botão e a área dele cobre o cartão inteiro; os
// links da linha de apoio (LinkIndicador) ficam por cima e continuam clicáveis.
// Com `selecionado` (true ou false), vira filtro: o cartão inteiro é um botão
// de ligar e desligar, com número e rótulo na mesma linha. `tom` é a cor dele
// com o mouse em cima e quando selecionado.
export type TomIndicador = "atencao" | "perigo" | "marca" | "neutro";
export function Indicador({ rotulo, valor, apoio, aoClicar, tom = "neutro", selecionado, className, children }: {
  rotulo: string; valor: ReactNode; apoio?: ReactNode; aoClicar?: () => void; tom?: TomIndicador; selecionado?: boolean;
  className?: string; children?: ReactNode;
}) {
  if (selecionado !== undefined) {
    return (
      <button type="button" className={["dash-indicador dash-indicador-filtro", `dash-indicador-${tom}`, className].filter(Boolean).join(" ")}
        aria-pressed={selecionado} onClick={aoClicar}>
        <strong>{valor}</strong> <span>{rotulo}</span>
      </button>
    );
  }
  return (
    <article className={["dash-indicador", aoClicar && "dash-indicador-clicavel", className].filter(Boolean).join(" ")}>
      <h3 className="dash-indicador-rotulo">{rotulo}</h3>
      {aoClicar
        ? <button type="button" className="dash-indicador-valor dash-indicador-botao" title="Ver a lista"
            aria-label={`${rotulo}: ${String(valor)}. Ver a lista`} onClick={aoClicar}>{valor}</button>
        : <span className="dash-indicador-valor">{valor}</span>}
      {apoio ? <p className="dash-indicador-apoio">{apoio}</p> : null}
      {children}
    </article>
  );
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
