// --- DASHBOARD ---
const STATUS_COR = {
  Aguardando: "var(--azul)",
  Enviado: "var(--amarelo)",
  Migrado: "var(--verde)",
  Enviar: "var(--vermelho)",
  Cancelado: "var(--cinza-500)",
};
const STATUS_ORDEM = ["Aguardando", "Enviado", "Migrado", "Enviar", "Cancelado"];

// Cores fixas por marco de Implantação, só pra visualização agregada no
// Dashboard (funil) — evita usar vermelho aqui, que já tem significado de
// "problema" (Atrasado/Red Flag) em outro lugar da tela.
const MARCO_COR = {
  "marco-1": "var(--azul)",
  "marco-2": "var(--turquesa)",
  "marco-3": "var(--violeta)",
  "marco-4": "var(--amarelo)",
  "marco-5": "var(--amarelo-escuro)",
  concluido: "var(--verde)",
};

// Monta a barra segmentada + legenda (reaproveitado por "Veículos por status"
// e pelo "Funil de Implantação" no Dashboard novo) — mesmo componente visual
// de renderDashboard() abaixo, só generalizado pra qualquer distribuição
// categórica com cor fixa por chave. `labels` é opcional: mapa chave->texto
// de exibição, cai pra própria chave quando ausente.
function construirBarraDistribuicao(ordem, cores, contagens, total, labels) {
  const wrap = document.createElement("div");
  const bar = document.createElement("div");
  bar.className = "status-bar";
  const legenda = document.createElement("div");
  legenda.className = "status-legenda";

  ordem.forEach((chave) => {
    const qtd = contagens[chave] || 0;
    const pct = total ? (qtd / total) * 100 : 0;
    const texto = (labels && labels[chave]) || chave;

    if (qtd > 0) {
      const seg = document.createElement("div");
      seg.className = "status-bar-seg";
      seg.style.width = `${pct}%`;
      seg.style.background = cores[chave];
      seg.title = `${texto}: ${qtd} (${pct.toFixed(1)}%)`;
      bar.appendChild(seg);
    }

    const item = document.createElement("div");
    item.className = "status-legenda-item";
    const dot = document.createElement("span");
    dot.className = "status-legenda-dot";
    dot.style.background = cores[chave];
    const nomeSpan = document.createElement("span");
    nomeSpan.textContent = texto;
    const valor = document.createElement("span");
    valor.className = "status-legenda-valor";
    valor.textContent = `${qtd} (${pct.toFixed(1)}%)`;
    item.appendChild(dot);
    item.appendChild(nomeSpan);
    item.appendChild(valor);
    legenda.appendChild(item);
  });

  wrap.appendChild(bar);
  wrap.appendChild(legenda);
  return wrap;
}

// "Ver indicadores" saiu do menu de Ferramentas Auxiliares (vai ser integrado
// na área de Dashboard no futuro) — carregarDashboard() fica sem chamador por
// enquanto, pronta pra ser reaproveitada nessa integração.
async function carregarDashboard() {
  mostrarPlaceholder("Carregando indicadores...");
  try {
    const r = await fetch("/api/dashboard");
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao carregar indicadores.");
    renderDashboard(data);
  } catch (err) {
    mostrarErro(String(err));
  }
}

function renderDashboard(data) {
  const wrapper = document.createElement("div");
  wrapper.className = "dashboard-wrapper";

  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.total_clientes, label: "Clientes em migração" },
    { valor: data.total_veiculos, label: "Veículos cadastrados" },
  ].forEach(({ valor, label }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    tiles.appendChild(tile);
  });
  wrapper.appendChild(tiles);

  const secaoStatus = document.createElement("div");
  secaoStatus.className = "dashboard-secao";
  const titulo = document.createElement("h3");
  titulo.textContent = "Veículos por status";
  secaoStatus.appendChild(titulo);

  const total = data.total_veiculos || 0;
  const bar = document.createElement("div");
  bar.className = "status-bar";
  const legenda = document.createElement("div");
  legenda.className = "status-legenda";

  STATUS_ORDEM.forEach((status) => {
    const qtd = data.por_status[status] || 0;
    const pct = total ? (qtd / total) * 100 : 0;

    if (qtd > 0) {
      const seg = document.createElement("div");
      seg.className = "status-bar-seg";
      seg.style.width = `${pct}%`;
      seg.style.background = STATUS_COR[status];
      seg.title = `${status}: ${qtd} (${pct.toFixed(1)}%)`;
      bar.appendChild(seg);
    }

    const item = document.createElement("div");
    item.className = "status-legenda-item";
    const dot = document.createElement("span");
    dot.className = "status-legenda-dot";
    dot.style.background = STATUS_COR[status];
    const texto = document.createElement("span");
    texto.textContent = status;
    const valor = document.createElement("span");
    valor.className = "status-legenda-valor";
    valor.textContent = `${qtd} (${pct.toFixed(1)}%)`;
    item.appendChild(dot);
    item.appendChild(texto);
    item.appendChild(valor);
    legenda.appendChild(item);
  });

  secaoStatus.appendChild(bar);
  secaoStatus.appendChild(legenda);
  wrapper.appendChild(secaoStatus);

  setSaida(wrapper);
}


// --- Coluna lateral do Dashboard inicial (2026-12-08) ---------------------
// Container genérico de painéis empilhados (ilhas React: "Seus clientes sem
// contato" e "Seus clientes com queda de URs"). Sticky só quando
// cabe na janela; o React chama window.atualizarStickyLateral ao mudar de
// altura. Sem painel visível, a coluna some e o conteúdo usa a largura toda.
const PAINEIS_LATERAIS_DASHBOARD = [
  ["dashboard-painel-contatos", "montarPainelContatos"],
  ["dashboard-painel-urs-queda", "montarPainelUrsQueda"],
];

function montarColunaLateralDashboard() {
  const lateral = el("dashboard-lateral");
  if (!lateral) return;
  const montarTodos = () => PAINEIS_LATERAIS_DASHBOARD.forEach(([id, funcao]) => {
    let container = el(id);
    if (!container) {
      container = document.createElement("div");
      container.id = id;
      lateral.appendChild(container);
    }
    window[funcao](container);
  });
  if (window.montarPainelContatos) montarTodos();
  else window.addEventListener("ilhas-react-prontas", montarTodos, { once: true });
}

function atualizarStickyLateral() {
  const lateral = el("dashboard-lateral");
  if (!lateral) return;
  const visivel = [...lateral.children].some((c) => c.childElementCount > 0 && !c.classList.contains("hidden"));
  lateral.classList.toggle("hidden", !visivel);
  const rolagem = lateral.closest(".conteudo");
  const cabe = rolagem && lateral.offsetHeight + 32 <= rolagem.clientHeight;
  lateral.classList.toggle("sticky", !!cabe);
}
window.atualizarStickyLateral = atualizarStickyLateral;
window.addEventListener("resize", atualizarStickyLateral);

// --- Indicadores do Dashboard inicial (2026-12-16) -------------------------
// Seis cards vindos de /api/dashboard/indicadores (indicadores_dashboard.py):
// número grande + meta + variação, linha de evolução com a meta tracejada e
// mini-indicadores embaixo. Valores e rótulos em tinta de texto; a cor só
// marca bom/ruim (variação) e se bate a meta (faixa no topo do card).
const KPI_NUM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

function kpiNumero(valor) {
  return valor === null || valor === undefined ? "–" : KPI_NUM.format(valor);
}

function kpiVariacao(variacao, melhor) {
  const span = document.createElement("span");
  span.className = "kpi-variacao";
  if (variacao === null || variacao === undefined) {
    span.textContent = "—";
    span.title = "Sem base de comparação";
    return span;
  }
  span.textContent = `${variacao > 0 ? "+" : ""}${KPI_NUM.format(variacao)}%`;
  if (variacao !== 0) span.classList.add((variacao > 0) === (melhor !== "menor") ? "bom" : "ruim");
  return span;
}

