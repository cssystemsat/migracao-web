// --- CRM → NPS --- virou tela React (frontend/src/telas/nps/, Fase 4 do
// docs/PLANO_MIGRACAO_REACT.md, 2026-12-16); o roteador monta com montarIlhaReact.

// --- FLAGS — componentes de flag compartilhados (2026-12-05) ---
// O QUADRO CRM → Flags e o DETALHE da flag (abrirOcorrenciaFlag) viraram
// React (frontend/src/telas/flags/, 2026-12-16). Aqui ficam os componentes
// que o quadro e o detalhe (por pontes no window), a Ficha e o Histórico
// ainda usam: encerrar (abrirEncerrarFlag), nova flag (abrirNovaFlag),
// retirar do quadro (flagsRetirarDoQuadro), churn e os rótulos.
// Colunas desde 2026-12-10 (espelham flags_sql.STATUS_ABERTA + "resolvida";
// o select de status do modal usa esta lista, e a tela React tem a mesma em
// frontend/src/telas/flags/dados.ts).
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
const FLAGS_NIVEL_ROTULO = { yellow: "Yellow", red: "Red", black: "Black" };
const FLAGS_DESFECHO_ROTULO = { resolvida: "Resolvida", virou_churn: "Virou churn", cancelada: "Cancelada" };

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

// Retira uma flag encerrada do quadro (POST /api/flags/<id>/retirar-quadro).
// Devolve true se retirou (quem chamou atualiza a sua tela); a flag continua
// na Ficha. Usado pelo modal da ocorrência e pelo quadro React.
async function flagsRetirarDoQuadro(f) {
  if (!confirm(`Retirar a flag de ${f.cliente ? f.cliente.nome : "este cliente"} do quadro agora?\n\nEla continua guardada na Ficha do cliente.`)) return false;
  try {
    await flagApi(`/api/flags/${f.id}/retirar-quadro`, "POST");
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
}

// --- Detalhe da flag ----------------------------------------------------------
// O modal da ocorrência (abrirOcorrenciaFlag), com anexos e visualizador de
// imagem, virou React em 2026-12-16 (frontend/src/telas/flags/detalhe/). O
// main.tsx registra window.abrirOcorrenciaFlag com a mesma assinatura, então
// a Ficha, o Histórico e o sininho chamam igual. Fica aqui só o que o
// Histórico ainda usa (FLAG_EVENTO_TITULO) e o que a nova flag usa.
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

// --- Pessoas (acompanhantes da nova flag) ------------------------------------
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
// preventDefault: o detalhe da flag (React, por baixo) não fecha junto no Esc.
el("overlay-flag-encerrar").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); fecharEncerrarFlag(); } });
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
    // Quadro React: registra a recarga enquanto está montado.
    if (window.recarregarQuadroFlags) window.recarregarQuadroFlags();
    return;
  }
  const atual = fichaClienteAtual;
  if (!el("tela-ficha-cliente").classList.contains("hidden") && atual && atual.implantacao && atual.implantacao.id === clienteId) {
    fichaRecarregarAposChurn();
  }
}

el("churn-fechar").addEventListener("click", fecharFormularioChurn);
el("overlay-churn").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); fecharFormularioChurn(); } });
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

