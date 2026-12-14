import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Botao } from "../Botao";
import { contemSemAcento, VALOR_VAZIO, type OpcaoFiltro } from "./filtros";

// Funil de filtro no cabeçalho da coluna. O painel abre em portal no <body>
// (a moldura da tabela não corta), ancorado no <th> por position: fixed.
// Fecha com Esc, clique fora, rolagem da página e redimensionamento; ao fechar
// por Esc/clique fora o foco volta ao funil. Vários valores: caixas + Limpar
// e Aplicar. Escolha única: clicar num valor já aplica e fecha.

const LARGURA = 260;

export function FunilColuna({ rotulo, opcoes, selecionados, multiplo, aoAplicar }: {
  rotulo: string;
  opcoes: OpcaoFiltro[];
  selecionados: string[];
  multiplo: boolean;
  aoAplicar: (valores: string[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const campoBusca = useRef<HTMLInputElement>(null);
  const idPainel = useId();
  const filtrado = selecionados.length > 0;

  const abrir = () => {
    setMarcados(selecionados);
    setBusca("");
    setAberto(true);
  };
  const fechar = (devolverFoco = true) => {
    setAberto(false);
    if (devolverFoco) botao.current?.focus({ preventScroll: true });
  };
  const aplicar = (valores: string[]) => {
    aoAplicar(valores);
    fechar();
  };

  useLayoutEffect(() => {
    if (!aberto || !botao.current) return;
    const th = botao.current.closest("th") ?? botao.current;
    const r = th.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.right - LARGURA, window.innerWidth - LARGURA - 8));
    setPos({ top: r.bottom + 4, left });
    campoBusca.current?.focus({ preventScroll: true });
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const dentro = (t: EventTarget | null) =>
      t instanceof Node && (painel.current?.contains(t) || botao.current?.contains(t));
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); fechar(); }
    };
    const clique = (e: MouseEvent) => { if (!dentro(e.target)) fechar(); };
    // Rolagem dentro do próprio painel (lista longa) não fecha.
    const rolagem = (e: Event) => { if (!dentro(e.target)) fechar(false); };
    const redimensionar = () => fechar(false);
    document.addEventListener("keydown", tecla);
    document.addEventListener("mousedown", clique);
    window.addEventListener("scroll", rolagem, true);
    window.addEventListener("resize", redimensionar);
    return () => {
      document.removeEventListener("keydown", tecla);
      document.removeEventListener("mousedown", clique);
      window.removeEventListener("scroll", rolagem, true);
      window.removeEventListener("resize", redimensionar);
    };
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  const visiveis = opcoes.filter((o) => !busca.trim() || contemSemAcento(o.rotulo ?? o.valor, busca));
  const alternar = (v: string) => setMarcados((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]));
  const nome = (o: OpcaoFiltro) => o.rotulo ?? (o.valor === VALOR_VAZIO ? "(vazio)" : o.valor);

  return (
    <>
      <button ref={botao} type="button" className={`tabela-funil${filtrado ? " ativo" : ""}`}
        aria-label={`Filtrar ${rotulo}`} aria-expanded={aberto} aria-haspopup="dialog"
        aria-controls={aberto ? idPainel : undefined} title={`Filtrar ${rotulo.toLowerCase()}`}
        onClick={() => (aberto ? fechar() : abrir())}>
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M1.5 2h13l-5 6.2V14l-3-1.6V8.2z" fill={filtrado ? "currentColor" : "none"}
            stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      </button>
      {aberto && createPortal(
        <div ref={painel} id={idPainel} className="tabela-funil-painel" role="dialog" aria-label={`Filtrar ${rotulo}`}
          style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, width: LARGURA, visibility: pos ? "visible" : "hidden" }}>
          <input ref={campoBusca} type="search" className="tabela-funil-busca" placeholder="Buscar…"
            aria-label={`Buscar valor de ${rotulo}`} value={busca} onChange={(e) => setBusca(e.target.value)} />
          <div className="tabela-funil-lista" role="group" aria-label={`Valores de ${rotulo}`}>
            {visiveis.map((o) => (
              <label key={o.valor} className="tabela-funil-opcao">
                {multiplo ? (
                  <input type="checkbox" checked={marcados.includes(o.valor)} onChange={() => alternar(o.valor)} />
                ) : (
                  <input type="radio" name={idPainel} checked={selecionados.includes(o.valor)}
                    onChange={() => aplicar([o.valor])} onClick={() => selecionados.includes(o.valor) && fechar()} />
                )}
                <span className="tabela-funil-rotulo">{nome(o)}</span>
                {o.contagem != null && <>{" "}<span className="tabela-funil-contagem">{o.contagem.toLocaleString("pt-BR")}</span></>}
              </label>
            ))}
            {!visiveis.length && <p className="tabela-funil-vazio">Nenhum valor.</p>}
          </div>
          <div className="tabela-funil-acoes">
            <Botao papel="ghost" tamanho="sm" onClick={() => aplicar([])} disabled={!filtrado && !marcados.length}>
              Limpar
            </Botao>
            {multiplo && (
              <Botao papel="primary" tamanho="sm" onClick={() => aplicar(marcados)}>Aplicar</Botao>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