// Curva suave (Catmull-Rom → Bézier) por trechos contínuos; null quebra a linha.
function kpiCaminho(pontos) {
  let d = "";
  let trecho = [];
  const fechar = () => {
    if (!trecho.length) return;
    d += `M${trecho[0][0]},${trecho[0][1]}`;
    for (let i = 0; i < trecho.length - 1; i += 1) {
      const p0 = trecho[i - 1] || trecho[i];
      const p1 = trecho[i];
      const p2 = trecho[i + 1];
      const p3 = trecho[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
    }
    trecho = [];
  };
  pontos.forEach((p) => { if (p) trecho.push(p); else fechar(); });
  fechar();
  return d;
}

function kpiGrafico(card) {
  const NS = "http://www.w3.org/2000/svg";
  const W = 300;
  const H = 90;
  const PAD = 8;
  const box = document.createElement("div");
  box.className = "kpi-grafico";
  const cab = document.createElement("div");
  cab.className = "kpi-grafico-cab";
  cab.innerHTML = "<span>Evolução</span>";
  const periodo = document.createElement("span");
  const serie = card.serie || [];
  const degraus = card.forma === "degraus";
  if (serie.length) periodo.textContent = `${serie[0].rotulo} – ${degraus ? "agora" : serie[serie.length - 1].rotulo}`;
  cab.appendChild(periodo);
  box.appendChild(cab);

  const valores = serie.map((p) => p.valor).filter((v) => v !== null && v !== undefined);
  if (!valores.length) {
    const vazio = document.createElement("div");
    vazio.className = "kpi-grafico-vazio";
    vazio.textContent = "Sem histórico ainda";
    box.appendChild(vazio);
    return box;
  }
  const meta = card.meta && card.meta.valor !== null && card.meta.valor !== undefined ? Number(card.meta.valor) : null;
  let min = Math.min(...valores, ...(meta !== null ? [meta] : []));
  let max = Math.max(...valores, ...(meta !== null ? [meta] : []));
  if (min > 0 && min < max * 0.5) min = 0;
  if (max === min) { max += 1; min = Math.max(0, min - 1); }
  // Degraus (contagem que só muda em evento): cada ponto vale até o próximo e
  // o último vai até a borda direita ("agora") — sem repetir valor por dia.
  const x = degraus
    ? (i) => PAD + (i * (W - PAD * 2)) / serie.length
    : (i) => (serie.length === 1 ? W / 2 : PAD + (i * (W - PAD * 2)) / (serie.length - 1));
  const y = (v) => H - PAD - ((v - min) / (max - min)) * (H - PAD * 2);

  const area = document.createElement("div");
  area.className = "kpi-grafico-area";
  const eixo = document.createElement("div");
  eixo.className = "kpi-grafico-eixo";
  [max, (max + min) / 2, min].forEach((v) => {
    const s = document.createElement("span");
    s.textContent = kpiNumero(v);
    eixo.appendChild(s);
  });
  area.appendChild(eixo);

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Evolução de ${card.titulo}`);
  if (meta !== null) {
    const linhaMeta = document.createElementNS(NS, "line");
    linhaMeta.setAttribute("x1", 0);
    linhaMeta.setAttribute("x2", W);
    linhaMeta.setAttribute("y1", y(meta));
    linhaMeta.setAttribute("y2", y(meta));
    linhaMeta.setAttribute("class", "kpi-linha-meta");
    svg.appendChild(linhaMeta);
  }
  const caminho = document.createElementNS(NS, "path");
  caminho.setAttribute("d", degraus
    ? serie.map((p, i) => `${i ? `H${x(i)} V` : `M${x(0)},`}${y(p.valor)}`).join(" ") + ` H${W - PAD}`
    : kpiCaminho(serie.map((p, i) => (p.valor === null || p.valor === undefined ? null : [x(i), y(p.valor)]))));
  caminho.setAttribute("class", "kpi-linha");
  svg.appendChild(caminho);
  const guia = document.createElementNS(NS, "line");
  guia.setAttribute("y1", 0);
  guia.setAttribute("y2", H);
  guia.setAttribute("class", "kpi-guia");
  svg.appendChild(guia);
  // SVG, ponto e dica no mesmo contêiner: a posição do ponto sai direto da
  // escala do gráfico (antes era medida contra a área, que inclui o eixo).
  const plot = document.createElement("div");
  plot.className = "kpi-grafico-plot";
  plot.appendChild(svg);
  area.appendChild(plot);

  // Ponto e dica em HTML (o SVG estica; um círculo nele ficaria oval).
  const ponto = document.createElement("span");
  ponto.className = "kpi-ponto";
  const dica = document.createElement("div");
  dica.className = "kpi-dica";
  plot.append(ponto, dica);
  const unidade = card.unidade === "%" ? "%" : ` ${card.unidade}`;
  area.addEventListener("mousemove", (ev) => {
    const ret = svg.getBoundingClientRect();
    const rel = ((ev.clientX - ret.left) / ret.width) * W;
    let i = degraus
      ? Math.floor(((rel - PAD) / (W - PAD * 2)) * serie.length)
      : Math.round(((rel - PAD) / (W - PAD * 2)) * (serie.length - 1));
    i = Math.max(0, Math.min(serie.length - 1, serie.length === 1 ? 0 : i));
    const p = serie[i];
    // Em pixels CSS do contêiner (clientWidth): o app usa zoom de CSS, então
    // medidas do getBoundingClientRect (visuais) não servem para o "left".
    const px = (x(i) / W) * plot.clientWidth;
    guia.setAttribute("x1", x(i));
    guia.setAttribute("x2", x(i));
    area.classList.add("hover");
    const temValor = p.valor !== null && p.valor !== undefined;
    ponto.style.display = temValor ? "" : "none";
    if (temValor) {
      ponto.style.left = `${px}px`;
      ponto.style.top = `${(y(p.valor) / H) * plot.clientHeight}px`;
    }
    const quando = degraus ? `desde ${p.rotulo}` : p.rotulo;
    dica.textContent = `${quando}: ${temValor ? `${kpiNumero(p.valor)}${unidade}` : "sem dado"}`;
    // Nunca passa da borda do quadro (a área corta o que sair).
    const meia = dica.offsetWidth / 2;
    dica.style.left = `${Math.max(meia + 2, Math.min(plot.clientWidth - meia - 2, px))}px`;
  });
  area.addEventListener("mouseleave", () => area.classList.remove("hover"));
  box.appendChild(area);
  return box;
}

function kpiCard(card) {
  const art = document.createElement("article");
  art.className = "kpi-card";
  if (card.status) art.dataset.status = card.status;
  const titulo = document.createElement("h3");
  titulo.className = "kpi-card-titulo";
  titulo.textContent = card.titulo;
  if (card.meta && card.meta.texto) {
    const meta = document.createElement("span");
    meta.className = "kpi-card-meta";
    meta.textContent = ` (meta: ${card.meta.texto})`;
    titulo.appendChild(meta);
  }
  art.appendChild(titulo);

  if (card.erro) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = card.erro;
    art.appendChild(p);
    return art;
  }

  const linha = document.createElement("div");
  linha.className = "kpi-card-numero";
  const valor = document.createElement("span");
  valor.className = "kpi-card-valor";
  valor.textContent = kpiNumero(card.valor);
  const lado = document.createElement("span");
  lado.className = "kpi-card-lado";
  const unidade = document.createElement("span");
  unidade.className = "kpi-card-unidade";
  unidade.textContent = card.unidade;
  lado.appendChild(unidade);
  if (card.complemento) {
    const comp = document.createElement("span");
    comp.className = "kpi-card-complemento";
    comp.textContent = card.complemento;
    lado.appendChild(comp);
  }
  const variacao = kpiVariacao(card.variacao, card.melhor);
  variacao.title = variacao.title || card.variacao_titulo || "Comparado a 30 dias atrás";
  if (card.chave === "cobertura") variacao.title = "Comparado ao mesmo dia do mês anterior";
  lado.appendChild(variacao);
  linha.append(valor, lado);
  art.appendChild(linha);
  if (card.lista) kpiTornarClicavel(linha, card, card.lista, card.titulo);

  art.appendChild(kpiGrafico(card));

  const subs = document.createElement("div");
  subs.className = "kpi-subs";
  (card.subs || []).forEach((s) => {
    const sub = document.createElement("div");
    sub.className = "kpi-sub";
    const rot = document.createElement("div");
    rot.className = "kpi-sub-rotulo";
    rot.textContent = s.rotulo;
    const val = document.createElement("div");
    val.className = "kpi-sub-valor";
    const forte = document.createElement("strong");
    forte.textContent = `${kpiNumero(s.valor)}${s.valor !== null && s.unidade ? (s.unidade === "%" ? "%" : ` ${s.unidade}`) : ""}`;
    val.appendChild(forte);
    if (s.variacao !== undefined && s.variacao !== null) val.appendChild(kpiVariacao(s.variacao, s.melhor));
    sub.append(rot, val);
    if (s.lista) kpiTornarClicavel(sub, card, s.lista, s.rotulo);
    subs.appendChild(sub);
  });
  art.appendChild(subs);

  if (card.detalhe) {
    const det = document.createElement("p");
    det.className = "kpi-card-detalhe";
    det.textContent = card.detalhe;
    art.appendChild(det);
  }
  return art;
}

// Lista rápida (modal) de um card: os dados já vêm na resposta (card.listas),
// então abre na hora, sem nova consulta. Clicar na linha abre a Ficha.
const KPI_FLAG_ROTULO = { red: "Red flags", yellow: "Yellow flags", black: "Black flags" };

function kpiStatusFlag(status) {
  const col = typeof FLAGS_COLUNAS !== "undefined" ? FLAGS_COLUNAS.find(([v]) => v === status) : null;
  return col ? col[1] : status;
}

function abrirListaKpi(card, chave) {
  const linhas = (card.listas && card.listas[chave]) || [];
  objetivoClientesTitulo.textContent = `${KPI_FLAG_ROTULO[chave] || card.titulo} abertas · ${linhas.length} cliente${linhas.length === 1 ? "" : "s"}`;
  renderizarTabelaDrillDownGenerica(objetivoClientesLista, [
    ["cliente", "Cliente"], ["idcentral", "IdCentral"],
    [(l) => formatarDataBRSimples(l.aberta_em) || l.aberta_em, "Aberta em"],
    [(l) => (l.dias === null ? "" : `${l.dias} dia${l.dias === 1 ? "" : "s"}`), "Aberta há"],
    ["responsavel", "Responsável"], [(l) => kpiStatusFlag(l.status), "Status"],
    ["problema", "Problema"],
  ], linhas);
  // Mais colunas que os outros drill-downs: janela mais larga só aqui.
  overlayObjetivoClientes.querySelector(".modal").classList.add("modal-kpi-lista");
  overlayObjetivoClientes.classList.remove("hidden");
}

function kpiTornarClicavel(alvo, card, chave, rotulo) {
  alvo.classList.add("kpi-clicavel");
  alvo.tabIndex = 0;
  alvo.setAttribute("role", "button");
  alvo.title = `Ver os clientes · ${rotulo}`;
  alvo.addEventListener("click", () => abrirListaKpi(card, chave));
  alvo.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrirListaKpi(card, chave); }
  });
}

// Modo noturno direto na tela (inclusive no Modo TV, sem a barra do topo):
// usa o mesmo aplicarTema da topbar, então tudo fica em sincronia.
function atualizarBotoesNoturno() {
  const escuro = document.documentElement.getAttribute("data-theme") === "dark";
  document.querySelectorAll(".kpi-btn-noturno").forEach((b) => {
    b.querySelector(".material-symbols-outlined").textContent = escuro ? "light_mode" : "dark_mode";
    b.querySelector(".kpi-btn-noturno-texto").textContent = escuro ? "Modo claro" : "Modo noturno";
    b.setAttribute("aria-pressed", String(escuro));
  });
}
document.querySelectorAll(".kpi-btn-noturno").forEach((b) => b.addEventListener("click", () => {
  aplicarTema(document.documentElement.getAttribute("data-theme") !== "dark");
}));
new MutationObserver(atualizarBotoesNoturno).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
atualizarBotoesNoturno();

async function carregarIndicadoresDashboard() {
  const grade = el("dashboard-kpis");
  if (!grade) return;
  try {
    const r = await fetch("/api/dashboard/indicadores");
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar indicadores.");
    grade.innerHTML = "";
    (data.cards || []).forEach((c) => grade.appendChild(kpiCard(c)));
  } catch (err) {
    grade.innerHTML = "";
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = `Não foi possível carregar os indicadores: ${err.message || err}`;
    grade.appendChild(p);
  }
}

// --- Modo TV (2026-12-16) ---------------------------------------------------
// Só os indicadores, em tela cheia e sem menus (CSS: body.modo-tv). Tenta a
// tela cheia do navegador; se ele negar, a camada fixa já ocupa a janela.
// Esc ou "Sair do Modo TV" voltam. Atualiza os números a cada 5 min (mesmo
// tempo do cache da API), pra TV ligada o dia todo.
const MODO_TV_ATUALIZAR_MS = 5 * 60 * 1000;
let modoTvTimer = null;
let modoTvMouseTimer = null;

function modoTvAtivo() {
  return document.body.classList.contains("modo-tv");
}

function entrarModoTv() {
  if (modoTvAtivo()) return;
  document.body.classList.add("modo-tv");
  const raiz = document.documentElement;
  if (raiz.requestFullscreen && !document.fullscreenElement) raiz.requestFullscreen().catch(() => {});
  clearInterval(modoTvTimer);
  modoTvTimer = setInterval(carregarIndicadoresDashboard, MODO_TV_ATUALIZAR_MS);
}

function sairModoTv() {
  if (!modoTvAtivo()) return;
  document.body.classList.remove("modo-tv", "modo-tv-mouse");
  clearInterval(modoTvTimer);
  modoTvTimer = null;
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}

el("dashboard-modo-tv")?.addEventListener("click", entrarModoTv);
el("dashboard-modo-tv-sair")?.addEventListener("click", sairModoTv);
// Esc dentro da tela cheia só sai dela (o navegador não repassa a tecla):
// sair da tela cheia também sai do Modo TV.
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) sairModoTv(); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && modoTvAtivo()) sairModoTv(); });
window.addEventListener("popstate", sairModoTv);
// Mouse parado some com o cursor e com o botão de sair; mexeu, aparecem.
document.addEventListener("mousemove", () => {
  if (!modoTvAtivo()) return;
  document.body.classList.add("modo-tv-mouse");
  clearTimeout(modoTvMouseTimer);
  modoTvMouseTimer = setTimeout(() => document.body.classList.remove("modo-tv-mouse"), 2500);
});

async function carregarDashboardNovo() {
  carregarIndicadoresDashboard();
  try {
    const r = await fetch("/api/dashboard");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;

    const rClientes = await fetch("/api/clientes");
    const dataClientes = await parseJsonResponse(rClientes);
    const clientes = dataClientes.ok ? (dataClientes.clientes || []) : [];
    // Reaproveita na busca global da topbar (sem ler de novo).
    if (dataClientes.ok) buscaGlobalClientes = clientes;

    const insights = el("dashboard-insights");
    insights.innerHTML = "";
    // Atrasados/Parados/Tempo nos marcos/Funil são de marcos = onboarding:
    // moraram pro Dashboard de Onboarding (carregarDashboardOnboarding).
    montarColunaLateralDashboard();
    // Flags (2026-12-08): só a carteira do usuário logado.
    const eu = document.body.dataset.usuarioResponsavel || "";
    if (eu) insights.appendChild(renderDashboardFlags(clientes.filter((c) => !clienteCancelado(c) && clienteNaCarteira(c, eu))));
    insights.appendChild(renderDashboardVeiculosStatus(data));
  } catch (err) {
    // Silencioso — os tiles ficam com "–" e o resto do app continua normal.
  }
}

// --- Dashboard de Implantação (sub-tela do grupo Implantação) --- KPIs só de
// Implantação, incluindo os Objetivos de Implantação (prazo/conclusão
// independentes das sub-atividades — ver objetivos_sql.estatisticas_dashboard_implantacao
// em app.py). "Implantações concluídas (por objetivos)" é uma métrica NOVA,
// só deste dashboard — Cliente.etapa/concluido_em (marcos) continuam sendo a
// fonte oficial em todo o resto do sistema (decisão explícita, ver
// docs/HISTORICO_DECISOES.md).
let diPeriodoSelecionado = { de: null, ate: null };

function diCalcularPeriodo(tipo) {
  const fmt = (d) => d.toISOString().slice(0, 10);
  const hoje = new Date();
  const y = hoje.getFullYear();
  const m = hoje.getMonth();
  if (tipo === "mes") return { de: fmt(new Date(y, m, 1)), ate: fmt(new Date(y, m + 1, 0)) };
  if (tipo === "trimestre") {
    const inicioTrimestre = Math.floor(m / 3) * 3;
    return { de: fmt(new Date(y, inicioTrimestre, 1)), ate: fmt(new Date(y, inicioTrimestre + 3, 0)) };
  }
  if (tipo === "ano") return { de: fmt(new Date(y, 0, 1)), ate: fmt(new Date(y, 11, 31)) };
  return { de: null, ate: null };
}

function diRenderRanking(container, lista, vazioTexto, mostrarTempo) {
  container.innerHTML = "";
  if (!lista || !lista.length) {
    const vazio = document.createElement("div");
    vazio.className = "di-ranking-vazio";
    const icone = document.createElement("span");
    icone.className = "material-symbols-outlined";
    icone.textContent = mostrarTempo ? "schedule" : "checklist";
    icone.setAttribute("aria-hidden", "true");
    const texto = document.createElement("span");
    texto.textContent = vazioTexto;
    vazio.append(icone, texto);
    container.appendChild(vazio);
    return;
  }
  const maiorTempo = mostrarTempo ? Math.max(...lista.map((item) => item.tempo_medio_dias || 0), 1) : 0;
  lista.forEach((item, indice) => {
    const linha = document.createElement("div");
    linha.className = "di-ranking-linha di-ranking-linha-clicavel";
    linha.addEventListener("click", () => abrirModalObjetivoClientes(item.nome));

    const posicao = document.createElement("span");
    posicao.className = "di-ranking-posicao";
    posicao.textContent = `#${indice + 1}`;

    const corpo = document.createElement("span");
    corpo.className = "di-ranking-corpo";
    const nome = document.createElement("span");
    nome.className = "di-ranking-nome";
    nome.textContent = item.nome;
    const barraWrap = document.createElement("span");
    barraWrap.className = "di-ranking-barra";
    const barraFill = document.createElement("span");
    barraFill.className = "di-ranking-barra-fill";
    const pct = item.pct_conclusao ?? 0;
    if (mostrarTempo) {
      barraFill.style.width = `${Math.round((item.tempo_medio_dias || 0) / maiorTempo * 100)}%`;
      barraFill.classList.add("tempo");
    } else {
      barraFill.style.width = `${pct}%`;
      barraFill.classList.toggle("completa", pct >= 100);
    }
    barraWrap.appendChild(barraFill);
    const meta = document.createElement("span");
    meta.className = "di-ranking-meta";
    const usoSpan = document.createElement("span");
    usoSpan.textContent = `Usado ${item.usados}x`;
    meta.appendChild(usoSpan);
    if (item.atrasados) {
      const chipAtraso = document.createElement("span");
      chipAtraso.className = "di-ranking-chip atraso";
      chipAtraso.textContent = `${item.atrasados} atrasado${item.atrasados === 1 ? "" : "s"}`;
      meta.appendChild(chipAtraso);
    }
    corpo.append(nome, barraWrap, meta);

    const valor = document.createElement("span");
    valor.className = "di-ranking-valor";
    valor.textContent = mostrarTempo
      ? `${item.tempo_medio_dias} dias`
      : `${pct}%`;
    const valorSub = document.createElement("span");
    valorSub.className = "di-ranking-valor-sub";
    valorSub.textContent = `${item.concluidos}/${item.usados} concluídos`;
    const valorWrap = document.createElement("span");
    valorWrap.className = "di-ranking-valor-wrap";
    valorWrap.append(valor, valorSub);

    linha.append(posicao, corpo, valorWrap);
    container.appendChild(linha);
  });
}

