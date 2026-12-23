// Health Score (2026-12-08) — regras em health_sql.py.
//  1. Ficha > Visão Geral: carrega o score do dia do cliente. O card (cor por
//     faixa e o "por que") é React (frontend/src/telas/visao-geral/).
//  2. Configurações > Health Score (só admin): faixas, descontos, máximos,
//     cores e meta por fase.

// ---------------------------------------------------------------------------
// 1. Dados do card da Visão Geral
// ---------------------------------------------------------------------------
// Mesmo padrão de carregarUrsFicha: null = carregando, "erro" = falhou.
let fichaHealthAtual = null;
let fichaHealthClienteId = null;
let fichaHealthRecarga = 0;

async function carregarHealthFicha(clienteId) {
  fichaHealthAtual = null;
  fichaHealthClienteId = clienteId;
  try {
    const data = await parseJsonResponse(await fetch(`/api/clientes/${clienteId}/health`));
    if (fichaHealthClienteId !== clienteId) return;
    fichaHealthAtual = data.ok ? data : "erro";
  } catch (err) {
    if (fichaHealthClienteId !== clienteId) return;
    fichaHealthAtual = "erro";
  }
  if (fichaHealthClienteId !== clienteId) return;
  // O GET acima grava o registro de hoje: o gráfico de evolução busca de novo
  // para incluir o ponto do dia (a Visão Geral em React lê fichaHealthRecarga).
  if (fichaHealthAtual !== "erro") fichaHealthRecarga += 1;
  atualizarFichaAposSegundoPlano("health", []);
  if (fichaHealthAtual !== "erro") {
    const container = el("ficha-evolucao");
    if (container && fichaAbaAtual === "geral") montarFichaEvolucao(container, clienteId);
  }
}

// Os chamados chegam em paralelo (carregarChamadosFicha) e a contagem nova
// pode mudar o score: se mudou, recarrega o card e o gráfico de evolução.
function aoChegaremChamadosHealth(clienteId, qtdAbertos) {
  if (fichaHealthClienteId !== clienteId || !fichaHealthAtual || fichaHealthAtual === "erro") return;
  const fator = (fichaHealthAtual.fatores || []).find((f) => f.chave === "chamados");
  const contados = fator && !fator.sem_dados ? parseInt(fator.valor, 10) : null;
  if (contados === qtdAbertos) return;
  carregarHealthFicha(clienteId);
}

// 2. Configurações > Health Score: React desde 2026-12-17
//    (frontend/src/telas/configuracoes/ConfigHealth.tsx).
