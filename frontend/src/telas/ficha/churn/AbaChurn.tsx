import { CampoCalendario } from "../../../componentes/CampoCalendario";
import { useEffect, useRef, type ReactNode } from "react";
import { podeOperar } from "../../../responsaveis";
import { formatarMoedaBRL } from "../../dashboard-crm/dados";
import { dataBR } from "../historicoDados";
import {
  AREAS_CHURN, diasAte, entrarEdicao, focoAplicado, mesesDeCasa, mudarCampo,
  pendenciasChurn, podeSairChurn, salvarChurn, useRascunhoChurn,
  type CampoChurn, type ChurnFicha, type EstadoChurn,
} from "./rascunhoChurn";

// Aba Churn da Ficha em React (antes static/js/ficha-churn.js). Mostra o
// cancelamento, edita inline (data de saída, motivo, detalhe, motivos por
// área, boleto) e desfaz. Registrar um cancelamento novo continua no modal
// curto (abrirFormularioChurn). Montada pela TelaFicha, que passa as
// ações que mexem na Ficha toda (recarregar, desfazer, abrir a flag).

export type FlagOrigemChurn = { id: number; desfecho?: string | null; aberta_em?: string | null };

export type PropsChurn = {
  implantacao: {
    id: number;
    cliente: string;
    data_entrada?: string | null;
    csm?: string | null;
    vendedor?: string | null;
    churn?: ChurnFicha | null;
    flags?: FlagOrigemChurn[];
  } | null;
  acoes: {
    // Salvo: fichaRecarregarAposChurn("churn").
    salvo: () => void;
    // desfazerChurn(id, cliente, () => fichaRecarregarAposChurn("geral")).
    desfazer: () => void;
    // abrirOcorrenciaFlag(id, { aoMudar: () => fichaRecarregarAposChurn("churn") }).
    verFlag: (flagId: number) => void;
  };
};