// --- MODAL "CLIENTES POR OBJETIVO" (drill-down do ranking do Dashboard de Implantação) ---
const overlayObjetivoClientes = el("overlay-objetivo-clientes");
const objetivoClientesTitulo = el("objetivo-clientes-titulo");
const objetivoClientesLista = el("objetivo-clientes-lista");

async function abrirModalObjetivoClientes(nome) {
  objetivoClientesTitulo.textContent = `Clientes com o objetivo "${nome}"`;
  objetivoClientesLista.innerHTML = "<p class=\"placeholder\">Carregando...</p>";
  overlayObjetivoClientes.classList.remove("hidden");
  try {
    const r = await fetch(`/api/dashboard-implantacao/objetivo-clientes?nome=${encodeURIComponent(nome)}`);
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      objetivoClientesLista.innerHTML = "";
      const erro = document.createElement("p");
      erro.className = "placeholder";
      erro.textContent = data.error || "Falha ao carregar clientes.";
      objetivoClientesLista.appendChild(erro);
      return;
    }
    renderizarListaObjetivoClientes(data.clientes || []);
  } catch (error) {
    objetivoClientesLista.innerHTML = "";
    const erro = document.createElement("p");
    erro.className = "placeholder";
    erro.textContent = String(error);
    objetivoClientesLista.appendChild(erro);
  }
}

