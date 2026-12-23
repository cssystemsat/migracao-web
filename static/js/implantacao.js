// --- CLIENTES EM IMPLANTAÇÃO ---
// Onboarding/Ongoing = sempre implantado (regra do backend, ver
// _garantir_implantado_por_fase em app.py) — o switch fica travado em "Sim".
// Só Ongoing trava o switch: em Onboarding a implantação corre em paralelo
// (trilha própria desde 2026-12-01).
const FASES_SEMPRE_IMPLANTADO = ["ongoing"];

// "Cliente implantado?" — salva na hora (endpoint próprio, com data/quem e
// histórico), sem depender do "Salvar edição" do formulário. Atualiza o
// objeto `cliente` com o que foi gravado e o devolve (o modal React lê).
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
  return cliente;
}

// Estado/Cidade do CLIENTE (não do decisor — corrigido em 2026-11-25, ver
// docs/HISTORICO_DECISOES.md): estados de uma lista fixa (carregada 1x);
// cidades por UF (API do IBGE pelo backend, com cache). Usados pelo modal
// de cadastro e pela ficha cadastral, ambos em React.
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
  return estadosBrasilCache;
}

const cacheMunicipiosPorUf = {};
// Lista de cidades da UF ([{value, label}], com cache). Falha = erro (quem
// chama decide o texto livre). Usada aqui e pela ficha cadastral em React.
async function municipiosDoEstado(uf) {
  if (!cacheMunicipiosPorUf[uf]) {
    const r = await fetch(`/api/localidades/municipios/${uf}`);
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar cidades.");
    cacheMunicipiosPorUf[uf] = data.municipios.map((nome) => ({ value: nome, label: nome }));
  }
  return cacheMunicipiosPorUf[uf];
}

let implantacaoClientesCache = [];
// Precisa bater com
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

// Controle de Marcos (Kanban/Lista) é React desde 2026-12-21
// (frontend/src/telas/implantacao/). Daqui saíram o Kanban, a barra de
// números, a Lista e o modal "Implantados" (sem botão desde 2026-12-01). As
// regras de marco acima (atraso, parado, motivo) continuam aqui porque a Ficha
// usa; o React tem um espelho delas em telas/implantacao/marcos.ts.
//
// Recarregar o Controle (depois de salvar o modal de cliente, importar
// planilha, mexer na linha do tempo): pede à tela React, se estiver montada.
function carregarImplantacaoClientes() {
  if (typeof window.recarregarControleMarcos === "function") window.recarregarControleMarcos();
}

// A tela React (Controle de Marcos e Dashboard de Implantação) devolve a lista
// de /api/clientes: a Ficha e a busca global da topbar leem daqui.
function guardarImplantacaoClientesCache(lista) {
  implantacaoClientesCache = lista || [];
  buscaGlobalClientes = implantacaoClientesCache;
}

// Busca a lista enxuta de usuários ativos — filtrada pela carteira
// ("carteira=CS&fase=..." / "carteira=Comercial"), ou sem filtro (todos,
// ex.: responsável de tarefa). A Migração usa a área CS inteira ("area=CS").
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

// Modal "Adicionar/Editar cliente" em React desde 2026-12-22
// (frontend/src/telas/cadastro-cliente/). Mesmo nome e assinatura de antes:
// `opcoes.estagio` é a fase de vida já marcada ao CRIAR cliente, conforme a
// lista de onde veio o "+ Adicionar cliente" (ver abrirModalNovoCliente).
// A barra lateral (Implantação/Migração/Credenciais SSX) só aparece quando
// o contexto da engrenagem da Ficha é deste mesmo cliente.
function abrirModalImplantacaoCliente(cliente, opcoes = {}) {
  const contextoFichaValido = !!(fichaConfigContexto && cliente
    && fichaConfigContexto.implantacao.id === cliente.id);
  const props = {
    cliente: cliente || null,
    estagio: normalizarFase(cliente ? cliente.estagio : opcoes.estagio),
    perfilAdm: USUARIO_PERFIL_ATUAL === "adm",
    implantadoTravado: !!cliente && FASES_SEMPRE_IMPLANTADO.includes(cliente.estagio),
    lateral: contextoFichaValido ? { temMigracao: !!fichaConfigContexto.migracao } : null,
    queries: { implantador: QUERY_IMPLANTADOR, comercial: QUERY_CONSULTOR_COMERCIAL, csDaFase: queryCsDaFase },
    acoes: {
      buscarUsuarios: buscarUsuariosOpcoes,
      carregarEstados: carregarEstadosBrasil,
      carregarMunicipios: municipiosDoEstado,
      salvarImplantado: async (implantado) => {
        const atual = { ...cliente };
        await salvarImplantadoCliente(atual, implantado);
        return { implantado: atual.implantado, implantado_em: atual.implantado_em, implantado_por: atual.implantado_por };
      },
      salvo: async (salvo, editandoId) => {
        // Cadastro salvo pelo modal vence um rascunho aberto na Ficha cadastral.
        window.cadastroFicha?.descartar(salvo.id);
        // Editando o cliente que a Ficha está mostrando: volta pra Ficha
        // atualizada (com o idcentral recém-salvo — um admin pode ter trocado).
        const clienteFichaAberta = fichaClienteAtual && fichaClienteAtual.implantacao
          && fichaClienteAtual.implantacao.id === editandoId;
        if (clienteFichaAberta) await carregarFichaCliente(salvo.idcentral);
        else await recarregarListaClientesTelaAtual();
      },
      trocarAba: (aba) => mostrarConfigFichaAba(aba),
      fechado: () => { fichaConfigContexto = null; },
    },
  };
  quandoIlhasReactProntas(() => window.abrirModalCadastroCliente(props));
}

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
  if (telaNavAtual === "clientes-ongoing") return window.recarregarClientesFase?.();
  return carregarImplantacaoClientes();
}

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

// Aba Onboarding da Ficha (checklist dos marcos): React desde 2026-12-21
// (frontend/src/telas/ficha/onboarding/).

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
// sinteticosChamados/sinteticosWootric em telas/ficha/historicoDados.ts). Por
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
// (ver IMPLANTACAO_SETOR_COR/sinteticosChamados) — já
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
// A tela (Ongoing → Clientes em Ongoing) é React desde 2026-12-21
// (frontend/src/telas/clientes-fase/). Fica aqui só o cache da lista, que a
// Ficha usa para conhecer as abas antes da API (abasFichaConhecidas); a tela
// React preenche pela ponte window.guardarClientesFaseCache.
let clientesFaseCache = [];
function guardarClientesFaseCache(lista) {
  clientesFaseCache = lista || [];
}
