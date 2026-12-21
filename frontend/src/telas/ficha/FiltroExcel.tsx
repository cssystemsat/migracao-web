import { useEffect, useId, useRef, useState, type ReactNode } from "react";

// Filtro "Excel" do Histórico (.filtro-excel-*, static/css/ficha-historico.css):
// botão com funil que abre um popover. Abrir um fecha os outros; clicar fora
// fecha.

const Funil = () => (
  <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 4h18l-7 8v6l-4 2v-8z" />
  </svg>
);

const FECHAR_OUTROS = "filtro-excel-abriu";

function usePopover() {
  const [aberto, setAberto] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const outro = (e: Event) => { if ((e as CustomEvent).detail !== id) setAberto(false); };
    window.addEventListener(FECHAR_OUTROS, outro);
    return () => window.removeEventListener(FECHAR_OUTROS, outro);
  }, [id]);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("click", fora);
    return () => document.removeEventListener("click", fora);
  }, [aberto]);
  const alternar = () => {
    if (!aberto) window.dispatchEvent(new CustomEvent(FECHAR_OUTROS, { detail: id }));
    setAberto((x) => !x);
  };
  return { aberto, setAberto, wrap, alternar };
}

function Botao({ ativo, aoClicar, children }: { ativo?: boolean; aoClicar: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`btn-secondary filtro-excel-btn${ativo ? " ativo" : ""}`} onClick={aoClicar}>
      <Funil /><span>{children}</span>
    </button>
  );
}

// Por exclusão: tudo marcado = sem filtro. `excluidos` guarda o desmarcado.
export function FiltroExcelCheckbox({ rotulo, opcoes, excluidos, aoMudar }: {
  rotulo: string; opcoes: [string, string, string?][]; excluidos: Set<string>; aoMudar: (novo: Set<string>) => void;
}) {
  const { aberto, wrap, alternar } = usePopover();
  const todos = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (todos.current) todos.current.indeterminate = excluidos.size > 0 && excluidos.size < opcoes.length;
  });
  const ativos = opcoes.length - excluidos.size;
  return (
    <div ref={wrap} className="filtro-excel-wrap">
      <Botao aoClicar={alternar}>{rotulo}{excluidos.size ? ` (${ativos}/${opcoes.length})` : ""}</Botao>
      <div className={`filtro-excel-popover${aberto ? "" : " hidden"}`}>
        <label className="filtro-excel-item filtro-excel-item-todos">
          <input ref={todos} type="checkbox" checked={excluidos.size === 0}
            onChange={(e) => aoMudar(e.target.checked ? new Set() : new Set(opcoes.map(([v]) => v)))} />
          Selecionar todos
        </label>
        <div className="filtro-excel-separador" />
        {opcoes.map(([valor, rotuloOpcao, cor]) => (
          <label key={valor} className="filtro-excel-item">
            <input type="checkbox" checked={!excluidos.has(valor)}
              onChange={(e) => {
                const novo = new Set(excluidos);
                if (e.target.checked) novo.delete(valor); else novo.add(valor);
                aoMudar(novo);
              }} />
            {cor && <span className="filtro-excel-bolinha" style={{ backgroundColor: cor }} />}
            {rotuloOpcao}
          </label>
        ))}
      </div>
    </div>
  );
}

// Escolha única (Período). O 1º valor é o padrão (sem filtro).
export function FiltroExcelUnico({ rotulo, opcoes, valor, aoMudar }: {
  rotulo: string; opcoes: [string, string][]; valor: string; aoMudar: (v: string) => void;
}) {
  const { aberto, setAberto, wrap, alternar } = usePopover();
  const nome = useId();
  const escolhida = opcoes.find(([v]) => v === valor);
  const ativo = valor !== opcoes[0][0] && !!escolhida;
  return (
    <div ref={wrap} className="filtro-excel-wrap">
      <Botao ativo={ativo} aoClicar={alternar}>{rotulo}{ativo ? `: ${escolhida![1]}` : ""}</Botao>
      <div className={`filtro-excel-popover${aberto ? "" : " hidden"}`}>
        {opcoes.map(([v, r]) => (
          <label key={v} className="filtro-excel-item">
            <input type="radio" name={nome} checked={v === valor} onChange={() => { setAberto(false); aoMudar(v); }} />
            {r}
          </label>
        ))}
      </div>
    </div>
  );
}
