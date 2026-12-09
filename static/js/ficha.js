// Sair da aba Marcos com checklist alterado e não salvo pede confirmação.
function podeSairDaAbaFicha() {
  if (fichaAbaAtual === "marcos") return confirmarDescartarMarcos();
  if (fichaAbaAtual === "implantacao") return confirmarDescartarObjetivosImplantacao();
  if (fichaAbaAtual === "informacoes") return confirmarDescartarFichaCadastro();
  if (fichaAbaAtual === "churn") return confirmarDescartarFichaChurn();
  return true;
}
FICHA_ABAS.forEach((aba) => {
  el(`ficha-aba-${aba}`).addEventListener("click", () => {
    // Clicar de novo em "Marcos" re-renderizaria a aba e perderia o rascunho.
    if (aba === fichaAbaAtual && aba === "marcos") return;
    if (aba !== fichaAbaAtual && !podeSairDaAbaFicha()) return;
    mostrarFichaAba(aba);
  });
});

// --- FICHA DO CLIENTE (Fase 3a) ---
// Junta o cliente de Implantação e o de Migração pelo IdCentral (endpoint
// /api/ficha/<idcentral>). As abas Implantação/Migração só mostram um resumo
// + um botão que abre o MESMO modal de sempre (abrirTimelineImplantacao /
// abrirVeiculosMigracao) — sem duplicar aquela lógica.
let fichaClienteAtual = null; // { idcentral, implantacao, migracao } cru da API
let fichaAbaAtual = "geral";
// Última resposta de /api/ficha/<idcentral> vista nesta sessão do navegador,
// por idcentral — só pra pré-setar a visibilidade das abas (Migração/
// Implantação/Marcos) ANTES do fetch novo responder, e assim evitar o
// "pisca" (começa escondido pelo hidden padrão do HTML, some, some de volta
// ao fetch resolver) ao reabrir/recarregar a MESMA Ficha. Nunca é a fonte de
// verdade pro conteúdo — isso continua vindo sempre do fetch.
const fichaClienteCache = new Map();

// Chamados de suporte (ssxdesk), buscados pelo IdCentral — carregados em
// segundo plano DEPOIS da Ficha já estar aberta (ver carregarChamadosFicha),
// nunca junto com /api/ficha: uma API externa lenta ou fora do ar não pode
// atrasar a abertura da Ficha. null = ainda não chegou/não pedido;
// "erro" = pedido mas falhou; senão {abertos, concluidos}.
let fichaChamadosAtual = null;
let fichaChamadosClienteId = null; // de qual cliente é fichaChamadosAtual, pra não misturar com outro aberto em seguida
let fichaChamadosErro = null;

async function carregarChamadosFicha(clienteId) {
  fichaChamadosAtual = null;
  fichaChamadosClienteId = clienteId;
  fichaChamadosErro = null;
  try {
    const r = await fetch(`/api/clientes/${clienteId}/chamados`);
    const data = await parseJsonResponse(r);
    if (fichaChamadosClienteId !== clienteId) return; // ficha já trocou de cliente, descarta
    fichaChamadosAtual = data.ok ? { abertos: data.abertos, concluidos: data.concluidos } : "erro";
    if (!data.ok) fichaChamadosErro = data.error || null;
    if (data.ok) aoChegaremChamadosHealth(clienteId, data.abertos.length);
  } catch (err) {
    if (fichaChamadosClienteId !== clienteId) return;
    fichaChamadosAtual = "erro";
    fichaChamadosErro = "Não foi possível conectar ao servidor para buscar os chamados.";
  }
  // Só redesenha se a pessoa ainda estiver numa aba que mostra chamados —
  // evita re-render brusco se ela já foi pra Implantação/Marcos/Migração.
  // "timeline"/"detalhado" também dependem (chamados concluídos entram
  // misturados nos acontecimentos, ver construirEventosSinteticosChamados).
  const AREAS_HISTORICO_COM_CHAMADOS = ["suporte", "timeline", "detalhado"];
  if (fichaChamadosClienteId === clienteId) atualizarFichaAposSegundoPlano("chamados", AREAS_HISTORICO_COM_CHAMADOS);
}

// Chamados CONCLUÍDOS já carregados pra esse cliente, ou [] se ainda não
// chegaram/falharam — usado por quem mistura chamados nos acontecimentos
// (Timeline, Detalhado). "Chamados abertos" (Visão Geral) é tratado à parte,
// direto por fichaChamadosAtual (ver construirFichaChamadosAbertosCard).
function fichaChamadosConcluidosAtuais(clienteId) {
  if (fichaChamadosClienteId !== clienteId || !fichaChamadosAtual || fichaChamadosAtual === "erro") return [];
  return fichaChamadosAtual.concluidos || [];
}

// A Timeline ("Caminho do cliente") só recebe chamados "Geral" — "Atendimento
// Chat" é registro automático de conversa, não um acontecimento no sentido
// de marco/caminho do cliente; esses só entram no Detalhado (ver
// CHAMADO_CATEGORIA_GERAL/CHAMADO_CATEGORIA_ATENDIMENTO_CHAT).
function fichaChamadosConcluidosGeralAtuais(clienteId) {
  return fichaChamadosConcluidosAtuais(clienteId).filter((c) => c.category === CHAMADO_CATEGORIA_GERAL);
}

// Avaliações de NPS (Wootric), buscadas pelo IdCentral — mesmo padrão de
// carregarChamadosFicha: carregadas em segundo plano DEPOIS da Ficha já
// estar aberta, nunca junto com /api/ficha. null = ainda não chegou/não
// pedido; "erro" = pedido mas falhou; senão a lista de avaliações.
let fichaWootricAtual = null;
let fichaWootricClienteId = null; // de qual cliente é fichaWootricAtual, pra não misturar com outro aberto em seguida
let fichaWootricPagina = 0; // página atual do card "Avaliações NPS" da Visão Geral, 0-indexada

async function carregarWootricFicha(clienteId) {
  fichaWootricAtual = null;
  fichaWootricClienteId = clienteId;
  fichaWootricPagina = 0;
  try {
    const r = await fetch(`/api/clientes/${clienteId}/wootric`);
    const data = await parseJsonResponse(r);
    if (fichaWootricClienteId !== clienteId) return; // ficha já trocou de cliente, descarta
    fichaWootricAtual = data.ok ? data.avaliacoes : "erro";
  } catch (err) {
    if (fichaWootricClienteId !== clienteId) return;
    fichaWootricAtual = "erro";
  }
  // "timeline"/"detalhado" também dependem (avaliações entram misturadas
  // nos acontecimentos, ver construirEventosSinteticosWootric).
  const AREAS_HISTORICO_COM_WOOTRIC = ["timeline", "detalhado", "nps"];
  if (fichaWootricClienteId === clienteId) atualizarFichaAposSegundoPlano("wootric", AREAS_HISTORICO_COM_WOOTRIC);
}

// Avaliações de NPS já carregadas pra esse cliente, ou [] se ainda não
// chegaram/falharam — usado por quem mistura avaliações nos acontecimentos
// (Timeline, Detalhado), mesmo racional de fichaChamadosConcluidosAtuais.
function fichaWootricAtuaisValidas(clienteId) {
  if (fichaWootricClienteId !== clienteId || !fichaWootricAtual || fichaWootricAtual === "erro") return [];
  return fichaWootricAtual;
}

// Chips de diagnóstico (Momento/Persona/Flag/Atrasado) — ficam no
// cabeçalho (persistente entre as sub-abas da Ficha, igual ao mockup), não
// só na Visão Geral. Todas são da jornada de Implantação — não fazem
// sentido pra um cliente que só tem Migração. "Marco atual" não vira tag
// aqui: o card de Progresso já mostra isso com muito mais clareza (stepper).
// "Implantado" também não — virou o card de Status na aba Implantação
// (construirInfoItemStatusImplantacao), não é mais badge/tag em lugar nenhum.
function construirFichaTagsResumo(implantacao) {
  if (!implantacao) return null;
  // Momento/Persona/Atraso são da jornada de Implantação; a flag (ou o
  // "Sinalizar") vale pra qualquer cliente cadastrado.
  const usaMarcos = clienteUsaMarcos(implantacao);
  const tags = document.createElement("div");
  tags.className = "ficha-tags-resumo";
  // Cancelado vem primeiro: é o estado que mais importa sobre o cliente.
  const churnCabecalho = construirFichaChurnCabecalho(implantacao);
  if (churnCabecalho) tags.appendChild(churnCabecalho);
  if (usaMarcos && implantacao.momento) {
    const classeMomento = FICHA_MOMENTOS_CRITICOS.includes(implantacao.momento) ? "tag-momento-critico" : "tag-momento";
    const tagMomento = criarTagResumo(implantacao.momento, classeMomento);
    tagMomento.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>');
    tags.appendChild(tagMomento);
  }
  if (usaMarcos && implantacao.persona) {
    const tagPersona = criarTagResumo(implantacao.persona, "tag-persona");
    tagPersona.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M4 20c0-4 3.5-7 8-7s8 3 8 7"></path></svg>');
    tags.appendChild(tagPersona);
  }
  const flagCabecalho = construirFichaFlagCabecalho(implantacao);
  if (flagCabecalho) tags.appendChild(flagCabecalho);
  if (usaMarcos && implantacaoAtrasada(implantacao)) {
    const diasAtraso = diasAtrasoImplantacao(implantacao);
    const tagAtraso = criarTagResumo(
      diasAtraso !== null ? `Atrasado há ${diasAtraso} dia${diasAtraso === 1 ? "" : "s"}` : "Atrasado",
      "tag-atrasado-solido",
    );
    tagAtraso.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l3 2"></path><path d="M9 3h6"></path></svg>');
    tags.appendChild(tagAtraso);
  }
  return tags.children.length ? tags : null;
}

// Botão "Nova Tarefa" do cabeçalho da Ficha (aparece em todas as abas) virou
// um dropdown: mesma cor/posição de sempre, com seta pra baixo, abrindo duas
// opções — Nova tarefa (modal de tarefa) e Registrar evento (abre a mesma
// Linha do tempo de Implantação usada em abrirTimelineImplantacao, pra não
// duplicar a lógica de acontecimentos por setor).
// Liga um botão a um menu suspenso do cabeçalho da Ficha: clique abre/fecha,
// clique fora fecha. O listener do documento se desliga sozinho quando o
// cabeçalho é redesenhado (wrap saiu da página).
function ligarMenuCabecalhoFicha(wrap, btn, menu) {
  btn.setAttribute("aria-haspopup", "menu");
  btn.setAttribute("aria-expanded", "false");
  const definirAberto = (aberto) => {
    menu.classList.toggle("hidden", !aberto);
    btn.setAttribute("aria-expanded", String(aberto));
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    definirAberto(menu.classList.contains("hidden"));
  });
  const aoClicarFora = (e) => {
    if (!wrap.isConnected) { document.removeEventListener("click", aoClicarFora); return; }
    if (!menu.classList.contains("hidden") && !wrap.contains(e.target)) definirAberto(false);
  };
  document.addEventListener("click", aoClicarFora);
  return () => definirAberto(false);
}

function criarItemMenuCabecalhoFicha(rotulo, aoClicar, classeExtra = "") {
  const item = document.createElement("button");
  item.type = "button";
  item.className = `app-menu-item ${classeExtra}`.trim();
  item.setAttribute("role", "menuitem");
  item.textContent = rotulo;
  item.addEventListener("click", aoClicar);
  return item;
}

// "Adicionar" do cabeçalho da Ficha — o lugar de CRIAR coisas pro cliente
// (2026-12-04). Itens que ainda não funcionam (Novo projeto) não aparecem.
function construirFichaNovaTarefaDropdown(implantacao, migracaoAtiva) {
  const wrap = document.createElement("div");
  wrap.className = "ficha-header-nova-tarefa-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-primary ficha-header-nova-tarefa";
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg><span>Adicionar</span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="ficha-header-nova-tarefa-seta"><path d="M6 9l6 6 6-6"></path></svg>';

  const menu = document.createElement("div");
  menu.className = "app-menu-dropdown ficha-header-nova-tarefa-menu hidden";
  menu.setAttribute("role", "menu");
  const fechar = ligarMenuCabecalhoFicha(wrap, btn, menu);

  menu.appendChild(criarItemMenuCabecalhoFicha("Nova tarefa", () => {
    fechar();
    abrirModalTarefa({
      clienteId: implantacao.id,
      aoSalvar: () => mostrarFichaAba(fichaAbaAtual),
    });
  }));

  // Mesma janela "Novo acontecimento" do Histórico (antes este item abria a
  // janela antiga da linha do tempo de Implantação — unificado em 2026-12-04).
  menu.appendChild(criarItemMenuCabecalhoFicha("Adicionar acontecimento", () => {
    fechar();
    abrirModalFichaChatEvento(implantacao);
  }));

  // Só uma migração ativa por cliente — com uma em andamento, o item some.
  // Mesmo fluxo do botão "Iniciar migração" da aba Migração.
  if (!migracaoAtiva) {
    menu.appendChild(criarItemMenuCabecalhoFicha("Iniciar migração", async () => {
      fechar();
      if (!confirm(`Iniciar uma nova migração para "${implantacao.cliente}"?`)) return;
      try {
        await iniciarMigracaoParaCliente(implantacao.id);
        await recarregarFichaNaMigracao(implantacao.idcentral, "ativa");
      } catch (err) {
        alert(`Erro ao iniciar migração: ${String(err.message || err)}`);
      }
    }));
  }

  // Projetos: vários ativos ao mesmo tempo — sempre disponível.
  menu.appendChild(criarItemMenuCabecalhoFicha("Novo projeto", () => {
    fechar();
    abrirModalNovoProjeto(implantacao);
  }));

  wrap.appendChild(btn);
  wrap.appendChild(menu);
  return wrap;
}

// "⋯" (mais ações) do cabeçalho da Ficha, ao lado do lápis (2026-12-04).
// Ações de uso comum; "Registrar cancelamento" é o último item (vermelho,
// depois de um divisor), só pra quem opera e só pra cliente ativo — o
// cancelado usa a tag "Cancelado em …" (2026-12-05).
function construirFichaMaisAcoes(idcentral, implantacao) {
  const wrap = document.createElement("div");
  wrap.className = "ficha-header-nova-tarefa-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-engrenagem-pagina ficha-engrenagem";
  btn.title = "Mais ações";
  btn.setAttribute("aria-label", btn.title);
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"></circle><circle cx="12" cy="12" r="1.8"></circle><circle cx="19" cy="12" r="1.8"></circle></svg>';

  const menu = document.createElement("div");
  menu.className = "app-menu-dropdown ficha-header-nova-tarefa-menu hidden";
  menu.setAttribute("role", "menu");
  const fechar = ligarMenuCabecalhoFicha(wrap, btn, menu);

  // Confirma no próprio item ("Copiado") e fecha o menu logo depois.
  const itemCopiar = (rotulo, obterTexto) => {
    const item = criarItemMenuCabecalhoFicha(rotulo, async () => {
      try {
        await navigator.clipboard.writeText(obterTexto());
        item.textContent = "Copiado";
        setTimeout(() => { fechar(); item.textContent = rotulo; }, 700);
      } catch (err) {
        fechar();
        alert(`Não foi possível copiar: ${String(err.message || err)}`);
      }
    });
    return item;
  };
  menu.appendChild(itemCopiar("Copiar link da ficha", () => window.location.href));
  menu.appendChild(itemCopiar("Copiar IdCentral", () => String(idcentral)));
  if (implantacao && implantacao.id && !implantacao.churn && podeOperarFicha()) {
    menu.appendChild(criarItemMenuCabecalhoFicha("Registrar cancelamento", () => {
      fechar();
      abrirFormularioChurn(implantacao.id, { aoSalvar: fichaRecarregarAposChurn });
    }, "app-menu-perigo"));
  }

  wrap.appendChild(btn);
  wrap.appendChild(menu);
  return wrap;
}

function construirFichaHeader(implantacao, migracao, comEngrenagem) {
  const header = document.createElement("div");
  header.className = "ficha-header";

  // Topo: título + IdCentral alinhados com os botões de edição/adicionar,
  // tudo na mesma linha (quebra só se não couber). As tags/badges vão numa
  // linha própria, abaixo, ocupando a largura toda do cabeçalho.
  const topo = document.createElement("div");
  topo.className = "ficha-header-topo";

  // Nome + IdCentral na mesma linha.
  const linhaTitulo = document.createElement("div");
  linhaTitulo.className = "ficha-header-titulo";
  const titulo = document.createElement("h2");
  titulo.textContent = (implantacao && implantacao.cliente) || (migracao && migracao.nome) || "Cliente";
  linhaTitulo.appendChild(titulo);
  const idcentral = (implantacao && implantacao.idcentral) || (migracao && migracao.idcentral);
  if (idcentral) {
    const badgeId = document.createElement("span");
    badgeId.className = "ficha-header-idcentral";
    badgeId.textContent = `IdCentral: ${idcentral}`;
    linhaTitulo.appendChild(badgeId);
  }
  topo.appendChild(linhaTitulo);

  if (comEngrenagem) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-header-acoes";
    acoes.appendChild(construirFichaEngrenagem(implantacao, migracao));
    // Botão de contato ativo (2026-12-07, static/js/contatos.js): só cliente
    // ativo; o popover de últimos contatos é tudo que vai pra Ficha.
    if (implantacao && implantacao.id && !clienteCancelado(implantacao)) {
      acoes.appendChild(criarBotaoContato({ cliente_id: implantacao.id }, { variante: "completo" }));
    }
    if (implantacao && painelNotasHabilitado()) acoes.appendChild(construirBotaoNotasCabecalho(implantacao));
    if (idcentral) acoes.appendChild(construirFichaMaisAcoes(idcentral, implantacao));
    // "Adicionar" cria coisas — não aparece pro perfil Visualização.
    if (implantacao && podeOperarFicha()) {
      acoes.appendChild(construirFichaNovaTarefaDropdown(implantacao, migracao));
    }
    topo.appendChild(acoes);
  }
  header.appendChild(topo);

  // Tags/badges (Migração, Momento, Persona, Flag, Atraso) ficam todas numa
  // linha só, abaixo da linha título+botões.
  const linhaBadges = document.createElement("div");
  linhaBadges.className = "ficha-header-badges";
  if (migracao) {
    const badge = document.createElement("span");
    badge.className = "badge-tipo com-migracao";
    badge.textContent = "Migração";
    linhaBadges.appendChild(badge);
  }
  const tags = construirFichaTagsResumo(implantacao);
  if (tags) linhaBadges.appendChild(tags);
  if (linhaBadges.children.length) header.appendChild(linhaBadges);

  return header;
}

// Engrenagem de edição da Ficha — aparece em todas as abas (Visão Geral,
// Implantação, Marcos, Migração). Clica e já abre
// direto a janela de configuração (abrirConfigFicha) — se o cliente só tem
// Implantação ou só Migração, ela mesma decide qual modal mostrar.
function construirFichaEngrenagem(implantacao, migracao) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-engrenagem-pagina ficha-engrenagem";
  btn.title = "Editar dados do cliente";
  // Lápis em vez da engrenagem padrão — só aqui, no cabeçalho da Ficha (o
  // ícone de engrenagem compartilhado continua igual no resto do app).
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"></path></svg>';
  btn.setAttribute("aria-label", btn.title);
  btn.addEventListener("click", () => abrirConfigFicha(implantacao, migracao));
  return btn;
}

