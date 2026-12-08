import { useEffect, useState } from "react";
import {
  diasDesde, dataBr, ETAPA_ENTREGUE, ETAPA_FORMULARIO, ETAPA_PRIORIDADE, ETAPA_RECUSADO, tituloCard,
  type Card, type Dados,
} from "./dados";

declare global {
  interface Window {
    irParaFicha?: (idcentral: string) => void;
  }
}

// Um card do kanban. O que muda por coluna: Formulário (comentário), Em
// desenvolvimento (prioridade do cliente), Recusado (motivo + check), App
// entregue (chave virada, publicado, link). Em todas: Editar, Info, Dados.

export type AcoesCard = {
  editar: (c: Card) => void;
  info: (c: Card) => void;
  vincular: (c: Card) => void;
  dados: (c: Card) => void;
  comentario: (c: Card) => void;
  excluir: (c: Card) => void;
  salvar: (c: Card, mudancas: Record<string, unknown>) => void;
  prioridade: (c: Card, valor: number) => void;
};

type Props = {
  card: Card;
  dados?: Dados;
  maxPrioridade: number;
  podeEditar: boolean;
  acoes: AcoesCard;
};

// Clique no card (fora dos botões e campos) abre a Ficha do cliente; card sem
// empresa do cadastro abre o "Ligar empresa".
const INTERATIVOS = "button, a, input, select, textarea, label";

export function abrirCliente(card: Card, acoes: AcoesCard, podeEditar: boolean) {
  if (card.idcentral && window.irParaFicha) window.irParaFicha(card.idcentral);
  else if (podeEditar) acoes.vincular(card);
}

