// --- CLIENTES EM IMPLANTAÇÃO ---
const overlayImplantacaoCliente = el("overlay-implantacao-cliente");
const modalImplantacaoClienteEl = el("modal-implantacao-cliente");
const implantacaoClienteSidebarConfig = el("implantacao-cliente-sidebar-config");
const formImplantacaoCliente = el("form-implantacao-cliente");
const implantacaoClienteModalTitulo = el("implantacao-cliente-modal-titulo");
const implantacaoClienteModalSubtitulo = el("implantacao-cliente-modal-subtitulo");
const inputImplantacaoClienteIdcentral = el("implantacao-cliente-idcentral");
const inputImplantacaoClienteNome = el("implantacao-cliente-nome");
const inputImplantacaoClienteData = el("implantacao-cliente-data");
const inputImplantacaoClienteObjetivo = el("implantacao-cliente-objetivo");
const inputImplantacaoClienteValor = el("implantacao-cliente-valor");
const inputImplantacaoClienteCsm = el("implantacao-cliente-csm");
const inputImplantacaoClienteEstagio = el("implantacao-cliente-estagio");
const inputImplantacaoClienteMomento = el("implantacao-cliente-momento");
const inputImplantacaoClienteVendedor = el("implantacao-cliente-vendedor");
const inputImplantacaoClientePersona = el("implantacao-cliente-persona");
const inputImplantacaoClienteDecisorNome = el("implantacao-cliente-decisor-nome");
const inputImplantacaoClienteDecisorWhatsapp = el("implantacao-cliente-decisor-whatsapp");
const inputImplantacaoClienteCodigoIdcentral = el("implantacao-cliente-codigo-idcentral");
const wrapImplantacaoClienteCodigoIdcentral = el("implantacao-cliente-codigo-idcentral-wrap");
const wrapImplantacaoClienteComplementares = el("implantacao-cliente-campos-complementares");
const btnSalvarImplantacaoCliente = el("btn-salvar-implantacao-cliente");
const inputImplantacaoClienteImplantado = el("implantacao-cliente-implantado");
const infoImplantacaoClienteImplantado = el("implantacao-cliente-implantado-info");

// Onboarding/Ongoing = sempre implantado (regra do backend, ver
// _garantir_implantado_por_fase em app.py) — o switch fica travado em "Sim".
// Só Ongoing trava o switch: em Onboarding a implantação corre em paralelo
// (trilha própria desde 2026-12-01).
const FASES_SEMPRE_IMPLANTADO = ["ongoing"];

function atualizarCampoImplantado(cliente) {
  const travado = !!cliente && FASES_SEMPRE_IMPLANTADO.includes(cliente.estagio);
  inputImplantacaoClienteImplantado.disabled = travado;
  inputImplantacaoClienteImplantado.title = travado
    ? "Cliente em Onboarding/Ongoing já é implantado automaticamente." : "";
  inputImplantacaoClienteImplantado.value = cliente && (cliente.implantado || travado) ? "sim" : "nao";
  infoImplantacaoClienteImplantado.textContent = cliente && cliente.implantado && cliente.implantado_em
    ? `desde ${formatarDataBRSimples(cliente.implantado_em)}${cliente.implantado_por ? ` · ${cliente.implantado_por}` : ""}`
    : "";
}

// Switch "Implantado" — salva na hora (endpoint próprio, com data/quem e
// histórico), sem depender do "Salvar edição" do formulário.
async function salvarImplantadoCliente(cliente, implantado, recarregar = true) {
  try {
    const r = await fetch(`/api/clientes/${cliente.id}/implantado`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ implantado }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
    } else {
      Object.assign(cliente, {
        implantado: data.implantado, implantado_em: data.implantado_em, implantado_por: data.implantado_por,
      });
      // Atualiza o que está por trás do modal (tag "Implantado" da Ficha).
      if (!recarregar) {
        // quem chamou recarrega depois
      } else if (fichaClienteAtual && fichaClienteAtual.implantacao && fichaClienteAtual.implantacao.id === cliente.id) {
        await carregarFichaCliente(fichaClienteAtual.implantacao.idcentral, fichaAbaAtual);
      } else {
        await carregarImplantacaoClientes();
      }
    }
  } catch (err) {
    alert(`Erro ao salvar: ${String(err)}`);
  }
  atualizarCampoImplantado(cliente);
}

inputImplantacaoClienteImplantado.addEventListener("change", async () => {
  const cliente = implantacaoClienteEmEdicao;
  if (!cliente) return;
  inputImplantacaoClienteImplantado.disabled = true;
  await salvarImplantadoCliente(cliente, inputImplantacaoClienteImplantado.value === "sim");
  atualizarCampoImplantado(cliente); // reaplica a trava (Onboarding/Ongoing)
});

// Estado/Cidade do CLIENTE (não do decisor — corrigido em 2026-11-25, ver
// docs/HISTORICO_DECISOES.md) — comboboxes pesquisáveis. Estado vem de uma
// lista fixa (carregada 1x); Cidade depende do estado escolhido (API do
// IBGE, carregada sob demanda e cacheada por UF pelo próprio backend).
const comboClienteEstado = criarComboboxPesquisavel("Digite o estado...");
el("implantacao-cliente-estado-wrap").appendChild(comboClienteEstado.wrap);
const comboClienteCidade = criarComboboxPesquisavel("Escolha o estado primeiro");
comboClienteCidade.input.disabled = true;
el("implantacao-cliente-cidade-wrap").appendChild(comboClienteCidade.wrap);

let estadosBrasilCache = null;
async function carregarEstadosBrasil() {
  if (estadosBrasilCache) return estadosBrasilCache;
  try {
    const r = await fetch("/api/localidades/estados");
    const data = await parseJsonResponse(r);
    estadosBrasilCache = data.ok ? data.estados.map((e) => ({ value: e.sigla, label: e.nome })) : [];
  } catch (err) {
    estadosBrasilCache = [];
  }
  comboClienteEstado.setOpcoes(estadosBrasilCache);
  return estadosBrasilCache;
}

const cacheMunicipiosPorUf = {};
// `combo` padrão é o do modal de cliente; a Ficha cadastral (modo edição)
// passa o próprio combobox de Cidade.
async function carregarMunicipiosDoEstado(uf, cidadeAtual, combo = comboClienteCidade) {
  combo.limpar();
  if (!uf) {
    combo.setOpcoes([]);
    combo.input.disabled = true;
    combo.input.placeholder = "Escolha o estado primeiro";
    return;
  }
  combo.input.disabled = true;
  combo.input.placeholder = "Carregando cidades...";
  try {
    if (!cacheMunicipiosPorUf[uf]) {
      const r = await fetch(`/api/localidades/municipios/${uf}`);
      const data = await parseJsonResponse(r);
      if (!data.ok) throw new Error(data.error || "Falha ao carregar cidades.");
      cacheMunicipiosPorUf[uf] = data.municipios.map((nome) => ({ value: nome, label: nome }));
    }
    combo.setOpcoes(cacheMunicipiosPorUf[uf]);
    combo.input.disabled = false;
    combo.input.placeholder = "Digite a cidade...";
    if (cidadeAtual) combo.setValor(cidadeAtual);
  } catch (err) {
    // Fallback: API do IBGE fora do ar agora — deixa como texto livre pra
    // não travar o cadastro por causa de um serviço externo.
    combo.setOpcoes([]);
    combo.modoLivre = true;
    combo.input.disabled = false;
    combo.input.placeholder = "Digite a cidade (busca indisponível agora)";
    combo.input.value = cidadeAtual || "";
    combo.valor = cidadeAtual || "";
  }
}

comboClienteEstado.aoSelecionar = (uf) => carregarMunicipiosDoEstado(uf, "");

// Tentativa de migração em andamento do cliente que está aberto no modal agora
// (ou null se não tiver nenhuma) — carregada em abrirModalImplantacaoCliente.
// Esse campo só serve pra INICIAR uma migração (Sim, quando não há nenhuma
// ativa ainda); os detalhes (plataforma, planilha, etc.) ficam separados, em
// "Configurações de Migração" — acessível só pelo sidebar da Ficha (engrenagem
// > Migração), não daqui, pra não duplicar o mesmo caminho de duas formas.

let implantacaoClienteEditandoId = null;
// Guarda o objeto do cliente sendo editado (não só o id) — o campo
// "Cliente implantado?" lê/atualiza os dados dele.
let implantacaoClienteEmEdicao = null;
let implantacaoClientesCache = [];
let implantacaoFiltroTexto = "";
let implantacaoFiltroCsm = "";
// Filtros da barra de números do Kanban ("" = sem filtro).
let implantacaoFiltroStatus = ""; // "ok" | "atrasado"
let implantacaoFiltroFlag = ""; // "Yellow Flag" | "Red Flag" | "Black Flag"
let implantacaoFiltroParado = false;
let implantacaoView = "kanban"; // "kanban" | "lista"
// Precisa bater com as opções do <select id="implantacao-cliente-etapa"> e com
// IMPLANTACAO_ETAPAS no app.py — são as colunas oficiais do Kanban de Implantação.
const IMPLANTACAO_ETAPA_LABELS = {
  "marco-1": "Marco 1 (7 dias)",
  "marco-2": "Marco 2 (21 dias)",
  "marco-3": "Marco 3 (60 dias)",
  "marco-4": "Marco 4 (120 dias)",
  "marco-5": "Marco 5 (180 dias)",
  // Fim dos marcos = fim do onboarding, NÃO da implantação (essa é só o
  // switch "Implantado"). Próximo passo é Ongoing, por enquanto manual.
  "concluido": "Marcos concluídos",
};
const IMPLANTACAO_ETAPAS_ORDEM = ["marco-1", "marco-2", "marco-3", "marco-4", "marco-5", "concluido"];

// Clique no card/linha do cliente (Implantação e Migração): vai direto pra
// Ficha do Cliente (Fase 3a) quando o cliente já tem IdCentral preenchido —
// senão cai no modal de sempre (linha do tempo / veículos), já que a Ficha
// não existe sem esse campo pra ligar os dois lados.
// `aba` (opcional): aba da Ficha a abrir — a Migração pede "migracao".
function abrirClienteOuFicha(cliente, abrirModalFn, aba) {
  if (cliente.idcentral) {
    irParaFicha(cliente.idcentral, aba);
  } else {
    abrirModalFn(cliente);
  }
}

// Ícone (não chip com texto — card tem que ficar enxuto) de bandeira pro
// card do Kanban. Cor fixa, mesmo racional das tags da Ficha.
const FLAG_ICONE_COR = {
  "Yellow Flag": "#D97706",
  "Red Flag": "#DC2626",
  "Black Flag": "#1F2937",
};

function criarIconeFlag(flag) {
  const cor = FLAG_ICONE_COR[flag];
  if (!cor) return null;
  const span = document.createElement("span");
  span.className = "kanban-card-flag-icone";
  span.title = flag;
  span.innerHTML = `<svg viewBox="0 0 24 24" width="11" height="11" fill="${cor}"><path d="M5 3v18h2v-7h11l-3-4 3-4H7V3z"/></svg>`;
  return span;
}

// Heurística de risco (sem precisar de Flag marcada manualmente): cliente já
// tem >60 dias de casa mas continua com pouca placa rodando (<30 UR's, dado
// vindo da planilha via dados_planilha) — mesmo sinal usado no painel de CS
// de referência. Só desenha borda vermelha no card, sem texto extra.
function clientePossivelRisco(c) {
  const dias = diasDesdeEntrada(c.data_entrada);
  const urs = parseInt((c.dados_planilha || {})["7 - UR's"], 10);
  return dias !== null && dias > 60 && !Number.isNaN(urs) && urs < 30;
}

// --- KANBAN DE IMPLANTAÇÃO (visual da tela de Marcos do painel de CS) ---
// Só as 5 colunas de marco; quem concluiu os 5 (etapa "concluido") sai do
// board e aparece no modal "Implantados", com a data de conclusão.

// Placas (UR's) vêm da planilha (dados_planilha) — null quando não tem.
function placasCliente(c) {
  const urs = parseInt((c.dados_planilha || {})["7 - UR's"], 10);
  return Number.isNaN(urs) ? null : urs;
}

function clienteAtrasadoNoMarco(c) {
  return !clienteCancelado(c) && c.etapa !== "concluido" && marcoAtrasado(c.data_entrada, c.etapa, c.marcos_concluidos);
}