// Contexto ativo quando a janela de configuração foi aberta pela engrenagem
// da Ficha (cliente com os dois cadastros) — permite trocar de aba pela
// sidebar interna do modal sem duplicar os modais de Implantação/Migração.
let fichaConfigContexto = null;

function abrirConfigFicha(implantacao, migracao) {
  // Cliente é um cadastro só; migração e credenciais SSX são separadas, cada
  // uma seu painel, trocados pela mesma sidebar (Implantação/Migração/
  // Credenciais SSX) independente de qual entrada foi clicada. Cliente sem
  // Implantação (tem_implantacao false, nasceu pela tela de Migração) não
  // tem o que editar em Implantação — a sidebar some esse item (ver
  // ativarSidebarConfig) e a aba inicial cai em Migração ou Credenciais.
  if (!implantacao) return;
  fichaConfigContexto = { implantacao, migracao };
  const abaInicial = implantacao.tem_implantacao !== false ? "implantacao" : (migracao ? "migracao" : "credenciais");
  mostrarConfigFichaAba(abaInicial);
}

function mostrarConfigFichaAba(aba) {
  if (!fichaConfigContexto) return;
  const { implantacao, migracao } = fichaConfigContexto;
  overlayImplantacaoCliente.classList.add("hidden");
  overlayMigracao.classList.add("hidden");
  overlayFichaCredencial.classList.add("hidden");
  if (aba === "implantacao") {
    abrirModalImplantacaoCliente(implantacao);
    ativarSidebarConfig(implantacaoClienteSidebarConfig, modalImplantacaoClienteEl, "implantacao", implantacao, migracao);
  } else if (aba === "migracao") {
    if (!migracao) return;
    abrirConfigMigracaoCliente(implantacao, migracao);
    ativarSidebarConfig(migracaoSidebarConfig, modalMigracaoEl, "migracao", implantacao, migracao);
  } else {
    const loginAtual = fichaClienteAtual ? fichaClienteAtual.credencial_login : "";
    abrirModalFichaCredencial(implantacao.idcentral, loginAtual || "");
    ativarSidebarConfig(credencialSidebarConfig, modalFichaCredencialEl, "credenciais", implantacao, migracao);
  }
}

// implantacao/migracao: dados do cliente, pra decidir quais itens fazem
// sentido mostrar (ex.: cliente só-migração não tem o que editar em
// "Implantação"; "Credenciais SSX" fica sempre visível — todo cliente tem
// IdCentral). Chamado pelos 3 modais de configuração (Implantação, Migração,
// Credenciais) depois de abertos, pra manterem a mesma sidebar de navegação.
function ativarSidebarConfig(sidebarEl, modalEl, abaAtiva, implantacao, migracao) {
  sidebarEl.classList.remove("hidden");
  modalEl.classList.add("tem-sidebar-config");
  const itemImplantacao = sidebarEl.querySelector('[data-aba="implantacao"]');
  if (itemImplantacao) itemImplantacao.classList.toggle("hidden", !implantacao || implantacao.tem_implantacao === false);
  const itemMigracao = sidebarEl.querySelector('[data-aba="migracao"]');
  if (itemMigracao) itemMigracao.classList.toggle("hidden", !migracao);
  sidebarEl.querySelectorAll(".modal-sidebar-config-item").forEach((b) => {
    b.classList.toggle("ativo", b.dataset.aba === abaAtiva);
  });
}

function construirStepper(etapasOrdem, etapaLabels, etapaAtual, ativaAtrasada = false) {
  const stepper = document.createElement("div");
  stepper.className = "stepper";
  const idxAtual = etapasOrdem.indexOf(etapaAtual);
  etapasOrdem.forEach((etapaId, idx) => {
    const item = document.createElement("div");
    const concluida = idxAtual > -1 && idx < idxAtual;
    const ativa = idx === idxAtual;
    item.className = "stepper-etapa" + (concluida ? " concluida" : "") + (ativa ? " ativa" : "") + (ativa && ativaAtrasada ? " atrasada" : "");
    const bolha = document.createElement("div");
    bolha.className = "stepper-bolha";
    bolha.textContent = String(idx + 1);
    const nome = document.createElement("div");
    nome.className = "stepper-nome";
    nome.textContent = etapaLabels[etapaId] || etapaId;
    item.appendChild(bolha);
    item.appendChild(nome);
    stepper.appendChild(item);
  });
  return stepper;
}

// Legenda de prazo mostrada logo abaixo do stepper de Implantação — o stepper
// sozinho só diz EM QUE marco o cliente está, não se está no prazo. Mesma
// tabela de prazos (IMPLANTACAO_MARCO_PRAZOS) usada por marcoAtrasado.
function legendaProgressoImplantacao(implantacao) {
  if (implantacao.etapa === "concluido") {
    return { texto: "Todos os marcos concluídos.", classe: "concluido" };
  }
  const dias = diasDesdeEntrada(implantacao.data_entrada);
  const prazo = IMPLANTACAO_MARCO_PRAZOS[implantacao.etapa];
  if (dias === null || prazo === undefined) return null;

  const label = IMPLANTACAO_ETAPA_LABELS[implantacao.etapa] || implantacao.etapa;
  const diff = prazo - dias;
  if (diff < 0) return { texto: `${label} — venceu há ${Math.abs(diff)} dia${Math.abs(diff) === 1 ? "" : "s"}.`, classe: "atrasado" };
  if (diff === 0) return { texto: `${label} — vence hoje.`, classe: "atrasado" };
  return { texto: `${label} — vence em ${diff} dia${diff === 1 ? "" : "s"}.`, classe: "ok" };
}

function criarInfoItem(label, valor) {
  const item = document.createElement("div");
  item.className = "info-item";
  const l = document.createElement("div");
  l.className = "info-item-label";
  l.textContent = label;
  const v = document.createElement("div");
  v.className = "info-item-valor";
  v.textContent = valor === null || valor === undefined || valor === "" ? "-" : String(valor);
  item.appendChild(l);
  item.appendChild(v);
  return item;
}

// Status da Implantação (substitui o antigo card "Implantado: Sim/Não") —
// 4 estados com sinalização colorida (barra à esquerda do card, igual aos
// stat-tiles do Dashboard): Iniciar (azul, nenhum marco concluído ainda),
// Em andamento (amarelo), Atrasado (vermelho, prazo do marco atual vencido)
// e Concluído (verde, com a data de conclusão como subtítulo).
// "Concluído" depende só do switch manual `implantado` (fonte oficial de
// "cliente implantado" em todo o sistema, ver HISTORICO_DECISOES.md) — NÃO
// usa `etapa === "concluido"` sozinho: os 5 marcos podem bater sem a equipe
// ter confirmado o switch (ver app.py, prompt no marco 3), e usar etapa
// aqui mostrava "Concluído" indevido (caso do cliente Focus).
function statusImplantacaoCard(implantacao) {
  if (implantacao.implantado) {
    return { label: "Concluído", cor: "verde" };
  }
  if (implantacaoAtrasada(implantacao)) {
    return { label: "Atrasado", cor: "vermelho" };
  }
  const temProgresso = Array.isArray(implantacao.marcos_concluidos) && implantacao.marcos_concluidos.length > 0;
  return temProgresso ? { label: "Em andamento", cor: "amarelo" } : { label: "Iniciar", cor: "azul" };
}

function criarInfoItemStatusImplantacao(implantacao) {
  const status = statusImplantacaoCard(implantacao);
  const item = document.createElement("div");
  item.className = `info-item info-item-status info-item-status-${status.cor}`;
  const l = document.createElement("div");
  l.className = "info-item-label";
  l.textContent = "Status de Implantação";
  const v = document.createElement("div");
  v.className = "info-item-valor";
  v.textContent = status.label;
  item.appendChild(l);
  item.appendChild(v);
  if (status.label === "Concluído" && implantacao.implantado_em) {
    const sub = document.createElement("div");
    sub.className = "info-item-subtitulo";
    sub.textContent = `desde ${formatarDataBRSimples(implantacao.implantado_em)}`;
    item.appendChild(sub);
  }
  return item;
}

function classeFlagTag(flag) {
  if (flag === "Yellow Flag") return "tag-flag-yellow";
  if (flag === "Red Flag") return "tag-flag-red";
  if (flag === "Black Flag") return "tag-flag-black";
  return "tag-momento";
}

function criarTagResumo(texto, classeExtra) {
  const tag = document.createElement("span");
  tag.className = `tag-resumo ${classeExtra || ""}`;
  tag.textContent = texto;
  return tag;
}

// Número do decisor é texto livre (ex.: "(21) 99999-8888") — só extrai os
// dígitos e garante o DDI 55 na frente, senão o link do WhatsApp não abre.
function linkWhatsapp(numero) {
  const digitos = String(numero || "").replace(/\D/g, "");
  if (!digitos) return null;
  return `https://wa.me/${digitos.startsWith("55") ? digitos : `55${digitos}`}`;
}

function formatarMoeda(valor) {
  const n = Number(valor) || 0;
  if (!n) return "";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Atraso de marco (Implantação) é checado em 3 lugares da Visão Geral (tag do
// cabeçalho, card de Atenção e callout do Progresso) — centraliza aqui pra não
// triplicar a mesma conta de dias.
function implantacaoAtrasada(implantacao) {
  return clienteUsaMarcos(implantacao) && clienteAtrasadoNoMarco(implantacao);
}

function diasAtrasoImplantacao(implantacao) {
  const dias = diasDesdeEntrada(implantacao.data_entrada);
  const prazo = IMPLANTACAO_MARCO_PRAZOS[implantacao.etapa];
  return dias !== null && prazo !== undefined ? dias - prazo : null;
}

// IMPLANTACAO_ETAPA_LABELS já vem com o prazo embutido ("Marco 1 (7 dias)") —
// bom pro stepper, repetitivo num alerta de atraso que já diz "há N dias".
function nomeCurtoEtapaImplantacao(etapa) {
  return (IMPLANTACAO_ETAPA_LABELS[etapa] || etapa).replace(/\s*\([^)]*\)\s*$/, "");
}

// Valores de "Momento do Cliente" que por si só já indicam uma situação que
// precisa de atenção (trava operacional, risco de perda etc).
const FICHA_MOMENTOS_CRITICOS = ["Travado por Infraestrutura", "Possível Cancelamento", "Protestado", "Sumido"];

const ICONE_WHATSAPP_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2zm0 18.15h-.01a8.23 8.23 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23a8.2 8.2 0 0 1 8.24 8.24c0 4.54-3.7 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.78.97-.14.16-.29.18-.54.06-.25-.12-1.04-.38-1.99-1.23-.73-.66-1.23-1.47-1.37-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.16 0-.43.06-.66.31-.23.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.16 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28z"/></svg>';

// Ícones dos cards de contato (traço, 16px), mesmo estilo dos ícones da Ficha.
const ICONES_CONTATO = {
  pessoa: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="7" r="4"></circle><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"></path></svg>',
  maleta: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>',
  pin: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>',
};

// Primeiras letras do nome (até 2), pro avatar colorido do card de contato —
// mesmo padrão de "iniciais" de qualquer app de CRM (ex.: "Lucas" → "LU").
function iniciaisNome(nome) {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[1][0]).toUpperCase();
}

// Card de contato no padrão dos tiles da Ficha: avatar com iniciais, ícone +
// rótulo, nome em destaque, detalhe opcional e o botão de WhatsApp da própria
// pessoa do card (nunca o número de outra). "accent" pinta só o avatar
// (azul/violeta/verde/turquesa) pra diferenciar os 4 cards à primeira vista —
// não representa nenhum dado novo.
function construirCardContato({ icone, rotulo, valor, vazio, detalhes, whatsapp, accent }) {
  const card = document.createElement("div");
  card.className = "ficha-contato-card";

  const topo = document.createElement("div");
  topo.className = "ficha-contato-topo";
  if (valor) {
    const avatar = document.createElement("span");
    avatar.className = `ficha-contato-avatar ficha-contato-avatar-${accent || "cinza"}`;
    avatar.textContent = iniciaisNome(valor) || "?";
    topo.appendChild(avatar);
  } else {
    topo.innerHTML = ICONES_CONTATO[icone] || "";
  }
  const r = document.createElement("span");
  r.className = "ficha-contato-topo-rotulo";
  r.textContent = rotulo;
  topo.appendChild(r);
  card.appendChild(topo);

  const n = document.createElement("div");
  n.className = "ficha-contato-nome";
  n.textContent = valor || vazio;
  n.title = valor || "";
  card.appendChild(n);

  detalhes.filter(Boolean).forEach((texto) => {
    const d = document.createElement("div");
    d.className = "ficha-contato-detalhe";
    d.textContent = texto;
    card.appendChild(d);
  });

  const link = linkWhatsapp(whatsapp);
  if (link) {
    const btn = document.createElement("a");
    btn.className = "ficha-contato-wpp";
    btn.href = link;
    btn.target = "_blank";
    btn.rel = "noopener";
    btn.title = "Abrir conversa no WhatsApp";
    btn.setAttribute("aria-label", `WhatsApp: ${rotulo}`);
    btn.innerHTML = ICONE_WHATSAPP_SVG;
    card.appendChild(btn);
  }
  return card;
}

// Linha de cards da Visão Geral, lado a lado: CSM (quem da SystemSAT toca o
// cliente), Comercial (vendedor), Decisor (contato do cliente) e Região
// (cidade/estado do cliente, em card separado).
function construirFichaLinhaContato(implantacao) {
  const linha = document.createElement("div");
  linha.className = "ficha-contatos";

  linha.appendChild(construirCardContato({
    icone: "pessoa",
    rotulo: emImplantacao(implantacao) ? "Implantador" : "CS de onboarding",
    valor: responsavelExibido(implantacao),
    vazio: "não definido",
    detalhes: [],
    whatsapp: emImplantacao(implantacao) ? "" : implantacao.csm_whatsapp,
    accent: "azul",
  }));
  linha.appendChild(construirCardContato({
    icone: "maleta",
    rotulo: "Comercial",
    valor: implantacao.vendedor,
    vazio: "não definido",
    detalhes: [],
    whatsapp: implantacao.vendedor_whatsapp,
    accent: "violeta",
  }));
  linha.appendChild(construirCardContato({
    icone: "pessoa",
    rotulo: "Decisor",
    valor: implantacao.decisor_nome,
    vazio: "sem nome cadastrado",
    detalhes: [implantacao.decisor_whatsapp],
    whatsapp: implantacao.decisor_whatsapp,
    accent: "verde",
  }));
  linha.appendChild(construirCardContato({
    icone: "pin",
    rotulo: "Região",
    valor: implantacao.cidade,
    vazio: "não definida",
    detalhes: [implantacao.estado],
    whatsapp: null,
    accent: "turquesa",
  }));
  return linha;
}

// Seção "Contatos Essenciais da Conta" — título + contagem de quantos dos 4
// canais (CSM/Comercial/Decisor/Região) estão de fato preenchidos, acima da
// grade de cards.
function construirFichaContatosSecao(implantacao) {
  const secao = document.createElement("div");
  secao.className = "ficha-contatos-secao";
  const titulo = document.createElement("div");
  titulo.className = "ficha-contatos-secao-titulo";
  const h3 = document.createElement("h3");
  h3.textContent = "Contatos Essenciais da Conta";
  titulo.appendChild(h3);
  const preenchidos = [implantacao.csm, implantacao.vendedor, implantacao.decisor_nome, implantacao.cidade]
    .filter(Boolean).length;
  const contagem = document.createElement("span");
  contagem.textContent = `${preenchidos} canal${preenchidos === 1 ? "" : "is"} vinculado${preenchidos === 1 ? "" : "s"}`;
  titulo.appendChild(contagem);
  secao.appendChild(titulo);
  secao.appendChild(construirFichaLinhaContato(implantacao));
  return secao;
}

// Junta num só lugar tudo que precisa da atenção do usuário — sem isso, cada
// sinal (atraso, momento crítico etc.) ficava espalhado pela tela e
// competindo com o resto da informação. Credencial SSX NÃO entra aqui: ela é
// só uma condição operacional (já mostrada, discreta, em Informações
// Operacionais) — vira alerta de verdade só nas abas Consulta e Importação,
// onde a falta dela realmente bloqueia a ação (ver construirFichaAvisoCredencial).
function coletarFichaAlertas(implantacao, migracao) {
  const alertas = [];
  if (implantacao) {
    if (implantacaoAtrasada(implantacao)) {
      const label = nomeCurtoEtapaImplantacao(implantacao.etapa);
      const diasAtraso = diasAtrasoImplantacao(implantacao);
      alertas.push({
        rotulo: "Marco atrasado",
        texto: diasAtraso !== null
          ? `${label} atrasado há ${diasAtraso} dia${diasAtraso === 1 ? "" : "s"}`
          : `${label} está atrasado`,
        severidade: "vermelho",
      });
    }
    // Mesma regra do selo "Parado" do Kanban (clienteParado).
    if (clienteParado(implantacao)) {
      alertas.push({
        rotulo: "Onboarding parado",
        texto: `Sem atividade há ${diasSemAtividade(implantacao)} dias`,
        severidade: "amarelo",
      });
    }
    if (FICHA_MOMENTOS_CRITICOS.includes(implantacao.momento)) {
      alertas.push({ rotulo: "Momento do cliente", texto: implantacao.momento, severidade: "neutro" });
    }
  }
  return alertas;
}

// Classe de cor da bolinha de prioridade do chamado — mesma lógica de
// "quanto mais urgente, mais vermelho" das flags do cliente.
const CLASSE_PRIORIDADE_CHAMADO = {
  Urgente: "chamado-prioridade-urgente",
  Alta: "chamado-prioridade-alta",
  Média: "chamado-prioridade-media",
  Baixa: "chamado-prioridade-baixa",
};

function formatarDataHoraChamado(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${formatarDataBR(d)} às ${formatarHoraBR(d).slice(0, 5)}`;
}

// Um chamado por linha: título + status + prioridade, clicável pra
// expandir/recolher a descrição inline (sem link pra fora — a API de
// integração não expõe uma URL de abrir o chamado no ssxdesk).
function construirLinhaChamado(chamado) {
  const linha = document.createElement("div");
  linha.className = "ficha-chamado-item";

  const cabecalho = document.createElement("button");
  cabecalho.type = "button";
  cabecalho.className = "ficha-chamado-cabecalho";

  const titulo = document.createElement("span");
  titulo.className = "ficha-chamado-titulo";
  titulo.textContent = chamado.title || "(sem título)";
  cabecalho.appendChild(titulo);

  const meta = document.createElement("span");
  meta.className = "ficha-chamado-meta";
  if (chamado.priority) {
    const bolinha = document.createElement("span");
    bolinha.className = `ficha-chamado-prioridade ${CLASSE_PRIORIDADE_CHAMADO[chamado.priority] || ""}`;
    bolinha.title = `Prioridade: ${chamado.priority}`;
    meta.appendChild(bolinha);
  }
  const status = document.createElement("span");
  status.className = "ficha-chamado-status";
  status.textContent = chamado.status || "";
  meta.appendChild(status);
  cabecalho.appendChild(meta);

  const detalhe = document.createElement("div");
  detalhe.className = "ficha-chamado-detalhe hidden";
  const info = document.createElement("div");
  info.className = "ficha-chamado-info";
  info.textContent = [
    chamado.category, chamado.ticketNumber ? `#${chamado.ticketNumber}` : null, formatarDataHoraChamado(chamado.createdAt),
  ].filter(Boolean).join(" · ");
  detalhe.appendChild(info);
  if (chamado.description) {
    const desc = document.createElement("p");
    desc.className = "ficha-chamado-descricao";
    desc.textContent = chamado.description;
    detalhe.appendChild(desc);
  }

  cabecalho.addEventListener("click", () => detalhe.classList.toggle("hidden"));
  linha.appendChild(cabecalho);
  linha.appendChild(detalhe);
  return linha;
}