export function AbaChurn({ implantacao, acoes }: PropsChurn) {
  const rascunho = useRascunhoChurn();
  const raiz = useRef<HTMLDivElement>(null);
  const churn = implantacao?.churn;
  const pode = podeOperar();
  // Rascunho de outro cliente (ou sem permissão) não vale aqui; o de outro
  // cliente já foi descartado em montarChurnFicha.
  const editando = !!implantacao && !!churn && pode && rascunho.clienteId === implantacao.id && !!rascunho.valores;

  useEffect(() => {
    if (!editando || !rascunho.foco) return;
    raiz.current?.querySelector<HTMLElement>(`[data-campo="${rascunho.foco}"]`)?.focus();
    focoAplicado();
  }, [editando, rascunho.foco]);

  if (!implantacao || !churn) {
    return <div className="ficha-churn"><p className="placeholder">Este cliente não tem cancelamento registrado.</p></div>;
  }

  const editar = (foco: CampoChurn | "" = "") => entrarEdicao(implantacao.id, churn, foco);
  const faltando = editando ? [] : pendenciasChurn(churn);
  const flagOrigem = (implantacao.flags || []).find((f) => f.desfecho === "virou_churn") || null;

  return (
    <div className="ficha-churn" ref={raiz}>
      {faltando.length > 0 && (
        <div className="ficha-churn-pendencias" role="status">
          <span className="material-symbols-outlined" aria-hidden="true">warning</span>
          <span>{`Falta: ${faltando.join(", ")}`}</span>
        </div>
      )}
      <Resumo implantacao={implantacao} churn={churn} rascunho={editando ? rascunho : null} />
      <Motivo churn={churn} rascunho={editando ? rascunho : null} />
      <section className="ficha-churn-areas-secao">
        <h3 className="ficha-churn-titulo-secao">Visão por área</h3>
        <div className="ficha-churn-areas">
          {AREAS_CHURN.map(([campo, rotulo]) => (
            <div key={campo} className="ficha-churn-area">
              <span className="ficha-churn-rotulo">{rotulo}</span>
              {editando ? (
                <CampoTexto campo={campo} rascunho={rascunho} rotulo={`Motivo ${rotulo}`} />
              ) : churn[campo] ? (
                <p className="ficha-churn-area-texto">{churn[campo]}</p>
              ) : (
                <p className="ficha-churn-area-texto ficha-churn-vazio">
                  Não preenchido
                  {pode && <>{" · "}<button type="button" className="btn-link-inline" onClick={() => editar(campo)}>Adicionar</button></>}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
      {flagOrigem && (
        <p className="ficha-churn-origem">
          <span className="material-symbols-outlined" aria-hidden="true">flag</span>
          <span>{`Veio de uma flag aberta em ${dataBR(String(flagOrigem.aberta_em || "").slice(0, 10)) || "—"}`}</span>
          {" · "}
          <button type="button" className="btn-link-inline" onClick={() => acoes.verFlag(flagOrigem.id)}>ver flag</button>
        </p>
      )}
      {editando && rascunho.erro && <p className="feed-erro" role="alert">{rascunho.erro}</p>}
      <footer className="ficha-churn-rodape">
        <span className="ficha-churn-registrado">
          {`Registrado por ${churn.registrado_por || "—"}`}
          {dataBR(String(churn.registrado_em || "").slice(0, 10)) && ` em ${dataBR(String(churn.registrado_em).slice(0, 10))}`}
        </span>
        {pode && (
          <div className="ficha-churn-botoes">
            {editando ? (
              <>
                <button type="button" className="btn-secondary" disabled={rascunho.salvando} onClick={() => podeSairChurn()}>Cancelar</button>
                <button type="button" className={`btn-primary${rascunho.salvando ? " carregando" : ""}`} disabled={rascunho.salvando}
                  onClick={() => salvarChurn(acoes.salvo)}>
                  {rascunho.salvando ? "Salvando…" : "Salvar alterações"}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn-danger-outline" onClick={acoes.desfazer}>Desfazer cancelamento</button>
                <button type="button" className="btn-secondary" onClick={() => editar()}>Editar</button>
              </>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}

function ItemResumo({ rotulo, sub, children }: { rotulo: string; sub?: string; children: ReactNode }) {
  return (
    <div className="ficha-churn-resumo-item">
      <span className="ficha-churn-rotulo">{rotulo}</span>
      {typeof children === "string" || children == null
        ? <strong className="ficha-churn-resumo-valor">{children || "—"}</strong>
        : children}
      {sub && <span className="ficha-churn-resumo-sub">{sub}</span>}
    </div>
  );
}

function Resumo({ implantacao, churn, rascunho }: {
  implantacao: NonNullable<PropsChurn["implantacao"]>; churn: ChurnFicha; rascunho: EstadoChurn | null;
}) {
  const saida = rascunho ? rascunho.valores!.data_saida : churn.data_saida || "";
  const meses = mesesDeCasa(implantacao.data_entrada, saida);
  let dataSaida: ReactNode;
  if (rascunho) {
    dataSaida = <ItemResumo rotulo="Data de saída"><CampoEntrada campo="data_saida" tipo="date" rascunho={rascunho} rotulo="Data de saída" /></ItemResumo>;
  } else {
    const dias = diasAte(saida);
    const data = dataBR(saida) || saida;
    dataSaida = dias != null && dias > 0
      ? <ItemResumo rotulo="Data de saída" sub={`faltam ${dias} dia${dias === 1 ? "" : "s"}`}>{`Sai em ${data}`}</ItemResumo>
      : <ItemResumo rotulo="Data de saída">{data}</ItemResumo>;
  }
  return (
    <section className="ficha-churn-resumo">
      {dataSaida}
      <ItemResumo rotulo="Fase no cancelamento" sub={rascunho ? "automática" : ""}>{churn.tipo || "—"}</ItemResumo>
      <ItemResumo rotulo="Tempo de casa">{meses == null ? "—" : `${meses} ${meses === 1 ? "mês" : "meses"}`}</ItemResumo>
      <ItemResumo rotulo="CSM">{implantacao.csm || "—"}</ItemResumo>
      <ItemResumo rotulo="Comercial">{implantacao.vendedor || "—"}</ItemResumo>
      {rascunho
        ? <ItemResumo rotulo="Valor do boleto (R$)"><CampoEntrada campo="boleto_valor" tipo="number" rascunho={rascunho} rotulo="Valor do boleto" /></ItemResumo>
        : <ItemResumo rotulo="Valor do boleto">{churn.boleto_valor != null ? formatarMoedaBRL(churn.boleto_valor) : "—"}</ItemResumo>}
    </section>
  );
}

function Motivo({ churn, rascunho }: { churn: ChurnFicha; rascunho: EstadoChurn | null }) {
  if (rascunho) {
    const atual = rascunho.valores!.motivo_cancelamento;
    const motivos = atual && !rascunho.motivos.includes(atual) ? [atual, ...rascunho.motivos] : rascunho.motivos;
    return (
      <section className="ficha-churn-motivo">
        <span className="ficha-churn-rotulo">Motivo do cancelamento</span>
        <select aria-label="Motivo do cancelamento" data-campo="motivo_cancelamento" value={atual} disabled={rascunho.salvando}
          onChange={(e) => mudarCampo("motivo_cancelamento", e.target.value)}>
          <option value="">Sem motivo</option>
          {motivos.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <CampoTexto campo="motivo_detalhe" rascunho={rascunho} rotulo="Detalhe do motivo"
          placeholder="O que aconteceu, com as palavras de quem acompanhou" />
      </section>
    );
  }
  return (
    <section className="ficha-churn-motivo">
      <span className="ficha-churn-rotulo">Motivo do cancelamento</span>
      {churn.motivo_cancelamento
        ? <p className="ficha-churn-motivo-categoria">{churn.motivo_cancelamento}</p>
        : <p className="ficha-churn-motivo-categoria ficha-churn-vazio">Sem motivo</p>}
      {churn.motivo_detalhe && <p className="ficha-churn-motivo-detalhe">{churn.motivo_detalhe}</p>}
    </section>
  );
}

function CampoTexto({ campo, rascunho, rotulo, placeholder }: {
  campo: CampoChurn; rascunho: EstadoChurn; rotulo: string; placeholder?: string;
}) {
  return (
    <textarea rows={3} maxLength={4000} aria-label={rotulo} data-campo={campo} placeholder={placeholder}
      value={rascunho.valores![campo]} disabled={rascunho.salvando} onChange={(e) => mudarCampo(campo, e.target.value)} />
  );
}

function CampoEntrada({ campo, tipo, rascunho, rotulo }: {
  campo: CampoChurn; tipo: "date" | "number"; rascunho: EstadoChurn; rotulo: string;
}) {
  if (tipo === "date") {
    return <CampoCalendario rotulo={rotulo} data-campo={campo} valor={rascunho.valores![campo]} disabled={rascunho.salvando}
      aoMudar={(v) => mudarCampo(campo, v)} />;
  }
  return (
    <input type={tipo} aria-label={rotulo} data-campo={campo} min="0" step="0.01" placeholder="0,00"
      value={rascunho.valores![campo]} disabled={rascunho.salvando} onChange={(e) => mudarCampo(campo, e.target.value)} />
  );
}