// Motivo do atraso — árvore de decisão do Playbook SSX (seção 17). As chaves
// batem com MOTIVOS_ATRASO do app.py.
const MOTIVOS_ATRASO = {
  nao_executa: { rotulo: "Não consegue executar", acao: "Reforçar orientação, prática e validação." },
  nao_entende: { rotulo: "Não entende o objetivo", acao: "Retomar contexto, dor e expectativa." },
  sem_estrutura: { rotulo: "Não possui estrutura", acao: "Registrar impedimento e acionar responsável." },
  nao_responde: { rotulo: "Não responde", acao: "Reengajar e avaliar risco de relacionamento." },
  problema_tecnico: { rotulo: "Problema técnico", acao: "Acionar área técnica com contexto e evidência." },
  expectativa: { rotulo: "Expectativa desalinhada", acao: "Revalidar o que foi prometido, possível e próximo passo." },
};

// Motivo só vale pro marco em que foi registrado — cliente que avançou (e
// atrasou de novo em outro marco) precisa de um motivo novo.
function motivoAtrasoAtual(c) {
  const m = c && c.motivo_atraso;
  return m && m.marco === c.etapa && MOTIVOS_ATRASO[m.motivo] ? m : null;
}

// "Implantação parada": nenhuma atividade (acontecimento na linha do tempo ou
// salvamento do checklist de marcos) há mais de N dias. Cliente novo sem
// nenhum registro conta a partir da data de entrada.
const DIAS_IMPLANTACAO_PARADA = 15;

function clienteParado(c) {
  if (!c || c.etapa === "concluido") return false;
  const dias = diasSemAtividade(c);
  return dias !== null && dias > DIAS_IMPLANTACAO_PARADA;
}

const ICONES_CARD_MARCOS = {
  calendario: '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  caminhao: '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 3h15v13H1zM16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
  pessoa: '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
};

function linhaCardMarcos(icone, html) {
  const linha = document.createElement("div");
  linha.className = "kmarcos-card-linha";
  linha.innerHTML = `<span class="kmarcos-card-icone kmarcos-icone-${icone}">${ICONES_CARD_MARCOS[icone]}</span>`;
  const texto = document.createElement("span");
  if (html instanceof Node) texto.appendChild(html); else texto.textContent = html;
  linha.appendChild(texto);
  return linha;
}

function montarCardMarcos(c) {
  const card = document.createElement("div");
  card.className = "kmarcos-card";
  if (clientePossivelRisco(c)) {
    card.classList.add("kmarcos-card-risco");
    card.title = "Possível risco: mais de 60 dias de casa e menos de 30 placas";
  }
  card.addEventListener("click", () => abrirClienteOuFicha(c, abrirTimelineImplantacao));

  const nome = document.createElement("div");
  nome.className = "kmarcos-card-nome";
  nome.textContent = c.cliente || c.idcentral || "(sem nome)";
  card.appendChild(nome);

  const linhaStatus = document.createElement("div");
  linhaStatus.className = "kmarcos-card-status";
  const corFlag = FLAG_ICONE_COR[c.flag];
  if (corFlag) {
    const flag = document.createElement("span");
    flag.className = `kmarcos-card-flag kmarcos-flag-${c.flag.split(" ")[0].toLowerCase()}`;
    flag.innerHTML = '<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><path d="M5 3v18h2v-7h11l-3-4 3-4H7V3z"/></svg>';
    flag.appendChild(document.createTextNode(c.flag));
    linhaStatus.appendChild(flag);
  }
  const atrasado = clienteAtrasadoNoMarco(c);
  const selo = document.createElement("span");
  selo.className = `kmarcos-selo ${atrasado ? "kmarcos-selo-atrasado" : "kmarcos-selo-ok"}`;
  selo.textContent = atrasado ? "Atrasado" : "No prazo";
  if (atrasado) {
    const motivo = motivoAtrasoAtual(c);
    selo.title = motivo ? `Motivo: ${MOTIVOS_ATRASO[motivo.motivo].rotulo}` : "Motivo do atraso não registrado";
  }
  linhaStatus.appendChild(selo);
  if (clienteParado(c)) {
    const parado = document.createElement("span");
    parado.className = "kmarcos-selo kmarcos-selo-parado";
    parado.textContent = `Parado ${diasSemAtividade(c)}d`;
    parado.title = `Sem atividade há ${diasSemAtividade(c)} dias (acontecimentos ou checklist de marcos)`;
    linhaStatus.appendChild(parado);
  }
  card.appendChild(linhaStatus);

  // Entrada e placas dividem a mesma linha (card mais baixo = mais cards
  // visíveis por coluna).
  const linhaDados = document.createElement("div");
  linhaDados.className = "kmarcos-card-linha-dupla";
  const dataBR = formatarDataBRSimples(c.data_entrada);
  if (dataBR) {
    const frag = document.createElement("span");
    const forte = document.createElement("strong");
    forte.textContent = dataBR;
    frag.appendChild(forte);
    const dias = diasDesdeEntrada(c.data_entrada);
    if (dias !== null) {
      const d = document.createElement("span");
      d.className = "kmarcos-card-apagado";
      d.textContent = ` (${dias}d)`;
      frag.appendChild(d);
    }
    linhaDados.appendChild(linhaCardMarcos("calendario", frag));
  }

  const placas = placasCliente(c);
  if (placas !== null) {
    const frag = document.createElement("span");
    const forte = document.createElement("strong");
    forte.textContent = String(placas);
    frag.appendChild(forte);
    linhaDados.appendChild(linhaCardMarcos("caminhao", frag));
  }
  if (linhaDados.childElementCount) card.appendChild(linhaDados);

  card.appendChild(linhaCardMarcos("pessoa", responsavelExibido(c) || "Sem responsável"));
  return card;
}

function construirKanbanMarcos(clientes) {
  const board = document.createElement("div");
  board.className = "kmarcos-board";
  // Última coluna "Concluídos": cliente com os 5 marcos fica aqui até
  // alguém mudar a fase dele pra Ongoing (manual, por enquanto).
  [...IMPLANTACAO_MARCOS, "concluido"].forEach((marco) => {
    const doMarco = clientes.filter((c) => (c.etapa || "marco-1") === marco);
    const coluna = document.createElement("div");
    coluna.className = "kmarcos-coluna";

    // Cabeçalho em 2 linhas: "Marco 1 (7 dias)" + contagem à direita; nome
    // do marco + placas embaixo.
    const cabecalho = document.createElement("div");
    cabecalho.className = "kmarcos-coluna-cabecalho";
    const linhaTitulo = document.createElement("div");
    linhaTitulo.className = "kmarcos-coluna-linha";
    const titulo = document.createElement("h2");
    titulo.className = "kmarcos-coluna-titulo";
    titulo.textContent = marco === "concluido" ? "Concluídos" : IMPLANTACAO_ETAPA_LABELS[marco];
    const contagem = document.createElement("span");
    contagem.className = "kmarcos-coluna-contagem";
    contagem.textContent = String(doMarco.length);
    contagem.title = `${doMarco.length} ${doMarco.length === 1 ? "cliente" : "clientes"}`;
    linhaTitulo.appendChild(titulo);
    linhaTitulo.appendChild(contagem);
    cabecalho.appendChild(linhaTitulo);
    const info = IMPLANTACAO_MARCOS_INFO[marco];
    const totalPlacas = doMarco.reduce((soma, c) => soma + (placasCliente(c) || 0), 0);
    const sub = document.createElement("div");
    sub.className = "kmarcos-coluna-sub";
    sub.textContent = `${info ? `${info.nome} · ` : ""}${totalPlacas} placas`;
    sub.title = sub.textContent;
    cabecalho.appendChild(sub);
    coluna.appendChild(cabecalho);

    const lista = document.createElement("div");
    lista.className = "kmarcos-coluna-cards";
    if (doMarco.length === 0) {
      const vazio = document.createElement("div");
      vazio.className = "kmarcos-vazio";
      vazio.textContent = marco === "concluido" ? "Nenhum cliente com os marcos concluídos" : "Nenhum cliente neste marco";
      lista.appendChild(vazio);
    }
    doMarco.forEach((c) => lista.appendChild(montarCardMarcos(c)));
    coluna.appendChild(lista);
    board.appendChild(coluna);
  });
  return board;
}

// Barra de números acima do Kanban. Conta sobre os clientes em andamento já
// filtrados por busca/CSM (mas antes do filtro da própria barra, senão os
// outros blocos zeravam). Clicar num bloco filtra; clicar de novo desfaz.
function construirBarraStatsMarcos(clientes, aoMudarFiltro) {
  const barra = document.createElement("div");
  barra.className = "kmarcos-stats";

  function bloco(rotulo, valor, classe, ativo, aoClicar, iconeFlag) {
    const b = document.createElement(aoClicar ? "button" : "div");
    if (aoClicar) b.type = "button";
    b.className = `kmarcos-stat ${classe}${ativo ? " ativo" : ""}`;
    const r = document.createElement("span");
    r.className = "kmarcos-stat-rotulo";
    if (iconeFlag) r.innerHTML = '<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><path d="M5 3v18h2v-7h11l-3-4 3-4H7V3z"/></svg>';
    r.appendChild(document.createTextNode(rotulo));
    const v = document.createElement("span");
    v.className = "kmarcos-stat-valor";
    v.textContent = String(valor);
    b.appendChild(r);
    b.appendChild(v);
    if (aoClicar) b.addEventListener("click", aoClicar);
    barra.appendChild(b);
  }

  const atrasados = clientes.filter(clienteAtrasadoNoMarco).length;
  bloco("Total", clientes.length, "kmarcos-stat-total", false, null);
  bloco("No prazo", clientes.length - atrasados, "kmarcos-stat-ok", implantacaoFiltroStatus === "ok", () => {
    implantacaoFiltroStatus = implantacaoFiltroStatus === "ok" ? "" : "ok";
    aoMudarFiltro();
  });
  bloco("Atrasados", atrasados, "kmarcos-stat-atrasado", implantacaoFiltroStatus === "atrasado", () => {
    implantacaoFiltroStatus = implantacaoFiltroStatus === "atrasado" ? "" : "atrasado";
    aoMudarFiltro();
  });
  bloco("Parados", clientes.filter(clienteParado).length, "kmarcos-stat-parado", implantacaoFiltroParado, () => {
    implantacaoFiltroParado = !implantacaoFiltroParado;
    aoMudarFiltro();
  });
  ["Yellow Flag", "Red Flag", "Black Flag"].forEach((flag) => {
    const qtd = clientes.filter((c) => c.flag === flag).length;
    bloco(flag.replace(" Flag", ""), qtd, `kmarcos-stat-flag kmarcos-flag-${flag.split(" ")[0].toLowerCase()}`, implantacaoFiltroFlag === flag, () => {
      implantacaoFiltroFlag = implantacaoFiltroFlag === flag ? "" : flag;
      aoMudarFiltro();
    }, true);
  });
  return barra;
}

// --- MODAL "IMPLANTADOS" (concluíram os 5 marcos) ---
const overlayImplantados = el("overlay-implantados");
const implantadosTitulo = el("implantados-titulo");
const implantadosBusca = el("implantados-busca");
const implantadosLista = el("implantados-lista");

function clientesImplantados() {
  // "Implantado" = switch manual (saída do implantador), não os marcos —
  // marcos são progresso do onboarding, controlados pelo CS.
  return implantacaoClientesCache.filter((c) => c.implantado && !c.em_churn);
}

