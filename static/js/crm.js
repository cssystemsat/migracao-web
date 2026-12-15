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

// --- FLAGS (CRM) — quadro de OCORRÊNCIAS de flag (2026-12-05) ---
// Cada cartão é uma ocorrência (models.Flag), não o cliente. A coluna é o
// status; arrastar muda o status; arrastar pra Resolvida abre o modal de
// encerramento (resolução + desfecho). Clicar no cartão abre o modal da
// ocorrência — componente único (abrirOcorrenciaFlag / abrirEncerrarFlag /
// abrirNovaFlag), reaproveitado pela Ficha.
// Colunas desde 2026-12-10 (espelham flags_sql.STATUS_ABERTA + "resolvida").
const FLAGS_COLUNAS = [
  ["nova", "Nova Flag", "#f59e0b"],
  ["plano", "Plano de ação feito", "#0ea5e9"],
  ["tratativa", "Em tratativa", "#8b5cf6"],
  ["comercial", "Encaminhado ao comercial", "#ea580c"],
  ["coordenacao_cs", "Coordenação/Gerência de CS", "#f43f5e"],
  ["futuro_churn", "Futuro Churn", "#64748b"],
  ["resolvida", "Resolvida", "#10b981"],
];
// Status que saíram do quadro: só rótulo, para o histórico antigo das flags.
const FLAGS_STATUS_ANTIGOS = { escalonar: "Precisa escalonar", fora_setor: "Fora do setor" };
const FLAGS_STATUS_ROTULO = { ...FLAGS_STATUS_ANTIGOS, ...Object.fromEntries(FLAGS_COLUNAS.map(([v, r]) => [v, r])) };
// Status aberto que não é coluna (ex.: antigo antes da migração) cai aqui.
const FLAGS_COLUNA_RESERVA = "tratativa";
// Dias que a Resolvida fica no quadro (vem do /api/flags).
let flagsDiasResolvida = 7;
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
    if (data.dias_resolvida) flagsDiasResolvida = data.dias_resolvida;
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
  const busca = normalizarBusca(el("flags-busca").value);
  return flagsOcorrencias.filter((f) =>
    (!busca || normalizarBusca(f.cliente.nome).includes(busca) || String(f.cliente.idcentral ?? "").includes(busca))
    && (!fase || normalizarFase(f.cliente.estagio) === fase)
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

  // O texto do problema fica só no detalhe (clique no cartão): o quadro
  // mostra só cliente, dias e responsável, pra caber mais cartões.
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

  card.append(topo, dias, info);
  // Cliente em implantação: o implantador também (a API só manda nessa fase).
  if (f.cliente.implantador) {
    const impl = document.createElement("p");
    impl.className = "flags-card-csm";
    impl.textContent = `Implantador: ${f.cliente.implantador}`;
    card.append(impl);
  }
  // Encerrada: sai do quadro na hora, sem esperar os dias da Resolvida.
  if (!f.aberta && podeOperarFicha()) {
    const retirar = document.createElement("button");
    retirar.type = "button";
    retirar.className = "flags-card-retirar";
    retirar.title = "Retirar do quadro (continua na Ficha do cliente)";
    retirar.innerHTML = '<span class="material-symbols-outlined">visibility_off</span><span>Retirar do quadro</span>';
    retirar.addEventListener("click", (e) => {
      e.stopPropagation();
      flagsRetirarDoQuadro(f);
    });
    card.appendChild(retirar);
  }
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
  const colunas = new Set(FLAGS_COLUNAS.map(([v]) => v));
  const colunaDe = (f) => (colunas.has(f.status) ? f.status : f.aberta ? FLAGS_COLUNA_RESERVA : "resolvida");
  FLAGS_COLUNAS.forEach(([chave, rotulo, cor]) => {
    const doStatus = flagsOrdenarColuna(chave, visiveis.filter((f) => colunaDe(f) === chave));
    const col = document.createElement("section");
    col.className = "flags-coluna";
    col.style.setProperty("--flags-cor", cor);
    const cab = document.createElement("header");
    cab.className = "flags-coluna-cabecalho";
    cab.innerHTML = "<h3></h3><span></span>";
    cab.firstChild.textContent = chave === "resolvida" ? `${rotulo} · ${flagsDiasResolvida} dias` : rotulo;
    if (chave === "resolvida") cab.title = `Encerradas nos últimos ${flagsDiasResolvida} dias. Depois disso saem do quadro, mas continuam na Ficha do cliente.`;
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

// Retira uma flag encerrada do quadro (POST /api/flags/<id>/retirar-quadro).
// Devolve true se retirou; a flag continua na Ficha.
async function flagsRetirarDoQuadro(f) {
  if (!confirm(`Retirar a flag de ${f.cliente ? f.cliente.nome : "este cliente"} do quadro agora?\n\nEla continua guardada na Ficha do cliente.`)) return false;
  try {
    await flagApi(`/api/flags/${f.id}/retirar-quadro`, "POST");
    flagsOcorrencias = flagsOcorrencias.filter((x) => x.id !== f.id);
    if (el("flags-board")) renderizarFlags();
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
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
  retirada_quadro: () => "Retirada do quadro de Flags",
  anexo: (e) => `Anexou ${e.para}`,
  anexo_removido: (e) => `Removeu o anexo ${e.para}`,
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

  renderizarAnexosFlag(f, editavel);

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
  el("flag-retirar-quadro").classList.toggle("hidden", !pode || f.aberta || !!f.retirada_quadro_em);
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

// --- Anexos da flag (2026-12-15) ---
// Imagem é redimensionada no navegador (lado maior até 1600px, igual ao
// Feed) antes de enviar; GIF e os outros arquivos vão como estão. Limites e
// tipos aceitos são conferidos de novo no backend (flags_sql).
const FLAG_ANEXO_MAX_BYTES = 5 * 1024 * 1024;
const FLAG_ANEXO_LADO_MAX = 1600;
const FLAG_ANEXO_TIPOS = {
  "image/jpeg": "image", "image/png": "image", "image/webp": "image", "image/gif": "image",
  "application/pdf": "picture_as_pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "table_chart",
  "application/vnd.ms-excel": "table_chart",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "description",
  "application/msword": "description",
  "text/csv": "table_chart",
  "text/plain": "description",
};
// Navegador às vezes não informa o tipo (ex.: .csv no Windows): cai pela extensão.
const FLAG_ANEXO_POR_EXTENSAO = {
  pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword", csv: "text/csv", txt: "text/plain",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
};

function flagTamanhoTexto(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function flagLerDataUrl(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    leitor.onload = () => resolve(String(leitor.result || ""));
    leitor.readAsDataURL(arquivo);
  });
}

// Data URL com o tipo certo no prefixo (o FileReader pode gravar
// "application/octet-stream" quando o navegador não conhece o tipo).
function flagTrocarTipoDataUrl(dataUrl, tipo) {
  const virgula = dataUrl.indexOf(",");
  return `data:${tipo};base64,${dataUrl.slice(virgula + 1)}`;
}

async function flagPrepararImagem(arquivo, tipo) {
  const original = flagTrocarTipoDataUrl(await flagLerDataUrl(arquivo), tipo);
  if (tipo === "image/gif") return original;
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Arquivo de imagem inválido."));
    i.src = original;
  });
  const escala = Math.min(1, FLAG_ANEXO_LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  if (escala === 1 && arquivo.size <= FLAG_ANEXO_MAX_BYTES) return original;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * escala);
  canvas.height = Math.round(img.naturalHeight * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) return original;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (tipo === "image/png") return canvas.toDataURL("image/png");
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

async function flagEnviarAnexos(arquivos) {
  if (!flagAtual || !flagAtual.aberta || !podeOperarFicha() || !arquivos.length) return;
  flagMostrarErro("flag-modal-erro", "");
  const enviando = el("flag-anexos-enviando");
  enviando.classList.remove("hidden");
  el("flag-anexar").disabled = true;
  const erros = [];
  try {
    for (const arquivo of arquivos) {
      const ext = (arquivo.name.split(".").pop() || "").toLowerCase();
      const tipo = FLAG_ANEXO_TIPOS[arquivo.type] ? arquivo.type : FLAG_ANEXO_POR_EXTENSAO[ext];
      const nome = arquivo.name || `print-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
      try {
        if (!tipo) throw new Error("tipo de arquivo não aceito");
        const imagem = tipo.startsWith("image/");
        if (!imagem && arquivo.size > FLAG_ANEXO_MAX_BYTES) throw new Error("maior que 5 MB");
        const conteudo = imagem
          ? await flagPrepararImagem(arquivo, tipo)
          : flagTrocarTipoDataUrl(await flagLerDataUrl(arquivo), tipo);
        // Tamanho real do que vai ser guardado (imagem pode ter encolhido).
        const b64 = conteudo.slice(conteudo.indexOf(",") + 1);
        const tamanho = Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
        if (tamanho > FLAG_ANEXO_MAX_BYTES) throw new Error("maior que 5 MB");
        await flagApi(`/api/flags/${flagAtual.id}/anexos`, "POST", { nome_arquivo: nome, conteudo, tamanho });
      } catch (e) {
        erros.push(`${nome}: ${e.message}`);
      }
    }
    await flagRecarregar();
  } catch (e) {
    erros.push(e.message);
  } finally {
    enviando.classList.add("hidden");
    el("flag-anexar").disabled = false;
  }
  if (erros.length) flagMostrarErro("flag-modal-erro", `Não foi possível anexar: ${erros.join(" · ")}`);
}

function renderizarAnexosFlag(f, editavel) {
  const lista = el("flag-anexos");
  const anexos = f.anexos || [];
  lista.innerHTML = "";
  el("flag-anexar").classList.toggle("hidden", !editavel);
  el("flag-anexos-dica").classList.toggle("hidden", !editavel);
  // Encerrada e sem anexo: a seção some (não há o que ver nem o que fazer).
  el("flag-anexos-secao").classList.toggle("hidden", !editavel && !anexos.length);
  if (!anexos.length) return;
  anexos.forEach((a) => {
    const url = `/api/flags/anexos/${a.id}/arquivo`;
    const card = document.createElement("div");
    card.className = "flag-anexo";
    const previa = document.createElement("a");
    previa.className = "flag-anexo-previa";
    previa.href = url;
    previa.target = "_blank";
    previa.rel = "noopener";
    previa.title = a.nome_arquivo;
    if (a.imagem) {
      previa.addEventListener("click", (e) => { e.preventDefault(); abrirVisualizadorImagem(url, a.nome_arquivo); });
      const img = document.createElement("img");
      img.src = url;
      img.alt = a.nome_arquivo;
      img.loading = "lazy";
      previa.appendChild(img);
    } else {
      const icone = document.createElement("span");
      icone.className = "material-symbols-outlined";
      icone.textContent = FLAG_ANEXO_TIPOS[a.tipo_mime] || "draft";
      previa.appendChild(icone);
    }
    const info = document.createElement("div");
    info.className = "flag-anexo-info";
    const nome = document.createElement("a");
    nome.className = "flag-anexo-nome";
    nome.href = url;
    nome.target = "_blank";
    nome.rel = "noopener";
    nome.textContent = a.nome_arquivo;
    nome.title = a.nome_arquivo;
    if (a.imagem) nome.addEventListener("click", (e) => { e.preventDefault(); abrirVisualizadorImagem(url, a.nome_arquivo); });
    const det = document.createElement("small");
    det.textContent = `${flagTamanhoTexto(a.tamanho)} · ${a.enviado_por_nome || "—"} · ${flagDataBR(a.enviado_em)}`;
    det.title = det.textContent;
    info.append(nome, det);
    const acoes = document.createElement("div");
    acoes.className = "flag-anexo-acoes";
    const baixar = document.createElement("a");
    baixar.className = "btn-link-inline";
    baixar.href = `${url}?baixar=1`;
    baixar.textContent = "Baixar";
    acoes.appendChild(baixar);
    if (a.pode_remover) {
      const remover = document.createElement("button");
      remover.type = "button";
      remover.className = "btn-link-inline";
      remover.textContent = "Remover";
      remover.addEventListener("click", () => {
        if (!confirm(`Remover o anexo "${a.nome_arquivo}"?`)) return;
        flagAcao(() => flagApi(`/api/flags/${flagAtual.id}/anexos/${a.id}`, "DELETE"));
      });
      acoes.appendChild(remover);
    }
    card.append(previa, info, acoes);
    lista.appendChild(card);
  });
}

// Visualizador: imagem grande por cima do detalhe da flag, sem sair da página.
// Fecha no Esc, no "Fechar" ou clicando fora da imagem.
function abrirVisualizadorImagem(url, nome) {
  const img = el("flag-imagem-grande");
  img.src = url;
  img.alt = nome || "";
  el("flag-imagem-nome").textContent = nome || "";
  el("flag-imagem-nome").title = nome || "";
  el("flag-imagem-baixar").href = `${url}?baixar=1`;
  el("flag-imagem-nova-aba").href = url;
  el("overlay-flag-imagem").classList.remove("hidden");
  el("flag-imagem-fechar").focus();
}

function fecharVisualizadorImagem() {
  el("overlay-flag-imagem").classList.add("hidden");
  el("flag-imagem-grande").removeAttribute("src");
}

el("flag-imagem-fechar").addEventListener("click", fecharVisualizadorImagem);
el("overlay-flag-imagem").addEventListener("click", (e) => {
  if (e.target === e.currentTarget || e.target.classList.contains("visualizador-imagem")) fecharVisualizadorImagem();
});
el("overlay-flag-imagem").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.stopPropagation(); fecharVisualizadorImagem(); }
});

el("flag-anexar").addEventListener("click", () => el("flag-anexo-input").click());
el("flag-anexo-input").addEventListener("change", async (e) => {
  const arquivos = [...e.target.files];
  e.target.value = "";
  await flagEnviarAnexos(arquivos);
});
// Colar print (Ctrl+V) em qualquer lugar do detalhe. Colar texto num campo
// continua normal: só age quando o que foi colado tem arquivo.
el("overlay-flag").addEventListener("paste", (e) => {
  if (el("overlay-flag").classList.contains("hidden")) return;
  const arquivos = [...((e.clipboardData && e.clipboardData.files) || [])];
  if (!arquivos.length) return;
  if (!flagAtual || !flagAtual.aberta || !podeOperarFicha()) return;
  e.preventDefault();
  flagEnviarAnexos(arquivos);
});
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
el("flag-retirar-quadro").addEventListener("click", async () => {
  if (!(await flagsRetirarDoQuadro(flagAtual))) return;
  fecharOcorrenciaFlag();
  if (flagAoMudar) flagAoMudar(flagAtual);
});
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
// Modal curto (2026-12-07), SÓ pra registrar um cancelamento novo: aberto pelo
// "⋯" da Ficha e pela flag encerrada como "Virou churn". Ver/editar/desfazer
// um churn existente é na aba Churn da Ficha (static/js/ficha-churn.js). O
// "tipo" (fase) é do servidor: mostrado, nunca enviado.
const CHURN_CAMPOS_TEXTO = {
  motivo_cancelamento: "churn-motivo-cancelamento",
  motivo_detalhe: "churn-motivo-detalhe",
};
let churnClienteId = null;
let churnAoSalvar = null;

// Leva pra aba Churn da Ficha do cliente (já aberta ou não).
function irParaAbaChurn(idcentral) {
  if (!idcentral) return;
  const atual = fichaClienteAtual;
  const naFicha = !el("tela-ficha-cliente").classList.contains("hidden");
  if (naFicha && atual && String(atual.idcentral) === String(idcentral)) {
    if (fichaAbaAtual !== "churn" && !podeSairDaAbaFicha()) return;
    mostrarFichaAba("churn");
    return;
  }
  irParaTela("ficha", { idcentral: String(idcentral), sub: "churn" });
}

async function abrirFormularioChurn(clienteId, { aoSalvar, somenteSeAtivo = false } = {}) {
  let dados;
  try {
    dados = await flagApi(`/api/clientes/${clienteId}/churn`);
  } catch (e) {
    alert(e.message);
    return;
  }
  const { cliente, fase, churn } = dados;
  if (churn) {
    // Já cancelado: vindo da flag não faz nada; do resto, vai pra aba Churn.
    if (!somenteSeAtivo) irParaAbaChurn(cliente.idcentral);
    return;
  }
  if (!podeOperarFicha()) return;
  churnClienteId = clienteId;
  churnAoSalvar = aoSalvar || null;

  el("churn-cliente").textContent = cliente.idcentral ? `${cliente.nome} · IdCentral ${cliente.idcentral}` : cliente.nome;
  el("churn-data-saida").value = dataLocalIsoDe(Date.now());
  el("churn-fase").value = fase || "";
  Object.values(CHURN_CAMPOS_TEXTO).forEach((id) => { el(id).value = ""; });
  flagMostrarErro("churn-erro", "");
  el("overlay-churn").classList.remove("hidden");
  el("churn-motivo-cancelamento").focus();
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

// Depois de registrar/editar/desfazer na Ficha: recarrega a ficha. Registrar
// e editar abrem na aba Churn; desfazer passa "geral" (a aba Churn some).
function fichaRecarregarAposChurn(aba = "churn") {
  const atual = fichaClienteAtual;
  if (!atual || !atual.idcentral) return;
  fichaClienteCache.delete(atual.idcentral);
  if (aba !== fichaAbaAtual) atualizarUrlAbaFicha(aba, true);
  carregarFichaCliente(atual.idcentral, aba);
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
  const corpo = { data_saida: el("churn-data-saida").value };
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
el("flags-busca").addEventListener("input", renderizarFlags);
el("flags-atualizar").addEventListener("click", carregarFlagsCrm);
el("flags-nova").addEventListener("click", () => abrirNovaFlag({ aoCriar: carregarFlagsCrm }));

// --- CRM: lista de Clientes (todos os estágios) ---
// O Dashboard CRM é React (frontend/src/telas/dashboard-crm/).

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

// "Sem comercial": mesmo esquema do "Sem CSM", pro filtro de Comercial.
const CRM_FILTRO_SEM_VENDEDOR = "__sem_vendedor__";
function adicionarOpcaoSemVendedor(selectEl) {
  const atual = selectEl.value;
  selectEl.querySelector(`option[value="${CRM_FILTRO_SEM_VENDEDOR}"]`)?.remove();
  if (!crmClientesCache.some((c) => !c.vendedor)) {
    if (atual === CRM_FILTRO_SEM_VENDEDOR) selectEl.value = "";
    return;
  }
  const opt = document.createElement("option");
  opt.value = CRM_FILTRO_SEM_VENDEDOR;
  opt.textContent = "Sem comercial";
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
  data_entrada: (c) => c.data_entrada || "", // ISO AAAA-MM-DD: ordena certo como texto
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
    aplicarSetaOrdenacao(th, th.dataset.crmOrdem === crmClientesOrdem.coluna ? crmClientesOrdem.dir : null);
  });
}

// Filtros vindos de fora (ponte do Dashboard CRM): ficam pendentes até a
// lista preencher as opções de cada select (Estado na hora; CS e Comercial
// depois de buscar os nomes). undefined = nada pendente; "" = limpar.
const crmFiltrosPendentes = { estado: undefined, csm: undefined, vendedor: undefined };
const CRM_FILTRO_SELECT = { estado: "crm-clientes-filtro-estado", csm: "crm-clientes-filtro-csm", vendedor: "crm-clientes-filtro-vendedor" };
const CRM_FILTRO_ROTULO_ESPECIAL = { [CRM_FILTRO_SEM_CSM]: "Sem CSM", [CRM_FILTRO_SEM_VENDEDOR]: "Sem comercial" };
function aplicarFiltroPendenteCrm(campo, consumir) {
  const valor = crmFiltrosPendentes[campo];
  if (valor === undefined) return;
  const sel = el(CRM_FILTRO_SELECT[campo]);
  if (valor && ![...sel.options].some((o) => o.value === valor)) {
    const opt = document.createElement("option");
    opt.value = valor;
    opt.textContent = CRM_FILTRO_ROTULO_ESPECIAL[valor] || valor;
    sel.appendChild(opt);
  }
  sel.value = valor;
  if (consumir) crmFiltrosPendentes[campo] = undefined;
}

// Ponte React -> antigo: cliques do Dashboard CRM (React) abrem CRM > Clientes
// filtrada. Tudo opcional; o que não vier limpa o filtro. `estagio` vazio =
// todas as etapas; `csm`/`vendedor` aceitam CRM_FILTRO_SEM_CSM /
// CRM_FILTRO_SEM_VENDEDOR (o React repete os valores em
// frontend/src/telas/dashboard-crm/dados.ts). O estado vai pro filtro próprio de Estado (não pra
// busca livre, que também casava nome de cliente — ex.: "MG" em "MG SETEL").
window.abrirClientesCrmFiltrados = ({ uf = "", estagio = "", csm = "", vendedor = "" } = {}) => {
  irParaTela("clientes-crm");
  Object.assign(crmFiltrosPendentes, { estado: uf, csm, vendedor });
  setTimeout(() => {
    el("crm-clientes-filtro-etapa").value = estagio || "";
    el("crm-clientes-busca").value = "";
    ["estado", "csm", "vendedor"].forEach((campo) => aplicarFiltroPendenteCrm(campo, false));
    renderClientesCrmTabela();
  }, 0);
};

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
    if (vendedor === CRM_FILTRO_SEM_VENDEDOR) { if (c.vendedor) return false; }
    else if (vendedor && (c.vendedor || "") !== vendedor) return false;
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
    const tdEntrada = document.createElement("td");
    tdEntrada.textContent = c.data_entrada ? formatarDataBRSimples(c.data_entrada) : "—";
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

    tr.append(tdCliente, tdIdcentral, tdEntrada, tdCsm, tdVendedor, tdEtapa, tdEstado, tdBoleto);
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
    aplicarFiltroPendenteCrm("estado", true);
    popularFiltroResponsaveis(el("crm-clientes-filtro-csm"), "cs", crmClientesCache.map(responsavelExibido), "Todos os responsáveis")
      .then(() => {
        adicionarOpcaoSemCsm(el("crm-clientes-filtro-csm"));
        if (crmFiltrosPendentes.csm !== undefined) { aplicarFiltroPendenteCrm("csm", true); renderClientesCrmTabela(); }
      });
    popularFiltroResponsaveis(el("crm-clientes-filtro-vendedor"), "comercial", crmClientesCache.map((c) => c.vendedor), "Todos os comerciais")
      .then(() => {
        adicionarOpcaoSemVendedor(el("crm-clientes-filtro-vendedor"));
        if (crmFiltrosPendentes.vendedor !== undefined) { aplicarFiltroPendenteCrm("vendedor", true); renderClientesCrmTabela(); }
      });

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

// --- CRM: Churn --- virou tela React (frontend/src/telas/churn/, Fase 3 do
// docs/PLANO_MIGRACAO_REACT.md); o roteador monta com montarIlhaReact.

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

NAV_BOTOES["projetos-crm"]?.addEventListener("click", () => irParaTela("projetos-crm"));

