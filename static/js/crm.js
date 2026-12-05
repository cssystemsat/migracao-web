// --- CRM → NPS (avaliações da Wootric do período escolhido) ---
// Lê /api/nps (tabela local wootric_avaliacoes; a sincronização com a
// Wootric roda em segundo plano no servidor). Período: último mês (30 dias),
// últimos 3 meses (90) ou último ano (365). Variação dos cartões = período
// atual menos o período anterior de mesmo tamanho. Clicar numa avaliação de
// cliente cadastrado abre a Ficha dele.
const NPS_PERIODOS = {
  30: { titulo: "do último mês", anterior: "ao mês anterior" },
  90: { titulo: "dos últimos 3 meses", anterior: "aos 3 meses anteriores" },
  365: { titulo: "do último ano", anterior: "ao ano anterior" },
};
let npsDias = 30;
let npsSeq = 0; // descarta resposta atrasada quando o período muda no meio
// Filtro pelos cartões de cima: "nps" = todas; senão só aquela categoria.
// Roda no navegador sobre a lista já carregada (troca na hora).
let npsAvaliacoes = [];
let npsFiltro = "nps";
const NPS_CATEGORIA = (score) => (score <= 6 ? "detratores" : score <= 8 ? "passivos" : "promotores");

function npsClasseNota(score) {
  if (score <= 6) return "nps-nota-detrator";
  if (score <= 8) return "nps-nota-passivo";
  return "";
}

function npsFormatarNumero(valor, casas = 1) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas });
}

// `melhorSeSobe`: true (NPS/promotores), false (detratores), null (passivos, neutro).
function npsPintarVariacao(elemento, delta, sufixo, melhorSeSobe) {
  elemento.className = "nps-variacao";
  if (delta === null || delta === undefined || Number.isNaN(delta)) {
    elemento.textContent = "";
    return;
  }
  const arredondado = Math.round(delta * 10) / 10;
  if (arredondado === 0) {
    elemento.textContent = `= 0${sufixo}`;
    elemento.classList.add("nps-variacao-neutra");
    return;
  }
  const sobe = arredondado > 0;
  elemento.textContent = `${sobe ? "↗ +" : "↘ "}${npsFormatarNumero(arredondado)}${sufixo}`;
  elemento.title = `Comparado ${NPS_PERIODOS[npsDias].anterior}`;
  if (melhorSeSobe === null) elemento.classList.add("nps-variacao-neutra");
  else elemento.classList.add(sobe === melhorSeSobe ? "nps-variacao-boa" : "nps-variacao-ruim");
}

function npsRenderizarCartoes(atual, anterior) {
  const temAnterior = anterior && anterior.total > 0;
  el("nps-valor-nps").textContent = atual.nps === null ? "–" : String(atual.nps);
  el("nps-sub-nps").textContent = `${atual.total} avaliações`;
  npsPintarVariacao(el("nps-var-nps"), temAnterior && atual.nps !== null ? atual.nps - anterior.nps : null, "", true);
  [["detratores", false], ["passivos", null], ["promotores", true]].forEach(([chave, melhorSeSobe]) => {
    el(`nps-valor-${chave}`).textContent = String(atual[chave]);
    el(`nps-sub-${chave}`).textContent = `${npsFormatarNumero(atual[`pct_${chave}`])}% do total`;
    const delta = temAnterior && atual.total ? atual[`pct_${chave}`] - anterior[`pct_${chave}`] : null;
    npsPintarVariacao(el(`nps-var-${chave}`), delta, " p.p.", melhorSeSobe);
  });
}

function npsConstruirItem(a) {
  const item = document.createElement(a.cliente ? "button" : "div");
  if (a.cliente) {
    item.type = "button";
    item.title = "Abrir a Ficha do cliente";
    item.addEventListener("click", () => irParaFicha(a.cliente.idcentral));
  }
  item.className = "nps-item";

  const titulo = document.createElement("p");
  titulo.className = "nps-item-titulo";
  // Wootric não manda o nome da empresa — só dá pra mostrar o nome quando o
  // ID central bate com um cliente cadastrado no app.
  titulo.textContent = a.cliente ? a.cliente.nome : "Cliente não encontrado";
  if (!a.cliente) titulo.classList.add("nps-item-titulo-sem-cliente");

  const meta = document.createElement("p");
  meta.className = "nps-item-meta";
  const partes = [`ID central: ${a.idcentral}`];
  if (a.email) partes.push(a.email);
  if (a.cliente && responsavelExibido(a.cliente)) {
    partes.push(`${emImplantacao(a.cliente) ? "Implantador" : "CS"}: ${responsavelExibido(a.cliente)}`);
  }
  if (a.criado_em) {
    partes.push(`Recebida em ${new Date(a.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`);
  }
  meta.textContent = partes.join(" · ");

  const nota = document.createElement("span");
  nota.className = `nps-nota ${npsClasseNota(a.score)}`;
  const estrela = document.createElement("span");
  estrela.className = "material-symbols-outlined";
  estrela.textContent = "star";
  nota.append(estrela, document.createTextNode(`${a.score}/10`));

  const texto = document.createElement("p");
  texto.className = "nps-item-texto" + (a.texto ? "" : " nps-item-texto-vazio");
  texto.textContent = a.texto || "O cliente não deixou comentário.";

  item.append(titulo, meta, nota, texto);

  if (a.email) {
    const anterior = document.createElement("p");
    anterior.className = "nps-item-anterior";
    if (a.anterior) {
      const dataAnterior = new Date(a.anterior.criado_em).toLocaleDateString("pt-BR");
      const diff = a.score - a.anterior.score;
      const variacao = diff === 0 ? "mesma nota" : `${diff > 0 ? "+" : ""}${diff} ponto${Math.abs(diff) === 1 ? "" : "s"}`;
      anterior.textContent = `Avaliação anterior deste usuário: ${a.anterior.score}/10 em ${dataAnterior} (${variacao}).`;
    } else {
      anterior.textContent = "Primeira avaliação identificada para este usuário.";
    }
    item.appendChild(anterior);
  }
  return item;
}

// Filtros por CS e busca de cliente (2026-12-01). Com algum deles ativo, os
// cartões são recalculados só com as avaliações filtradas (sem variação vs.
// período anterior, que vem pronta do servidor sem filtro).
let npsFiltroCsm = "";
let npsBusca = "";
let npsResumoServidor = null;

function npsNormalizar(t) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function npsAvaliacoesFiltradas() {
  const termo = npsNormalizar(npsBusca.trim());
  return npsAvaliacoes.filter((a) => {
    // Responsável = mesma regra do resto do app: em implantação é o
    // implantador; depois, o CS.
    if (npsFiltroCsm && responsavelExibido(a.cliente) !== npsFiltroCsm) return false;
    if (!termo) return true;
    return npsNormalizar([a.cliente && a.cliente.nome, a.idcentral, a.email, a.texto].join(" ")).includes(termo);
  });
}

function npsAtualizarCartoesFiltrados() {
  if (!npsResumoServidor) return;
  if (!npsFiltroCsm && !npsBusca.trim()) {
    npsRenderizarCartoes(npsResumoServidor.atual, npsResumoServidor.anterior);
    return;
  }
  const base = npsAvaliacoesFiltradas();
  const total = base.length;
  const conta = (cat) => base.filter((a) => NPS_CATEGORIA(a.score) === cat).length;
  const det = conta("detratores"), pas = conta("passivos"), pro = conta("promotores");
  const pct = (n) => (total ? (n * 100) / total : 0);
  npsRenderizarCartoes({
    total, detratores: det, passivos: pas, promotores: pro,
    pct_detratores: pct(det), pct_passivos: pct(pas), pct_promotores: pct(pro),
    nps: total ? Math.round(pct(pro) - pct(det)) : null,
  }, null);
}

async function npsPopularFiltroCsm() {
  const sel = el("nps-filtro-csm");
  sel.value = npsFiltroCsm;
  await popularFiltroResponsaveis(sel, "cs", npsAvaliacoes.map((a) => responsavelExibido(a.cliente)), "Todos os responsáveis");
  sel.value = npsFiltroCsm;
  if (sel.value !== npsFiltroCsm) npsFiltroCsm = "";
}

el("nps-filtro-csm").addEventListener("change", (e) => {
  npsFiltroCsm = e.target.value;
  npsAtualizarCartoesFiltrados();
  npsRenderizarLista();
});
el("nps-busca").addEventListener("input", (e) => {
  npsBusca = e.target.value;
  npsAtualizarCartoesFiltrados();
  npsRenderizarLista();
});

function npsRenderizarLista() {
  const lista = el("nps-lista");
  const base = npsAvaliacoesFiltradas();
  const visiveis = npsFiltro === "nps" ? base : base.filter((a) => NPS_CATEGORIA(a.score) === npsFiltro);
  document.querySelectorAll("#tela-nps-crm .nps-cartao").forEach((cartao) => {
    const ativo = cartao.dataset.filtro === npsFiltro;
    cartao.classList.toggle("nps-cartao-ativo", ativo);
    cartao.setAttribute("aria-pressed", String(ativo));
  });
  el("nps-subtitulo").textContent = `${visiveis.length} ${visiveis.length === 1 ? "avaliação exibida" : "avaliações exibidas"} · mais recentes primeiro.`;
  lista.innerHTML = "";
  if (!visiveis.length) {
    const rotulo = { nps: "", detratores: "de detratores ", passivos: "de passivos ", promotores: "de promotores " }[npsFiltro];
    lista.appendChild(construirFichaHistoricoVazio(`Nenhuma avaliação ${rotulo}${NPS_PERIODOS[npsDias].titulo}`, ""));
    return;
  }
  visiveis.forEach((a) => lista.appendChild(npsConstruirItem(a)));
}

document.querySelectorAll("#tela-nps-crm .nps-cartao").forEach((cartao) => {
  cartao.addEventListener("click", () => {
    // Clicar de novo no filtro ativo volta pra todas.
    npsFiltro = cartao.dataset.filtro === npsFiltro ? "nps" : cartao.dataset.filtro;
    npsRenderizarLista();
  });
});

document.querySelectorAll("#tela-nps-crm .nps-periodo-btn").forEach((botao) => {
  botao.addEventListener("click", () => {
    const dias = Number(botao.dataset.dias);
    if (dias === npsDias) return;
    npsDias = dias;
    carregarNpsCrm();
  });
});

async function carregarNpsCrm() {
  const seq = ++npsSeq;
  const erro = el("nps-erro");
  erro.classList.add("hidden");
  el("nps-titulo").textContent = `Avaliações NPS ${NPS_PERIODOS[npsDias].titulo}`;
  document.querySelectorAll("#tela-nps-crm .nps-periodo-btn").forEach((b) => {
    const ativo = Number(b.dataset.dias) === npsDias;
    b.classList.toggle("ativo", ativo);
    b.setAttribute("aria-pressed", String(ativo));
  });
  el("nps-subtitulo").textContent = "Carregando...";
  try {
    const data = await parseJsonResponse(await fetch(`/api/nps?dias=${npsDias}`));
    if (seq !== npsSeq) return;
    if (!data.ok) throw new Error(data.error || "Falha ao carregar as avaliações de NPS.");
    npsAvaliacoes = data.avaliacoes || [];
    npsResumoServidor = { atual: data.atual, anterior: data.anterior };
    npsPopularFiltroCsm();
    npsAtualizarCartoesFiltrados();
    npsRenderizarLista();
  } catch (e) {
    if (seq !== npsSeq) return;
    erro.textContent = e.message;
    erro.classList.remove("hidden");
  }
}

function irParaFicha(idcentral) {
  if (!idcentral) return;
  if (telaNavAtual === "ficha" && fichaClienteAtual?.idcentral !== String(idcentral) && !podeSairDaAbaFicha()) return;
  // Origem = a tela de onde veio (qualquer uma da lateral, ou Minha conta);
  // de outra Ficha, mantém a origem dela; sem tela conhecida, CRM → Clientes.
  const origem = telaNavAtual === "ficha" ? fichaOrigem
    : (NAV_BOTOES[telaNavAtual] || telaNavAtual === "minha-conta") ? telaNavAtual
    : FICHA_ORIGEM_PADRAO;
  irParaTela("ficha", { idcentral, origem, sub: "geral" });
}