function renderizarListaImplantados() {
  const filtro = implantadosBusca.value.trim().toLowerCase();
  const todos = clientesImplantados();
  // Mais recente primeiro; quem concluiu antes da data começar a ser gravada
  // (sem implantado_em) vai pro fim, em ordem alfabética.
  const lista = todos
    .filter((c) => !filtro || (c.cliente || "").toLowerCase().includes(filtro) || (c.idcentral || "").toLowerCase().includes(filtro))
    .sort((a, b) => {
      const da = a.implantado_em || "";
      const db = b.implantado_em || "";
      if (da !== db) return db.localeCompare(da);
      return (a.cliente || "").localeCompare(b.cliente || "", "pt-BR");
    });
  implantadosTitulo.textContent = `Clientes implantados (${todos.length})`;
  implantadosLista.innerHTML = "";

  if (lista.length === 0) {
    const vazio = document.createElement("p");
    vazio.className = "kmarcos-vazio";
    vazio.textContent = todos.length === 0 ? "Nenhum cliente marcado como implantado ainda." : "Nenhum cliente encontrado com esse filtro.";
    implantadosLista.appendChild(vazio);
    return;
  }

  const table = document.createElement("table");
  table.className = "tabela-saida tabela-implantados";
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  ["IdCentral", "Cliente", "Implantador", "Data de implantação"].forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  lista.forEach((c) => {
    const tr = document.createElement("tr");
    tr.className = "tabela-implantados-linha";
    const dataBR = formatarDataBRSimples(c.implantado_em);
    [c.idcentral || "-", c.cliente || "(sem nome)", c.implantador || "-", dataBR || "sem data registrada"].forEach((valor, i) => {
      const td = document.createElement("td");
      td.textContent = valor;
      if (i === 3 && !dataBR) td.className = "kmarcos-card-apagado";
      tr.appendChild(td);
    });
    tr.addEventListener("click", () => {
      overlayImplantados.classList.add("hidden");
      abrirClienteOuFicha(c, abrirTimelineImplantacao);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  implantadosLista.appendChild(table);
}

function abrirModalImplantados() {
  implantadosBusca.value = "";
  renderizarListaImplantados();
  overlayImplantados.classList.remove("hidden");
  implantadosBusca.focus();
}

implantadosBusca.addEventListener("input", renderizarListaImplantados);
el("implantados-fechar").addEventListener("click", () => overlayImplantados.classList.add("hidden"));

async function carregarImplantacaoClientes() {
  mostrarPlaceholder("Carregando clientes em implantação...");
  try {
    const r = await fetch("/api/clientes");
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao carregar.");
    implantacaoClientesCache = data.clientes || [];
    // Mesma lista serve pra busca global da topbar (sem ler de novo).
    buscaGlobalClientes = implantacaoClientesCache;
    await mostrarTabelaImplantacaoClientes();
  } catch (err) {
    mostrarErro(String(err));
  }
}

// Largura da coluna Objetivo, ajustável arrastando a alça no cabeçalho —
// guardada no navegador (localStorage) pra continuar do jeito que a pessoa deixou.
let implantacaoLarguraObjetivo = Number(localStorage.getItem("implantacaoLarguraObjetivo")) || 208;

function iniciarResizeObjetivo(e, th, tds) {
  e.preventDefault();
  const startX = e.clientX;
  const startWidth = th.offsetWidth;

  function aoMover(ev) {
    const novaLargura = Math.max(100, startWidth + (ev.clientX - startX) / escalaUi());
    th.style.width = `${novaLargura}px`;
    tds.forEach((td) => { td.style.width = `${novaLargura}px`; });
  }
  function aoSoltar() {
    document.removeEventListener("mousemove", aoMover);
    document.removeEventListener("mouseup", aoSoltar);
    implantacaoLarguraObjetivo = th.offsetWidth;
    localStorage.setItem("implantacaoLarguraObjetivo", String(implantacaoLarguraObjetivo));
  }
  document.addEventListener("mousemove", aoMover);
  document.addEventListener("mouseup", aoSoltar);
}

// Monta só o <table>, sem tocar na barra de busca — assim o campo de busca
// nunca é recriado a cada tecla digitada (senão perde o foco/cursor).
// ordemClienteDir/onClickOrdenarCliente controlam a ordenação A-Z da coluna Cliente
// (a ordem padrão da lista continua sendo por Última ação, vinda do backend).
// Valor usado pra ordenar cada coluna da Lista (datas em ISO, valor numérico,
// Etapa pela ordem dos marcos, Última ação pela data do evento).
const CHAVES_ORDENACAO_IMPLANTACAO = {
  IdCentral: (c) => c.idcentral,
  Cliente: (c) => c.cliente,
  "Implantação": (c) => (c.implantado ? "Implantado" : "Em andamento"),
  "Data de entrada": (c) => c.data_entrada,
  Objetivo: (c) => c.objetivo,
  "Valor de contrato": (c) => (c.valor_contrato === null || c.valor_contrato === undefined ? null : Number(c.valor_contrato)),
  "Última ação": (c) => c.ultima_acao_data,
  Etapa: (c) => Object.keys(IMPLANTACAO_ETAPA_LABELS).indexOf(c.etapa || "marco-1"),
  Implantador: (c) => c.implantador,
};

function construirTabelaImplantacao(clientes, mensagemVazia, ordemClienteDir, onClickOrdenarCliente) {
  // Coluna "Implantador" (2026-12-09): sempre o implantador do cliente, mesmo
  // depois de implantado — não cai para o CS atual (responsavelExibido).
  const headers = ["IdCentral", "Cliente", "Implantação", "Data de entrada", "Objetivo", "Valor de contrato", "Última ação", "Etapa", "Implantador", ""];
  const table = document.createElement("table");
  table.className = "tabela-saida tabela-implantacao-clientes";

  const thObjetivoTds = [];
  let thObjetivo = null;

  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  headers.forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    // Todas as colunas com título são ordenáveis (2026-12-14).
    // ordemClienteDir aqui = { col, dir } | null.
    if (h) {
      th.className = "th-ordenavel";
      th.title = "Clique para ordenar";
      aplicarSetaOrdenacao(th, ordemClienteDir && ordemClienteDir.col === h ? ordemClienteDir.dir : null);
      th.addEventListener("click", (e) => {
        if (e.target.classList.contains("col-resize-handle")) return;
        onClickOrdenarCliente(h);
      });
    }
    if (h === "Objetivo") {
      th.classList.add("th-redimensionavel");
      th.style.width = `${implantacaoLarguraObjetivo}px`;
      const alca = document.createElement("span");
      alca.className = "col-resize-handle";
      alca.title = "Arraste para redimensionar";
      alca.addEventListener("mousedown", (e) => iniciarResizeObjetivo(e, thObjetivo, thObjetivoTds));
      th.appendChild(alca);
      thObjetivo = th;
    }
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (clientes.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = headers.length;
    td.textContent = mensagemVazia;
    td.style.color = "#6b7280";
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
  clientes.forEach((c) => {
    const tr = document.createElement("tr");
    tr.className = "linha-clicavel";
    tr.title = "Clique para ver a linha do tempo";
    tr.addEventListener("click", () => abrirClienteOuFicha(c, abrirTimelineImplantacao));
    const etapaLabel = IMPLANTACAO_ETAPA_LABELS[c.etapa] || IMPLANTACAO_ETAPA_LABELS["marco-1"];
    // Trilha de implantação, paralela ao onboarding (2026-12-01).
    const faseLabel = c.implantado ? "Implantado" : "Em andamento";
    [c.idcentral, c.cliente, faseLabel, formatarDataBRSimples(c.data_entrada), c.objetivo, formatarMoedaBRL(c.valor_contrato), c.ultima_acao, etapaLabel, c.implantador].forEach((v, i) => {
      const td = document.createElement("td");
      td.textContent = v === null || v === undefined || v === "" ? "-" : String(v);
      if (headers[i] === "Objetivo") {
        td.classList.add("td-objetivo-implantacao");
        td.style.width = `${implantacaoLarguraObjetivo}px`;
        thObjetivoTds.push(td);
      }
      tr.appendChild(td);
    });

    const tdAcoes = document.createElement("td");
    tdAcoes.className = "acoes-credencial";

    const btnEditar = document.createElement("button");
    btnEditar.className = "btn-engrenagem";
    btnEditar.classList.add("btn-engrenagem-icone");
    btnEditar.title = "Editar cliente";
    aplicarIconeEngrenagem(btnEditar);
    btnEditar.addEventListener("click", (e) => {
      e.stopPropagation();
      abrirModalImplantacaoCliente(c);
    });
    tdAcoes.appendChild(btnEditar);

    const btnExcluir = document.createElement("button");
    btnExcluir.className = "btn-engrenagem btn-excluir";
    btnExcluir.textContent = "🗑";
    btnExcluir.title = "Excluir cliente";
    btnExcluir.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm(`Excluir o cliente "${c.cliente}" da implantação?`)) return;
      try {
        const r = await fetch(`/api/clientes/${c.id}`, { method: "DELETE" });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErro(data.error || "Falha ao excluir.");
        await carregarImplantacaoClientes();
      } catch (err) {
        mostrarErro(String(err));
      }
    });
    tdAcoes.appendChild(btnExcluir);

    tr.appendChild(tdAcoes);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  return table;
}

async function mostrarTabelaImplantacaoClientes() {
  const wrapper = document.createElement("div");
  wrapper.className = "saida-view";

  const toolbar = document.createElement("div");
  toolbar.className = "migracao-toolbar implantacao-toolbar saida-view-toolbar";

  const btnAdicionar = document.createElement("button");
  btnAdicionar.className = "btn-primary";
  btnAdicionar.textContent = "+ Adicionar cliente";
  btnAdicionar.addEventListener("click", () => abrirModalNovoCliente("onboarding"));
  toolbar.appendChild(btnAdicionar);

  const btnImportarPlanilha = document.createElement("button");
  btnImportarPlanilha.className = "btn-secondary";
  btnImportarPlanilha.textContent = "Importar planilha";
  btnImportarPlanilha.addEventListener("click", () => abrirModalImportarClientes());
  toolbar.appendChild(btnImportarPlanilha);

  // Filtro local (só esconde cards/linhas desta tela) — diferente da busca da
  // topbar, que é "ir para o cliente" e abre a Ficha.
  const campoBuscaImplantacao = criarCampoFiltroLista(implantacaoFiltroTexto, (valor) => {
    implantacaoFiltroTexto = valor;
    atualizarConteudo();
  });

  const selectFiltroCsm = document.createElement("select");
  selectFiltroCsm.className = "implantacao-filtro-csm";
  const optTodos = document.createElement("option");
  optTodos.value = "";
  optTodos.textContent = "Todos";
  selectFiltroCsm.appendChild(optTodos);
  // CS com carteira + quem já foi responsável (2026-12-05).
  (await buscarNomesFiltroResponsaveis("cs")).forEach((nome) => {
    const opt = document.createElement("option");
    opt.value = nome;
    opt.textContent = nome;
    selectFiltroCsm.appendChild(opt);
  });
  selectFiltroCsm.value = implantacaoFiltroCsm;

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
    campoBuscaImplantacao,
    filtroCampo("Responsável", selectFiltroCsm),
    filtroCampo("Visualização", segView),
  ]);

  // Botão "Implantados" removido (2026-12-01) — a usuária não usa essa info aqui.

  wrapper.appendChild(toolbar);

  const tabelaContainer = document.createElement("div");
  tabelaContainer.className = "saida-view-corpo";
  wrapper.appendChild(tabelaContainer);

  let ordemClienteDir = null; // null = ordem padrão (Última ação); senão { col, dir: 1 | -1 }

  function clientesFiltrados() {
    const filtro = normalizarBusca(implantacaoFiltroTexto);
    // Cliente criado pela tela de Migração sem par na Implantação
    // (tem_implantacao=false) não aparece aqui — ele não passou por nenhum
    // marco, não tem o que mostrar nesse Kanban. implantacaoClientesCache
    // continua completo (sem esse filtro) pra busca global da topbar achar
    // esse cliente e cair na Ficha dele.
    // Cliente com churn (em_churn) também sai — ele passa a constar só na
    // página CRM → Churn.
    let filtrados = implantacaoClientesCache.filter((c) => c.tem_implantacao !== false && !c.em_churn);
    if (filtro) {
      filtrados = filtrados.filter((c) => normalizarBusca(`${c.cliente || ""} ${c.idcentral || ""}`).includes(filtro));
    }
    if (implantacaoFiltroCsm) {
      filtrados = filtrados.filter((c) => c.csm === implantacaoFiltroCsm || c.implantador === implantacaoFiltroCsm);
    }
    return filtrados;
  }

  function atualizarConteudo() {
    tabelaContainer.innerHTML = "";
    if (implantacaoView === "kanban") {
      // Todos entram no board — quem concluiu os marcos fica na coluna
      // "Concluídos" (antes saía do Kanban).
      const emAndamento = clientesFiltrados();
      let noBoard = emAndamento;
      if (implantacaoFiltroStatus) {
        noBoard = noBoard.filter((c) => clienteAtrasadoNoMarco(c) === (implantacaoFiltroStatus === "atrasado"));
      }
      if (implantacaoFiltroFlag) noBoard = noBoard.filter((c) => c.flag === implantacaoFiltroFlag);
      if (implantacaoFiltroParado) noBoard = noBoard.filter(clienteParado);
      const wrapKanban = document.createElement("div");
      wrapKanban.className = "kmarcos-wrap";
      wrapKanban.appendChild(construirBarraStatsMarcos(emAndamento, atualizarConteudo));
      wrapKanban.appendChild(construirKanbanMarcos(noBoard));
      tabelaContainer.appendChild(wrapKanban);
    } else {
      let filtrados = clientesFiltrados();
      if (ordemClienteDir) {
        const chave = CHAVES_ORDENACAO_IMPLANTACAO[ordemClienteDir.col];
        const { dir } = ordemClienteDir;
        filtrados = filtrados.slice().sort((a, b) => {
          const va = chave(a);
          const vb = chave(b);
          const vazioA = va === null || va === undefined || va === "";
          const vazioB = vb === null || vb === undefined || vb === "";
          if (vazioA || vazioB) return vazioA === vazioB ? 0 : vazioA ? 1 : -1; // vazios sempre no fim
          if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
          return String(va).localeCompare(String(vb), "pt-BR", { numeric: true }) * dir;
        });
      }
      const mensagemVazia = implantacaoClientesCache.length === 0
        ? "Nenhum cliente em implantação ainda."
        : "Nenhum cliente encontrado com esse filtro.";
      tabelaContainer.appendChild(
        construirTabelaImplantacao(filtrados, mensagemVazia, ordemClienteDir, (col) => {
          // 1º clique: crescente; 2º: decrescente; 3º: volta à ordem padrão (Última ação).
          if (!ordemClienteDir || ordemClienteDir.col !== col) ordemClienteDir = { col, dir: 1 };
          else if (ordemClienteDir.dir === 1) ordemClienteDir = { col, dir: -1 };
          else ordemClienteDir = null;
          atualizarConteudo();
        })
      );
    }
    btnViewKanban.classList.toggle("ativo", implantacaoView === "kanban");
    btnViewLista.classList.toggle("ativo", implantacaoView === "lista");
  }

  selectFiltroCsm.addEventListener("change", () => {
    implantacaoFiltroCsm = selectFiltroCsm.value;
    atualizarConteudo();
  });

  btnViewKanban.addEventListener("click", () => { implantacaoView = "kanban"; atualizarConteudo(); });
  btnViewLista.addEventListener("click", () => { implantacaoView = "lista"; atualizarConteudo(); });

  atualizarConteudo();
  setSaida(wrapper);
}

// Busca a lista enxuta de usuários ativos — filtrada pela carteira
// ("carteira=CS&fase=..." / "carteira=Comercial"), ou sem filtro (todos,
// ex.: responsável de tarefa). A Migração usa a área CS inteira ("area=CS").
// Trocou a fase no modal de cliente: refaz a lista de CS da fase nova.
inputImplantacaoClienteEstagio.addEventListener("change", () => {
  popularSelectUsuariosPorArea(inputImplantacaoClienteCsm, inputImplantacaoClienteCsm.value, queryCsDaFase(inputImplantacaoClienteEstagio.value));
});

// Listas de responsável pela carteira (2026-12-05): CS com carteira na fase
// (CSM = estagio do cliente; Implantador = implantacao); Comercial com
// carteira, sem fase. Ver usuarios_sql.listar_usuarios_opcoes.
function queryCsDaFase(fase) {
  return `carteira=CS&fase=${normalizarFase(fase)}`;
}
const QUERY_IMPLANTADOR = "carteira=CS&fase=implantacao";
const QUERY_CONSULTOR_COMERCIAL = "carteira=Comercial";

async function buscarUsuariosOpcoes(queryString) {
  try {
    const r = await fetch(`/api/app-usuarios/opcoes?${queryString}`);
    const data = await parseJsonResponse(r);
    return data.ok ? (data.usuarios || []) : [];
  } catch (err) {
    return [];
  }
}

// Popula um <select> (Consultor Comercial, Responsável) com os usuários
// elegíveis. Responsável atual que não é mais elegível (saiu da carteira ou
// da fase, foi desativado, ou texto livre antigo) continua aparecendo, com
// aviso — pra não sumir dado existente nem trocar sem querer.
async function popularSelectUsuariosPorArea(select, valorAtual, queryString) {
  select.innerHTML = '<option value="">Selecione...</option>';
  const usuarios = await buscarUsuariosOpcoes(queryString);
  usuarios.forEach((u) => {
    const opt = document.createElement("option");
    opt.value = u.nome;
    opt.textContent = u.nome;
    select.appendChild(opt);
  });
  if (valorAtual && !Array.from(select.options).some((o) => o.value === valorAtual)) {
    const opt = document.createElement("option");
    opt.value = valorAtual;
    opt.textContent = `⚠ ${valorAtual} (não elegível)`;
    opt.title = "Não está mais na carteira desta fase (ou foi desativado). Continua salvo até alguém trocar.";
    select.appendChild(opt);
  }
  select.value = valorAtual || "";
}

// `opcoes.estagio`: fase de vida já marcada ao CRIAR cliente, conforme a
// lista de onde veio o "+ Adicionar cliente" (Implantação, Onboarding,
// Ongoing, CRM com filtro de etapa) — ver abrirModalNovoCliente.
async function abrirModalImplantacaoCliente(cliente, opcoes = {}) {
  // Sidebar (Implantação/Migração, troca de modal) só aparece quando o
  // contexto de Ficha é realmente deste mesmo cliente — evita usar um
  // contexto antigo/de outro cliente que tenha ficado em memória. Os marcos
  // não ficam mais aqui: são a aba "Marcos" da Ficha.
  const contextoFichaValido = !!(fichaConfigContexto && cliente
    && fichaConfigContexto.implantacao.id === cliente.id);
  implantacaoClienteSidebarConfig.classList.toggle("hidden", !contextoFichaValido);
  modalImplantacaoClienteEl.classList.toggle("tem-sidebar-config", contextoFichaValido);
  implantacaoClienteSidebarConfig.querySelector('[data-aba="migracao"]').classList.toggle(
    "hidden", !contextoFichaValido || !fichaConfigContexto.migracao
  );
  implantacaoClienteSidebarConfig.querySelector('[data-aba="credenciais"]').classList.toggle("hidden", !contextoFichaValido);
  implantacaoClienteSidebarConfig.querySelectorAll('.modal-sidebar-config-item').forEach((b) => {
    b.classList.remove("ativo");
  });
  if (cliente) {
    implantacaoClienteSidebarConfig.querySelector('[data-aba="implantacao"]').classList.add("ativo");
  }
  implantacaoClienteEditandoId = cliente ? cliente.id : null;
  implantacaoClienteEmEdicao = cliente;
  mostrarFormularioCliente();
  implantacaoClienteModalTitulo.textContent = cliente ? "Editar cliente" : "Adicionar cliente";
  implantacaoClienteModalSubtitulo.textContent = cliente
    ? "Dados completos do cadastro — alguns campos só o administrador altera."
    : "Só o IdCentral é obrigatório — complete o resto quando quiser.";
  inputImplantacaoClienteIdcentral.value = cliente ? cliente.idcentral || "" : "";
  // Só admin altera o IdCentral de um cliente já existente (é ele que liga
  // Implantação e Migração); num cliente novo, quem estiver criando pode
  // preencher normalmente.
  const idcentralTravadoImpl = !!cliente && USUARIO_PERFIL_ATUAL !== "adm";
  inputImplantacaoClienteIdcentral.disabled = idcentralTravadoImpl;
  inputImplantacaoClienteIdcentral.title = idcentralTravadoImpl ? "Só administradores podem alterar o IdCentral." : "";
  // Código de associação com sistemas externos (ex. Suporte) — só admin
  // mexe, independente de ser cliente novo ou edição.
  const codigoIdcentralTravado = USUARIO_PERFIL_ATUAL !== "adm";
  inputImplantacaoClienteCodigoIdcentral.value = cliente ? cliente.codigo_idcentral || "" : "";
  inputImplantacaoClienteCodigoIdcentral.disabled = codigoIdcentralTravado;
  inputImplantacaoClienteCodigoIdcentral.title = codigoIdcentralTravado
    ? "Só administradores podem alterar o código do IdCentral." : "";
  // Mesma regra dos campos complementares: só aparece editando um cliente
  // já existente, nunca no cadastro rápido (Adicionar cliente).
  wrapImplantacaoClienteCodigoIdcentral.classList.toggle("hidden", !cliente);
  inputImplantacaoClienteNome.value = cliente ? cliente.cliente : "";
  inputImplantacaoClienteData.value = cliente ? cliente.data_entrada || "" : "";
  inputImplantacaoClienteEstagio.value = normalizarFase(cliente ? cliente.estagio : opcoes.estagio);
  await popularSelectUsuariosPorArea(inputImplantacaoClienteCsm, cliente ? cliente.csm || "" : "", queryCsDaFase(inputImplantacaoClienteEstagio.value));
  await popularSelectUsuariosPorArea(el("implantacao-cliente-implantador"), cliente ? cliente.implantador || "" : "", QUERY_IMPLANTADOR);
  btnSalvarImplantacaoCliente.textContent = cliente ? "Salvar edição" : "Adicionar";

  // Cadastro rápido (criar) só mostra o essencial; campos complementares só
  // aparecem editando um cliente já existente (Editar/Configurar Cliente).
  wrapImplantacaoClienteComplementares.classList.toggle("hidden", !cliente);
  atualizarCampoImplantado(cliente);
  inputImplantacaoClienteObjetivo.value = cliente ? cliente.objetivo || "" : "";
  inputImplantacaoClienteValor.value = cliente && cliente.valor_contrato ? cliente.valor_contrato : "";
  inputImplantacaoClienteMomento.value = cliente ? cliente.momento || "" : "";
  await popularSelectUsuariosPorArea(inputImplantacaoClienteVendedor, cliente ? cliente.vendedor || "" : "", QUERY_CONSULTOR_COMERCIAL);
  inputImplantacaoClientePersona.value = cliente ? cliente.persona || "" : "";
  inputImplantacaoClienteDecisorNome.value = cliente ? cliente.decisor_nome || "" : "";
  inputImplantacaoClienteDecisorWhatsapp.value = cliente ? cliente.decisor_whatsapp || "" : "";
  comboClienteEstado.limpar();
  comboClienteCidade.limpar();
  comboClienteCidade.input.disabled = true;
  comboClienteCidade.input.placeholder = "Escolha o estado primeiro";

  // Mostra o modal JÁ (síncrono) — Estado/Cidade carregam em seguida, em
  // segundo plano. (Migração saiu do cadastro do cliente em 2026-11-26: é
  // criada pelo "+ Adicionar migração" do Controle ou pela aba Migração da
  // Ficha.)
  overlayImplantacaoCliente.classList.remove("hidden");
  inputImplantacaoClienteNome.focus();

  if (cliente) {
    // Estado/Cidade do cliente — carrega em segundo plano, igual à checagem
    // de migração acima (o modal já está visível, isso só popula os campos).
    await carregarEstadosBrasil();
    if (cliente.estado) {
      comboClienteEstado.setValor(cliente.estado);
      await carregarMunicipiosDoEstado(cliente.estado, cliente.cidade || "");
    }
  }
}

function fecharModalImplantacaoCliente() {
  overlayImplantacaoCliente.classList.add("hidden");
  fichaConfigContexto = null;
}
el("implantacao-cliente-modal-fechar").addEventListener("click", fecharModalImplantacaoCliente);
el("btn-cancelar-implantacao-cliente").addEventListener("click", fecharModalImplantacaoCliente);
implantacaoClienteSidebarConfig.querySelectorAll(".modal-sidebar-config-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    // "Implantação" é este próprio formulário; "Migração" troca de modal via
    // o mecanismo de Configurações da Ficha. (Marcos saiu do modal — virou a
    // aba "Marcos" da Ficha.)
    if (btn.dataset.aba === "implantacao") {
      mostrarFormularioCliente();
    } else {
      mostrarConfigFichaAba(btn.dataset.aba);
    }
  });
});

