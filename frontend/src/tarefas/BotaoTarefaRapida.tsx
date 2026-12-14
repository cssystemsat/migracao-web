import { useEffect, useRef, useState } from "react";
import { TarefaRapida } from "./TarefaRapida";

// "+ Tarefa" do cabeçalho da Ficha (2026-12-14): abre o formulário curto num
// popover pequeno. Fecha com Esc, clique fora, Cancelar ou depois de salvar.
// Montado pelo JS antigo (static/js/ficha.js) via window.montarTarefaRapidaFicha.

export type OpcoesTarefaRapidaFicha = { clienteId: number; clienteNome: string; aoSalvar?: () => void };

export function BotaoTarefaRapida({ clienteId, clienteNome, aoSalvar }: OpcoesTarefaRapidaFicha) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  const fechar = () => { setAberto(false); botao.current?.focus(); };

  return (
    <span ref={raiz} className="ficha-header-nova-tarefa-wrap">
      <button ref={botao} type="button" className="btn-secondary ficha-header-tarefa-rapida" aria-expanded={aberto}
        aria-haspopup="dialog" onClick={() => setAberto((v) => !v)}>+ Tarefa</button>
      {aberto && (
        <div className="app-menu-dropdown tarefa-rapida-popover" role="dialog" aria-label={`Nova tarefa para ${clienteNome}`}>
          <TarefaRapida clienteId={clienteId} clienteNome={clienteNome} aoCancelar={fechar}
            aoSalvar={() => { setAberto(false); aoSalvar?.(); }} />
        </div>
      )}
    </span>
  );
}
