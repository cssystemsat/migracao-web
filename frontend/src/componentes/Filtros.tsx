import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { Switch } from "./Switch";
import { ehMultiplo, opcoesDoFiltro, VALOR_VAZIO, type DefFiltro, type ValoresFiltro } from "./tabela/filtros";

// Filtros de página (static/css/ajustes-gerais.css, "Barra de filtros"). A
// tela só declara os filtros; o visual e o comportamento moram aqui:
//
//   <BarraFiltros acoes={<Botao papel="primary">…</Botao>}>
//     <BuscaFiltro rotulo="Buscar" valor={…} aoMudar={…} placeholder="…" />
//     <SelectFiltro rotulo="CS" valor={…} aoMudar={…} opcoes={…} placeholder="Todos" />
//     <SwitchFiltro rotulo="Acompanhamento" texto="Só as que acompanho" ligado={…} aoMudar={…} />
//     <PeriodoFiltro …/>            (PeriodoFiltro.tsx)
//     <CampoFiltro rotulo="Visualização"><Segmentado …/></CampoFiltro>
//   </BarraFiltros>
//
// Cada filtro avisa a barra quando está ativo (valor diferente do padrão). A
// barra mostra o contador, um chip removível por filtro e "Limpar filtros".

export type ItemFiltroAtivo = { chave: string; rotulo: string; valor: string };
type Registro = { chave: string; rotulo: string; valor: string | null };
type Barra = {
  informar: (r: Registro) => void;
  retirar: (chave: string) => void;
  limpadores: { current: Map<string, () => void> };
};

const ContextoBarra = createContext<Barra | null>(null);

// Liga um filtro à barra. `valor` null = no padrão (não ativo).
function useFiltroNaBarra(rotulo: string, valor: string | null, aoLimpar?: () => void) {
  const barra = useContext(ContextoBarra);
  const chave = useId();
  useLayoutEffect(() => {
    if (aoLimpar) barra?.limpadores.current.set(chave, aoLimpar);
  });
  const participa = !!aoLimpar;
  useLayoutEffect(() => {
    if (participa) barra?.informar({ chave, rotulo, valor });
  }, [barra, chave, rotulo, valor, participa]);
  useLayoutEffect(() => () => barra?.retirar(chave), [barra, chave]);
}

type FiltrosDaTela = { itens: ItemFiltroAtivo[]; aoRemover: (chave: string) => void; aoLimpar: () => void };