function construirListaChamados(chamados, textoVazio) {
  const lista = document.createElement("div");
  lista.className = "ficha-chamados-lista";
  if (!chamados.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = textoVazio;
    lista.appendChild(p);
    return lista;
  }
  chamados.forEach((c) => lista.appendChild(construirLinhaChamado(c)));
  return lista;
}

// "Chamados abertos" da Visão Geral — null enquanto carrega (chega em
// segundo plano, ver carregarChamadosFicha), "erro" se a API do ssxdesk
// falhou. Card simplesmente não aparece se não há nada e não está carregando
// nem com erro (cliente sem chamado algum não precisa de bloco vazio).
function construirFichaChamadosAbertosCard(chamadosState) {
  if (chamadosState === null) {
    const card = document.createElement("div");
    card.className = "ficha-painel ficha-chamados";
    const h = document.createElement("h3");
    h.textContent = "Chamados abertos";
    card.appendChild(h);
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Carregando...";
    card.appendChild(p);
    return card;
  }
  if (chamadosState === "erro") {
    const card = document.createElement("div");
    card.className = "ficha-painel ficha-chamados";
    const h = document.createElement("h3");
    h.textContent = "Chamados abertos";
    card.appendChild(h);
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Não foi possível carregar os chamados do ssxdesk agora.";
    card.appendChild(p);
    return card;
  }
  if (!chamadosState.abertos.length) return null;
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-chamados";
  const h = document.createElement("h3");
  h.textContent = `Chamados abertos (${chamadosState.abertos.length})`;
  card.appendChild(h);
  card.appendChild(construirListaChamados(chamadosState.abertos, "Nenhum chamado em aberto."));
  return card;
}

// Faixa de cor do score NPS: 0-6 detrator, 7-8 neutro, 9-10 promotor (escala
// oficial Wootric/NPS).
const FICHA_WOOTRIC_POR_PAGINA = 5;

function classeScoreWootric(score) {
  if (score <= 6) return "wootric-score-detrator";
  if (score <= 8) return "wootric-score-neutro";
  return "wootric-score-promotor";
}

function construirLinhaAvaliacaoWootric(avaliacao) {
  const classeScore = classeScoreWootric(avaliacao.score);
  const linha = document.createElement("div");
  linha.className = `ficha-wootric-item ${classeScore}`;

  const topo = document.createElement("div");
  topo.className = "ficha-wootric-topo";
  const score = document.createElement("span");
  score.className = `ficha-wootric-score ${classeScore}`;
  score.textContent = avaliacao.score;
  const unidade = document.createElement("span");
  unidade.className = "ficha-wootric-score-unidade";
  unidade.textContent = "/10";
  score.appendChild(unidade);
  topo.appendChild(score);
  const data = document.createElement("span");
  data.className = "ficha-wootric-data";
  data.textContent = formatarDataHoraChamado(avaliacao.created_at) || "Data não informada";
  topo.appendChild(data);
  linha.appendChild(topo);

  const texto = document.createElement("p");
  texto.className = "ficha-wootric-comentario";
  texto.textContent = (avaliacao.text || "").trim() || "O cliente não deixou comentário.";
  linha.appendChild(texto);

  return linha;
}

// "Avaliações NPS" da Visão Geral — null enquanto carrega (chega em segundo
// plano, ver carregarWootricFicha), "erro" se a API da Wootric falhou. Sem
// nenhuma avaliação o card aparece mesmo assim, com "Cliente nunca avaliou"
// (decisão da usuária, 2026-12-08).
function construirFichaWootricCard(wootricState) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-wootric";
  const h = document.createElement("h3");

  if (wootricState === null) {
    h.textContent = "Avaliações NPS";
    card.appendChild(h);
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Carregando...";
    card.appendChild(p);
    return card;
  }
  if (wootricState === "erro") {
    h.textContent = "Avaliações NPS";
    card.appendChild(h);
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Não foi possível carregar as avaliações da Wootric agora.";
    card.appendChild(p);
    return card;
  }
  if (!wootricState.length) {
    h.textContent = "Avaliações NPS";
    card.appendChild(h);
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Cliente nunca avaliou";
    card.appendChild(p);
    return card;
  }
  h.textContent = `Avaliações NPS (${wootricState.length})`;
  card.appendChild(h);

  const totalPaginas = Math.max(1, Math.ceil(wootricState.length / FICHA_WOOTRIC_POR_PAGINA));
  fichaWootricPagina = Math.min(Math.max(0, fichaWootricPagina), totalPaginas - 1);
  const inicio = fichaWootricPagina * FICHA_WOOTRIC_POR_PAGINA;
  const pagina = wootricState.slice(inicio, inicio + FICHA_WOOTRIC_POR_PAGINA);

  const lista = document.createElement("div");
  lista.className = "ficha-wootric-lista";
  pagina.forEach((a) => lista.appendChild(construirLinhaAvaliacaoWootric(a)));
  card.appendChild(lista);

  if (totalPaginas > 1) {
    const paginacao = document.createElement("div");
    paginacao.className = "conversor-edicao-paginacao";
    const anterior = document.createElement("button");
    anterior.className = "btn-secondary";
    anterior.textContent = "← Anterior";
    anterior.disabled = fichaWootricPagina === 0;
    anterior.addEventListener("click", () => {
      fichaWootricPagina -= 1;
      mostrarFichaAba(fichaAbaAtual);
    });
    paginacao.appendChild(anterior);
    const info = document.createElement("span");
    info.textContent = `Página ${fichaWootricPagina + 1} de ${totalPaginas}`;
    paginacao.appendChild(info);
    const proxima = document.createElement("button");
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima →";
    proxima.disabled = fichaWootricPagina + 1 >= totalPaginas;
    proxima.addEventListener("click", () => {
      fichaWootricPagina += 1;
      mostrarFichaAba(fichaAbaAtual);
    });
    paginacao.appendChild(proxima);
    card.appendChild(paginacao);
  }

  return card;
}

// Ícone por tipo de alerta (mesmo "rotulo" usado em coletarFichaAlertas) —
// só decoração, não é dado novo: ajuda a reconhecer o tipo de pendência de
// longe, igual aos ícones dos cards de contato.
const ICONES_ALERTA = {
  "Marco atrasado": '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l3 2"></path><path d="M9 3h6"></path></svg>',
  "Implantação parada": '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M10 9v6"></path><path d="M14 9v6"></path></svg>',
  "Momento do cliente": '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="7" r="4"></circle><path d="M4 21v-1a7 7 0 0 1 10-6.33"></path><path d="M16 15l5 5M21 15l-5 5"></path></svg>',
};

// Sem pendência nenhuma, o painel inteiro some da Visão Geral — não faz
// sentido ocupar espaço só pra dizer que está tudo bem.
function construirFichaAlertasCard(implantacao, migracao) {
  const alertas = coletarFichaAlertas(implantacao, migracao);
  if (!alertas.length) return null;

  const card = document.createElement("div");
  card.className = "ficha-painel ficha-alertas";
  const h = document.createElement("h3");
  h.innerHTML = '<span class="ficha-alertas-icone"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"></path><path d="M12 17h.01"></path><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path></svg></span>';
  const hTexto = document.createElement("span");
  hTexto.textContent = "Atenção";
  h.appendChild(hTexto);
  card.appendChild(h);
  // Cada alerta vira um card no mesmo padrão dos contatos da Visão Geral.
  const grade = document.createElement("div");
  grade.className = "ficha-alertas-grade";
  alertas.forEach(({ rotulo, texto, severidade }) => {
    const item = document.createElement("div");
    item.className = `ficha-contato-card ficha-alerta-card ficha-alerta-card-${severidade || "vermelho"}`;
    const r = document.createElement("div");
    r.className = "ficha-contato-rotulo";
    r.innerHTML = `<span class="ficha-alerta-rotulo-icone">${ICONES_ALERTA[rotulo] || ""}</span>`;
    const rTexto = document.createElement("span");
    rTexto.textContent = rotulo;
    r.appendChild(rTexto);
    const t = document.createElement("div");
    t.className = "ficha-alerta-texto";
    t.textContent = texto;
    item.appendChild(r);
    item.appendChild(t);
    grade.appendChild(item);
  });
  card.appendChild(grade);
  if (implantacaoAtrasada(implantacao)) card.appendChild(construirBlocoMotivoAtraso(implantacao));
  return card;
}

// Motivo do atraso (árvore de decisão do Playbook): mostra o motivo + ação
// sugerida quando já tem; senão (ou ao clicar em Alterar) pede o motivo.
function construirBlocoMotivoAtraso(implantacao) {
  const bloco = document.createElement("div");
  bloco.className = "motivo-atraso";
  const atual = motivoAtrasoAtual(implantacao);

  function mostrarResumo(m) {
    bloco.innerHTML = "";
    const info = MOTIVOS_ATRASO[m.motivo];
    const linha = document.createElement("div");
    linha.className = "motivo-atraso-linha";
    linha.innerHTML = "<strong>Motivo do atraso:</strong> ";
    linha.appendChild(document.createTextNode(info.rotulo));
    const btnAlterar = document.createElement("button");
    btnAlterar.type = "button";
    btnAlterar.className = "btn-link-inline";
    btnAlterar.textContent = "Alterar";
    btnAlterar.addEventListener("click", () => mostrarFormulario(m));
    linha.appendChild(btnAlterar);
    bloco.appendChild(linha);
    const acao = document.createElement("div");
    acao.className = "motivo-atraso-acao";
    acao.textContent = `Ação sugerida: ${info.acao}`;
    bloco.appendChild(acao);
    if (m.obs) {
      const obs = document.createElement("div");
      obs.className = "motivo-atraso-meta";
      obs.textContent = `Obs.: ${m.obs}`;
      bloco.appendChild(obs);
    }
    const meta = document.createElement("div");
    meta.className = "motivo-atraso-meta";
    meta.textContent = `Registrado${m.por ? ` por ${m.por}` : ""} em ${formatarDataBRSimples(m.em) || m.em}`;
    bloco.appendChild(meta);
  }

  function mostrarFormulario(m) {
    bloco.innerHTML = "";
    const rotulo = document.createElement("div");
    rotulo.className = "motivo-atraso-linha";
    rotulo.innerHTML = "<strong>Por que o cliente não está avançando?</strong>";
    bloco.appendChild(rotulo);
    const form = document.createElement("div");
    form.className = "motivo-atraso-form";
    const select = document.createElement("select");
    select.innerHTML = '<option value="">Escolha o motivo...</option>';
    Object.entries(MOTIVOS_ATRASO).forEach(([valor, info]) => {
      const opt = document.createElement("option");
      opt.value = valor;
      opt.textContent = info.rotulo;
      select.appendChild(opt);
    });
    select.value = m ? m.motivo : "";
    const obs = document.createElement("input");
    obs.type = "text";
    obs.placeholder = "Observação (opcional)";
    obs.maxLength = 300;
    obs.value = m ? (m.obs || "") : "";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-primary";
    btn.textContent = "Salvar";
    const dica = document.createElement("div");
    dica.className = "motivo-atraso-acao";
    const atualizarDica = () => {
      const info = MOTIVOS_ATRASO[select.value];
      dica.textContent = info ? `Ação sugerida: ${info.acao}` : "";
    };
    select.addEventListener("change", atualizarDica);
    atualizarDica();
    btn.addEventListener("click", async () => {
      if (!select.value) return alert("Escolha o motivo.");
      btn.disabled = true;
      try {
        const r = await fetch(`/api/clientes/${implantacao.id}/motivo-atraso`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ motivo: select.value, obs: obs.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
        implantacao.motivo_atraso = data.motivo_atraso;
        // Mantém a lista da Implantação/busca em dia sem reler do servidor.
        const noCache = implantacaoClientesCache.find((c) => c.id === implantacao.id);
        if (noCache) noCache.motivo_atraso = data.motivo_atraso;
        mostrarResumo(data.motivo_atraso);
      } catch (err) {
        alert(`Erro ao salvar: ${String(err)}`);
      } finally {
        btn.disabled = false;
      }
    });
    form.appendChild(select);
    form.appendChild(obs);
    form.appendChild(btn);
    bloco.appendChild(form);
    bloco.appendChild(dica);
    if (m) {
      const cancelar = document.createElement("button");
      cancelar.type = "button";
      cancelar.className = "btn-link-inline";
      cancelar.textContent = "Cancelar";
      cancelar.addEventListener("click", () => mostrarResumo(m));
      bloco.appendChild(cancelar);
    }
  }

  if (atual) mostrarResumo(atual); else mostrarFormulario(null);
  return bloco;
}

// "Resumo do cliente" — mesmos dados do grid antigo, só que agora com título
// próprio e emparelhado com a sidebar de Tarefas (construirFichaTarefasPainel).
// Agrupado em seções com subtítulo (em vez de um info-grid só) — dá a
// hierarquia de formulário/ficha de ERP que o dado pede: identificação
// separada de comercial, sem misturar tudo num grid só.
function construirFichaResumoCard(implantacao, migracao) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-dados-cadastrais";
  const h = document.createElement("h3");
  h.textContent = "Dados cadastrais";
  card.appendChild(h);

  if (implantacao) {
    const gridId = document.createElement("div");
    gridId.className = "info-grid";
    gridId.appendChild(criarInfoItem("IdCentral", implantacao.idcentral));
    gridId.appendChild(criarInfoItem(emImplantacao(implantacao) ? "Implantador" : "CS de onboarding", responsavelExibido(implantacao)));
    card.appendChild(gridId);

    // Resto é da jornada de Implantação (data de entrada, objetivo, valor de
    // contrato...) — não existe pra um cliente que só tem Migração.
    if (implantacao.tem_implantacao !== false) {
      const h4 = document.createElement("h4");
      h4.textContent = "Comercial";
      card.appendChild(h4);
      const gridComercial = document.createElement("div");
      gridComercial.className = "info-grid";
      gridComercial.appendChild(criarInfoItem("Vendedor", implantacao.vendedor));
      gridComercial.appendChild(criarInfoItem("Data de entrada", implantacao.data_entrada));
      const dias = diasDesdeEntrada(implantacao.data_entrada);
      gridComercial.appendChild(criarInfoItem("Dias desde a entrada", dias === null ? "" : `${dias} dia${dias === 1 ? "" : "s"}`));
      const diasSemAcao = diasSemAtividade(implantacao);
      gridComercial.appendChild(criarInfoItem("Dias sem atividade", diasSemAcao === null ? "Sem registro" : `${diasSemAcao} dia${diasSemAcao === 1 ? "" : "s"}`));
      gridComercial.appendChild(criarInfoItem("Valor de contrato", formatarMoeda(implantacao.valor_contrato)));
      gridComercial.appendChild(criarInfoItem("Objetivos de implantação", textoObjetivosImplantacao(implantacao)));
      card.appendChild(gridComercial);
    }
  }
  if (migracao) {
    const h4 = document.createElement("h4");
    h4.textContent = "Migração";
    card.appendChild(h4);
    const gridMigracao = document.createElement("div");
    gridMigracao.className = "info-grid";
    gridMigracao.appendChild(criarInfoItem("Plataforma de origem", migracao.plataforma_origem));
    card.appendChild(gridMigracao);
  }
  return card;
}

// "Tarefas concluídas" do painel de Tarefas da Ficha — mesmo padrão da
// Central de tarefas da Minha Conta: abre num modal em vez de expandir
// inline na sidebar (que é estreita pra caber uma lista grande).
function renderizarFichaTarefasConcluidas(concluidas, aoMudar) {
  const container = el("ficha-tarefas-concluidas-lista");
  container.innerHTML = "";
  container.appendChild(construirListaTarefas(concluidas, {
    compacta: true,
    mostrarResponsavel: true,
    aoMudar,
    aoClicar: (t) => abrirDetalhesTarefa(t, aoMudar),
  }));
}

function abrirFichaTarefasConcluidas(concluidas, aoMudar) {
  renderizarFichaTarefasConcluidas(concluidas, aoMudar);
  el("overlay-ficha-tarefas-concluidas").classList.remove("hidden");
}

el("ficha-tarefas-concluidas-fechar").addEventListener("click", () =>
  el("overlay-ficha-tarefas-concluidas").classList.add("hidden"));

// Sidebar de Tarefas da Visão Geral — mesmo conceito visual do painel de
// Tarefas de "Minha Conta" (reaproveita as classes .minha-conta-*): lista
// compacta, poucas tarefas por padrão, "Ver mais" pra pendentes extras e pra
// concluídas, sem nunca ocupar a largura toda da tela.
function construirFichaTarefasPainel(implantacao) {
  const painel = document.createElement("div");
  painel.className = "minha-conta-painel-tarefas ficha-painel-tarefas";

  const topo = document.createElement("div");
  topo.className = "minha-conta-tarefas-topo";
  const h = document.createElement("h3");
  h.textContent = "Tarefas";
  const badge = document.createElement("span");
  badge.className = "minha-conta-tarefas-badge";
  badge.textContent = "0";
  h.appendChild(badge);
  topo.appendChild(h);
  const btnNova = document.createElement("button");
  btnNova.type = "button";
  btnNova.className = "btn-primary";
  btnNova.textContent = "+ Nova tarefa";
  topo.appendChild(btnNova);
  painel.appendChild(topo);

  const lista = document.createElement("div");
  lista.className = "minha-conta-tarefas-lista";
  painel.appendChild(lista);

  const btnMaisPendentes = document.createElement("button");
  btnMaisPendentes.type = "button";
  btnMaisPendentes.className = "minha-conta-link-concluidas hidden";
  painel.appendChild(btnMaisPendentes);

  const btnConcluidas = document.createElement("button");
  btnConcluidas.type = "button";
  btnConcluidas.className = "minha-conta-link-concluidas hidden";
  painel.appendChild(btnConcluidas);

  const LIMITE_INICIAL = 4;
  let mostrarTodasPendentes = false;
  let concluidasAtuais = [];

  const recarregar = async () => {
    lista.innerHTML = '<p class="placeholder">Carregando...</p>';
    try {
      const r = await fetch(`/api/tarefas?cliente_id=${encodeURIComponent(implantacao.id)}`);
      const data = await parseJsonResponse(r);
      lista.innerHTML = "";
      if (!data.ok) {
        const p = document.createElement("p");
        p.className = "placeholder";
        p.textContent = `Erro: ${data.error || "falha ao carregar tarefas"}`;
        lista.appendChild(p);
        badge.textContent = "0";
        btnMaisPendentes.classList.add("hidden");
        btnConcluidas.classList.add("hidden");
        return;
      }

      const todas = data.tarefas || [];
      const pendentes = todas.filter((t) => !t.concluida);
      const concluidas = todas.filter((t) => t.concluida);
      concluidasAtuais = concluidas;
      badge.textContent = String(pendentes.length);

      if (!todas.length) {
        const p = document.createElement("p");
        p.className = "placeholder";
        p.textContent = "Nenhuma tarefa.";
        lista.appendChild(p);
        btnMaisPendentes.classList.add("hidden");
        btnConcluidas.classList.add("hidden");
        return;
      }

      const pendentesVisiveis = mostrarTodasPendentes ? pendentes : pendentes.slice(0, LIMITE_INICIAL);
      if (pendentesVisiveis.length) {
        lista.appendChild(construirListaTarefas(pendentesVisiveis, {
          compacta: true,
          mostrarResponsavel: true,
          aoMudar: recarregar,
          aoClicar: (t) => abrirDetalhesTarefa(t, recarregar),
        }));
      } else {
        const p = document.createElement("p");
        p.className = "placeholder";
        p.textContent = "Nenhuma tarefa pendente.";
        lista.appendChild(p);
      }

      const restantes = mostrarTodasPendentes ? 0 : Math.max(0, pendentes.length - LIMITE_INICIAL);
      if (restantes) {
        btnMaisPendentes.textContent = `Ver mais ${restantes} pendente${restantes === 1 ? "" : "s"}`;
        btnMaisPendentes.classList.remove("hidden");
      } else {
        btnMaisPendentes.classList.add("hidden");
      }

      if (concluidas.length) {
        btnConcluidas.textContent = `Ver tarefas concluídas (${concluidas.length})`;
        btnConcluidas.classList.remove("hidden");
        if (!el("overlay-ficha-tarefas-concluidas").classList.contains("hidden")) {
          renderizarFichaTarefasConcluidas(concluidasAtuais, recarregar);
        }
      } else {
        btnConcluidas.classList.add("hidden");
        el("overlay-ficha-tarefas-concluidas").classList.add("hidden");
      }
    } catch (err) {
      lista.innerHTML = "";
    }
  };

  btnNova.addEventListener("click", () => abrirModalTarefa({ clienteId: implantacao.id, aoSalvar: recarregar }));
  btnMaisPendentes.addEventListener("click", () => { mostrarTodasPendentes = true; recarregar(); });
  btnConcluidas.addEventListener("click", () => abrirFichaTarefasConcluidas(concluidasAtuais, recarregar));

  recarregar();
  return painel;
}

