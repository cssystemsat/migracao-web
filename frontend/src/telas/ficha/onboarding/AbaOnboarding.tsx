import { CampoCalendario } from "../../../componentes/CampoCalendario";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { marcoAtrasado, regrasMarcos, type Marco } from "../../implantacao/marcos";
import {
  abrirMarco, adicionarExtra, alternarItem, concluidosNoRascunho, itensDoMarco, marcarManual, marcosOrdem, mudarRascunho,
  nomeCompletoMarco, progressoMarco, removerExtra, resumoMarco, salvarMarcos, textoConclusaoMarco, textoPrazoMarco, useMarcos,
  type ClienteMarcosFicha, type ItemChecklist, type Rascunho,
} from "./marcosFicha";
import { IconeMais } from "../../../componentes/Botao";

// Aba Onboarding da Ficha: lista dos 5 marcos à esquerda e o checklist do
// marco escolhido à direita. Mesmas classes do template antigo
// telas/ficha-marcos-reserva.html (implantacao.css). A Ficha inicia o
// rascunho (iniciarMarcos) antes de desenhar.

export type PropsOnboarding = {
  implantacao: ClienteMarcosFicha | null;
  // Cliente cancelado: marco não tem mais prazo (nem atraso, nem "Faltam").
  cancelado: boolean;
  acoes: { recarregar: () => unknown };
};

export function AbaOnboarding({ implantacao, cancelado, acoes }: PropsOnboarding) {
  const { cliente, rascunho, marco } = useMarcos();
  if (!implantacao) {
    return <div><p className="placeholder">Esse cliente não tem registro em Implantação.</p></div>;
  }
  if (!cliente || !rascunho) return null;
  return (
    <div>
      <div className="ficha-marcos-layout">
        <ListaMarcos cliente={cliente} rascunho={rascunho} aberto={marco} cancelado={cancelado} />
        <div className="ficha-painel">
          <PainelMarco key={marco} cliente={cliente} rascunho={rascunho} marco={marco} cancelado={cancelado} recarregar={acoes.recarregar} />
        </div>
      </div>
    </div>
  );
}