export function BarraFiltros({ children, acoes, ativos, className }: {
  children: ReactNode;
  acoes?: ReactNode; // contagem e botões da tela, à direita do título
  // Só para tela com filtros que não estão na barra (ex.: Churn, clique nos
  // gráficos): ela mesma diz o que está ativo.
  ativos?: FiltrosDaTela;
  className?: string;
}) {
  const [registros, setRegistros] = useState<Registro[]>([]);
  const limpadores = useRef(new Map<string, () => void>());
  const informar = useCallback((r: Registro) => setRegistros((lista) => {
    const i = lista.findIndex((x) => x.chave === r.chave);
    if (i < 0) return [...lista, r];
    if (lista[i].rotulo === r.rotulo && lista[i].valor === r.valor) return lista;
    return lista.map((x, j) => (j === i ? r : x));
  }), []);
  const retirar = useCallback((chave: string) => {
    limpadores.current.delete(chave);
    setRegistros((lista) => lista.filter((x) => x.chave !== chave));
  }, []);
  const barra = useMemo(() => ({ informar, retirar, limpadores }), [informar, retirar]);

  const itens = ativos?.itens ?? registros.filter((r): r is ItemFiltroAtivo => r.valor !== null);
  const remover = ativos?.aoRemover ?? ((chave: string) => limpadores.current.get(chave)?.());
  // Um por vez: a tela pode calcular o próximo filtro a partir do atual.
  const limpar = ativos?.aoLimpar ?? (() => itens.forEach((i) => flushSync(() => limpadores.current.get(i.chave)?.())));

  return (
    <ContextoBarra.Provider value={barra}>
      <div className={["barra-filtros", className].filter(Boolean).join(" ")}>
        <div className="barra-filtros-topo">
          <span className="barra-filtros-titulo">Filtros</span>
          {itens.length > 0 && (
            <span className="barra-filtros-qtd">{itens.length} {itens.length === 1 ? "filtro ativo" : "filtros ativos"}</span>
          )}
          <div className="filtros-acoes">
            <button type="button" className="btn-ghost btn-sm filtros-limpar" disabled={!itens.length} onClick={limpar}>
              <span className="material-symbols-outlined" aria-hidden="true">filter_list</span>Limpar filtros
            </button>
            {acoes}
          </div>
        </div>
        <div className="barra-filtros-card">
          <div className="filtros">{children}</div>
          {itens.length > 0 && (
            <div className="filtros-ativos" role="group" aria-label="Filtros ativos">
              {itens.map((i) => (
                <button key={i.chave} type="button" className="filtro-ativo-chip" onClick={() => remover(i.chave)}
                  aria-label={`Remover filtro ${i.rotulo}: ${i.valor}`} title="Remover filtro">
                  <span>{i.rotulo}: {i.valor}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </ContextoBarra.Provider>
  );
}

// Rótulo em cima + controle. Os filtros abaixo já usam; direto, só para
// controle especial (Segmentado, chips, Combobox). Com `aoLimpar`, entra no
// contador e nos chips quando `ativo` tem texto. `idControle` liga o rótulo.
export function CampoFiltro({ rotulo, children, className, idControle, ativo = null, aoLimpar }: {
  rotulo: string; children: ReactNode; className?: string; idControle?: string;
  ativo?: string | null; aoLimpar?: () => void;
}) {
  useFiltroNaBarra(rotulo, ativo, aoLimpar);
  return (
    <div className={["filtro", ativo !== null && "ativo", className].filter(Boolean).join(" ")}>
      {idControle
        ? <label className="filtro-rotulo" htmlFor={idControle}>{rotulo}</label>
        : <span className="filtro-rotulo">{rotulo}</span>}
      {children}
    </div>
  );
}

const CAMPOS_DE_TEXTO = "input, textarea, select, [contenteditable='true']";

// Busca: lupa, "/" para focar e × para limpar.
export function BuscaFiltro({ rotulo, valor, aoMudar, placeholder }: {
  rotulo: string; valor: string; aoMudar: (v: string) => void; placeholder: string;
}) {
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const el = campo.current;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || !el) return;
      if ((e.target as Element | null)?.closest?.(CAMPOS_DE_TEXTO)) return;
      // Com modal aberto, só vale a busca de dentro dele; tela escondida não conta.
      const modais = document.querySelectorAll(".overlay:not(.hidden)");
      if (modais.length && !modais[modais.length - 1].contains(el)) return;
      if (el.closest(".hidden")) return;
      e.preventDefault();
      el.focus();
      el.select();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, []);

  return (
    <CampoFiltro rotulo={rotulo} idControle={id} className="filtro-busca"
      ativo={valor.trim() ? `“${valor.trim()}”` : null} aoLimpar={() => aoMudar("")}>
      <div className="filtro-controle">
        <span className="material-symbols-outlined filtro-lupa" aria-hidden="true">search</span>
        <input ref={campo} id={id} type="search" autoComplete="off" placeholder={placeholder} value={valor}
          aria-keyshortcuts="/" onChange={(e) => aoMudar(e.target.value)} />
        {valor ? (
          <button type="button" className="filtro-busca-limpar" aria-label="Limpar busca" title="Limpar busca"
            onClick={() => { aoMudar(""); campo.current?.focus(); }}>×</button>
        ) : <kbd className="filtro-busca-atalho" aria-hidden="true">/</kbd>}
      </div>
    </CampoFiltro>
  );
}

// Opção = texto (valor e rótulo iguais), { valor, rotulo } (ex.: "Ana (12)")
// ou um grupo com título.
export type OpcaoSelect = string | { valor: string; rotulo: string };
export type GrupoOpcoes = { grupo: string; opcoes: OpcaoSelect[] };

const comoOpcao = (o: OpcaoSelect) => (typeof o === "string" ? { valor: o, rotulo: o } : o);

// `placeholder` = texto da opção vazia ("Todos"). Sem opção vazia, informar
// `padrao`: o valor que não conta como filtro.
export function SelectFiltro({ rotulo, valor, aoMudar, opcoes, placeholder, padrao = "" }: {
  rotulo: string; valor: string; aoMudar: (v: string) => void; opcoes: (OpcaoSelect | GrupoOpcoes)[];
  placeholder?: string; padrao?: string;
}) {
  const id = useId();
  const todas = opcoes.flatMap((o) => (typeof o === "object" && "grupo" in o ? o.opcoes : [o])).map(comoOpcao);
  // No chip, sem a contagem: "Ana (12)" vira "Ana".
  const texto = (todas.find((o) => o.valor === valor)?.rotulo ?? valor).replace(/\s\(\d+\)$/, "");
  const opcao = (o: OpcaoSelect) => {
    const { valor: v, rotulo: r } = comoOpcao(o);
    return <option key={v} value={v}>{r}</option>;
  };
  return (
    <CampoFiltro rotulo={rotulo} idControle={id} className="filtro-select"
      ativo={valor === padrao ? null : texto} aoLimpar={() => aoMudar(padrao)}>
      <div className="filtro-controle">
        <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value)}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {opcoes.map((o) => (typeof o === "object" && "grupo" in o
            ? <optgroup key={o.grupo} label={o.grupo}>{o.opcoes.map(opcao)}</optgroup>
            : opcao(o)))}
        </select>
      </div>
    </CampoFiltro>
  );
}

// Filtro liga/desliga que vale na hora.
export function SwitchFiltro({ rotulo, texto, ligado, aoMudar }: {
  rotulo: string; texto: string; ligado: boolean; aoMudar: (v: boolean) => void;
}) {
  return (
    <CampoFiltro rotulo={rotulo} className="filtro-switch" ativo={ligado ? texto : null} aoLimpar={() => aoMudar(false)}>
      <Switch ligado={ligado} aoMudar={aoMudar} rotulo={texto} />
    </CampoFiltro>
  );
}

// Chips = opções rápidas de marcar (.filtro-chip), dentro de um CampoFiltro.
export function Chip({ ativo, onClick, children, className }: {
  ativo: boolean; onClick: () => void; children: ReactNode; className?: string;
}) {
  return (
    <button type="button" className={["filtro-chip", className, ativo && "ativo"].filter(Boolean).join(" ")}
      aria-pressed={ativo} onClick={onClick}>
      {children}
    </button>
  );
}

// Barra montada a partir das definições de filtro da tabela (tabela/filtros.ts):
// busca vira BuscaFiltro; select vira SelectFiltro com a contagem no rótulo.
// Filtro de vários valores: o select acrescenta, e cada valor escolhido
// aparece como chip (clique tira).
export function BarraFiltrosTabela<T>({ defs, valores, mudar, linhas, className, acoes, children }: {
  defs: readonly DefFiltro<T>[];
  valores: ValoresFiltro;
  mudar: (chave: string, valor: string | string[]) => void;
  linhas: readonly T[];
  className?: string;
  acoes?: ReactNode;
  children?: ReactNode; // campos extras no início (ex.: período)
}) {
  return (
    <BarraFiltros className={className} acoes={acoes}>
      {children}
      {defs.map((d) => {
        const atuais = valores[d.chave] ?? [];
        if (d.tipo === "busca") {
          return <BuscaFiltro key={d.chave} rotulo={d.rotulo} valor={atuais[0] ?? ""} placeholder={d.placeholder ?? "Buscar..."}
            aoMudar={(v) => mudar(d.chave, v)} />;
        }
        const multiplo = ehMultiplo(d);
        const nomeDe = (v: string) => (v === VALOR_VAZIO ? "(vazio)" : d.rotuloValor?.(v) ?? v);
        const opcoes = opcoesDoFiltro(d, linhas, atuais)
          .filter((o) => !multiplo || !atuais.includes(o.valor))
          .map((o) => {
            const nome = o.rotulo ?? d.rotuloValor?.(o.valor) ?? o.valor;
            return { valor: o.valor, rotulo: o.contagem != null ? `${nome} (${o.contagem})` : nome };
          });
        if (!multiplo) {
          return <SelectFiltro key={d.chave} rotulo={d.rotulo} valor={atuais[0] ?? ""} aoMudar={(v) => mudar(d.chave, v)}
            opcoes={opcoes} placeholder="Todos" />;
        }
        return (
          <CampoFiltro key={d.chave} rotulo={d.rotulo} className="filtro-select"
            ativo={atuais.length ? atuais.map(nomeDe).join(", ") : null} aoLimpar={() => mudar(d.chave, [])}>
            <div className="filtro-chips">
              <div className="filtro-controle">
                <select value="" aria-label={d.rotulo} onChange={(e) => e.target.value && mudar(d.chave, [...atuais, e.target.value])}>
                  <option value="">{atuais.length ? "Adicionar…" : "Todos"}</option>
                  {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </select>
              </div>
              {atuais.map((v) => (
                <Chip key={v} ativo onClick={() => mudar(d.chave, atuais.filter((x) => x !== v))}>{nomeDe(v)} ×</Chip>
              ))}
            </div>
          </CampoFiltro>
        );
      })}
    </BarraFiltros>
  );
}