// Progresso — Marcos (compacto: barra de 5 segmentos + uma linha de texto)
// só em Implantação e Onboarding; em Ongoing os marcos não aparecem mais na
// Visão Geral (decisão da usuária, 2026-12-08). Migração segue com o stepper.
function marcosVisiveisNaVisaoGeral(implantacao) {
  return clienteUsaMarcos(implantacao) && chaveFaseExibida(implantacao) !== "ongoing";
}

function construirMarcosCompacto(implantacao) {
  const marcos = IMPLANTACAO_ETAPAS_ORDEM.filter((e) => e !== "concluido");
  const concluido = implantacao.etapa === "concluido";
  const idxAtual = concluido ? marcos.length : marcos.indexOf(implantacao.etapa);
  const atrasado = !concluido && implantacaoAtrasada(implantacao);

  const bloco = document.createElement("div");
  bloco.className = "ficha-progresso-bloco marcos-compacto";

  const topo = document.createElement("div");
  topo.className = "marcos-compacto-topo";
  const titulo = document.createElement("span");
  titulo.className = "marcos-compacto-titulo";
  titulo.textContent = "Marcos";
  const contagem = document.createElement("span");
  contagem.className = "marcos-compacto-contagem";
  contagem.textContent = concluido ? `${marcos.length} de ${marcos.length}` : `${Math.max(idxAtual, 0) + 1} de ${marcos.length}`;
  topo.append(titulo, contagem);

  const barra = document.createElement("div");
  barra.className = "marcos-compacto-barra";
  barra.setAttribute("role", "img");
  marcos.forEach((etapa, idx) => {
    const seg = document.createElement("span");
    seg.className = "marcos-compacto-seg"
      + (idx < idxAtual ? " feito" : "")
      + (idx === idxAtual ? (atrasado ? " atual atrasado" : " atual") : "");
    seg.title = nomeCompletoMarco(etapa);
    barra.appendChild(seg);
  });

  const linha = document.createElement("div");
  linha.className = "marcos-compacto-linha";
  const texto = document.createElement("span");
  if (concluido) {
    texto.textContent = "Todos os marcos concluídos";
  } else {
    const info = IMPLANTACAO_MARCOS_INFO[implantacao.etapa];
    const partes = [info ? info.nome : nomeCurtoEtapaImplantacao(implantacao.etapa)];
    const diff = diasAtrasoImplantacao(implantacao);
    if (diff !== null) {
      if (diff > 0) partes.push(`atrasado há ${diff} dia${diff === 1 ? "" : "s"}`);
      else if (diff === 0) partes.push("vence hoje");
      else partes.push(`vence em ${-diff} dia${diff === -1 ? "" : "s"}`);
    }
    texto.textContent = partes.join(" · ");
    if (atrasado) texto.className = "atrasado";
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-link-inline";
  btn.textContent = "Abrir →";
  btn.addEventListener("click", () => mostrarFichaAba("marcos"));
  linha.append(texto, btn);

  barra.setAttribute("aria-label", `Marcos: ${contagem.textContent}. ${texto.textContent}`);
  bloco.append(topo, barra, linha);
  return bloco;
}

function construirFichaProgressoCard(implantacao, migracao) {
  const temMarcos = marcosVisiveisNaVisaoGeral(implantacao);
  if (!temMarcos && !migracao) return null;
  const card = document.createElement("div");
  card.className = "ficha-painel";
  const h = document.createElement("h3");
  h.textContent = "Progresso";
  card.appendChild(h);

  if (temMarcos) card.appendChild(construirMarcosCompacto(implantacao));

  if (migracao) {
    const bloco = document.createElement("div");
    bloco.className = "ficha-progresso-bloco";
    const titulo = document.createElement("div");
    titulo.className = "ficha-progresso-titulo";
    const h4 = document.createElement("h4");
    h4.textContent = "Migração";
    titulo.appendChild(h4);
    if (migracao.percentual_migracao) {
      const pct = document.createElement("span");
      pct.className = "ficha-progresso-pct";
      pct.textContent = `${migracao.percentual_migracao}%`;
      titulo.appendChild(pct);
    }
    bloco.appendChild(titulo);
    bloco.appendChild(construirStepper(MIGRACAO_ETAPAS_ORDEM, MIGRACAO_ETAPA_LABELS, migracao.etapa));
    card.appendChild(bloco);
  }

  return card;
}

// Status compacto da Credencial SSX, na Visão Geral (uma linha, sem cartão
// grande) — só cadastro (admin-only); autenticar e usar a credencial (Consulta,
// Importação) saíram da Ficha e agora vivem na Central de Importação SSX, que
// lê esse mesmo cadastro pelos Logins salvos.
function construirFichaCredencialCompacta(idcentral, credencialConfigurada, credencialLogin) {
  const wrap = document.createElement("div");
  wrap.className = "ficha-operacional-bloco";

  const linha = document.createElement("div");
  linha.className = "credencial-compacta";

  const status = document.createElement("span");
  if (!credencialConfigurada) {
    status.className = "credencial-compacta-erro";
    status.textContent = "🔴 Credencial SSX — Não cadastrada";
  } else {
    status.className = "credencial-compacta-ok";
    status.textContent = "🟢 Credencial SSX — Cadastrada";
  }
  linha.appendChild(status);

  if (USUARIO_PERFIL_ATUAL === "adm" && credencialLogin) {
    const loginTxt = document.createElement("span");
    loginTxt.className = "ficha-credencial-login";
    loginTxt.textContent = credencialLogin;
    linha.appendChild(loginTxt);
  }

  if (USUARIO_PERFIL_ATUAL === "adm") {
    const btnEditar = document.createElement("button");
    btnEditar.type = "button";
    btnEditar.className = "btn-secondary";
    btnEditar.textContent = credencialConfigurada ? "Editar credencial" : "Cadastrar credencial";
    btnEditar.addEventListener("click", () => abrirModalFichaCredencial(idcentral, credencialLogin || ""));
    linha.appendChild(btnEditar);
  }

  wrap.appendChild(linha);
  return wrap;
}

// Bloco de menor prioridade visual (recolhível) com credencial + indicadores
// da planilha de CS — informação técnica/operacional que nem sempre precisa
// estar aberta, mas continua disponível sem sumir da tela.
// `incluirCredencial` = false na Visão Geral: a credencial SSX fica só na
// sub-aba Informações do Cliente (ficha cadastral). Sem credencial e sem
// indicadores da planilha, o card não tem conteúdo e volta null.
function construirFichaOperacionalCard(idcentral, implantacao, credencialConfigurada, credencialLogin, incluirCredencial = true) {
  const indicadores = construirFichaIndicadoresPlanilha(implantacao, true);
  if (!incluirCredencial && !indicadores) return null;
  const det = document.createElement("details");
  det.className = "ficha-painel ficha-operacional";
  det.open = true;
  const summary = document.createElement("summary");
  summary.textContent = "Informações operacionais";
  det.appendChild(summary);

  if (incluirCredencial) det.appendChild(construirFichaCredencialCompacta(idcentral, credencialConfigurada, credencialLogin));
  if (indicadores) det.appendChild(indicadores);

  return det;
}

// Indicadores que só existem depois de uma Sincronizar Planilha (Ferramentas
// Auxiliares) — cliente que nunca sincronizou não tem "dados_planilha" no
// cadastro, então a seção simplesmente não aparece (null, nada de placeholder
// vazio). Valor "-" da planilha (célula sem preenchimento) também não conta
// como dado de verdade, então não vira item aqui. `incluirLocalizacao` fica
// false na Ficha cadastral, que já mostra Estado/Cidade na própria seção.
// Itens [rótulo, valor] dos indicadores da planilha de CS (null = nenhum).
// Usado pelo card em JS (abaixo) e pela Visão Geral em React.
function itensIndicadoresPlanilha(implantacao, incluirLocalizacao) {
  if (!implantacao || !implantacao.dados_planilha) return null;
  const dp = implantacao.dados_planilha;
  const valorUtil = (v) => (v && v !== "-" ? v : null);
  const itensIndicadores = [
    ["Cidade/Estado", incluirLocalizacao ? ([implantacao.cidade, implantacao.estado].filter(Boolean).join(" - ") || null) : null],
    ["% Veículos desatualizados", valorUtil(dp["9 - % veiculos desatualizados"])],
    ["Rastreadores desatualizados", valorUtil(dp["10 - Rasteadores desatualizados"])],
    ["Último boleto", valorUtil(dp["6 - Ultimo boleto"])],
    ["Consumo", valorUtil(dp["57 - consumo"])],
    ["Delta uso x paga", valorUtil(dp["Delta Uso x paga"])],
    ["Dias desde último contato (planilha)", (() => {
      const d = valorUtil(dp["13 - Dias do ultimo contato"]);
      return d === null ? null : `${d} dia${d === "1" ? "" : "s"}`;
    })()],
  ].filter(([, valor]) => valor !== null);
  return itensIndicadores.length ? itensIndicadores : null;
}

function construirFichaIndicadoresPlanilha(implantacao, incluirLocalizacao) {
  const itensIndicadores = itensIndicadoresPlanilha(implantacao, incluirLocalizacao);
  if (!itensIndicadores) return null;

  const secIndicadores = document.createElement("div");
  secIndicadores.className = "ficha-operacional-bloco";
  const hInd = document.createElement("h4");
  hInd.textContent = "Indicadores (planilha de CS)";
  secIndicadores.appendChild(hInd);
  const gridInd = document.createElement("div");
  gridInd.className = "info-grid";
  itensIndicadores.forEach(([label, valor]) => gridInd.appendChild(criarInfoItem(label, valor)));
  secIndicadores.appendChild(gridInd);
  return secIndicadores;
}

// --- DOCUMENTOS DA FICHA (ficha de entrada assinada, contrato) ---
// PDF anexado ao cadastro — guardado em base64 no Postgres (mesmo padrão da
// foto de perfil), sem servidor de arquivo próprio. Chaves iguais a
// TIPOS_DOCUMENTO_CLIENTE em app.py.
const TIPOS_DOCUMENTO_CLIENTE = [
  ["ficha_entrada", "Ficha de entrada"],
  ["contrato", "Contrato"],
];
const DOCUMENTO_CLIENTE_MAX_BYTES = 12 * 1024 * 1024;
const ICONE_PDF_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path></svg>';

function formatarTamanhoArquivo(bytes) {
  bytes = Number(bytes) || 0;
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function enviarDocumentoFicha(implantacao, tipo, rotulo, arquivo) {
  if (arquivo.type !== "application/pdf") return alert("Envie um arquivo em PDF.");
  if (arquivo.size > DOCUMENTO_CLIENTE_MAX_BYTES) return alert("Esse PDF é muito grande — envie um arquivo de até 12MB.");
  const leitor = new FileReader();
  leitor.onload = async () => {
    try {
      const r = await fetch(`/api/clientes/${implantacao.id}/documentos/${tipo}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome_arquivo: arquivo.name, conteudo: leitor.result, tamanho: arquivo.size }),
      });
      const data = await parseJsonResponse(r);
      if (!data.ok) return alert(`Erro ao enviar "${rotulo}": ${data.error || "falha desconhecida"}`);
      fichaClienteAtual.documentos = { ...(fichaClienteAtual.documentos || {}), [tipo]: data.documento };
      mostrarFichaAba(fichaAbaAtual);
    } catch (err) {
      alert(`Erro ao enviar "${rotulo}": ${String(err)}`);
    }
  };
  leitor.onerror = () => alert("Não foi possível ler esse arquivo.");
  leitor.readAsDataURL(arquivo);
}

async function removerDocumentoFicha(implantacao, tipo, rotulo) {
  if (!confirm(`Remover o PDF de "${rotulo}" deste cliente?`)) return;
  try {
    const r = await fetch(`/api/clientes/${implantacao.id}/documentos/${tipo}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao remover: ${data.error || "falha desconhecida"}`);
    const documentos = { ...(fichaClienteAtual.documentos || {}) };
    delete documentos[tipo];
    fichaClienteAtual.documentos = documentos;
    mostrarFichaAba(fichaAbaAtual);
  } catch (err) {
    alert(`Erro ao remover: ${String(err)}`);
  }
}

function construirFichaDocumentoLinha(implantacao, tipo, rotulo, meta) {
  const linha = document.createElement("div");
  linha.className = "ficha-documento-linha";

  const info = document.createElement("div");
  info.className = "ficha-documento-info";
  const topo = document.createElement("div");
  topo.className = "ficha-documento-topo";
  topo.innerHTML = ICONE_PDF_SVG;
  const r = document.createElement("span");
  r.textContent = rotulo;
  topo.appendChild(r);
  info.appendChild(topo);

  const status = document.createElement("div");
  status.className = "ficha-documento-status" + (meta ? "" : " ficha-documento-vazio");
  status.textContent = meta
    ? `${meta.nome_arquivo} · ${formatarTamanhoArquivo(meta.tamanho)} · enviado em ${meta.enviado_em}${meta.enviado_por ? ` por ${meta.enviado_por}` : ""}`
    : "Nenhum arquivo enviado";
  info.appendChild(status);
  linha.appendChild(info);

  const acoes = document.createElement("div");
  acoes.className = "ficha-documento-acoes";

  if (meta) {
    const btnVer = document.createElement("a");
    btnVer.className = "btn-secondary";
    btnVer.textContent = "Ver";
    btnVer.href = `/api/clientes/${implantacao.id}/documentos/${tipo}/arquivo`;
    btnVer.target = "_blank";
    btnVer.rel = "noopener";
    acoes.appendChild(btnVer);
  }

  if (USUARIO_PERFIL_ATUAL !== "visualizacao") {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf";
    input.className = "hidden";
    input.addEventListener("change", () => {
      const arquivo = input.files[0];
      input.value = "";
      if (arquivo) enviarDocumentoFicha(implantacao, tipo, rotulo, arquivo);
    });
    const btnEnviar = document.createElement("button");
    btnEnviar.type = "button";
    btnEnviar.className = "btn-secondary";
    btnEnviar.textContent = meta ? "Substituir" : "Enviar PDF";
    btnEnviar.addEventListener("click", () => input.click());
    acoes.appendChild(btnEnviar);
    acoes.appendChild(input);

    if (meta) {
      const btnRemover = document.createElement("button");
      btnRemover.type = "button";
      btnRemover.className = "btn-danger-outline btn-sm";
      btnRemover.textContent = "Remover";
      btnRemover.addEventListener("click", () => removerDocumentoFicha(implantacao, tipo, rotulo));
      acoes.appendChild(btnRemover);
    }
  }

  linha.appendChild(acoes);
  return linha;
}

// Card de Documentos — ficha de entrada assinada + contrato, únicos 2 tipos
// hoje (ver TIPOS_DOCUMENTO_CLIENTE). Sem implantação não tem cliente_id pra
// anexar nada, então o card nem aparece (ver chamada em "informacoes").
function construirFichaDocumentosCard(implantacao, documentos) {
  const card = document.createElement("div");
  card.className = "ficha-painel";
  const h = document.createElement("h3");
  h.textContent = "Documentos";
  card.appendChild(h);
  const lista = document.createElement("div");
  lista.className = "ficha-documentos-lista";
  TIPOS_DOCUMENTO_CLIENTE.forEach(([tipo, rotulo]) => {
    lista.appendChild(construirFichaDocumentoLinha(implantacao, tipo, rotulo, (documentos || {})[tipo] || null));
  });
  card.appendChild(lista);
  return card;
}

// --- FICHA CADASTRAL (sub-aba "Informações do Cliente" da Visão Geral) ---
// Ficha do cliente no formato CRM/ERP: mesmas seções e campos do formulário
// de cadastro (modal Adicionar/Editar cliente), em modo leitura por padrão.
// Um botão "Editar" põe a PÁGINA TODA em modo edição (decisão da usuária,
// sem lápis por seção) e "Salvar alterações" grava tudo de uma vez pelo
// mesmo PUT /api/clientes/<id> do modal (que já trava IdCentral/Código
// IdCentral pra quem não é admin). Fora do modo edição nada é editável.
//
// O rascunho vive aqui (fichaCadastroEdicao), não nos inputs: a Visão Geral
// pode ser redesenhada por outros motivos e o que foi digitado não pode
// sumir nesses redesenhos.
let fichaCadastroEdicao = null; // { clienteId, valores, original, migracaoAtiva, salvando }

// Campos que contam no indicador "Cadastro" — todos opcionais no cadastro
// (só o IdCentral é obrigatório); o indicador é só informativo. Flag fica
// de fora (vazio = sem flag, que é o estado bom).
const FICHA_CADASTRO_CAMPOS_COMPLETUDE = [
  ["cliente", "Nome"], ["data_entrada", "Data de entrada"], ["persona", "Persona"],
  ["csm", "Responsável (CSM)"], ["vendedor", "Consultor Comercial"],
  ["decisor_nome", "Nome do Decisor"], ["decisor_whatsapp", "WhatsApp do Decisor"],
  ["valor_contrato", "Valor de contrato"], ["momento", "Momento do Cliente"],
  ["estado", "Estado"], ["cidade", "Cidade"],
];

// Endereço principal (+ estado/cidade) e de correspondência — mesmos nomes
// das colunas (ver documento_endereco.py).
const FICHA_CAMPOS_ENDERECO = [
  "endereco_cep", "endereco_logradouro", "endereco_numero", "endereco_complemento", "endereco_bairro",
  "corresp_cep", "corresp_logradouro", "corresp_numero", "corresp_complemento", "corresp_bairro",
  "corresp_cidade", "corresp_estado",
];
const FICHA_CAMPOS_CORRESP = FICHA_CAMPOS_ENDERECO.filter((k) => k.startsWith("corresp_"));

function formatarCnpj(valor) {
  const d = String(valor || "").replace(/\D/g, "").slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function formatarCep(valor) {
  const d = String(valor || "").replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

function temEnderecoCorrespondencia(valores) {
  return FICHA_CAMPOS_CORRESP.some((k) => String(valores[k] || "").trim());
}

// "Objetivo" do cliente (2026-12-08) = títulos dos objetivos de implantação
// (aba Implantação), sem o objetivo universal "IMPLANTAÇÃO". Só leitura: o
// campo livre antigo (clientes.objetivo) saiu da ficha e não é mais editado aqui.
function titulosObjetivosImplantacao(implantacao) {
  return (implantacao?.objetivos_implantacao_detalhados || [])
    .filter((o) => !o.universal && String(o.nome || "").trim())
    .map((o) => o.nome.trim());
}

function textoObjetivosImplantacao(implantacao) {
  const titulos = titulosObjetivosImplantacao(implantacao);
  return titulos.length ? titulos.join(" · ") : "Nenhum objetivo de implantação cadastrado";
}

function fichaCadastroMigracaoAtiva(migracoes) {
  return (migracoes || []).find((m) => m.status === "em_andamento") || null;
}

function valoresFichaCadastro(c, migracaoAtiva) {
  return {
    cliente: c.cliente || "",
    idcentral: c.idcentral || "",
    codigo_idcentral: c.codigo_idcentral || "",
    base_ssx: c.base_ssx || "",
    data_entrada: c.data_entrada || "",
    persona: c.persona || "",
    csm: c.csm || "",
    implantador: c.implantador || "",
    vendedor: c.vendedor || "",
    decisor_nome: c.decisor_nome || "",
    decisor_whatsapp: c.decisor_whatsapp || "",
    valor_contrato: Number(c.valor_contrato) ? String(c.valor_contrato) : "",
    valor_unitario_ur: c.valor_unitario_ur === null || c.valor_unitario_ur === undefined ? "" : String(c.valor_unitario_ur),
    objetivo: c.objetivo || "",
    momento: c.momento || "",
    estado: c.estado || "",
    cidade: c.cidade || "",
    // CNPJ e endereços (2026-12-08): o banco guarda só dígitos; aqui já formatado.
    cnpj: formatarCnpj(c.cnpj),
    ...Object.fromEntries(FICHA_CAMPOS_ENDERECO.map((k) => [k, k.endsWith("_cep") ? formatarCep(c[k]) : (c[k] || "")])),
    implantado: c.implantado ? "sim" : "nao",
    estagio: normalizarFase(c.estagio),
  };
}

function fichaCadastroEmEdicao(implantacao) {
  return !!(fichaCadastroEdicao && implantacao && fichaCadastroEdicao.clienteId === implantacao.id);
}

function fichaCadastroAlterado() {
  if (!fichaCadastroEdicao) return false;
  return JSON.stringify(fichaCadastroEdicao.valores) !== JSON.stringify(fichaCadastroEdicao.original);
}

// Chamado antes de sair da Visão Geral/da Ficha (ver podeSairDaAbaFicha) e
// ao trocar de sub-aba — o rascunho só existe em memória.
function confirmarDescartarFichaCadastro() {
  if (!fichaCadastroEdicao) return true;
  if (fichaCadastroEdicao.salvando) {
    alert("Aguarde o salvamento da ficha cadastral terminar.");
    return false;
  }
  if (fichaCadastroAlterado() && !confirm("Há alterações na ficha cadastral que ainda não foram salvas. Descartar?")) return false;
  fichaCadastroEdicao = null;
  return true;
}

function entrarEdicaoFichaCadastro(implantacao, migracoes) {
  const migracaoAtiva = fichaCadastroMigracaoAtiva(migracoes);
  const valores = valoresFichaCadastro(implantacao, migracaoAtiva);
  fichaCadastroEdicao = {
    clienteId: implantacao.id, valores, original: { ...valores }, migracaoAtiva, salvando: false,
    correspAberto: temEnderecoCorrespondencia(valores),
  };
  mostrarFichaAba(fichaAbaAtual);
}

function cancelarEdicaoFichaCadastro() {
  if (fichaCadastroEdicao?.salvando) return;
  if (fichaCadastroAlterado() && !confirm("Descartar as alterações feitas na ficha cadastral?")) return;
  fichaCadastroEdicao = null;
  mostrarFichaAba(fichaAbaAtual);
}

async function salvarFichaCadastro() {
  const ed = fichaCadastroEdicao;
  if (!ed || ed.salvando) return;
  const v = ed.valores;
  if (!v.idcentral.trim()) return alert("Informe o IdCentral do cliente.");
  if (!fichaCadastroAlterado()) {
    fichaCadastroEdicao = null;
    mostrarFichaAba(fichaAbaAtual);
    return;
  }
  // Mesmo payload do formulário do modal (formImplantacaoCliente) — o PUT
  // espera o cadastro completo, não só o que mudou.
  const payload = {
    idcentral: v.idcentral.trim(),
    cliente: v.cliente.trim(),
    data_entrada: v.data_entrada,
    objetivo: v.objetivo.trim(),
    valor_contrato: v.valor_contrato,
    // Health Score (fator Consumo x mínimo). Vazio = não informado.
    valor_unitario_ur: v.valor_unitario_ur,
    csm: v.csm.trim(),
    implantador: v.implantador.trim(),
    momento: v.momento,
    vendedor: v.vendedor.trim(),
    persona: v.persona,
    decisor_nome: v.decisor_nome.trim(),
    decisor_whatsapp: v.decisor_whatsapp.trim(),
    estado: v.estado,
    cidade: v.cidade.trim(),
    codigo_idcentral: v.codigo_idcentral.trim(),
    base_ssx: v.base_ssx.trim().toUpperCase(),
    estagio: v.estagio,
    cnpj: v.cnpj,
    // Correspondência removida na edição = manda tudo vazio (apaga).
    ...Object.fromEntries(FICHA_CAMPOS_ENDERECO.map((k) => [k,
      k.startsWith("corresp_") && !ed.correspAberto ? "" : String(v[k] || "").trim()])),
  };
  ed.salvando = true;
  mostrarFichaAba(fichaAbaAtual);
  try {
    const r = await fetch(`/api/clientes/${ed.clienteId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
      return;
    }
    // "Implantado" tem endpoint próprio (grava data/quem e histórico) — só
    // chama se mudou; recarregar=false porque a Ficha recarrega logo abaixo.
    if (v.implantado !== ed.original.implantado && !FASES_SEMPRE_IMPLANTADO.includes(v.estagio)) {
      await salvarImplantadoCliente({ id: ed.clienteId }, v.implantado === "sim", false);
    }
    fichaCadastroEdicao = null;
    // idcentral recém-salvo (um admin pode ter trocado nesta edição).
    await carregarFichaCliente(data.cliente.idcentral, fichaAbaAtual);
  } catch (err) {
    alert(`Erro ao salvar: ${String(err)}`);
  } finally {
    // Erro: continua em modo edição, com o rascunho intacto, pra tentar de novo.
    if (fichaCadastroEdicao === ed) {
      ed.salvando = false;
      mostrarFichaAba(fichaAbaAtual);
    }
  }
}

function opcoesDoSelectModal(select) {
  return Array.from(select.options).filter((o) => o.value).map((o) => ({ value: o.value, label: o.textContent }));
}

// Um campo da ficha: rótulo + valor (leitura) ou rótulo + input (edição).
// `campo`: { chave, rotulo, tipo, opcoes, query, exibir, travado, ajuda, full, placeholder }.
// `travado` (texto) = continua só leitura mesmo em modo edição, com o motivo
// como dica (ex.: IdCentral pra quem não é admin).
function construirFichaCadastroCampo(campo, valores, emEdicao) {
  const item = document.createElement("div");
  item.className = "ficha-cad-campo" + (campo.full ? " ficha-cad-campo-full" : "");
  const rot = document.createElement("label");
  rot.className = "ficha-cad-rotulo";
  rot.textContent = campo.rotulo;
  item.appendChild(rot);

  const valor = valores[campo.chave] ?? "";
  const editavel = emEdicao && !campo.travado && campo.tipo !== "leitura";
  if (!editavel) {
    const v = document.createElement("div");
    v.className = "ficha-cad-valor";
    const texto = campo.exibir ? campo.exibir(valor) : valor;
    if (texto === null || texto === undefined || texto === "") {
      v.classList.add("vazio");
      v.textContent = "—";
    } else {
      v.textContent = String(texto);
    }
    if (emEdicao && campo.travado) {
      v.classList.add("travado");
      const ajuda = document.createElement("small");
      ajuda.className = "ficha-cad-ajuda";
      ajuda.textContent = campo.travado;
      item.appendChild(v);
      item.appendChild(ajuda);
      return item;
    }
    item.appendChild(v);
    return item;
  }

  const id = `ficha-cad-${campo.chave}`;
  rot.htmlFor = id;
  const atualizar = (novo) => { valores[campo.chave] = novo; };
  let controle;
  if (campo.tipo === "select" || campo.tipo === "usuario") {
    controle = document.createElement("select");
    if (campo.tipo === "usuario") {
      // Mesma lista de usuários do modal (por área); assíncrona — até chegar,
      // mostra só o valor atual pra não "apagar" o campo.
      const opt = document.createElement("option");
      opt.value = valor;
      opt.textContent = valor || "Selecione...";
      controle.appendChild(opt);
      popularSelectUsuariosPorArea(controle, valor, campo.query);
    } else {
      if (!campo.semVazio) {
        const vazio = document.createElement("option");
        vazio.value = "";
        vazio.textContent = "Selecione...";
        controle.appendChild(vazio);
      }
      (campo.opcoes || []).forEach((o) => {
        const opt = document.createElement("option");
        opt.value = o.value;
        opt.textContent = o.label;
        controle.appendChild(opt);
      });
      if (valor && !(campo.opcoes || []).some((o) => o.value === valor)) {
        const opt = document.createElement("option");
        opt.value = valor;
        opt.textContent = `${valor} (fora da lista)`;
        controle.appendChild(opt);
      }
      controle.value = valor;
    }
    controle.addEventListener("change", () => {
      atualizar(controle.value);
      if (campo.chave === "estagio") trocarCsmPelaFase(valores);
    });
  } else if (campo.tipo === "textarea") {
    controle = document.createElement("textarea");
    controle.rows = 2;
    controle.value = valor;
    controle.addEventListener("input", () => atualizar(controle.value));
  } else {
    controle = document.createElement("input");
    controle.type = { data: "date", moeda: "number", tel: "tel" }[campo.tipo] || "text";
    if (campo.tipo === "moeda") { controle.min = "0"; controle.step = "0.01"; }
    if (campo.placeholder) controle.placeholder = campo.placeholder;
    controle.value = valor;
    // Máscara (CNPJ/CEP): reformata enquanto digita; o backend guarda só dígitos.
    const mascara = { cnpj: formatarCnpj, cep: formatarCep }[campo.mascara];
    if (mascara) controle.inputMode = "numeric";
    controle.addEventListener("input", () => {
      if (mascara) controle.value = mascara(controle.value);
      atualizar(controle.value);
    });
  }
  controle.id = id;
  controle.className = "ficha-cad-input";
  item.appendChild(controle);
  if (campo.ajuda) {
    const ajuda = document.createElement("small");
    ajuda.className = "ficha-cad-ajuda";
    ajuda.textContent = campo.ajuda;
    item.appendChild(ajuda);
  }
  return item;
}

// Mudou a fase de vida na edição da ficha (2026-12-05): o campo CS passa a
// listar quem tem carteira na fase nova. Se o CSM atual não atende essa
// fase, o campo fica em "Deixar pendente (sem CSM)" até alguém escolher —
// é o que o backend grava se salvar assim (ver liberar_csm_fora_da_fase).
async function trocarCsmPelaFase(valores) {
  const select = el("ficha-cad-csm");
  if (!select) return;
  const rotulo = select.closest(".ficha-cad-campo")?.querySelector(".ficha-cad-rotulo");
  if (rotulo) rotulo.textContent = normalizarFase(valores.estagio) === "ongoing" ? "CS de ongoing" : "CS de onboarding";
  const usuarios = await buscarUsuariosOpcoes(queryCsDaFase(valores.estagio));
  select.innerHTML = "";
  const pendente = document.createElement("option");
  pendente.value = "";
  pendente.textContent = "Deixar pendente (sem CSM)";
  select.appendChild(pendente);
  usuarios.forEach((u) => {
    const opt = document.createElement("option");
    opt.value = u.nome;
    opt.textContent = u.nome;
    select.appendChild(opt);
  });
  if (!usuarios.some((u) => u.nome === valores.csm)) valores.csm = "";
  select.value = valores.csm;
}

// Estado + Cidade em modo edição: comboboxes pesquisáveis próprios (o par
// comboClienteEstado/comboClienteCidade é do modal), com a mesma carga de
// estados/municípios do IBGE (carregarEstadosBrasil/carregarMunicipiosDoEstado).
function construirFichaCadastroLocalizacaoEdicao(valores, chaveEstado = "estado", chaveCidade = "cidade") {
  const frag = document.createDocumentFragment();
  const comboEstado = criarComboboxPesquisavel("Digite o estado...");
  const comboCidade = criarComboboxPesquisavel("Escolha o estado primeiro");
  comboCidade.input.disabled = true;
  const sincronizarCidade = () => {
    valores[chaveCidade] = comboCidade.valor || (comboCidade.modoLivre ? comboCidade.input.value.trim() : "");
  };
  comboCidade.aoSelecionar = sincronizarCidade;
  comboCidade.input.addEventListener("input", sincronizarCidade);
  comboEstado.aoSelecionar = (uf) => {
    valores[chaveEstado] = uf;
    valores[chaveCidade] = "";
    carregarMunicipiosDoEstado(uf, "", comboCidade);
  };
  comboEstado.input.addEventListener("input", () => {
    if (!comboEstado.valor && valores[chaveEstado]) {
      valores[chaveEstado] = "";
      valores[chaveCidade] = "";
      carregarMunicipiosDoEstado("", "", comboCidade);
    }
  });

  [["Estado", comboEstado], ["Cidade", comboCidade]].forEach(([rotulo, combo]) => {
    const item = document.createElement("div");
    item.className = "ficha-cad-campo";
    const rot = document.createElement("span");
    rot.className = "ficha-cad-rotulo";
    rot.textContent = rotulo;
    item.appendChild(rot);
    combo.wrap.classList.add("ficha-cad-combo");
    item.appendChild(combo.wrap);
    frag.appendChild(item);
  });

  (async () => {
    const estados = await carregarEstadosBrasil();
    comboEstado.setOpcoes(estados);
    if (valores[chaveEstado]) {
      comboEstado.setValor(valores[chaveEstado]);
      await carregarMunicipiosDoEstado(valores[chaveEstado], valores[chaveCidade], comboCidade);
    }
  })();
  return frag;
}

function construirFichaCadastroSecaoCabecalho(titulo, selo) {
  const cab = document.createElement("div");
  cab.className = "ficha-cad-secao-cabecalho";
  const h = document.createElement("h4");
  h.textContent = titulo;
  cab.appendChild(h);
  if (selo) {
    const s = document.createElement("span");
    s.className = "ficha-cad-selo";
    s.textContent = selo;
    cab.appendChild(s);
  }
  return cab;
}

function construirFichaCadastroSecao(titulo, campos, valores, emEdicao, opcoes = {}) {
  const sec = document.createElement("section");
  sec.className = "ficha-cad-secao";
  sec.appendChild(construirFichaCadastroSecaoCabecalho(titulo, opcoes.selo));
  const grid = document.createElement("div");
  grid.className = "ficha-cad-grid";
  campos.forEach((campo) => grid.appendChild(construirFichaCadastroCampo(campo, valores, emEdicao)));
  if (opcoes.extra) grid.appendChild(opcoes.extra);
  sec.appendChild(grid);
  return sec;
}

function construirFichaCadastroContatos(implantacao) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-cad-lateral-card";
  const h = document.createElement("h3");
  h.textContent = "Contatos rápidos";
  card.appendChild(h);
  const lista = document.createElement("div");
  lista.className = "ficha-cad-contatos";
  [
    ["CSM", implantacao.csm, implantacao.csm_whatsapp],
    ["Comercial", implantacao.vendedor, implantacao.vendedor_whatsapp],
    ["Decisor", implantacao.decisor_nome, implantacao.decisor_whatsapp],
  ].forEach(([rotulo, nome, whatsapp]) => {
    const linha = document.createElement("div");
    linha.className = "ficha-cad-contato";
    const textos = document.createElement("div");
    textos.className = "ficha-cad-contato-textos";
    const r = document.createElement("span");
    r.className = "ficha-cad-rotulo";
    r.textContent = rotulo;
    const n = document.createElement("span");
    n.className = "ficha-cad-contato-nome" + (nome ? "" : " vazio");
    n.textContent = nome || "não definido";
    n.title = nome || "";
    textos.appendChild(r);
    textos.appendChild(n);
    linha.appendChild(textos);
    const link = linkWhatsapp(whatsapp);
    if (link) {
      const a = document.createElement("a");
      a.className = "ficha-cad-contato-wpp";
      a.href = link;
      a.target = "_blank";
      a.rel = "noopener";
      a.title = "Abrir conversa no WhatsApp";
      a.setAttribute("aria-label", `WhatsApp: ${rotulo}`);
      a.innerHTML = ICONE_WHATSAPP_SVG;
      linha.appendChild(a);
    }
    lista.appendChild(linha);
  });
  card.appendChild(lista);
  return card;
}

function construirFichaCadastroCompletude(valores) {
  const faltando = FICHA_CADASTRO_CAMPOS_COMPLETUDE.filter(([chave]) => (chave === "valor_contrato"
    ? !Number(valores[chave]) : !String(valores[chave] || "").trim()));
  const total = FICHA_CADASTRO_CAMPOS_COMPLETUDE.length;
  const feitos = total - faltando.length;
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-cad-lateral-card ficha-cad-completude";
  const topo = document.createElement("div");
  topo.className = "ficha-cad-completude-topo";
  const h = document.createElement("h3");
  h.textContent = "Cadastro";
  const n = document.createElement("span");
  n.className = "ficha-cad-completude-num";
  n.textContent = `${feitos}/${total}`;
  topo.appendChild(h);
  topo.appendChild(n);
  card.appendChild(topo);
  const trilho = document.createElement("div");
  trilho.className = "ficha-cad-completude-trilho";
  const barra = document.createElement("div");
  barra.className = "ficha-cad-completude-barra" + (feitos === total ? " completo" : "");
  barra.style.width = `${Math.round((feitos / total) * 100)}%`;
  trilho.appendChild(barra);
  card.appendChild(trilho);
  const p = document.createElement("p");
  p.className = "ficha-cad-completude-falta";
  p.textContent = faltando.length
    ? `Falta: ${faltando.map(([, rotulo]) => rotulo).join(", ")}.`
    : "Todos os campos principais preenchidos.";
  card.appendChild(p);
  return card;
}

function construirFichaCadastro(idcentral, implantacao, migracao, migracoes, credencialConfigurada, credencialLogin, documentos) {
  const emEdicao = fichaCadastroEmEdicao(implantacao);
  // Rascunho de outro cliente (a Ficha trocou) não vale aqui.
  if (fichaCadastroEdicao && !emEdicao) fichaCadastroEdicao = null;
  const salvando = emEdicao && fichaCadastroEdicao.salvando;
  const migracaoAtiva = fichaCadastroMigracaoAtiva(migracoes);
  const valores = emEdicao ? fichaCadastroEdicao.valores : valoresFichaCadastro(implantacao, migracaoAtiva);
  const ehAdmin = USUARIO_PERFIL_ATUAL === "adm";

  const wrap = document.createElement("div");
  wrap.className = "ficha-cad" + (emEdicao ? " editando" : "");

  // Barra de ações — Editar (leitura) / Cancelar + Salvar (edição).
  const barra = document.createElement("div");
  barra.className = "ficha-cad-barra";
  const tit = document.createElement("div");
  tit.className = "ficha-cad-barra-titulo";
  const h3 = document.createElement("h3");
  h3.textContent = "Ficha cadastral";
  tit.appendChild(h3);
  if (emEdicao) {
    const sub = document.createElement("span");
    sub.textContent = "Modo edição — as alterações só valem depois de salvar.";
    tit.appendChild(sub);
  }
  barra.appendChild(tit);
  const acoes = document.createElement("div");
  acoes.className = "ficha-cad-barra-acoes";
  if (emEdicao) {
    const cancelar = document.createElement("button");
    cancelar.type = "button";
    cancelar.className = "btn-secondary";
    cancelar.textContent = "Cancelar";
    cancelar.disabled = salvando;
    cancelar.addEventListener("click", cancelarEdicaoFichaCadastro);
    const salvar = document.createElement("button");
    salvar.type = "button";
    salvar.className = "btn-primary";
    salvar.textContent = salvando ? "Salvando..." : "Salvar alterações";
    salvar.disabled = salvando;
    salvar.addEventListener("click", salvarFichaCadastro);
    acoes.appendChild(cancelar);
    acoes.appendChild(salvar);
  } else {
    const editar = document.createElement("button");
    editar.type = "button";
    editar.className = "btn-secondary ficha-cad-btn-editar";
    editar.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg><span>Editar</span>';
    editar.addEventListener("click", () => entrarEdicaoFichaCadastro(implantacao, migracoes));
    acoes.appendChild(editar);
  }
  barra.appendChild(acoes);
  wrap.appendChild(barra);

  const layout = document.createElement("div");
  layout.className = "ficha-cad-layout";
  const principal = document.createElement("div");
  principal.className = "ficha-painel ficha-cad-principal";

  const travadoAdmin = ehAdmin ? null : "Só administradores alteram este campo.";
  const exibirData = (v) => formatarDataBRSimples(v) || v;

  principal.appendChild(construirFichaCadastroSecao("Identificação", [
    { chave: "cliente", rotulo: "Cliente", tipo: "texto", full: true, placeholder: "Nome da central" },
    { chave: "idcentral", rotulo: "IdCentral", tipo: "texto", travado: travadoAdmin },
    { chave: "codigo_idcentral", rotulo: "Código IdCentral", tipo: "texto", travado: travadoAdmin },
    { chave: "base_ssx", rotulo: "Base SSX", tipo: "texto", travado: travadoAdmin, placeholder: "Ex.: SSX_WEBTRAC" },
    { chave: "cnpj", rotulo: "CNPJ", tipo: "texto", mascara: "cnpj", placeholder: "00.000.000/0000-00" },
    { chave: "data_entrada", rotulo: "Data de entrada", tipo: "data", exibir: exibirData },
    {
      chave: "estagio", rotulo: "Fase de vida", tipo: "select", semVazio: true,
      opcoes: Object.entries(CRM_ESTAGIO_LABELS).map(([value, label]) => ({ value, label })),
      exibir: (v) => (emImplantacao(implantacao) ? "Implantação" : (CRM_ESTAGIO_LABELS[v] || v)),
    },
    {
      chave: "fase_entrada", rotulo: "Fase de entrada", tipo: "leitura",
      exibir: () => ({ implantacao: "Implantação", ...CRM_ESTAGIO_LABELS })[implantacao.fase_entrada] || implantacao.fase_entrada || "",
    },
    { chave: "persona", rotulo: "Persona", tipo: "select", opcoes: opcoesDoSelectModal(inputImplantacaoClientePersona) },
  ], valores, emEdicao));

  principal.appendChild(construirFichaCadastroSecao("Relacionamento", [
    { chave: "implantador", rotulo: "Implantador", tipo: "usuario", query: QUERY_IMPLANTADOR },
    {
      chave: "csm", rotulo: normalizarFase(implantacao.estagio) === "ongoing" ? "CS de ongoing" : "CS de onboarding",
      tipo: "usuario", query: queryCsDaFase(implantacao.estagio),
    },
    { chave: "vendedor", rotulo: "Consultor Comercial", tipo: "usuario", query: QUERY_CONSULTOR_COMERCIAL },
    { chave: "decisor_nome", rotulo: "Nome do Decisor", tipo: "texto" },
    { chave: "decisor_whatsapp", rotulo: "WhatsApp do Decisor", tipo: "tel", placeholder: "(00) 00000-0000" },
  ], valores, emEdicao));

  const implantadoInfo = implantacao.implantado && implantacao.implantado_em
    ? ` · desde ${formatarDataBRSimples(implantacao.implantado_em)}${implantacao.implantado_por ? ` · ${implantacao.implantado_por}` : ""}`
    : "";
  principal.appendChild(construirFichaCadastroSecao("Contrato & momento", [
    { chave: "valor_contrato", rotulo: "Valor de contrato", tipo: "moeda", exibir: (v) => (Number(v) ? formatarMoeda(v) : "") },
    // Usado pelo Health Score (consumo = URs × valor unitário). Vazio = fator "sem dados".
    {
      chave: "valor_unitario_ur", rotulo: "Valor unitário por UR", tipo: "moeda",
      exibir: (v) => (v === "" ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })),
    },
    { chave: "momento", rotulo: "Momento do Cliente", tipo: "select", opcoes: opcoesDoSelectModal(inputImplantacaoClienteMomento) },
    // Flag só leitura (2026-12-05): abrir/mudar/encerrar é pelo cabeçalho da
    // Ficha (tag da flag / "Sinalizar") ou pela página Flags — ver flags_sql.
    { chave: "flag", rotulo: "Flag", tipo: "leitura", exibir: () => fichaFlagTextoResumo(implantacao) },
    {
      chave: "implantado", rotulo: "Cliente implantado?", tipo: "select",
      opcoes: [{ value: "nao", label: "Não" }, { value: "sim", label: "Sim" }],
      exibir: (v) => (v === "sim" || FASES_SEMPRE_IMPLANTADO.includes(implantacao.estagio) ? `Sim${implantadoInfo}` : "Não"),
      travado: FASES_SEMPRE_IMPLANTADO.includes(implantacao.estagio)
        ? "Automático: cliente em Onboarding/Ongoing já é implantado." : null,
    },
    {
      // Só leitura: migração não é mais campo do cadastro — é criada pelo
      // "+ Adicionar migração" do Controle ou pela aba Migração da Ficha.
      chave: "migracao", rotulo: "Migração", tipo: "leitura",
      exibir: () => {
        if (!migracaoAtiva) return "Nenhuma ativa";
        const origem = migracaoAtiva.plataforma_origem;
        return `Em andamento${origem ? ` · ${origem}` : ""}`;
      },
    },
    {
      chave: "objetivos_implantacao", rotulo: "Objetivos de implantação", tipo: "leitura", full: true,
      exibir: () => textoObjetivosImplantacao(implantacao),
    },
  ], valores, emEdicao));

  // Endereço (2026-12-08): principal + correspondência opcional, que tem
  // cidade/estado próprios. Sem correspondência, na leitura a seção some; na
  // edição vira o botão "+ Adicionar endereço de correspondência".
  const camposEndereco = (prefixo) => [
    { chave: `${prefixo}_cep`, rotulo: "CEP", tipo: "texto", mascara: "cep", placeholder: "00000-000" },
    { chave: `${prefixo}_logradouro`, rotulo: "Logradouro", tipo: "texto", placeholder: "Rua, avenida..." },
    { chave: `${prefixo}_numero`, rotulo: "Número", tipo: "texto" },
    { chave: `${prefixo}_complemento`, rotulo: "Complemento", tipo: "texto" },
    { chave: `${prefixo}_bairro`, rotulo: "Bairro", tipo: "texto" },
  ];
  principal.appendChild(construirFichaCadastroSecao("Endereço",
    [
      ...camposEndereco("endereco"),
      ...(emEdicao ? [] : [
        { chave: "estado", rotulo: "Estado", tipo: "texto" },
        { chave: "cidade", rotulo: "Cidade", tipo: "texto" },
      ]),
    ],
    valores, emEdicao,
    emEdicao ? { extra: construirFichaCadastroLocalizacaoEdicao(valores) } : {}));

  const edicao = emEdicao ? fichaCadastroEdicao : null;
  const mostrarCorresp = edicao ? edicao.correspAberto : temEnderecoCorrespondencia(valores);
  if (mostrarCorresp) {
    const secCorresp = construirFichaCadastroSecao("Endereço de correspondência",
      [
        ...camposEndereco("corresp"),
        ...(emEdicao ? [] : [
          { chave: "corresp_estado", rotulo: "Estado", tipo: "texto" },
          { chave: "corresp_cidade", rotulo: "Cidade", tipo: "texto" },
        ]),
      ],
      valores, emEdicao,
      emEdicao ? { extra: construirFichaCadastroLocalizacaoEdicao(valores, "corresp_estado", "corresp_cidade") } : {});
    if (edicao) {
      const remover = document.createElement("button");
      remover.type = "button";
      remover.className = "btn-link-inline ficha-cad-corresp-acao";
      remover.textContent = "Remover endereço de correspondência";
      remover.addEventListener("click", () => {
        edicao.correspAberto = false;
        FICHA_CAMPOS_CORRESP.forEach((k) => { valores[k] = ""; });
        mostrarFichaAba(fichaAbaAtual);
      });
      secCorresp.querySelector(".ficha-cad-secao-cabecalho").appendChild(remover);
    }
    principal.appendChild(secCorresp);
  } else if (edicao) {
    const adicionar = document.createElement("button");
    adicionar.type = "button";
    adicionar.className = "btn-secondary ficha-cad-corresp-adicionar";
    adicionar.textContent = "+ Adicionar endereço de correspondência";
    adicionar.addEventListener("click", () => {
      edicao.correspAberto = true;
      mostrarFichaAba(fichaAbaAtual);
    });
    principal.appendChild(adicionar);
  }

  // Situação — tudo calculado (nunca editável aqui). Só pra quem usa marcos
  // (ver clienteUsaMarcos: Implantação ou entrada direta em Onboarding).
  if (clienteUsaMarcos(implantacao)) {
    const status = statusImplantacaoCard(implantacao);
    const dias = diasDesdeEntrada(implantacao.data_entrada);
    const diasSemAcao = diasSemAtividade(implantacao);
    const calculados = {
      status: status ? status.label : "",
      etapa: implantacao.etapa === "concluido" ? IMPLANTACAO_ETAPA_LABELS.concluido : nomeCompletoMarco(implantacao.etapa),
      dias: dias === null ? "" : `${dias} dia${dias === 1 ? "" : "s"}`,
      sem_acao: diasSemAcao === null ? "Sem registro" : `${diasSemAcao} dia${diasSemAcao === 1 ? "" : "s"}`,
    };
    principal.appendChild(construirFichaCadastroSecao("Situação da implantação", [
      { chave: "status", rotulo: "Status", tipo: "leitura" },
      { chave: "etapa", rotulo: "Etapa atual", tipo: "leitura" },
      { chave: "dias", rotulo: "Dias desde a entrada", tipo: "leitura" },
      { chave: "sem_acao", rotulo: "Dias sem atividade", tipo: "leitura" },
    ], calculados, false, { selo: "Calculado" }));
  }

  const indicadores = construirFichaIndicadoresPlanilha(implantacao, false);
  if (indicadores) {
    indicadores.className = "ficha-cad-secao ficha-cad-indicadores";
    const h4 = indicadores.querySelector("h4");
    if (h4) h4.replaceWith(construirFichaCadastroSecaoCabecalho("Indicadores", "Fonte: planilha de CS"));
    principal.appendChild(indicadores);
  }

  const lateral = document.createElement("div");
  lateral.className = "ficha-cad-lateral";
  lateral.appendChild(construirFichaCadastroContatos(implantacao));
  lateral.appendChild(construirFichaCadastroCompletude(valores));
  lateral.appendChild(construirFichaDocumentosCard(implantacao, documentos));
  const credCard = document.createElement("div");
  credCard.className = "ficha-painel ficha-cad-lateral-card";
  const hCred = document.createElement("h3");
  hCred.textContent = "Credencial SSX";
  credCard.appendChild(hCred);
  credCard.appendChild(construirFichaCredencialCompacta(idcentral, credencialConfigurada, credencialLogin));
  lateral.appendChild(credCard);

  layout.appendChild(principal);
  layout.appendChild(lateral);
  wrap.appendChild(layout);
  return wrap;
}

// Sub-abas acima do nome do cliente, dentro da Visão Geral. Cada uma mostra um
// recorte: "Geral" é o painel completo; as outras separam o que é cadastro e
// andamento (Histórico tem aba própria no sidebar, fora da Visão Geral).

// Sub-aba "Financeiro" da Visão Geral: reúne o que já existe de dado
// financeiro do cliente (valor de contrato do cadastro + indicadores da
// planilha de CS). Não cria campo novo — só agrupa.
function construirFichaFinanceiro(implantacao) {
  // Mesmo padrão das outras sub-abas da Visão Geral (2026-12-01): um cartão
  // por bloco, título dentro de cada cartão, sem título de página.
  const wrap = document.createElement("div");
  // Título da seção FORA do cartão, igual "Contatos Essenciais da Conta"
  // (Visão Geral) e "Ficha cadastral" (Informações).
  const titulo = document.createElement("div");
  titulo.className = "ficha-contatos-secao-titulo";
  titulo.innerHTML = "<h3>Financeiro</h3>";
  wrap.appendChild(titulo);
  const card = document.createElement("div");
  card.className = "ficha-painel";
  const dp = (implantacao && implantacao.dados_planilha) || {};
  const valorUtil = (v) => (v && v !== "-" ? v : null);
  const itens = [
    ["Valor de contrato", implantacao && Number(implantacao.valor_contrato) ? formatarMoeda(implantacao.valor_contrato) : null],
    ["Último boleto", valorUtil(dp["6 - Ultimo boleto"])],
    ["Consumo", valorUtil(dp["57 - consumo"])],
    ["Delta uso x paga", valorUtil(dp["Delta Uso x paga"])],
  ];
  const grid = document.createElement("div");
  grid.className = "info-grid";
  itens.forEach(([label, valor]) => grid.appendChild(criarInfoItem(label, valor || "—")));
  card.appendChild(grid);
  wrap.appendChild(card);
  const cardBoletos = document.createElement("div");
  cardBoletos.className = "ficha-painel";
  cardBoletos.appendChild(construirFichaLinhaBoletos(implantacao, dp));
  wrap.appendChild(cardBoletos);
  return wrap;
}

// Coluna da planilha de CS (aba Onboarding, dados_planilha) com o boleto de
// cada um dos 12 primeiros meses: cabeçalhos "43 - 1" … "54 - 12".
const FICHA_BOLETO_COLUNA_MES = (n) => `${42 + n} - ${n}`;

function construirFichaLinhaBoletos(implantacao, dp) {
  const bloco = document.createElement("div");
  bloco.className = "fin-boletos";
  const topo = document.createElement("div");
  topo.className = "fin-boletos-topo";
  topo.innerHTML = "<h3>Linha do tempo dos boletos</h3><span>1º ao 12º mês</span>";
  bloco.appendChild(topo);

  // Mês atual = meses corridos desde a entrada do cliente (1-indexado).
  let mesAtual = null;
  const entrada = implantacao && implantacao.data_entrada ? new Date(implantacao.data_entrada) : null;
  if (entrada && !isNaN(entrada)) {
    const hoje = new Date();
    mesAtual = (hoje.getFullYear() - entrada.getFullYear()) * 12 + (hoje.getMonth() - entrada.getMonth()) + 1;
  }

  const grid = document.createElement("div");
  grid.className = "fin-boletos-grid";
  for (let n = 1; n <= 12; n++) {
    // Aba Onboarding: "43 - 1"…; aba ongoing: "1"…"12".
    const bruto = dp[FICHA_BOLETO_COLUNA_MES(n)] || dp[String(n)];
    const valor = bruto && bruto !== "-" ? bruto : "—";
    const item = document.createElement("div");
    item.className = "fin-boleto" + (n === mesAtual ? " atual" : "");
    item.innerHTML = `<span class="fin-boleto-mes">${n}º mês</span><strong></strong>${n === mesAtual ? '<span class="fin-boleto-tag">atual</span>' : ""}`;
    item.querySelector("strong").textContent = valor;
    grid.appendChild(item);
  }
  bloco.appendChild(grid);
  return bloco;
}

// Componente de abas (estilo aba de navegador) — 2026-12-01. TODA barra de
// sub-abas do app usa este componente: mudou o visual/comportamento aqui,
// muda em todos os lugares. `abas` = [[chave, rótulo, ícone?], ...];
// `aoTrocar(chave)` só é chamado quando a aba clicada não é a ativa.
function construirAbasNavegador(abas, ativa, aoTrocar) {
  const nav = document.createElement("div");
  nav.className = "ficha-subabas ficha-subabas-navegador";
  nav.setAttribute("role", "tablist");
  abas.forEach(([chave, rotulo, nomeIcone]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ficha-subaba" + (chave === ativa ? " ativo" : "");
    if (nomeIcone) {
      const icone = document.createElement("span");
      icone.className = "material-symbols-outlined ficha-subaba-icone";
      icone.setAttribute("aria-hidden", "true");
      icone.textContent = nomeIcone;
      btn.appendChild(icone);
    }
    const texto = document.createElement("span");
    texto.className = "ficha-subaba-texto";
    texto.textContent = texto.dataset.texto = rotulo;
    btn.appendChild(texto);
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(chave === ativa));
    btn.addEventListener("click", () => {
      if (chave !== ativa) aoTrocar(chave);
    });
    nav.appendChild(btn);
  });
  return nav;
}


