// Listas fixas do cadastro do cliente (antes só nos <select> do
// templates/modais/implantacao-cliente.html). Usadas pelo modal de cadastro
// e pela ficha cadastral (aba Informações da Ficha).

export type OpcaoCadastro = { value: string; label: string };

const lista = (valores: string[]): OpcaoCadastro[] => valores.map((v) => ({ value: v, label: v }));

export const MOMENTOS_CLIENTE = lista([
  "Starter", "Capacitação", "Consultorias", "Maturação", "Operando", "Sumido", "Ir para o Ongoing",
  "Protestado", "Cancelado", "Implantado", "Travado por Infraestrutura", "Possível Cancelamento",
]);

export const PERSONAS_CLIENTE = lista([
  "Associação", "Central de alarme", "Cliente final", "Empreendedor", "Central de rastreamento",
  "Lobo solitário", "Provedor de internet",
]);

// Fases de vida que o modal oferece (CRM_ESTAGIO_LABELS do nucleo.js).
export const FASES_CLIENTE: OpcaoCadastro[] = [
  { value: "onboarding", label: "Onboarding" },
  { value: "ongoing", label: "Ongoing" },
];
