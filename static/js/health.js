// Health Score (2026-12-08) — regras em health_sql.py.
//  1. Ficha > Visão Geral: card com o score do dia, cor por faixa e o "por que"
//     (fatores que descontaram; "sem dados" em cinza no final).
//  2. Configurações > Health Score (só admin): faixas, descontos, máximos,
//     cores e meta por fase.

// ---------------------------------------------------------------------------
// 1. Card da Visão Geral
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

function construirFichaHealthCard(estado) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-health";
  const topo = document.createElement("div");
  topo.className = "ficha-health-topo";
  const h = document.createElement("h3");
  h.textContent = "Health Score";
  topo.appendChild(h);
  card.appendChild(topo);
  const placeholder = (texto) => {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = texto;
    card.appendChild(p);
    return card;
  };
  if (estado === null) return placeholder("Calculando...");
  if (estado === "erro") return placeholder("Não foi possível calcular o Health Score agora.");

  const sub = document.createElement("span");
  sub.className = "ficha-health-fase";
  sub.textContent = estado.meta !== null && estado.meta !== undefined
    ? `${estado.fase_rotulo} · meta ${estado.meta} pts` : estado.fase_rotulo;
  topo.appendChild(sub);

  const linha = document.createElement("div");
  linha.className = "ficha-health-linha";
  const score = document.createElement("span");
  score.className = `ficha-health-score ${estado.cor}`;
  score.textContent = estado.score;
  const de = document.createElement("span");
  de.className = "ficha-health-de";
  de.textContent = "/ 100 pts";
  linha.append(score, de);
  card.appendChild(linha);

  // "Por que": só o que descontou, do maior desconto para o menor.
  const descontos = estado.fatores.filter((f) => !f.sem_dados && f.desconto > 0)
    .sort((a, b) => b.desconto - a.desconto);
  const porque = document.createElement("p");
  porque.className = "ficha-health-porque";
  if (descontos.length) {
    descontos.forEach((f, i) => {
      if (i) porque.append(" · ");
      const item = document.createElement("span");
      const pts = document.createElement("strong");
      pts.textContent = `−${f.desconto}`;
      item.append(pts, ` ${f.texto}`);
      porque.appendChild(item);
    });
  } else {
    porque.textContent = "Nenhum fator descontou pontos.";
  }
  card.appendChild(porque);

  const semDados = estado.fatores.filter((f) => f.sem_dados);
  if (semDados.length) {
    const p = document.createElement("p");
    p.className = "ficha-health-sem-dados";
    p.textContent = `Sem dados: ${semDados.map((f) => f.texto.replace(/^[^:]+:\s*/, `${f.nome} (`) + ")").join(" · ")}`;
    card.appendChild(p);
  }
  return card;
}

