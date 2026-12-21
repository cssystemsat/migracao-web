import { useEffect, useState } from "react";

// Sessão avulsa da SSX da Área de Importação e Consulta. O estado continua no
// `estado` do static/js/nucleo.js porque a navegação (navegacao.js,
// limparAuthSeSaiuDaTela) encerra essa sessão ao sair da sub-tela e o início
// do app (inicio.js → atualizarStatus) lê o /api/status. As duas pontes abaixo
// ficam no nucleo.js; cada mudança dispara o evento "ssx-auth".

export type SessaoSsx = { autenticado: boolean; idcentral: string | null };

declare global {
  interface Window {
    aplicarEstadoAuth?: (autenticado: boolean, idcentral?: string | null) => void;
    lerEstadoAuth?: () => SessaoSsx;
  }
}

export const lerSessaoSsx = (): SessaoSsx => window.lerEstadoAuth?.() ?? { autenticado: false, idcentral: null };

export function aplicarSessaoSsx(autenticado: boolean, idcentral: string | null = null) {
  window.aplicarEstadoAuth?.(autenticado, idcentral);
}

export function useSessaoSsx(): SessaoSsx {
  const [sessao, setSessao] = useState(lerSessaoSsx);
  useEffect(() => {
    const atualizar = () => setSessao(lerSessaoSsx());
    window.addEventListener("ssx-auth", atualizar);
    atualizar();
    return () => window.removeEventListener("ssx-auth", atualizar);
  }, []);
  return sessao;
}