// Criar cliente a partir de qualquer lista — a fase de vida já vem marcada
// de acordo com a lista (Implantação/Onboarding/Ongoing). Cliente criado em
// Onboarding/Ongoing nasce sem Implantação (tem_implantacao=false, decidido
// no backend) e fica fora dos KPIs de Implantação.
function abrirModalNovoCliente(estagio) {
  abrirModalImplantacaoCliente(null, { estagio });
}

// Depois de criar/editar pelo modal fora da Ficha: recarrega a lista da tela
// em que a pessoa está (antes era sempre a da Implantação).
async function recarregarListaClientesTelaAtual() {
  if (telaNavAtual === "clientes-crm") return carregarClientesCrm();
  if (telaNavAtual === "clientes-ongoing") return carregarClientesFase("ongoing");
  return carregarImplantacaoClientes();
}

formImplantacaoCliente.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    idcentral: inputImplantacaoClienteIdcentral.value.trim(),
    cliente: inputImplantacaoClienteNome.value.trim(),
    data_entrada: inputImplantacaoClienteData.value,
    objetivo: inputImplantacaoClienteObjetivo.value.trim(),
    valor_contrato: inputImplantacaoClienteValor.value,
    csm: inputImplantacaoClienteCsm.value.trim(),
    implantador: el("implantacao-cliente-implantador").value.trim(),
    estagio: inputImplantacaoClienteEstagio.value,
    momento: inputImplantacaoClienteMomento.value,
    vendedor: inputImplantacaoClienteVendedor.value.trim(),
    persona: inputImplantacaoClientePersona.value,
    decisor_nome: inputImplantacaoClienteDecisorNome.value.trim(),
    decisor_whatsapp: inputImplantacaoClienteDecisorWhatsapp.value.trim(),
    estado: comboClienteEstado.valor,
    cidade: comboClienteCidade.valor || comboClienteCidade.input.value.trim(),
    codigo_idcentral: inputImplantacaoClienteCodigoIdcentral.value.trim(),
  };
  if (!payload.idcentral) return alert("Informe o IdCentral do cliente.");
  // Trava o botão enquanto salva — duplo clique mandava dois POSTs e podia
  // criar o mesmo cliente duas vezes (o backend também barra, com lock).
  if (btnSalvarImplantacaoCliente.disabled) return;
  btnSalvarImplantacaoCliente.disabled = true;
  try {
    const url = implantacaoClienteEditandoId
      ? `/api/clientes/${implantacaoClienteEditandoId}`
      : "/api/clientes";
    const method = implantacaoClienteEditandoId ? "PUT" : "POST";
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);

    const clienteId = data.cliente.id;
    overlayImplantacaoCliente.classList.add("hidden");
    fichaConfigContexto = null;
    // Cadastro salvo pelo modal vence um rascunho aberto na Ficha cadastral.
    if (fichaCadastroEdicao && fichaCadastroEdicao.clienteId === clienteId) fichaCadastroEdicao = null;

    // Se veio da Ficha (editando o cliente que ela já está mostrando), volta
    // pra Ficha atualizada em vez de voltar pro Kanban — mesmo racional do
    // painel de Configurações de Migração.
    const clienteFichaAberta = fichaClienteAtual && fichaClienteAtual.implantacao
      && fichaClienteAtual.implantacao.id === implantacaoClienteEditandoId;
    if (clienteFichaAberta) {
      // Usa o idcentral recém-salvo (não o antigo em cache) — cobre o caso raro
      // de um admin trocar o IdCentral durante essa mesma edição.
      await carregarFichaCliente(data.cliente.idcentral);
    } else {
      await recarregarListaClientesTelaAtual();
    }
  } catch (err) {
    alert(`Erro ao salvar: ${String(err)}`);
  } finally {
    btnSalvarImplantacaoCliente.disabled = false;
  }
});

