// Busca global da topbar: "ir para o cliente" (rodada 2b; antes no
// navegacao.js). Em qualquer tela: digita, aparece a lista, Enter ou clique
// abre a Ficha. Nunca filtra a página. A lista de clientes é carregada uma
// vez, no primeiro foco (ou reaproveitada de uma tela que já carregou).
// Ctrl+K (Cmd+K) de qualquer lugar foca a busca.
import { useEffect, useRef, useState } from "react";
import { clientesDaBusca, buscaJaCarregada } from "./listasClientes";
import { irParaFicha } from "./navegacao";

type Cliente = { idcentral?: string | number | null; cliente?: string | null; implantado?: boolean; etapa?: string | null };

export function normalizarBusca(texto: unknown) {
  return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// "Marco 2" (sem o prazo); "Marcos concluídos" no fim.
const etapaCurta = (etapa: string) => (etapa === "concluido" ? "Marcos concluídos" : etapa.replace("marco-", "Marco "));

// Nome que começa com o termo (ou IdCentral igual) vem antes de nome que só contém.
export function filtrarBusca(clientes: Cliente[], termo: string) {
  return clientes
    .map((c) => {
      const nome = normalizarBusca(c.cliente);
      const id = normalizarBusca(c.idcentral);
      const rank = nome.startsWith(termo) || id === termo ? 0 : nome.includes(termo) || id.includes(termo) ? 1 : -1;
      return { c, rank };
    })
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || (a.c.cliente || "").localeCompare(b.c.cliente || "", "pt-BR"))
    .slice(0, 8)
    .map((x) => x.c);
}

export function BuscaGlobal() {
  const [texto, setTexto] = useState("");
  const [itens, setItens] = useState<Cliente[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [indice, setIndice] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const termo = normalizarBusca(texto);

  useEffect(() => {
    function atalho(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    document.addEventListener("keydown", atalho);
    return () => document.removeEventListener("keydown", atalho);
  }, []);

  useEffect(() => {
    if (!termo) { setItens(null); return; }
    let vivo = true;
    if (!buscaJaCarregada()) setCarregando(true);
    void clientesDaBusca().then((clientes) => {
      if (!vivo) return;
      setCarregando(false);
      setItens(filtrarBusca(clientes as Cliente[], termo));
      setIndice(0);
    });
    return () => { vivo = false; };
  }, [termo]);

  useEffect(() => {
    lista.current?.querySelectorAll(".busca-global-item")[indice]?.scrollIntoView?.({ block: "nearest" });
  }, [indice, itens]);

  function abrir(c: Cliente) {
    setTexto("");
    input.current?.blur();
    if (c.idcentral) irParaFicha(String(c.idcentral));
  }

  function tecla(e: React.KeyboardEvent) {
    const n = itens?.length || 0;
    if (e.key === "ArrowDown" && n) { e.preventDefault(); setIndice((i) => (i + 1) % n); }
    else if (e.key === "ArrowUp" && n) { e.preventDefault(); setIndice((i) => (i - 1 + n) % n); }
    else if (e.key === "Enter" && itens?.[indice]) { e.preventDefault(); abrir(itens[indice]); }
    else if (e.key === "Escape") { setTexto(""); input.current?.blur(); }
  }

  const [focado, setFocado] = useState(false);
  const mostrar = focado && !!termo;

  return (
    <div className="topbar-busca">
      <svg className="topbar-busca-icone" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
      <input ref={input} type="text" id="topbar-busca-input" placeholder="Ir para cliente…" autoComplete="off" title="Abre a Ficha do cliente (Ctrl+K)"
        value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={tecla}
        onFocus={() => { setFocado(true); void clientesDaBusca(); }} onBlur={() => setFocado(false)} />
      <kbd className="topbar-busca-atalho">Ctrl K</kbd>
      <div ref={lista} id="topbar-busca-resultados" className={`busca-global-resultados${mostrar ? "" : " hidden"}`}>
        {mostrar && (carregando && !itens
          ? <div className="busca-global-vazio">Carregando clientes…</div>
          : itens && itens.length === 0
            ? <div className="busca-global-vazio">Nenhum cliente encontrado.</div>
            : (itens || []).map((c, i) => (
              // mousedown (não click): dispara antes do blur do campo fechar a lista.
              <button key={`${c.idcentral}-${i}`} type="button" className={`busca-global-item${i === indice ? " ativo" : ""}`}
                onMouseDown={(e) => { e.preventDefault(); abrir(c); }} onMouseEnter={() => setIndice(i)}>
                <span className="busca-global-nome">{c.cliente || "(sem nome)"}</span>
                <span className="busca-global-meta">
                  {[c.idcentral ? `ID ${c.idcentral}` : "sem IdCentral", c.implantado ? "Implantado" : etapaCurta(c.etapa || "marco-1")].join(" · ")}
                </span>
              </button>
            )))}
      </div>
    </div>
  );
}
