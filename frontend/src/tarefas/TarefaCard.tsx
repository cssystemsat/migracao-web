import type { DragEvent, MouseEvent, ReactNode } from "react";
import { formatarData, hojeSP, statusTarefa } from "./status";
import type { Tarefa } from "./tipos";
import { SeloUrgencia } from "./urgencia";

// Card único de tarefa (Visão Geral, Meu painel, Minha Conta, Equipe, Central
// e Quadro). Classes em static/css/tarefas.css. A barra lateral e a pill usam
// a cor do status (tarefa-st-<chave>).

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
  }
}

export type PropsTarefaCard = {
  tarefa: Tarefa;
  mostrarCliente?: boolean;
  mostrarResponsavel?: boolean;
  // Checkbox chama onAlternar; o card não muda sozinho (a tarefa volta da
  // API), então desistir do modal de finalizar não deixa o check marcado.
  mostrarCheckbox?: boolean;
  onAlternar?: (t: Tarefa) => void;
  // Kanban: o id vai em dataTransfer "text/plain".
  arrastavel?: boolean;
  // Kanban: card que não pode ser arrastado; o texto vira o title (hover).
  bloqueio?: string | null;
  mostrarCriador?: boolean;
  // Conteúdo extra no rodapé do card (ex.: "Mover para…" do Quadro).
  extra?: ReactNode;
  // Uma linha só, sem descrição.
  compacto?: boolean;
  onAbrir?: (t: Tarefa) => void;
  hoje?: string;
};

export function TarefaCard({
  tarefa: t, mostrarCliente, mostrarResponsavel, mostrarCheckbox, onAlternar, arrastavel, bloqueio, mostrarCriador, extra, compacto, onAbrir,
  hoje = hojeSP(),
}: PropsTarefaCard) {
  const st = statusTarefa(t, hoje);
  const classes = ["tarefa-card", `tarefa-st-${st.chave}`, compacto && "tarefa-card-compacto", t.concluida && "tarefa-card-encerrada",
    onAbrir && "tarefa-card-clicavel", arrastavel && "tarefa-card-arrastavel", bloqueio && "tarefa-card-bloqueado"].filter(Boolean).join(" ");

  const parar = (e: MouseEvent) => e.stopPropagation();
  const aoArrastar = (e: DragEvent) => {
    e.dataTransfer.setData("text/plain", String(t.id));
    e.currentTarget.classList.add("arrastando");
  };

  return (
    <article className={classes} data-tarefa-id={t.id} draggable={arrastavel || undefined} title={bloqueio || undefined}
      onDragStart={arrastavel ? aoArrastar : undefined}
      onDragEnd={arrastavel ? (e) => e.currentTarget.classList.remove("arrastando") : undefined}
      onClick={onAbrir ? () => onAbrir(t) : undefined}>
      {mostrarCheckbox ? (
        <input type="checkbox" className="tarefa-card-check" checked={t.concluida} onClick={parar}
          onChange={() => onAlternar?.(t)} disabled={!onAlternar}
          aria-label={`${t.concluida ? "Reabrir" : "Concluir"} tarefa: ${t.titulo}`} />
      ) : null}
      <div className="tarefa-card-corpo">
        <div className="tarefa-card-topo">
          {onAbrir ? (
            <button type="button" className="tarefa-card-titulo" title={t.titulo}
              onClick={(e) => { e.stopPropagation(); onAbrir(t); }}>{t.titulo}</button>
          ) : <span className="tarefa-card-titulo" title={t.titulo}>{t.titulo}</span>}
          <SeloUrgencia urgencia={t.urgencia} />
          <span className="tarefa-pill">{st.texto}</span>
        </div>
        {!compacto && t.descricao ? <p className="tarefa-card-descricao">{t.descricao}</p> : null}
        <div className="tarefa-card-meta">
          {mostrarCliente && t.cliente_nome ? (
            t.idcentral && window.irParaFicha
              ? <button type="button" className="tarefa-card-cliente"
                  onClick={(e) => { parar(e); window.irParaFicha?.(t.idcentral); }}>{t.cliente_nome}</button>
              : <span className="tarefa-card-cliente">{t.cliente_nome}</span>
          ) : null}
          {mostrarResponsavel && t.responsavel_nome ? <span>{t.responsavel_nome}</span> : null}
          {mostrarCriador && t.criado_por_nome ? <span>Criada por {t.criado_por_nome}</span> : null}
          <span>Prazo {formatarData(t.data_limite) || "—"}</span>
          {!t.publica ? <span className="tarefa-card-privada">Privada</span> : null}
          {t.comentarios_qtd ? (
            <span className="tarefa-card-comentarios" title={`${t.comentarios_qtd} ${t.comentarios_qtd === 1 ? "comentário" : "comentários"}`}
              aria-label={`${t.comentarios_qtd} ${t.comentarios_qtd === 1 ? "comentário" : "comentários"}`}>
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              {t.comentarios_qtd}
            </span>
          ) : null}
        </div>
        {extra != null ? <div className="tarefa-card-extra">{extra}</div> : null}
      </div>
    </article>
  );
}
