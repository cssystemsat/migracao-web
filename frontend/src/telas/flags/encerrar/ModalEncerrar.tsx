import { useState, type FormEvent } from "react";
import { abrirAvulso } from "../../../ilhas";
import { Modal } from "../../../componentes/Modal";
import { abrirFormularioChurn } from "../../churn/ModalRegistrarChurn";
import { NIVEL_ROTULO, type FlagPonte } from "../dados";
import { flagApi } from "../api";
import type { FlagDetalhe } from "../detalhe/tipos";

// Encerrar flag em React (2026-12-16) — caminho único: quadro (soltar em
// Resolvida), detalhe da flag e Ficha (Histórico). window.abrirEncerrarFlag
// (flag, aoEncerrar) tem a mesma assinatura da função antiga do crm.js.
// "Virou churn" só fica na flag; em seguida abre o registro do cancelamento
// do cliente (dá pra fechar sem registrar; cliente já cancelado: não abre).

declare global {
  interface Window {
    aposChurnVindoDaFlag?: (clienteId: number) => void;
  }
}

const DESFECHOS = [
  { valor: "resolvida", rotulo: "Resolvida" },
  { valor: "virou_churn", rotulo: "Virou churn" },
  { valor: "cancelada", rotulo: "Cancelada (aberta por engano / não se aplica)" },
];

export function ModalEncerrar({ flag: f, aoEncerrar, aoFechar }: {
  flag: FlagPonte; aoEncerrar?: (flag: FlagDetalhe) => void; aoFechar: () => void;
}) {
  const [desfecho, setDesfecho] = useState("resolvida");
  const [resolucao, setResolucao] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function encerrar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro("");
    try {
      const { flag } = await flagApi(`/api/flags/${f.id}/encerrar`, "POST", { desfecho, resolucao });
      aoFechar();
      aoEncerrar?.(flag!);
      const clienteId = flag!.cliente_id;
      if (desfecho === "virou_churn" && clienteId) {
        void abrirFormularioChurn(clienteId, { aoSalvar: () => window.aposChurnVindoDaFlag?.(clienteId), somenteSeAtivo: true });
      }
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  }

  return (
    <Modal titulo="Encerrar flag" aoFechar={aoFechar} className="modal-usuario">
      <form className="flag-form" onSubmit={encerrar}>
        <p className="flag-encerrar-cliente">
          {`${f.cliente ? f.cliente.nome : ""} · ${NIVEL_ROTULO[f.nivel] || f.nivel} Flag · ${f.data_aproximada ? "~" : ""}${f.dias_em_flag}d em flag`}
        </p>
        <fieldset className="flag-desfechos">
          <legend>Desfecho</legend>
          {DESFECHOS.map((d) => (
            <label key={d.valor}>
              <input type="radio" name="flag-desfecho" value={d.valor} checked={desfecho === d.valor}
                onChange={() => setDesfecho(d.valor)} /> {d.rotulo}
            </label>
          ))}
        </fieldset>
        <label className="flags-campo"><span>Resolução</span>
          <textarea rows={4} maxLength={4000} placeholder="Como a flag foi resolvida / o que aconteceu..." data-autofoco
            value={resolucao} onChange={(e) => setResolucao(e.target.value)} /></label>
        {erro && <p className="feed-erro" role="alert">{erro}</p>}
        <div className="form-credencial-botoes">
          <button type="submit" className="btn-primary" disabled={enviando}>Encerrar flag</button>
        </div>
      </form>
    </Modal>
  );
}

export function abrirEncerrarFlag(flag: FlagPonte, aoEncerrar?: (flag: FlagDetalhe) => void) {
  abrirAvulso((fechar) => <ModalEncerrar flag={flag} aoEncerrar={aoEncerrar} aoFechar={fechar} />);
}
