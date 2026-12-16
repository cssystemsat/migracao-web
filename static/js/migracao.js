// --- CLIENTES EM MIGRAÇÃO ---
const overlayMigracao = el("overlay-migracao");
const modalMigracaoEl = el("modal-migracao");
const migracaoSidebarConfig = el("migracao-sidebar-config");
const formMigracao = el("form-migracao");
const migracaoModalTitulo = el("migracao-modal-titulo");
const wrapMigracaoNome = el("migracao-nome-wrap");
const inputMigracaoNome = el("migracao-nome");
const inputMigracaoIdcentral = el("migracao-idcentral");
const inputMigracaoCs = el("migracao-cs");
// Responsável operacional (2026-12-15): quem opera a migração, qualquer
// usuário ativo — geralmente João ou Duda. Não é o CSM do cliente.
const inputMigracaoResponsavelOp = el("migracao-responsavel-op");
const inputMigracaoEtapa = el("migracao-etapa");
const inputMigracaoPlataforma = el("migracao-plataforma");
const inputMigracaoLinkAcessoOrigem = el("migracao-link-acesso-origem");
const inputMigracaoLoginAcessoOrigem = el("migracao-login-acesso-origem");
const inputMigracaoSenhaAcessoOrigem = el("migracao-senha-acesso-origem");
const inputMigracaoLinkPlanilha = el("migracao-link-planilha");
const btnCriarPlanilhaMigracao = el("btn-criar-planilha-migracao");
const btnLiberarLinkPlanilha = el("btn-liberar-link-planilha");
const inputMigracaoQtdClientes = el("migracao-qtd-clientes");
const inputMigracaoQtdPlacas = el("migracao-qtd-placas");
const inputMigracaoPercentual = el("migracao-percentual");
// Colunas do Kanban de Migração (2026-12-14) — precisa bater com
// migracao_etapas.py e com o <select id="migracao-etapa">. A etapa muda só
// arrastando o card (POST .../etapa); "Paralisada" pede o motivo. Os rótulos
// antigos ficam no mapa só pra exibir migração encerrada no Histórico.
const MIGRACAO_ETAPA_LABELS = {
  analise: "Análise / Coleta de Dados",
  aguardando_comandos: "Aguardando envio de Comandos",
  comando_enviado: "Comando enviado",
  conferencia: "Conferência e Reenvio",
  paralisada: "Paralisada",
  importacao: "Importação",
  comandos: "Envio de Comandos",
  concluido: "Validação / Concluído",
};
const MIGRACAO_ETAPAS_ORDEM = ["analise", "aguardando_comandos", "comando_enviado", "conferencia", "paralisada"];
const MIGRACAO_ETAPA_PARALISADA = "paralisada";
// Status de uma tentativa de migração (clientes/<id>/migracoes/<id>) — precisa
// bater com STATUS_MIGRACAO_VALIDOS no app.py.
const MIGRACAO_STATUS_LABELS = {
  em_andamento: "Em andamento",
  concluida: "Concluída",
  cancelada: "Cancelada",
  incompleta: "Incompleta",
};

let clienteMigracaoAtualId = null;
let veiculosMigracaoModelosCache = []; // {modelo, porta, comando_template}[] do cliente atual
let migracaoClientesCache = [];
let migracaoView = "kanban"; // "kanban" | "lista"
let migracaoFiltroTexto = "";
let migracaoFiltroCs = "";
// Filtro do responsável pela migração: "" = todos, MIG_FILTRO_SEM_RESP = sem ninguém.
let migracaoFiltroResponsavel = "";
const MIG_FILTRO_SEM_RESP = "__sem__";

async function carregarClientesMigracao() {
  mostrarPlaceholder("Carregando clientes em migração...");
  try {
    const r = await fetch("/api/migracao/clientes");
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao carregar.");
    migracaoClientesCache = data.clientes || [];
    await mostrarTabelaMigracao();
  } catch (err) {
    mostrarErro(String(err));
  }
}

// Monta só o <table> — mesmo padrão de construirTabelaImplantacao.
// "Excluir" na tela de Migração = CANCELAR a migração ativa (vai pro
// Histórico da Ficha como "Cancelada"). Nunca apaga o cliente: migração não
// cria mais cliente (2026-11-26) — o cadastro sempre existe por conta própria.
// Rota de uma ação da migração. Empresa FORA DO CRM (2026-12-15, sem
// cliente) usa /api/migracoes/<id>/<acao>.
function urlAcaoMigracao(c, acao) {
  return c.fora_crm
    ? `/api/migracoes/${c.migracao_id}/${acao}`
    : `/api/clientes/${c.cliente_id}/migracoes/${c.migracao_id}/${acao}`;
}

// Clique no card/linha: cliente do CRM abre a Ficha na aba Migração; empresa
// fora do CRM abre o resumo dela com o aviso.
function abrirMigracaoDoControle(c) {
  if (c.fora_crm) {
    abrirModalMigracaoForaCrm(c, true);
    return;
  }
  abrirClienteOuFicha(c, abrirVeiculosMigracao, "migracao");
}

