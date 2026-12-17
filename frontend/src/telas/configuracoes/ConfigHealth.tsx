import { FormularioNumerico, type CampoNumerico, type GrupoNumerico } from "./FormularioNumerico";

// Configurações → Health Score: faixas, descontos, máximos, cores e meta por
// fase (GET/PUT /api/health/config; regras em health_sql.py).
const c = (chave: string, rotulo: string, ajuda: string, obrigatorio = true): CampoNumerico =>
  ({ chave, rotulo, ajuda, obrigatorio, max: chave.includes("faixa") ? 1000 : 100 });

export const GRUPOS_HEALTH: GrupoNumerico[] = [
  { titulo: "Perda de URs (queda do total da base em 30 dias)", campos: [
    c("urs_queda_faixa1", "Faixa 1 a partir de (%)", "Padrão 5."),
    c("urs_queda_desconto1", "Desconto da faixa 1 (pts)", "Padrão 10."),
    c("urs_queda_faixa2", "Faixa 2 acima de (%)", "Padrão 10."),
    c("urs_queda_desconto2", "Desconto da faixa 2 (pts)", "Padrão 20."),
  ] },
  { titulo: "URs desatualizadas (% da última medição)", campos: [
    c("urs_desat_faixa1", "Faixa 1 a partir de (%)", "Padrão 20."),
    c("urs_desat_desconto1", "Desconto da faixa 1 (pts)", "Padrão 10."),
    c("urs_desat_faixa2", "Faixa 2 acima de (%)", "Padrão 40."),
    c("urs_desat_desconto2", "Desconto da faixa 2 (pts)", "Padrão 20."),
  ] },
  { titulo: "Consumo x mínimo (URs × valor unitário ÷ valor mínimo)", campos: [
    c("consumo_faixa1", "Faixa 1 abaixo de (%)", "Padrão 100."),
    c("consumo_desconto1", "Desconto da faixa 1 (pts)", "Padrão 10."),
    c("consumo_faixa2", "Faixa 2 abaixo de (%)", "Padrão 70."),
    c("consumo_desconto2", "Desconto da faixa 2 (pts)", "Padrão 20."),
  ] },
  { titulo: "Chamados abertos no suporte", campos: [
    c("chamados_desconto", "Desconto por chamado (pts)", "Padrão 3."),
    c("chamados_maximo", "Máximo (pts)", "Padrão 15."),
  ] },
  { titulo: "Flags abertas nos últimos 12 meses", campos: [
    c("flags_desconto", "Desconto por flag (pts)", "Padrão 5."),
    c("flags_maximo", "Máximo (pts)", "Padrão 15."),
  ] },
  { titulo: "Marcos atrasados", campos: [
    c("marcos_desconto", "Desconto por marco (pts)", "Padrão 10."),
    c("marcos_maximo", "Máximo (pts)", "Padrão 20."),
  ] },
  { titulo: "Cores do score na Ficha", campos: [
    c("cor_verde_min", "Verde a partir de (pts)", "Padrão 80."),
    c("cor_ambar_min", "Âmbar a partir de (pts)", "Padrão 60. Abaixo disso, vermelho."),
  ] },
  { titulo: "Meta por fase (linha tracejada do gráfico)", campos: [
    c("meta_implantacao", "Implantação (pts)", "Vazio = sem meta.", false),
    c("meta_onboarding", "Onboarding (pts)", "Vazio = sem meta.", false),
    c("meta_ongoing", "Ongoing (pts)", "Vazio = sem meta.", false),
  ] },
];

export function ConfigHealth() {
  return (
    <div className="ficha-painel">
      <h3>Health Score</h3>
      <p className="placeholder">O score começa em 100 e cada fator desconta pontos (mínimo 0). Fator sem dado não desconta e aparece como "sem dados" na Ficha. Faixas em %; descontos e máximos em pontos.</p>
      <FormularioNumerico url="/api/health/config" grupos={GRUPOS_HEALTH} passo="any" />
    </div>
  );
}