// --- FLAGS (CRM) — quadro de OCORRÊNCIAS de flag (2026-12-05) ---
// Cada cartão é uma ocorrência (models.Flag), não o cliente. A coluna é o
// status; arrastar muda o status; arrastar pra Resolvida abre o modal de
// encerramento (resolução + desfecho). Clicar no cartão abre o modal da
// ocorrência — componente único (abrirOcorrenciaFlag / abrirEncerrarFlag /
// abrirNovaFlag), reaproveitado pela Ficha.
const FLAGS_COLUNAS = [
  ["nova", "Nova Flag", "#f59e0b"],
  ["plano", "Plano de ação feito", "#0ea5e9"],
  ["tratativa", "Em tratativa", "#8b5cf6"],
  ["escalonar", "Precisa escalonar", "#f43f5e"],
  ["fora_setor", "Fora do setor", "#64748b"],
  ["resolvida", "Resolvida", "#10b981"],
];
const FLAGS_STATUS_ROTULO = Object.fromEntries(FLAGS_COLUNAS.map(([v, r]) => [v, r]));
const FLAGS_NIVEL_ROTULO = { yellow: "Yellow", red: "Red", black: "Black" };
const FLAGS_DESFECHO_ROTULO = { resolvida: "Resolvida", virou_churn: "Virou churn", cancelada: "Cancelada" };
let flagsOcorrencias = [];
let flagsUsuarioId = null;

// "12d" ou "~12d" quando a data de abertura é aproximada (flags migradas).
function flagDiasTexto(f) {
  return `${f.data_aproximada ? "~" : ""}${f.dias_em_flag}d`;
}