// Preenche (ou re-preenche) o cartão de NPS/Chamados da Visão Geral — chamado
// no render e de novo quando os dados chegam em segundo plano, trocando só
// esse cartão em vez de redesenhar a página inteira (era isso que fazia a
// Ficha "pular" ~1s depois de abrir).
function preencherSlotFicha(slot, tipo, implantacao) {
  slot.innerHTML = "";
  let card = null;
  if (tipo === "wootric" && fichaWootricClienteId === implantacao?.id) {
    card = construirFichaWootricCard(fichaWootricAtual);
  }
  if (tipo === "chamados" && fichaChamadosClienteId === implantacao?.id) {
    card = construirFichaChamadosAbertosCard(fichaChamadosAtual);
  }
  // URs (ver static/js/urs.js).
  if (tipo === "urs" && fichaUrsClienteId === implantacao?.id) {
    card = construirFichaUrsCard(fichaUrsAtual);
  }
  // Health Score (ver static/js/health.js).
  if (tipo === "health" && fichaHealthClienteId === implantacao?.id) {
    card = construirFichaHealthCard(fichaHealthAtual);
  }
  if (card) slot.appendChild(card);
}

// Dados de chamados/NPS chegaram: na Visão Geral, só o cartão muda; no
// Histórico (Timeline/Detalhado/Suporte/NPS, que misturam esses dados nos
// acontecimentos) a aba é redesenhada como antes.
function atualizarFichaAposSegundoPlano(tipo, areasHistorico) {
  if (fichaAbaAtual === "geral" && el("ficha-visao-geral")) {
    montarVisaoGeralReact(el("ficha-visao-geral"));
    return;
  }
  if (fichaAbaAtual === "geral") {
    const slot = el(`ficha-slot-${tipo}`);
    if (slot && fichaClienteAtual) preencherSlotFicha(slot, tipo, fichaClienteAtual.implantacao);
    return;
  }
  if (fichaAbaAtual === "historico" && areasHistorico.includes(fichaHistoricoVisao)) {
    mostrarFichaAba(fichaAbaAtual);
  }
}