function ListaMarcos({ cliente, rascunho, aberto, cancelado }: { cliente: ClienteMarcosFicha; rascunho: Rascunho; aberto: string; cancelado: boolean }) {
  const concluidos = concluidosNoRascunho(rascunho);
  return (
    <div id="implantacao-marcos-submenu" className="ficha-marcos-lista">
      {marcosOrdem().map((marco) => {
        const info = regrasMarcos().info[marco as Marco];
        const prazo = cancelado ? null : textoPrazoMarco(cliente.data_entrada, marco, concluidos);
        const concluido = concluidos.includes(marco);
        const conclusao = concluido ? textoConclusaoMarco(cliente, rascunho, marco) : null;
        const { feitos, total } = progressoMarco(rascunho, marco);
        const atrasado = !concluido && !cancelado && marcoAtrasado(cliente.data_entrada, marco, concluidos);
        return (
          <button key={marco} type="button" className={`modal-sidebar-subitem${marco === aberto ? " ativo" : ""}`}
            title={atrasado ? "Atrasado" : undefined} aria-current={marco === aberto ? "true" : undefined}
            onClick={() => abrirMarco(marco)}>
            <span className="subitem-nome">
              {marco.replace("marco-", "Marco ")}
              {info && <small>{info.nome}</small>}
              {prazo && <small className={`subitem-prazo ${prazo.classe}`}>{prazo.texto}</small>}
              {conclusao && <small className={`subitem-prazo concluido-em${conclusao.semData ? " sem-data" : ""}`}>{conclusao.texto}</small>}
            </span>
            <span className={`subitem-status${concluido ? " concluido" : atrasado ? " atrasado" : ""}`}>
              {concluido ? "✓" : `${feitos}/${total}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function PainelMarco({ cliente, rascunho, marco, cancelado, recarregar }: {
  cliente: ClienteMarcosFicha;
  rascunho: Rascunho;
  marco: string;
  cancelado: boolean;
  recarregar: () => unknown;
}) {
  const { salvando } = useMarcos();
  const concluido = concluidosNoRascunho(rascunho).includes(marco);
  const resumo = resumoMarco(cliente, rascunho, marco, cancelado);
  const itens = itensDoMarco(rascunho, marco);

  return (
    <div id="implantacao-marco-painel" className="marco-painel">
      <h3 className="ficha-marcos-titulo">{nomeCompletoMarco(marco)}</h3>
      <div className="marco-resumo-linha">
        <p className={["marco-resumo", resumo.classe].filter(Boolean).join(" ")}>{resumo.texto}</p>
        {concluido && (
          <label className="marco-data-conclusao" title="Data de finalização do marco — em branco, vira a data de hoje ao salvar">
            <span>Finalizado em</span>
            <CampoCalendario className="marco-item-data" rotulo="Finalizado em" valor={rascunho.concluidosEm[marco] || ""}
              aoMudar={(d) => mudarRascunho((r) => ({ ...r, concluidosEm: { ...r.concluidosEm, [marco]: d } }))} />
          </label>
        )}
      </div>
      <div>
        {itens.length === 0 && <p className="placeholder">Nenhum item neste marco.</p>}
        {itens.map((item) => <LinhaItem key={item.id} item={item} marco={marco} rascunho={rascunho} />)}
        <AdicionarExtra marco={marco} />
      </div>
      <label className="marco-linha marco-manual">
        <input type="checkbox" checked={rascunho.manual.has(marco)} onChange={(e) => marcarManual(marco, e.target.checked)} />
        <span>Marcar este marco como concluído mesmo com itens pendentes</span>
      </label>
      <button type="button" id="btn-salvar-implantacao-marcos" className="btn-primary" disabled={salvando}
        onClick={() => void salvarMarcos(recarregar)}>Salvar marcos</button>
    </div>
  );
}

// Clicar em qualquer ponto da linha alterna o item, como um <label> faria;
// não dá para usar <label> porque o campo de data também fica na linha.
function LinhaItem({ item, marco, rascunho }: { item: ItemChecklist; marco: string; rascunho: Rascunho }) {
  const feito = rascunho.feitos.has(item.id);
  const aoClicarLinha = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("input, button")) return;
    alternarItem(item.id, !feito);
  };
  return (
    <div className={`marco-linha${feito ? " feito" : ""}`} onClick={aoClicarLinha}>
      <input type="checkbox" checked={feito} aria-label={item.texto} onChange={(e) => alternarItem(item.id, e.target.checked)} />
      <span>{item.texto}</span>
      {feito && (
        <CampoCalendario className="marco-item-data" title="Data de finalização deste item" rotulo={`Data de finalização de ${item.texto}`}
          valor={rascunho.datas[item.id] || ""}
          aoMudar={(d) => mudarRascunho((r) => ({ ...r, datas: { ...r.datas, [item.id]: d } }))} />
      )}
      {item.extra && <span className="tag-resumo tag-persona">Só deste cliente</span>}
      {item.extra && (
        <button type="button" className="btn-remover-item-marco" title="Remover item" aria-label={`Remover ${item.texto}`}
          onClick={(e) => { e.preventDefault(); removerExtra(marco, item.id); }}>×</button>
      )}
    </div>
  );
}

// "+ Adicionar ..." que vira um campo só quando clicado. Enter adiciona e
// deixa o campo aberto para o próximo; Esc ou × fecha.
function AdicionarExtra({ marco }: { marco: string }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { if (aberto) campo.current?.focus(); }, [aberto]);

  if (!aberto) {
    return (
      <div className="marco-adicionar">
        <button type="button" className="btn-add-inline btn-sm" onClick={() => { setTexto(""); setAberto(true); }}>
          <IconeMais />Adicionar item só para este cliente
        </button>
      </div>
    );
  }
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    adicionarExtra(marco, t);
    setTexto("");
    campo.current?.focus();
  };
  return (
    <div className="marco-adicionar">
      <form className="marco-extra-form" onSubmit={enviar}>
        <input ref={campo} type="text" maxLength={200} placeholder="Descreva o item..." aria-label="Novo item só para este cliente"
          value={texto} onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setAberto(false); } }} />
        <button type="submit" className="btn-secondary">Adicionar</button>
        <button type="button" className="btn-remover-item-marco" title="Cancelar" aria-label="Cancelar" onClick={() => setAberto(false)}>×</button>
      </form>
    </div>
  );
}
