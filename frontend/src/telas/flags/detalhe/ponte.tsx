import { abrirAvulso } from "../../../ilhas";
import { flagApi } from "../api";
import { ModalFlag } from "./ModalFlag";
import type { FlagDetalhe } from "./tipos";

// abrirOcorrenciaFlag(flagId, { aoMudar }) (acoesApp.ts) — mesma assinatura da
// função antiga do static/js/crm.js. Chamado pelo quadro de Flags, pela
// Ficha (Histórico, aba Churn), pelo Meu painel e pelo sininho
// (usuarios.js). Busca a flag antes de abrir (erro → alert, como antes);
// `aoMudar(flag)` avisa quem abriu a cada mudança, pra recarregar a tela.
let fecharAberto: (() => void) | null = null;

export async function abrirOcorrenciaFlag(flagId: number, { aoMudar }: { aoMudar?: (flag: FlagDetalhe) => void } = {}) {
  let flag: FlagDetalhe;
  try {
    flag = (await flagApi(`/api/flags/${flagId}`)).flag!;
  } catch (e) {
    alert((e as Error).message);
    return;
  }
  fecharAberto?.();
  const fechar = abrirAvulso((fecharRaiz) => (
    <ModalFlag key={flag.id} inicial={flag} aoMudar={aoMudar} aoFechar={() => {
      if (fecharAberto === fechar) fecharAberto = null;
      fecharRaiz();
    }} />
  ), "flag-modal-raiz");
  fecharAberto = fechar;
}