function flagDataBR(iso, comHora = false) {
  if (!iso) return "—";
  const d = new Date(iso);
  const data = d.toLocaleDateString("pt-BR");
  return comHora ? `${data} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : data;
}

function flagBadge(nivel) {
  const b = document.createElement("span");
  b.className = `flags-badge flags-badge-${nivel}`;
  b.textContent = FLAGS_NIVEL_ROTULO[nivel] || nivel;
  return b;
}

async function flagApi(url, metodo = "GET", corpo) {
  const opcoes = { method: metodo };
  if (corpo !== undefined) {
    opcoes.headers = { "Content-Type": "application/json" };
    opcoes.body = JSON.stringify(corpo);
  }
  const data = await parseJsonResponse(await fetch(url, opcoes));
  if (!data.ok) throw new Error(data.error || "Falha na operação.");
  return data;
}

async function carregarFlagsCrm() {
  const erro = el("flags-erro");
  erro.classList.add("hidden");
  try {
    const data = await flagApi("/api/flags");
    flagsOcorrencias = data.flags || [];
    flagsUsuarioId = data.usuario_id;
    const popular = (id, valores, todos) => {
      const sel = el(id);
      const atual = sel.value;
      sel.innerHTML = `<option value="">${todos}</option>`;
      [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")).forEach((v) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = v;
        sel.appendChild(o);
      });
      sel.value = [...sel.options].some((o) => o.value === atual) ? atual : "";
    };
    popularFiltroResponsaveis(el("flags-filtro-csm"), "cs", flagsOcorrencias.map((f) => f.cliente.csm), "Todos");
    popular("flags-filtro-persona", flagsOcorrencias.map((f) => f.cliente.persona), "Todas");
    el("flags-nova").classList.toggle("hidden", !podeOperarFicha());
    renderizarFlags();
  } catch (e) {
    erro.textContent = e.message;
    erro.classList.remove("hidden");
  }
}

function flagsFiltrados() {
  const csm = el("flags-filtro-csm").value;
  const flag = el("flags-filtro-flag").value;
  const persona = el("flags-filtro-persona").value;
  const fase = el("flags-filtro-fase").value;
  const acompanho = el("flags-filtro-acompanho").checked;
  return flagsOcorrencias.filter((f) =>
    (!fase || normalizarFase(f.cliente.estagio) === fase)
    && (!csm || f.cliente.csm === csm)
    && (!flag || f.flag === flag)
    && (!persona || f.cliente.persona === persona)
    && (!acompanho || (f.acompanhantes || []).some((a) => a.id === flagsUsuarioId)));
}

function flagsMontarCartao(f) {
  const card = document.createElement("div");
  card.className = "flags-card" + (f.aberta ? "" : " encerrada");
  card.draggable = f.aberta && podeOperarFicha();
  card.dataset.id = f.id;
  card.title = "Abrir a ocorrência";
  card.addEventListener("dragstart", (e) => {
    e.dataTransfer.setData("text/plain", String(f.id));
    card.classList.add("arrastando");
  });
  card.addEventListener("dragend", () => card.classList.remove("arrastando"));
  card.addEventListener("click", () => abrirOcorrenciaFlag(f.id, { aoMudar: carregarFlagsCrm }));

  const topo = document.createElement("div");
  topo.className = "flags-card-topo";
  const nome = document.createElement("button");
  nome.type = "button";
  nome.className = "flags-card-nome";
  nome.textContent = f.cliente.nome;
  nome.title = "Abrir a Ficha do cliente";
  nome.addEventListener("click", (e) => { e.stopPropagation(); irParaFicha(f.cliente.idcentral); });
  topo.append(nome, flagBadge(f.nivel));

  const problema = document.createElement("p");
  problema.className = "flags-card-problema";
  problema.textContent = f.problema;

  const dias = document.createElement("div");
  dias.className = "flags-card-dias";
  const pilula = (icone, texto, titulo, extra = "") => {
    const s = document.createElement("span");
    s.className = `flags-card-pilula ${extra}`.trim();
    s.title = titulo;
    s.innerHTML = '<span class="material-symbols-outlined"></span><span></span>';
    s.firstChild.textContent = icone;
    s.lastChild.textContent = texto;
    return s;
  };
  const tituloDias = f.data_aproximada
    ? "Dias em flag (data de abertura aproximada — corrija no detalhe)"
    : "Dias em flag";
  if (f.aberta) {
    dias.append(
      pilula("flag", `${flagDiasTexto(f)} em flag`, tituloDias),
      pilula("hourglass_top", `${f.dias_no_status}d no status`, "Dias no status atual"),
    );
  } else {
    dias.append(
      pilula("check_circle", FLAGS_DESFECHO_ROTULO[f.desfecho] || f.desfecho, `Encerrada em ${flagDataBR(f.encerrada_em)}`,
        `desfecho-${f.desfecho}`),
      pilula("flag", `durou ${flagDiasTexto(f)}`, tituloDias),
    );
  }

  const info = document.createElement("p");
  info.className = "flags-card-csm";
  info.textContent = `CSM: ${f.cliente.csm || f.responsavel_nome || "-"}`;

  card.append(topo, problema, dias, info);
  if (f.prazo && f.aberta) {
    const vencido = f.prazo < new Date().toISOString().slice(0, 10);
    const prazo = document.createElement("p");
    prazo.className = "flags-card-prazo" + (vencido ? " vencido" : "");
    prazo.innerHTML = '<span class="material-symbols-outlined">calendar_month</span><span></span>';
    prazo.lastChild.textContent = `Prazo: ${formatarDataBRSimples(f.prazo)}${vencido ? " (vencido)" : ""}`;
    card.appendChild(prazo);
  }
  return card;
}

function flagsOrdenarColuna(chave, lista) {
  if (chave === "resolvida") {
    return lista.sort((a, b) => String(b.encerrada_em).localeCompare(String(a.encerrada_em)));
  }
  // Mais dias em flag primeiro; empate -> mais dias no status.
  return lista.sort((a, b) => (b.dias_em_flag - a.dias_em_flag) || (b.dias_no_status - a.dias_no_status));
}

function renderizarFlags() {
  const board = el("flags-board");
  const visiveis = flagsFiltrados();
  el("flags-contagem").textContent = `${visiveis.length} de ${flagsOcorrencias.length} cards`;
  board.innerHTML = "";
  FLAGS_COLUNAS.forEach(([chave, rotulo, cor]) => {
    const doStatus = flagsOrdenarColuna(chave, visiveis.filter((f) => f.status === chave));
    const col = document.createElement("section");
    col.className = "flags-coluna";
    col.style.setProperty("--flags-cor", cor);
    const cab = document.createElement("header");
    cab.className = "flags-coluna-cabecalho";
    cab.innerHTML = "<h3></h3><span></span>";
    cab.firstChild.textContent = chave === "resolvida" ? `${rotulo} · 30 dias` : rotulo;
    cab.lastChild.textContent = String(doStatus.length);
    const lista = document.createElement("div");
    lista.className = "flags-coluna-lista";
    doStatus.forEach((f) => lista.appendChild(flagsMontarCartao(f)));
    if (!doStatus.length) lista.innerHTML = '<p class="flags-vazio">Nenhuma flag</p>';
    col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("alvo"); });
    col.addEventListener("dragleave", () => col.classList.remove("alvo"));
    col.addEventListener("drop", (e) => {
      e.preventDefault();
      col.classList.remove("alvo");
      const f = flagsOcorrencias.find((x) => String(x.id) === e.dataTransfer.getData("text/plain"));
      if (!f || !f.aberta || f.status === chave) return;
      if (chave === "resolvida") abrirEncerrarFlag(f, carregarFlagsCrm);
      else flagsMudarStatus(f, chave);
    });
    col.append(cab, lista);
    board.appendChild(col);
  });
}

async function flagsMudarStatus(f, status) {
  try {
    const { flag } = await flagApi(`/api/flags/${f.id}/status`, "PUT", { status });
    Object.assign(f, { status: flag.status, status_desde: flag.status_desde, dias_no_status: flag.dias_no_status });
    renderizarFlags();
  } catch (e) {
    alert(e.message);
  }
}

// --- Componente: modal da ocorrência ---------------------------------------
let flagAtual = null;
let flagAoMudar = null;
let flagUsuariosOpcoes = null;

async function flagGarantirUsuarios() {
  if (flagUsuariosOpcoes) return flagUsuariosOpcoes;
  const data = await flagApi("/api/app-usuarios/opcoes");
  flagUsuariosOpcoes = data.usuarios || [];
  return flagUsuariosOpcoes;
}

function flagRenderUsuarios(container, selecionados) {
  container.innerHTML = "";
  const marcados = new Set(selecionados);
  (flagUsuariosOpcoes || []).forEach((u) => {
    const lbl = document.createElement("label");
    lbl.className = "flag-usuario-opcao";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = u.id;
    cb.checked = marcados.has(u.id);
    lbl.append(cb, document.createTextNode(` ${u.nome || "(sem nome)"}`));
    container.appendChild(lbl);
  });
  if (!container.children.length) container.innerHTML = '<p class="flags-vazio">Nenhum usuário.</p>';
}

function flagUsuariosMarcados(container) {
  return [...container.querySelectorAll("input[type=checkbox]:checked")].map((cb) => cb.value);
}

function flagMostrarErro(id, msg) {
  const p = el(id);
  p.textContent = msg || "";
  p.classList.toggle("hidden", !msg);
}

async function abrirOcorrenciaFlag(flagId, { aoMudar } = {}) {
  flagAoMudar = aoMudar || null;
  try {
    const { flag } = await flagApi(`/api/flags/${flagId}`);
    flagAtual = flag;
    flagMostrarErro("flag-modal-erro", "");
    el("flag-correcao-data").classList.add("hidden");
    el("flag-notificar-painel").classList.add("hidden");
    el("flag-acomp-escolha").classList.add("hidden");
    renderizarOcorrenciaFlag();
    el("overlay-flag").classList.remove("hidden");
  } catch (e) {
    alert(e.message);
  }
}

async function flagRecarregar() {
  const { flag } = await flagApi(`/api/flags/${flagAtual.id}`);
  flagAtual = flag;
  renderizarOcorrenciaFlag();
  if (flagAoMudar) flagAoMudar(flag);
}

// Executa uma ação do modal: erro aparece no topo do modal.
async function flagAcao(fn) {
  flagMostrarErro("flag-modal-erro", "");
  try {
    await fn();
    await flagRecarregar();
    return true;
  } catch (e) {
    flagMostrarErro("flag-modal-erro", e.message);
    return false;
  }
}

const FLAG_EVENTO_TITULO = {
  abertura: (e) => `Flag aberta como ${FLAGS_NIVEL_ROTULO[e.para] || e.para}`,
  mudou_nivel: (e) => `Nível: ${FLAGS_NIVEL_ROTULO[e.de] || e.de} → ${FLAGS_NIVEL_ROTULO[e.para] || e.para}`,
  mudou_status: (e) => `Status: ${FLAGS_STATUS_ROTULO[e.de] || e.de} → ${FLAGS_STATUS_ROTULO[e.para] || e.para}`,
  nota: () => "Nota",
  data_corrigida: (e) => {
    const [data, ...resto] = String(e.de).split(" ");
    const de = `${formatarDataBRSimples(data) || data}${resto.length ? ` ${resto.join(" ")}` : ""}`;
    return `Data de abertura corrigida: ${de} → ${formatarDataBRSimples(e.para) || e.para}`;
  },
  notificacao: (e) => `Notificou ${e.para}`,
  encerramento: (e) => `Encerrada · ${FLAGS_DESFECHO_ROTULO[e.para] || e.para}`,
  churn_desfeito: () => "Churn desfeito",
  responsavel: (e) => `Responsável: ${e.de || "—"} → ${e.para}`,
};

function renderizarOcorrenciaFlag() {
  const f = flagAtual;
  const pode = podeOperarFicha();
  const editavel = pode && f.aberta;

  const titulo = el("flag-modal-titulo");
  titulo.innerHTML = "";
  const nome = document.createElement("span");
  nome.textContent = f.cliente ? f.cliente.nome : "Flag";
  titulo.append(flagBadge(f.nivel), nome);

  // Metadados
  const meta = el("flag-meta");
  meta.innerHTML = "";
  const item = (rotulo, conteudo) => {
    const dt = document.createElement("dt");
    dt.textContent = rotulo;
    const dd = document.createElement("dd");
    if (typeof conteudo === "string") dd.textContent = conteudo;
    else dd.appendChild(conteudo);
    meta.append(dt, dd);
    return dd;
  };
  if (editavel) {
    const sel = document.createElement("select");
    sel.id = "flag-status-sel";
    FLAGS_COLUNAS.filter(([v]) => v !== "resolvida").forEach(([v, r]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = r;
      sel.appendChild(o);
    });
    sel.value = f.status;
    sel.addEventListener("change", () => flagAcao(() => flagApi(`/api/flags/${f.id}/status`, "PUT", { status: sel.value })));
    item("Status", sel);
  } else {
    item("Status", FLAGS_STATUS_ROTULO[f.status] || f.status);
  }
  const abertura = item("Aberta em", `${f.data_aproximada ? "~" : ""}${flagDataBR(f.aberta_em)}${f.data_aproximada ? " (aproximada)" : ""}`);
  if (pode) {
    const corrigir = document.createElement("button");
    corrigir.type = "button";
    corrigir.className = "btn-link-inline";
    corrigir.textContent = "corrigir";
    corrigir.addEventListener("click", () => {
      el("flag-data-abertura").value = String(f.aberta_em).slice(0, 10);
      el("flag-correcao-data").classList.remove("hidden");
    });
    abertura.appendChild(corrigir);
  }
  item(f.aberta ? "Dias em flag" : "Duração", flagDiasTexto(f));
  if (f.aberta) item("Dias no status", `${f.dias_no_status}d`);
  item("Responsável (CSM)", f.responsavel_nome || "—");
  item("Aberta por", f.aberta_por_nome || "—");
  if (f.caminho && f.caminho.includes(">")) {
    item("Caminho", f.caminho.split(">").map((p) => FLAGS_NIVEL_ROTULO[p] || (p === "churn" ? "Churn" : FLAGS_DESFECHO_ROTULO[p] || p)).join(" → "));
  }

  // Encerramento
  const enc = el("flag-encerramento");
  enc.classList.toggle("hidden", f.aberta);
  enc.innerHTML = "";
  if (!f.aberta) {
    const h = document.createElement("strong");
    h.textContent = `Encerrada em ${flagDataBR(f.encerrada_em)} · ${FLAGS_DESFECHO_ROTULO[f.desfecho] || f.desfecho}`;
    const p = document.createElement("p");
    p.textContent = f.resolucao || "Sem descrição da resolução.";
    enc.append(h, p);
  }

  // Detalhes
  el("flag-problema").value = f.problema;
  el("flag-plano").value = f.plano_acao || "";
  el("flag-prazo").value = f.prazo || "";
  ["flag-problema", "flag-plano", "flag-prazo", "flag-salvar"].forEach((id) => { el(id).disabled = !pode; });

  // Acompanhantes
  const acomp = el("flag-acompanhantes");
  acomp.innerHTML = "";
  (f.acompanhantes || []).forEach((a) => {
    const chip = document.createElement("span");
    chip.className = "flag-chip";
    chip.textContent = a.nome;
    acomp.appendChild(chip);
  });
  if (!(f.acompanhantes || []).length) acomp.innerHTML = '<span class="flags-vazio">Ninguém acompanhando.</span>';
  el("flag-acomp-editar").classList.toggle("hidden", !pode);

  // Linha do tempo (mais recente primeiro)
  const tl = el("flag-timeline");
  tl.innerHTML = "";
  [...(f.eventos || [])].reverse().forEach((ev) => {
    const li = document.createElement("li");
    li.className = `flag-evento flag-evento-${ev.tipo}`;
    const cab = document.createElement("div");
    cab.className = "flag-evento-cab";
    const t = document.createElement("strong");
    t.textContent = (FLAG_EVENTO_TITULO[ev.tipo] || (() => ev.tipo))(ev);
    const quando = document.createElement("small");
    quando.textContent = `${flagDataBR(ev.data, true)}${ev.autor_nome ? ` · ${ev.autor_nome}` : ""}`;
    cab.append(t, quando);
    li.appendChild(cab);
    if (ev.texto) {
      const p = document.createElement("p");
      p.textContent = ev.texto;
      li.appendChild(p);
    }
    tl.appendChild(li);
  });
  el("form-flag-nota").classList.toggle("hidden", !pode);

  // Ações
  el("flag-nivel").value = f.nivel;
  el("flag-nivel").closest("label").classList.toggle("hidden", !editavel);
  el("flag-encerrar").classList.toggle("hidden", !editavel);
  el("flag-abrir-ficha").classList.toggle("hidden", !f.cliente);
  el("flag-notificar").classList.toggle("hidden", !pode);
}

function fecharOcorrenciaFlag() {
  el("overlay-flag").classList.add("hidden");
}

el("flag-modal-fechar").addEventListener("click", fecharOcorrenciaFlag);
el("overlay-flag").addEventListener("keydown", (e) => { if (e.key === "Escape") fecharOcorrenciaFlag(); });
el("form-flag").addEventListener("submit", (e) => {
  e.preventDefault();
  flagAcao(() => flagApi(`/api/flags/${flagAtual.id}`, "PUT", {
    problema: el("flag-problema").value, plano_acao: el("flag-plano").value, prazo: el("flag-prazo").value,
  }));
});
el("flag-data-salvar").addEventListener("click", async () => {
  const ok = await flagAcao(() => flagApi(`/api/flags/${flagAtual.id}/data-abertura`, "PUT", { data: el("flag-data-abertura").value }));
  if (ok) el("flag-correcao-data").classList.add("hidden");
});
el("flag-data-cancelar").addEventListener("click", () => el("flag-correcao-data").classList.add("hidden"));
el("flag-acomp-editar").addEventListener("click", async () => {
  try {
    await flagGarantirUsuarios();
  } catch (e) {
    return flagMostrarErro("flag-modal-erro", e.message);
  }
  flagRenderUsuarios(el("flag-acomp-lista"), (flagAtual.acompanhantes || []).map((a) => a.id));
  el("flag-acomp-escolha").classList.remove("hidden");
});
el("flag-acomp-cancelar").addEventListener("click", () => el("flag-acomp-escolha").classList.add("hidden"));
el("flag-acomp-salvar").addEventListener("click", async () => {
  const ok = await flagAcao(() => flagApi(`/api/flags/${flagAtual.id}/acompanhantes`, "PUT", {
    usuario_ids: flagUsuariosMarcados(el("flag-acomp-lista")),
  }));
  if (ok) el("flag-acomp-escolha").classList.add("hidden");
});
el("form-flag-nota").addEventListener("submit", async (e) => {
  e.preventDefault();
  const texto = el("flag-nota-texto").value.trim();
  if (!texto) return;
  const ok = await flagAcao(() => flagApi(`/api/flags/${flagAtual.id}/notas`, "POST", { texto }));
  if (ok) el("flag-nota-texto").value = "";
});
el("flag-nivel").addEventListener("change", () => {
  const nivel = el("flag-nivel").value;
  if (nivel === flagAtual.nivel) return;
  const acao = ["yellow", "red", "black"].indexOf(nivel) > ["yellow", "red", "black"].indexOf(flagAtual.nivel) ? "Escalar" : "Rebaixar";
  if (!confirm(`${acao} a flag para ${FLAGS_NIVEL_ROTULO[nivel]}?`)) {
    el("flag-nivel").value = flagAtual.nivel;
    return;
  }
  flagAcao(() => flagApi(`/api/flags/${flagAtual.id}/nivel`, "PUT", { nivel }));
});
el("flag-encerrar").addEventListener("click", () => abrirEncerrarFlag(flagAtual, () => flagRecarregar()));
el("flag-notificar").addEventListener("click", async () => {
  try {
    await flagGarantirUsuarios();
  } catch (e) {
    return flagMostrarErro("flag-modal-erro", e.message);
  }
  flagRenderUsuarios(el("flag-notificar-lista"), (flagAtual.acompanhantes || []).map((a) => a.id));
  el("flag-notificar-mensagem").value = "";
  el("flag-notificar-painel").classList.remove("hidden");
  el("flag-notificar-mensagem").focus();
});
el("flag-notificar-cancelar").addEventListener("click", () => el("flag-notificar-painel").classList.add("hidden"));
el("flag-notificar-enviar").addEventListener("click", async () => {
  const usuario_ids = flagUsuariosMarcados(el("flag-notificar-lista"));
  const mensagem = el("flag-notificar-mensagem").value.trim();
  if (!usuario_ids.length) return flagMostrarErro("flag-modal-erro", "Escolha ao menos uma pessoa.");
  if (!mensagem) return flagMostrarErro("flag-modal-erro", "Escreva uma mensagem curta.");
  const ok = await flagAcao(() => flagApi(`/api/flags/${flagAtual.id}/notificar`, "POST", { usuario_ids, mensagem }));
  if (ok) el("flag-notificar-painel").classList.add("hidden");
});
el("flag-abrir-ficha").addEventListener("click", () => {
  fecharOcorrenciaFlag();
  if (flagAtual && flagAtual.cliente) irParaFicha(flagAtual.cliente.idcentral);
});

// --- Componente: encerrar flag (caminho único: quadro e Ficha) -------------
let flagEncerrando = null;
let flagAoEncerrar = null;

function abrirEncerrarFlag(f, aoEncerrar) {
  flagEncerrando = f;
  flagAoEncerrar = aoEncerrar || null;
  const nomeCliente = f.cliente ? f.cliente.nome : "";
  el("flag-encerrar-cliente").textContent = `${nomeCliente} · ${FLAGS_NIVEL_ROTULO[f.nivel]} Flag · ${flagDiasTexto(f)} em flag`;
  el("form-flag-encerrar").querySelector('input[value="resolvida"]').checked = true;
  el("flag-encerrar-resolucao").value = "";
  flagMostrarErro("flag-encerrar-erro", "");
  el("overlay-flag-encerrar").classList.remove("hidden");
  el("flag-encerrar-resolucao").focus();
}

function fecharEncerrarFlag() {
  el("overlay-flag-encerrar").classList.add("hidden");
}

el("flag-encerrar-fechar").addEventListener("click", fecharEncerrarFlag);
el("overlay-flag-encerrar").addEventListener("keydown", (e) => { if (e.key === "Escape") fecharEncerrarFlag(); });
el("form-flag-encerrar").addEventListener("submit", async (e) => {
  e.preventDefault();
  const desfecho = el("form-flag-encerrar").querySelector('input[name="flag-desfecho"]:checked').value;
  try {
    const { flag } = await flagApi(`/api/flags/${flagEncerrando.id}/encerrar`, "POST", {
      desfecho, resolucao: el("flag-encerrar-resolucao").value,
    });
    fecharEncerrarFlag();
    if (flagAoEncerrar) flagAoEncerrar(flag);
    // "Virou churn" só fica na flag; em seguida abre o cancelamento do
    // cliente (dá pra fechar sem registrar). Cliente já cancelado: não abre.
    if (desfecho === "virou_churn" && flag.cliente_id) {
      abrirFormularioChurn(flag.cliente_id, { aoSalvar: () => aposChurnVindoDaFlag(flag.cliente_id), somenteSeAtivo: true });
    }
  } catch (err) {
    flagMostrarErro("flag-encerrar-erro", err.message);
  }
});

// --- Componente: registro de churn (cancelamento) do cliente ----------------
// Um formulário só (2026-12-05) pro "⋯" da Ficha, a tag "Cancelado em …" e a
// flag encerrada como "Virou churn". Cliente ativo -> registra; já cancelado
// -> edita. Perfil Visualização abre só leitura. O "tipo" (fase) é do
// servidor: mostrado, nunca enviado.
const CHURN_CAMPOS_TEXTO = {
  motivo_cancelamento: "churn-motivo-cancelamento",
  motivo_cliente: "churn-motivo-cliente",
  motivo_csm: "churn-motivo-csm",
  motivo_financeiro: "churn-motivo-financeiro",
  motivo_comercial: "churn-motivo-comercial",
};
let churnClienteId = null;
let churnAoSalvar = null;

async function abrirFormularioChurn(clienteId, { aoSalvar, somenteSeAtivo = false } = {}) {
  let dados;
  try {
    dados = await flagApi(`/api/clientes/${clienteId}/churn`);
  } catch (e) {
    alert(e.message);
    return;
  }
  const { cliente, fase, churn } = dados;
  if (churn && somenteSeAtivo) return;
  const soLeitura = !podeOperarFicha();
  churnClienteId = clienteId;
  churnAoSalvar = aoSalvar || null;

  el("churn-titulo").textContent = !churn ? "Registrar cancelamento" : (soLeitura ? "Cancelamento" : "Editar cancelamento");
  el("churn-salvar").textContent = churn ? "Salvar alterações" : "Registrar cancelamento";
  el("churn-salvar").classList.toggle("hidden", soLeitura);
  el("churn-fechar").textContent = soLeitura ? "Fechar" : "Cancelar";
  el("churn-cliente").textContent = cliente.idcentral ? `${cliente.nome} · IdCentral ${cliente.idcentral}` : cliente.nome;
  el("churn-data-saida").value = churn ? churn.data_saida : dataLocalIsoDe(Date.now());
  el("churn-fase").value = (churn ? churn.tipo : fase) || "";
  Object.entries(CHURN_CAMPOS_TEXTO).forEach(([campo, id]) => { el(id).value = churn ? churn[campo] || "" : ""; });
  el("churn-boleto-valor").value = churn && churn.boleto_valor != null ? churn.boleto_valor : "";
  el("form-churn").querySelectorAll("input:not([readonly]), textarea").forEach((c) => { c.disabled = soLeitura; });

  const registrado = el("churn-registrado");
  registrado.classList.toggle("hidden", !churn);
  if (churn) {
    const quando = formatarDataBRSimples(String(churn.registrado_em || "").slice(0, 10));
    registrado.textContent = `Registrado por ${churn.registrado_por || "—"}${quando ? ` em ${quando}` : ""}`;
  }
  flagMostrarErro("churn-erro", "");
  el("overlay-churn").classList.remove("hidden");
  (soLeitura ? el("churn-fechar") : el("churn-motivo-cancelamento")).focus();
}

function fecharFormularioChurn() {
  el("overlay-churn").classList.add("hidden");
}

// Listas ativas filtram por em_churn: acerta o cache sem recarregar tudo.
function churnMarcarNoCache(clienteId, emChurn) {
  const c = implantacaoClientesCache.find((x) => x.id === clienteId);
  if (c) c.em_churn = emChurn;
}

async function desfazerChurn(clienteId, nomeCliente, aoDesfazer) {
  if (!confirm(`Desfazer o cancelamento de "${nomeCliente}"?\n\nO cliente volta a ser ativo. A flag encerrada como "virou churn" não reabre.`)) return;
  try {
    await flagApi(`/api/clientes/${clienteId}/churn`, "DELETE");
    churnMarcarNoCache(clienteId, false);
    if (aoDesfazer) aoDesfazer();
  } catch (e) {
    alert(e.message);
  }
}

// Depois de registrar/editar/desfazer na Ficha: recarrega a ficha na aba atual.
function fichaRecarregarAposChurn() {
  const atual = fichaClienteAtual;
  if (!atual || !atual.idcentral) return;
  fichaClienteCache.delete(atual.idcentral);
  carregarFichaCliente(atual.idcentral, fichaAbaAtual);
}

// Vindo da flag (quadro de Flags ou Ficha): recarrega só a tela que está
// aberta — a Ficha nunca é recarregada em segundo plano (mexe em título/rota).
function aposChurnVindoDaFlag(clienteId) {
  if (!el("tela-flags-crm").classList.contains("hidden")) {
    carregarFlagsCrm();
    return;
  }
  const atual = fichaClienteAtual;
  if (!el("tela-ficha-cliente").classList.contains("hidden") && atual && atual.implantacao && atual.implantacao.id === clienteId) {
    fichaRecarregarAposChurn();
  }
}

el("churn-fechar").addEventListener("click", fecharFormularioChurn);
el("overlay-churn").addEventListener("keydown", (e) => { if (e.key === "Escape") fecharFormularioChurn(); });
el("form-churn").addEventListener("submit", async (e) => {
  e.preventDefault();
  const corpo = { data_saida: el("churn-data-saida").value, boleto_valor: el("churn-boleto-valor").value };
  Object.entries(CHURN_CAMPOS_TEXTO).forEach(([campo, id]) => { corpo[campo] = el(id).value; });
  const btn = el("churn-salvar");
  btn.disabled = true;
  try {
    const { churn } = await flagApi(`/api/clientes/${churnClienteId}/churn`, "PUT", corpo);
    fecharFormularioChurn();
    churnMarcarNoCache(churnClienteId, true);
    if (churnAoSalvar) churnAoSalvar(churn);
  } catch (err) {
    flagMostrarErro("churn-erro", err.message);
  } finally {
    btn.disabled = false;
  }
});

// --- Componente: nova flag ----------------------------------------------------
let flagNovaClienteFixo = null;
let flagNovaAoCriar = null;
let flagNovaClientesMapa = {};

async function flagNovaCarregarClientes() {
  const data = await flagApi("/api/clientes");
  const lista = el("flag-nova-clientes");
  lista.innerHTML = "";
  flagNovaClientesMapa = {};
  (data.clientes || []).filter((c) => !c.em_churn).forEach((c) => {
    const rotulo = `${c.cliente} (${c.idcentral})`;
    flagNovaClientesMapa[rotulo] = c;
    const o = document.createElement("option");
    o.value = rotulo;
    lista.appendChild(o);
  });
}

function flagNovaClienteEscolhido() {
  return flagNovaClienteFixo || flagNovaClientesMapa[el("flag-nova-cliente").value.trim()] || null;
}

async function flagNovaSugerirAcompanhantes() {
  const c = flagNovaClienteEscolhido();
  if (!c) return;
  try {
    const data = await flagApi(`/api/clientes/${c.id}/flags/sugestao-acompanhantes`);
    flagRenderUsuarios(el("flag-nova-acomp"), data.usuario_ids || []);
  } catch (e) {
    // Sem sugestão: a lista continua editável manualmente.
  }
}

// `cliente` opcional ({id, cliente, idcentral}) — vindo da Ficha, o campo de
// busca some e o cliente já fica escolhido.
async function abrirNovaFlag({ cliente = null, aoCriar = null } = {}) {
  flagNovaClienteFixo = cliente;
  flagNovaAoCriar = aoCriar;
  el("flag-nova-campo-cliente").classList.toggle("hidden", !!cliente);
  el("flag-nova-titulo").textContent = cliente ? `Nova flag · ${cliente.cliente}` : "Nova flag";
  el("flag-nova-cliente").value = "";
  el("flag-nova-nivel").value = "yellow";
  el("flag-nova-problema").value = "";
  flagMostrarErro("flag-nova-erro", "");
  try {
    await Promise.all([flagGarantirUsuarios(), cliente ? null : flagNovaCarregarClientes()]);
  } catch (e) {
    flagMostrarErro("flag-nova-erro", e.message);
  }
  flagRenderUsuarios(el("flag-nova-acomp"), []);
  el("overlay-flag-nova").classList.remove("hidden");
  if (cliente) {
    flagNovaSugerirAcompanhantes();
    el("flag-nova-problema").focus();
  } else {
    el("flag-nova-cliente").focus();
  }
}

function fecharNovaFlag() {
  el("overlay-flag-nova").classList.add("hidden");
}

el("flag-nova-fechar").addEventListener("click", fecharNovaFlag);
el("overlay-flag-nova").addEventListener("keydown", (e) => { if (e.key === "Escape") fecharNovaFlag(); });
el("flag-nova-cliente").addEventListener("change", flagNovaSugerirAcompanhantes);
el("form-flag-nova").addEventListener("submit", async (e) => {
  e.preventDefault();
  const c = flagNovaClienteEscolhido();
  if (!c) return flagMostrarErro("flag-nova-erro", "Escolha o cliente na lista.");
  const botao = el("flag-nova-salvar");
  botao.disabled = true;
  try {
    const { flag } = await flagApi("/api/flags", "POST", {
      cliente_id: c.id,
      nivel: el("flag-nova-nivel").value,
      problema: el("flag-nova-problema").value,
      acompanhantes: flagUsuariosMarcados(el("flag-nova-acomp")),
    });
    fecharNovaFlag();
    if (flagNovaAoCriar) flagNovaAoCriar(flag);
  } catch (err) {
    flagMostrarErro("flag-nova-erro", err.message);
  } finally {
    botao.disabled = false;
  }
});

["flags-filtro-fase", "flags-filtro-csm", "flags-filtro-flag", "flags-filtro-persona",
  "flags-filtro-acompanho"].forEach((id) => el(id).addEventListener("change", renderizarFlags));
el("flags-atualizar").addEventListener("click", carregarFlagsCrm);
el("flags-nova").addEventListener("click", () => abrirNovaFlag({ aoCriar: carregarFlagsCrm }));

// --- CRM: Dashboard CRM e lista de Clientes (todos os estágios) ---
const CRM_ESTAGIO_CORES = {
  implantacao: "var(--amarelo-escuro)",
  onboarding: "var(--violeta)",
  ongoing: "var(--verde)",
};

function construirRankingSimples(contagens, limite) {
  const wrap = document.createElement("div");
  wrap.className = "status-legenda";
  const entradas = Object.entries(contagens).sort((a, b) => b[1] - a[1]).slice(0, limite || 8);
  if (!entradas.length) {
    wrap.textContent = "Sem dados.";
    return wrap;
  }
  entradas.forEach(([nome, qtd]) => {
    const item = document.createElement("div");
    item.className = "status-legenda-item";
    const nomeSpan = document.createElement("span");
    nomeSpan.textContent = nome;
    const valor = document.createElement("span");
    valor.className = "status-legenda-valor";
    valor.textContent = String(qtd);
    item.appendChild(nomeSpan);
    item.appendChild(valor);
    wrap.appendChild(item);
  });
  return wrap;
}

// Preenche um tile de valor em dinheiro: o CSS (.stat-tile-valor-moeda)
// usa --chars pra calcular uma fonte em que o valor inteiro caiba no card.
function ajustarValorMoedaTile(elemento, texto) {
  elemento.textContent = texto;
  elemento.title = texto;
  elemento.style.setProperty("--chars", String(Math.max(texto.length, 8)));
}

async function carregarDashboardCrm() {
  try {
    const r = await fetch("/api/dashboard-crm");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;

    el("tile-crm-total").textContent = data.total ?? "–";
    el("tile-crm-implantacao").textContent = data.em_implantacao ?? "–";
    // Em implantação sobrepõe Onboarding na exibição — tira do tile/barra.
    const emImpl = data.em_implantacao || 0;
    const porFaseExibida = {
      implantacao: emImpl,
      onboarding: Math.max((data.por_estagio?.onboarding || 0) - emImpl, 0),
      ongoing: data.por_estagio?.ongoing || 0,
    };
    el("tile-crm-onboarding").textContent = data.por_estagio ? porFaseExibida.onboarding : "–";
    el("tile-crm-ongoing").textContent = data.por_estagio?.ongoing ?? "–";
    ajustarValorMoedaTile(el("tile-crm-valor-contrato"), formatarMoedaBRL(data.valor_contrato_total));

    const barraWrap = el("crm-barra-estagio");
    barraWrap.innerHTML = "";
    barraWrap.appendChild(construirBarraDistribuicao(
      ["implantacao", ...CRM_ESTAGIO_ORDEM], CRM_ESTAGIO_CORES, porFaseExibida, data.total || 0, { implantacao: "Implantação", ...CRM_ESTAGIO_LABELS }
    ));

    const rankingCsm = el("crm-ranking-csm");
    rankingCsm.innerHTML = "";
    rankingCsm.appendChild(construirRankingSimples(data.por_csm || {}));

    const rankingVendedor = el("crm-ranking-vendedor");
    rankingVendedor.innerHTML = "";
    rankingVendedor.appendChild(construirRankingSimples(data.por_vendedor || {}));

    crmMapaPorUfCache = data.por_uf || {};
    renderCrmMapa(crmMapaAbaAtual);
  } catch (err) {
    console.error(err);
  }
}

// --- Mapa "Clientes por estado" do Dashboard CRM ---
// Posição de cada UF vem dos pontos de rótulo reais do SVG
// (static/brasil-estados.svg, grupo <g id="label_points">, cx/cy no viewBox
// 1000x912 do mapa) — mantido em sincronia manual com esse arquivo.
const CRM_UF_LABEL_POINTS = {
  RS: [461.1, 773.3], RR: [300.5, 101], PA: [461.3, 259.6], AC: [136.5, 345.5],
  AP: [492.7, 124], MS: [430.2, 562.7], PR: [489.8, 658.5], SC: [528, 718.5],
  AM: [215.2, 233.1], RO: [259.8, 363.7], MT: [409.9, 419.8], MA: [622.9, 254.2],
  PI: [671.2, 311], CE: [741, 247.1], RN: [798, 263.9], PB: [811.1, 291.7],
  PE: [759.9, 315.3], AL: [800.6, 345.3], SE: [784.8, 359.8], BA: [697.6, 397.7],
  ES: [724.2, 542.5], RJ: [680.3, 610], SP: [560.9, 605], GO: [526.6, 487.8],
  DF: [573.7, 469.3], MG: [644.1, 527], TO: [562.1, 361.7],
};
const CRM_MAPA_VIEWBOX = [1000, 912];

let crmMapaPorUfCache = {};
let crmMapaAbaAtual = "geral";

function renderCrmMapa(estagio) {
  crmMapaAbaAtual = estagio;
  document.querySelectorAll(".crm-mapa-aba").forEach((btn) => {
    btn.classList.toggle("ativa", btn.dataset.estagio === estagio);
  });
  el("crm-mapa-titulo").textContent = `Distribuição — ${({ implantacao: "Implantação", ...CRM_ESTAGIO_LABELS })[estagio] || "Geral"}`;

  const contagens = crmMapaPorUfCache[estagio] || {};
  const ufs = Object.keys(contagens);
  const total = ufs.reduce((soma, uf) => soma + contagens[uf], 0);
  const maiorUf = ufs.reduce((maior, uf) => (!maior || contagens[uf] > contagens[maior] ? uf : maior), null);

  el("crm-mapa-total").textContent = total || "–";
  el("crm-mapa-maior").textContent = maiorUf || "–";

  const wrap = el("crm-mapa-wrap");
  wrap.querySelectorAll(".crm-mapa-bolha").forEach((b) => b.remove());
  el("crm-mapa-vazio").classList.toggle("hidden", ufs.length > 0);
  if (!ufs.length) return;

  const maiorQtd = Math.max(...ufs.map((uf) => contagens[uf]));
  ufs.forEach((uf) => {
    const ponto = CRM_UF_LABEL_POINTS[uf];
    if (!ponto) return;
    const qtd = contagens[uf];
    const [cx, cy] = ponto;
    const xPct = (cx / CRM_MAPA_VIEWBOX[0]) * 100;
    const yPct = (cy / CRM_MAPA_VIEWBOX[1]) * 100;

    const bolha = document.createElement("div");
    bolha.className = "crm-mapa-bolha";
    bolha.style.left = `${xPct}%`;
    bolha.style.top = `${yPct}%`;
    bolha.title = `${uf}: ${qtd} cliente${qtd === 1 ? "" : "s"}`;
    bolha.addEventListener("click", () => {
      irParaTela("clientes-crm");
      // "geral" (aba Geral do mapa) não filtra etapa. O estado vai pro
      // filtro próprio de Estado (antes ia pra busca livre, que também
      // casava nome de cliente — ex.: "MG" em "MG SETEL"). Fica pendente
      // até a lista carregar as opções de estado.
      crmFiltroEstadoPendente = uf;
      setTimeout(() => {
        el("crm-clientes-filtro-etapa").value = estagio === "geral" ? "" : estagio;
        el("crm-clientes-busca").value = "";
        aplicarFiltroEstadoPendenteCrm();
        renderClientesCrmTabela();
      }, 0);
    });

    const circulo = document.createElement("div");
    circulo.className = "crm-mapa-bolha-circulo";
    const tamanho = 20 + Math.round((qtd / maiorQtd) * 22);
    circulo.style.width = `${tamanho}px`;
    circulo.style.height = `${tamanho}px`;
    circulo.textContent = String(qtd);

    const rotuloUf = document.createElement("div");
    rotuloUf.className = "crm-mapa-bolha-uf";
    rotuloUf.textContent = uf;

    bolha.append(circulo, rotuloUf);
    wrap.appendChild(bolha);
  });
}

document.querySelectorAll(".crm-mapa-aba").forEach((btn) => {
  btn.addEventListener("click", () => renderCrmMapa(btn.dataset.estagio));
});

let crmClientesCache = [];
let crmClientesFiltrosPreparados = false;

// Filtros por responsável (2026-12-05): além dos valores da própria tela,
// entram quem tem carteira hoje e quem já foi responsável (auditoria).
// Uma busca por tipo por carregamento de página.
const nomesFiltroResponsaveisCache = {};
function buscarNomesFiltroResponsaveis(tipo) {
  if (!nomesFiltroResponsaveisCache[tipo]) {
    nomesFiltroResponsaveisCache[tipo] = fetch(`/api/responsaveis-filtro?tipo=${encodeURIComponent(tipo)}`)
      .then(parseJsonResponse)
      .then((d) => (d.ok ? d.nomes || [] : []))
      .catch(() => {
        delete nomesFiltroResponsaveisCache[tipo];
        return [];
      });
  }
  return nomesFiltroResponsaveisCache[tipo];
}

async function popularFiltroResponsaveis(selectEl, tipo, valores, placeholder) {
  crmPopularSelectDistinto(selectEl, valores, placeholder); // já usável enquanto busca
  const nomes = await buscarNomesFiltroResponsaveis(tipo);
  crmPopularSelectDistinto(selectEl, [...valores, ...nomes], placeholder);
}

// "Sem CSM" só aparece quando existe cliente nessa situação (pendente depois
// de mudar de fase, por exemplo).
const CRM_FILTRO_SEM_CSM = "__sem_csm__";
function adicionarOpcaoSemCsm(selectEl) {
  const atual = selectEl.value;
  selectEl.querySelector(`option[value="${CRM_FILTRO_SEM_CSM}"]`)?.remove();
  if (!crmClientesCache.some((c) => !c.csm)) {
    if (atual === CRM_FILTRO_SEM_CSM) selectEl.value = "";
    return;
  }
  const opt = document.createElement("option");
  opt.value = CRM_FILTRO_SEM_CSM;
  opt.textContent = "Sem CSM";
  selectEl.insertBefore(opt, selectEl.options[1] || null);
  selectEl.value = atual;
}

function crmPopularSelectDistinto(selectEl, valores, placeholder) {
  const atual = selectEl.value;
  selectEl.innerHTML = "";
  const optPadrao = document.createElement("option");
  optPadrao.value = "";
  optPadrao.textContent = placeholder;
  selectEl.appendChild(optPadrao);
  [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")).forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    selectEl.appendChild(opt);
  });
  if ([...selectEl.options].some((o) => o.value === atual)) selectEl.value = atual;
}

// Ordenação por coluna da tabela CRM → Clientes: clicar no cabeçalho ordena
// A→Z; clicar de novo inverte. Sem coluna escolhida, segue a ordem da API.
let crmClientesOrdem = { coluna: "", dir: 1 };
const CRM_ORDEM_ETAPA = { implantacao: 0, onboarding: 1, ongoing: 2 };
function crmBoletoNumero(c) {
  const bruto = ((c.dados_planilha || {})["6 - Ultimo boleto"] || "").trim();
  if (!bruto || bruto === "-") return null;
  const n = Number(bruto.replace(/[^\d,-]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
const CRM_ORDEM_VALOR = {
  cliente: (c) => c.cliente || "",
  idcentral: (c) => c.idcentral || "",
  responsavel: (c) => responsavelExibido(c),
  vendedor: (c) => c.vendedor || "",
  etapa: (c) => CRM_ORDEM_ETAPA[chaveFaseExibida(c)],
  estado: (c) => c.estado || "",
  boleto: crmBoletoNumero,
};
function compararCrmClientes(a, b) {
  const { coluna, dir } = crmClientesOrdem;
  const va = CRM_ORDEM_VALOR[coluna](a);
  const vb = CRM_ORDEM_VALOR[coluna](b);
  const vazioA = va === null || va === undefined || va === "";
  const vazioB = vb === null || vb === undefined || vb === "";
  if (vazioA || vazioB) return vazioA === vazioB ? 0 : (vazioA ? 1 : -1); // vazio sempre no fim
  const r = typeof va === "number" && typeof vb === "number"
    ? va - vb
    : String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" });
  return r * dir;
}
document.querySelectorAll("[data-crm-ordem]").forEach((th) => {
  th.addEventListener("click", () => {
    const coluna = th.dataset.crmOrdem;
    crmClientesOrdem = crmClientesOrdem.coluna === coluna
      ? { coluna, dir: -crmClientesOrdem.dir }
      : { coluna, dir: 1 };
    renderClientesCrmTabela();
  });
});
function atualizarSetasCrmClientes() {
  document.querySelectorAll("[data-crm-ordem]").forEach((th) => {
    th.querySelector(".seta-ordenacao")?.remove();
    if (th.dataset.crmOrdem === crmClientesOrdem.coluna) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = crmClientesOrdem.dir === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
  });
}

let crmFiltroEstadoPendente = "";
function aplicarFiltroEstadoPendenteCrm() {
  if (!crmFiltroEstadoPendente) return;
  const sel = el("crm-clientes-filtro-estado");
  if (![...sel.options].some((o) => o.value === crmFiltroEstadoPendente)) {
    const opt = document.createElement("option");
    opt.value = crmFiltroEstadoPendente;
    opt.textContent = crmFiltroEstadoPendente;
    sel.appendChild(opt);
  }
  sel.value = crmFiltroEstadoPendente;
}

function renderClientesCrmTabela() {
  const busca = el("crm-clientes-busca").value.trim().toLowerCase();
  const estado = el("crm-clientes-filtro-estado").value;
  const etapa = el("crm-clientes-filtro-etapa").value;
  const csm = el("crm-clientes-filtro-csm").value;
  const vendedor = el("crm-clientes-filtro-vendedor").value;

  const filtrados = crmClientesCache.filter((c) => {
    if (etapa && chaveFaseExibida(c) !== etapa) return false;
    if (estado && (c.estado || "") !== estado) return false;
    if (csm === CRM_FILTRO_SEM_CSM) { if (c.csm) return false; }
    else if (csm && responsavelExibido(c) !== csm) return false;
    if (vendedor && (c.vendedor || "") !== vendedor) return false;
    if (busca) {
      const alvo = `${c.cliente || ""} ${c.idcentral || ""} ${c.estado || ""}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });
  if (crmClientesOrdem.coluna) filtrados.sort(compararCrmClientes);
  atualizarSetasCrmClientes();

  const corpo = el("crm-clientes-corpo");
  corpo.innerHTML = "";
  const selecao = selecaoTransferencia("crm", corpo, el("crm-clientes-transferir-modo"), carregarClientesCrm,
    el("crm-clientes-transferir-modo"));
  filtrados.forEach((c) => {
    const tr = document.createElement("tr");
    tr.className = "crm-clientes-linha";
    tr.tabIndex = 0;
    tr.addEventListener("click", () => irParaFicha(c.idcentral));
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") irParaFicha(c.idcentral); });

    const tdCliente = document.createElement("td");
    tdCliente.textContent = c.cliente || "—";
    const tdIdcentral = document.createElement("td");
    tdIdcentral.textContent = c.idcentral || "—";
    const tdCsm = document.createElement("td");
    tdCsm.textContent = responsavelExibido(c) || "—";
    const tdVendedor = document.createElement("td");
    tdVendedor.textContent = c.vendedor || "—";
    const tdEtapa = document.createElement("td");
    const tagEtapa = document.createElement("span");
    tagEtapa.className = `tag-resumo tag-estagio-${chaveFaseExibida(c)}`;
    tagEtapa.textContent = faseExibida(c);
    tdEtapa.appendChild(tagEtapa);
    const tdEstado = document.createElement("td");
    tdEstado.textContent = c.estado || "—";
    // Boleto = "Último boleto" da planilha de CS (dados_planilha, só existe
    // depois de uma Sincronizar Planilha) — "-" da planilha conta como vazio,
    // mesma regra dos Indicadores da Ficha.
    const tdBoleto = document.createElement("td");
    const boleto = ((c.dados_planilha || {})["6 - Ultimo boleto"] || "").trim();
    tdBoleto.textContent = boleto && boleto !== "-" ? boleto : "—";

    tr.append(tdCliente, tdIdcentral, tdCsm, tdVendedor, tdEtapa, tdEstado, tdBoleto);
    if (selecao) selecao.linha(tr, c);
    corpo.appendChild(tr);
  });

  el("crm-clientes-vazio").classList.toggle("hidden", filtrados.length > 0);
}

