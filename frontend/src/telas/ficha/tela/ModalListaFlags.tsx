import { Modal } from "../../../componentes/Modal";
import { Tag } from "../../../componentes/Tag";
import { tagDaFlag } from "../../../statusTag";
import { abrirAvulso } from "../../../ilhas";
import { dataBR, DESFECHO_ROTULO } from "../../flags/dados";
import { rotuloStatusFlag, type FlagFicha } from "../historicoDados";
import { flagDiasTexto } from "../dadosFicha";

// Flags do cliente (várias ocorrências): lista primeiro, depois o detalhe.
// Antes era o overlay #overlay-flag-lista (abrirListaFlagsFicha do ficha.js).

export function periodoFlag(f: FlagFicha) {
  const aprox = f.data_aproximada ? "~" : "";
  return f.aberta
    ? `Aberta desde ${aprox}${dataBR(f.aberta_em || null)} · ${flagDiasTexto(f)}`
    : `${aprox}${dataBR(f.aberta_em || null)} → ${dataBR(f.encerrada_em || null)} · ${flagDiasTexto(f)}`;
}

export function estadoFlag(f: FlagFicha) {
  return f.aberta ? rotuloStatusFlag(f.status) : (DESFECHO_ROTULO[f.desfecho || ""] || f.desfecho || "");
}

export function ModalListaFlags({ cliente, flags, aoEscolher, aoFechar }: {
  cliente: string;
  flags: FlagFicha[];
  aoEscolher: (f: FlagFicha) => void;
  aoFechar: () => void;
}) {
  return (
    <Modal titulo={`Flags · ${cliente}`} aoFechar={aoFechar} estreito>
      <ul className="flag-lista">
        {flags.map((f) => (
          <li key={f.id}>
            <button type="button" className="flag-lista-item" onClick={() => { aoFechar(); aoEscolher(f); }}>
              <Tag {...tagDaFlag(f.nivel)} />
              <span className="flag-lista-info">
                <strong>{f.problema}</strong>
                <small>{`${periodoFlag(f)} · ${estadoFlag(f)}`}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

// Uma ocorrência só vai direto para o detalhe.
export function abrirListaFlags(cliente: { cliente?: string | null; flags?: FlagFicha[] }, aoEscolher: (f: FlagFicha) => void) {
  const flags = cliente.flags || [];
  if (flags.length === 1) { aoEscolher(flags[0]); return; }
  abrirAvulso((fechar) => (
    <ModalListaFlags cliente={cliente.cliente || ""} flags={flags} aoEscolher={aoEscolher} aoFechar={fechar} />
  ));
}
