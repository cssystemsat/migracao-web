// --- DASHBOARD ---
const STATUS_COR = {
  Aguardando: "var(--azul)",
  Enviado: "var(--amarelo)",
  Migrado: "var(--verde)",
  Enviar: "var(--vermelho)",
  Cancelado: "var(--cinza-500)",
};
const STATUS_ORDEM = ["Aguardando", "Enviado", "Migrado", "Enviar", "Cancelado"];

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
    // moraram pro Dashboard de Onboarding (React, frontend/src/telas/implantacao/).
    montarColunaLateralDashboard();
    // Flags (2026-12-08): só a carteira do usuário logado.
    const eu = document.body.dataset.usuarioResponsavel || "";
    if (eu) insights.appendChild(renderDashboardFlags(clientes.filter((c) => !clienteCancelado(c) && clienteNaCarteira(c, eu))));
    insights.appendChild(renderDashboardVeiculosStatus(data));
  } catch (err) {
    // Silencioso — os tiles ficam com "–" e o resto do app continua normal.
  }
}

// --- MODAL DE LISTA (overlay-objetivo-clientes) ---------------------------
// Usado pelos cards de indicadores do Dashboard inicial (abrirListaKpi). Os
// Dashboards de Implantação e de Onboarding, que também usavam, viraram React
// em 2026-12-21 (frontend/src/telas/implantacao/, modal próprio ModalLista).
const overlayObjetivoClientes = el("overlay-objetivo-clientes");
const objetivoClientesTitulo = el("objetivo-clientes-titulo");
const objetivoClientesLista = el("objetivo-clientes-lista");

el("objetivo-clientes-fechar").addEventListener("click", () => {
  overlayObjetivoClientes.classList.add("hidden");
  overlayObjetivoClientes.querySelector(".modal").classList.remove("modal-kpi-lista");
});

// Tabela da lista: cada coluna é [chave_ou_funcao, título]; clicar na linha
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