// "+ Adicionar cliente" da CRM > Clientes: fase = filtro de etapa escolhido
// na lista (sem filtro, Implantação, o padrão).
el("crm-clientes-adicionar").addEventListener("click", () => {
  abrirModalNovoCliente(el("crm-clientes-filtro-etapa").value || "onboarding");
});

async function carregarClientesCrm() {
  try {
    const r = await fetch("/api/clientes");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    // Cliente com churn não entra na lista de clientes ativos da CRM (ele
    // aparece na página Churn).
    crmClientesCache = (data.clientes || []).filter((c) => !c.em_churn);

    crmPopularSelectDistinto(el("crm-clientes-filtro-estado"), crmClientesCache.map((c) => c.estado), "Todos os estados");
    aplicarFiltroEstadoPendenteCrm();
    crmFiltroEstadoPendente = "";
    popularFiltroResponsaveis(el("crm-clientes-filtro-csm"), "cs", crmClientesCache.map(responsavelExibido), "Todos os responsáveis")
      .then(() => adicionarOpcaoSemCsm(el("crm-clientes-filtro-csm")));
    popularFiltroResponsaveis(el("crm-clientes-filtro-vendedor"), "comercial", crmClientesCache.map((c) => c.vendedor), "Todos os comerciais");

    if (!crmClientesFiltrosPreparados) {
      crmClientesFiltrosPreparados = true;
      el("crm-clientes-busca").addEventListener("input", renderClientesCrmTabela);
      el("crm-clientes-filtro-etapa").addEventListener("change", renderClientesCrmTabela);
      el("crm-clientes-filtro-estado").addEventListener("change", renderClientesCrmTabela);
      el("crm-clientes-filtro-csm").addEventListener("change", renderClientesCrmTabela);
      el("crm-clientes-filtro-vendedor").addEventListener("change", renderClientesCrmTabela);
    }

    renderClientesCrmTabela();
  } catch (err) {
    console.error(err);
  }
}