async function excluirClienteMigracao(c) {
  const aviso = c.fora_crm
    ? `Cancelar a migração de "${c.nome}"? Ela vai pro histórico como cancelada.`
    : `Cancelar a migração de "${c.nome}"? O cadastro do cliente continua existindo — a migração vai pro histórico como cancelada.`;
  if (!confirm(aviso)) return;
  const motivo = prompt("Motivo do cancelamento (opcional):", "") || "";
  try {
    const r = await fetch(urlAcaoMigracao(c, "cancelar"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao cancelar.");
    await carregarClientesMigracao();
  } catch (err) {
    mostrarErro(String(err));
  }
}

function construirTabelaMigracao(clientes) {
  const headers = ["Nome", "Responsável", "CSM", "Etapa", "Plataforma de origem", "Quantidade de Clientes", "Quantidade de Placas", "Porcentagem da migração", ""];
  const table = document.createElement("table");
  table.className = "tabela-saida";

  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  headers.forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (clientes.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = headers.length;
    td.textContent = "Nenhuma migração ativa. Clique em \"+ Adicionar migração\" pra começar.";
    td.style.color = "#6b7280";
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
  clientes.forEach((c) => {
    const tr = document.createElement("tr");
    tr.className = "linha-clicavel";
    tr.title = c.fora_crm ? "Empresa fora do CRM — ver a migração" : "Abrir a Ficha do cliente na aba Migração";
    tr.addEventListener("click", () => abrirMigracaoDoControle(c));
    const etapaLabelMig = MIGRACAO_ETAPA_LABELS[c.etapa] || MIGRACAO_ETAPA_LABELS.analise;
    [c.nome, c.responsavel_operacional, c.cs, etapaLabelMig, c.plataforma_origem, c.qtd_clientes, c.qtd_placas, `${c.percentual_migracao}%`].forEach((v) => {
      const td = document.createElement("td");
      td.textContent = v === null || v === undefined || v === "" ? "-" : String(v);
      tr.appendChild(td);
    });

    const tdAcoes = document.createElement("td");
    tdAcoes.className = "acoes-credencial";

    const btnConfig = document.createElement("button");
    btnConfig.className = "btn-engrenagem";
    btnConfig.classList.add("btn-engrenagem-icone");
    btnConfig.title = "Configurar CS, plataforma, percentual...";
    aplicarIconeEngrenagem(btnConfig);
    btnConfig.addEventListener("click", (e) => {
      e.stopPropagation();
      abrirModalMigracao(c);
    });
    // Configuração completa (veículos, modelos...) só existe pra cliente do CRM.
    if (!c.fora_crm) tdAcoes.appendChild(btnConfig);

    const btnExcluirCliente = document.createElement("button");
    btnExcluirCliente.className = "btn-engrenagem btn-excluir";
    btnExcluirCliente.textContent = "🗑";
    btnExcluirCliente.title = "Excluir cliente";
    btnExcluirCliente.addEventListener("click", (e) => {
      e.stopPropagation();
      excluirClienteMigracao(c);
    });
    tdAcoes.appendChild(btnExcluirCliente);

    tr.appendChild(tdAcoes);

    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  return table;
}

// Card genérico de Kanban: monta a coluna por etapa e delega o conteúdo de cada
// card pra quem chama (hoje só a Migração usa — o Kanban de Implantação, com
// seus 5 marcos fixos, tem sua própria versão em construirKanbanMarcos).
// Colunas em número fixo (uma por etapa, não rolagem infinita de cards), então
// usa grid-template-columns com a MESMA contagem de colunas — igual ao
// .kmarcos-board da Implantação — pra encolher direitinho em telas menores
// (ex.: sidebar aberta) em vez de manter uma largura mínima grande e forçar
// scroll horizontal à toa.
// `aoMoverCard(c, etapaDestino)` (opcional): liga o arrastar-e-soltar — o
// card vira arrastável e cada coluna aceita soltar. Clicar (sem arrastar)
// continua chamando aoClicarCard.
function construirKanban(clientes, etapasOrdem, etapaLabels, campoEtapa, montarConteudoCard, aoClicarCard, aoMoverCard) {
  const board = document.createElement("div");
  board.className = "kanban-board";
  board.style.gridTemplateColumns = `repeat(${etapasOrdem.length}, minmax(200px, 1fr))`;
  let arrastando = null;
  etapasOrdem.forEach((etapaId) => {
    const doColuna = clientes.filter((c) => (c[campoEtapa] || etapasOrdem[0]) === etapaId);

    const coluna = document.createElement("div");
    coluna.className = "kanban-coluna";
    coluna.dataset.etapa = etapaId;
    if (aoMoverCard) {
      coluna.addEventListener("dragover", (e) => {
        if (!arrastando) return;
        e.preventDefault();
        coluna.classList.add("kanban-coluna-alvo");
      });
      coluna.addEventListener("dragleave", (e) => {
        if (!coluna.contains(e.relatedTarget)) coluna.classList.remove("kanban-coluna-alvo");
      });
      coluna.addEventListener("drop", (e) => {
        e.preventDefault();
        coluna.classList.remove("kanban-coluna-alvo");
        const c = arrastando;
        arrastando = null;
        if (c && (c[campoEtapa] || etapasOrdem[0]) !== etapaId) aoMoverCard(c, etapaId);
      });
    }

    const cabecalho = document.createElement("div");
    cabecalho.className = "kanban-coluna-cabecalho";
    const nomeEtapa = document.createElement("span");
    nomeEtapa.className = "kanban-coluna-nome";
    nomeEtapa.textContent = etapaLabels[etapaId] || etapaId;
    const contagem = document.createElement("span");
    contagem.className = "kanban-coluna-contagem";
    contagem.textContent = String(doColuna.length);
    cabecalho.appendChild(nomeEtapa);
    cabecalho.appendChild(contagem);
    coluna.appendChild(cabecalho);

    if (doColuna.length === 0) {
      const vazio = document.createElement("div");
      vazio.className = "kanban-vazio";
      vazio.textContent = "Nenhum cliente nesta etapa";
      coluna.appendChild(vazio);
    }

    doColuna.forEach((c) => {
      // Div, não button: o conteúdo do card (montarConteudoCard) inclui o botão
      // "Ficha", e button dentro de button é HTML inválido.
      const card = document.createElement("div");
      card.className = "kanban-card";
      card.addEventListener("click", () => aoClicarCard(c));
      if (aoMoverCard) {
        card.draggable = true;
        card.addEventListener("dragstart", (e) => {
          arrastando = c;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(c.migracao_id || c.id));
          card.classList.add("kanban-card-arrastando");
        });
        card.addEventListener("dragend", () => {
          arrastando = null;
          card.classList.remove("kanban-card-arrastando");
          board.querySelectorAll(".kanban-coluna-alvo").forEach((col) => col.classList.remove("kanban-coluna-alvo"));
        });
      }
      const conteudo = montarConteudoCard(c);
      // .risco-borda é marcado no conteúdo (só quem conhece as regras de
      // negócio de cada tipo de card sabe se aplica) mas a borda em si
      // precisa ir no .kanban-card de fora — é ele que tem a borda visível.
      if (conteudo.classList.contains("risco-borda")) card.classList.add("kanban-card-risco");
      card.appendChild(conteudo);
      coluna.appendChild(card);
    });

    board.appendChild(coluna);
  });
  return board;
}

// Linha "rótulo: valor" com o mesmo padrão de hierarquia do card de
// Implantação (.kmarcos-card-linha strong) — rótulo cinza, valor em negrito
// escuro — em vez de tudo no mesmo cinza sem destaque.
function criarMetaKanbanMigracao(prefixo, valorForte, sufixo) {
  const linha = document.createElement("div");
  linha.className = "kanban-card-meta";
  if (prefixo) linha.appendChild(document.createTextNode(prefixo));
  const forte = document.createElement("strong");
  forte.textContent = valorForte;
  linha.appendChild(forte);
  if (sufixo) linha.appendChild(document.createTextNode(sufixo));
  return linha;
}

function montarConteudoCardMigracao(c) {
  const wrap = document.createElement("div");
  wrap.className = "kanban-card-conteudo";

  const nome = document.createElement("div");
  nome.className = "kanban-card-nome";
  nome.textContent = c.nome;
  wrap.appendChild(nome);

  // Card (2026-12-14): nome, CSM, tempo na etapa, barra de placas migradas
  // (migradas/total, contando como a aba Migração da Ficha) e plataforma de
  // origem ("-" quando não cadastrada). Paralisada mostra também o motivo.
  // Empresa fora do CRM: selo no lugar do CSM (não tem cadastro).
  if (c.fora_crm) {
    const selo = document.createElement("span");
    selo.className = "migracao-selo-fora-crm";
    selo.textContent = "Fora do CRM";
    selo.title = "Esta empresa não está no CRM — os dados ficam só no controle de Migração.";
    wrap.appendChild(selo);
  } else {
    wrap.appendChild(linhaCardMarcos("pessoa", c.cs ? `CSM: ${c.cs}` : "Sem CSM"));
  }
  // Quem opera a migração (2026-12-15) — vale também pra fora do CRM.
  const resp = document.createElement("span");
  if (c.responsavel_operacional) {
    resp.appendChild(document.createTextNode("Responsável: "));
    const forte = document.createElement("strong");
    forte.textContent = c.responsavel_operacional;
    resp.appendChild(forte);
  } else {
    resp.textContent = "Sem responsável pela migração";
    resp.className = "migracao-card-sem-responsavel";
  }
  wrap.appendChild(linhaCardMarcos("pessoa", resp));

  const dias = migracaoDiasNaEtapa(c.etapa_desde);
  if (dias !== null) {
    const frag = document.createElement("span");
    frag.appendChild(document.createTextNode("Na etapa há "));
    const forte = document.createElement("strong");
    forte.textContent = dias === 0 ? "menos de 1 dia" : `${dias} dia${dias === 1 ? "" : "s"}`;
    frag.appendChild(forte);
    wrap.appendChild(linhaCardMarcos("calendario", frag));
  }

  wrap.appendChild(criarMetaKanbanMigracao("Origem: ", c.plataforma_origem || "-"));

  const migradas = Number(c.placas_migradas) || 0;
  const total = Number(c.placas_total) || 0;
  const progresso = document.createElement("div");
  progresso.className = "migracao-card-progresso";
  const barraBg = document.createElement("div");
  barraBg.className = "progresso-bar-bg";
  const barra = document.createElement("div");
  barra.className = "progresso-bar";
  const pct = total ? Math.round((100 * migradas) / total) : 0;
  barra.style.width = `${pct}%`;
  barraBg.appendChild(barra);
  const legenda = document.createElement("span");
  legenda.className = "migracao-card-placas";
  legenda.textContent = total ? `${migradas}/${total} placas migradas (${pct}%)` : "Nenhuma placa importada";
  progresso.append(barraBg, legenda);
  wrap.appendChild(progresso);

  if (c.etapa === MIGRACAO_ETAPA_PARALISADA && c.motivo_paralisacao) {
    const motivo = document.createElement("div");
    motivo.className = "migracao-card-motivo";
    motivo.textContent = c.motivo_paralisacao;
    motivo.title = `Por que está paralisada: ${c.motivo_paralisacao}`;
    wrap.appendChild(motivo);
  }

  return wrap;
}

// Dias corridos desde que entrou na etapa. `etapa_desde` vem como data-hora
// ISO (UTC) ou, nas migrações de antes da coluna, como "AAAA-MM-DD" (início).
function migracaoDiasNaEtapa(valor) {
  if (!valor) return null;
  if (!String(valor).includes("T")) return diasDesdeEntrada(valor);
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return diasDesdeEntrada(local);
}

// Arrastou o card pra outra coluna: "Paralisada" pede o motivo antes; o resto
// grava direto. Cada mudança vira acontecimento na Timeline (servidor).
function moverCardMigracao(c, etapa) {
  if (etapa === MIGRACAO_ETAPA_PARALISADA) {
    abrirModalParalisarMigracao(c);
    return;
  }
  enviarEtapaMigracao(c, etapa, "");
}

async function enviarEtapaMigracao(c, etapa, motivo) {
  try {
    const r = await fetch(urlAcaoMigracao(c, "etapa"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ etapa, motivo }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao mover a migração.");
    await carregarClientesMigracao();
    return true;
  } catch (err) {
    alert(err.message || String(err));
    return false;
  }
}

const overlayParalisarMigracao = el("overlay-paralisar-migracao");
const formParalisarMigracao = el("form-paralisar-migracao");
let migracaoParalisarAlvo = null;

function abrirModalParalisarMigracao(c) {
  migracaoParalisarAlvo = c;
  el("paralisar-migracao-cliente").textContent = c.nome || "";
  el("paralisar-migracao-motivo").value = "";
  el("paralisar-migracao-erro").classList.add("hidden");
  overlayParalisarMigracao.classList.remove("hidden");
  el("paralisar-migracao-motivo").focus();
}

function fecharModalParalisarMigracao() {
  overlayParalisarMigracao.classList.add("hidden");
  migracaoParalisarAlvo = null;
}

el("paralisar-migracao-fechar").addEventListener("click", fecharModalParalisarMigracao);
el("paralisar-migracao-cancelar").addEventListener("click", fecharModalParalisarMigracao);
formParalisarMigracao.addEventListener("submit", async (e) => {
  e.preventDefault();
  const motivo = el("paralisar-migracao-motivo").value.trim();
  const erro = el("paralisar-migracao-erro");
  if (!motivo) {
    erro.textContent = "Informe por que a migração está paralisada.";
    erro.classList.remove("hidden");
    return;
  }
  if (!migracaoParalisarAlvo) return;
  const botao = el("paralisar-migracao-salvar");
  botao.disabled = true;
  const ok = await enviarEtapaMigracao(migracaoParalisarAlvo, MIGRACAO_ETAPA_PARALISADA, motivo);
  botao.disabled = false;
  if (ok) fecharModalParalisarMigracao();
});

// Barra de estatísticas acima do Kanban — mesmo padrão visual da barra de
// Implantação (construirBarraStatsMarcos), só que com métricas que existem
// de fato pros clientes em migração.
function construirBarraStatsMigracao(clientes) {
  const barra = document.createElement("div");
  barra.className = "kmarcos-stats";

  function bloco(rotulo, valor, classe) {
    const b = document.createElement("div");
    b.className = `kmarcos-stat${classe ? ` ${classe}` : ""}`;
    const r = document.createElement("span");
    r.className = "kmarcos-stat-rotulo";
    r.textContent = rotulo;
    const v = document.createElement("span");
    v.className = "kmarcos-stat-valor";
    v.textContent = String(valor);
    b.appendChild(r);
    b.appendChild(v);
    barra.appendChild(b);
  }

  const paralisadas = clientes.filter((c) => c.etapa === MIGRACAO_ETAPA_PARALISADA).length;
  const migradas = clientes.reduce((s, c) => s + (Number(c.placas_migradas) || 0), 0);
  const total = clientes.reduce((s, c) => s + (Number(c.placas_total) || 0), 0);
  bloco("Total", clientes.length, "kmarcos-stat-total");
  bloco("Em andamento", clientes.length - paralisadas, "kmarcos-stat-ok");
  bloco("Paralisadas", paralisadas, "kmarcos-stat-parado");
  bloco("Placas migradas", total ? `${migradas}/${total}` : "0", "kmarcos-stat-total");
  bloco("Sem CSM", clientes.filter((c) => !c.cs && !c.fora_crm).length, "kmarcos-stat-parado");
  return barra;
}

async function mostrarTabelaMigracao() {
  const wrapper = document.createElement("div");
  wrapper.className = "saida-view";

  const toolbar = document.createElement("div");
  toolbar.className = "migracao-toolbar saida-view-toolbar";
  const btnAdicionarCliente = document.createElement("button");
  btnAdicionarCliente.className = "btn-primary";
  btnAdicionarCliente.textContent = "+ Adicionar migração";
  btnAdicionarCliente.addEventListener("click", abrirModalAdicionarMigracao);
  toolbar.appendChild(btnAdicionarCliente);

  const campoBuscaMigracao = criarCampoFiltroLista(migracaoFiltroTexto, (valor) => {
    migracaoFiltroTexto = valor;
    atualizarConteudo();
  });

  const selectFiltroCs = document.createElement("select");
  selectFiltroCs.className = "toolbar-filtro-responsavel";
  const optTodosCs = document.createElement("option");
  optTodosCs.value = "";
  optTodosCs.textContent = "Todos";
  selectFiltroCs.appendChild(optTodosCs);
  (await buscarUsuariosOpcoes("area=CS")).forEach((u) => {
    const opt = document.createElement("option");
    opt.value = u.nome;
    opt.textContent = u.nome;
    selectFiltroCs.appendChild(opt);
  });
  selectFiltroCs.value = migracaoFiltroCs;

  // Responsável pela migração (quem opera): só os nomes que já estão vinculados
  // a alguma migração + "Sem responsável".
  const selectFiltroResp = document.createElement("select");
  selectFiltroResp.className = "toolbar-filtro-responsavel";
  const nomesResp = new Set();
  migracaoClientesCache.forEach((c) => { if (c.responsavel_operacional) nomesResp.add(c.responsavel_operacional); });
  [["", "Todos"], ...[...nomesResp].sort((a, b) => a.localeCompare(b, "pt-BR")).map((n) => [n, n]), [MIG_FILTRO_SEM_RESP, "Sem responsável"]]
    .forEach(([valor, texto]) => {
      const opt = document.createElement("option");
      opt.value = valor;
      opt.textContent = texto;
      selectFiltroResp.appendChild(opt);
    });
  if (migracaoFiltroResponsavel && migracaoFiltroResponsavel !== MIG_FILTRO_SEM_RESP
      && !nomesResp.has(migracaoFiltroResponsavel)) {
    migracaoFiltroResponsavel = "";
  }
  selectFiltroResp.value = migracaoFiltroResponsavel;

  const segView = document.createElement("div");
  segView.className = "segmentado";
  const btnViewKanban = document.createElement("button");
  btnViewKanban.type = "button";
  btnViewKanban.textContent = "Kanban";
  const btnViewLista = document.createElement("button");
  btnViewLista.type = "button";
  btnViewLista.textContent = "Lista";
  segView.appendChild(btnViewKanban);
  segView.appendChild(btnViewLista);
  montarBarraFiltrosToolbar(toolbar, [
    campoBuscaMigracao,
    filtroCampo("Responsável", selectFiltroResp),
    filtroCampo("CSM", selectFiltroCs),
    filtroCampo("Visualização", segView),
  ]);

  wrapper.appendChild(toolbar);

  const conteudoContainer = document.createElement("div");
  conteudoContainer.className = "saida-view-corpo";
  wrapper.appendChild(conteudoContainer);

  function clientesFiltrados() {
    const filtro = normalizarBusca(migracaoFiltroTexto);
    let filtrados = filtro
      ? migracaoClientesCache.filter((c) => normalizarBusca(`${c.nome || ""} ${c.idcentral || ""}`).includes(filtro))
      : migracaoClientesCache.slice();
    if (migracaoFiltroCs) {
      filtrados = filtrados.filter((c) => c.cs === migracaoFiltroCs);
    }
    if (migracaoFiltroResponsavel === MIG_FILTRO_SEM_RESP) {
      filtrados = filtrados.filter((c) => !c.responsavel_operacional);
    } else if (migracaoFiltroResponsavel) {
      filtrados = filtrados.filter((c) => c.responsavel_operacional === migracaoFiltroResponsavel);
    }
    return filtrados;
  }

  function atualizarConteudo() {
    const filtrados = clientesFiltrados();
    conteudoContainer.innerHTML = "";
    if (migracaoView === "kanban") {
      const wrapKanban = document.createElement("div");
      wrapKanban.className = "kmarcos-wrap";
      wrapKanban.appendChild(construirBarraStatsMigracao(filtrados));
      wrapKanban.appendChild(
        construirKanban(filtrados, MIGRACAO_ETAPAS_ORDEM, MIGRACAO_ETAPA_LABELS, "etapa", montarConteudoCardMigracao, abrirMigracaoDoControle, moverCardMigracao)
      );
      conteudoContainer.appendChild(wrapKanban);
    } else {
      conteudoContainer.appendChild(construirTabelaMigracao(filtrados));
    }
    btnViewKanban.classList.toggle("ativo", migracaoView === "kanban");
    btnViewLista.classList.toggle("ativo", migracaoView === "lista");
  }

  selectFiltroCs.addEventListener("change", () => {
    migracaoFiltroCs = selectFiltroCs.value;
    atualizarConteudo();
  });
  selectFiltroResp.addEventListener("change", () => {
    migracaoFiltroResponsavel = selectFiltroResp.value;
    atualizarConteudo();
  });

  btnViewKanban.addEventListener("click", () => { migracaoView = "kanban"; atualizarConteudo(); });
  btnViewLista.addEventListener("click", () => { migracaoView = "lista"; atualizarConteudo(); });

  atualizarConteudo();
  setSaida(wrapper);
}

// Caminho base da API dessa janela de configuração — muda conforme a origem:
// tela antiga solta de Migração (/api/migracao/clientes/<id>) ou uma tentativa
// nova pendurada num cliente (/api/clientes/<id>/migracoes/<id>). Mesmo padrão
// usado no módulo de Veículos (veiculosMigracaoBaseUrl) — um módulo só, sem
// duplicar lógica pras duas origens.
let migracaoConfigBaseUrl = null;
// true quando aberta via cliente da lista única (esconde IdCentral/Responsável,
// que agora vivem no cadastro do cliente, não na tentativa de migração).
let migracaoConfigModoNovo = false;
const wrapMigracaoModelos = el("migracao-modelos-bloco");

// Depois que o link da planilha é salvo uma vez, trava o campo (evita trocar
// ou recriar a planilha sem querer) — só admin vê o botão "Liberar edição",
// que pede confirmação (overlay-liberar-planilha) antes de destravar.
// true só entre confirmar "Liberar edição" e a próxima criação/fechamento —
// é o que diferencia, pro backend, "nunca teve planilha" de "tinha e um admin
// decidiu substituir de propósito" (ver POST .../criar-planilha, campo
// "substituir"). Reseta sempre que o estado do campo é recalculado (abrir
// modal, ou depois de criar uma planilha nova).
let migracaoPlanilhaSubstituir = false;

function aplicarEstadoLinkPlanilha(linkAtual) {
  const travado = Boolean(linkAtual);
  inputMigracaoLinkPlanilha.readOnly = travado;
  inputMigracaoLinkPlanilha.classList.toggle("input-travado", travado);
  btnCriarPlanilhaMigracao.classList.toggle("hidden", travado);
  btnLiberarLinkPlanilha.classList.toggle("hidden", !travado || USUARIO_PERFIL_ATUAL !== "adm");
  migracaoPlanilhaSubstituir = false;
}

async function abrirModalMigracao(cliente) {
  // Sidebar de troca Implantação/Migração só aparece quando o modal é aberto
  // pela engrenagem da Ficha (abrirConfigFicha) — nos outros pontos de
  // entrada (lista de Migração, etc.) começa sempre escondida.
  migracaoSidebarConfig.classList.add("hidden");
  modalMigracaoEl.classList.remove("tem-sidebar-config");
  // "unificado" (ver GET /api/migracao/clientes): nome/idcentral/responsável
  // já são do cliente (clientes/<id>), não da tentativa — edita só pela
  // Ficha dele, mesmo tratamento que abrirConfigMigracaoCliente já dá.
  const unificado = cliente.origem === "unificado";
  migracaoConfigBaseUrl = unificado
    ? `/api/clientes/${cliente.cliente_id}/migracoes/${cliente.migracao_id}`
    : `/api/migracao/clientes/${cliente.id}`;
  migracaoConfigModoNovo = false;
  clienteMigracaoAtualId = cliente.id;
  wrapMigracaoNome.classList.add("hidden");
  wrapMigracaoModelos.classList.remove("hidden");
  el("migracao-idcentral-wrap").classList.toggle("hidden", unificado);
  el("migracao-cs-wrap").classList.toggle("hidden", unificado);
  migracaoModalTitulo.textContent = cliente.nome;
  inputMigracaoIdcentral.value = cliente.idcentral || "";
  const idcentralTravadoMig = USUARIO_PERFIL_ATUAL !== "adm";
  inputMigracaoIdcentral.disabled = idcentralTravadoMig;
  inputMigracaoIdcentral.title = idcentralTravadoMig ? "Só administradores podem alterar o IdCentral." : "";
  await popularSelectUsuariosPorArea(inputMigracaoCs, cliente.cs || "", "area=CS");
  await popularSelectUsuariosPorArea(inputMigracaoResponsavelOp, cliente.responsavel_operacional || "", "");
  inputMigracaoEtapa.value = cliente.etapa || "analise";
  inputMigracaoPlataforma.value = cliente.plataforma_origem || "";
  inputMigracaoLinkAcessoOrigem.value = cliente.link_acesso_origem || "";
  inputMigracaoLoginAcessoOrigem.value = cliente.login_acesso_origem || "";
  inputMigracaoSenhaAcessoOrigem.value = cliente.senha_acesso_origem || "";
  inputMigracaoLinkPlanilha.value = cliente.link_planilha || "";
  inputMigracaoQtdClientes.value = cliente.qtd_clientes || 0;
  inputMigracaoQtdPlacas.value = cliente.qtd_placas || 0;
  inputMigracaoPercentual.value = cliente.percentual_migracao || 0;
  aplicarEstadoLinkPlanilha(cliente.link_planilha);
  overlayMigracao.classList.remove("hidden");
  resetFormMigracaoModelo();
  carregarMigracaoModelos();
}


// Ponto de entrada novo: "Configurações de Migração" de uma tentativa pendurada
// num cliente da lista única — chamada pela Ficha (Migração > engrenagem) e
// pelo botão "Configurações de Migração" no cadastro quando já há uma ativa.
async function abrirConfigMigracaoCliente(implantacao, migracao) {
  migracaoSidebarConfig.classList.add("hidden");
  modalMigracaoEl.classList.remove("tem-sidebar-config");
  migracaoConfigBaseUrl = `/api/clientes/${implantacao.id}/migracoes/${migracao.id}`;
  migracaoConfigModoNovo = true;
  clienteMigracaoAtualId = implantacao.id;
  wrapMigracaoNome.classList.add("hidden");
  wrapMigracaoModelos.classList.remove("hidden");
  // IdCentral/Responsável agora são do cliente (cadastro em Implantação), não
  // da tentativa — escondidos aqui pra não parecer que dá pra editar por aqui.
  el("migracao-idcentral-wrap").classList.add("hidden");
  el("migracao-cs-wrap").classList.add("hidden");
  migracaoModalTitulo.textContent = `${implantacao.cliente} — Configurações de Migração`;
  await popularSelectUsuariosPorArea(inputMigracaoResponsavelOp, migracao.responsavel_operacional || "", "");
  inputMigracaoEtapa.value = migracao.etapa || "analise";
  inputMigracaoPlataforma.value = migracao.plataforma_origem || "";
  inputMigracaoLinkAcessoOrigem.value = migracao.link_acesso_origem || "";
  inputMigracaoLoginAcessoOrigem.value = migracao.login_acesso_origem || "";
  inputMigracaoSenhaAcessoOrigem.value = migracao.senha_acesso_origem || "";
  inputMigracaoLinkPlanilha.value = migracao.link_planilha || "";
  inputMigracaoQtdClientes.value = migracao.qtd_clientes || 0;
  inputMigracaoQtdPlacas.value = migracao.qtd_placas || 0;
  inputMigracaoPercentual.value = migracao.percentual_migracao || 0;
  aplicarEstadoLinkPlanilha(migracao.link_planilha);
  overlayMigracao.classList.remove("hidden");
  resetFormMigracaoModelo();
  carregarMigracaoModelos();
}

el("migracao-modal-fechar").addEventListener("click", () => {
  overlayMigracao.classList.add("hidden");
  fichaConfigContexto = null;
});
migracaoSidebarConfig.querySelectorAll(".modal-sidebar-config-item").forEach((btn) => {
  btn.addEventListener("click", () => mostrarConfigFichaAba(btn.dataset.aba));
});

// Copia a planilha-modelo de cronograma de migração (Drive) e preenche o
// campo "Link da planilha" com a cópia nova — só disponível depois que a
// migração já existe (ver toggles de btnCriarPlanilhaMigracao acima).
btnCriarPlanilhaMigracao.addEventListener("click", async () => {
  if (!migracaoConfigBaseUrl) return;
  const textoOriginal = btnCriarPlanilhaMigracao.textContent;
  btnCriarPlanilhaMigracao.disabled = true;
  btnCriarPlanilhaMigracao.textContent = "Criando...";
  try {
    const r = await fetch(`${migracaoConfigBaseUrl}/criar-planilha`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ substituir: migracaoPlanilhaSubstituir }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(`Erro ao criar planilha: ${data.error || "falha desconhecida"}`);
      return;
    }
    inputMigracaoLinkPlanilha.value = data.link;
    aplicarEstadoLinkPlanilha(data.link);
    // O back-end já salvou no Firestore (ver /criar-planilha), mas o cache
    // local (fichaClienteAtual / migracaoClientesCache) continua com a versão
    // antiga — sem isso, fechar o modal sem clicar "Salvar" e abrir de novo
    // mostrava o campo vazio (dado certo no banco, só a tela desatualizada).
    if (fichaConfigContexto && fichaConfigContexto.implantacao) {
      await carregarFichaCliente(fichaConfigContexto.implantacao.idcentral);
      if (fichaClienteAtual && fichaClienteAtual.migracao) {
        fichaConfigContexto.migracao = fichaClienteAtual.migracao;
      }
    } else {
      await carregarClientesMigracao();
    }
  } catch (err) {
    alert(`Erro ao criar planilha: ${String(err)}`);
  } finally {
    btnCriarPlanilhaMigracao.disabled = false;
    btnCriarPlanilhaMigracao.textContent = textoOriginal;
  }
});

// "Liberar edição" (só admin, ver aplicarEstadoLinkPlanilha) — confirma antes
// de destravar o campo/mostrar "Criar planilha" de novo, pra não substituir a
// planilha já salva sem querer.
const overlayLiberarPlanilha = el("overlay-liberar-planilha");
function fecharLiberarPlanilha() {
  overlayLiberarPlanilha.classList.add("hidden");
}
btnLiberarLinkPlanilha.addEventListener("click", () => overlayLiberarPlanilha.classList.remove("hidden"));
el("liberar-planilha-fechar").addEventListener("click", fecharLiberarPlanilha);
el("btn-liberar-planilha-nao").addEventListener("click", fecharLiberarPlanilha);
el("btn-liberar-planilha-sim").addEventListener("click", () => {
  fecharLiberarPlanilha();
  inputMigracaoLinkPlanilha.readOnly = false;
  inputMigracaoLinkPlanilha.classList.remove("input-travado");
  btnCriarPlanilhaMigracao.classList.remove("hidden");
  btnLiberarLinkPlanilha.classList.add("hidden");
  migracaoPlanilhaSubstituir = true;
  inputMigracaoLinkPlanilha.focus();
});

formMigracao.addEventListener("submit", async (e) => {
  e.preventDefault();
  // IdCentral é obrigatório pra todo cliente de migração — é o que liga esse
  // cadastro à Ficha do Cliente (Implantação). Só não vale quando o campo nem
  // aparece (config de uma migração pendurada num cliente que já tem Ficha —
  // abrirConfigMigracaoCliente esconde o wrap porque aí o IdCentral já vem de
  // lá, não dessa tela).
  if (!el("migracao-idcentral-wrap").classList.contains("hidden") && !inputMigracaoIdcentral.value.trim()) {
    inputMigracaoIdcentral.focus();
    return;
  }
  if (!migracaoConfigBaseUrl) return;
  const payload = {
    idcentral: inputMigracaoIdcentral.value.trim(),
    cs: inputMigracaoCs.value.trim(),
    responsavel_operacional: inputMigracaoResponsavelOp.value.trim(),
    // (etapa não vai: muda só arrastando o card no Kanban — 2026-12-14)
    plataforma_origem: inputMigracaoPlataforma.value.trim(),
    link_acesso_origem: inputMigracaoLinkAcessoOrigem.value.trim(),
    login_acesso_origem: inputMigracaoLoginAcessoOrigem.value.trim(),
    senha_acesso_origem: inputMigracaoSenhaAcessoOrigem.value,
    link_planilha: inputMigracaoLinkPlanilha.value.trim(),
    qtd_clientes: inputMigracaoQtdClientes.value,
    qtd_placas: inputMigracaoQtdPlacas.value,
    percentual_migracao: inputMigracaoPercentual.value,
  };
  try {
    const r = await fetch(migracaoConfigBaseUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
    overlayMigracao.classList.add("hidden");
    fichaConfigContexto = null;
      if (migracaoConfigModoNovo) {
      if (fichaClienteAtual && fichaClienteAtual.idcentral) {
        await carregarFichaCliente(fichaClienteAtual.idcentral);
        mostrarFichaAba("migracao");
      }
    } else {
      await carregarClientesMigracao();
    }
  } catch (err) {
    alert(`Erro ao salvar: ${String(err)}`);
  }
});

// --- MODELOS DE RASTREADOR POR CLIENTE (padroniza o Comando pelo Equipamento) ---
const migracaoModelosLista = el("migracao-modelos-lista");
const formMigracaoModelo = el("form-migracao-modelo");
const inputMigracaoModeloNome = el("migracao-modelo-nome");
const inputMigracaoModeloPorta = el("migracao-modelo-porta");
const inputMigracaoModeloComando = el("migracao-modelo-comando");
const btnSalvarMigracaoModelo = el("btn-salvar-migracao-modelo");
const btnCancelarEdicaoMigracaoModelo = el("btn-cancelar-edicao-migracao-modelo");

let migracaoModeloEditandoId = null;

function resolverComandoModelo(template, porta) {
  return (template || "").replace("{porta}", porta || "");
}

async function carregarMigracaoModelos() {
  if (!migracaoConfigBaseUrl) return;
  try {
    const r = await fetch(`${migracaoConfigBaseUrl}/modelos`);
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroEmNode(migracaoModelosLista, data.error || "Falha ao carregar modelos.");
    veiculosMigracaoModelosCache = data.modelos || [];
    renderMigracaoModelosLista();
  } catch (err) {
    mostrarErroEmNode(migracaoModelosLista, String(err));
  }
}

function renderMigracaoModelosLista() {
  migracaoModelosLista.innerHTML = "";
  if (veiculosMigracaoModelosCache.length === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum modelo cadastrado ainda.";
    migracaoModelosLista.appendChild(p);
    return;
  }

  const table = document.createElement("table");
  table.className = "tabela-credenciais";
  const thead = document.createElement("thead");
  thead.innerHTML = "<tr><th>Modelo</th><th>Porta</th><th>Comando</th><th></th></tr>";
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  veiculosMigracaoModelosCache.forEach((m) => {
    const tr = document.createElement("tr");

    const tdModelo = document.createElement("td");
    tdModelo.textContent = m.modelo;

    const tdPorta = document.createElement("td");
    tdPorta.textContent = m.porta || "-";

    const tdComando = document.createElement("td");
    tdComando.textContent = m.comando_template || "-";
    tdComando.className = "comando-item-valor";

    const tdAcoes = document.createElement("td");
    tdAcoes.className = "acoes-credencial";

    const btnEditar = document.createElement("button");
    btnEditar.className = "btn-secondary";
    btnEditar.textContent = "Editar";
    btnEditar.addEventListener("click", () => abrirEdicaoMigracaoModelo(m));
    tdAcoes.appendChild(btnEditar);

    const btnExcluir = document.createElement("button");
    btnExcluir.className = "btn-secondary";
    btnExcluir.textContent = "Excluir";
    btnExcluir.addEventListener("click", () => excluirMigracaoModelo(m.id));
    tdAcoes.appendChild(btnExcluir);

    tr.appendChild(tdModelo);
    tr.appendChild(tdPorta);
    tr.appendChild(tdComando);
    tr.appendChild(tdAcoes);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  migracaoModelosLista.appendChild(table);
}

function resetFormMigracaoModelo() {
  formMigracaoModelo.reset();
  migracaoModeloEditandoId = null;
  btnSalvarMigracaoModelo.textContent = "Adicionar";
  btnCancelarEdicaoMigracaoModelo.classList.add("hidden");
  el("migracao-modelo-status").textContent = "";
}

function abrirEdicaoMigracaoModelo(m) {
  inputMigracaoModeloNome.value = m.modelo;
  inputMigracaoModeloPorta.value = m.porta || "";
  inputMigracaoModeloComando.value = m.comando_template || "";
  migracaoModeloEditandoId = m.id;
  btnSalvarMigracaoModelo.textContent = "Salvar edição";
  btnCancelarEdicaoMigracaoModelo.classList.remove("hidden");
  inputMigracaoModeloNome.focus();
}

btnCancelarEdicaoMigracaoModelo.addEventListener("click", resetFormMigracaoModelo);

formMigracaoModelo.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!migracaoConfigBaseUrl) return;
  const payload = {
    modelo: inputMigracaoModeloNome.value.trim(),
    porta: inputMigracaoModeloPorta.value.trim(),
    comando_template: inputMigracaoModeloComando.value.trim(),
  };
  if (!payload.modelo) return;
  try {
    const url = migracaoModeloEditandoId
      ? `${migracaoConfigBaseUrl}/modelos/${migracaoModeloEditandoId}`
      : `${migracaoConfigBaseUrl}/modelos`;
    const method = migracaoModeloEditandoId ? "PUT" : "POST";
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar modelo: ${data.error || "falha desconhecida"}`);
    resetFormMigracaoModelo();
    await carregarMigracaoModelos();
    const migracaoModeloStatus = el("migracao-modelo-status");
    if (data.veiculos_atualizados > 0) {
      migracaoModeloStatus.textContent = `Comando atualizado em ${data.veiculos_atualizados} veículo(s) já cadastrado(s) com esse modelo.`;
    } else {
      migracaoModeloStatus.textContent = "";
    }
  } catch (err) {
    alert(`Erro ao salvar modelo: ${String(err)}`);
  }
});

async function excluirMigracaoModelo(id) {
  if (!migracaoConfigBaseUrl) return;
  if (!confirm("Excluir este modelo?")) return;
  try {
    const r = await fetch(`${migracaoConfigBaseUrl}/modelos/${id}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`);
    await carregarMigracaoModelos();
  } catch (err) {
    alert(`Erro ao excluir: ${String(err)}`);
  }
}

// --- VEÍCULOS DO CLIENTE EM MIGRAÇÃO ---
const overlayVeiculosMigracao = el("overlay-veiculos-migracao");
const veiculosMigracaoTitulo = el("veiculos-migracao-titulo");
const veiculosMigracaoCorpo = el("veiculos-migracao-corpo");
const btnEnviarSelecionados = el("veiculos-migracao-enviar-selecionados");
const btnSelecionarTodosVeiculos = el("veiculos-migracao-selecionar-todos");
const veiculosMigracaoEnvioStatus = el("veiculos-migracao-envio-status");
const inputVeiculosMigracaoBusca = el("veiculos-migracao-busca");
const chipsVeiculosMigracaoStatus = el("veiculos-migracao-chips-status");

const STATUS_VEICULO_OPCOES = ["Aguardando", "Enviar", "Enviado", "Migrado", "Cancelado", "Sem rastreador"];
const STATUS_VEICULO_CLASSE = {
  Aguardando: "linha-status-aguardando",
  Enviar: "linha-status-enviar",
  Enviado: "linha-status-enviado",
  Migrado: "linha-status-migrado",
  Cancelado: "linha-status-cancelado",
  "Sem rastreador": "linha-status-sem-rastreador",
};
// Caminho base da API pra essa tela — muda conforme de onde ela foi aberta:
// tela antiga de Migração solta (/api/migracao/clientes/<id>) ou a tentativa
// nova pendurada num cliente (/api/clientes/<id>/migracoes/<id>). Toda a lógica
// de edição estilo planilha abaixo usa só essa variável, nunca um id direto —
// é o que permite as duas telas reaproveitarem o mesmo módulo sem duplicar nada.
let veiculosMigracaoBaseUrl = null;
let veiculosMigracaoClienteIdAtual = null; // só de referência/depuração; não usado em nenhuma URL
// Só a PÁGINA atual, filtrada/ordenada pelo backend — ver listar_veiculos_pagina
// em migracoes_sql.py. Central grande (ex. Cartracking) travava a tela quando
// isso guardava a lista inteira e o filtro/ordenação rodava em JS sobre tudo.
let veiculosMigracaoDadosAtuais = [];
// Linhas "novas" (ainda sem id real) adicionadas por "Adicionar linha" — ficam
// fora da paginação do servidor (nunca existiram lá) e são sempre mostradas
// junto da página 0 até serem salvas (ver salvarItemVeiculo).
let veiculosMigracaoLinhasNovas = [];
let veiculosMigracaoTotal = 0;
let veiculosMigracaoResumo = { por_status: {}, total: 0, por_cliente: {} };
let veiculosMigracaoFiltroTexto = "";
let veiculosMigracaoFiltroStatus = ""; // "" = todos
// Filtro "contém" por coluna, estilo Excel (ver trFiltros em
// renderTabelaVeiculosMigracao) — {campo: texto}, combinado em E entre si e
// com busca/status. "col_<campo>" na querystring de GET /veiculos.
let veiculosMigracaoFiltrosColuna = {};
let veiculosMigracaoFiltroColunaAtivo = null; // campo sendo digitado agora, pra devolver o foco depois do re-render
let veiculosMigracaoOrdemCampo = null; // null = ordem padrão do backend (cliente, veiculo)
let veiculosMigracaoOrdemAsc = true;
let veiculosMigracaoPagina = 0;
let veiculosMigracaoDebounceBusca = null;
let veiculosMigracaoDebounceFiltroColuna = null;
const VEICULOS_MIGRACAO_POR_PAGINA = 100;
const veiculosMigracaoSelecionados = new Set();

el("veiculos-migracao-fechar").addEventListener("click", () => overlayVeiculosMigracao.classList.add("hidden"));
async function carregarModelosCacheParaVeiculos(baseUrl) {
  try {
    const r = await fetch(`${baseUrl}/modelos`);
    const data = await parseJsonResponse(r);
    veiculosMigracaoModelosCache = data.ok ? (data.modelos || []) : [];
  } catch (err) {
    veiculosMigracaoModelosCache = [];
  }
}

// `somenteLeitura`: migração encerrada (aberta pelo Histórico da Ficha) —
// esconde as ações (verificar/enviar/selecionar), não cria linhas em branco e
// trava a edição da tabela. O backend também recusa qualquer gravação numa
// migração encerrada (_bloquear_escrita_em_migracao_encerrada).
async function abrirVeiculosPorBaseUrl(baseUrl, clienteId, titulo, somenteLeitura = false) {
  overlayVeiculosMigracao.classList.toggle("veiculos-somente-leitura", somenteLeitura);
  veiculosMigracaoBaseUrl = baseUrl;
  veiculosMigracaoClienteIdAtual = clienteId;
  veiculosMigracaoTitulo.textContent = `Veículos — ${titulo}`;
  veiculosMigracaoCorpo.innerHTML = '<p class="placeholder">Carregando...</p>';
  veiculosMigracaoEnvioStatus.textContent = "";
  btnSelecionarTodosVeiculos.textContent = "Selecionar todos";
  veiculosMigracaoFiltroTexto = "";
  veiculosMigracaoFiltrosColuna = {};
  veiculosMigracaoFiltroColunaAtivo = null;
  veiculosMigracaoFiltroStatus = "";
  veiculosMigracaoOrdemCampo = null;
  veiculosMigracaoOrdemAsc = true;
  veiculosMigracaoPagina = 0;
  veiculosMigracaoLinhasNovas = [];
  veiculosMigracaoSelecionados.clear();
  inputVeiculosMigracaoBusca.value = "";
  overlayVeiculosMigracao.classList.remove("hidden");
  await carregarModelosCacheParaVeiculos(baseUrl);
  await recarregarVeiculosMigracao(!somenteLeitura);
}

// Ponto de entrada da tela de Migração — roteia pro container certo conforme
// a origem do item (ver GET /api/migracao/clientes): "legado" ainda mora na
// coleção solta antiga, "unificado" é uma tentativa pendurada num cliente de
// verdade (mesmo container que abrirVeiculosCliente já usa).
async function abrirVeiculosMigracao(cliente) {
  if (cliente.origem === "unificado") {
    await abrirVeiculosCliente(cliente.cliente_id, cliente.migracao_id, cliente.nome);
    return;
  }
  await abrirVeiculosPorBaseUrl(`/api/migracao/clientes/${cliente.id}`, cliente.id, cliente.nome);
}

// Ponto de entrada novo: uma tentativa de migração pendurada num cliente da
// lista única (Ficha do Cliente > Migração).
async function abrirVeiculosCliente(clienteId, migracaoId, nomeCliente, somenteLeitura = false) {
  await abrirVeiculosPorBaseUrl(`/api/clientes/${clienteId}/migracoes/${migracaoId}`, clienteId, nomeCliente, somenteLeitura);
}

let contadorLinhaBrancoVeiculo = 0;

function criarLinhaBrancoVeiculo() {
  contadorLinhaBrancoVeiculo += 1;
  return {
    id: `novo-${contadorLinhaBrancoVeiculo}`,
    cliente: "", veiculo: "", equipamento: "", id_equipamento: "", apn: "", ls_apn: "", numero_linha: "", comando: "",
    ultima_comunicacao: "", status: "Aguardando",
  };
}

// Busca, ordena e pagina no SERVIDOR (ver listar_veiculos_pagina em
// migracoes_sql.py) — lê o estado atual de filtro/ordenação/página das
// variáveis globais (veiculosMigracaoFiltro*/Ordem*/Pagina). Chamado tanto na
// abertura inicial quanto a cada troca de filtro/ordenação/página; quem
// muda esse estado é responsável por chamar isso depois (ver chips de
// status, clique no cabeçalho da coluna, busca e os botões de paginação).
async function recarregarVeiculosMigracao(permitirLinhasBranco = false) {
  try {
    const params = new URLSearchParams({
      pagina: String(veiculosMigracaoPagina),
      tamanho: String(VEICULOS_MIGRACAO_POR_PAGINA),
    });
    if (veiculosMigracaoFiltroTexto.trim()) params.set("busca", veiculosMigracaoFiltroTexto.trim());
    if (veiculosMigracaoFiltroStatus) params.set("status", veiculosMigracaoFiltroStatus);
    Object.entries(veiculosMigracaoFiltrosColuna).forEach(([campo, texto]) => {
      if (texto) params.set(`col_${campo}`, texto);
    });
    if (veiculosMigracaoOrdemCampo) {
      params.set("ordenar_por", veiculosMigracaoOrdemCampo);
      params.set("ordem", veiculosMigracaoOrdemAsc ? "asc" : "desc");
    }
    const r = await fetch(`${veiculosMigracaoBaseUrl}/veiculos?${params.toString()}`);
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      veiculosMigracaoCorpo.innerHTML = "";
      return alert(`Erro ao carregar veículos: ${data.error || "falha desconhecida"}`);
    }
    if (data.total === 0 && permitirLinhasBranco) {
      // Só gera linhas em branco na abertura inicial (migração sem veículo
      // nenhum ainda). Depois de um salvamento, se vier vazio (falha real ou
      // instabilidade de rede), mostramos vazio mesmo — nunca substituímos
      // dados recém-digitados por linhas em branco.
      veiculosMigracaoDadosAtuais = [];
      veiculosMigracaoLinhasNovas = Array.from({ length: 10 }, criarLinhaBrancoVeiculo);
      veiculosMigracaoTotal = 0;
      veiculosMigracaoResumo = { por_status: {}, total: 0, por_cliente: {} };
    } else {
      veiculosMigracaoDadosAtuais = data.veiculos;
      veiculosMigracaoTotal = data.total;
      veiculosMigracaoResumo = data.resumo || { por_status: {}, total: 0, por_cliente: {} };
    }
    veiculosMigracaoSelecionados.clear();
    renderTabelaVeiculosMigracao(veiculosMigracaoClienteIdAtual, veiculosMigracaoDadosAtuais);
  } catch (err) {
    veiculosMigracaoCorpo.innerHTML = "";
    const mensagem = document.createElement("p");
    mensagem.className = "placeholder";
    mensagem.textContent = `Não foi possível carregar os veículos: ${String(err.message || err)}`;
    const tentarNovamente = document.createElement("button");
    tentarNovamente.type = "button";
    tentarNovamente.className = "btn-secondary";
    tentarNovamente.textContent = "Tentar novamente";
    tentarNovamente.addEventListener("click", () => recarregarVeiculosMigracao(permitirLinhasBranco));
    veiculosMigracaoCorpo.append(mensagem, tentarNovamente);
    alert(`Erro ao carregar veículos: ${String(err)}`);
  }
}

// --- Contagem "Migrado/Total" por cliente, excluindo cancelados e veículos
// sem rastreador. Os totais persistidos são recalculados no servidor.
// "mapa" vem pronto do servidor em veiculosMigracaoResumo.por_cliente (ver
// calcular_resumo_veiculos em migracoes_sql.py) — contagem sobre a MIGRAÇÃO
// INTEIRA, não só a página carregada, por isso não dá pra recalcular aqui
// com os dados que o front tem na mão.
async function atualizarResumoVeiculos() {
  try {
    const params = new URLSearchParams({ pagina: "0", tamanho: "1" });
    const r = await fetch(`${veiculosMigracaoBaseUrl}/veiculos?${params.toString()}`);
    const data = await parseJsonResponse(r);
    if (data.ok) {
      veiculosMigracaoResumo = data.resumo || veiculosMigracaoResumo;
      veiculosMigracaoTotal = data.total;
    }
  } catch (err) {
    // Resumo é só um detalhe visual (chips/badge) — falha aqui não deve
    // interromper a edição em andamento.
  }
  atualizarContadoresClientes();
  renderChipsStatusVeiculos();
}

function atualizarContadoresClientes() {
  const mapa = veiculosMigracaoResumo.por_cliente || {};
  veiculosMigracaoCorpo.querySelectorAll("tbody tr").forEach((tr) => {
    const badge = tr.querySelector(".veiculo-contagem-cliente");
    if (!badge) return;
    const campoCliente = tr.querySelector('[data-campo="cliente"]');
    const cliente = campoCliente ? campoCliente.value : "";
    const info = cliente ? mapa[cliente] : null;
    badge.textContent = info ? ` (${info.migrado}/${info.total})` : "";
  });
}

function sincronizarContagensClienteMigracao() {
  const clientes = new Set();
  const placas = new Set();
  veiculosMigracaoDadosAtuais.forEach((v) => {
    if (["Cancelado", "Sem rastreador"].includes(v.status)) return;
    if (v.cliente) clientes.add(v.cliente);
    if (v.veiculo) placas.add(v.veiculo);
  });
  fetch(veiculosMigracaoBaseUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ qtd_clientes: clientes.size, qtd_placas: placas.size }),
  }).catch(() => {}); // fire-and-forget: não bloqueia a edição por instabilidade de rede
}

// Autosave de um campo simples num veículo que já existe (id real) — PUT único, sem
// reler nada. Em linha ainda não salva (id "novo-N"), não há doc pra atualizar: ignora.
async function autosaveCampoSimples(tr, campo, valorNovo, rotulo) {
  if (String(tr.dataset.veiculoId).startsWith("novo-")) return false;
  try {
    const r = await fetch(`${veiculosMigracaoBaseUrl}/veiculos/${tr.dataset.veiculoId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [campo]: valorNovo }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(`Erro ao salvar ${rotulo}: ${data.error || "falha desconhecida"}`);
      return false;
    }
    const registro = veiculosMigracaoDadosAtuais.find((item) => String(item.id) === tr.dataset.veiculoId);
    if (registro) {
      registro[campo] = data[campo] ?? valorNovo;
      if (data.status) {
        registro.status = data.status;
        const selectStatus = tr.querySelector(".veiculo-status-select");
        if (selectStatus) selectStatus.value = data.status;
        tr.className = STATUS_VEICULO_CLASSE[data.status] || "";
        atualizarResumoVeiculos();
      }
    }
    return true;
  } catch (err) {
    alert(`Erro ao salvar ${rotulo}: ${String(err)}`);
    return false;
  }
}

// Cria ou renomeia (upsert) o veículo da linha — usado quando Cliente/Veículo mudam,
// já que isso muda a identidade do documento. Envia o snapshot completo da linha (tudo
// que já foi digitado nos outros campos) pra não perder nada digitado antes de existir.
async function salvarItemVeiculo(tr) {
  const idAntigo = tr.dataset.veiculoId;
  const eraNovo = String(idAntigo).startsWith("novo-");
  const item = { id: idAntigo };
  ["cliente", "veiculo", "equipamento", "id_equipamento", "apn", "ls_apn", "numero_linha", "ultima_comunicacao"].forEach((campo) => {
    const input = tr.querySelector(`[data-campo="${campo}"]`);
    item[campo] = input ? input.value.trim() : "";
  });
  const inputComando = tr.querySelector('[data-campo="comando"]');
  item.comando = inputComando ? inputComando.value : "";

  try {
    const r = await fetch(`${veiculosMigracaoBaseUrl}/veiculos/item`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(item),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar veículo: ${data.error || "falha desconhecida"}`);

    const registro = veiculosMigracaoDadosAtuais.find((v) => v.id === idAntigo);
    if (registro) {
      Object.assign(registro, data.veiculo);
    } else {
      // Linha nova (ainda em veiculosMigracaoLinhasNovas, fora da paginação do
      // servidor) acabou de ganhar id real — sai de lá e passa a viver junto
      // da página carregada, como qualquer outra linha salva.
      veiculosMigracaoLinhasNovas = veiculosMigracaoLinhasNovas.filter((v) => v.id !== idAntigo);
      veiculosMigracaoDadosAtuais.push(data.veiculo);
    }
    if (veiculosMigracaoSelecionados.delete(String(idAntigo))) {
      veiculosMigracaoSelecionados.add(String(data.veiculo.id));
    }
    tr.dataset.veiculoId = data.veiculo.id;

    const selectStatus = tr.querySelector(".veiculo-status-select");
    if (selectStatus) {
      selectStatus.disabled = false;
      selectStatus.title = "";
      selectStatus.value = data.veiculo.status || "Aguardando";
    }
    tr.className = STATUS_VEICULO_CLASSE[data.veiculo.status] || "";

    atualizarResumoVeiculos();
    if (eraNovo) sincronizarContagensClienteMigracao();
  } catch (err) {
    alert(`Erro ao salvar veículo: ${String(err)}`);
  }
}

async function excluirLinhaVeiculo(tr) {
  const id = tr.dataset.veiculoId;
  const linhaNaoSalva = String(id).startsWith("novo-");
  if (!linhaNaoSalva) {
    try {
      const r = await fetch(`${veiculosMigracaoBaseUrl}/veiculos/${id}`, { method: "DELETE" });
      const data = await parseJsonResponse(r);
      if (!data.ok) return alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`);
    } catch (err) {
      return alert(`Erro ao excluir: ${String(err)}`);
    }
  }
  veiculosMigracaoSelecionados.delete(String(id));
  if (linhaNaoSalva) {
    veiculosMigracaoLinhasNovas = veiculosMigracaoLinhasNovas.filter((item) => String(item.id) !== String(id));
  } else {
    veiculosMigracaoDadosAtuais = veiculosMigracaoDadosAtuais.filter((item) => String(item.id) !== String(id));
    veiculosMigracaoTotal = Math.max(0, veiculosMigracaoTotal - 1);
  }
  renderTabelaVeiculosMigracao(veiculosMigracaoClienteIdAtual, veiculosMigracaoDadosAtuais);
  if (!linhaNaoSalva) {
    sincronizarContagensClienteMigracao();
    atualizarResumoVeiculos();
  }
}

// Deixa TODAS as colunas de uma tabela redimensionáveis arrastando a borda do
// cabeçalho (não só uma coluna específica) — largura de cada uma fica salva no
// navegador (localStorage) por chaveArmazenamento, pra continuar do jeito que a
// pessoa deixou da próxima vez que abrir essa tabela.
// Idempotente de propósito (pode chamar de novo a cada vez que o <tbody> for
// reconstruído, tipo paginação/filtro — não duplica alça nem listener; a alça
// sempre lê as linhas atuais da tabela na hora do arrasto, não uma lista presa
// do momento em que foi criada).
// `larguraFixaPorIndice` ({indice: px}, opcional): colunas que NUNCA mudam
// de largura (nem por arrasto, nem por localStorage) — sem alça de
// redimensionar. Usado pelas colunas congeladas "Linha"/"Problema" do
// Conversor de Veículos, cujo "left" no CSS é um valor fixo (precisa que a
// largura seja sempre a mesma, senão a 2ª coluna desalinha).
function tornarColunasRedimensionaveis(table, chaveArmazenamento, larguraFixaPorIndice) {
  larguraFixaPorIndice = larguraFixaPorIndice || {};
  const ths = Array.from(table.querySelectorAll("thead th"));
  let larguras = {};
  try {
    larguras = JSON.parse(localStorage.getItem(chaveArmazenamento) || "{}");
  } catch (err) {
    larguras = {};
  }

  // table-layout:fixed faz cada coluna respeitar exatamente a largura do th
  // (em vez do navegador recalcular pelo conteúdo). Mas só funciona de verdade
  // se TODA coluna tiver uma largura explícita e ESTÁVEL: se uma ficar "solta"
  // (sem largura nossa), o navegador reescala ela toda vez que outra coluna
  // muda — e como a gente lia offsetWidth pra somar o total, isso virava um
  // loop de realimentação (a largura "oficial" de cada coluna ficava deriva,
  // ver investigação em `git log`). Por isso cada largura mora só aqui dentro
  // (`larguraAtual`), nunca mais lida de volta do DOM depois de aplicada.
  table.style.tableLayout = "fixed";
  // offsetWidth só é confiável aqui se a tabela já tiver uma largura própria
  // definida — sem isso, um <table> largura "auto" se espalha pelo contêiner
  // disponível (podendo inflar MUITO além do que faz sentido) antes da gente
  // conseguir travar o total. Por isso prioriza a largura que o th já veio com
  // (quem montou o cabeçalho pode ter definido um padrão, ex. 180px) e só cai
  // pro offsetWidth (real, mas potencialmente inflado) como último recurso.
  const larguraDoEstilo = (th) => {
    const n = parseFloat(th.style.width);
    return Number.isFinite(n) ? n : null;
  };
  const larguraAtual = {};
  ths.forEach((th, i) => {
    larguraAtual[i] = larguraFixaPorIndice[i] !== undefined
      ? larguraFixaPorIndice[i]
      : (larguras[i] || larguraDoEstilo(th) || th.offsetWidth || 140);
  });

  const aplicarLargura = (i, px) => {
    larguraAtual[i] = px;
    if (ths[i]) ths[i].style.width = `${px}px`;
    table.querySelectorAll("tbody tr").forEach((tr) => {
      if (tr.children[i]) tr.children[i].style.width = `${px}px`;
    });
  };
  const atualizarLarguraTotal = () => {
    table.style.width = `${ths.reduce((soma, _, i) => soma + larguraAtual[i], 0)}px`;
  };

  ths.forEach((th, i) => {
    aplicarLargura(i, larguraAtual[i]);
    if (larguraFixaPorIndice[i] !== undefined) return; // largura fixa — sem alça de redimensionar
    if (th.querySelector(".col-resize-handle")) return; // já tem alça dessa vez
    th.classList.add("th-redimensionavel");
    const alca = document.createElement("span");
    alca.className = "col-resize-handle";
    alca.title = "Arraste para redimensionar";
    th.appendChild(alca);
    // O "click" sintético que o navegador dispara depois do mouseup é um evento
    // À PARTE do mousedown — stopPropagation() no mousedown não o alcança, por
    // isso precisa barrar os dois pra não deixar o th com onClick (ex.: ordenar)
    // disparar sem querer logo depois de um arrasto.
    alca.addEventListener("click", (e) => e.stopPropagation());
    alca.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startWidth = larguraAtual[i];
      function aoMover(ev) {
        aplicarLargura(i, Math.max(40, startWidth + (ev.clientX - startX) / escalaUi()));
        atualizarLarguraTotal();
      }
      function aoSoltar() {
        document.removeEventListener("mousemove", aoMover);
        document.removeEventListener("mouseup", aoSoltar);
        larguras[i] = larguraAtual[i];
        localStorage.setItem(chaveArmazenamento, JSON.stringify(larguras));
      }
      document.addEventListener("mousemove", aoMover);
      document.addEventListener("mouseup", aoSoltar);
    });
  });
  atualizarLarguraTotal();
}

// Filtro/ordenação/paginação de verdade agora rodam no servidor (ver
// listar_veiculos_pagina em migracoes_sql.py) — isso só filtra as linhas
// NOVAS/não salvas (veiculosMigracaoLinhasNovas), que nunca passam por lá.
function obterLinhasNovasFiltradas() {
  const filtro = normalizarBusca(veiculosMigracaoFiltroTexto);
  return veiculosMigracaoLinhasNovas.filter((veiculo) => {
    if (veiculosMigracaoFiltroStatus && veiculo.status !== veiculosMigracaoFiltroStatus) return false;
    if (!filtro) return true;
    const texto = normalizarBusca(
      [veiculo.cliente, veiculo.veiculo, veiculo.equipamento].join(" "),
    );
    return texto.includes(filtro);
  });
}

// Lê os valores digitados (ainda sem blur, portanto sem autosave disparado)
// de volta pros objetos em memória, antes de qualquer re-render/refetch que
// descartaria o array atual — essencial pras linhas novas (não existem no
// servidor ainda, então um refetch não traz esse valor de volta).
function salvarValoresPaginaVeiculos() {
  const porId = new Map(
    [...veiculosMigracaoDadosAtuais, ...veiculosMigracaoLinhasNovas].map((veiculo) => [String(veiculo.id), veiculo]),
  );
  veiculosMigracaoCorpo.querySelectorAll("tbody tr").forEach((tr) => {
    const veiculo = porId.get(tr.dataset.veiculoId);
    if (!veiculo) return;
    tr.querySelectorAll("[data-campo]").forEach((campo) => {
      veiculo[campo.dataset.campo] = campo.value;
    });
    const status = tr.querySelector(".veiculo-status-select");
    if (status) veiculo.status = status.value;
  });
}

function atualizarTextoSelecaoVeiculos(veiculosFiltrados) {
  const todosSelecionados = veiculosFiltrados.length > 0 &&
    veiculosFiltrados.every((veiculo) => veiculosMigracaoSelecionados.has(String(veiculo.id)));
  btnSelecionarTodosVeiculos.textContent = todosSelecionados ? "Desmarcar todos" : "Selecionar todos";
}

// `veiculosDaPagina` já vem filtrada/ordenada/paginada do servidor (ver
// listar_veiculos_pagina) — essa função só soma as linhas novas/não salvas
// (que nunca passam pelo servidor) e desenha o que recebeu, sem refiltrar
// nem reordenar nada em JS.
function renderTabelaVeiculosMigracao(clienteId, veiculosDaPagina) {
  veiculosMigracaoCorpo.innerHTML = "";

  const linhasNovas = veiculosMigracaoPagina === 0 ? obterLinhasNovasFiltradas() : [];
  const veiculosOrdenados = [...veiculosDaPagina, ...linhasNovas];
  if (veiculosOrdenados.length === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = veiculosMigracaoTotal === 0 && veiculosMigracaoLinhasNovas.length === 0
      ? "Nenhum veículo cadastrado para esse cliente ainda."
      : "Nenhum veículo corresponde aos filtros atuais.";
    veiculosMigracaoCorpo.appendChild(p);
    renderChipsStatusVeiculos();
    atualizarTextoSelecaoVeiculos([]);
    return;
  }

  const headers = [
    "", "Status", "Comunicação SSX", "Cliente", "Veículo", "Equipamento", "ID do equipamento", "APN", "L/S apn",
    "Número da linha", "Comando", "Última comunicação", "Ações",
  ];
  // Campo de cada coluna pra ordenar — null = coluna não ordenável (checkbox/Ações).
  const CAMPOS_ORDENACAO_VEICULOS = [
    null, "status", "migracao_confirmada_ssx", "cliente", "veiculo", "equipamento", "id_equipamento",
    "apn", "ls_apn", "numero_linha", "comando", "ultima_comunicacao", null,
  ];

  const table = document.createElement("table");
  table.className = "tabela-saida";

  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  headers.forEach((h, i) => {
    const th = document.createElement("th");
    const campo = CAMPOS_ORDENACAO_VEICULOS[i];
    if (campo) {
      th.classList.add("th-ordenavel");
      const ativo = veiculosMigracaoOrdemCampo === campo;
      th.textContent = h;
      aplicarSetaOrdenacao(th, ativo ? (veiculosMigracaoOrdemAsc ? 1 : -1) : null);
      th.addEventListener("click", async () => {
        if (veiculosMigracaoOrdemCampo === campo) {
          veiculosMigracaoOrdemAsc = !veiculosMigracaoOrdemAsc;
        } else {
          veiculosMigracaoOrdemCampo = campo;
          veiculosMigracaoOrdemAsc = true;
        }
        document.activeElement?.blur();
        salvarValoresPaginaVeiculos();
        veiculosMigracaoPagina = 0;
        await recarregarVeiculosMigracao();
      });
    } else {
      th.textContent = h;
    }
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);

  // Segunda linha do cabeçalho: uma caixa de filtro "contém" por coluna de
  // texto, estilo Excel (busca geral já existe acima da tabela — isso aqui é
  // granular, coluna por coluna, e combina em E com ela). Filtra no servidor
  // (col_<campo> em GET /veiculos), não em JS.
  const CAMPOS_FILTRAVEIS_COLUNA = new Set([
    "cliente", "veiculo", "equipamento", "id_equipamento", "apn", "ls_apn",
    "numero_linha", "comando", "ultima_comunicacao",
  ]);
  const trFiltros = document.createElement("tr");
  trFiltros.className = "veiculos-migracao-filtros-coluna";
  CAMPOS_ORDENACAO_VEICULOS.forEach((campo) => {
    const th = document.createElement("th");
    if (campo && CAMPOS_FILTRAVEIS_COLUNA.has(campo)) {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "veiculo-filtro-coluna-input";
      input.placeholder = "Filtrar...";
      input.dataset.colunaFiltro = campo;
      input.value = veiculosMigracaoFiltrosColuna[campo] || "";
      input.addEventListener("input", () => {
        veiculosMigracaoFiltroColunaAtivo = campo;
        if (input.value) veiculosMigracaoFiltrosColuna[campo] = input.value;
        else delete veiculosMigracaoFiltrosColuna[campo];
        clearTimeout(veiculosMigracaoDebounceFiltroColuna);
        veiculosMigracaoDebounceFiltroColuna = setTimeout(async () => {
          salvarValoresPaginaVeiculos();
          veiculosMigracaoPagina = 0;
          await recarregarVeiculosMigracao();
        }, 350);
      });
      th.appendChild(input);
    }
    trFiltros.appendChild(th);
  });
  thead.appendChild(trFiltros);
  table.appendChild(thead);

  // Campo de texto simples, sempre editável, autosave via PUT ao sair da célula
  // (ignorado em silêncio se a linha ainda não tiver um id real — ver autosaveCampoSimples).
  function criarCampoTexto(tr, v, campo, rotulo) {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "veiculo-comando-input";
    input.dataset.campo = campo;
    input.placeholder = rotulo;
    input.value = v[campo] || "";
    let ultimoValorSalvo = input.value;
    input.addEventListener("blur", async () => {
      if (input.value === ultimoValorSalvo) return;
      const ok = await autosaveCampoSimples(tr, campo, input.value, rotulo);
      if (ok) ultimoValorSalvo = input.value;
    });
    input.addEventListener("input", () => { v[campo] = input.value; });
    td.appendChild(input);
    return td;
  }

  // Cliente/Veículo: ao sair da célula, se os dois estiverem preenchidos, cria ou
  // renomeia o veículo (salvarItemVeiculo) — é o que muda a identidade do documento.
  function criarCampoClienteOuVeiculo(tr, v, campo) {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "veiculo-comando-input";
    input.dataset.campo = campo;
    input.value = v[campo] || "";
    let ultimoValorSalvo = input.value;
    input.addEventListener("blur", async () => {
      if (input.value === ultimoValorSalvo) return;
      const inputCliente = tr.querySelector('[data-campo="cliente"]');
      const inputVeiculo = tr.querySelector('[data-campo="veiculo"]');
      const cliente = inputCliente ? inputCliente.value.trim() : "";
      const veiculo = inputVeiculo ? inputVeiculo.value.trim() : "";
      if (!cliente || !veiculo) return;
      await salvarItemVeiculo(tr);
      ultimoValorSalvo = input.value;
    });
    input.addEventListener("input", () => { v[campo] = input.value; });
    td.appendChild(input);
    return td;
  }

  const tbody = document.createElement("tbody");
  veiculosOrdenados.forEach((v) => {
    const tr = document.createElement("tr");
    tr.dataset.veiculoId = v.id;
    const statusAtual = v.status || "Aguardando";
    tr.className = STATUS_VEICULO_CLASSE[statusAtual] || "";

    const tdCheck = document.createElement("td");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "veiculo-checkbox";
    checkbox.checked = veiculosMigracaoSelecionados.has(String(v.id));
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) veiculosMigracaoSelecionados.add(String(v.id));
      else veiculosMigracaoSelecionados.delete(String(v.id));
      atualizarTextoSelecaoVeiculos(veiculosOrdenados);
    });
    tdCheck.appendChild(checkbox);
    tr.appendChild(tdCheck);

    const linhaNaoSalva = String(v.id).startsWith("novo-");

    const tdStatus = document.createElement("td");
    const selectStatus = document.createElement("select");
    selectStatus.className = "veiculo-status-select";
    STATUS_VEICULO_OPCOES.forEach((opcao) => {
      const opt = document.createElement("option");
      opt.value = opcao;
      opt.textContent = opcao;
      if (opcao === statusAtual) opt.selected = true;
      selectStatus.appendChild(opt);
    });
    if (linhaNaoSalva) {
      selectStatus.disabled = true;
      selectStatus.title = "Preencha Cliente e Veículo primeiro";
    }
    selectStatus.addEventListener("change", async () => {
      const novoStatus = selectStatus.value;
      const ok = await autosaveCampoSimples(tr, "status", novoStatus, "status");
      if (ok) {
        const registro = veiculosMigracaoDadosAtuais.find((item) => String(item.id) === tr.dataset.veiculoId);
        const statusEfetivo = registro ? registro.status : novoStatus;
        selectStatus.value = statusEfetivo;
        tr.className = STATUS_VEICULO_CLASSE[statusEfetivo] || "";
        // Reconsulta o servidor: além de atualizar chips/contagens, se tiver
        // um filtro de status ativo diferente do novo valor, essa linha some
        // da página atual — igual a mudar de página ou de filtro.
        aplicarFiltrosVeiculos();
      }
    });
    tdStatus.appendChild(selectStatus);
    tr.appendChild(tdStatus);

    // Marco "já comunicou pela primeira vez depois da migração" (não é status
    // de saúde contínuo — isso é papel do próprio SSX). migracao_confirmada_ssx
    // só vira true e nunca volta; vem já persistido do banco (migracoes_sql),
    // não recalculado no front. Ver botão "Verificar comunicação".
    const tdComunicacao = document.createElement("td");
    const badgeComunicacao = document.createElement("span");
    if (v.migracao_confirmada_ssx) {
      badgeComunicacao.className = "badge-migracao-confirmada";
      badgeComunicacao.textContent = "Confirmada";
      badgeComunicacao.title = v.migracao_confirmada_em ? `Comunicou em ${v.migracao_confirmada_em}` : "";
    } else {
      badgeComunicacao.className = "badge-migracao-nao-confirmada";
      badgeComunicacao.textContent = "Ainda não confirmada";
    }
    tdComunicacao.appendChild(badgeComunicacao);
    tr.appendChild(tdComunicacao);

    const tdCliente = criarCampoClienteOuVeiculo(tr, v, "cliente");
    const badgeContagem = document.createElement("span");
    badgeContagem.className = "veiculo-contagem-cliente";
    tdCliente.appendChild(badgeContagem);
    // Cliente da SSX (ClientTradingName) não ganha coluna própria — a central
    // tem vários clientes finais, então isso pode divergir do "Cliente"
    // (texto livre do titular, editável à esquerda); mostra só como dica no
    // hover do campo, ou um badge quando o rastreador nem foi achado na SSX.
    if (v.cliente_ssx && v.cliente_ssx !== v.cliente) {
      tdCliente.title = `Cliente na SSX: ${v.cliente_ssx}`;
    } else if (!v.cliente_ssx && v.id_equipamento) {
      const badgeNaoCadastrado = document.createElement("span");
      badgeNaoCadastrado.className = "badge-veiculo-nao-cadastrado";
      badgeNaoCadastrado.textContent = "não cadastrado na SSX";
      badgeNaoCadastrado.title = `Nenhum rastreador com o código "${v.id_equipamento}" foi encontrado na SSX.`;
      tdCliente.appendChild(badgeNaoCadastrado);
    }
    tr.appendChild(tdCliente);

    tr.appendChild(criarCampoClienteOuVeiculo(tr, v, "veiculo"));

    // Referência preenchida mais abaixo, quando a célula de Comando é montada —
    // o select de Equipamento (criado a seguir) usa isso pra autopreencher ao trocar.
    let inputComandoRef = null;

    if (veiculosMigracaoModelosCache.length > 0) {
      const tdEquipamento = document.createElement("td");
      const select = document.createElement("select");
      select.className = "veiculo-comando-input";
      select.dataset.campo = "equipamento";
      const optVazia = document.createElement("option");
      optVazia.value = "";
      optVazia.textContent = "Selecione o modelo...";
      select.appendChild(optVazia);
      veiculosMigracaoModelosCache.forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.modelo;
        opt.textContent = m.modelo;
        if (m.modelo === v.equipamento) opt.selected = true;
        select.appendChild(opt);
      });
      if (v.equipamento && !veiculosMigracaoModelosCache.some((m) => m.modelo === v.equipamento)) {
        const opt = document.createElement("option");
        opt.value = v.equipamento;
        opt.textContent = v.equipamento;
        opt.selected = true;
        select.appendChild(opt);
      }
      let ultimoEquipamentoSalvo = select.value;
      select.addEventListener("change", async () => {
        v.equipamento = select.value;
        const modelo = veiculosMigracaoModelosCache.find((m) => m.modelo === select.value);
        if (modelo && inputComandoRef) {
          inputComandoRef.value = resolverComandoModelo(modelo.comando_template, modelo.porta);
        }
        if (select.value === ultimoEquipamentoSalvo) return;
        const ok = await autosaveCampoSimples(tr, "equipamento", select.value, "Equipamento");
        if (ok) ultimoEquipamentoSalvo = select.value;
      });
      tdEquipamento.appendChild(select);
      tr.appendChild(tdEquipamento);
    } else {
      tr.appendChild(criarCampoTexto(tr, v, "equipamento", "Equipamento"));
    }

    tr.appendChild(criarCampoTexto(tr, v, "id_equipamento", "ID do equipamento"));
    tr.appendChild(criarCampoTexto(tr, v, "apn", "APN"));
    tr.appendChild(criarCampoTexto(tr, v, "ls_apn", "L/S apn"));
    tr.appendChild(criarCampoTexto(tr, v, "numero_linha", "Número da linha"));

    const tdComando = document.createElement("td");
    const inputComando = document.createElement("textarea");
    inputComando.className = "veiculo-comando-input veiculo-comando-textarea";
    inputComando.dataset.campo = "comando";
    inputComando.rows = 2;
    inputComando.placeholder = "Digite o(s) comando(s)...";
    inputComando.value = v.comando || "";
    inputComandoRef = inputComando;
    let ultimoComandoSalvo = inputComando.value;
    inputComando.addEventListener("blur", async () => {
      if (inputComando.value === ultimoComandoSalvo) return;
      const ok = await autosaveCampoSimples(tr, "comando", inputComando.value, "comando");
      if (ok) ultimoComandoSalvo = inputComando.value;
    });
    inputComando.addEventListener("input", () => { v.comando = inputComando.value; });
    tdComando.appendChild(inputComando);
    tr.appendChild(tdComando);

    tr.appendChild(criarCampoTexto(tr, v, "ultima_comunicacao", "Última comunicação"));

    const tdAcoes = document.createElement("td");
    tdAcoes.className = "acoes-credencial";

    const btnEnviar = document.createElement("button");
    btnEnviar.className = "btn-enviar-icone";
    btnEnviar.textContent = "➤";
    btnEnviar.title = "Enviar comando para essa linha";
    btnEnviar.addEventListener("click", async () => {
      const inputNumero = tr.querySelector('[data-campo="numero_linha"]');
      const numero = inputNumero ? inputNumero.value : v.numero_linha;
      const resultado = await enviarComandoLinhaVeiculo(btnEnviar, numero, inputComando.value);
      if (resultado.ok) {
        alert(`Comando enviado para ${numero}.\n\nResposta da SMS Market: ${resultado.resposta}`);
      } else {
        alert(`Falha ao enviar comando para ${numero || "(sem número)"}.\n\nErro: ${resultado.error}`);
      }
    });
    tdAcoes.appendChild(btnEnviar);

    const btnExcluirLinha = document.createElement("button");
    btnExcluirLinha.className = "btn-danger-outline btn-icon btn-sm btn-excluir-linha";
    btnExcluirLinha.textContent = "🗑";
    btnExcluirLinha.title = "Excluir esse veículo";
    btnExcluirLinha.addEventListener("click", async () => {
      const descricao = `${v.veiculo || tr.querySelector('[data-campo="veiculo"]').value || "(sem placa)"}`;
      if (!confirm(`Excluir o veículo "${descricao}"? Essa ação não pode ser desfeita.`)) return;
      await excluirLinhaVeiculo(tr);
    });
    tdAcoes.appendChild(btnExcluirLinha);

    const btnAdicionarLinha = document.createElement("button");
    btnAdicionarLinha.className = "btn-add-icon btn-icon btn-sm btn-adicionar-linha";
    btnAdicionarLinha.textContent = "+";
    btnAdicionarLinha.title = "Adicionar nova linha";
    btnAdicionarLinha.addEventListener("click", () => {
      // Linhas novas só aparecem junto da página 0 (ver renderTabelaVeiculosMigracao).
      salvarValoresPaginaVeiculos();
      veiculosMigracaoLinhasNovas.push(criarLinhaBrancoVeiculo());
      if (veiculosMigracaoPagina !== 0) {
        veiculosMigracaoPagina = 0;
        recarregarVeiculosMigracao();
      } else {
        renderTabelaVeiculosMigracao(clienteId, veiculosMigracaoDadosAtuais);
      }
    });
    tdAcoes.appendChild(btnAdicionarLinha);

    tr.appendChild(tdAcoes);

    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  veiculosMigracaoCorpo.appendChild(table);
  const controlesPagina = document.createElement("div");
  controlesPagina.className = "veiculos-migracao-paginacao";
  // Paginação é do SERVIDOR agora (veiculosMigracaoTotal vem da resposta de
  // /veiculos) — linhas novas/não salvas não contam nesse total, só existem
  // localmente até serem salvas.
  const totalPaginas = Math.max(1, Math.ceil(veiculosMigracaoTotal / VEICULOS_MIGRACAO_POR_PAGINA));
  const primeiroItem = veiculosMigracaoTotal === 0 ? 0 : veiculosMigracaoPagina * VEICULOS_MIGRACAO_POR_PAGINA + 1;
  const ultimoItem = Math.min((veiculosMigracaoPagina + 1) * VEICULOS_MIGRACAO_POR_PAGINA, veiculosMigracaoTotal);
  const resumoPagina = document.createElement("span");
  resumoPagina.textContent = veiculosMigracaoTotal === 0
    ? `${linhasNovas.length} linha(s) nova(s) ainda não salva(s).`
    : `${primeiroItem}–${ultimoItem} de ${veiculosMigracaoTotal} veículos`;
  controlesPagina.appendChild(resumoPagina);

  const btnAnterior = document.createElement("button");
  btnAnterior.type = "button";
  btnAnterior.className = "btn-secondary";
  btnAnterior.textContent = "Anterior";
  btnAnterior.disabled = veiculosMigracaoPagina === 0;
  btnAnterior.addEventListener("click", async () => {
    document.activeElement?.blur();
    salvarValoresPaginaVeiculos();
    veiculosMigracaoPagina -= 1;
    await recarregarVeiculosMigracao();
  });
  controlesPagina.appendChild(btnAnterior);

  const resumoPaginas = document.createElement("span");
  resumoPaginas.textContent = `Página ${veiculosMigracaoPagina + 1} de ${totalPaginas}`;
  controlesPagina.appendChild(resumoPaginas);

  const btnProximo = document.createElement("button");
  btnProximo.type = "button";
  btnProximo.className = "btn-secondary";
  btnProximo.textContent = "Próxima";
  btnProximo.disabled = veiculosMigracaoPagina + 1 >= totalPaginas;
  btnProximo.addEventListener("click", async () => {
    document.activeElement?.blur();
    salvarValoresPaginaVeiculos();
    veiculosMigracaoPagina += 1;
    await recarregarVeiculosMigracao();
  });
  controlesPagina.appendChild(btnProximo);
  veiculosMigracaoCorpo.appendChild(controlesPagina);
  tornarColunasRedimensionaveis(table, "larguraColunas_veiculosMigracao");
  atualizarContadoresClientes();
  renderChipsStatusVeiculos();
  atualizarTextoSelecaoVeiculos(veiculosOrdenados);

  // A tabela inteira é reconstruída a cada busca/filtro, então a caixa de
  // filtro de coluna em que a pessoa estava digitando perde o DOM (e o foco)
  // no meio da digitação — devolve o foco na caixa nova, no fim do texto.
  if (veiculosMigracaoFiltroColunaAtivo) {
    const inputAtivo = veiculosMigracaoCorpo.querySelector(
      `[data-coluna-filtro="${veiculosMigracaoFiltroColunaAtivo}"]`,
    );
    if (inputAtivo) {
      inputAtivo.focus();
      inputAtivo.setSelectionRange(inputAtivo.value.length, inputAtivo.value.length);
    }
  }
}