function construirFichaVisaoGeral(idcentral, implantacao, migracao, credencialConfigurada, credencialLogin, subAba = "geral", documentos, migracoes) {
  const wrap = document.createElement("div");

  if (subAba === "informacoes") {
    // Ficha cadastral (CRM/ERP) com modo edição — ver construirFichaCadastro.
    // Sem registro de cliente (só Migração órfã) não há o que editar: cai no
    // resumo antigo, só leitura.
    if (implantacao) {
      wrap.appendChild(construirFichaCadastro(idcentral, implantacao, migracao, migracoes, credencialConfigurada, credencialLogin, documentos));
      return wrap;
    }
    wrap.appendChild(construirFichaResumoCard(implantacao, migracao));
    wrap.appendChild(construirFichaOperacionalCard(idcentral, implantacao, credencialConfigurada, credencialLogin));
    return wrap;
  }

  // Visão Geral em React (2026-12-08, padronização dos cards): ver
  // montarVisaoGeralReact abaixo. O caminho em JS daqui pra baixo só sobra
  // para a ficha sem registro de cliente (Migração órfã).
  if (implantacao) {
    wrap.id = "ficha-visao-geral";
    montarVisaoGeralReact(wrap);
    return wrap;
  }

  // Ordem da Visão Geral (mesma do mockup): Atenção (banner cheio) → Contatos
  // Essenciais (grade cheia) → Progresso (stepper, cheio) → duas colunas
  // [Tarefas/NPS/Chamados | Dados cadastrais/Operacional]. As tags de
  // diagnóstico (Momento/Flag/Atrasado) agora moraram pro cabeçalho
  // (construirFichaTagsResumo), persistente entre as sub-abas.

  // Atenção/Pendências — concentra tudo que precisa de ação num só lugar, em
  // vez de espalhado pela tela. Sem nenhuma pendência, o card nem aparece.
  // Card "Atenção" removido da Visão Geral a pedido da usuária (2026-12-01).

  // Painel de flags (fase 4): aberta -> card na cor do nível; só histórico
  // -> linha discreta; nunca teve -> nada.
  const painelFlags = construirFichaFlagsPainel(implantacao);
  if (painelFlags) wrap.appendChild(painelFlags);

  if (implantacao) {
    wrap.appendChild(construirFichaContatosSecao(implantacao));
  }

  const progresso = construirFichaProgressoCard(implantacao, migracao);
  if (progresso) wrap.appendChild(progresso);

  const colunas = document.createElement("div");
  colunas.className = "ficha-colunas";

  const colEsquerda = document.createElement("div");
  colEsquerda.className = "ficha-coluna";
  if (implantacao) colEsquerda.appendChild(construirFichaTarefasPainel(implantacao));
  // Cada um num "slot" próprio (display: contents) que é preenchido de novo
  // sozinho quando os dados chegam — ver preencherSlotFicha.
  // Chamados de suporte abertos (ssxdesk, buscados pelo IdCentral) — antes do NPS;
  // carregamento em segundo plano (ver carregarChamadosFicha).
  const slotChamados = document.createElement("div");
  slotChamados.id = "ficha-slot-chamados";
  slotChamados.className = "ficha-slot";
  preencherSlotFicha(slotChamados, "chamados", implantacao);
  colEsquerda.appendChild(slotChamados);
  // Avaliações de NPS (Wootric, buscadas pelo IdCentral) — carrega em segundo
  // plano (ver carregarWootricFicha); fichaWootricAtual só tem dado de
  // verdade se for deste mesmo cliente.
  const slotWootric = document.createElement("div");
  slotWootric.id = "ficha-slot-wootric";
  slotWootric.className = "ficha-slot";
  preencherSlotFicha(slotWootric, "wootric", implantacao);
  colEsquerda.appendChild(slotWootric);

  const colDireita = document.createElement("div");
  colDireita.className = "ficha-coluna";
  // Card "URs" (planilha de log de URs, ver static/js/urs.js) — mesmo
  // carregamento em segundo plano dos cartões de NPS/Chamados.
  if (implantacao) {
    // Health Score em destaque, no topo da coluna (ver static/js/health.js).
    const slotHealth = document.createElement("div");
    slotHealth.id = "ficha-slot-health";
    slotHealth.className = "ficha-slot";
    preencherSlotFicha(slotHealth, "health", implantacao);
    colDireita.appendChild(slotHealth);
    const slotUrs = document.createElement("div");
    slotUrs.id = "ficha-slot-urs";
    slotUrs.className = "ficha-slot";
    preencherSlotFicha(slotUrs, "urs", implantacao);
    colDireita.appendChild(slotUrs);
  }
  colDireita.appendChild(construirFichaResumoCard(implantacao, migracao));
  const operacional = construirFichaOperacionalCard(idcentral, implantacao, credencialConfigurada, credencialLogin, false);
  if (operacional) colDireita.appendChild(operacional);

  colunas.appendChild(colEsquerda);
  colunas.appendChild(colDireita);
  wrap.appendChild(colunas);

  // Seção "Evolução" (gráficos, ilha React — ver frontend/src/telas/evolucao-ficha).
  if (implantacao) {
    const evolucao = document.createElement("div");
    evolucao.id = "ficha-evolucao";
    wrap.appendChild(evolucao);
    montarFichaEvolucao(evolucao, implantacao.id);
  }

  return wrap;
}

