// --- CLIENTES EM MIGRAÇÃO ---
// Colunas do Kanban de Migração (2026-12-14) — precisa bater com
// migracao_etapas.py e com ETAPAS_MIGRACAO (telas/config-ficha/ModalConfigMigracao.tsx). A etapa muda só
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

let veiculosMigracaoModelosCache = []; // {modelo, porta, comando_template}[] do cliente atual

// Controle de Migração e Dashboard de Migração: React desde 2026-12-21
// (frontend/src/telas/migracao/) — Kanban, lista, paralisar, adicionar,
// cancelar, empresa fora do CRM e o dashboard. Aqui ficam o modal de
// configuração (engrenagem; window.abrirModalMigracao), os modelos de
// rastreador, a tela de veículos (window.abrirVeiculosMigracao) e a
// sincronização SSX, que a Ficha também usa.

// Depois de salvar a configuração ou criar a planilha fora da Ficha: a tela
// React busca a lista de novo (ponte window.recarregarControleMigracao).
function carregarClientesMigracao() {
  if (typeof window.recarregarControleMigracao === "function") window.recarregarControleMigracao();
}

// "Configurações de Migração" em React desde 2026-12-22
// (frontend/src/telas/config-ficha/ModalConfigMigracao.tsx): campos da
// migração ativa, link da planilha (criar/liberar) e modelos de rastreador.
// Os dois pontos de entrada continuam aqui, com os nomes de antes, só
// montando os props.

// Engrenagem do Controle de Migração (window.abrirModalMigracao, React).
// Toda migração da lista é "unificada" (pendurada num cliente): a coleção
// antiga de migração solta foi descontinuada.
function abrirModalMigracao(cliente) {
  abrirModalMigracaoReact({
    titulo: cliente.nome,
    baseUrl: `/api/clientes/${cliente.cliente_id}/migracoes/${cliente.migracao_id}`,
    migracao: cliente,
    lateral: null,
    salvo: () => carregarClientesMigracao(),
    planilhaCriada: () => carregarClientesMigracao(),
  });
}

// Pela Ficha: engrenagem (com a barra lateral) e "Informações da migração"
// da aba Migração.
function abrirConfigMigracaoCliente(implantacao, migracao) {
  const contextoFichaValido = !!(fichaConfigContexto && fichaConfigContexto.implantacao.id === implantacao.id);
  abrirModalMigracaoReact({
    titulo: `${implantacao.cliente} — Configurações de Migração`,
    baseUrl: `/api/clientes/${implantacao.id}/migracoes/${migracao.id}`,
    migracao,
    lateral: contextoFichaValido ? lateralConfigFicha() : null,
    salvo: async () => {
      if (fichaClienteAtual && fichaClienteAtual.idcentral) {
        await carregarFichaCliente(fichaClienteAtual.idcentral);
        mostrarFichaAba("migracao");
      }
    },
    // O backend já gravou o link da planilha nova: atualiza a Ficha (e o
    // contexto da engrenagem) ou o Controle.
    planilhaCriada: async () => {
      if (fichaConfigContexto && fichaConfigContexto.implantacao) {
        await carregarFichaCliente(fichaConfigContexto.implantacao.idcentral);
        if (fichaClienteAtual && fichaClienteAtual.migracao) fichaConfigContexto.migracao = fichaClienteAtual.migracao;
      } else {
        await carregarClientesMigracao();
      }
    },
  });
}

function abrirModalMigracaoReact({ titulo, baseUrl, migracao, lateral, salvo, planilhaCriada }) {
  const props = {
    titulo, baseUrl, migracao, lateral,
    perfilAdm: USUARIO_PERFIL_ATUAL === "adm",
    acoes: {
      buscarUsuarios: buscarUsuariosOpcoes,
      salvo, planilhaCriada,
      trocarAba: (aba) => mostrarConfigFichaAba(aba),
      fechado: () => { fichaConfigContexto = null; },
    },
  };
  quandoIlhasReactProntas(() => window.abrirModalConfigMigracao(props));
}

// Comando do veículo a partir do modelo ({porta} vira a porta cadastrada).
function resolverComandoModelo(template, porta) {
  return (template || "").replace("{porta}", porta || "");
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