// --- SINCRONIZAÇÃO COM SSX + VERIFICAÇÃO DE COMUNICAÇÃO ---
// Só existe pra migrações "unificadas" (penduradas num cliente de verdade,
// /api/clientes/<id>/migracoes/<id>) — a tela "legada" solta
// (/api/migracao/clientes/<id>) não tem essas rotas no backend.
function infoMigracaoUnificadaAtual() {
  const m = /^\/api\/clientes\/(\d+)\/migracoes\/(\d+)$/.exec(veiculosMigracaoBaseUrl || "");
  if (!m) return null;
  return { clienteId: m[1], migracaoId: m[2] };
}

async function esperarJobConcluir(urlStatus, { intervaloMs = 1200, limiteMs = 10 * 60 * 1000 } = {}) {
  const inicio = Date.now();
  while (true) {
    if (Date.now() - inicio >= limiteMs) {
      throw new Error("A consulta à SSX excedeu o tempo esperado. Tente novamente; se persistir, verifique a disponibilidade da SSX.");
    }
    const r = await fetch(urlStatus);
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Job não encontrado.");
    if (data.status === "rodando") {
      await new Promise((res) => setTimeout(res, intervaloMs));
      continue;
    }
    return data;
  }
}

const btnVerificarComunicacaoSsx = el("veiculos-migracao-verificar-comunicacao");
btnVerificarComunicacaoSsx.addEventListener("click", async () => {
  const info = infoMigracaoUnificadaAtual();
  if (!info) return alert("Verificação de comunicação só está disponível para migrações vinculadas a um cliente.");

  btnVerificarComunicacaoSsx.disabled = true;
  veiculosMigracaoEnvioStatus.textContent = "Consultando SSX; clientes grandes podem levar alguns minutos...";
  try {
    const base = `/api/clientes/${info.clienteId}/migracoes/${info.migracaoId}/veiculos`;
    const rInicio = await fetch(`${base}/verificar-comunicacao`, { method: "POST" });
    const dataInicio = await parseJsonResponse(rInicio);
    if (!dataInicio.ok) throw new Error(dataInicio.error || "falha ao iniciar verificação");

    const job = await esperarJobConcluir(`${base}/verificar-comunicacao/status/${dataInicio.job_id}`);
    // "erro" ou "interrompido" (o servidor reiniciou durante a verificação).
    if (job.status !== "concluido") throw new Error(job.erro || "falha desconhecida");

    // migracao_confirmada_ssx já foi gravado no banco pelo backend antes do
    // job concluir — recarrega pra refletir o marco atualizado na tabela.
    await recarregarVeiculosMigracao(true);

    // status_por_veiculo é o retrato momentâneo (atualizado/desatualizado/
    // sem_dado) — útil como detalhe pra quem ainda não confirmou, mas não é
    // o que decide o badge (isso é migracao_confirmada_ssx, persistido).
    Object.entries(job.status_por_veiculo || {}).forEach(([veiculoId, status]) => {
      const tr = veiculosMigracaoCorpo.querySelector(`tr[data-veiculo-id="${veiculoId}"]`);
      const badge = tr && tr.querySelector(".badge-migracao-nao-confirmada");
      if (badge) badge.title = `Status na SSX agora: ${status}`;
    });
  } catch (err) {
    alert(`Erro ao verificar comunicação: ${String(err.message || err)}`);
  } finally {
    btnVerificarComunicacaoSsx.disabled = false;
    veiculosMigracaoEnvioStatus.textContent = "";
  }
});

