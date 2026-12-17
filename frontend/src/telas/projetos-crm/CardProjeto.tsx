import { dataBr } from "../clientes-crm/dados";
import { faseDoProjeto, responsavelDoProjeto, ROTULO_STATUS, type Projeto } from "./dados";

// Cartão de projeto do CRM → Projetos (com os dados do cliente). Mesmas
// classes e conteúdo do construirCardProjeto (static/js/ficha-abas.js), que
// segue desenhando o cartão da aba Projetos da Ficha: mudar um = mudar o outro.

const vazio = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

export function CardProjeto({ projeto: p, aoAbrir }: { projeto: Projeto; aoAbrir: (p: Projeto) => void }) {
  const c = p.cliente;
  return (
    <article className={`proj-card${p.ativo ? "" : " encerrado"}`} tabIndex={0} role="button"
      onClick={() => aoAbrir(p)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aoAbrir(p); }
      }}>
      <div className="proj-card-topo">
        <h4 className="proj-card-titulo">{p.titulo}</h4>
        <span className={`proj-selo proj-selo-${p.status}`}>{ROTULO_STATUS[p.status] || p.status}</span>
      </div>
      {c && <p className="proj-card-cliente">{c.cliente || c.idcentral}</p>}
      {(c || p.sem_movimentacao) && (
        <div className="proj-card-selos">
          {c && <span className="proj-selo proj-selo-fase">{faseDoProjeto(p) || "—"}</span>}
          {p.sem_movimentacao && (
            <span className="proj-selo proj-selo-alerta">Sem movimentação há {p.dias_sem_movimentacao} dias</span>
          )}
        </div>
      )}
      <dl className="proj-card-info">
        {c && (
          <>
            <dt>CSM</dt><dd>{vazio(responsavelDoProjeto(p))}</dd>
            <dt>Comercial</dt><dd>{vazio(c.vendedor)}</dd>
          </>
        )}
        <dt>Prazo</dt>
        <dd className={p.prazo_vencido ? "proj-prazo-vencido" : undefined}>
          {p.prazo ? dataBr(p.prazo) || p.prazo : "Sem prazo"}
        </dd>
        <dt>Placas</dt><dd>{vazio(p.qtd_placas)}</dd>
        {!p.ativo && (<><dt>Encerrado em</dt><dd>{vazio(dataBr(p.data_fim) || p.data_fim)}</dd></>)}
      </dl>
      {p.status === "paralisado" && p.motivo_parado && <p className="proj-card-motivo">Parado: {p.motivo_parado}</p>}
      <div className="proj-progresso">
        <div className="proj-progresso-topo">
          <span>Progresso</span>
          <strong>{p.progresso}%</strong>
        </div>
        <span className="ficha-objetivo-progresso-barra">
          <span className="ficha-objetivo-progresso-barra-fill" style={{ width: `${p.progresso}%` }} />
        </span>
      </div>
    </article>
  );
}
