// Pontes entre as telas React de Migração e o JS antigo (navegacao.js).

declare global {
  interface Window {
    // O JS antigo chama depois de salvar a configuração ou criar a planilha.
    recarregarControleMigracao?: () => void;
  }
}

// irParaFicha(idcentral, aba) do navegacao.js: abre a Ficha direto na aba Migração.
export function abrirFichaNaMigracao(idcentral: string) {
  (window.irParaFicha as ((id: string, aba?: string) => void) | undefined)?.(idcentral, "migracao");
}
