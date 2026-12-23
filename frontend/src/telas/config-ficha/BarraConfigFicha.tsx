// Barra lateral da engrenagem da Ficha (Implantação / Migração / Credenciais
// SSX), igual nos três modais de configuração. Quem troca de painel é o JS
// antigo (mostrarConfigFichaAba, ficha.js), dono do contexto da engrenagem.
// Mesmas classes de antes (.modal-sidebar-config, static/css/base.css): o
// modal precisa da classe .tem-sidebar-config para a grade de duas colunas.

export type AbaConfigFicha = "implantacao" | "migracao" | "credenciais";
// Itens visíveis: Implantação só pra cliente com implantação; Migração só
// com uma migração; Credenciais SSX sempre (todo cliente tem IdCentral).
export type LateralConfigFicha = { temImplantacao: boolean; temMigracao: boolean };

export const CLASSE_COM_BARRA = "tem-sidebar-config";

export function BarraConfigFicha({ ativa, lateral, trocar }: {
  ativa: AbaConfigFicha; lateral: LateralConfigFicha; trocar: (aba: AbaConfigFicha) => void;
}) {
  const item = (aba: AbaConfigFicha, rotulo: string) => (
    <button type="button" className={`modal-sidebar-config-item${aba === ativa ? " ativo" : ""}`}
      aria-current={aba === ativa ? "page" : undefined}
      onClick={() => { if (aba !== ativa) trocar(aba); }}>{rotulo}</button>
  );
  return (
    <div className="modal-sidebar-config">
      {lateral.temImplantacao && item("implantacao", "Implantação")}
      {lateral.temMigracao && item("migracao", "Migração")}
      {item("credenciais", "Credenciais SSX")}
    </div>
  );
}