// --- Busca + filtro por status (ver STATUS_VEICULO_OPCOES) — filtra os dados
// completos antes de renderizar a página atual.
// Contagem vem de veiculosMigracaoResumo.por_status (servidor, migração
// inteira) — não soma mais só a página carregada.
function renderChipsStatusVeiculos() {
  chipsVeiculosMigracaoStatus.innerHTML = "";
  const contagem = veiculosMigracaoResumo.por_status || {};
  const opcoes = [
    ["", "Todos", veiculosMigracaoResumo.total || 0],
    ...STATUS_VEICULO_OPCOES.map((s) => [s, s, contagem[s] || 0]),
  ];
  opcoes.forEach(([valor, rotulo, qtd]) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "veiculo-chip-status filtro-chip";
    if (valor) chip.classList.add(`chip-${valor.toLowerCase().replace(/\s+/g, "-")}`);
    if (veiculosMigracaoFiltroStatus === valor) chip.classList.add("ativo");
    chip.textContent = `${rotulo} (${qtd})`;
    chip.addEventListener("click", async () => {
      document.activeElement?.blur();
      salvarValoresPaginaVeiculos();
      veiculosMigracaoFiltroStatus = veiculosMigracaoFiltroStatus === valor ? "" : valor;
      veiculosMigracaoPagina = 0;
      await recarregarVeiculosMigracao();
    });
    chipsVeiculosMigracaoStatus.appendChild(chip);
  });
}