// --- CRM: Churn (aba CHURNS da planilha de CS) ---
// Mesma inspiração visual da tela Churn de outro projeto interno (KPIs +
// gráficos de barra por tempo de casa/tipo/persona + tabela filtrável +
// exportar Excel) — aqui sem o botão de análise por IA nem edição de
// motivo/persona/boleto (escreveriam de volta na planilha do Google, decisão
// de deixar fora desta rodada, ver docs/HISTORICO_DECISOES.md).
const CHURN_MESES_LABELS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
let churnDataCache = [];
let churnFiltrosPreparados = false;
let churnSelectedMonths = new Set(CHURN_MESES_LABELS.map((_, i) => i + 1));
let churnSelectedYear = new Date().getFullYear();
let churnShowAllYears = false;
let churnActiveTimeRange = "thisYear";

function churnInferirPeriodo(months, year, allYears) {
  if (allYears) return "";
  const agora = new Date();
  const anoAtual = agora.getFullYear();
  const mesAtual = agora.getMonth() + 1;
  if (year !== anoAtual) return "";
  if (months.size === 12) return "thisYear";
  if (months.size === 1 && months.has(mesAtual)) return "currentMonth";
  for (const [faixa, mesesAtras] of [["last3Months", 2], ["last6Months", 5]]) {
    const esperado = new Set();
    const inicio = new Date(anoAtual, mesAtual - 1 - mesesAtras, 1);
    for (let i = 0; i < 12; i++) {
      if (new Date(anoAtual, i, 1) >= inicio) esperado.add(i + 1);
    }
    if (esperado.size === months.size && [...esperado].every((m) => months.has(m))) return faixa;
  }
  return "";
}