// Monta (ou remonta com outro período de URs) a seção "Evolução". O main.tsx
// é módulo e pode ainda não ter rodado: aí espera o "ilhas-react-prontas".
// fichaHealthRecarga (static/js/health.js) muda quando o score do dia é
// recalculado — só o gráfico do Health busca de novo.
function montarFichaEvolucao(container, clienteId, periodoUrs = fichaUrsPeriodo) {
  const montar = () => window.montarSecaoEvolucao(container, {
    clienteId, periodoUrs, recargaHealth: fichaHealthRecarga,
  });
  if (window.montarSecaoEvolucao) montar();
  else window.addEventListener("ilhas-react-prontas", montar, { once: true });
}

// Troca de período no card "URs" (static/js/urs.js): o gráfico de evolução
// das URs acompanha.
function atualizarPeriodoEvolucaoFicha(clienteId, periodoUrs) {
  // Na Visão Geral em React a Evolução vem junto (o período sai de fichaUrsPeriodo).
  if (fichaAbaAtual === "geral" && el("ficha-visao-geral")) {
    montarVisaoGeralReact(el("ficha-visao-geral"));
    return;
  }
  const container = el("ficha-evolucao");
  if (container && fichaAbaAtual === "geral") montarFichaEvolucao(container, clienteId, periodoUrs);
}

// --- Visão Geral em React (frontend/src/telas/visao-geral) ------------------
// O JS continua dono das regras e dos carregamentos; aqui só monta os dados
// prontos para mostrar (tipos em visao-geral/tipos.ts) e as ações.

function montarVisaoGeralReact(container) {
  const montar = () => {
    if (!fichaClienteAtual?.implantacao) return;
    window.montarVisaoGeral(container, propsVisaoGeralReact());
  };
  if (window.montarVisaoGeral) montar();
  else window.addEventListener("ilhas-react-prontas", montar, { once: true });
}

function propsVisaoGeralReact() {
  const { implantacao, migracao } = fichaClienteAtual;
  const deste = (id) => id === implantacao.id;
  return {
    clienteId: implantacao.id,
    flag: flagVisaoGeralVM(implantacao),
    contatos: contatosVisaoGeralVM(implantacao),
    iconeWhatsapp: ICONE_WHATSAPP_SVG,
    // SVG embutido (a fonte de ícones do Google nem sempre carrega).
    iconesContato: ICONES_CONTATO,
    marcos: marcosVisiveisNaVisaoGeral(implantacao) ? marcosVisaoGeralVM(implantacao) : null,
    migracao: migracao ? {
      etapas: MIGRACAO_ETAPAS_ORDEM.map((k) => ({ chave: k, rotulo: MIGRACAO_ETAPA_LABELS[k] || k })),
      atual: migracao.etapa,
      pct: migracao.percentual_migracao ? String(migracao.percentual_migracao) : null,
    } : null,
    chamados: deste(fichaChamadosClienteId) ? fichaChamadosAtual : null,
    wootric: deste(fichaWootricClienteId) ? fichaWootricAtual : null,
    health: deste(fichaHealthClienteId) ? fichaHealthAtual : null,
    urs: deste(fichaUrsClienteId) ? fichaUrsAtual : null,
    ursCrescimento: deste(fichaUrsClienteId) ? fichaUrsCrescimento : null,
    periodoUrs: fichaUrsPeriodo,
    recargaHealth: fichaHealthRecarga,
    dadosCadastrais: dadosCadastraisVisaoGeralVM(implantacao, migracao),
    indicadores: (itensIndicadoresPlanilha(implantacao, true) || []).map(([rotulo, valor]) => ({ rotulo, valor: String(valor) })),
    acoes: {
      abrirOnboarding: () => { if (podeSairDaAbaFicha()) mostrarFichaAba("marcos"); },
      abrirTratativa: () => { const a = fichaFlagAberta(implantacao); if (a) fichaAbrirTratativa(a); },
      abrirListaFlags: () => abrirListaFlagsFicha(implantacao),
      trocarPeriodoUrs: (p) => trocarPeriodoUrsFicha(p),
      // Tarefas: a lista é a compartilhada (construirListaTarefas), a mesma de
      // Minha Conta/Equipe; o card em volta é React.
      listaTarefas: (tarefas, aoMudar) => construirListaTarefas(tarefas, {
        compacta: true, mostrarResponsavel: true, aoMudar, aoClicar: (t) => abrirDetalhesTarefa(t, aoMudar),
      }),
      novaTarefa: (aoSalvar) => abrirModalTarefa({ clienteId: implantacao.id, aoSalvar }),
      abrirTarefasConcluidas: (concluidas, aoMudar) => abrirFichaTarefasConcluidas(concluidas, aoMudar),
      tarefasRecarregadas: (concluidas, aoMudar) => {
        const overlay = el("overlay-ficha-tarefas-concluidas");
        if (!concluidas.length) overlay.classList.add("hidden");
        else if (!overlay.classList.contains("hidden")) renderizarFichaTarefasConcluidas(concluidas, aoMudar);
      },
    },
  };
}

// Mesmas regras de construirFichaFlagsPainel (ficha-historico.js).
function flagVisaoGeralVM(implantacao) {
  const flags = implantacao.flags || [];
  if (!flags.length) return null;
  const aberta = fichaFlagAberta(implantacao);
  if (!aberta) {
    const ultima = flags[0];
    const qtd = `${flags.length} ocorrência${flags.length === 1 ? "" : "s"}`;
    const desfecho = FLAGS_DESFECHO_ROTULO[ultima.desfecho] || ultima.desfecho;
    return { tipo: "historico", texto: `Histórico de flags: ${qtd} · última ${FLAGS_NIVEL_ROTULO[ultima.nivel]} em ${flagMesAno(ultima.aberta_em)} (${desfecho})` };
  }
  return {
    tipo: "aberta",
    nivel: aberta.nivel,
    nivelRotulo: FLAGS_NIVEL_ROTULO[aberta.nivel] || aberta.nivel,
    titulo: `${aberta.flag} · ${flagDiasTexto(aberta)} em flag`,
    status: `${FLAGS_STATUS_ROTULO[aberta.status] || aberta.status} há ${aberta.dias_no_status}d`,
    problema: aberta.problema || "",
    responsavel: aberta.responsavel_nome || "",
    qtdHistorico: flags.length,
  };
}

// Mesmos 4 contatos de construirFichaLinhaContato.
function contatosVisaoGeralVM(implantacao) {
  const impl = emImplantacao(implantacao);
  return [
    { chave: "responsavel", icone: "pessoa", rotulo: impl ? "Implantador" : "CS de onboarding",
      valor: responsavelExibido(implantacao) || "", vazio: "não definido",
      whatsappUrl: impl ? null : linkWhatsapp(implantacao.csm_whatsapp), accent: "azul" },
    { chave: "comercial", icone: "maleta", rotulo: "Comercial", valor: implantacao.vendedor || "", vazio: "não definido",
      whatsappUrl: linkWhatsapp(implantacao.vendedor_whatsapp), accent: "violeta" },
    { chave: "decisor", icone: "pessoa", rotulo: "Decisor", valor: implantacao.decisor_nome || "", vazio: "sem nome cadastrado",
      detalhe: implantacao.decisor_whatsapp || "", whatsappUrl: linkWhatsapp(implantacao.decisor_whatsapp), accent: "verde" },
    { chave: "regiao", icone: "pin", rotulo: "Região", valor: implantacao.cidade || "", vazio: "não definida",
      detalhe: implantacao.estado || "", whatsappUrl: null, accent: "turquesa" },
  ];
}

// Mesmas regras de construirMarcosCompacto.
function marcosVisaoGeralVM(implantacao) {
  const marcos = IMPLANTACAO_ETAPAS_ORDEM.filter((e) => e !== "concluido");
  const concluido = implantacao.etapa === "concluido";
  const idxAtual = concluido ? marcos.length : marcos.indexOf(implantacao.etapa);
  const atrasado = !concluido && implantacaoAtrasada(implantacao);
  let texto = "Todos os marcos concluídos";
  if (!concluido) {
    const info = IMPLANTACAO_MARCOS_INFO[implantacao.etapa];
    const partes = [info ? info.nome : nomeCurtoEtapaImplantacao(implantacao.etapa)];
    const diff = diasAtrasoImplantacao(implantacao);
    if (diff !== null && !clienteCancelado(implantacao)) {
      if (diff > 0) partes.push(`atrasado há ${diff} dia${diff === 1 ? "" : "s"}`);
      else if (diff === 0) partes.push("vence hoje");
      else partes.push(`vence em ${-diff} dia${diff === -1 ? "" : "s"}`);
    }
    texto = partes.join(" · ");
  }
  return {
    etapas: marcos.map((e) => ({ chave: e, nome: nomeCompletoMarco(e) })),
    idxAtual, concluido, atrasado, texto,
  };
}

// Mesmos campos de construirFichaResumoCard.
function dadosCadastraisVisaoGeralVM(implantacao, migracao) {
  const grupos = [{ itens: [
    { rotulo: "IdCentral", valor: implantacao.idcentral || "" },
    { rotulo: emImplantacao(implantacao) ? "Implantador" : "CS de onboarding", valor: responsavelExibido(implantacao) || "" },
  ] }];
  if (implantacao.tem_implantacao !== false) {
    const dias = diasDesdeEntrada(implantacao.data_entrada);
    const diasSemAcao = diasSemAtividade(implantacao);
    grupos.push({ titulo: "Comercial", itens: [
      { rotulo: "Vendedor", valor: implantacao.vendedor || "" },
      { rotulo: "Data de entrada", valor: formatarDataBRSimples(implantacao.data_entrada) || implantacao.data_entrada || "" },
      { rotulo: "Dias desde a entrada", valor: dias === null ? "" : `${dias} dia${dias === 1 ? "" : "s"}` },
      { rotulo: "Dias sem atividade", valor: diasSemAcao === null ? "Sem registro" : `${diasSemAcao} dia${diasSemAcao === 1 ? "" : "s"}` },
      { rotulo: "Valor de contrato", valor: formatarMoeda(implantacao.valor_contrato) || "" },
      { rotulo: "Objetivos de implantação", valor: textoObjetivosImplantacao(implantacao) },
    ] });
  }
  if (migracao) grupos.push({ titulo: "Migração", itens: [{ rotulo: "Plataforma de origem", valor: migracao.plataforma_origem || "" }] });
  return grupos;
}

function construirFichaImplantacao(implantacao, migracao) {
  const wrap = document.createElement("div");

  if (!implantacao) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Esse cliente não tem registro em Implantação.";
    wrap.appendChild(p);
    return wrap;
  }
  if (objetivosImplantacaoCliente?.id !== implantacao.id) iniciarRascunhoObjetivosImplantacao(implantacao);

  const sec = document.createElement("div");
  sec.className = "ficha-secao";
  const grid = document.createElement("div");
  grid.className = "info-grid";
  grid.appendChild(criarInfoItemStatusImplantacao(implantacao));
  // IdCentral já aparece na tag do cabeçalho da Ficha; Etapa só com o número
  // do marco ("Marco 1"), sem o nome — pedido da usuária pra enxugar os cards.
  const itemEtapa = criarInfoItem("Etapa", implantacao.etapa === "concluido"
    ? IMPLANTACAO_ETAPA_LABELS.concluido : String(implantacao.etapa || "").replace("marco-", "Marco "));
  // Os marcos moram na aba Onboarding — atalho direto pra ela.
  const valorEtapa = itemEtapa.querySelector(".info-item-valor");
  if (valorEtapa && clienteUsaMarcos(implantacao)) {
    const linkOnboarding = document.createElement("button");
    linkOnboarding.type = "button";
    linkOnboarding.className = "btn-link-inline";
    linkOnboarding.textContent = "Ver onboarding →";
    linkOnboarding.addEventListener("click", () => {
      if (podeSairDaAbaFicha()) mostrarFichaAba("marcos");
    });
    valorEtapa.append(" ", linkOnboarding);
  }
  grid.appendChild(itemEtapa);
  // Aba Implantação mostra sempre o implantador, mesmo depois de implantado —
  // não troca para o CS atual (2026-12-09).
  grid.appendChild(criarInfoItem("Implantador", implantacao.implantador || "-"));
  const itemScore = criarInfoItem("Score de implantação", "Carregando...");
  grid.appendChild(itemScore);
  fetch(`/api/clientes/${implantacao.id}/diagnostico-prontidao`)
    .then(parseJsonResponse)
    .then((data) => {
      const valor = itemScore.querySelector(".info-item-valor");
      if (!valor) return;
      valor.textContent = data.ok ? textoResumoDiagnostico(data.diagnostico) : "-";
    })
    .catch(() => {
      const valor = itemScore.querySelector(".info-item-valor");
      if (valor) valor.textContent = "-";
    });
  sec.appendChild(grid);

  // "Gerar e-mail de boas-vindas" saiu daqui (2026-12-08): agora fica na aba Ações.
  wrap.appendChild(sec);
  wrap.appendChild(construirFichaDescricaoImplantacaoCard(implantacao));
  wrap.appendChild(construirPainelDiagnosticoProntidao());
  wrap.appendChild(construirPainelObjetivosImplantacao());
  return wrap;
}

// "Ativo" + aria-current="page" (só nav-semântica: diz pra leitor de tela
// qual aba da Ficha está aberta agora, igual a um link de página atual).
function marcarFichaAbaAtiva(id, ativo) {
  const botao = el(id);
  botao.classList.toggle("ativo", ativo);
  botao.setAttribute("aria-selected", String(ativo));
}