async function aplicarFiltrosVeiculos() {
  document.activeElement?.blur();
  salvarValoresPaginaVeiculos();
  veiculosMigracaoPagina = 0;
  await recarregarVeiculosMigracao();
}

inputVeiculosMigracaoBusca.addEventListener("input", () => {
  veiculosMigracaoFiltroTexto = inputVeiculosMigracaoBusca.value;
  // Debounce — busca filtra no servidor agora, não dá pra disparar uma
  // requisição por tecla digitada.
  clearTimeout(veiculosMigracaoDebounceBusca);
  veiculosMigracaoDebounceBusca = setTimeout(() => aplicarFiltrosVeiculos(), 350);
});

// Seleção em massa (esse botão e "Enviar pros selecionados") vale só pra
// página atualmente carregada — com a lista paginada no servidor, não temos
// mais todo o conjunto filtrado em memória pra marcar de uma vez. Ver
// histórico de decisões se quiser estender pra "selecionar todos os
// filtrados" via um endpoint de ids dedicado.
btnSelecionarTodosVeiculos.addEventListener("click", () => {
  salvarValoresPaginaVeiculos();
  const visiveis = [...veiculosMigracaoDadosAtuais, ...(veiculosMigracaoPagina === 0 ? obterLinhasNovasFiltradas() : [])];
  if (visiveis.length === 0) return;
  const todosMarcados = visiveis.every((veiculo) =>
    veiculosMigracaoSelecionados.has(String(veiculo.id))
  );
  visiveis.forEach((veiculo) => {
    if (todosMarcados) veiculosMigracaoSelecionados.delete(String(veiculo.id));
    else veiculosMigracaoSelecionados.add(String(veiculo.id));
  });
  renderTabelaVeiculosMigracao(veiculosMigracaoClienteIdAtual, veiculosMigracaoDadosAtuais);
});