// ---------------------------------------------------------------------------
// 2. Configurações > Health Score (só admin)
// ---------------------------------------------------------------------------
// [titulo, [[chave, rotulo, ajuda, obrigatorio], ...]]
const HEALTH_CONFIG_GRUPOS = [
  ["Perda de URs (queda do total da base em 30 dias)", [
    ["urs_queda_faixa1", "Faixa 1 a partir de (%)", "Padrão 5.", true],
    ["urs_queda_desconto1", "Desconto da faixa 1 (pts)", "Padrão 10.", true],
    ["urs_queda_faixa2", "Faixa 2 acima de (%)", "Padrão 10.", true],
    ["urs_queda_desconto2", "Desconto da faixa 2 (pts)", "Padrão 20.", true],
  ]],
  ["URs desatualizadas (% da última medição)", [
    ["urs_desat_faixa1", "Faixa 1 a partir de (%)", "Padrão 20.", true],
    ["urs_desat_desconto1", "Desconto da faixa 1 (pts)", "Padrão 10.", true],
    ["urs_desat_faixa2", "Faixa 2 acima de (%)", "Padrão 40.", true],
    ["urs_desat_desconto2", "Desconto da faixa 2 (pts)", "Padrão 20.", true],
  ]],
  ["Consumo x mínimo (URs × valor unitário ÷ valor mínimo)", [
    ["consumo_faixa1", "Faixa 1 abaixo de (%)", "Padrão 100.", true],
    ["consumo_desconto1", "Desconto da faixa 1 (pts)", "Padrão 10.", true],
    ["consumo_faixa2", "Faixa 2 abaixo de (%)", "Padrão 70.", true],
    ["consumo_desconto2", "Desconto da faixa 2 (pts)", "Padrão 20.", true],
  ]],
  ["Chamados abertos no suporte", [
    ["chamados_desconto", "Desconto por chamado (pts)", "Padrão 3.", true],
    ["chamados_maximo", "Máximo (pts)", "Padrão 15.", true],
  ]],
  ["Flags abertas nos últimos 12 meses", [
    ["flags_desconto", "Desconto por flag (pts)", "Padrão 5.", true],
    ["flags_maximo", "Máximo (pts)", "Padrão 15.", true],
  ]],
  ["Marcos atrasados", [
    ["marcos_desconto", "Desconto por marco (pts)", "Padrão 10.", true],
    ["marcos_maximo", "Máximo (pts)", "Padrão 20.", true],
  ]],
  ["Cores do score na Ficha", [
    ["cor_verde_min", "Verde a partir de (pts)", "Padrão 80.", true],
    ["cor_ambar_min", "Âmbar a partir de (pts)", "Padrão 60. Abaixo disso, vermelho.", true],
  ]],
  ["Meta por fase (linha tracejada do gráfico)", [
    ["meta_implantacao", "Implantação (pts)", "Vazio = sem meta.", false],
    ["meta_onboarding", "Onboarding (pts)", "Vazio = sem meta.", false],
    ["meta_ongoing", "Ongoing (pts)", "Vazio = sem meta.", false],
  ]],
];

async function carregarConfigHealth() {
  const form = el("config-health-form");
  if (!form) return;
  const status = el("config-health-status");
  status.textContent = "Carregando…";
  try {
    const data = await parseJsonResponse(await fetch("/api/health/config"));
    if (!data.ok) throw new Error(data.error || "Falha ao carregar.");
    form.innerHTML = "";
    HEALTH_CONFIG_GRUPOS.forEach(([titulo, campos]) => {
      const grupo = document.createElement("fieldset");
      grupo.className = "config-health-grupo";
      const legenda = document.createElement("legend");
      legenda.textContent = titulo;
      grupo.appendChild(legenda);
      const grade = document.createElement("div");
      grade.className = "config-contatos-form";
      campos.forEach(([chave, rotulo, ajuda, obrigatorio]) => {
        const campo = document.createElement("label");
        campo.className = "config-contatos-campo";
        campo.innerHTML = '<span class="config-contatos-rotulo"></span><input type="number" min="0" step="any"><small></small>';
        campo.querySelector("span").textContent = rotulo;
        const input = campo.querySelector("input");
        input.name = chave;
        input.required = obrigatorio;
        input.max = chave.includes("faixa") ? "1000" : "100";
        input.value = data.config[chave] ?? "";
        campo.querySelector("small").textContent = ajuda;
        grade.appendChild(campo);
      });
      grupo.appendChild(grade);
      form.appendChild(grupo);
    });
    status.textContent = "";
  } catch (err) {
    status.textContent = err.message;
  }
}

async function salvarConfigHealth() {
  const form = el("config-health-form");
  const status = el("config-health-status");
  const corpo = {};
  form.querySelectorAll("input").forEach((i) => { corpo[i.name] = i.value; });
  status.textContent = "Salvando…";
  try {
    const data = await parseJsonResponse(await fetch("/api/health/config", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    }));
    if (!data.ok) throw new Error(data.error || "Falha ao salvar.");
    status.textContent = "Salvo.";
    form.querySelectorAll("input").forEach((i) => { i.value = data.config[i.name] ?? ""; });
  } catch (err) {
    status.textContent = err.message;
  }
}

if (el("config-health-salvar")) el("config-health-salvar").addEventListener("click", salvarConfigHealth);