function atualizarUrlAbaFicha(aba, substituir) {
  const rotaAtual = resolverCaminho(window.location.pathname);
  const idcentral = fichaClienteAtual?.idcentral
    || (history.state?.tela === "ficha" ? history.state.idcentral : rotaAtual.idcentral);
  if (!idcentral) return;
  const caminho = caminhoFichaCliente(idcentral, aba);
  if (window.location.pathname === caminho) {
    if (history.state?.sub !== aba) {
      history.replaceState({ ...(history.state || {}), tela: "ficha", idcentral, sub: aba }, "", caminho);
    }
    return;
  }
  const estadoHistoricoAtual = history.state;
  const indiceHistoricoApp = Number.isInteger(estadoHistoricoAtual?.indiceHistoricoApp)
    ? estadoHistoricoAtual.indiceHistoricoApp
    : 0;
  const novoEstado = {
    ...(estadoHistoricoAtual || {}),
    tela: "ficha",
    idcentral,
    sub: aba,
    origem: fichaOrigem,
    indiceHistoricoApp: substituir ? indiceHistoricoApp : indiceHistoricoApp + 1,
  };
  if (substituir) history.replaceState(novoEstado, "", caminho);
  else history.pushState(novoEstado, "", caminho);
}

function mostrarFichaAba(aba, opcoes = {}) {
  if (!FICHA_SEGMENTO_POR_ABA[aba]) aba = "geral";
  atualizarUrlAbaFicha(aba, Boolean(opcoes.semHistorico));
  fichaAbaAtual = aba;
  marcarAbasSidebarFicha(aba);

  const corpo = el("ficha-cliente-corpo");
  corpo.innerHTML = "";
  // Toda sub-aba do Histórico que é uma lista de acontecimentos (Detalhado,
  // CS, Comercial, Suporte, Treinamento, Financeiro, NPS) trava a altura do
  // painel na tela toda e só o container da lista rola — padronizado, senão
  // a página também rolava (max-height do chat virava um segundo scroll).
  // Timeline é um board de colunas, com scroll próprio, não entra aqui.
  // Ver regras em "Aba Detalhado (Histórico)" em static/css/ficha-historico.css.
  el("tela-ficha-cliente").classList.toggle("ficha-na-aba-historico", aba === "historico");
  el("tela-ficha-cliente").classList.toggle(
    "ficha-historico-detalhado-ativo",
    aba === "historico" && fichaHistoricoVisao !== "timeline",
  );
  if (!fichaClienteAtual) return;
  const { idcentral, implantacao, migracao, migracoes, credencial_configurada, credencial_login, documentos } = fichaClienteAtual;
  // Visão geral e Informações usam a mesma função (eram sub-abas dela).
  if (aba === "churn") corpo.appendChild(construirFichaChurn(implantacao));
  if (aba === "geral" || aba === "informacoes") corpo.appendChild(construirFichaVisaoGeral(idcentral, implantacao, migracao, credencial_configurada, credencial_login, aba, documentos, migracoes));
  if (aba === "implantacao") corpo.appendChild(construirFichaImplantacao(implantacao, migracao));
  if (aba === "marcos") corpo.appendChild(construirFichaMarcos(implantacao, migracao));
  if (aba === "migracao") corpo.appendChild(construirFichaMigracao(implantacao, migracao, migracoes));
  if (aba === "projetos") corpo.appendChild(construirFichaProjetos(implantacao, fichaClienteAtual.projetos));
  if (aba === "financeiro") corpo.appendChild(construirFichaFinanceiro(implantacao));
  if (aba === "historico") corpo.appendChild(construirFichaHistorico(implantacao, migracao));
  if (aba === "acoes") corpo.appendChild(construirFichaAcoes(implantacao));
}

// Aba Ações (2026-12-08): concentra mensagens automáticas, e-mails etc. do
// cliente. Cada ação = uma linha (título, descrição curta, botão). Por
// enquanto só o e-mail de boas-vindas (abrirEmailBoasVindas, ficha-abas.js).
const FICHA_ACOES = [
  {
    titulo: "E-mail de boas-vindas",
    descricao: "Texto padrão da Systemsat com os dados de acesso, pronto para copiar e enviar.",
    botao: "Gerar e-mail",
    executar: () => abrirEmailBoasVindas(),
  },
];

function construirFichaAcoes() {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-acoes-painel";
  const h = document.createElement("h3");
  h.textContent = "Ações";
  card.appendChild(h);
  const sub = document.createElement("p");
  sub.className = "ficha-acoes-sub";
  sub.textContent = "Mensagens e e-mails para o cliente.";
  card.appendChild(sub);
  const lista = document.createElement("div");
  lista.className = "ficha-acoes-lista";
  FICHA_ACOES.forEach((acao) => {
    const linha = document.createElement("div");
    linha.className = "ficha-acoes-item";
    const textos = document.createElement("div");
    textos.className = "ficha-acoes-textos";
    const t = document.createElement("span");
    t.className = "ficha-acoes-titulo";
    t.textContent = acao.titulo;
    const d = document.createElement("span");
    d.className = "ficha-acoes-descricao";
    d.textContent = acao.descricao;
    textos.append(t, d);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-secondary";
    btn.textContent = acao.botao;
    btn.addEventListener("click", acao.executar);
    linha.append(textos, btn);
    lista.appendChild(linha);
  });
  card.appendChild(lista);
  return card;
}

// Só toca na visibilidade das abas da sidebar da Ficha — usada tanto pro
// preview otimista (com o dado em cache, antes do fetch) quanto pra resposta
// de verdade (depois do fetch), pra nunca duplicar essa regra.
// Quais abas opcionais da Ficha um cliente tem — derivado só do cadastro
// (tem_implantacao/fase_entrada), então dá pra saber ANTES de /api/ficha
// responder, a partir de qualquer lista que já tenha o cliente. Mesma regra
// de _abas_ficha_do_cliente em app.py.
// Migração: só pra quem tem ou já teve migração (ativa ou no Histórico) —
// pra começar uma, é pelo "+ Adicionar migração" do Controle de Migração.
// `temMigracoes`: da Ficha (lista "migracoes") ou da lista de clientes
// ("tem_migracoes"); desconhecido = false (a aba aparece quando /api/ficha
// confirmar, nunca aparece errada).
// Projetos: sempre visível pra cliente cadastrado (é onde se cria o
// primeiro), com "Projetos (N)" = ativos (2026-12-04).
// Ongoing: quando o cliente for pra Ongoing — ainda não existe, oculta.
// projetos_ativos: contagem mostrada no rótulo "Projetos (N)".
function abasFichaDoCliente(c, temMigracoes) {
  return {
    implantacao: !!c && c.tem_implantacao !== false,
    marcos: clienteUsaMarcos(c),
    ongoing: false,
    migracao: !!c && !!temMigracoes,
    projetos: !!c,
    projetos_ativos: (c && Number(c.projetos_ativos)) || 0,
    // Churn: /api/ficha manda o objeto `churn`; as listas, `em_churn`.
    churn: !!c && !!(c.churn || c.em_churn),
  };
}

// Abas que podem sumir conforme o cliente (as outras aparecem sempre).
const FICHA_ABAS_OPCIONAIS = ["churn", "implantacao", "marcos", "ongoing", "migracao", "projetos"];

function rotuloAbaFicha(aba) {
  return el(`ficha-aba-${aba}`).querySelector(".ficha-subaba-texto").dataset.texto;
}

function aplicarAbasFicha(abas) {
  FICHA_ABAS_OPCIONAIS.forEach((aba) => {
    el(`ficha-aba-${aba}`).classList.toggle("hidden", !abas[aba]);
  });
  const n = Number(abas.projetos_ativos) || 0;
  const textoProjetos = el("ficha-aba-projetos").querySelector(".ficha-subaba-texto");
  textoProjetos.textContent = textoProjetos.dataset.texto = n ? `Projetos (${n})` : "Projetos";
  ajustarOverflowAbasFicha();
}

// --- Overflow da barra de abas: "Mais ▾" (etapa 6) ---
// Se as abas não cabem, as ÚLTIMAS vão pro menu "Mais". Se a ativa está lá,
// o botão mostra o nome dela. Recalcula no resize da própria barra
// (ResizeObserver: janela e barra lateral abrindo/recolhendo). Com a barra
// sem largura (tela escondida) não calcula nada — espera o observer avisar
// quando ela tiver largura de verdade (lição do bug da Timeline).
// A largura de cada aba não muda ao ficar ativa (o texto reserva o espaço
// do negrito via data-texto no CSS), então a conta é estável.
function ajustarOverflowAbasFicha() {
  const barra = el("ficha-abas");
  const mais = el("ficha-abas-mais");
  const menu = el("ficha-abas-mais-menu");
  const rotuloMais = el("ficha-abas-mais-rotulo");
  if (!barra) return;
  const visiveis = FICHA_ABAS.filter((a) => !el(`ficha-aba-${a}`).classList.contains("hidden"));
  visiveis.forEach((a) => el(`ficha-aba-${a}`).classList.remove("ficha-aba-no-mais"));
  mais.classList.add("hidden");
  el("ficha-abas-mais-btn").classList.remove("ativo");
  menu.innerHTML = "";
  fecharMenuMaisAbasFicha();
  const largura = barra.clientWidth;
  if (!largura) return;
  const gap = parseFloat(getComputedStyle(barra).columnGap) || 0;
  const larguras = visiveis.map((a) => el(`ficha-aba-${a}`).getBoundingClientRect().width);
  const soma = (k) => larguras.slice(0, k).reduce((t, w) => t + w, 0) + gap * Math.max(0, k - 1);
  if (soma(visiveis.length) <= largura + 0.5) return;

  mais.classList.remove("hidden");
  let k = visiveis.length;
  while (k > 1) {
    k -= 1;
    const ativaFora = visiveis.slice(k).find((a) => a === fichaAbaAtual);
    const texto = ativaFora ? rotuloAbaFicha(ativaFora) : "Mais";
    rotuloMais.textContent = rotuloMais.dataset.texto = texto;
    const wMais = mais.getBoundingClientRect().width;
    if (soma(k) + gap + wMais <= largura + 0.5) break;
  }
  const fora = visiveis.slice(k);
  fora.forEach((a) => el(`ficha-aba-${a}`).classList.add("ficha-aba-no-mais"));
  el("ficha-abas-mais-btn").classList.toggle("ativo", fora.includes(fichaAbaAtual));
  menu.innerHTML = "";
  fora.forEach((a) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "ficha-abas-mais-item" + (a === fichaAbaAtual ? " ativo" : "");
    item.setAttribute("role", "menuitem");
    const icone = el(`ficha-aba-${a}`).querySelector(".ficha-subaba-icone");
    item.innerHTML = `<span class="material-symbols-outlined ficha-subaba-icone" aria-hidden="true">${icone ? icone.textContent : ""}</span>`;
    const t = document.createElement("span");
    t.textContent = rotuloAbaFicha(a);
    item.appendChild(t);
    item.addEventListener("click", () => {
      fecharMenuMaisAbasFicha();
      el(`ficha-aba-${a}`).click();
    });
    menu.appendChild(item);
  });
}

function fecharMenuMaisAbasFicha() {
  el("ficha-abas-mais-menu").classList.add("hidden");
  el("ficha-abas-mais-btn").setAttribute("aria-expanded", "false");
}

el("ficha-abas-mais-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = el("ficha-abas-mais-menu");
  const abrir = menu.classList.contains("hidden");
  menu.classList.toggle("hidden", !abrir);
  el("ficha-abas-mais-btn").setAttribute("aria-expanded", String(abrir));
});
document.addEventListener("click", (e) => {
  if (!e.target.closest || !e.target.closest("#ficha-abas-mais")) fecharMenuMaisAbasFicha();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !el("ficha-abas-mais-menu").classList.contains("hidden")) fecharMenuMaisAbasFicha();
});
if (window.ResizeObserver) {
  let larguraAbasFicha = null;
  new ResizeObserver((entradas) => {
    const w = Math.round(entradas[0].contentRect.width);
    if (w === larguraAbasFicha) return;
    larguraAbasFicha = w;
    ajustarOverflowAbasFicha();
  }).observe(el("ficha-abas"));
}

// Abas já conhecidas desse cliente sem esperar a API: Ficha aberta antes,
// qualquer lista carregada (busca, Implantação, CRM, Onboarding/Ongoing) ou
// o que o servidor mandou na página (Ficha aberta direto pela URL / F5).
// null = desconhecido (aí as abas opcionais ficam escondidas, nunca erradas).
function abasFichaConhecidas(idcentral) {
  const alvo = String(idcentral);
  const cacheado = fichaClienteCache.get(idcentral);
  if (cacheado && cacheado.implantacao) return abasFichaDoCliente(cacheado.implantacao, (cacheado.migracoes || []).length > 0);
  const listas = [buscaGlobalClientes, implantacaoClientesCache, crmClientesCache, clientesFaseCache];
  for (const lista of listas) {
    const c = (lista || []).find((x) => String(x.idcentral) === alvo);
    if (c) return abasFichaDoCliente(c, c.tem_migracoes === true);
  }
  const iniciais = window.FICHA_ABAS_INICIAIS;
  if (iniciais && String(iniciais.idcentral) === alvo) return iniciais;
  return null;
}

function marcarAbasSidebarFicha(aba) {
  FICHA_ABAS.forEach((a) => {
    marcarFichaAbaAtiva(`ficha-aba-${a}`, a === aba);
  });
  ajustarOverflowAbasFicha();
}

function aplicarVisibilidadeAbasFicha(data) {
  // Implantação: só quem tem Implantação. Marcos: também quem entrou direto
  // em Onboarding (ver clienteUsaMarcos). Migração: quem tem ou já teve.
  const abas = abasFichaDoCliente(data.implantacao, (data.migracoes || []).length > 0);
  aplicarAbasFicha(abas);
  return abas;
}

let fichaClienteCarregamentoToken = 0;

async function carregarFichaCliente(idcentral, aba = fichaAbaAtual || "geral") {
  const carregamentoToken = ++fichaClienteCarregamentoToken;
  if (String(fichaClienteAtual?.idcentral ?? "") !== String(idcentral)) fecharPainelNotas();
  fichaClienteAtual = null;
  const cabecalho = el("ficha-cliente-cabecalho");
  cabecalho.innerHTML = "";
  const corpo = el("ficha-cliente-corpo");
  corpo.innerHTML = '<p class="placeholder">Carregando...</p>';
  // Lateral certa desde o 1º quadro (antes de /api/ficha responder): abas
  // do cliente vindas do que já está em memória ou do servidor (ver
  // abasFichaConhecidas). Desconhecido = abas opcionais escondidas — nunca
  // mostra uma aba que o cliente não tem pra depois tirar. A aba pedida já
  // fica marcada como ativa.
  const abasPrevias = abasFichaConhecidas(idcentral) || { implantacao: false, marcos: false, migracao: false, churn: false };
  aplicarAbasFicha(abasPrevias);
  const abaPrevia = aba === FICHA_ABA_PADRAO ? (abasPrevias.churn ? "churn" : "geral") : aba;
  marcarAbasSidebarFicha(abasPrevias[abaPrevia] === false ? "geral" : abaPrevia);
  try {
    const r = await fetch(`/api/ficha/${encodeURIComponent(idcentral)}`);
    const data = await parseJsonResponse(r);
    if (carregamentoToken !== fichaClienteCarregamentoToken) return;
    if (!data.ok) {
      el("ficha-aba-migracao").classList.add("hidden");
      fichaClienteCache.delete(idcentral);
      mostrarErroEmNode(corpo, data.error || "Cliente não encontrado.");
      return;
    }
    if (data.implantacao) invalidarCacheFichaTimeline(data.implantacao.id);
    fichaClienteAtual = data;
    fichaClienteCache.set(idcentral, data);
    const nome = (data.implantacao && data.implantacao.cliente) || (data.migracao && data.migracao.nome) || idcentral;
    topbarTitulo.textContent = `${nome} (#${idcentral})`;
    // Nome do cliente + engrenagem fica fora do conteúdo que troca a cada aba
    // (não é mais reconstruído em toda mostrarFichaAba) — menos repetição,
    // menos espaço de título ocupado em cada aba.
    cabecalho.innerHTML = "";
    cabecalho.appendChild(construirFichaHeader(data.implantacao, data.migracao, true));
    const abasDoCliente = aplicarVisibilidadeAbasFicha(data);
    const rotaAtual = resolverCaminho(window.location.pathname);
    const abaPedida = rotaAtual.tela === "ficha" && rotaAtual.idcentral === String(idcentral)
      ? rotaAtual.sub
      : aba;
    // Nenhuma aba pedida: cliente cancelado abre no Churn (2026-12-07).
    const abaAtual = abaPedida === FICHA_ABA_PADRAO ? (abasDoCliente.churn ? "churn" : "geral") : abaPedida;
    const abasEscondidas = FICHA_ABAS_OPCIONAIS.filter((a) => !abasDoCliente[a]);
    const abaFinal = abasEscondidas.includes(abaAtual) ? "geral" : abaAtual;
    // Chamados (ssxdesk) e NPS (Wootric) em segundo plano, disparados ANTES
    // do render: assim a Visão Geral já nasce com os cartões em "Carregando..."
    // no lugar certo, e quando os dados chegam só o conteúdo do cartão é
    // trocado (ver preencherSlotFicha) — a página não é redesenhada.
    if (data.implantacao) carregarChamadosFicha(data.implantacao.id);
    if (data.implantacao) carregarWootricFicha(data.implantacao.id);
    if (data.implantacao) carregarUrsFicha(data.implantacao.id);
    if (data.implantacao) carregarHealthFicha(data.implantacao.id);
    mostrarFichaAba(abaFinal, { semHistorico: abaFinal !== abaPedida });
  } catch (err) {
    if (carregamentoToken !== fichaClienteCarregamentoToken) return;
    mostrarErroEmNode(corpo, String(err));
  }
}

// --- CREDENCIAL SSX DA FICHA (edição, admin-only) ---
const overlayFichaCredencial = el("overlay-ficha-credencial");
const modalFichaCredencialEl = el("modal-ficha-credencial");
const credencialSidebarConfig = el("credencial-sidebar-config");
const formFichaCredencial = el("form-ficha-credencial");
const inputFichaCredencialLogin = el("ficha-credencial-login");
const inputFichaCredencialSenha = el("ficha-credencial-senha");
let fichaCredencialIdcentralAtual = null;

function abrirModalFichaCredencial(idcentral, loginAtual) {
  // Sidebar só aparece quando aberto pela engrenagem da Ficha (mostrarConfigFichaAba
  // chama ativarSidebarConfig logo depois) — nos atalhos diretos (Consulta,
  // Importação, Visão Geral) fica escondida, igual aos outros 2 modais de config.
  credencialSidebarConfig.classList.add("hidden");
  modalFichaCredencialEl.classList.remove("tem-sidebar-config");
  fichaCredencialIdcentralAtual = idcentral;
  inputFichaCredencialLogin.value = loginAtual || "";
  inputFichaCredencialSenha.value = "";
  overlayFichaCredencial.classList.remove("hidden");
  inputFichaCredencialLogin.focus();
}

el("ficha-credencial-modal-fechar").addEventListener("click", () => {
  overlayFichaCredencial.classList.add("hidden");
  fichaConfigContexto = null;
});
credencialSidebarConfig.querySelectorAll(".modal-sidebar-config-item").forEach((btn) => {
  btn.addEventListener("click", () => mostrarConfigFichaAba(btn.dataset.aba));
});

formFichaCredencial.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!fichaCredencialIdcentralAtual) return;
  const payload = {
    login: inputFichaCredencialLogin.value.trim(),
    senha: inputFichaCredencialSenha.value,
  };
  try {
    const r = await fetch(`/api/ficha/${encodeURIComponent(fichaCredencialIdcentralAtual)}/credencial`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
    overlayFichaCredencial.classList.add("hidden");
    fichaConfigContexto = null;
    await carregarFichaCliente(fichaCredencialIdcentralAtual);
  } catch (err) {
    alert(`Erro ao salvar: ${String(err)}`);
  }
});