async function enviarComandoLinhaVeiculo(botao, numeroLinha, comandoTexto) {
  const numero = (numeroLinha || "").trim();
  const conteudo = (comandoTexto || "").trim();
  if (!numero) return { ok: false, error: "Sem número de linha cadastrado." };
  if (!conteudo) return { ok: false, error: "Comando vazio." };

  if (botao) {
    botao.disabled = true;
    var textoOriginal = botao.textContent;
    botao.textContent = "...";
  }
  try {
    const r = await fetch("/api/comando/enviar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ numero, conteudo, campaign_id: "Comando avulso - migração" }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (botao) botao.title = data.error || "Falha ao enviar.";
      return { ok: false, error: data.error || "Falha ao enviar SMS." };
    }
    if (botao) botao.title = `Última resposta: ${data.resposta}`;
    return { ok: true, resposta: data.resposta };
  } catch (err) {
    return { ok: false, error: String(err) };
  } finally {
    if (botao) {
      botao.disabled = false;
      botao.textContent = textoOriginal;
    }
  }
}

btnEnviarSelecionados.addEventListener("click", async () => {
  salvarValoresPaginaVeiculos();
  const selecionados = veiculosMigracaoDadosAtuais.filter((veiculo) =>
    veiculosMigracaoSelecionados.has(String(veiculo.id))
  );
  if (selecionados.length === 0) return alert("Marque ao menos um veículo pra enviar.");

  btnEnviarSelecionados.disabled = true;
  let sucessos = 0;
  let erros = 0;
  const detalhes = [];

  for (let i = 0; i < selecionados.length; i++) {
    const veiculo = selecionados[i];
    veiculosMigracaoEnvioStatus.textContent = `Enviando ${i + 1} de ${selecionados.length}...`;
    const numeroLinha = veiculo.numero_linha || "";
    const resultado = await enviarComandoLinhaVeiculo(null, numeroLinha, veiculo.comando || "");
    if (resultado.ok) {
      sucessos++;
      if (detalhes.length < 100) detalhes.push(`✔ ${numeroLinha || "(sem número)"}: ${resultado.resposta}`);
    } else {
      erros++;
      if (detalhes.length < 100) detalhes.push(`✘ ${numeroLinha || "(sem número)"}: ${resultado.error}`);
    }
  }

  veiculosMigracaoEnvioStatus.textContent = `Concluído! Sucessos: ${sucessos} | Erros: ${erros}`;
  btnEnviarSelecionados.disabled = false;
  const omitidos = selecionados.length - detalhes.length;
  const resumoOmitidos = omitidos > 0 ? `\n\nMais ${omitidos} detalhes omitidos.` : "";
  alert(`Envio em lote concluído.\nSucessos: ${sucessos} | Erros: ${erros}\n\n${detalhes.join("\n")}${resumoOmitidos}`);
});

