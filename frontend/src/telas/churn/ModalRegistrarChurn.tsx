import { useState, type FormEvent } from "react";
import { api } from "../../api";
import { abrirAvulso } from "../../ilhas";
import { Modal } from "../../componentes/Modal";
import { podeOperar } from "../../responsaveis";
import { irParaAbaChurn } from "../ficha/tela/estadoFicha";
import { hojeIso } from "./dados";

// Registro de churn (cancelamento) do cliente em React (2026-12-16). Modal
// curto, SÓ pra registrar um cancelamento novo: aberto pelo "⋯" da Ficha e
// pela flag encerrada como "Virou churn". Ver/editar/desfazer um churn
// existente é na aba Churn da Ficha (frontend/src/telas/ficha/churn/). A fase
// ("tipo") é do servidor: mostrada, nunca enviada.
//
// window.abrirFormularioChurn(clienteId, { aoSalvar, somenteSeAtivo }) —
// mesma assinatura da função antiga do static/js/crm.js. Cliente já cancelado
// vai para a aba Churn (irParaAbaChurn); churnMarcarNoCache é do JS antigo.

declare global {
  interface Window {
    churnMarcarNoCache?: (clienteId: number, emChurn: boolean) => void;
  }
}

type DadosChurn = {
  ok: boolean;
  error?: string;
  cliente: { id: number; nome: string; idcentral: string };
  fase: string | null;
  churn: unknown | null;
  motivos: string[];
};

export type OpcoesChurn = { aoSalvar?: (churn: unknown) => void; somenteSeAtivo?: boolean };

export function ModalRegistrarChurn({ dados, aoSalvar, aoFechar }: {
  dados: DadosChurn; aoSalvar?: (churn: unknown) => void; aoFechar: () => void;
}) {
  const [dataSaida, setDataSaida] = useState(() => hojeIso(new Date()));
  const [motivo, setMotivo] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const { cliente } = dados;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro("");
    try {
      const r = await api<{ ok: boolean; error?: string; churn?: unknown }>(`/api/clientes/${cliente.id}/churn`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data_saida: dataSaida, motivo_cancelamento: motivo, motivo_detalhe: detalhe }),
      });
      if (!r.ok) throw new Error(r.error || "Falha na operação.");
      aoFechar();
      window.churnMarcarNoCache?.(cliente.id, true);
      aoSalvar?.(r.churn);
    } catch (err) {
      setErro((err as Error).message);
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Registrar cancelamento" aoFechar={aoFechar} className="modal-usuario modal-usuario-largo">
      <form className="flag-form" onSubmit={salvar}>
        <p className="flag-encerrar-cliente">{cliente.idcentral ? `${cliente.nome} · IdCentral ${cliente.idcentral}` : cliente.nome}</p>
        <div className="usuario-grade">
          <label className="flags-campo"><span>Data de saída</span>
            <input type="date" required value={dataSaida} onChange={(e) => setDataSaida(e.target.value)} /></label>
          <label className="flags-campo"><span>Fase (automática)</span>
            <input type="text" className="input-travado" readOnly tabIndex={-1} value={dados.fase || ""} /></label>
        </div>
        <label className="flags-campo"><span>Motivo do cancelamento</span>
          <select required value={motivo} onChange={(e) => setMotivo(e.target.value)} data-autofoco>
            <option value="">Escolha o motivo…</option>
            {dados.motivos.map((m) => <option key={m} value={m}>{m}</option>)}
          </select></label>
        <label className="flags-campo"><span>Detalhe do motivo</span>
          <textarea rows={3} maxLength={4000} placeholder="O que aconteceu, com as palavras de quem acompanhou"
            value={detalhe} onChange={(e) => setDetalhe(e.target.value)} /></label>
        {erro && <p className="feed-erro" role="alert">{erro}</p>}
        <div className="form-credencial-botoes">
          <button type="submit" className="btn-primary" disabled={salvando}>Registrar cancelamento</button>
        </div>
      </form>
    </Modal>
  );
}

export async function abrirFormularioChurn(clienteId: number, { aoSalvar, somenteSeAtivo = false }: OpcoesChurn = {}) {
  let dados: DadosChurn;
  try {
    dados = await api<DadosChurn>(`/api/clientes/${clienteId}/churn`);
    if (!dados.ok) throw new Error(dados.error || "Falha na operação.");
  } catch (e) {
    alert((e as Error).message);
    return;
  }
  if (dados.churn) {
    // Já cancelado: vindo da flag não faz nada; do resto, vai pra aba Churn.
    if (!somenteSeAtivo) irParaAbaChurn(dados.cliente.idcentral);
    return;
  }
  if (!podeOperar()) return;
  abrirAvulso((fechar) => <ModalRegistrarChurn dados={dados} aoSalvar={aoSalvar} aoFechar={fechar} />);
}
