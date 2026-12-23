// Botão ⇄ que liga/desliga o modo "Transferir responsável" (checkbox por
// linha) nas listas CRM → Clientes e Clientes em Ongoing. Só para admin.
export function BotaoModoTransferir({ ativo, aoAlternar }: { ativo: boolean; aoAlternar: () => void }) {
  return (
    <button type="button" className={`btn-icone crm-clientes-transferir-modo${ativo ? " ativo" : ""}`}
      title="Transferir responsável" aria-label="Transferir responsável" aria-pressed={ativo}
      onClick={aoAlternar}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 4 3 8l4 4" /><path d="M3 8h14" /><path d="m17 20 4-4-4-4" /><path d="M21 16H7" />
      </svg>
    </button>
  );
}
