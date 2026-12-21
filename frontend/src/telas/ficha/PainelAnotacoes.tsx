import { useEffect, useRef, useState } from "react";
import { podeOperar } from "../../tarefas/usuario";
import { acoesChat, ChatLista, ComposerNota } from "./Chat";
import { dataBR, dataLocalIso, itensPainelAnotacoes } from "./historicoDados";
import type { ClienteAcontecimento } from "./ModalAcontecimento";
import { eventosDe, notasDe, obterEventos, obterNotas, useRegistros } from "./registros";

// Painel lateral "Anotações" (2026-12-04; 2026-12-15): por cima do conteúdo
// (position: fixed), não muda o layout da página. Notas + acontecimentos de
// Hoje ou dos últimos 7 dias (sem chamados, NPS, Radar nem tarefas), com os
// mesmos registros do Histórico. Classes .painel-notas* (static/css/ficha.css).

const MODOS: [string, string][] = [["hoje", "Hoje"], ["7dias", "7 dias"]];

export function PainelAnotacoes({ cliente, aoFechar, aoVerHistorico }: {
  cliente: ClienteAcontecimento; aoFechar: () => void; aoVerHistorico: () => void;
}) {
  useRegistros();
  const [modo, setModo] = useState("hoje");
  const [erro, setErro] = useState<string | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const fecharBtn = useRef<HTMLButtonElement>(null);
  const notas = notasDe(cliente.id);
  const eventos = eventosDe(cliente.id);
  const carregando = (notas === null || eventos === null) && !erro;
  const pode = podeOperar();

  useEffect(() => {
    if (notas !== null && eventos !== null) return;
    Promise.all([obterNotas(cliente.id), obterEventos(cliente.id)]).catch((e) => setErro(String(e)));
  }, [cliente.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!pode) fecharBtn.current?.focus({ preventScroll: true }); }, [pode]);

  // Esc fecha, menos quando há um modal aberto por cima (ele fecha antes).
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if ((e.target as Element)?.closest?.(".overlay")) return;
      if (document.querySelector(".overlay:not(.hidden)")) return;
      fechar.current();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, []);

  const itens = itensPainelAnotacoes(eventos || [], notas || [], modo, dataLocalIso(Date.now()), dataLocalIso);
  const n = (notas || []).length;
  const linkHistorico = (
    <button type="button" className="painel-notas-link" onClick={aoVerHistorico}>Ver histórico completo</button>
  );

  let conteudo;
  if (erro) conteudo = <p className="placeholder" style={{ color: "#b91c1c" }}>{`Erro: ${erro}`}</p>;
  else if (carregando) conteudo = <p className="placeholder">Carregando...</p>;
  else if (!itens.eventos.length && !itens.notas.length) {
    const hoje = modo === "hoje";
    conteudo = (
      <div className="ficha-historico-vazio">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
        </svg>
        <p className="ficha-historico-vazio-titulo">{hoje ? "Nada anotado hoje" : "Nada anotado nos últimos 7 dias"}</p>
        <p className="ficha-historico-vazio-texto">
          {itens.ultimoDia ? `Último registro em ${dataBR(itens.ultimoDia)}.` : "Este cliente ainda não tem notas nem acontecimentos."}
        </p>
        {itens.ultimoDia && (
          <div className="painel-notas-vazio-atalhos">
            {hoje && <button type="button" className="painel-notas-link" onClick={() => setModo("7dias")}>Ver 7 dias</button>}
            {linkHistorico}
          </div>
        )}
      </div>
    );
  } else {
    conteudo = <ChatLista listaRef={lista} eventos={itens.eventos} notas={itens.notas} acoes={acoesChat(cliente)} classeItem="painel-notas-item" />;
  }

  return (
    <>
      <div className="painel-notas-fundo" onClick={aoFechar} />
      <aside className="painel-notas" role="dialog" aria-modal="true" aria-labelledby="painel-notas-titulo">
        <div className="painel-notas-topo">
          <h3 id="painel-notas-titulo">
            Anotações {notas !== null && <span className="painel-notas-contador">{`(${n})`}</span>}
          </h3>
          <button ref={fecharBtn} type="button" className="painel-notas-fechar" title="Fechar (Esc)" aria-label="Fechar anotações" onClick={aoFechar}>
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        <div className="painel-notas-barra">
          <div className="ficha-detalhado-filtros" role="tablist" aria-label="Período das anotações">
            {MODOS.map(([chave, rotulo]) => (
              <button key={chave} type="button" role="tab" aria-selected={chave === modo}
                className={`ficha-detalhado-filtro${chave === modo ? " ativo" : ""}`} onClick={() => setModo(chave)}>
                <span>{rotulo}</span>
              </button>
            ))}
          </div>
          {linkHistorico}
        </div>
        <div ref={lista} className="painel-notas-lista">{conteudo}</div>
        {pode && (
          <div className="painel-notas-rodape">
            <ComposerNota cliente={cliente} chaveRascunho="painel" classe="painel-notas-composer" focar
              placeholder="O que está acontecendo com o cliente hoje?" rotuloSalvar="Salvar nota" comAcontecimento
              rotuloAcontecimento="Acontecimento" dica="Ctrl+Enter salva" />
          </div>
        )}
      </aside>
    </>
  );
}
