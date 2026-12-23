// Aba Financeiro da Ficha (antes construirFichaFinanceiro no ficha.js): só
// agrupa o que já existe de dado financeiro do cliente (valor de contrato do
// cadastro e colunas da planilha de CS em dados_planilha). Não cria campo.

export type ClienteFinanceiro = {
  valor_contrato?: number | string | null;
  data_entrada?: string | null;
  dados_planilha?: Record<string, string | null | undefined> | null;
};
export type PropsFinanceiro = { implantacao: ClienteFinanceiro | null };

const valorUtil = (v: string | null | undefined) => (v && v !== "-" ? v : null);

export function textoValorContrato(valor: ClienteFinanceiro["valor_contrato"]) {
  const n = Number(valor) || 0;
  return n ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : null;
}

// Mês corrido desde a entrada (1 = mês da entrada). A data é lida no fuso
// local: "AAAA-MM-01" lido em UTC caía no mês anterior.
export function mesAtualBoletos(dataEntrada: string | null | undefined, hoje = new Date()) {
  const [ano, mes] = String(dataEntrada || "").slice(0, 10).split("-").map(Number);
  if (!ano || !mes) return null;
  return (hoje.getFullYear() - ano) * 12 + (hoje.getMonth() + 1 - mes) + 1;
}

// Boleto de cada um dos 12 primeiros meses. Aba Onboarding da planilha:
// colunas "43 - 1" … "54 - 12"; aba ongoing: "1" … "12".
export function boletosDoCliente(dp: Record<string, string | null | undefined>) {
  return Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    return valorUtil(dp[`${42 + n} - ${n}`] || dp[String(n)]) || "—";
  });
}

export function AbaFinanceiro({ implantacao }: PropsFinanceiro) {
  const dp = implantacao?.dados_planilha || {};
  const itens: [string, string | null][] = [
    ["Valor de contrato", implantacao ? textoValorContrato(implantacao.valor_contrato) : null],
    ["Último boleto", valorUtil(dp["6 - Ultimo boleto"])],
    ["Consumo", valorUtil(dp["57 - consumo"])],
    ["Delta uso x paga", valorUtil(dp["Delta Uso x paga"])],
  ];
  const mesAtual = mesAtualBoletos(implantacao?.data_entrada);
  return (
    <div>
      <div className="ficha-contatos-secao-titulo"><h3>Financeiro</h3></div>
      <div className="ficha-painel">
        <div className="info-grid">
          {itens.map(([rotulo, valor]) => (
            <div key={rotulo} className="info-item">
              <div className="info-item-label">{rotulo}</div>
              <div className="info-item-valor">{valor || "—"}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="ficha-painel">
        <div className="fin-boletos">
          <div className="fin-boletos-topo"><h3>Linha do tempo dos boletos</h3><span>1º ao 12º mês</span></div>
          <div className="fin-boletos-grid">
            {boletosDoCliente(dp).map((valor, i) => {
              const n = i + 1;
              const atual = n === mesAtual;
              return (
                <div key={n} className={`fin-boleto${atual ? " atual" : ""}`}>
                  <span className="fin-boleto-mes">{n}º mês</span>
                  <strong>{valor}</strong>
                  {atual && <span className="fin-boleto-tag">atual</span>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