// --- "+ Adicionar migração" (Controle de Migração) ---
// Escolhe um cliente JÁ cadastrado — não cria cliente. Quem já tem migração
// ativa aparece desabilitado (só uma ativa por vez).
const overlayAdicionarMigracao = el("overlay-adicionar-migracao");
const inputAdicionarMigracaoBusca = el("adicionar-migracao-busca");
const listaAdicionarMigracao = el("adicionar-migracao-lista");
let adicionarMigracaoClientes = [];
let adicionarMigracaoAtivos = new Set();

function renderListaAdicionarMigracao() {
  const termo = inputAdicionarMigracaoBusca.value.trim().toLowerCase();
  listaAdicionarMigracao.innerHTML = "";
  const filtrados = adicionarMigracaoClientes
    .filter((c) => !termo || `${c.cliente || ""} ${c.idcentral || ""}`.toLowerCase().includes(termo))
    .sort((a, b) => String(a.cliente || "").localeCompare(String(b.cliente || ""), "pt-BR"))
    .slice(0, 100);
  if (!filtrados.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = termo ? "Nenhum cliente encontrado. O cliente precisa estar cadastrado antes de receber uma migração." : "Nenhum cliente cadastrado.";
    listaAdicionarMigracao.appendChild(p);
    return;
  }
  filtrados.forEach((c) => {
    const ativo = adicionarMigracaoAtivos.has(c.id);
    const item = document.createElement("button");
    item.type = "button";
    item.className = "adicionar-migracao-item";
    item.disabled = ativo;
    const textos = document.createElement("span");
    textos.className = "adicionar-migracao-item-textos";
    const nome = document.createElement("strong");
    nome.textContent = c.cliente || "(sem nome)";
    const sub = document.createElement("span");
    sub.textContent = `IdCentral ${c.idcentral} · ${faseExibida(c)}`;
    textos.append(nome, sub);
    item.appendChild(textos);
    if (ativo) {
      const aviso = document.createElement("span");
      aviso.className = "adicionar-migracao-item-aviso";
      aviso.textContent = "Migração em andamento";
      item.appendChild(aviso);
    }
    item.addEventListener("click", async () => {
      if (!confirm(`Iniciar uma migração para "${c.cliente}"?`)) return;
      item.disabled = true;
      try {
        await iniciarMigracaoParaCliente(c.id);
        overlayAdicionarMigracao.classList.add("hidden");
        await carregarClientesMigracao();
      } catch (err) {
        item.disabled = false;
        alert(`Erro ao iniciar migração: ${String(err.message || err)}`);
      }
    });
    listaAdicionarMigracao.appendChild(item);
  });
}

async function abrirModalAdicionarMigracao() {
  inputAdicionarMigracaoBusca.value = "";
  listaAdicionarMigracao.innerHTML = '<p class="placeholder">Carregando clientes...</p>';
  overlayAdicionarMigracao.classList.remove("hidden");
  inputAdicionarMigracaoBusca.focus();
  try {
    const [rClientes, rMigracoes] = await Promise.all([fetch("/api/clientes"), fetch("/api/migracao/clientes")]);
    const dataClientes = await parseJsonResponse(rClientes);
    const dataMigracoes = await parseJsonResponse(rMigracoes);
    adicionarMigracaoClientes = dataClientes.ok ? (dataClientes.clientes || []) : [];
    adicionarMigracaoAtivos = new Set((dataMigracoes.ok ? dataMigracoes.clientes || [] : []).map((m) => m.cliente_id));
    renderListaAdicionarMigracao();
  } catch (err) {
    listaAdicionarMigracao.innerHTML = "";
    mostrarErroEmNode(listaAdicionarMigracao, String(err));
  }
}
inputAdicionarMigracaoBusca.addEventListener("input", renderListaAdicionarMigracao);
el("adicionar-migracao-fechar").addEventListener("click", () => overlayAdicionarMigracao.classList.add("hidden"));

// --- DASHBOARD DE MIGRAÇÃO (2026-12-15) ---
// Quantidades por situação (em andamento, paralisadas, canceladas,
// finalizadas). Clicar num card abre o modal com as empresas daquele grupo;
// clicar numa empresa abre a Ficha direto na aba Migração.
let migDashGrupos = null;
let migDashGrupoAberto = null;

const MIG_DASH_TITULOS = {
  em_andamento: "Migrações em andamento",
  paralisadas: "Migrações paralisadas",
  canceladas: "Migrações canceladas",
  finalizadas: "Migrações finalizadas",
};

function migDashData(valor) {
  if (!valor) return "-";
  const texto = String(valor);
  if (texto.includes("T")) {
    const d = new Date(texto);
    return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("pt-BR");
  }
  return formatarDataBRSimples(texto) || texto;
}

// Colunas do modal por grupo: [cabeçalho, função que tira o valor da linha].
const MIG_DASH_COLUNAS = {
  em_andamento: [
    ["Etapa", (c) => c.etapa_rotulo || "-"],
    ["Plataforma de origem", (c) => c.plataforma_origem || "-"],
    ["Início", (c) => migDashData(c.data_inicio)],
  ],
  paralisadas: [
    ["Motivo", (c) => c.motivo_paralisacao || "-"],
    ["Paralisada desde", (c) => migDashData(c.etapa_desde)],
  ],
  canceladas: [
    ["Motivo", (c) => c.motivo || "-"],
    ["Cancelada em", (c) => migDashData(c.data_fim)],
  ],
  finalizadas: [
    ["Resultado", (c) => c.resultado || "-"],
    ["Finalizada em", (c) => migDashData(c.data_fim)],
  ],
  tempo_medio: [
    ["Início", (c) => migDashData(c.data_inicio)],
    ["Finalizada em", (c) => migDashData(c.data_fim)],
    ["Duração", (c) => migDashDias(c.dias)],
  ],
};

function migDashDias(dias) {
  if (dias === null || dias === undefined) return "-";
  const n = Number(dias);
  const texto = Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return `${texto} ${n === 1 ? "dia" : "dias"}`;
}

function renderTempoMedioMigracao(t) {
  const ano = t && t.ano ? t.ano : new Date().getFullYear();
  el("mig-dash-tempo-label").textContent = `Tempo médio em ${ano}`;
  el("mig-dash-tempo-valor").textContent = t && t.dias !== null && t.dias !== undefined ? migDashDias(t.dias) : "–";
  let sub = t && t.qtd ? `Base: ${t.qtd} ${t.qtd === 1 ? "migração finalizada" : "migrações finalizadas"} em ${ano}` : `Nenhuma migração finalizada em ${ano} com datas`;
  if (t && t.sem_datas) sub += ` · ${t.sem_datas} sem data inicial fora da conta`;
  el("mig-dash-tempo-sub").textContent = sub;
  MIG_DASH_TITULOS_EXTRA.tempo_medio = `Migrações finalizadas em ${ano}`;
}

// Títulos de modal de cards que não são contagem (não entram no loop de contagens).
const MIG_DASH_TITULOS_EXTRA = { tempo_medio: "Migrações finalizadas no ano" };

// --- Gráficos (2026-12-15) ---
const MIG_DASH_SITUACAO_ROTULO = {
  em_andamento: "Em andamento",
  paralisadas: "Paralisada",
  canceladas: "Cancelada",
  finalizadas: "Finalizada",
};
MIG_DASH_COLUNAS.plataforma = [
  ["Situação", (c) => MIG_DASH_SITUACAO_ROTULO[c.situacao] || "-"],
  ["Início", (c) => migDashData(c.data_inicio)],
  ["Fim", (c) => migDashData(c.data_fim)],
];
const MIG_GRAF_MAX_FATIAS = 7; // a 8ª em diante vira "Outras" (cinza)

// Todas as tentativas dos 4 grupos, cada uma com a situação de onde veio.
function migDashTodasTentativas() {
  const todas = [];
  Object.keys(MIG_DASH_SITUACAO_ROTULO).forEach((situacao) => {
    (migDashGrupos?.[situacao] || []).forEach((c) => todas.push({ ...c, situacao }));
  });
  return todas;
}

// Fatias por plataforma, da maior para a menor; o que passar de
// MIG_GRAF_MAX_FATIAS junta em "Outras".
function migGrafFatiasPlataforma(tentativas) {
  const porNome = new Map();
  tentativas.forEach((c) => {
    const nome = String(c.plataforma_origem || "").trim();
    const chave = normalizarBusca(nome);
    if (!porNome.has(chave)) porNome.set(chave, { nome, itens: [] });
    porNome.get(chave).itens.push(c);
  });
  const lista = [...porNome.values()].sort((a, b) => b.itens.length - a.itens.length || a.nome.localeCompare(b.nome, "pt-BR"));
  if (lista.length <= MIG_GRAF_MAX_FATIAS) return lista.map((f, i) => ({ ...f, cor: `var(--mig-serie-${i + 1})` }));
  const principais = lista.slice(0, MIG_GRAF_MAX_FATIAS - 1).map((f, i) => ({ ...f, cor: `var(--mig-serie-${i + 1})` }));
  const resto = lista.slice(MIG_GRAF_MAX_FATIAS - 1);
  principais.push({
    nome: `Outras (${resto.length})`,
    itens: resto.flatMap((f) => f.itens),
    cor: "var(--mig-serie-outras)",
    detalhe: resto.map((f) => `${f.nome}: ${f.itens.length}`).join(" · "),
  });
  return principais;
}

function migGrafArco(cx, cy, rFora, rDentro, ini, fim) {
  const pt = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  if (fim - ini >= Math.PI * 2 - 1e-6) {
    // Fatia única: dois semicírculos (um arco de 360° não desenha).
    return `M${cx},${cy - rFora} A${rFora},${rFora} 0 1 1 ${cx},${cy + rFora} A${rFora},${rFora} 0 1 1 ${cx},${cy - rFora} Z `
      + `M${cx},${cy - rDentro} A${rDentro},${rDentro} 0 1 0 ${cx},${cy + rDentro} A${rDentro},${rDentro} 0 1 0 ${cx},${cy - rDentro} Z`;
  }
  const grande = fim - ini > Math.PI ? 1 : 0;
  const [x1, y1] = pt(rFora, ini), [x2, y2] = pt(rFora, fim), [x3, y3] = pt(rDentro, fim), [x4, y4] = pt(rDentro, ini);
  return `M${x1},${y1} A${rFora},${rFora} 0 ${grande} 1 ${x2},${y2} L${x3},${y3} A${rDentro},${rDentro} 0 ${grande} 0 ${x4},${y4} Z`;
}

