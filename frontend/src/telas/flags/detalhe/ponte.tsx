import { desmontarIlha, montarIlha } from "../../../ilhas";
import { flagApi, ModalFlag } from "./ModalFlag";
import type { FlagDetalhe } from "./tipos";

// window.abrirOcorrenciaFlag(flagId, { aoMudar }) — mesma assinatura da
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
  const host = document.createElement("div");
  host.className = "flag-modal-raiz";
  document.body.appendChild(host);
  const fechar = () => {
    if (fecharAberto === fechar) fecharAberto = null;
    desmontarIlha(host);
    host.remove();
  };
  fecharAberto = fechar;
  montarIlha(host, <ModalFlag key={flag.id} inicial={flag} aoMudar={aoMudar} aoFechar={fechar} />);
}