function renderizarListaObjetivoClientes(clientes) {
  objetivoClientesLista.innerHTML = "";
  if (!clientes.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum cliente com esse objetivo.";
    objetivoClientesLista.appendChild(vazio);
    return;
  }
  const table = document.createElement("table");
  table.className = "tabela-saida tabela-implantados";
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  ["IdCentral", "Cliente", "Status", "Concluído em"].forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  clientes.forEach((c) => {
    const tr = document.createElement("tr");
    tr.className = "tabela-implantados-linha";
    const status = c.feito ? "Concluído" : (c.atrasado ? "Atrasado" : "Em andamento");
    const dataBR = c.concluido_em ? (formatarDataBRSimples(c.concluido_em) || c.concluido_em) : "-";
    [c.idcentral || "-", c.cliente_nome || "(sem nome)", status, dataBR].forEach((valor) => {
      const td = document.createElement("td");
      td.textContent = valor;
      tr.appendChild(td);
    });
    tr.addEventListener("click", () => {
      overlayObjetivoClientes.classList.add("hidden");
      irParaFicha(c.idcentral);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  objetivoClientesLista.appendChild(table);
}

el("objetivo-clientes-fechar").addEventListener("click", () => {
  overlayObjetivoClientes.classList.add("hidden");
  overlayObjetivoClientes.querySelector(".modal").classList.remove("modal-kpi-lista");
});

// Tabela genérica reaproveitada pelos drill-downs dos tiles do topo do
// Dashboard de Implantação (objetivos atrasados / sem objetivo / concluídos
// por objetivos) — cada coluna é [chave_ou_funcao, título]; clicar na linha
// abre a ficha (precisa de `idcentral` na linha).
function renderizarTabelaDrillDownGenerica(container, colunas, linhas) {
  container.innerHTML = "";
  if (!linhas.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum registro encontrado.";
    container.appendChild(vazio);
    return;
  }
  const table = document.createElement("table");
  table.className = "tabela-saida tabela-implantados";
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  colunas.forEach(([, titulo]) => {
    const th = document.createElement("th");
    th.textContent = titulo;
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  linhas.forEach((linha) => {
    const tr = document.createElement("tr");
    tr.className = "tabela-implantados-linha";
    colunas.forEach(([chave]) => {
      const td = document.createElement("td");
      const valor = typeof chave === "function" ? chave(linha) : linha[chave];
      td.textContent = valor === null || valor === undefined || valor === "" ? "-" : valor;
      tr.appendChild(td);
    });
    tr.addEventListener("click", () => {
      overlayObjetivoClientes.classList.add("hidden");
      overlayObjetivoClientes.querySelector(".modal").classList.remove("modal-kpi-lista");
      sairModoTv(); // a Ficha não aparece por baixo da camada do Modo TV
      irParaFicha(linha.idcentral);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

async function abrirModalDrillDownGenerico(titulo, url, colunas, chaveResposta) {
  objetivoClientesTitulo.textContent = titulo;
  objetivoClientesLista.innerHTML = "<p class=\"placeholder\">Carregando...</p>";
  overlayObjetivoClientes.classList.remove("hidden");
  try {
    const r = await fetch(url);
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      objetivoClientesLista.innerHTML = "";
      const erro = document.createElement("p");
      erro.className = "placeholder";
      erro.textContent = data.error || "Falha ao carregar.";
      objetivoClientesLista.appendChild(erro);
      return;
    }
    renderizarTabelaDrillDownGenerica(objetivoClientesLista, colunas, data[chaveResposta] || []);
  } catch (error) {
    objetivoClientesLista.innerHTML = "";
    const erro = document.createElement("p");
    erro.className = "placeholder";
    erro.textContent = String(error);
    objetivoClientesLista.appendChild(erro);
  }
}

function abrirModalObjetivosAtrasados() {
  abrirModalDrillDownGenerico(
    "Objetivos atrasados",
    "/api/dashboard-implantacao/objetivos-atrasados",
    [
      ["idcentral", "IdCentral"], ["cliente_nome", "Cliente"], ["objetivo_nome", "Objetivo"],
      [(l) => formatarDataBRSimples(l.prazo_previsto) || l.prazo_previsto, "Prazo previsto"],
      [(l) => `${l.dias_atraso} dia${l.dias_atraso === 1 ? "" : "s"}`, "Atraso"],
    ],
    "objetivos",
  );
}

function abrirModalConcluidosPorObjetivos() {
  const params = new URLSearchParams();
  if (diPeriodoSelecionado.de) params.set("de", diPeriodoSelecionado.de);
  if (diPeriodoSelecionado.ate) params.set("ate", diPeriodoSelecionado.ate);
  abrirModalDrillDownGenerico(
    "Implantações concluídas (por objetivos)",
    `/api/dashboard-implantacao/concluidos-por-objetivos?${params.toString()}`,
    [
      ["idcentral", "IdCentral"], ["cliente_nome", "Cliente"], ["total_objetivos", "Objetivos"],
      [(l) => formatarDataBRSimples(l.concluido_em) || l.concluido_em, "Concluído em"],
    ],
    "clientes",
  );
}

[
  ["tile-di-objetivos-atrasados", abrirModalObjetivosAtrasados],
  ["tile-di-concluidas-objetivos", abrirModalConcluidosPorObjetivos],
].forEach(([id, abrir]) => {
  const tile = el(id)?.closest(".stat-tile");
  if (!tile) return;
  tile.classList.add("stat-tile-clicavel");
  tile.addEventListener("click", abrir);
});

const RESPONSABILIDADE_IMPEDIMENTO_ROTULOS = { cliente: "Cliente", systemsat: "Systemsat", terceiro: "Terceiro" };

function diRenderImpedimentosDashboard(impedimentos) {
  el("di-impedimentos-ativos").textContent = impedimentos.total_ativos ?? 0;
  el("di-impedimentos-tempo-medio").textContent = impedimentos.tempo_medio_resolucao_dias != null
    ? `${impedimentos.tempo_medio_resolucao_dias} dias` : "–";

  const porResp = el("di-impedimentos-responsabilidade");
  porResp.innerHTML = "";
  const respEntradas = Object.entries(impedimentos.por_responsabilidade || {});
  const maiorResp = Math.max(...respEntradas.map(([, v]) => v.total), 1);
  if (!respEntradas.some(([, v]) => v.total > 0)) {
    const vazio = document.createElement("div");
    vazio.className = "di-ranking-vazio";
    vazio.textContent = "Nenhum impedimento registrado ainda.";
    porResp.appendChild(vazio);
  } else {
    respEntradas.forEach(([resp, valores]) => {
      const linha = document.createElement("div");
      linha.className = "di-ranking-linha di-ranking-linha-simples di-ranking-linha-clicavel";
      linha.addEventListener("click", () => abrirModalImpedimentosFiltrados({ responsabilidade: resp }, RESPONSABILIDADE_IMPEDIMENTO_ROTULOS[resp] || resp));
      const nome = document.createElement("span");
      nome.className = "di-ranking-nome";
      nome.textContent = RESPONSABILIDADE_IMPEDIMENTO_ROTULOS[resp] || resp;
      const barraWrap = document.createElement("span");
      barraWrap.className = "di-ranking-barra";
      const barraFill = document.createElement("span");
      barraFill.className = "di-ranking-barra-fill";
      barraFill.style.width = `${(valores.total / maiorResp) * 100}%`;
      barraWrap.appendChild(barraFill);
      const valor = document.createElement("span");
      valor.className = "di-ranking-valor";
      valor.textContent = `${valores.total} (${valores.ativos} ativo${valores.ativos === 1 ? "" : "s"})`;
      linha.append(nome, barraWrap, valor);
      porResp.appendChild(linha);
    });
  }

  const porCategoria = el("di-impedimentos-categorias");
  porCategoria.innerHTML = "";
  const categorias = impedimentos.ranking_categorias || [];
  if (!categorias.length) {
    const vazio = document.createElement("div");
    vazio.className = "di-ranking-vazio";
    vazio.textContent = "Nenhum impedimento registrado ainda.";
    porCategoria.appendChild(vazio);
  } else {
    const maiorCategoria = Math.max(...categorias.map((c) => c.total), 1);
    categorias.forEach((cat, indice) => {
      const linha = document.createElement("div");
      linha.className = "di-ranking-linha di-ranking-linha-clicavel";
      const rotuloCat = `${cat.categoria} (${RESPONSABILIDADE_IMPEDIMENTO_ROTULOS[cat.responsabilidade] || cat.responsabilidade})`;
      linha.addEventListener("click", () => abrirModalImpedimentosFiltrados({ responsabilidade: cat.responsabilidade, categoria: cat.categoria }, rotuloCat));

      const posicao = document.createElement("span");
      posicao.className = "di-ranking-posicao";
      posicao.textContent = `#${indice + 1}`;

      const corpo = document.createElement("span");
      corpo.className = "di-ranking-corpo";
      const nome = document.createElement("span");
      nome.className = "di-ranking-nome";
      nome.textContent = `${cat.categoria} (${RESPONSABILIDADE_IMPEDIMENTO_ROTULOS[cat.responsabilidade] || cat.responsabilidade})`;
      const barraWrap = document.createElement("span");
      barraWrap.className = "di-ranking-barra";
      const barraFill = document.createElement("span");
      barraFill.className = "di-ranking-barra-fill";
      barraFill.style.width = `${(cat.total / maiorCategoria) * 100}%`;
      barraWrap.appendChild(barraFill);
      corpo.append(nome, barraWrap);

      const valor = document.createElement("span");
      valor.className = "di-ranking-valor";
      valor.textContent = `${cat.total}`;

      linha.append(posicao, corpo, valor);
      porCategoria.appendChild(linha);
    });
  }

  const listaClientes = el("di-impedimentos-clientes");
  listaClientes.innerHTML = "";
  const clientesAtrasados = impedimentos.clientes_mais_atrasados || [];
  if (!clientesAtrasados.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum cliente com impedimento ativo no momento.";
    listaClientes.appendChild(vazio);
    return;
  }
  const lista = document.createElement("div");
  lista.className = "lista-atrasados";
  clientesAtrasados.forEach((c) => {
    const item = document.createElement("div");
    item.className = "lista-atrasados-item";
    item.addEventListener("click", () => irParaFicha(c.idcentral));
    const nome = document.createElement("span");
    nome.className = "lista-atrasados-nome";
    nome.textContent = c.cliente_nome || c.idcentral || "(sem nome)";
    const dias = document.createElement("span");
    dias.className = "lista-atrasados-dias";
    dias.textContent = `${c.dias} dia${c.dias === 1 ? "" : "s"} de impedimento`;
    item.append(nome, dias);
    lista.appendChild(item);
  });
  listaClientes.appendChild(lista);
}

// --- MODAL "IMPEDIMENTOS FILTRADOS" (drill-down de responsabilidade/categoria) ---
const overlayImpedimentosLista = el("overlay-impedimentos-lista");
const impedimentosListaTitulo = el("impedimentos-lista-titulo");
const impedimentosListaCorpo = el("impedimentos-lista-corpo");

async function abrirModalImpedimentosFiltrados(filtro, rotulo) {
  impedimentosListaTitulo.textContent = `Impedimentos — ${rotulo}`;
  impedimentosListaCorpo.innerHTML = "<p class=\"placeholder\">Carregando...</p>";
  overlayImpedimentosLista.classList.remove("hidden");
  try {
    const params = new URLSearchParams();
    if (filtro.responsabilidade) params.set("responsabilidade", filtro.responsabilidade);
    if (filtro.categoria) params.set("categoria", filtro.categoria);
    const r = await fetch(`/api/dashboard-implantacao/impedimentos?${params.toString()}`);
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      impedimentosListaCorpo.innerHTML = "";
      const erro = document.createElement("p");
      erro.className = "placeholder";
      erro.textContent = data.error || "Falha ao carregar impedimentos.";
      impedimentosListaCorpo.appendChild(erro);
      return;
    }
    renderizarListaImpedimentosFiltrados(data.impedimentos || []);
  } catch (error) {
    impedimentosListaCorpo.innerHTML = "";
    const erro = document.createElement("p");
    erro.className = "placeholder";
    erro.textContent = String(error);
    impedimentosListaCorpo.appendChild(erro);
  }
}

function renderizarListaImpedimentosFiltrados(impedimentos) {
  impedimentosListaCorpo.innerHTML = "";
  if (!impedimentos.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum impedimento encontrado.";
    impedimentosListaCorpo.appendChild(vazio);
    return;
  }
  const table = document.createElement("table");
  table.className = "tabela-saida tabela-implantados";
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  ["IdCentral", "Cliente", "Objetivo", "Categoria", "Status", "Início"].forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  impedimentos.forEach((imp) => {
    const tr = document.createElement("tr");
    tr.className = "tabela-implantados-linha";
    const inicio = imp.data_inicio ? (formatarDataBRSimples(imp.data_inicio) || imp.data_inicio) : "-";
    const status = imp.status === "resolvido" ? "Resolvido" : "Ativo";
    [imp.idcentral || "-", imp.cliente_nome || "(sem nome)", imp.objetivo_nome || "-", imp.categoria, status, inicio].forEach((valor) => {
      const td = document.createElement("td");
      td.textContent = valor;
      tr.appendChild(td);
    });
    tr.addEventListener("click", () => {
      overlayImpedimentosLista.classList.add("hidden");
      irParaFicha(imp.idcentral);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  impedimentosListaCorpo.appendChild(table);
}

el("impedimentos-lista-fechar").addEventListener("click", () => overlayImpedimentosLista.classList.add("hidden"));

function diRenderAtivacaoDashboard(ativacao) {
  el("di-ativacao-com-valor").textContent = `${ativacao.clientes_com_primeiro_valor ?? 0} de ${ativacao.total_clientes ?? 0}`;
  el("di-ativacao-taxa").textContent = `${ativacao.taxa_ativacao_pct ?? 0}%`;
  el("di-ativacao-tempo-medio").textContent = ativacao.tempo_medio_primeiro_valor_dias != null
    ? `${ativacao.tempo_medio_primeiro_valor_dias} dias` : "–";

  const container = el("di-ativacao-risco-clientes");
  container.innerHTML = "";
  const risco = ativacao.clientes_proximos_vencimento_sem_valor || [];
  if (!risco.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum cliente perto do vencimento sem ter percebido valor.";
    container.appendChild(vazio);
    return;
  }
  const lista = document.createElement("div");
  lista.className = "lista-atrasados";
  risco.forEach((c) => {
    const item = document.createElement("div");
    item.className = "lista-atrasados-item";
    item.addEventListener("click", () => irParaFicha(c.idcentral));
    const nome = document.createElement("span");
    nome.className = "lista-atrasados-nome";
    nome.textContent = c.cliente_nome || c.idcentral || "(sem nome)";
    const dias = document.createElement("span");
    dias.className = "lista-atrasados-dias";
    dias.textContent = c.dias_para_vencimento < 0
      ? `Vencido há ${Math.abs(c.dias_para_vencimento)} dia${Math.abs(c.dias_para_vencimento) === 1 ? "" : "s"}`
      : `Vence em ${c.dias_para_vencimento} dia${c.dias_para_vencimento === 1 ? "" : "s"}`;
    item.append(nome, dias);
    lista.appendChild(item);
  });
  container.appendChild(lista);
}

const DI_FAIXAS_ENVELHECIMENTO = [
  { label: "Até 15 dias", min: 0, max: 15 },
  { label: "16 a 30 dias", min: 16, max: 30 },
  { label: "31 a 60 dias", min: 31, max: 60 },
  { label: "61 a 90 dias", min: 61, max: 90 },
  { label: "Mais de 90 dias", min: 91, max: Infinity },
];

// Faixas de tempo em implantação dos clientes ATIVOS — são só classificação
// por tempo, não indicam atraso por si (ver docs/DOCUMENTACAO_FUNCIONAL.md).
function renderDiEnvelhecimentoCarteira(clientes) {
  const ativos = clientes.filter((c) => !c.implantado && c.data_entrada);
  const card = document.createElement("div");
  card.className = "insight-card";
  const h = document.createElement("h3");
  h.textContent = "Envelhecimento da carteira (clientes ativos)";
  card.appendChild(h);
  if (!ativos.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum cliente ativo com data de início registrada.";
    card.appendChild(p);
    return card;
  }
  const linhas = document.createElement("div");
  linhas.className = "di-ranking";
  DI_FAIXAS_ENVELHECIMENTO.forEach((faixa) => {
    const doFaixa = ativos.filter((c) => {
      const dias = diasDesdeEntrada(c.data_entrada) || 0;
      return dias >= faixa.min && dias <= faixa.max;
    });
    const linha = document.createElement("div");
    linha.className = "di-ranking-linha";
    const label = document.createElement("span");
    label.className = "di-ranking-nome";
    label.textContent = faixa.label;
    const barraWrap = document.createElement("span");
    barraWrap.className = "di-ranking-barra";
    const barraFill = document.createElement("span");
    barraFill.className = "di-ranking-barra-fill";
    barraFill.style.width = `${ativos.length ? (doFaixa.length / ativos.length) * 100 : 0}%`;
    barraWrap.appendChild(barraFill);
    const valor = document.createElement("span");
    valor.className = "di-ranking-valor";
    valor.textContent = `${doFaixa.length} cliente${doFaixa.length === 1 ? "" : "s"}`;
    linha.append(label, barraWrap, valor);
    linhas.appendChild(linha);
  });
  card.appendChild(linhas);
  return card;
}

async function carregarDashboardImplantacao() {
  try {
    const params = new URLSearchParams();
    if (diPeriodoSelecionado.de) params.set("de", diPeriodoSelecionado.de);
    if (diPeriodoSelecionado.ate) params.set("ate", diPeriodoSelecionado.ate);
    const qs = params.toString();
    const r = await fetch(`/api/dashboard-implantacao${qs ? `?${qs}` : ""}`);
    const data = await parseJsonResponse(r);
    if (!data.ok) return;

    el("tile-di-ativos").textContent = data.implantacao_ativos ?? "–";
    el("tile-di-iniciadas").textContent = data.implantacoes_iniciadas_periodo ?? "–";
    el("tile-di-objetivos-atrasados").textContent = data.total_objetivos_atrasados ?? "–";
    el("tile-di-concluidas-objetivos").textContent = data.implantacoes_concluidas_por_objetivos ?? "–";

    el("tile-di-tempo-medio-implantacao").textContent = data.tempo_medio_implantacao_dias != null
      ? `${data.tempo_medio_implantacao_dias} dias` : "–";
    el("tile-di-tempo-medio-implantacao-amostra").textContent = data.tempo_medio_implantacao_amostra
      ? `${data.tempo_medio_implantacao_amostra} cliente${data.tempo_medio_implantacao_amostra === 1 ? "" : "s"}` : "";

    el("tile-di-ttfv").textContent = data.ttfv_tempo_medio_dias != null ? `${data.ttfv_tempo_medio_dias} dias` : "–";
    el("tile-di-ttfv-sub").textContent = data.ttfv_tempo_medio_dias != null
      ? `Meta: ${data.ttfv_meta_dias} dias · ${data.ttfv_pct_dentro_meta}% dentro da meta (${data.ttfv_amostra} cliente${data.ttfv_amostra === 1 ? "" : "s"})`
      : `Meta: ${data.ttfv_meta_dias} dias`;

    const pctObjetivosConcluidos = data.total_objetivos
      ? Math.round((data.total_objetivos_concluidos / data.total_objetivos) * 100)
      : 0;
    el("di-objetivos-concluidos").textContent = `${pctObjetivosConcluidos}%`;
    el("di-objetivos-tempo-medio").textContent = data.tempo_medio_conclusao_objetivo_dias != null
      ? `${data.tempo_medio_conclusao_objetivo_dias} dias` : "–";
    el("di-objetivos-progresso-medio").textContent = `${data.progresso_medio_por_cliente}%`;

    const avisoLegado = el("di-objetivos-aviso-legado");
    if (data.total_objetivos_sem_data_retroativa > 0) {
      avisoLegado.textContent = `${data.total_objetivos_sem_data_retroativa} objetivo(s) concluído(s) antes do controle de data — fora das médias de tempo.`;
      avisoLegado.classList.remove("hidden");
    } else {
      avisoLegado.classList.add("hidden");
    }

    diRenderRanking(el("di-ranking-objetivos"), data.ranking_objetivos, "Nenhum objetivo cadastrado nos clientes de Implantação ainda.");
    diRenderRanking(el("di-ranking-maior-tempo"), data.objetivos_maior_tempo, "Ainda não há objetivos com tempo de conclusão suficiente pra calcular.", true);
    el("di-universal-tempo-medio").textContent = data.universal_tempo_medio_dias != null
      ? `${data.universal_tempo_medio_dias} dias` : "–";
    el("di-universal-concluidos").textContent = `${data.universal_concluidos ?? 0} de ${data.universal_total ?? 0}`;
    el("di-universal-atrasados").textContent = data.universal_atrasados ?? 0;

    diRenderImpedimentosDashboard(data.impedimentos || {});
    diRenderAtivacaoDashboard(data.ativacao || {});

    // Marco deixou de ser parâmetro de Implantação (passa a ser de
    // Onboarding) — os cards de atraso/parados/tempo nos marcos saíram
    // deste dashboard; só "Envelhecimento da carteira" continua (usa
    // data_entrada/etapa, não os marcos em si).
    const rClientes = await fetch("/api/clientes");
    const dataClientes = await parseJsonResponse(rClientes);
    // Alimenta o cache compartilhado (implantacaoClientesCache) — usado pelo
    // Kanban de Implantação e pela busca global, que dependem dele estar
    // populado mesmo que a usuária não tenha passado pela tela de lista antes.
    if (dataClientes.ok) implantacaoClientesCache = dataClientes.clientes || [];
    const clientesImplantacao = dataClientes.ok
      ? (dataClientes.clientes || []).filter((c) => c.tem_implantacao !== false && !clienteCancelado(c))
      : [];
    const insightsClientes = el("di-insights-clientes");
    insightsClientes.innerHTML = "";
    insightsClientes.appendChild(renderDiEnvelhecimentoCarteira(clientesImplantacao));
  } catch (err) {
    // Silencioso — os tiles ficam com "–" e o resto do app continua normal.
  }
}

document.querySelectorAll("#di-periodo .di-periodo-btn").forEach((botao) => {
  botao.addEventListener("click", () => {
    document.querySelectorAll("#di-periodo .di-periodo-btn").forEach((b) => b.classList.remove("ativo"));
    botao.classList.add("ativo");
    const tipo = botao.dataset.periodo;
    el("di-periodo-custom").classList.toggle("hidden", tipo !== "custom");
    if (tipo === "custom") return;
    diPeriodoSelecionado = diCalcularPeriodo(tipo);
    carregarDashboardImplantacao();
  });
});
el("di-periodo-aplicar").addEventListener("click", () => {
  const de = el("di-periodo-de").value || null;
  const ate = el("di-periodo-ate").value || null;
  if (!de && !ate) return;
  diPeriodoSelecionado = { de, ate };
  carregarDashboardImplantacao();
});

// Mesma regra de atraso usada no card do Kanban e na tag da Ficha (ver
// marcoAtrasado) — só que aqui varrendo a carteira toda, pra alimentar o
// tile e a lista de atenção do Dashboard.
function clientesComMarcoAtrasado(clientes) {
  return clientes
    .filter(clienteAtrasadoNoMarco)
    .map((c) => ({ ...c, diasAtraso: (diasDesdeEntrada(c.data_entrada) || 0) - IMPLANTACAO_MARCO_PRAZOS[c.etapa] }))
    .sort((a, b) => b.diasAtraso - a.diasAtraso);
}

// "Onboarding parado" (marcos são do onboarding): sem atividade há mais de DIAS_IMPLANTACAO_PARADA dias.
function renderDashboardParados(clientes) {
  const parados = clientes
    .filter(clienteParado)
    .map((c) => ({ c, dias: diasSemAtividade(c) }))
    .sort((a, b) => b.dias - a.dias);
  const card = document.createElement("div");
  card.className = "insight-card";
  const h = document.createElement("h3");
  h.textContent = `Onboarding parado (sem atividade há mais de ${DIAS_IMPLANTACAO_PARADA} dias)`;
  card.appendChild(h);
  if (!parados.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum cliente parado no onboarding no momento.";
    card.appendChild(p);
    return card;
  }
  const LIMITE_VISIVEL = 6;
  const lista = document.createElement("div");
  lista.className = "lista-atrasados";
  parados.slice(0, LIMITE_VISIVEL).forEach(({ c, dias }) => {
    const item = document.createElement("div");
    item.className = "lista-atrasados-item";
    item.addEventListener("click", () => abrirClienteOuFicha(c, abrirTimelineImplantacao));
    const nome = document.createElement("span");
    nome.className = "lista-atrasados-nome";
    nome.textContent = c.cliente || c.idcentral || "(sem nome)";
    const etapaSpan = document.createElement("span");
    etapaSpan.className = "lista-atrasados-etapa";
    etapaSpan.textContent = `${nomeCurtoEtapaImplantacao(c.etapa)}${responsavelExibido(c) ? ` · ${responsavelExibido(c)}` : ""}`;
    nome.appendChild(etapaSpan);
    const diasSpan = document.createElement("span");
    diasSpan.className = "lista-atrasados-dias lista-parados-dias";
    diasSpan.textContent = `${dias} dias sem atividade`;
    item.appendChild(nome);
    item.appendChild(diasSpan);
    lista.appendChild(item);
  });
  card.appendChild(lista);
  if (parados.length > LIMITE_VISIVEL) {
    const resto = parados.length - LIMITE_VISIVEL;
    const mais = document.createElement("div");
    mais.className = "lista-atrasados-mais";
    mais.textContent = resto === 1 ? "+ 1 outro cliente parado" : `+ ${resto} outros clientes parados`;
    card.appendChild(mais);
  }
  return card;
}

// "Tempo nos marcos": TTV (entrada → Marco 2 / Quick Win) e tempo médio de
// cada marco (do fim do marco anterior — ou da entrada, no Marco 1 — até a
// conclusão). Só entra quem tem as datas (gravadas a partir de 29/09/2026).
function renderDashboardTempoMarcos(clientes) {
  const card = document.createElement("div");
  card.className = "insight-card";
  const h = document.createElement("h3");
  h.textContent = "Tempo nos marcos";
  card.appendChild(h);

  const media = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);
  const plural = (n, s) => `${n} ${s}${n === 1 ? "" : "s"}`;
  const ttv = [];
  const porMarco = {};
  IMPLANTACAO_MARCOS.forEach((m) => { porMarco[m] = []; });
  clientes.forEach((c) => {
    const datas = c.marcos_concluidos_em || {};
    if (datas["marco-2"]) {
      const d = diasEntre(c.data_entrada, datas["marco-2"]);
      if (d !== null && d >= 0) ttv.push(d);
    }
    IMPLANTACAO_MARCOS.forEach((m, i) => {
      if (!datas[m]) return;
      const inicio = i === 0 ? c.data_entrada : datas[IMPLANTACAO_MARCOS[i - 1]];
      const d = inicio ? diasEntre(inicio, datas[m]) : null;
      if (d !== null && d >= 0) porMarco[m].push(d);
    });
  });

  const grid = document.createElement("div");
  grid.className = "tempo-marcos-grid";
  const bloco = (rotulo, valor, detalhe, destaque) => {
    const b = document.createElement("div");
    b.className = `tempo-marcos-bloco${destaque ? " destaque" : ""}`;
    const r = document.createElement("div");
    r.className = "tempo-marcos-rotulo";
    r.textContent = rotulo;
    const v = document.createElement("div");
    v.className = "tempo-marcos-valor";
    v.textContent = valor === null ? "–" : plural(valor, "dia");
    const d = document.createElement("div");
    d.className = "tempo-marcos-detalhe";
    d.textContent = detalhe;
    b.appendChild(r);
    b.appendChild(v);
    b.appendChild(d);
    grid.appendChild(b);
  };
  bloco("TTV médio (até a Quick Win)", media(ttv), plural(ttv.length, "cliente"), true);
  IMPLANTACAO_MARCOS.forEach((m, i) => {
    // Meta = janela do marco no Plano (Marco 3: dias 22 a 60 = 39 dias).
    const meta = IMPLANTACAO_MARCO_PRAZOS[m] - (i === 0 ? 0 : IMPLANTACAO_MARCO_PRAZOS[IMPLANTACAO_MARCOS[i - 1]]);
    bloco(nomeCurtoEtapaImplantacao(m), media(porMarco[m]), `meta ${meta} dias · ${plural(porMarco[m].length, "cliente")}`);
  });
  card.appendChild(grid);

  if (!ttv.length && IMPLANTACAO_MARCOS.every((m) => !porMarco[m].length)) {
    const p = document.createElement("p");
    p.className = "placeholder tempo-marcos-aviso";
    p.textContent = "As datas de conclusão dos marcos começaram a ser registradas agora — os números aparecem conforme os clientes forem concluindo marcos.";
    card.appendChild(p);
  }
  return card;
}

function renderDashboardAtrasados(clientes, tileId) {
  const atrasados = clientesComMarcoAtrasado(clientes);

  const tileValor = el(tileId || "tile-clientes-atrasados");
  if (tileValor) {
    tileValor.textContent = atrasados.length;
    tileValor.classList.toggle("stat-tile-valor-alerta", atrasados.length > 0);
  }

  const card = document.createElement("div");
  card.className = "insight-card";
  const h = document.createElement("h3");
  h.textContent = "Clientes com marco em atraso";
  card.appendChild(h);

  if (atrasados.length === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum cliente com marco atrasado no momento.";
    card.appendChild(p);
    return card;
  }

  // Resumo dos motivos (árvore de decisão do Playbook) — mostra o padrão da
  // carteira: onde os clientes estão travando.
  const porMotivo = {};
  atrasados.forEach((c) => {
    const m = motivoAtrasoAtual(c);
    const chave = m ? MOTIVOS_ATRASO[m.motivo].rotulo : "Sem motivo registrado";
    porMotivo[chave] = (porMotivo[chave] || 0) + 1;
  });
  const resumo = document.createElement("div");
  resumo.className = "motivos-resumo";
  Object.entries(porMotivo).sort((a, b) => b[1] - a[1]).forEach(([rotulo, qtd]) => {
    const chip = document.createElement("span");
    chip.className = `motivos-resumo-chip${rotulo === "Sem motivo registrado" ? " sem-motivo" : ""}`;
    chip.textContent = `${rotulo}: ${qtd}`;
    resumo.appendChild(chip);
  });
  card.appendChild(resumo);

  const LIMITE_VISIVEL = 6;
  const lista = document.createElement("div");
  lista.className = "lista-atrasados";
  atrasados.slice(0, LIMITE_VISIVEL).forEach((c) => {
    const item = document.createElement("div");
    item.className = "lista-atrasados-item";
    item.addEventListener("click", () => irParaFicha(c.idcentral));

    const nome = document.createElement("span");
    nome.className = "lista-atrasados-nome";
    nome.textContent = c.cliente || c.idcentral || "(sem nome)";
    const etapaSpan = document.createElement("span");
    etapaSpan.className = "lista-atrasados-etapa";
    etapaSpan.textContent = IMPLANTACAO_ETAPA_LABELS[c.etapa] || c.etapa;
    nome.appendChild(etapaSpan);
    const motivo = motivoAtrasoAtual(c);
    const motivoSpan = document.createElement("span");
    motivoSpan.className = `lista-atrasados-motivo${motivo ? "" : " sem-motivo"}`;
    motivoSpan.textContent = motivo ? MOTIVOS_ATRASO[motivo.motivo].rotulo : "sem motivo";
    nome.appendChild(motivoSpan);

    const dias = document.createElement("span");
    dias.className = "lista-atrasados-dias";
    dias.textContent = `${c.diasAtraso} dia${c.diasAtraso === 1 ? "" : "s"} de atraso`;

    item.appendChild(nome);
    item.appendChild(dias);
    lista.appendChild(item);
  });
  card.appendChild(lista);

  if (atrasados.length > LIMITE_VISIVEL) {
    const resto = atrasados.length - LIMITE_VISIVEL;
    const mais = document.createElement("div");
    mais.className = "lista-atrasados-mais";
    mais.textContent = `+ ${resto} outro${resto === 1 ? "" : "s"} cliente${resto === 1 ? "" : "s"} atrasado${resto === 1 ? "" : "s"}`;
    card.appendChild(mais);
  }
  return card;
}

function renderDashboardFunil(clientes) {
  const card = document.createElement("div");
  card.className = "insight-card";
  const h = document.createElement("h3");
  h.textContent = "Funil do Onboarding (marcos)";
  card.appendChild(h);

  const contagem = {};
  IMPLANTACAO_ETAPAS_ORDEM.forEach((e) => { contagem[e] = 0; });
  clientes.forEach((c) => {
    const etapa = IMPLANTACAO_ETAPAS_ORDEM.includes(c.etapa) ? c.etapa : "marco-1";
    contagem[etapa] += 1;
  });

  card.appendChild(construirBarraDistribuicao(IMPLANTACAO_ETAPAS_ORDEM, MARCO_COR, contagem, clientes.length, IMPLANTACAO_ETAPA_LABELS));
  return card;
}

// Dashboard de Onboarding: blocos de marcos (atraso, parados, tempo, funil).
// Só quem usa marcos (clienteUsaMarcos) — entrada direta em Ongoing não tem.
async function carregarDashboardOnboarding() {
  const insights = el("dashboard-onboarding-insights");
  insights.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    const r = await fetch("/api/clientes");
    const data = await parseJsonResponse(r);
    insights.innerHTML = "";
    if (!data.ok) return;
    const clientesMarcos = (data.clientes || []).filter((c) => !c.em_churn && clienteUsaMarcos(c));
    insights.appendChild(renderDashboardAtrasados(clientesMarcos));
    insights.appendChild(renderDashboardParados(clientesMarcos));
    insights.appendChild(renderDashboardTempoMarcos(clientesMarcos));
    insights.appendChild(renderDashboardFunil(clientesMarcos));
  } catch (err) {
    insights.innerHTML = "";
    console.error(err);
  }
}

// Carteira = mesma regra de contatos_sql.responsaveis_do_cliente: em
// implantação, Implantador e CS; nas outras fases, só o CS (por nome).
function clienteNaCarteira(c, nome) {
  // estagio "ongoing" nunca é implantação (contatos_sql.grupo_do_cliente).
  const implantacao = c.estagio !== "ongoing" && emImplantacao(c);
  const candidatos = implantacao ? [c.implantador, c.csm] : [c.csm];
  return candidatos.some((n) => (n || "").trim() === nome);
}

function renderDashboardFlags(clientes) {
  const card = document.createElement("div");
  card.className = "insight-card";
  const h = document.createElement("h3");
  h.textContent = "Flags de atenção · sua carteira";
  card.appendChild(h);

  const contagem = { "Yellow Flag": 0, "Red Flag": 0, "Black Flag": 0 };
  clientes.forEach((c) => { if (c.flag && contagem[c.flag] !== undefined) contagem[c.flag] += 1; });
  const total = contagem["Yellow Flag"] + contagem["Red Flag"] + contagem["Black Flag"];

  if (total === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum cliente seu com flag no momento.";
    card.appendChild(p);
    return card;
  }

  const linha = document.createElement("div");
  linha.className = "flags-resumo";
  [
    { flag: "Black Flag", classe: "tag-flag-black" },
    { flag: "Red Flag", classe: "tag-flag-red" },
    { flag: "Yellow Flag", classe: "tag-flag-yellow" },
  ].forEach(({ flag, classe }) => {
    if (!contagem[flag]) return;
    const item = document.createElement("span");
    item.className = `flag-resumo-item ${classe}`;
    item.textContent = `${flag}: ${contagem[flag]}`;
    linha.appendChild(item);
  });
  card.appendChild(linha);
  return card;
}

function renderDashboardVeiculosStatus(dashboardData) {
  const card = document.createElement("div");
  card.className = "insight-card";
  const h = document.createElement("h3");
  h.textContent = "Veículos por status (Migração)";
  card.appendChild(h);

  const total = dashboardData.total_veiculos || 0;
  if (total === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum veículo cadastrado em migração ainda.";
    card.appendChild(p);
    return card;
  }
  card.appendChild(construirBarraDistribuicao(STATUS_ORDEM, STATUS_COR, dashboardData.por_status || {}, total));
  return card;
}