function churnAplicarPeriodo(faixa) {
  const agora = new Date();
  const anoAtual = agora.getFullYear();
  const mesAtual = agora.getMonth() + 1;
  const mesesAtras = faixa === "last3Months" ? 2 : faixa === "last6Months" ? 5 : 0;
  const inicio = new Date(anoAtual, mesAtual - 1 - mesesAtras, 1);
  const meses = new Set();
  for (let i = 0; i < 12; i++) {
    const candidato = new Date(anoAtual, i, 1);
    if (faixa === "currentMonth" ? i + 1 === mesAtual : faixa === "thisYear" || candidato >= inicio) {
      meses.add(i + 1);
    }
  }
  churnSelectedYear = anoAtual;
  churnSelectedMonths = faixa === "currentMonth" ? new Set([mesAtual])
    : faixa === "thisYear" ? new Set(CHURN_MESES_LABELS.map((_, i) => i + 1))
    : meses;
  churnShowAllYears = false;
  churnActiveTimeRange = faixa;
  churnRenderChipsMeses();
  renderChurn();
}

function churnRenderChipsMeses() {
  const todosSelecionados = churnSelectedMonths.size === CHURN_MESES_LABELS.length;
  const wrap = el("churn-chips-meses");
  wrap.innerHTML = "";
  const botaoTodos = document.createElement("button");
  botaoTodos.type = "button";
  botaoTodos.className = `churn-chip filtro-chip${todosSelecionados ? " ativo" : ""}`;
  botaoTodos.textContent = "Todos";
  botaoTodos.addEventListener("click", () => {
    churnSelectedMonths = new Set(CHURN_MESES_LABELS.map((_, i) => i + 1));
    churnShowAllYears = false;
    churnActiveTimeRange = churnInferirPeriodo(churnSelectedMonths, churnSelectedYear, false);
    el("churn-filtro-periodo").value = churnActiveTimeRange;
    churnRenderChipsMeses();
    renderChurn();
  });
  wrap.appendChild(botaoTodos);
  CHURN_MESES_LABELS.forEach((label, i) => {
    const mes = i + 1;
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = `churn-chip filtro-chip${churnSelectedMonths.has(mes) ? " ativo" : ""}`;
    botao.textContent = label;
    botao.addEventListener("click", () => {
      const todos = churnSelectedMonths.size === CHURN_MESES_LABELS.length;
      churnSelectedMonths = todos
        ? new Set(CHURN_MESES_LABELS.map((_, j) => j + 1).filter((v) => v !== mes))
        : new Set(churnSelectedMonths);
      if (!todos) {
        if (churnSelectedMonths.has(mes)) churnSelectedMonths.delete(mes); else churnSelectedMonths.add(mes);
      }
      churnShowAllYears = false;
      churnActiveTimeRange = churnInferirPeriodo(churnSelectedMonths, churnSelectedYear, false);
      el("churn-filtro-periodo").value = churnActiveTimeRange;
      churnRenderChipsMeses();
      renderChurn();
    });
    wrap.appendChild(botao);
  });
}

function churnRotuloPeriodo() {
  const labels = { currentMonth: "Mês atual", last3Months: "Últimos 3 meses", last6Months: "Últimos 6 meses", thisYear: "Esse ano" };
  if (churnActiveTimeRange && labels[churnActiveTimeRange]) return labels[churnActiveTimeRange];
  if (churnShowAllYears) return "Todos os anos";
  if (churnSelectedMonths.size === CHURN_MESES_LABELS.length) return `Todos os meses de ${churnSelectedYear}`;
  if (churnSelectedMonths.size === 1) return `${CHURN_MESES_LABELS[[...churnSelectedMonths][0] - 1]} de ${churnSelectedYear}`;
  return `${churnSelectedMonths.size} meses de ${churnSelectedYear}`;
}

function churnEscapeXml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Passo "redondo" pro eixo numérico (1/2/5 x potência de 10), mesmo espírito
// dos ticks automáticos do recharts — sem depender da lib.
function churnPassoEixo(maior, metas) {
  if (maior <= 0) return 1;
  const cru = maior / (metas || 4);
  const mag = 10 ** Math.floor(Math.log10(cru));
  const norm = cru / mag;
  const passo = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return passo * mag;
}

