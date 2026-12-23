// URs por cliente (ver urs_sql.py):
//  1. Configurações > Integrações: importar a planilha de URs e vincular
//     bases SSX sem cliente a um cliente EXISTENTE (nunca cria cliente).
//  2. Ficha > Visão Geral: carrega a última medição e o crescimento (base x
//     real) do cliente. O card é React (frontend/src/telas/visao-geral/).

// ---------------------------------------------------------------------------
// 1. Configurações > Integrações
// ---------------------------------------------------------------------------
// A importação e o vínculo de bases viraram React em 2026-12-17
// (frontend/src/telas/configuracoes/integracoes/).

// ---------------------------------------------------------------------------
// 2. Ficha > Visão Geral: dados do card (null = carregando, "erro" = falhou)
// ---------------------------------------------------------------------------
let fichaUrsAtual = null;
let fichaUrsCrescimento = null;
let fichaUrsClienteId = null;
let fichaUrsPeriodo = 30;

async function carregarUrsFicha(clienteId) {
  fichaUrsAtual = null;
  fichaUrsCrescimento = null;
  fichaUrsClienteId = clienteId;
  try {
    const [rUlt, rCresc] = await Promise.all([
      fetch(`/api/clientes/${clienteId}/urs`).then(parseJsonResponse),
      fetch(`/api/clientes/${clienteId}/urs/crescimento?dias=${fichaUrsPeriodo}`).then(parseJsonResponse),
    ]);
    if (fichaUrsClienteId !== clienteId) return;
    fichaUrsAtual = rUlt.ok ? rUlt : "erro";
    fichaUrsCrescimento = rCresc.ok ? rCresc.crescimento : "erro";
  } catch (err) {
    if (fichaUrsClienteId !== clienteId) return;
    fichaUrsAtual = "erro";
  }
  if (fichaUrsClienteId === clienteId) atualizarFichaAposSegundoPlano("urs", []);
}

async function trocarPeriodoUrsFicha(dias) {
  const clienteId = fichaUrsClienteId;
  fichaUrsPeriodo = dias;
  fichaUrsCrescimento = null;
  atualizarFichaAposSegundoPlano("urs", []);
  atualizarPeriodoEvolucaoFicha(clienteId, dias);
  try {
    const r = await parseJsonResponse(await fetch(`/api/clientes/${clienteId}/urs/crescimento?dias=${dias}`));
    if (fichaUrsClienteId !== clienteId || fichaUrsPeriodo !== dias) return;
    fichaUrsCrescimento = r.ok ? r.crescimento : "erro";
  } catch (err) {
    if (fichaUrsClienteId !== clienteId) return;
    fichaUrsCrescimento = "erro";
  }
  atualizarFichaAposSegundoPlano("urs", []);
}
