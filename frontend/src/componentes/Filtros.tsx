import type { ReactNode } from "react";
import { ehMultiplo, opcoesDoFiltro, VALOR_VAZIO, type DefFiltro, type ValoresFiltro } from "./tabela/filtros";

// Barra de filtros (componente .filtros de static/css/ajustes-gerais.css): um campo = rótulo em
// cima + controle. Chips = botões .filtro-chip (ativo/inativo).

export function BarraFiltros({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={["filtros", className].filter(Boolean).join(" ")}>{children}</div>;
}

type CampoProps = { rotulo: string; children: ReactNode; className?: string; comoLabel?: boolean };

export function CampoFiltro({ rotulo, children, className, comoLabel = true }: CampoProps) {
  const classes = ["filtro", className].filter(Boolean).join(" ");
  const conteudo = (
    <>
      <span className="filtro-rotulo">{rotulo}</span>
      {children}
    </>
  );
  // <label> quando há um controle só; <div> quando há vários (chips).
  return comoLabel ? <label className={classes}>{conteudo}</label> : <div className={classes}>{conteudo}</div>;
}

export function Chip({ ativo, onClick, children, className }: {
  ativo: boolean; onClick: () => void; children: ReactNode; className?: string;
}) {
  return (
    <button
      type="button"
      className={["filtro-chip", className, ativo && "ativo"].filter(Boolean).join(" ")}
      aria-pressed={ativo}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

// Opção = texto (valor e rótulo iguais) ou { valor, rotulo } (ex.: "Ana (12)").
export type OpcaoSelect = string | { valor: string; rotulo: string };

export function SelectFiltro({ valor, aoMudar, opcoes, placeholder, rotuloAcessivel }: {
  valor: string; aoMudar: (v: string) => void; opcoes: OpcaoSelect[]; placeholder: string; rotuloAcessivel?: string;
}) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)} aria-label={rotuloAcessivel}>
      <option value="">{placeholder}</option>
      {opcoes.map((o) => {
        const { valor: v, rotulo } = typeof o === "string" ? { valor: o, rotulo: o } : o;
        return <option key={v} value={v}>{rotulo}</option>;
      })}
    </select>
  );
}

// Linha "Filtros: [Rótulo: valor ×] … Limpar filtros" (.filtros-ativos de
// static/css/ajustes-gerais.css). Some quando não há filtro ativo. Serve a
// qualquer tela: quem usa diz o que está ativo e o que fazer ao remover.
export type ItemFiltroAtivo = { chave: string; rotulo: string; valor: string };

export function FiltrosAtivos({ itens, aoRemover, aoLimpar }: {
  itens: ItemFiltroAtivo[]; aoRemover: (chave: string) => void; aoLimpar: () => void;
}) {
  if (!itens.length) return null;
  return (
    <div className="filtros-ativos" role="group" aria-label="Filtros ativos">
      <span className="filtros-ativos-rotulo">Filtros:</span>
      {itens.map((i) => (
        <span key={i.chave} className="filtro-ativo-chip">
          {i.rotulo}: <strong>{i.valor}</strong>
          <button type="button" className="filtro-ativo-remover" aria-label={`Remover filtro ${i.rotulo}: ${i.valor}`}
            title="Remover filtro" onClick={() => aoRemover(i.chave)}>×</button>
        </span>
      ))}
      <button type="button" className="filtros-ativos-limpar" onClick={aoLimpar}>Limpar filtros</button>
    </div>
  );
}

// Barra montada a partir das definições de filtro da tabela (tabela/filtros.ts):
// busca vira campo de texto; select vira SelectFiltro com a contagem no
// rótulo. Filtro de vários valores: o select acrescenta, e cada valor
// escolhido aparece como chip (clique tira).
export function BarraFiltrosTabela<T>({ defs, valores, mudar, linhas, className, children }: {
  defs: readonly DefFiltro<T>[];
  valores: ValoresFiltro;
  mudar: (chave: string, valor: string | string[]) => void;
  linhas: readonly T[];
  className?: string;
  children?: ReactNode; // campos extras no início (ex.: período)
}) {
  return (
    <BarraFiltros className={className}>
      {children}
      {defs.map((d) => {
        const atuais = valores[d.chave] ?? [];
        if (d.tipo === "busca") {
          return (
            <CampoFiltro key={d.chave} rotulo={d.rotulo} className="filtro-busca">
              <input type="search" placeholder={d.placeholder ?? "Buscar..."} value={atuais[0] ?? ""} onChange={(e) => mudar(d.chave, e.target.value)} />
            </CampoFiltro>
          );
        }
        const multiplo = ehMultiplo(d);
        const opcoes = opcoesDoFiltro(d, linhas, atuais)
          .filter((o) => !multiplo || !atuais.includes(o.valor))
          .map((o) => {
            const nome = o.rotulo ?? d.rotuloValor?.(o.valor) ?? o.valor;
            return { valor: o.valor, rotulo: o.contagem != null ? `${nome} (${o.contagem})` : nome };
          });
        if (!multiplo) {
          return (
            <CampoFiltro key={d.chave} rotulo={d.rotulo}>
              <SelectFiltro valor={atuais[0] ?? ""} aoMudar={(v) => mudar(d.chave, v)} opcoes={opcoes} placeholder="Todos" />
            </CampoFiltro>
          );
        }
        return (
          <CampoFiltro key={d.chave} rotulo={d.rotulo} comoLabel={false}>
            <div className="filtro-chips">
              <SelectFiltro valor="" aoMudar={(v) => v && mudar(d.chave, [...atuais, v])} opcoes={opcoes}
                placeholder={atuais.length ? "Adicionar…" : "Todos"} rotuloAcessivel={d.rotulo} />
              {atuais.map((v) => (
                <Chip key={v} ativo onClick={() => mudar(d.chave, atuais.filter((x) => x !== v))}>
                  {v === VALOR_VAZIO ? "(vazio)" : d.rotuloValor?.(v) ?? v} ×
                </Chip>
              ))}
            </div>
          </CampoFiltro>
        );
      })}
    </BarraFiltros>
  );
}