// Gráfico de barras HORIZONTAL (categoria no eixo Y, valor cresce pra
// direita) — usado em tipo/persona/comercial/CSM, como no dashboard de
// referência. SVG desenhado à mão (grade + eixo), sem lib de gráfico.
function churnGraficoHorizontal(containerId, itens, cor) {
  const wrap = el(containerId);
  wrap.innerHTML = "";
  if (!itens.length) {
    wrap.textContent = "Sem dados.";
    return;
  }
  const alturaLinha = 28, margemEsq = 110, margemDir = 16, margemTopo = 8, margemBase = 20, largura = 480;
  const alturaGrafico = itens.length * alturaLinha;
  const alturaTotal = alturaGrafico + margemTopo + margemBase;
  const maior = Math.max(...itens.map((i) => i.valor), 1);
  const passo = churnPassoEixo(maior);
  const maxEixo = Math.ceil(maior / passo) * passo || passo;
  const larguraPlot = largura - margemEsq - margemDir;
  const numTicks = Math.round(maxEixo / passo);

  let svg = `<svg class="churn-grafico-svg" viewBox="0 0 ${largura} ${alturaTotal}" preserveAspectRatio="xMinYMin meet">`;
  for (let t = 0; t <= numTicks; t++) {
    const valor = t * passo;
    const x = margemEsq + (valor / maxEixo) * larguraPlot;
    svg += `<line class="churn-grade-linha" x1="${x}" y1="${margemTopo}" x2="${x}" y2="${margemTopo + alturaGrafico}"></line>`;
    svg += `<text class="churn-eixo-texto" x="${x}" y="${alturaTotal - 4}" text-anchor="middle">${valor}</text>`;
  }
  itens.forEach((item, i) => {
    const y = margemTopo + i * alturaLinha + 4;
    const altura = alturaLinha - 8;
    const larguraBarra = Math.max((item.valor / maxEixo) * larguraPlot, item.valor > 0 ? 2 : 0);
    svg += `<text class="churn-eixo-texto" x="${margemEsq - 6}" y="${y + altura / 2 + 3}" text-anchor="end">${churnEscapeXml(item.nome)}</text>`;
    svg += `<rect x="${margemEsq}" y="${y}" width="${larguraBarra}" height="${altura}" rx="3" fill="${cor}"></rect>`;
    svg += `<text class="churn-barra-rotulo" x="${margemEsq + larguraBarra + 6}" y="${y + altura / 2 + 4}">${item.valor}</text>`;
  });
  svg += `</svg>`;
  wrap.innerHTML = svg;
}

// Gráfico de barras VERTICAL (categoria no eixo X, valor cresce pra cima) —
// usado só em "tempo de casa" (faixas fixas), como no dashboard de referência.
function churnGraficoVertical(containerId, itens, cor) {
  const wrap = el(containerId);
  wrap.innerHTML = "";
  if (!itens.length) {
    wrap.textContent = "Sem dados.";
    return;
  }
  const largura = 480, alturaTotal = 220, margemEsq = 28, margemDir = 8, margemTopo = 14, margemBase = 34;
  const larguraPlot = largura - margemEsq - margemDir;
  const alturaPlot = alturaTotal - margemTopo - margemBase;
  const maior = Math.max(...itens.map((i) => i.valor), 1);
  const passo = churnPassoEixo(maior);
  const maxEixo = Math.ceil(maior / passo) * passo || passo;
  const numTicks = Math.round(maxEixo / passo);
  const passoCategoria = larguraPlot / itens.length;
  const larguraBarra = passoCategoria * 0.55;

  let svg = `<svg class="churn-grafico-svg" viewBox="0 0 ${largura} ${alturaTotal}" preserveAspectRatio="xMinYMin meet">`;
  for (let t = 0; t <= numTicks; t++) {
    const valor = t * passo;
    const y = margemTopo + alturaPlot - (valor / maxEixo) * alturaPlot;
    svg += `<line class="churn-grade-linha" x1="${margemEsq}" y1="${y}" x2="${largura - margemDir}" y2="${y}"></line>`;
    svg += `<text class="churn-eixo-texto" x="${margemEsq - 6}" y="${y + 3}" text-anchor="end">${valor}</text>`;
  }
  itens.forEach((item, i) => {
    const alturaBarra = (item.valor / maxEixo) * alturaPlot;
    const x = margemEsq + i * passoCategoria + (passoCategoria - larguraBarra) / 2;
    const y = margemTopo + alturaPlot - alturaBarra;
    svg += `<rect x="${x}" y="${y}" width="${larguraBarra}" height="${Math.max(alturaBarra, 0)}" rx="3" fill="${cor}"></rect>`;
    if (item.valor > 0) svg += `<text class="churn-barra-rotulo" x="${x + larguraBarra / 2}" y="${y - 4}" text-anchor="middle">${item.valor}</text>`;
    svg += `<text class="churn-eixo-texto" x="${x + larguraBarra / 2}" y="${alturaTotal - margemBase + 14}" text-anchor="middle">${churnEscapeXml(item.nome)}</text>`;
  });
  svg += `</svg>`;
  wrap.innerHTML = svg;
}

function churnFiltrarRegistros() {
  const busca = el("churn-filtro-cliente").value.trim().toLowerCase();
  const csm = el("churn-filtro-csm").value;
  const vendedor = el("churn-filtro-vendedor").value;
  const persona = el("churn-filtro-persona").value;
  const agora = new Date();
  const mesAtual = agora.getMonth() + 1;
  const anoAtual = agora.getFullYear();

  return churnDataCache.filter((item) => {
    if (!item.data_saida_iso) return false;
    const [ano, mes] = item.data_saida_iso.split("-").map(Number);
    if (churnActiveTimeRange) {
      if (churnActiveTimeRange === "currentMonth" && (mes !== mesAtual || ano !== anoAtual)) return false;
      if (churnActiveTimeRange === "thisYear" && ano !== anoAtual) return false;
      if (churnActiveTimeRange === "last3Months" || churnActiveTimeRange === "last6Months") {
        const mesesAtras = churnActiveTimeRange === "last3Months" ? 2 : 5;
        const inicio = new Date(anoAtual, mesAtual - 1 - mesesAtras, 1);
        const data = new Date(item.data_saida_iso);
        if (data < inicio || data > agora) return false;
      }
    } else {
      if (!churnShowAllYears && ano !== churnSelectedYear) return false;
      if (!churnShowAllYears && churnSelectedMonths.size !== 12 && !churnSelectedMonths.has(mes)) return false;
    }
    if (busca && !item.nome.toLowerCase().includes(busca)) return false;
    if (csm && item.csm !== csm) return false;
    if (vendedor && item.vendedor !== vendedor) return false;
    if (persona && item.persona !== persona) return false;
    return true;
  }).sort((a, b) => {
    const porSaida = (b.data_saida_iso || "").localeCompare(a.data_saida_iso || "");
    return porSaida;
  });
}

function renderChurn() {
  const filtrados = churnFiltrarRegistros();
  const periodo = churnRotuloPeriodo();

  el("churn-kpi-cancelamentos-label").textContent = `Cancelamentos · ${periodo}`;
  el("churn-kpi-cancelamentos").textContent = String(filtrados.length);

  const mediaTempo = filtrados.length
    ? Math.round(filtrados.reduce((soma, i) => soma + i.meses_casa, 0) / filtrados.length)
    : 0;
  el("churn-kpi-media-tempo").textContent = `${mediaTempo} meses`;

  const maisAntigo = filtrados.reduce((maior, i) => (!maior || i.meses_casa > maior.meses_casa ? i : maior), null);
  el("churn-kpi-mais-antigo").textContent = maisAntigo ? `${maisAntigo.meses_casa} meses` : "–";
  el("churn-kpi-mais-antigo-nome").textContent = maisAntigo ? maisAntigo.nome : "";

  const totalBoleto = filtrados.reduce((soma, i) => soma + (i.boleto_valor || 0), 0);
  el("churn-kpi-boletos").textContent = formatarMoedaBRL(totalBoleto);

  const faixasTempo = [["0–3 meses", 0, 3], ["3–6 meses", 3, 6], ["6–12 meses", 6, 12], ["12–24 meses", 12, 24], ["24+ meses", 24, Infinity]];
  churnGraficoVertical("churn-grafico-tempo", faixasTempo.map(([nome, min, max]) => ({
    nome, valor: filtrados.filter((i) => i.meses_casa >= min && i.meses_casa < max).length,
  })), "var(--vermelho)");

  const contarPor = (campo) => {
    const contagem = new Map();
    filtrados.forEach((i) => {
      const chave = i[campo] || "Sem valor";
      contagem.set(chave, (contagem.get(chave) || 0) + 1);
    });
    return [...contagem].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
  };
  churnGraficoHorizontal("churn-grafico-tipo", contarPor("tipo"), "var(--violeta)");
  churnGraficoHorizontal("churn-grafico-persona", contarPor("persona"), "var(--turquesa)");
  churnGraficoHorizontal("churn-grafico-vendedor", contarPor("vendedor"), "var(--laranja)");
  churnGraficoHorizontal("churn-grafico-csm", contarPor("csm"), "var(--azul)");

  const corpo = el("churn-corpo");
  corpo.innerHTML = "";
  filtrados.forEach((item) => {
    const tr = document.createElement("tr");
    [
      item.nome, item.tipo || "—", item.persona || "—", item.data_entrada || "—", item.data_saida || "—",
      String(item.meses_casa), item.motivo_cliente || "—", item.motivo_csm || "—",
      item.motivo_financeiro || "—", item.motivo_comercial || "—",
      item.boleto_valor ? formatarMoedaBRL(item.boleto_valor) : "—",
    ].forEach((texto) => {
      const td = document.createElement("td");
      td.textContent = texto;
      tr.appendChild(td);
    });
    corpo.appendChild(tr);
  });
  el("churn-vazio").classList.toggle("hidden", filtrados.length > 0);
}

async function carregarChurn() {
  try {
    const r = await fetch("/api/churn");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    // Registros = churns do app + linhas da planilha (enquanto ela for lida,
    // ver CHURN_LER_PLANILHA em app.py), já no mesmo formato. `aviso` vem
    // quando a planilha não pôde ser lida — a página mostra só os do app.
    churnDataCache = data.registros || [];
    const aviso = el("churn-aviso");
    aviso.textContent = data.aviso || "";
    aviso.classList.toggle("hidden", !data.aviso);

    popularFiltroResponsaveis(el("churn-filtro-csm"), "cs", churnDataCache.map((c) => c.csm), "Todos");
    popularFiltroResponsaveis(el("churn-filtro-vendedor"), "comercial", churnDataCache.map((c) => c.vendedor), "Todos");
    crmPopularSelectDistinto(el("churn-filtro-persona"), churnDataCache.map((c) => c.persona), "Todas");

    const anoSelect = el("churn-filtro-ano");
    const anos = [...new Set(churnDataCache.filter((c) => c.data_saida_iso).map((c) => Number(c.data_saida_iso.slice(0, 4))))]
      .sort((a, b) => b - a);
    anoSelect.innerHTML = "";
    (anos.length ? anos : [churnSelectedYear]).forEach((ano) => {
      const opt = document.createElement("option");
      opt.value = String(ano);
      opt.textContent = String(ano);
      anoSelect.appendChild(opt);
    });
    anoSelect.value = String(churnSelectedYear);

    churnRenderChipsMeses();

    if (!churnFiltrosPreparados) {
      churnFiltrosPreparados = true;
      el("churn-filtro-periodo").addEventListener("change", (e) => {
        if (e.target.value) churnAplicarPeriodo(e.target.value);
      });
      el("churn-ano-todos").addEventListener("click", () => {
        churnShowAllYears = !churnShowAllYears;
        churnActiveTimeRange = churnInferirPeriodo(churnSelectedMonths, churnSelectedYear, churnShowAllYears);
        el("churn-filtro-periodo").value = churnActiveTimeRange;
        el("churn-ano-todos").classList.toggle("ativo", churnShowAllYears);
        el("churn-filtro-ano").disabled = churnShowAllYears;
        renderChurn();
      });
      el("churn-filtro-ano").addEventListener("change", (e) => {
        churnSelectedYear = Number(e.target.value);
        churnShowAllYears = false;
        churnActiveTimeRange = churnInferirPeriodo(churnSelectedMonths, churnSelectedYear, false);
        el("churn-filtro-periodo").value = churnActiveTimeRange;
        el("churn-ano-todos").classList.remove("ativo");
        renderChurn();
      });
      el("churn-filtro-cliente").addEventListener("input", renderChurn);
      el("churn-filtro-csm").addEventListener("change", renderChurn);
      el("churn-filtro-vendedor").addEventListener("change", renderChurn);
      el("churn-filtro-persona").addEventListener("change", renderChurn);
    }

    el("churn-filtro-periodo").value = churnActiveTimeRange;
    renderChurn();
  } catch (err) {
    console.error(err);
  }
}