// --- MARCOS DA IMPLANTAÇÃO (checklist, com prazo/atrasado) ---
// "concluido" fica de fora — é o estado derivado quando os 5 abaixo estão
// marcados, calculado no backend (PUT /api/clientes/<id>/marcos).
// Ids, prazos (dias desde a entrada) e nome/dono/janela de cada marco vêm do
// backend — fonte única em marcos_implantacao.py (injetado no index.html).
// O nome/dono só é usado na tela do cliente (modal de Marcos e Ficha) — o
// Kanban/dashboard continuam com IMPLANTACAO_ETAPA_LABELS ("Marco 1 (7 dias)").
const IMPLANTACAO_MARCOS = window.IMPLANTACAO_MARCOS_REGRAS.marcos;
const IMPLANTACAO_MARCO_PRAZOS = window.IMPLANTACAO_MARCOS_REGRAS.prazos;
const IMPLANTACAO_MARCOS_INFO = window.IMPLANTACAO_MARCOS_REGRAS.info;

function nomeCompletoMarco(marco) {
  const info = IMPLANTACAO_MARCOS_INFO[marco];
  if (!info) return IMPLANTACAO_ETAPA_LABELS[marco] || marco;
  return `${marco.replace("marco-", "Marco ")} · ${info.nome}`;
}

function marcoAtrasado(dataEntrada, marco, marcosConcluidos) {
  if ((marcosConcluidos || []).includes(marco)) return false;
  const dias = diasDesdeEntrada(dataEntrada);
  return dias !== null && dias > IMPLANTACAO_MARCO_PRAZOS[marco];
}

// Checklist de cada marco = itens padrão (CHECKLIST_MARCOS_PADRAO, definido
// no backend e injetado no template) + itens extras só deste cliente. O
// marco conclui sozinho com todos os itens feitos, ou marcado manualmente.
// Tudo é editado num rascunho em memória e só vai pro servidor no "Salvar
// marcos" — dá pra passar por vários marcos na lista e salvar tudo de uma vez.
const CHECKLIST_MARCOS = window.CHECKLIST_MARCOS_PADRAO || {};
const implantacaoMarcosSubmenu = el("implantacao-marcos-submenu");
const implantacaoMarcoPainel = el("implantacao-marco-painel");
const implantacaoMarcoResumo = el("implantacao-marco-resumo");
const implantacaoMarcoItens = el("implantacao-marco-itens");
const inputImplantacaoMarcoManual = el("implantacao-marco-manual");
const wrapImplantacaoMarcoDataConclusao = el("implantacao-marco-data-conclusao-wrap");
const inputImplantacaoMarcoDataConclusao = el("implantacao-marco-data-conclusao");
const btnSalvarImplantacaoMarcos = el("btn-salvar-implantacao-marcos");
const implantacaoMarcoTitulo = el("implantacao-marco-titulo");
let marcosRascunho = null;
let marcosRascunhoAlterado = false;
let marcoAberto = null;
// Cliente (registro de Implantação da Ficha) cujos marcos estão na tela.
let marcosCliente = null;
let objetivosImplantacaoCliente = null;
let objetivosImplantacaoRascunho = [];
let objetivosImplantacaoAlterado = false;
let objetivosImplantacaoSalvando = false;
// Auto-save: qualquer alteração agenda um salvamento silencioso (debounce,
// ver marcarObjetivosImplantacaoAlterados) — não precisa mais clicar em
// "Salvar". Se uma mudança nova chega enquanto o PUT anterior ainda está no
// ar, marca pra salvar de novo assim que ele terminar (nunca perde a última
// versão, mas também nunca deixa dois PUTs correndo ao mesmo tempo).
let objetivosImplantacaoAutoSalvarTimer = null;
let objetivosImplantacaoReSalvarPendente = false;
let objetivosImplantacaoReSalvarFecharEdicaoId = null;
const objetivosImplantacaoEmEdicao = new Set();
// Objetivos com o painel de impedimentos expandido na tela (sobrevive ao
// re-render do cartão, ex. ao marcar sub-atividade) — cache local por
// objetivo.id das listas já carregadas da API, pra não refazer a requisição
// a cada re-render enquanto o painel estiver aberto.
const objetivosImpedimentosAbertos = new Set();
const objetivosImpedimentosCache = new Map();
const RESPONSABILIDADE_ROTULOS = { cliente: "Cliente", systemsat: "Systemsat", terceiro: "Terceiro" };
let objetivosTemplatesCache = null;
// Ponte para Configurações → Templates (React): depois de mudar um template,
// a Ficha busca a lista de novo.
function limparCacheObjetivosTemplates() { objetivosTemplatesCache = null; }
let objetivosTemplatesRequisicao = null;
const overlayAdicionarObjetivo = el("overlay-objetivo-adicionar");
const gridTemplatesAdicionarObjetivo = el("objetivo-adicionar-grid-templates");
const estadoTemplatesAdicionarObjetivo = el("objetivo-adicionar-templates-estado");
const botaoAplicarTemplatesAdicionarObjetivo = el("objetivo-adicionar-aplicar-templates");
const formularioObjetivoPersonalizado = el("objetivo-adicionar-painel-zero");
const inputNomeObjetivoPersonalizado = el("objetivo-adicionar-zero-titulo");
const inputPrazoObjetivoPersonalizado = el("objetivo-adicionar-zero-prazo");
const previsaoObjetivoPersonalizado = el("objetivo-adicionar-zero-previsao");
let objetivosAdicionarTemplatesSelecionados = new Set();
let objetivoAdicionarElementoOrigem = null;

function iniciarRascunhoObjetivosImplantacao(cliente) {
  if (!cliente) return;
  objetivosImplantacaoCliente = cliente;
  const detalhados = cliente.objetivos_implantacao_detalhados;
  objetivosImplantacaoRascunho = Array.isArray(detalhados)
    ? detalhados.map((item) => ({
      ...item,
      itens: (item.itens || []).map((subatividade) => ({ ...subatividade })),
    }))
    : (cliente.objetivos_implantacao || []).map((item, ordem) => ({
      id: item.id || novoIdItemMarco(),
      nome: item.texto || "",
      ordem,
      feito: item.feito === true,
      origem_template_id: null,
      itens: [],
    }));
  objetivosImplantacaoEmEdicao.clear();
  objetivosImplantacaoAlterado = false;
}

function confirmarDescartarObjetivosImplantacao() {
  if (objetivosImplantacaoSalvando) {
    alert("Aguarde o salvamento dos objetivos de Implantação terminar.");
    return false;
  }
  if (!objetivosImplantacaoAlterado) return true;
  if (!confirm("Há alterações nos objetivos de Implantação que ainda não foram salvas. Descartar?")) return false;
  iniciarRascunhoObjetivosImplantacao(fichaClienteAtual?.implantacao);
  return true;
}

function iniciarRascunhoMarcos(cliente) {
  marcosRascunhoAlterado = false;
  marcoAberto = null;
  marcosCliente = cliente;
  if (!cliente) { marcosRascunho = null; return; }
  // Cliente de antes do checklist não tem marcos_concluidos_manual — o
  // progresso antigo (checkbox direto no marco, ou só a etapa da lista
  // suspensa mais antiga ainda) vira conclusão manual, senão salvar
  // "voltaria" o cliente pro Marco 1. Mesma regra do backend.
  let manual = cliente.marcos_concluidos_manual;
  if (!Array.isArray(manual)) {
    manual = cliente.marcos_concluidos || [];
    if (manual.length === 0 && cliente.etapa) {
      const idxEtapa = IMPLANTACAO_MARCOS.indexOf(cliente.etapa);
      manual = idxEtapa > -1 ? IMPLANTACAO_MARCOS.slice(0, idxEtapa)
        : (cliente.etapa === "concluido" ? IMPLANTACAO_MARCOS.slice() : []);
    }
  }
  const extras = {};
  IMPLANTACAO_MARCOS.forEach((m) => {
    extras[m] = ((cliente.marcos_itens_extras || {})[m] || []).map((i) => ({ ...i }));
  });
  marcosRascunho = {
    feitos: new Set(cliente.marcos_itens_feitos || []),
    extras,
    datas: { ...(cliente.marcos_itens_datas || {}) },
    concluidosEm: { ...(cliente.marcos_concluidos_em || {}) },
    manual: new Set(manual),
  };
  // Marco salvo como concluído que não fecharia mais pelo checklist atual
  // (a lista padrão mudou depois) vira conclusão manual — senão o próximo
  // "Salvar marcos" reabriria marcos que o cliente já tinha cumprido.
  const concluidosAgora = marcosConcluidosNoRascunho();
  (cliente.marcos_concluidos || []).forEach((m) => {
    if (IMPLANTACAO_MARCOS.includes(m) && !concluidosAgora.includes(m)) marcosRascunho.manual.add(m);
  });
}