export function CardApp({ card, dados, maxPrioridade, podeEditar, acoes }: Props) {
  const desdeInicio = diasDesde(card.start_date);
  const naEtapa = diasDesde(card.etapa_desde);
  const destino = card.idcentral ? "Abrir a ficha do cliente" : podeEditar ? "Ligar a uma empresa do cadastro" : "";

  return (
    <article
      className={`app-card app-card-${card.stage}${destino ? " app-card-clicavel" : ""}`}
      draggable={podeEditar}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(card.id));
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={(e) => {
        if ((e.target as Element).closest(INTERATIVOS)) return;
        abrirCliente(card, acoes, podeEditar);
      }}
      title={destino || undefined}
      aria-label={tituloCard(card)}
    >
      <header className="app-card-topo">
        <h4 className="app-card-titulo">
          {card.idcentral ? (
            <button type="button" className="app-card-nome" onClick={() => abrirCliente(card, acoes, podeEditar)}
              title="Abrir a ficha do cliente">
              {tituloCard(card)}
            </button>
          ) : tituloCard(card)}
        </h4>
        {podeEditar && (
          <button type="button" className="app-card-icone app-card-excluir" title="Excluir card"
            aria-label={`Excluir card ${tituloCard(card)}`} onClick={() => acoes.excluir(card)}>
            <span className="material-symbols-outlined" aria-hidden="true">delete</span>
          </button>
        )}
      </header>
      <dl className="app-card-info">
        <div><dt>CSM:</dt><dd>{card.csm || "—"}</dd></div>
        <div><dt>Comercial:</dt><dd>{card.comercial || "—"}</dd></div>
        <div><dt>Início:</dt><dd>{dataBr(card.start_date)}</dd></div>
        {!card.cliente_id && (podeEditar ? (
          <button type="button" className="app-card-sem-cliente app-vincular-link" onClick={() => acoes.vincular(card)}
            title="Ligar este card a uma empresa do cadastro de clientes">
            <span className="material-symbols-outlined" aria-hidden="true">link</span>Ligar empresa do cadastro
          </button>
        ) : <div className="app-card-sem-cliente">Sem empresa do cadastro ligada</div>)}
      </dl>
      <div className="app-card-dias">
        <div className="app-card-dia app-card-dia-inicio">
          <span>Dias desde o início</span><strong>{desdeInicio ?? "—"} dias</strong>
        </div>
        <div className="app-card-dia app-card-dia-etapa">
          <span>Dias na etapa atual</span><strong>{naEtapa ?? "—"} dias</strong>
        </div>
      </div>

      {card.stage === ETAPA_FORMULARIO && (
        <button type="button" className="btn-secondary btn-sm app-card-largo" onClick={() => acoes.comentario(card)}>
          <span className="material-symbols-outlined" aria-hidden="true">chat_bubble</span>
          {card.comentario ? "Ver comentário" : "Comentário"}
        </button>
      )}
      {card.stage === ETAPA_FORMULARIO && card.comentario && (
        <p className="app-card-comentario" title={card.comentario}>{card.comentario}</p>
      )}

      {card.stage === ETAPA_PRIORIDADE && (
        <select className="app-card-prioridade" value={card.prioridade} disabled={!podeEditar}
          aria-label={`Prioridade de ${card.empresa}`}
          onChange={(e) => acoes.prioridade(card, Number(e.target.value))}>
          <option value={0}>Sem prioridade</option>
          {Array.from({ length: maxPrioridade }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>Prioridade {n}</option>
          ))}
        </select>
      )}

      {card.stage === ETAPA_RECUSADO && (
        <div className="app-card-recusa">
          <CampoTextoSalvo valor={card.motivo_recusa} rotulo="Motivo da recusa" placeholder="Por que a loja recusou?"
            multilinha disabled={!podeEditar} aoSalvar={(v) => acoes.salvar(card, { refusal_reason: v })} />
          <label className="app-card-check">
            <input type="checkbox" checked={card.recusado_loja} disabled={!podeEditar}
              onChange={(e) => acoes.salvar(card, { store_rejected: e.target.checked })} />
            Recusado pela loja
          </label>
        </div>
      )}

      {card.stage === ETAPA_ENTREGUE && (
        <div className="app-card-entrega">
          <label className={`app-card-check app-card-check-chave${card.chave_virada ? " marcado" : ""}`}>
            <input type="checkbox" checked={card.chave_virada} disabled={!podeEditar}
              onChange={(e) => acoes.salvar(card, { key_turned: e.target.checked })} />
            Chave virada
          </label>
          <label className={`app-card-check${card.publicado ? " marcado" : ""}`}>
            <input type="checkbox" checked={card.publicado} disabled={!podeEditar}
              onChange={(e) => acoes.salvar(card, { store_published: e.target.checked })} />
            Publicado na loja
          </label>
          <CampoTextoSalvo valor={card.url_loja} rotulo="Link da loja" placeholder="https://…" disabled={!podeEditar}
            aoSalvar={(v) => acoes.salvar(card, { store_url: v })} link />
        </div>
      )}

      <footer className="app-card-acoes">
        <button type="button" className="btn-secondary btn-sm" onClick={() => acoes.editar(card)}
          disabled={!podeEditar} title={podeEditar ? "Editar card" : "Perfil de visualização"}>
          <span className="material-symbols-outlined" aria-hidden="true">edit</span>Editar
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => acoes.info(card)}>
          <span className="material-symbols-outlined" aria-hidden="true">info</span>Info
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => acoes.dados(card)}
          title={dados ? `${dados.concluidos}/${dados.total} requisitos` : undefined}>
          <span className="material-symbols-outlined" aria-hidden="true">database</span>
          Dados{dados ? ` ${dados.concluidos}/${dados.total}` : ""}
        </button>
      </footer>
    </article>
  );
}

// Campo de texto que salva ao sair (blur) ou com Enter (linha única), só se
// mudou. Usado no motivo da recusa e no link da loja.
function CampoTextoSalvo({ valor, rotulo, placeholder, aoSalvar, disabled, multilinha, link }: {
  valor: string; rotulo: string; placeholder: string; aoSalvar: (v: string) => void;
  disabled?: boolean; multilinha?: boolean; link?: boolean;
}) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  const salvar = () => { if (texto.trim() !== valor) aoSalvar(texto.trim()); };
  return (
    <label className="app-card-campo">
      <span className="app-card-campo-rotulo">
        {rotulo}
        {link && valor && (
          <a href={valor.split(/\s+/)[0]} target="_blank" rel="noreferrer" className="app-card-abrir-link"
            title="Abrir link da loja">abrir</a>
        )}
      </span>
      {multilinha ? (
        <textarea rows={2} value={texto} placeholder={placeholder} disabled={disabled}
          onChange={(e) => setTexto(e.target.value)} onBlur={salvar} />
      ) : (
        <input type="text" value={texto} placeholder={placeholder} disabled={disabled}
          onChange={(e) => setTexto(e.target.value)} onBlur={salvar}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      )}
    </label>
  );
}