// --- Modal "Novo projeto" (Ficha: aba Projetos e menu Adicionar; CRM →
// Projetos depois de escolher o cliente). `aoCriar(projeto, cliente)`.
const overlayNovoProjeto = el("overlay-novo-projeto");
const formNovoProjeto = el("form-novo-projeto");
let novoProjetoCliente = null;
let novoProjetoAoCriar = null;

function abrirModalNovoProjeto(cliente, aoCriar) {
  novoProjetoCliente = cliente;
  novoProjetoAoCriar = aoCriar || null;
  formNovoProjeto.reset();
  el("novo-projeto-cliente").textContent = `${cliente.cliente || cliente.idcentral} (#${cliente.idcentral})`;
  el("novo-projeto-erro").classList.add("hidden");
  el("novo-projeto-salvar").disabled = false;
  overlayNovoProjeto.classList.remove("hidden");
  el("novo-projeto-titulo").focus();
}

function fecharModalNovoProjeto() {
  overlayNovoProjeto.classList.add("hidden");
}

el("novo-projeto-fechar").addEventListener("click", fecharModalNovoProjeto);
el("novo-projeto-cancelar").addEventListener("click", fecharModalNovoProjeto);
overlayNovoProjeto.addEventListener("keydown", (e) => {
  if (e.key === "Escape") fecharModalNovoProjeto();
});

formNovoProjeto.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!novoProjetoCliente) return;
  const erro = el("novo-projeto-erro");
  const btn = el("novo-projeto-salvar");
  btn.disabled = true;
  erro.classList.add("hidden");
  try {
    const cliente = novoProjetoCliente;
    const data = await requisicaoProjeto(`/api/clientes/${cliente.id}/projetos`, "POST", {
      titulo: el("novo-projeto-titulo").value,
      status: el("novo-projeto-status").value,
      qtd_placas: el("novo-projeto-placas").value,
      hardware: el("novo-projeto-hardware").value,
      prazo: el("novo-projeto-prazo").value,
    });
    fecharModalNovoProjeto();
    if (novoProjetoAoCriar) {
      novoProjetoAoCriar(data.projeto, cliente);
    } else if (fichaClienteAtual?.implantacao?.id === cliente.id) {
      // Na Ficha: vai pra aba Projetos com o projeto recém-criado aberto.
      fichaProjetoAbertoId = data.projeto.id;
      fichaProjetosClienteId = cliente.id;
      await recarregarProjetosFicha(cliente.id);
      if (fichaAbaAtual !== "projetos") mostrarFichaAba("projetos");
    }
  } catch (err) {
    erro.textContent = String(err.message || err);
    erro.classList.remove("hidden");
    btn.disabled = false;
  }
});

// --- CRM → Projetos (2026-12) ---
// Todos os projetos de todos os clientes. Clicar no cartão abre a Ficha na
// aba Projetos com o projeto aberto (sem modal de detalhe duplicado).
// Fase/CSM vêm do resumo do cliente (faseExibida/responsavelExibido), igual
// às outras listas do CRM.
let projetosCrmLista = [];
let projetosCrmDiasSemMov = 15;
let projetosCrmSeq = 0;

const PROJETOS_CRM_FILTROS = ["busca", "fase", "csm", "comercial", "status"];

async function carregarProjetosCrm() {
  const seq = ++projetosCrmSeq;
  const erro = el("projetos-crm-erro");
  const grade = el("projetos-crm-grade");
  erro.classList.add("hidden");
  if (!projetosCrmLista.length) grade.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    const data = await requisicaoProjeto("/api/projetos");
    if (seq !== projetosCrmSeq) return;
    projetosCrmLista = data.projetos || [];
    projetosCrmDiasSemMov = data.dias_sem_movimentacao || 15;
    const clientes = projetosCrmLista.map((p) => p.cliente || {});
    crmPopularSelectDistinto(el("projetos-filtro-fase"), clientes.map((c) => faseExibida(c)), "Todas");
    popularFiltroResponsaveis(el("projetos-filtro-csm"), "cs", clientes.map((c) => responsavelExibido(c)), "Todos");
    popularFiltroResponsaveis(el("projetos-filtro-comercial"), "comercial", clientes.map((c) => c.vendedor), "Todos");
    renderProjetosCrm();
  } catch (err) {
    if (seq !== projetosCrmSeq) return;
    grade.innerHTML = "";
    erro.textContent = `Erro ao carregar projetos: ${String(err.message || err)}`;
    erro.classList.remove("hidden");
  }
}

function filtrarProjetosCrm() {
  const valor = (nome) => el(`projetos-filtro-${nome}`).value;
  const termo = valor("busca").trim().toLowerCase();
  const fase = valor("fase");
  const csm = valor("csm");
  const comercial = valor("comercial");
  const status = valor("status");
  return projetosCrmLista.filter((p) => {
    const c = p.cliente || {};
    if (termo && !`${p.titulo} ${c.cliente || ""} ${c.idcentral || ""}`.toLowerCase().includes(termo)) return false;
    if (fase && faseExibida(c) !== fase) return false;
    if (csm && responsavelExibido(c) !== csm) return false;
    if (comercial && c.vendedor !== comercial) return false;
    // Status: um status, "ativos", ou os alertas (sem movimentação / prazo vencido).
    if (status === "ativos" && !p.ativo) return false;
    if (status === "sem_movimentacao" && !p.sem_movimentacao) return false;
    if (status === "prazo_vencido" && !p.prazo_vencido) return false;
    if (PROJETO_STATUS_LABELS[status] && p.status !== status) return false;
    return true;
  });
}

function renderProjetosCrm() {
  const lista = filtrarProjetosCrm();
  const contar = (fn) => String(lista.filter(fn).length);
  el("projetos-kpi-total").textContent = String(lista.length);
  el("projetos-kpi-andamento").textContent = contar((p) => p.status === "em_andamento");
  el("projetos-kpi-paralisados").textContent = contar((p) => p.status === "paralisado");
  el("projetos-kpi-concluidos").textContent = contar((p) => p.status === "concluido");
  el("projetos-kpi-sem-mov").textContent = contar((p) => p.sem_movimentacao);
  el("projetos-kpi-sem-mov-label").title = `Projetos ativos sem nenhuma mudança há mais de ${projetosCrmDiasSemMov} dias`;
  el("projetos-kpi-vencido").textContent = contar((p) => p.prazo_vencido);

  const grade = el("projetos-crm-grade");
  grade.innerHTML = "";
  if (!lista.length) {
    const vazio = document.createElement("div");
    vazio.className = "ficha-painel proj-crm-vazio";
    vazio.appendChild(construirFichaHistoricoVazio(
      projetosCrmLista.length ? "Nenhum projeto com esses filtros" : "Nenhum projeto cadastrado",
      projetosCrmLista.length ? "Mude ou limpe os filtros." : "Use “+ Novo projeto” ou a aba Projetos da Ficha do cliente.",
    ));
    grade.appendChild(vazio);
    return;
  }
  lista.forEach((p) => grade.appendChild(construirCardProjeto(p, {
    comCliente: true,
    aoAbrir: abrirProjetoDoCrm,
  })));
}

function abrirProjetoDoCrm(p) {
  if (!p.cliente) return;
  fichaProjetoPendente = p.id;
  irParaTela("ficha", { idcentral: p.cliente.idcentral, origem: "projetos-crm", sub: "projetos" });
}

PROJETOS_CRM_FILTROS.forEach((nome) => {
  const campo = el(`projetos-filtro-${nome}`);
  campo.addEventListener(nome === "busca" ? "input" : "change", renderProjetosCrm);
});

// "+ Novo projeto" do CRM: escolhe o cliente (mesmo padrão do "+ Adicionar
// migração"), depois o modal "Novo projeto"; ao criar, abre na Ficha.
const overlayEscolherClienteProjeto = el("overlay-escolher-cliente-projeto");
const inputEscolherClienteProjetoBusca = el("escolher-cliente-projeto-busca");
const listaEscolherClienteProjeto = el("escolher-cliente-projeto-lista");
let escolherClienteProjetoClientes = [];

function renderListaEscolherClienteProjeto() {
  const termo = inputEscolherClienteProjetoBusca.value.trim().toLowerCase();
  listaEscolherClienteProjeto.innerHTML = "";
  const filtrados = escolherClienteProjetoClientes
    .filter((c) => !termo || `${c.cliente || ""} ${c.idcentral || ""}`.toLowerCase().includes(termo))
    .sort((a, b) => String(a.cliente || "").localeCompare(String(b.cliente || ""), "pt-BR"))
    .slice(0, 100);
  if (!filtrados.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = termo ? "Nenhum cliente encontrado. O cliente precisa estar cadastrado." : "Nenhum cliente cadastrado.";
    listaEscolherClienteProjeto.appendChild(p);
    return;
  }
  filtrados.forEach((c) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "adicionar-migracao-item";
    const textos = document.createElement("span");
    textos.className = "adicionar-migracao-item-textos";
    const nome = document.createElement("strong");
    nome.textContent = c.cliente || "(sem nome)";
    const sub = document.createElement("span");
    const n = Number(c.projetos_ativos) || 0;
    sub.textContent = `IdCentral ${c.idcentral} · ${faseExibida(c)}${n ? ` · ${n} projeto${n === 1 ? "" : "s"} ativo${n === 1 ? "" : "s"}` : ""}`;
    textos.append(nome, sub);
    item.appendChild(textos);
    item.addEventListener("click", () => {
      overlayEscolherClienteProjeto.classList.add("hidden");
      abrirModalNovoProjeto(c, (projeto, cliente) => {
        abrirProjetoDoCrm({ ...projeto, cliente });
      });
    });
    listaEscolherClienteProjeto.appendChild(item);
  });
}

async function abrirEscolherClienteProjeto() {
  inputEscolherClienteProjetoBusca.value = "";
  listaEscolherClienteProjeto.innerHTML = '<p class="placeholder">Carregando...</p>';
  overlayEscolherClienteProjeto.classList.remove("hidden");
  inputEscolherClienteProjetoBusca.focus();
  try {
    const data = await requisicaoProjeto("/api/clientes");
    escolherClienteProjetoClientes = (data.clientes || []).filter((c) => !c.em_churn);
    renderListaEscolherClienteProjeto();
  } catch (err) {
    listaEscolherClienteProjeto.innerHTML = "";
    mostrarErroEmNode(listaEscolherClienteProjeto, String(err.message || err));
  }
}

inputEscolherClienteProjetoBusca.addEventListener("input", renderListaEscolherClienteProjeto);
el("escolher-cliente-projeto-fechar").addEventListener("click", () => overlayEscolherClienteProjeto.classList.add("hidden"));
overlayEscolherClienteProjeto.addEventListener("keydown", (e) => {
  if (e.key === "Escape") overlayEscolherClienteProjeto.classList.add("hidden");
});
el("projetos-crm-novo").addEventListener("click", abrirEscolherClienteProjeto);
if (USUARIO_PERFIL_ATUAL === "visualizacao") el("projetos-crm-novo").classList.add("hidden");

