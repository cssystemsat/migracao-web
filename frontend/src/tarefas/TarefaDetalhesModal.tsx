import { useState } from "react";
import { Botao } from "../componentes/Botao";
import { Modal } from "../componentes/Modal";
import { Segmentado } from "../componentes/Segmentado";
import { abrirModalTarefa, depoisDeMudar, excluir, finalizarTarefa, reabrir } from "./acoes";
import { editarTarefa } from "./api";
import { TarefaComentarios } from "./TarefaComentarios";
import { TarefaHistorico } from "./TarefaHistorico";
import { formatarData, resultadoTarefa, statusTarefa } from "./status";
import type { Tarefa } from "./tipos";
import { OPCOES_URGENCIA, SeloUrgencia, type Urgencia } from "./urgencia";
import { podeOperar } from "./usuario";
import { irParaFicha } from "../acoesApp";

// Dados da tarefa + desfecho + Editar / Finalizar ou Reabrir / Excluir.
export function TarefaDetalhesModal({ tarefa: t, aoMudar, aoFechar }: { tarefa: Tarefa; aoMudar?: () => void; aoFechar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [urgencia, setUrgencia] = useState<Urgencia>(t.urgencia ?? "normal");
  const [erroUrgencia, setErroUrgencia] = useState("");
  const st = statusTarefa(t);
  const operar = podeOperar();

  const agir = async (acao: () => Promise<boolean>) => {
    setOcupado(true);
    const ok = await acao();
    setOcupado(false);
    if (ok) aoFechar();
  };

  // Muda a urgência sem abrir o Editar (PUT com os mesmos dados; publica
  // omitida = mantém). Histórico registra como as outras edições.
  const mudarUrgencia = async (nova: Urgencia) => {
    const antes = urgencia;
    setUrgencia(nova);
    setErroUrgencia("");
    try {
      await editarTarefa(t.id, {
        titulo: t.titulo, descricao: t.descricao, data_limite: t.data_limite, responsavel_id: t.responsavel_id,
        cliente_id: t.cliente_id ?? "", urgencia: nova,
      });
      depoisDeMudar(aoMudar);
    } catch (e) {
      setUrgencia(antes);
      setErroUrgencia(e instanceof Error ? e.message : String(e));
    }
  };

  const cancelada = resultadoTarefa(t) === "cancelada";
  const quem = t.finalizada_por_nome ? ` por ${t.finalizada_por_nome}` : "";
  const quando = formatarData(t.concluida_em);

  return (
    <Modal titulo={t.titulo} aoFechar={aoFechar} className="tarefa-modal" focarCampo={false}
      rodape={operar ? <>
        <Botao papel="danger-outline" className="modal-acao-esquerda" disabled={ocupado}
          onClick={() => agir(() => excluir(t, aoMudar))}>Excluir</Botao>
        <Botao disabled={ocupado} onClick={() => { aoFechar(); abrirModalTarefa({ tarefa: t, aoSalvar: aoMudar }); }}>Editar</Botao>
        {t.concluida
          ? <Botao papel="primary" disabled={ocupado} onClick={() => agir(() => reabrir(t, aoMudar))}>Reabrir tarefa</Botao>
          : <Botao papel="primary" disabled={ocupado} onClick={() => agir(() => finalizarTarefa(t, "concluida", aoMudar))}>Finalizar tarefa</Botao>}
      </> : undefined}>
      <div className={`tarefa-detalhes tarefa-st-${st.chave}`}>
        <p className="tarefa-detalhes-descricao">{t.descricao || "Sem descrição."}</p>
        <dl className="tarefa-detalhes-dados">
          <div><dt>Status</dt><dd><span className="tarefa-pill">{st.texto}</span></dd></div>
          <div><dt>Urgência</dt><dd>
            {operar && !t.concluida
              ? <Segmentado opcoes={OPCOES_URGENCIA} valor={urgencia} aoMudar={(v) => v !== urgencia && void mudarUrgencia(v)} rotulo="Urgência" />
              : urgencia === "normal" ? "Normal" : <SeloUrgencia urgencia={urgencia} />}
            {erroUrgencia ? <span className="tarefa-form-erro" role="alert">{erroUrgencia}</span> : null}
          </dd></div>
          <div><dt>Prazo</dt><dd>{formatarData(t.data_limite) || "—"}</dd></div>
          <div><dt>Cliente</dt><dd>
            {t.cliente_nome && t.idcentral
              ? <button type="button" className="tarefa-card-cliente" onClick={() => { aoFechar(); irParaFicha(t.idcentral); }}>{t.cliente_nome}</button>
              : t.cliente_nome || "—"}
          </dd></div>
          <div><dt>Responsável</dt><dd>{t.responsavel_nome || "—"}</dd></div>
          <div><dt>Criada por</dt><dd>{t.criado_por_nome || "—"}</dd></div>
          <div><dt>Criada em</dt><dd>{formatarData(t.criado_em) || "—"}</dd></div>
          <div><dt>Visibilidade</dt><dd>{t.publica ? "Pública (aparece no Quadro da Equipe)" : "Privada"}</dd></div>
        </dl>
        {t.concluida ? (
          <div className={`tarefa-desfecho${cancelada ? " tarefa-desfecho-cancelada" : ""}`}>
            <strong>{cancelada ? "Cancelada" : "Concluída"}{quem}{quando ? ` em ${quando}` : ""}</strong>
            <p>{t.resultado_descricao || "Sem descrição."}</p>
          </div>
        ) : null}
        <TarefaHistorico tarefa={t} />
        <TarefaComentarios tarefa={t} />
      </div>
    </Modal>
  );
}