function migGrafPct(qtd, total) {
  const p = total ? (qtd / total) * 100 : 0;
  return `${p.toLocaleString("pt-BR", { maximumFractionDigits: p < 10 ? 1 : 0 })}%`;
}

function abrirModalPlataformaMigracao(fatia) {
  migDashGrupos.plataforma = [...fatia.itens].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
  MIG_DASH_TITULOS_EXTRA.plataforma = `Plataforma de origem: ${fatia.nome}`;
  abrirModalDashboardMigracao("plataforma");
}

function renderGraficoPlataforma() {
  const alvo = el("mig-graf-plataforma");
  if (!alvo) return;
  alvo.innerHTML = "";
  alvo.classList.remove("destacando");
  // Sem plataforma preenchida não entra no gráfico (vai sendo preenchida aos poucos).
  const todas = migDashTodasTentativas();
  const tentativas = todas.filter((c) => String(c.plataforma_origem || "").trim());
  const total = tentativas.length;
  const semPlataforma = todas.length - total;
  let sub = `Todas as tentativas: em andamento, paralisadas, canceladas e finalizadas (${total})`;
  if (semPlataforma) sub += ` · ${semPlataforma} sem plataforma ficam de fora`;
  el("mig-graf-plataforma-sub").textContent = sub;
  if (!total) {
    const vazio = document.createElement("p");
    vazio.className = "mig-graf-vazio";
    vazio.textContent = "Nenhuma migração com plataforma de origem preenchida.";
    alvo.appendChild(vazio);
    return;
  }
  const fatias = migGrafFatiasPlataforma(tentativas);
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 200 200");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Migrações por plataforma de origem: " + fatias.map((f) => `${f.nome} ${f.itens.length}`).join(", "));
  const card = alvo.closest(".mig-graf-card");
  let dica = card.querySelector(".mig-graf-dica");
  if (!dica) {
    dica = document.createElement("div");
    dica.className = "mig-graf-dica hidden";
    card.appendChild(dica);
  }
  const legenda = document.createElement("ul");
  legenda.className = "mig-graf-legenda";
  const pares = [];
  const destacar = (i, ev) => {
    alvo.classList.toggle("destacando", i !== null);
    pares.forEach((p, j) => { p.fatia.classList.toggle("ativa", j === i); p.botao.classList.toggle("ativa", j === i); });
    if (i === null) { dica.classList.add("hidden"); return; }
    const f = fatias[i];
    dica.innerHTML = "";
    const linha1 = document.createElement("strong");
    linha1.textContent = f.nome;
    const linha2 = document.createElement("div");
    linha2.textContent = `${f.itens.length} ${f.itens.length === 1 ? "migração" : "migrações"} · ${migGrafPct(f.itens.length, total)}`;
    dica.append(linha1, linha2);
    if (f.detalhe) { const l3 = document.createElement("div"); l3.textContent = f.detalhe; dica.appendChild(l3); }
    dica.classList.remove("hidden");
    const caixa = card.getBoundingClientRect();
    const x = ev && ev.clientX ? ev.clientX - caixa.left + 12 : svg.getBoundingClientRect().right - caixa.left;
    const y = ev && ev.clientY ? ev.clientY - caixa.top + 12 : svg.getBoundingClientRect().top - caixa.top + 40;
    dica.style.left = `${Math.min(x, caixa.width - dica.offsetWidth - 8)}px`;
    dica.style.top = `${y}px`;
  };
  let angulo = 0;
  fatias.forEach((f, i) => {
    const fim = angulo + (f.itens.length / total) * Math.PI * 2;
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", migGrafArco(100, 100, 92, 58, angulo, fim));
    path.setAttribute("class", "mig-graf-fatia");
    path.setAttribute("fill-rule", "evenodd");
    path.style.fill = f.cor;
    path.addEventListener("mousemove", (ev) => destacar(i, ev));
    path.addEventListener("mouseleave", () => destacar(null));
    path.addEventListener("click", () => abrirModalPlataformaMigracao(f));
    svg.appendChild(path);
    angulo = fim;

    const li = document.createElement("li");
    const botao = document.createElement("button");
    botao.type = "button";
    botao.title = `Ver as empresas de ${f.nome}`;
    const cor = document.createElement("span"); cor.className = "mig-graf-cor"; cor.style.background = f.cor;
    const nome = document.createElement("span"); nome.className = "mig-graf-nome"; nome.textContent = f.nome;
    const qtd = document.createElement("span"); qtd.className = "mig-graf-qtd"; qtd.textContent = String(f.itens.length);
    const pct = document.createElement("span"); pct.className = "mig-graf-pct"; pct.textContent = migGrafPct(f.itens.length, total);
    botao.append(cor, nome, qtd, pct);
    botao.addEventListener("mouseenter", () => destacar(i));
    botao.addEventListener("mouseleave", () => destacar(null));
    botao.addEventListener("focus", () => destacar(i));
    botao.addEventListener("blur", () => destacar(null));
    botao.addEventListener("click", () => abrirModalPlataformaMigracao(f));
    li.appendChild(botao);
    legenda.appendChild(li);
    pares.push({ fatia: path, botao });
  });
  const centro = document.createElementNS(NS, "text");
  centro.setAttribute("x", "100"); centro.setAttribute("y", "102"); centro.setAttribute("text-anchor", "middle");
  centro.setAttribute("class", "mig-graf-centro-valor");
  centro.textContent = String(total);
  const rotulo = document.createElementNS(NS, "text");
  rotulo.setAttribute("x", "100"); rotulo.setAttribute("y", "120"); rotulo.setAttribute("text-anchor", "middle");
  rotulo.setAttribute("class", "mig-graf-centro-rotulo");
  rotulo.textContent = total === 1 ? "migração" : "migrações";
  svg.append(centro, rotulo);
  alvo.append(svg, legenda);
}

async function carregarDashboardMigracao() {
  const erro = el("mig-dash-erro");
  erro.classList.add("hidden");
  try {
    const r = await fetch("/api/migracao/dashboard");
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar o Dashboard de Migração.");
    migDashGrupos = data.grupos || {};
    Object.keys(MIG_DASH_TITULOS).forEach((grupo) => {
      el(`mig-dash-${grupo}`).textContent = String((data.contagens || {})[grupo] ?? 0);
    });
    renderTempoMedioMigracao(data.tempo_medio);
    renderGraficoPlataforma();
  } catch (err) {
    erro.textContent = err.message || String(err);
    erro.classList.remove("hidden");
  }
}

function abrirModalDashboardMigracao(grupo) {
  if (!migDashGrupos) return;
  migDashGrupoAberto = grupo;
  const itens = migDashGrupos[grupo] || [];
  el("mig-dash-lista-titulo").textContent = `${MIG_DASH_TITULOS[grupo] || MIG_DASH_TITULOS_EXTRA[grupo]} (${itens.length})`;
  el("mig-dash-lista-busca").value = "";
  renderListaDashboardMigracao();
  el("overlay-mig-dash-lista").classList.remove("hidden");
  el("mig-dash-lista-busca").focus();
}

function fecharModalDashboardMigracao() {
  el("overlay-mig-dash-lista").classList.add("hidden");
  migDashGrupoAberto = null;
}

function renderListaDashboardMigracao() {
  const corpo = el("mig-dash-lista-corpo");
  corpo.innerHTML = "";
  const grupo = migDashGrupoAberto;
  if (!grupo) return;
  const filtro = normalizarBusca(el("mig-dash-lista-busca").value);
  const itens = (migDashGrupos[grupo] || []).filter(
    (c) => !filtro || normalizarBusca(`${c.nome || ""} ${c.idcentral || ""}`).includes(filtro)
  );
  if (!itens.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = filtro ? "Nenhuma empresa encontrada." : grupo === "tempo_medio" ? "Nenhuma migração finalizada no ano com data inicial e final." : "Nenhuma migração nessa situação.";
    corpo.appendChild(vazio);
    return;
  }
  const colunas = [
    ["IdCentral", (c) => c.idcentral || "-"],
    ["Empresa", (c) => c.nome || "(sem nome)"],
    ["CSM", (c) => (c.fora_crm ? "Fora do CRM" : c.cs || "-")],
    ...MIG_DASH_COLUNAS[grupo],
  ];
  const table = document.createElement("table");
  table.className = "tabela-saida tabela-implantados";
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  colunas.forEach(([titulo]) => {
    const th = document.createElement("th");
    th.textContent = titulo;
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  itens.forEach((c) => {
    const tr = document.createElement("tr");
    tr.className = "tabela-implantados-linha";
    tr.title = c.fora_crm ? "Empresa fora do CRM — ver a migração" : "Abrir a Ficha na aba Migração";
    colunas.forEach(([titulo, valor]) => {
      const td = document.createElement("td");
      if (titulo === "CSM" && c.fora_crm) {
        const selo = document.createElement("span");
        selo.className = "migracao-selo-fora-crm";
        selo.textContent = "Fora do CRM";
        td.appendChild(selo);
      } else {
        td.textContent = valor(c);
      }
      tr.appendChild(td);
    });
    if (c.fora_crm) {
      tr.addEventListener("click", () => {
        fecharModalDashboardMigracao();
        const situacao = c.situacao || grupo;
        abrirModalMigracaoForaCrm(c, situacao === "em_andamento" || situacao === "paralisadas");
      });
    } else if (c.idcentral) {
      tr.addEventListener("click", () => {
        fecharModalDashboardMigracao();
        irParaFicha(c.idcentral, "migracao");
      });
    }
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  corpo.appendChild(table);
}

document.querySelectorAll(".mig-dash-tile").forEach((tile) => {
  tile.addEventListener("click", () => abrirModalDashboardMigracao(tile.dataset.grupo));
});
el("mig-dash-lista-busca").addEventListener("input", renderListaDashboardMigracao);
el("mig-dash-lista-fechar").addEventListener("click", fecharModalDashboardMigracao);
el("overlay-mig-dash-lista").addEventListener("keydown", (e) => {
  if (e.key === "Escape") fecharModalDashboardMigracao();
});

// --- EMPRESA FORA DO CRM (2026-12-15) ---
// Migração importada de empresa que não está mais no CRM: não tem Ficha,
// então o clique mostra o resumo com o aviso e, se ainda estiver ativa,
// permite finalizar ou cancelar.
let migForaCrmAlvo = null;

function migForaCrmMostrar(qual) {
  el("mig-fora-crm-acoes").classList.toggle("hidden", qual !== "acoes");
  el("mig-fora-crm-form-finalizar").classList.toggle("hidden", qual !== "finalizar");
  el("mig-fora-crm-form-cancelar").classList.toggle("hidden", qual !== "cancelar");
  el("mig-fora-crm-erro").classList.add("hidden");
}

function abrirModalMigracaoForaCrm(c, ativa) {
  migForaCrmAlvo = c;
  el("mig-fora-crm-titulo").textContent = c.nome || "(sem nome)";
  const dados = el("mig-fora-crm-dados");
  dados.innerHTML = "";
  const situacao = ativa
    ? (c.etapa === MIGRACAO_ETAPA_PARALISADA ? "Paralisada" : "Em andamento")
    : (c.data_fim && c.resultado ? "Finalizada" : c.data_fim ? "Cancelada" : "-");
  const campos = [
    ["Situação", situacao],
    ["Etapa", ativa ? (MIGRACAO_ETAPA_LABELS[c.etapa] || "-") : null],
    ["Plataforma de origem", c.plataforma_origem || "-"],
    ["Início", migDashData(c.data_inicio)],
    ["Fim", ativa ? null : migDashData(c.data_fim)],
    ["Placas", c.qtd_placas ? String(c.qtd_placas) : null],
    ["Motivo da paralisação", c.etapa === MIGRACAO_ETAPA_PARALISADA ? c.motivo_paralisacao : null],
    ["Resultado", c.resultado || null],
    ["Motivo do cancelamento", !ativa && !c.resultado ? c.motivo : null],
  ];
  campos.forEach(([rotulo, valor]) => {
    if (valor === null || valor === undefined || valor === "") return;
    const dt = document.createElement("dt");
    dt.textContent = rotulo;
    const dd = document.createElement("dd");
    dd.textContent = valor;
    dados.append(dt, dd);
  });
  if (c.link_planilha) {
    const dt = document.createElement("dt");
    dt.textContent = "Planilha";
    const dd = document.createElement("dd");
    const a = document.createElement("a");
    a.href = c.link_planilha;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Abrir planilha";
    dd.appendChild(a);
    dados.append(dt, dd);
  }
  el("mig-fora-crm-acoes").dataset.ativa = ativa ? "1" : "";
  migForaCrmMostrar(ativa ? "acoes" : "nenhum");
  el("overlay-mig-fora-crm").classList.remove("hidden");
  el("mig-fora-crm-fechar").focus();
}

function fecharModalMigracaoForaCrm() {
  el("overlay-mig-fora-crm").classList.add("hidden");
  migForaCrmAlvo = null;
}

async function enviarAcaoMigracaoForaCrm(acao, corpo) {
  const erro = el("mig-fora-crm-erro");
  try {
    const r = await fetch(urlAcaoMigracao({ ...migForaCrmAlvo, fora_crm: true }, acao), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao salvar.");
    fecharModalMigracaoForaCrm();
    if (!el("tela-dashboard-migracao").classList.contains("hidden")) carregarDashboardMigracao();
    else carregarClientesMigracao();
  } catch (err) {
    erro.textContent = err.message || String(err);
    erro.classList.remove("hidden");
  }
}

el("mig-fora-crm-fechar").addEventListener("click", fecharModalMigracaoForaCrm);
el("overlay-mig-fora-crm").addEventListener("keydown", (e) => {
  if (e.key === "Escape") fecharModalMigracaoForaCrm();
});
el("mig-fora-crm-btn-finalizar").addEventListener("click", () => {
  el("mig-fora-crm-resultado").value = "concluida";
  el("mig-fora-crm-resumo").value = "";
  el("mig-fora-crm-pendencias").value = "";
  el("mig-fora-crm-pendencias-campo").classList.add("hidden");
  el("mig-fora-crm-data-fim").value = new Date().toLocaleDateString("sv-SE");
  migForaCrmMostrar("finalizar");
});
el("mig-fora-crm-btn-cancelar").addEventListener("click", () => {
  el("mig-fora-crm-motivo").value = "";
  migForaCrmMostrar("cancelar");
});
el("mig-fora-crm-resultado").addEventListener("change", () => {
  el("mig-fora-crm-pendencias-campo").classList.toggle("hidden", el("mig-fora-crm-resultado").value !== "concluida_pendencias");
});
document.querySelectorAll("#overlay-mig-fora-crm [data-voltar]").forEach((b) => {
  b.addEventListener("click", () => migForaCrmMostrar("acoes"));
});
el("mig-fora-crm-form-finalizar").addEventListener("submit", (e) => {
  e.preventDefault();
  enviarAcaoMigracaoForaCrm("finalizar", {
    resultado: el("mig-fora-crm-resultado").value,
    resumo: el("mig-fora-crm-resumo").value.trim(),
    pendencias: el("mig-fora-crm-pendencias").value.trim(),
    data_fim: el("mig-fora-crm-data-fim").value,
  });
});
el("mig-fora-crm-form-cancelar").addEventListener("submit", (e) => {
  e.preventDefault();
  enviarAcaoMigracaoForaCrm("cancelar", { motivo: el("mig-fora-crm-motivo").value.trim() });
});

