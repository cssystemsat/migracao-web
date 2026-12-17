import { FormularioNumerico, type CampoNumerico } from "./FormularioNumerico";

// Configurações → Contatos ativos: prazos, metas e pesos da urgência
// (GET/PUT /api/contatos/config).
const c = (chave: string, rotulo: string, ajuda: string, obrigatorio: boolean): CampoNumerico =>
  ({ chave, rotulo, ajuda, obrigatorio, max: chave.startsWith("meta_") || chave.startsWith("peso_") ? 100 : undefined });

export const CAMPOS_CONTATOS: CampoNumerico[] = [
  c("prazo_padrao_dias", "Prazo padrão (dias)", "Usado quando a fase não tem prazo próprio.", true),
  c("prazo_implantacao_dias", "Prazo — Implantação (dias)", "Vazio = usa o padrão.", false),
  c("prazo_onboarding_dias", "Prazo — Onboarding (dias)", "Vazio = usa o padrão.", false),
  c("prazo_ongoing_dias", "Prazo — Ongoing (dias)", "Vazio = usa o padrão.", false),
  c("meta_em_dia", "Meta de clientes em dia (%)", "", true),
  c("meta_cobertura_semanal", "Meta de cobertura semanal (%)", "", true),
  c("meta_cobertura_mensal", "Meta de cobertura mensal (%)", "", true),
  c("peso_tempo", "Urgência — peso do tempo sem contato", "0 a 100.", true),
  c("peso_queda_urs", "Urgência — peso da queda de URs", "0 a 100. Cliente sem medição não conta este fator.", true),
  c("peso_flag", "Urgência — peso da flag aberta", "0 a 100.", true),
  c("peso_health_score", "Urgência — peso do health score", "Ainda sem fonte de dados: deixe 0.", true),
];

export function ConfigContatos() {
  return (
    <div className="ficha-painel">
      <h3>Contatos ativos</h3>
      <p className="placeholder">Prazo em dias sem contato antes de o cliente ficar atrasado, e metas da Supervisão. Prazo da fase vazio usa o prazo padrão. Os pesos definem a nota de urgência (0–100) da fila de contatos.</p>
      <FormularioNumerico url="/api/contatos/config" grupos={[{ campos: CAMPOS_CONTATOS }]} />
    </div>
  );
}
