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

// 2. Configurações > Health Score: React desde 2026-12-17
//    (frontend/src/telas/configuracoes/ConfigHealth.tsx).
