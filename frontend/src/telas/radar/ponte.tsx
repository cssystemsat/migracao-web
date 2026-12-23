import { useEffect, useState } from "react";
import { desmontarIlha, montarIlha } from "../../ilhas";
import { EstadoCard } from "../../componentes/Card";
import { Modal } from "../../componentes/Modal";
import { carregarRadar } from "./dados";
import { ModalOcorrenciasRadar } from "./ModalOcorrencias";
import type { DadosRadar } from "./tipos";

// abrirOcorrenciaRadar(clienteId, ocorrenciaId, aoMudar?) (acoesApp.ts) — chamado
// pelo Histórico → Detalhado (static/js/ficha-historico.js, "Ver e
// comentar"). Abre o modal só dessa ocorrência; `aoMudar` avisa o JS antigo
// quando uma atualização foi registrada, pra ele recarregar a lista.
function OcorrenciaAvulsa({ clienteId, ocorrenciaId, aoMudar, aoFechar }: {
  clienteId: number; ocorrenciaId: string; aoMudar?: () => void; aoFechar: () => void;
}) {
  const [dados, setDados] = useState<DadosRadar | null | "erro">(null);
  useEffect(() => {
    carregarRadar(clienteId).then(setDados).catch(() => setDados("erro"));
  }, [clienteId]);
  if (dados === null || dados === "erro") {
    return (
      <Modal titulo="Ocorrência do Radar" aoFechar={aoFechar} className="radar-modal">
        {dados === null ? <EstadoCard tipo="carregando" />
          : <EstadoCard tipo="erro" texto="Não foi possível carregar a ocorrência do Radar." />}
      </Modal>
    );
  }
  return (
    <ModalOcorrenciasRadar clienteId={clienteId} dados={dados} somenteId={ocorrenciaId} aoFechar={aoFechar}
      aoMudar={(novos) => { setDados(novos); aoMudar?.(); }} />
  );
}

export function abrirOcorrenciaRadar(clienteId: number, ocorrenciaId: string, aoMudar?: () => void) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const fechar = () => {
    desmontarIlha(host);
    host.remove();
  };
  montarIlha(host, <OcorrenciaAvulsa clienteId={clienteId} ocorrenciaId={ocorrenciaId} aoMudar={aoMudar} aoFechar={fechar} />);
}
