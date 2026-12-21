import type { MigracaoControle } from "./dados";

// Pontes entre as telas React de Migração e o JS antigo (static/js/migracao.js,
// que segue com o modal de configuração e a tela de veículos, usados também
// pela Ficha).

declare global {
  interface Window {
    // Engrenagem: modal de configuração (CS, plataforma, planilha, modelos de rastreador).
    abrirModalMigracao?: (c: MigracaoControle) => void;
    // Cliente sem IdCentral (sem Ficha): abre direto a tela de veículos.
    abrirVeiculosMigracao?: (c: MigracaoControle) => void;
    // O JS antigo chama depois de salvar a configuração ou criar a planilha.
    recarregarControleMigracao?: () => void;
  }
}

// irParaFicha(idcentral, aba) do navegacao.js: abre a Ficha direto na aba Migração.
export function abrirFichaNaMigracao(idcentral: string) {
  (window.irParaFicha as ((id: string, aba?: string) => void) | undefined)?.(idcentral, "migracao");
}