function novoIdItemMarco() {
  return `x-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// Padrão + extras do cliente (a lista "Checklist do marco" do painel).
function itensChecklistDoMarco(marco) {
  const padrao = (CHECKLIST_MARCOS[marco] || []).map((i) => ({ ...i, extra: false }));
  const extras = (marcosRascunho.extras[marco] || []).map((i) => ({ ...i, extra: true }));
  return padrao.concat(extras);
}

function progressoMarco(marco) {
  const itens = itensChecklistDoMarco(marco);
  return { feitos: itens.filter((i) => marcosRascunho.feitos.has(i.id)).length, total: itens.length };
}

function marcosConcluidosNoRascunho() {
  return IMPLANTACAO_MARCOS.filter((marco) => {
    const { feitos, total } = progressoMarco(marco);
    return marcosRascunho.manual.has(marco) || (total > 0 && feitos === total);
  });
}

function dataPrazoMarco(dataEntrada, marco) {
  const [ano, mes, dia] = String(dataEntrada || "").split("-").map(Number);
  if (!ano || !mes || !dia) return null;
  return new Date(ano, mes - 1, dia + IMPLANTACAO_MARCO_PRAZOS[marco]).toLocaleDateString("pt-BR");
}

// Chamado antes de sair da aba Marcos da Ficha (trocar de aba, Voltar) — o
// rascunho dos marcos só existe em memória.
function confirmarDescartarMarcos() {
  if (!marcosRascunhoAlterado) return true;
  if (!confirm("Há alterações nos marcos que ainda não foram salvas. Descartar?")) return false;
  iniciarRascunhoMarcos(marcosCliente);
  return true;
}

function mostrarFormularioCliente() {
  formImplantacaoCliente.classList.remove("hidden");
  implantacaoClienteSidebarConfig.querySelector('[data-aba="implantacao"]').classList.toggle("ativo", !!implantacaoClienteEmEdicao);
  implantacaoClienteModalTitulo.textContent = implantacaoClienteEmEdicao ? "Editar cliente" : "Adicionar cliente";
}

// Aba "Marcos" da Ficha: lista dos 5 marcos à esquerda + checklist do marco
// escolhido à direita. Os dois blocos são nós fixos do template (movidos pra
// cá a cada render da aba), então os listeners ligados no carregamento valem.
function construirFichaMarcos(implantacao, migracao) {
  const wrap = document.createElement("div");
  if (!implantacao) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Esse cliente não tem registro em Implantação.";
    wrap.appendChild(p);
    return wrap;
  }
  // Recarregar a Ficha depois de salvar volta pro mesmo marco que estava aberto.
  const manterMarco = marcosCliente && marcosCliente.id === implantacao.id ? marcoAberto : null;
  iniciarRascunhoMarcos(implantacao);

  const layout = document.createElement("div");
  layout.className = "ficha-marcos-layout";
  const painel = document.createElement("div");
  painel.className = "ficha-painel";
  painel.appendChild(implantacaoMarcoPainel);
  layout.appendChild(implantacaoMarcosSubmenu);
  layout.appendChild(painel);
  wrap.appendChild(layout);

  const etapa = IMPLANTACAO_MARCOS.includes(implantacao.etapa) ? implantacao.etapa : IMPLANTACAO_MARCOS[IMPLANTACAO_MARCOS.length - 1];
  mostrarPainelMarco(manterMarco || etapa);
  return wrap;
}

function mostrarPainelMarco(marco) {
  if (!marcosRascunho) return;
  marcoAberto = marco;
  marcoAdicionando = null;
  renderizarPainelMarco();
}

// Quanto falta pro prazo do marco (ou há quanto está atrasado), contando da
// data de entrada — marco concluído não mostra prazo.
function textoPrazoMarco(dataEntrada, marco, concluidos) {
  if (concluidos.includes(marco)) return null;
  const dias = diasDesdeEntrada(dataEntrada);
  if (dias === null) return null;
  const diff = IMPLANTACAO_MARCO_PRAZOS[marco] - dias;
  const plural = (n) => `${n} dia${n === 1 ? "" : "s"}`;
  if (diff < 0) return { texto: `Atrasado há ${plural(-diff)}`, classe: "atrasado" };
  if (diff === 0) return { texto: "Vence hoje", classe: "atrasado" };
  return { texto: `Faltam ${plural(diff)}`, classe: diff <= 3 ? "perto" : "" };
}

function renderizarSubmenuMarcos() {
  const cliente = marcosCliente;
  const concluidos = marcosConcluidosNoRascunho();
  implantacaoMarcosSubmenu.innerHTML = "";
  IMPLANTACAO_MARCOS.forEach((marco) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "modal-sidebar-subitem";
    btn.classList.toggle("ativo", marco === marcoAberto);

    const nome = document.createElement("span");
    nome.className = "subitem-nome";
    nome.textContent = marco.replace("marco-", "Marco ");
    const info = IMPLANTACAO_MARCOS_INFO[marco];
    if (info) {
      const sub = document.createElement("small");
      sub.textContent = info.nome;
      nome.appendChild(sub);
    }
    // Cliente cancelado: marco não tem mais prazo (nem atraso, nem "Faltam").
    const prazo = clienteCancelado(cliente) ? null : textoPrazoMarco(cliente.data_entrada, marco, concluidos);
    if (prazo) {
      const linhaPrazo = document.createElement("small");
      linhaPrazo.className = `subitem-prazo ${prazo.classe}`;
      linhaPrazo.textContent = prazo.texto;
      nome.appendChild(linhaPrazo);
    }
    // Data de conclusão (só existe pra marcos concluídos depois que ela
    // passou a ser gravada) + quantos dias após a entrada.
    // Salvo como concluído mas sem data = concluído antes da data começar a
    // ser gravada (ou ainda não salvo, no rascunho).
    const salvoConcluido = (cliente.marcos_concluidos || []).includes(marco);
    if (concluidos.includes(marco)) {
      const dataConclusao = marcosRascunho.concluidosEm[marco];
      const linhaData = document.createElement("small");
      linhaData.className = "subitem-prazo concluido-em";
      if (dataConclusao) {
        const diasAposEntrada = diasEntre(cliente.data_entrada, dataConclusao);
        linhaData.textContent = `Concluído em ${formatarDataBRSimples(dataConclusao)}`
          + (diasAposEntrada !== null ? ` (dia ${diasAposEntrada})` : "");
      } else {
        linhaData.classList.add("sem-data");
        linhaData.textContent = salvoConcluido ? "Concluído · sem data registrada" : "Concluído · salve para registrar a data";
      }
      nome.appendChild(linhaData);
    }
    const status = document.createElement("span");
    status.className = "subitem-status";
    const { feitos, total } = progressoMarco(marco);
    if (concluidos.includes(marco)) {
      status.textContent = "✓";
      status.classList.add("concluido");
    } else {
      status.textContent = `${feitos}/${total}`;
      if (!clienteCancelado(cliente) && marcoAtrasado(cliente.data_entrada, marco, concluidos)) {
        status.classList.add("atrasado");
        btn.title = "Atrasado";
      }
    }
    btn.appendChild(nome);
    btn.appendChild(status);
    btn.addEventListener("click", () => mostrarPainelMarco(marco));
    implantacaoMarcosSubmenu.appendChild(btn);
  });
}

// Linha de checklist (checkbox + texto); com onRemover, ganha o "×" — o
// callback só tira o item da lista dele, o resto (feitos/rascunho/render) é aqui.
function criarLinhaItemMarco(item, onRemover) {
  const linha = document.createElement("div");
  linha.className = "marco-linha";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = marcosRascunho.feitos.has(item.id);
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) {
      marcosRascunho.feitos.add(item.id);
      if (!marcosRascunho.datas[item.id]) marcosRascunho.datas[item.id] = new Date().toISOString().slice(0, 10);
    } else {
      marcosRascunho.feitos.delete(item.id);
      delete marcosRascunho.datas[item.id];
    }
    marcosRascunhoAlterado = true;
    renderizarPainelMarco();
  });

  const nome = document.createElement("span");
  nome.textContent = item.texto;
  if (checkbox.checked) linha.classList.add("feito");

  linha.appendChild(checkbox);
  linha.appendChild(nome);

  // Clicar em qualquer ponto da linha alterna o checkbox, como um <label>
  // normal faria — só que aqui não dá pra usar <label> de verdade: com o
  // campo de data também dentro da linha, o navegador tentaria alternar o
  // checkbox de novo ao clicar nele. Por isso o toggle é manual, pulando
  // cliques que já caem num input/button próprio.
  linha.addEventListener("click", (e) => {
    if (e.target.closest("input, button")) return;
    checkbox.click();
  });

  if (checkbox.checked) {
    const dataInput = document.createElement("input");
    dataInput.type = "date";
    dataInput.className = "marco-item-data";
    dataInput.title = "Data de finalização deste item";
    dataInput.value = marcosRascunho.datas[item.id] || "";
    dataInput.addEventListener("change", () => {
      marcosRascunho.datas[item.id] = dataInput.value;
      marcosRascunhoAlterado = true;
    });
    linha.appendChild(dataInput);
  }

  if (onRemover) {
    const btnRemover = document.createElement("button");
    btnRemover.type = "button";
    btnRemover.className = "btn-remover-item-marco";
    btnRemover.textContent = "×";
    btnRemover.title = "Remover item";
    btnRemover.addEventListener("click", (e) => {
      e.preventDefault();
      onRemover();
      marcosRascunho.feitos.delete(item.id);
      delete marcosRascunho.datas[item.id];
      marcosRascunhoAlterado = true;
      renderizarPainelMarco();
    });
    linha.appendChild(btnRemover);
  }
  return linha;
}

// "+ Adicionar ..." que vira um campo só quando clicado — deixa o painel
// limpo. Qual campo está aberto fica em marcoAdicionando (sobrevive aos
// re-renders do painel, ex.: marcar um checkbox com o campo aberto). Enter
// adiciona e mantém o campo aberto pra digitar o próximo; Esc/Cancelar fecha.
// onAdicionar pode devolver a chave de outro campo pra abrir em seguida.
let marcoAdicionando = null;
let marcoAdicionandoTexto = "";

function abrirAdicionarInline(chave) {
  marcoAdicionando = chave;
  marcoAdicionandoTexto = "";
  renderizarPainelMarco();
  const input = implantacaoMarcoItens.querySelector(`input[data-adicionar="${chave}"]`);
  if (input) input.focus();
}

function criarAdicionarInline(chave, rotulo, placeholder, maxLength, onAdicionar) {
  const wrap = document.createElement("div");
  wrap.className = "marco-adicionar";

  if (marcoAdicionando !== chave) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-add-inline btn-sm";
    btn.textContent = `+ ${rotulo}`;
    btn.addEventListener("click", () => abrirAdicionarInline(chave));
    wrap.appendChild(btn);
    return wrap;
  }

  const form = document.createElement("form");
  form.className = "marco-extra-form";
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = maxLength;
  input.placeholder = placeholder;
  input.dataset.adicionar = chave;
  input.value = marcoAdicionandoTexto;
  input.addEventListener("input", () => { marcoAdicionandoTexto = input.value; });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      marcoAdicionando = null;
      renderizarPainelMarco();
    }
  });
  const btnOk = document.createElement("button");
  btnOk.type = "submit";
  btnOk.className = "btn-secondary";
  btnOk.textContent = "Adicionar";
  const btnCancelar = document.createElement("button");
  btnCancelar.type = "button";
  btnCancelar.className = "btn-remover-item-marco";
  btnCancelar.textContent = "×";
  btnCancelar.title = "Cancelar";
  btnCancelar.addEventListener("click", () => {
    marcoAdicionando = null;
    renderizarPainelMarco();
  });
  form.appendChild(input);
  form.appendChild(btnOk);
  form.appendChild(btnCancelar);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = input.value.trim();
    if (!texto) return;
    const proxima = onAdicionar(texto);
    marcosRascunhoAlterado = true;
    abrirAdicionarInline(proxima || chave);
  });
  wrap.appendChild(form);
  return wrap;
}

function renderizarPainelMarco() {
  const marco = marcoAberto;
  const cliente = marcosCliente;
  implantacaoMarcoTitulo.textContent = nomeCompletoMarco(marco);

  const { feitos, total } = progressoMarco(marco);
  const concluidos = marcosConcluidosNoRascunho();
  const info = IMPLANTACAO_MARCOS_INFO[marco];
  const partes = [];
  if (info) partes.push(`${info.dono} · dias ${info.inicio}–${IMPLANTACAO_MARCO_PRAZOS[marco]}`);
  partes.push(`${feitos} de ${total} ite${total === 1 ? "m feito" : "ns feitos"}`);
  const prazo = clienteCancelado(cliente) ? null : dataPrazoMarco(cliente.data_entrada, marco);
  if (prazo) partes.push(`prazo: ${prazo}`);
  implantacaoMarcoResumo.className = "marco-resumo";
  if (concluidos.includes(marco)) {
    partes.push("Concluído");
    implantacaoMarcoResumo.classList.add("concluido");
  } else if (!clienteCancelado(cliente) && marcoAtrasado(cliente.data_entrada, marco, concluidos)) {
    partes.push("Atrasado");
    implantacaoMarcoResumo.classList.add("atrasado");
  }
  implantacaoMarcoResumo.textContent = partes.join(" · ");

  wrapImplantacaoMarcoDataConclusao.classList.toggle("hidden", !concluidos.includes(marco));
  if (concluidos.includes(marco)) {
    inputImplantacaoMarcoDataConclusao.value = marcosRascunho.concluidosEm[marco] || "";
  }

  implantacaoMarcoItens.innerHTML = "";
  const itens = itensChecklistDoMarco(marco);
  if (itens.length === 0) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum item neste marco.";
    implantacaoMarcoItens.appendChild(vazio);
  }
  itens.forEach((item) => {
    const linha = criarLinhaItemMarco(item, item.extra ? () => {
      marcosRascunho.extras[marco] = marcosRascunho.extras[marco].filter((i) => i.id !== item.id);
    } : null);
    if (item.extra) {
      const tag = document.createElement("span");
      tag.className = "tag-resumo tag-persona";
      tag.textContent = "Só deste cliente";
      linha.insertBefore(tag, linha.querySelector(".btn-remover-item-marco"));
    }
    implantacaoMarcoItens.appendChild(linha);
  });
  implantacaoMarcoItens.appendChild(criarAdicionarInline("extra", "Adicionar item só para este cliente",
    "Descreva o item...", 200, (texto) => {
      marcosRascunho.extras[marco].push({ id: novoIdItemMarco(), texto });
    }));

  inputImplantacaoMarcoManual.checked = marcosRascunho.manual.has(marco);
  renderizarSubmenuMarcos();
}

inputImplantacaoMarcoManual.addEventListener("change", () => {
  if (!marcoAberto) return;
  if (inputImplantacaoMarcoManual.checked) marcosRascunho.manual.add(marcoAberto);
  else marcosRascunho.manual.delete(marcoAberto);
  marcosRascunhoAlterado = true;
  renderizarPainelMarco();
});

inputImplantacaoMarcoDataConclusao.addEventListener("change", () => {
  if (!marcoAberto) return;
  marcosRascunho.concluidosEm[marcoAberto] = inputImplantacaoMarcoDataConclusao.value;
  marcosRascunhoAlterado = true;
  renderizarSubmenuMarcos();
});


btnSalvarImplantacaoMarcos.addEventListener("click", async () => {
  const cliente = marcosCliente;
  if (!cliente || !marcosRascunho) return;
  btnSalvarImplantacaoMarcos.disabled = true;
  try {
    const r = await fetch(`/api/clientes/${cliente.id}/marcos`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itens_feitos: Array.from(marcosRascunho.feitos),
        itens_extras: marcosRascunho.extras,
        itens_datas_manual: marcosRascunho.datas,
        concluidos_manual: Array.from(marcosRascunho.manual),
        concluidos_em_manual: marcosRascunho.concluidosEm,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);

    invalidarCacheFichaTimeline(cliente.id);
    // Rascunho salvo — sem isso o recarregar da Ficha abaixo pediria pra
    // "descartar alterações".
    marcosRascunhoAlterado = false;

    // Recarrega a Ficha (cabeçalho, alertas, etapa) e volta pra aba Marcos,
    // no mesmo marco que estava aberto (construirFichaMarcos mantém).
    await carregarFichaCliente(cliente.idcentral, "marcos");
  } catch (err) {
    alert(`Erro ao salvar: ${String(err)}`);
  } finally {
    btnSalvarImplantacaoMarcos.disabled = false;
  }
});

// --- IMPORTAÇÃO DE CLIENTES POR PLANILHA (Implantação) ---
// Fluxo em 2 passos: sobe o arquivo -> prévia linha a linha (com erro
// destacado, sem gravar nada ainda) -> confirmar grava no Firestore.
const overlayImportarClientes = el("overlay-importar-clientes");
const inputImportarClientesArquivo = el("importar-clientes-arquivo");
const importarClientesPrevia = el("importar-clientes-prevista");
const btnImportarClientesConfirmar = el("btn-importar-clientes-confirmar");
let importarClientesFileId = null;

function abrirModalImportarClientes() {
  inputImportarClientesArquivo.value = "";
  importarClientesPrevia.innerHTML = "";
  importarClientesFileId = null;
  btnImportarClientesConfirmar.classList.add("hidden");
  btnImportarClientesConfirmar.disabled = false;
  overlayImportarClientes.classList.remove("hidden");
}

el("importar-clientes-modal-fechar").addEventListener("click", () => {
  overlayImportarClientes.classList.add("hidden");
});

function renderPreviaImportarClientes(data) {
  importarClientesPrevia.innerHTML = "";

  const resumo = document.createElement("p");
  resumo.className = "placeholder";
  resumo.textContent = `${data.prontos} de ${data.total} linha(s) prontas para importar.`;
  importarClientesPrevia.appendChild(resumo);

  const table = document.createElement("table");
  table.className = "tabela-saida";
  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  ["Linha", "IdCentral", "Cliente", "Etapa", "Status"].forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  data.linhas.forEach((l) => {
    const dados = l.dados || {};
    const etapaLabel = dados.etapa ? (IMPLANTACAO_ETAPA_LABELS[dados.etapa] || dados.etapa) : "-";
    const tr = document.createElement("tr");
    [l.linha, dados.idcentral || "-", dados.cliente || "-", etapaLabel].forEach((v) => {
      const td = document.createElement("td");
      td.textContent = v;
      tr.appendChild(td);
    });
    const tdStatus = document.createElement("td");
    tdStatus.textContent = l.erro ? `Erro: ${l.erro}` : "Pronto";
    if (l.erro) tdStatus.style.color = "#b91c1c";
    tr.appendChild(tdStatus);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  importarClientesPrevia.appendChild(table);

  btnImportarClientesConfirmar.textContent = `Importar ${data.prontos} cliente(s)`;
  btnImportarClientesConfirmar.classList.toggle("hidden", data.prontos === 0);
}

inputImportarClientesArquivo.addEventListener("change", async () => {
  const file = inputImportarClientesArquivo.files[0];
  if (!file) return;
  importarClientesPrevia.innerHTML = '<p class="placeholder">Lendo planilha...</p>';
  btnImportarClientesConfirmar.classList.add("hidden");
  importarClientesFileId = null;

  const formData = new FormData();
  formData.append("arquivo", file);
  try {
    const r = await fetch("/api/clientes/importar/preview", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      importarClientesPrevia.innerHTML = "";
      return alert(data.error || "Falha ao ler planilha.");
    }
    importarClientesFileId = data.file_id;
    renderPreviaImportarClientes(data);
  } catch (err) {
    importarClientesPrevia.innerHTML = "";
    alert(String(err));
  }
});

btnImportarClientesConfirmar.addEventListener("click", async () => {
  if (!importarClientesFileId) return;
  btnImportarClientesConfirmar.disabled = true;
  btnImportarClientesConfirmar.textContent = "Importando...";
  try {
    const r = await fetch("/api/clientes/importar/confirmar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: importarClientesFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao importar.");

    const resumoFinal = document.createElement("div");
    resumoFinal.className = "resumo-final";
    resumoFinal.textContent = `Concluído! ${data.sucessos} cliente(s) importado(s)`
      + (data.erros.length ? `, ${data.erros.length} com erro.` : ".");
    importarClientesPrevia.appendChild(resumoFinal);
    btnImportarClientesConfirmar.classList.add("hidden");
    importarClientesFileId = null;

    await carregarImplantacaoClientes();
  } catch (err) {
    alert(String(err));
    btnImportarClientesConfirmar.disabled = false;
    btnImportarClientesConfirmar.textContent = "Importar";
  }
});

// --- LINHA DO TEMPO DO CLIENTE EM IMPLANTAÇÃO ---
// 4 setores fixos, cada um com cards de acontecimento (título/descrição/data/responsável)
// ordenados cronologicamente. A ordem aqui precisa bater com IMPLANTACAO_SETORES no app.py.
const IMPLANTACAO_SETORES = ["Implantação", "CS", "Migração", "Suporte", "Comercial", "Treinamento", "Financeiro", "NPS"];

// Tag opcional do acontecimento (cores do "Acompanhamento de cliente" do
// kanban_dashboard_dev — replicado aqui pra manter o mesmo formato visual na
// Timeline da Ficha). A ordem aqui precisa bater com EVENTO_TAGS no app.py
// — exceto "Suporte", ver nota abaixo.
// "Suporte"/"NPS" não são selecionáveis no formulário de acontecimento
// manual (ver template ficha-chat-evento-tag, lista fixa própria) — só
// existem aqui pra dar cor/legenda ao vínculo automático setor->tag dos
// eventos sintéticos (chamados do ssxdesk/avaliações da Wootric — ver
// construirEventosSinteticosChamados/construirEventosSinteticosWootric). Por
// isso NÃO precisam entrar também no EVENTO_TAGS de app.py (que só valida
// tag de evento manual).
const EVENTO_TAGS = [
  ["Operação", "#2563EB"],
  // Verde-limão desde 2026-12-14 (tudo de Migração na Timeline).
  ["Migração", "#84CC16"],
  ["Fricção", "#EAB308"],
  ["Sugestão de desenvolvimento", "#D1D5DB"],
  ["Travamento", "#FCA5A5"],
  ["Problema", "#991B1B"],
  ["Comercial", "#1D4ED8"],
  ["Treinamento", "#0D9488"],
  ["Financeiro", "#B45309"],
  ["Contato ativo", "#0EA5E9"],
  ["Contato passivo", "#7DD3FC"],
  ["Risco de cancelamento", "#DC2626"],
  ["Novo projeto", "#8B5CF6"],
  ["Suporte", "#6D28D9"],
  ["NPS", "#DB2777"],
  // 2026-12-08: acontecimentos do kanban de App Personalizado (rosa choque).
  ["App Personalizado", "#FF1493"],
];
const EVENTO_TAG_COR = Object.fromEntries(EVENTO_TAGS);
const EVENTO_TAG_COR_PADRAO = "#94A3B8"; // acontecimento sem tag

// Tags que existem só pra dar cor ao vínculo automático setor<->tag
// (ver IMPLANTACAO_SETOR_COR/construirEventosSinteticosChamados) — já
// aparecem no filtro de Setor da Timeline, então repetir como Tag na
// legenda/filtro de Tags é redundante. Continuam valendo pra tudo o resto
// (cor, EVENTO_TAG_COR, seleção manual no formulário de acontecimento) —
// só ficam de fora da legenda e do filtro de Tags especificamente.
const EVENTO_TAGS_OCULTAS_DO_FILTRO = new Set(["Suporte", "Comercial", "Treinamento", "Financeiro", "NPS"]);
const EVENTO_TAGS_FILTRAVEIS = EVENTO_TAGS.filter(([nome]) => !EVENTO_TAGS_OCULTAS_DO_FILTRO.has(nome));

// Cor de apoio pro acontecimento sem Tag (chat da aba Detalhado) — mesma
// paleta por setor já usada em .timeline-setor[data-setor=...], só que como
// valor de JS pra virar border-left da mensagem. Todo setor que tem uma tag
// homônima reusa a MESMA cor dela (EVENTO_TAG_COR) de propósito — é o
// "vínculo automático" setor<->tag: os dois sempre aparecem com a cor igual,
// nunca dessincronizam porque não tem 2 definições de cor pra manter juntas.
const IMPLANTACAO_SETOR_COR = {
  "Implantação": "var(--amarelo-escuro)",
  "CS": "var(--violeta)",
  "Migração": EVENTO_TAG_COR["Migração"],
  "Suporte": EVENTO_TAG_COR["Suporte"],
  "Comercial": EVENTO_TAG_COR["Comercial"],
  "Treinamento": EVENTO_TAG_COR["Treinamento"],
  "Financeiro": EVENTO_TAG_COR["Financeiro"],
  "NPS": EVENTO_TAG_COR["NPS"],
};

// Versão "pastel" das Tags (fundo claro + texto na própria cor) só pro chip
// dentro da mensagem do chat — a cor sólida das Tags (EVENTO_TAG_COR) continua
// cheia na Timeline (bolinhas/legenda), mas ali vira peso demais lado a lado
// com o texto da mensagem.
const EVENTO_TAG_CHIP = {
  "Operação": { bg: "#DBEAFE", fg: "#1D4ED8" },
  "Migração": { bg: "#ECFCCB", fg: "#4D7C0F" },
  "Fricção": { bg: "#FEF9C3", fg: "#A16207" },
  "Sugestão de desenvolvimento": { bg: "#F3F4F6", fg: "#4B5563" },
  "Travamento": { bg: "#FEE2E2", fg: "#B91C1C" },
  "Problema": { bg: "#FEE2E2", fg: "#7F1D1D" },
  "Comercial": { bg: "#DBEAFE", fg: "#1D4ED8" },
  "Treinamento": { bg: "#CCFBF1", fg: "#0F766E" },
  "Financeiro": { bg: "#FEF3C7", fg: "#92400E" },
  "Contato ativo": { bg: "#E0F2FE", fg: "#0369A1" },
  "Contato passivo": { bg: "#F0F9FF", fg: "#0C4A6E" },
  "Risco de cancelamento": { bg: "#FEE2E2", fg: "#991B1B" },
  "Novo projeto": { bg: "#EDE9FE", fg: "#5B21B6" },
  "Suporte": { bg: "#EDE9FE", fg: "#6D28D9" },
  "NPS": { bg: "#FCE7F3", fg: "#BE185D" },
  "App Personalizado": { bg: "#FFE4F2", fg: "#C2006D" },
};

const overlayImplantacaoTimeline = el("overlay-implantacao-timeline");
const implantacaoTimelineTitulo = el("implantacao-timeline-titulo");
const implantacaoTimelineSetores = el("implantacao-timeline-setores");

let implantacaoTimelineClienteAtual = null;
let implantacaoTimelineEventosCache = [];

async function abrirTimelineImplantacao(cliente) {
  implantacaoTimelineClienteAtual = cliente;
  implantacaoTimelineTitulo.textContent = `Linha do tempo — ${cliente.cliente}`;
  implantacaoTimelineSetores.innerHTML = '<p class="placeholder">Carregando...</p>';
  overlayImplantacaoTimeline.classList.remove("hidden");
  await carregarImplantacaoEventos();
}

function mostrarErroEmNode(node, msg) {
  node.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  node.appendChild(p);
}

async function carregarImplantacaoEventos() {
  if (!implantacaoTimelineClienteAtual) return;
  try {
    const r = await fetch(`/api/clientes/${implantacaoTimelineClienteAtual.id}/eventos`);
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroEmNode(implantacaoTimelineSetores, data.error || "Falha ao carregar.");
    implantacaoTimelineEventosCache = data.eventos || [];
    renderTimelineSetores();
  } catch (err) {
    mostrarErroEmNode(implantacaoTimelineSetores, String(err));
  }
}

function construirCardEvento(ev) {
  const card = document.createElement("div");
  card.className = "timeline-card";

  const acoes = document.createElement("div");
  acoes.className = "timeline-card-acoes";
  const btnEditar = document.createElement("button");
  btnEditar.className = "btn-engrenagem";
  btnEditar.classList.add("btn-engrenagem-icone");
  btnEditar.title = "Editar";
  aplicarIconeEngrenagem(btnEditar);
  btnEditar.addEventListener("click", () => abrirModalImplantacaoEvento(ev.setor, ev));
  const btnExcluir = document.createElement("button");
  btnExcluir.className = "btn-engrenagem btn-excluir";
  btnExcluir.textContent = "🗑";
  btnExcluir.title = "Excluir";
  btnExcluir.addEventListener("click", async () => {
    // Acontecimento que veio de uma nota: a nota volta a aparecer (avisa antes).
    const aviso = ev.nota_id ? "\n\nEle veio de uma nota: a nota volta a aparecer nas Anotações e no Detalhado." : "";
    if (!confirm(`Excluir "${ev.titulo}"?${aviso}`)) return;
    try {
      const r = await fetch(`/api/clientes/${implantacaoTimelineClienteAtual.id}/eventos/${ev.id}`, { method: "DELETE" });
      const data = await parseJsonResponse(r);
      if (!data.ok) return alert(data.error || "Falha ao excluir.");
      if (typeof fichaRegistrosMudaram === "function") {
        fichaRegistrosMudaram(implantacaoTimelineClienteAtual.id, { recarregarNotas: true });
      }
      await carregarImplantacaoEventos();
      await carregarImplantacaoClientes();
    } catch (err) {
      alert(String(err));
    }
  });
  acoes.appendChild(btnEditar);
  acoes.appendChild(btnExcluir);
  card.appendChild(acoes);

  const titulo = document.createElement("div");
  titulo.className = "timeline-card-titulo";
  titulo.textContent = ev.titulo;
  card.appendChild(titulo);

  const data = document.createElement("div");
  data.className = "timeline-card-data";
  data.textContent = formatarDataBRSimples(ev.data) || "Sem data";
  card.appendChild(data);

  if (ev.tag) {
    const tag = document.createElement("span");
    tag.className = "timeline-card-tag";
    tag.style.backgroundColor = EVENTO_TAG_COR[ev.tag] || EVENTO_TAG_COR_PADRAO;
    tag.textContent = ev.tag;
    card.appendChild(tag);
  }

  if (ev.descricao) {
    const desc = document.createElement("div");
    desc.className = "timeline-card-descricao";
    desc.textContent = ev.descricao;
    card.appendChild(desc);
  }

  if (ev.responsavel) {
    const resp = document.createElement("div");
    resp.className = "timeline-card-responsavel";
    resp.textContent = `Responsável: ${ev.responsavel}`;
    card.appendChild(resp);
  }

  return card;
}

function renderTimelineSetores() {
  implantacaoTimelineSetores.innerHTML = "";
  IMPLANTACAO_SETORES.forEach((setor) => {
    const linha = document.createElement("div");
    linha.className = "timeline-setor";
    linha.dataset.setor = setor;

    const cabecalho = document.createElement("div");
    cabecalho.className = "timeline-setor-cabecalho";
    const nome = document.createElement("span");
    nome.className = "timeline-setor-nome";
    nome.textContent = setor;
    const btnAdd = document.createElement("button");
    btnAdd.className = "btn-secondary";
    btnAdd.textContent = "+";
    btnAdd.title = `Adicionar acontecimento em ${setor}`;
    btnAdd.addEventListener("click", () => abrirModalImplantacaoEvento(setor, null));
    cabecalho.appendChild(nome);
    cabecalho.appendChild(btnAdd);
    linha.appendChild(cabecalho);

    const cardsDoSetor = implantacaoTimelineEventosCache
      .filter((ev) => ev.setor === setor)
      .slice()
      .sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));

    if (cardsDoSetor.length === 0) {
      const vazio = document.createElement("p");
      vazio.className = "timeline-setor-vazio";
      vazio.textContent = "Nenhum acontecimento registrado.";
      linha.appendChild(vazio);
    } else {
      const cardsWrap = document.createElement("div");
      cardsWrap.className = "timeline-setor-cards";
      cardsDoSetor.forEach((ev) => cardsWrap.appendChild(construirCardEvento(ev)));
      linha.appendChild(cardsWrap);
    }

    implantacaoTimelineSetores.appendChild(linha);
  });
}

// Todos os pontos de "registrar acontecimento" usam o mesmo modal
// "Novo acontecimento" do Histórico Detalhado (abrirModalFichaChatEvento) —
// um só padrão de formulário. Aqui só pré-seleciona o setor e recarrega a
// Linha do tempo/lista de implantação depois de salvar.
function abrirModalImplantacaoEvento(setor, evento) {
  const cliente = implantacaoTimelineClienteAtual;
  if (!cliente) return;
  abrirModalFichaChatEvento(cliente, evento, {
    setor,
    aoSalvar: async () => {
      if (!overlayImplantacaoTimeline.classList.contains("hidden")) await carregarImplantacaoEventos();
      await carregarImplantacaoClientes();
    },
  });
}

el("btn-add-implantacao-evento").addEventListener("click", () => abrirModalImplantacaoEvento("Implantação", null));

el("implantacao-timeline-fechar").addEventListener("click", () => overlayImplantacaoTimeline.classList.add("hidden"));

// --- ONBOARDING / ONGOING: lista de clientes por fase de vida ---
// Por enquanto cada time (Onboarding, Ongoing) só tem a lista dos clientes
// naquela fase — mesmo formato da CRM > Clientes. O controle próprio de cada
// time (equivalente ao Controle de Implantação) vem depois; a tela já existe
// pra começar a mover clientes pra fase certa (campo "Fase de vida" do
// cadastro = `estagio`).
const clientesFaseFiltrosPreparados = new Set();

function clienteNaListaDaFase(c, fase) {
  return c.estagio === fase;
}
let clientesFaseCache = [];
// Ordem da lista por fase: { coluna, dir } (1 = crescente). Padrão: Cliente A→Z.
const clientesFaseOrdem = { coluna: "cliente", dir: 1 };

function renderClientesFaseTabela(fase) {
  const busca = el(`${fase}-clientes-busca`).value.trim().toLowerCase();
  const csm = el(`${fase}-clientes-filtro-csm`).value;
  const vendedor = el(`${fase}-clientes-filtro-vendedor`).value;
  const filtrados = clientesFaseCache.filter((c) => {
    if (!clienteNaListaDaFase(c, fase)) return false;
    if (csm && (c.csm || "") !== csm) return false;
    if (vendedor && (c.vendedor || "") !== vendedor) return false;
    if (busca) {
      const alvo = `${c.cliente || ""} ${c.idcentral || ""} ${c.estado || ""}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  }).sort((a, b) => {
    const { coluna, dir } = clientesFaseOrdem;
    const va = String(a[coluna] ?? ""), vb = String(b[coluna] ?? "");
    // Vazio sempre no fim, nos dois sentidos.
    if (!va || !vb) return (!va) - (!vb);
    return dir * va.localeCompare(vb, "pt-BR", { numeric: true, sensitivity: "base" });
  });

  const corpo = el(`${fase}-clientes-corpo`);
  corpo.closest("table").querySelectorAll("th[data-fase-ordem]").forEach((th) => {
    aplicarSetaOrdenacao(th, th.dataset.faseOrdem === clientesFaseOrdem.coluna ? clientesFaseOrdem.dir : null);
  });
  corpo.innerHTML = "";
  const selecao = selecaoTransferencia(`fase-${fase}`, corpo,
    el(`${fase}-clientes-filtro-vendedor`).closest("label"), () => carregarClientesFase(fase));
  filtrados.forEach((c) => {
    const tr = document.createElement("tr");
    tr.className = "crm-clientes-linha";
    tr.tabIndex = 0;
    tr.addEventListener("click", () => irParaFicha(c.idcentral));
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") irParaFicha(c.idcentral); });
    [c.cliente, c.idcentral, c.csm, c.vendedor, c.momento].forEach((valor) => {
      const td = document.createElement("td");
      td.textContent = valor || "—";
      tr.appendChild(td);
    });
    if (selecao) selecao.linha(tr, c);
    corpo.appendChild(tr);
  });
  el(`${fase}-clientes-vazio`).classList.toggle("hidden", filtrados.length > 0);
}

["ongoing"].forEach((fase) => {
  el(`${fase}-clientes-adicionar`).addEventListener("click", () => abrirModalNovoCliente(fase));
});

async function carregarClientesFase(fase) {
  try {
    const r = await fetch("/api/clientes");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    clientesFaseCache = (data.clientes || []).filter((c) => !c.em_churn);
    const daFase = clientesFaseCache.filter((c) => clienteNaListaDaFase(c, fase));
    popularFiltroResponsaveis(el(`${fase}-clientes-filtro-csm`), "cs", daFase.map((c) => c.csm), "Todos os CS");
    popularFiltroResponsaveis(el(`${fase}-clientes-filtro-vendedor`), "comercial", daFase.map((c) => c.vendedor), "Todos os comerciais");
    if (!clientesFaseFiltrosPreparados.has(fase)) {
      clientesFaseFiltrosPreparados.add(fase);
      const render = () => renderClientesFaseTabela(fase);
      el(`${fase}-clientes-busca`).addEventListener("input", render);
      el(`${fase}-clientes-filtro-csm`).addEventListener("change", render);
      el(`${fase}-clientes-filtro-vendedor`).addEventListener("change", render);
      el(`${fase}-clientes-corpo`).closest("table").querySelectorAll("th[data-fase-ordem]").forEach((th) => {
        th.title = "Clique para ordenar";
        th.addEventListener("click", () => {
          const coluna = th.dataset.faseOrdem;
          clientesFaseOrdem.dir = clientesFaseOrdem.coluna === coluna ? -clientesFaseOrdem.dir : 1;
          clientesFaseOrdem.coluna = coluna;
          render();
        });
      });
    }
    renderClientesFaseTabela(fase);
  } catch (err) {
    console.error(err);
  }
}

