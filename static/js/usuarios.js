// --- USUÁRIOS DA FERRAMENTA (login próprio do app, não confundir com "Logins salvos" da SSX) ---
// Vive dentro da tela Configurações (painel Administração do sistema), não
// mais num modal — mesmos ids, só o container mudou.
const listaUsuarios = el("lista-usuarios");
const formNovoUsuario = el("form-novo-usuario");
const inputUsuarioNome = el("usuario-nome");
const inputUsuarioSenha = el("usuario-senha");
const inputUsuarioTipoAcesso = el("usuario-tipo-acesso");
const inputUsuarioArea = el("usuario-area");
const inputUsuarioCargo = el("usuario-cargo");
const inputUsuarioAtivo = el("usuario-ativo");
const inputUsuarioTemCarteira = el("usuario-tem-carteira");
const inputUsuarioResponsavel = el("usuario-responsavel");
const inputUsuarioPrimeiroNome = el("usuario-primeiro-nome");
const inputUsuarioSobrenome = el("usuario-sobrenome");
const btnSalvarUsuario = el("btn-salvar-usuario");
const btnCancelarEdicaoUsuario = el("btn-cancelar-edicao-usuario");
const usuarioFormTitulo = el("usuario-form-titulo");

let usuariosCache = [];
let editandoUsuarioId = null;
// Ordenação da tabela de usuários: clique no cabeçalho alterna crescente/
// decrescente (mesmo padrão th-ordenavel/seta-ordenacao das outras tabelas).
let usuariosOrdem = { coluna: "usuario", dir: 1 };
const USUARIOS_COLUNAS = [
  { chave: "nome", rotulo: "Nome e sobrenome", valor: (u) => [u.nome, u.sobrenome].filter(Boolean).join(" ") },
  { chave: "nome_responsavel", rotulo: "Nome de exibição", valor: (u) => u.nome_responsavel },
  { chave: "usuario", rotulo: "Usuário", valor: (u) => u.usuario },
  { chave: "perfil", rotulo: "Tipo de acesso", valor: (u) => TIPO_ACESSO_LABELS[u.perfil] || u.perfil },
  { chave: "abas", rotulo: "Abas", valor: (u) => rotuloAcessoUsuario(u) },
  { chave: "area", rotulo: "Área", valor: (u) => u.area },
  { chave: "cargo", rotulo: "Cargo", valor: (u) => u.cargo },
  { chave: "atribuicoes", rotulo: "Supervisão e carteira", valor: (u) => chipsAtribuicoesUsuario(u).join(" ") },
  // padStart: a ordenação compara texto; sem carteira = vazio (vai pro fim).
  { chave: "clientes", rotulo: "Clientes", valor: (u) => (u.tem_carteira ? String(totalClientesUsuario(u)).padStart(6, "0") : "") },
  { chave: "ultimo_acesso", rotulo: "Último acesso", valor: (u) => u.ultimo_acesso },
  { chave: "ativo", rotulo: "Ativo", valor: (u) => (u.ativo === false ? "Inativo" : "Ativo") },
];

const TIPO_ACESSO_LABELS = { adm: "Administrador", analista: "Analista", visualizacao: "Visualização" };

// Áreas e cargos vêm do backend (app.AREAS_USUARIO / CARGOS_USUARIO via
// window.EQUIPE_REGRAS) — uma fonte só.
const AREAS_USUARIO = (window.EQUIPE_REGRAS && window.EQUIPE_REGRAS.areas) || [];
const CARGOS_USUARIO = (window.EQUIPE_REGRAS && window.EQUIPE_REGRAS.cargos) || [];

// Preenche um <select> com as opções + um "vazio". Valor atual fora da lista
// (área/cargo antigo) entra como "(antiga)" — sem isso o select caía no vazio
// e salvar apagava o valor do usuário.
function preencherSelectUsuario(select, rotuloVazio, opcoes, valorAtual) {
  select.innerHTML = "";
  select.add(new Option(rotuloVazio, ""));
  opcoes.forEach((o) => select.add(new Option(o, o)));
  if (valorAtual && !opcoes.includes(valorAtual)) {
    select.add(new Option(`${valorAtual} (antiga)`, valorAtual));
  }
  select.value = valorAtual || "";
}

function montarSelectsAreaUsuario(selArea, selCargo, { area = "", cargo = "" } = {}) {
  preencherSelectUsuario(selArea, "Sem área definida", AREAS_USUARIO, area);
  preencherSelectUsuario(selCargo, "Sem cargo definido", CARGOS_USUARIO, cargo);
}

// --- Carteira e supervisão (2026-12-05) ---
// A área decide a lista de responsável: CS -> CSM/Implantador nas fases
// marcadas; Comercial -> Consultor Comercial, sem fase; outras áreas, nada.
// Regras validadas de novo no backend (usuarios_sql.validar_atribuicoes).
const EQUIPE_FASES = (window.EQUIPE_REGRAS && window.EQUIPE_REGRAS.fases) || [];
const AREA_CARTEIRA_COM_FASES = (window.EQUIPE_REGRAS && window.EQUIPE_REGRAS.area_carteira_com_fases) || "CS";
const AREA_CARTEIRA_SEM_FASES = (window.EQUIPE_REGRAS && window.EQUIPE_REGRAS.area_carteira_sem_fases) || "Comercial";
const ROTULO_FASE_EQUIPE = Object.fromEntries(EQUIPE_FASES.map((f) => [f.valor, f.rotulo]));
const ROTULO_VINCULO_CLIENTE = { csm: "CSM", implantador: "Implantador", comercial: "Consultor Comercial" };

function areaTemCarteira(area) {
  return area === AREA_CARTEIRA_COM_FASES || area === AREA_CARTEIRA_SEM_FASES;
}

function rotulosFases(fases) {
  return (fases || []).map((f) => ROTULO_FASE_EQUIPE[f] || f).join(", ");
}

// Componente único de checks de fase (Supervisão, Carteira, lote).
function criarGrupoFases(container) {
  container.innerHTML = "";
  const inputs = EQUIPE_FASES.map((f) => {
    const label = document.createElement("label");
    label.className = "usuario-pilula";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = f.valor;
    label.append(input, ` ${f.rotulo}`);
    container.appendChild(label);
    return input;
  });
  return {
    container,
    get: () => inputs.filter((i) => i.checked).map((i) => i.value),
    set: (fases) => inputs.forEach((i) => { i.checked = (fases || []).includes(i.value); }),
  };
}

// Liga área + toggle de carteira + checks de fase (modal e lote). `preMarcar`
// (só quando o usuário troca a área): CS/Comercial ligam a carteira, as
// outras desligam — tudo editável depois.
// Supervisão só pra área CS com cargo Supervisor (2026-12-05).
const CARGO_SUPERVISOR = "Supervisor";
function ligarCarteiraUsuario({ selArea, toggle, rotulo, fases, secaoCarteira, secaoSupervisao = null, selCargo = null }) {
  const supervisiona = () => selArea.value === AREA_CARTEIRA_COM_FASES && !!selCargo && selCargo.value === CARGO_SUPERVISOR;
  function atualizar(preMarcar = false) {
    const area = selArea.value;
    const cs = area === AREA_CARTEIRA_COM_FASES;
    if (preMarcar) toggle.checked = areaTemCarteira(area);
    secaoCarteira.classList.toggle("hidden", !areaTemCarteira(area));
    if (secaoSupervisao) secaoSupervisao.classList.toggle("hidden", !supervisiona());
    rotulo.textContent = cs
      ? "Tem carteira — aparece como CSM/Implantador nas fases marcadas"
      : "Tem carteira — aparece como Consultor Comercial";
    (fases.container.closest(".usuario-subopcoes") || fases.container).classList.toggle("hidden", !(cs && toggle.checked));
  }
  selArea.addEventListener("change", () => atualizar(true));
  if (selCargo) selCargo.addEventListener("change", () => atualizar(false));
  toggle.addEventListener("change", () => atualizar(false));
  return {
    atualizar,
    // Payload já no formato da API; null + mensagem quando inválido.
    ler(supervisao = null) {
      const area = selArea.value;
      const cs = area === AREA_CARTEIRA_COM_FASES;
      const temCarteira = areaTemCarteira(area) && toggle.checked;
      const carteiraFases = cs && temCarteira ? fases.get() : [];
      if (cs && temCarteira && !carteiraFases.length) return { erro: "Marque pelo menos uma fase da carteira." };
      const payload = { tem_carteira: temCarteira, carteira_fases: carteiraFases };
      if (supervisao) payload.supervisiona = supervisiona() ? supervisao.get() : [];
      return { payload };
    },
  };
}

const ICONE_LAPIS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const ICONE_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
function criarBotaoIconeUsuario(rotulo, svg, perigo = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `btn-icone${perigo ? " btn-icone-perigo" : ""}`;
  b.title = rotulo;
  b.setAttribute("aria-label", rotulo);
  b.innerHTML = svg;
  return b;
}

// Barra lateral do modal de usuário: "dados" | "acesso" | "transferir".
// "dados" e "acesso" moram no mesmo <form> (um submit salva os dois);
// "transferir" fica fora dele, então o form inteiro some nesse painel.
let usuarioEmEdicao = null;
function mostrarPainelUsuario(painel) {
  document.querySelectorAll("#usuario-modal-nav .usuario-modal-nav-item").forEach((b) =>
    b.classList.toggle("ativo", b.dataset.painel === painel));
  document.querySelectorAll(".usuario-modal-conteudo [data-painel]").forEach((d) =>
    d.classList.toggle("hidden", d.dataset.painel !== painel));
  formNovoUsuario.classList.toggle("hidden", painel === "transferir");
}

function abrirTransferenciaNoModal(u, opcoes = {}) {
  mostrarPainelUsuario("transferir");
  abrirTransferirCarteira({
    area: u.area, tipo: u.area === AREA_CARTEIRA_SEM_FASES ? "comercial" : "csm",
    origemId: u.id, origemNome: u.nome_responsavel || u.usuario,
    container: el("usuario-painel-transferir"),
    aoConcluir: async () => {
      await carregarAppUsuarios();
      usuarioEmEdicao = usuariosCache.find((x) => x.id === u.id) || u;
      transferirSimular();
    },
    ...opcoes,
  });
}

document.querySelectorAll("#usuario-modal-nav .usuario-modal-nav-item").forEach((b) => {
  b.addEventListener("click", () => {
    if (b.dataset.painel === "transferir" && usuarioEmEdicao) abrirTransferenciaNoModal(usuarioEmEdicao);
    else mostrarPainelUsuario(b.dataset.painel);
  });
});

function chipsAtribuicoesUsuario(u) {
  const chips = [];
  if ((u.supervisiona || []).length) chips.push(`Supervisiona: ${rotulosFases(u.supervisiona)}`);
  if (u.tem_carteira) {
    chips.push(u.area === AREA_CARTEIRA_SEM_FASES ? "Carteira: Comercial" : `Carteira: ${rotulosFases(u.carteira_fases)}`);
  }
  return chips;
}

function totalClientesUsuario(u) {
  const c = u.clientes || {};
  return (c.csm || 0) + (c.implantador || 0) + (c.comercial || 0);
}

// Lista do 409 (clientes que ainda são da pessoa) — modal e tabela.
function renderClientesPendentesUsuario(container, data, usuario = null) {
  container.innerHTML = "";
  const p = document.createElement("p");
  p.textContent = data.error || "Há clientes que precisam ser reatribuídos antes.";
  const ul = document.createElement("ul");
  (data.clientes || []).forEach((c) => {
    const li = document.createElement("li");
    const fase = c.fase ? ` · ${ROTULO_FASE_EQUIPE[c.fase] || c.fase}` : "";
    li.textContent = `${c.cliente}${c.idcentral ? ` (${c.idcentral})` : ""} — ${ROTULO_VINCULO_CLIENTE[c.vinculo] || c.vinculo}${fase}`;
    ul.appendChild(li);
  });
  container.append(p, ul);
  // Fase 4: oferece transferir os clientes listados (só admin vê esta tela).
  const pendentes = data.clientes || [];
  if (usuario && pendentes.length) {
    const tipo = pendentes[0].vinculo;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-secondary";
    btn.textContent = "Transferir agora";
    const clienteIds = pendentes.filter((c) => c.vinculo === tipo).map((c) => c.cliente_id);
    btn.addEventListener("click", () => {
      if (container === usuarioPendentes) {
        container.classList.add("hidden");
        return abrirTransferenciaNoModal(usuario, { tipo, clienteIds });
      }
      abrirTransferirCarteira({
        area: usuario.area, tipo, origemId: usuario.id, origemNome: usuario.nome_responsavel || usuario.usuario,
        clienteIds, aoConcluir: () => { container.classList.add("hidden"); carregarAppUsuarios(); },
      });
    });
    container.appendChild(btn);
  }
  container.classList.remove("hidden");
}

// --- Transferir carteira (2026-12-05, só admin) ---
const QUERY_DESTINO_TRANSFERIR = { csm: "carteira=CS", implantador: "carteira=CS&fase=implantacao", comercial: "carteira=Comercial" };
let transferirCtx = null;

// `container`: onde o formulário aparece (painel do modal de usuário); sem
// ele, abre no overlay próprio. `area` da origem limita o tipo: CS só
// transfere CSM/Implantador, Comercial só Consultor Comercial.
function abrirTransferirCarteira({ tipo = "csm", origemId = null, origemNome = "", clienteIds = null,
  aoConcluir = null, area = "", container = null }) {
  transferirCtx = { origemId, clienteIds, aoConcluir };
  const form = el("transferir-form");
  (container || el("transferir-casa")).appendChild(form);
  if (container) container.classList.remove("hidden");
  [...el("transferir-tipo").options].forEach((o) => {
    o.hidden = (area === AREA_CARTEIRA_SEM_FASES && o.value !== "comercial")
      || (area === AREA_CARTEIRA_COM_FASES && o.value === "comercial");
  });
  el("transferir-origem").textContent = origemId
    ? `De: ${origemNome}${clienteIds ? ` · ${clienteIds.length} cliente(s)` : " · todos os clientes"}`
    : `${clienteIds.length} cliente(s) selecionado(s) — sai de cada responsável atual`;
  el("transferir-tipo").value = tipo;
  el("transferir-motivo").value = "";
  if (!container) el("overlay-transferir").classList.remove("hidden");
  transferirCarregarDestinos();
}

async function transferirCarregarDestinos() {
  const tipo = el("transferir-tipo").value;
  const sel = el("transferir-destino");
  sel.innerHTML = '<option value="">Destino…</option>';
  (await buscarUsuariosOpcoes(QUERY_DESTINO_TRANSFERIR[tipo]))
    .filter((u) => u.id !== transferirCtx.origemId)
    .forEach((u) => sel.add(new Option(u.nome, u.id)));
  transferirSimular();
}

function transferirPayload(extra = {}) {
  return {
    tipo: el("transferir-tipo").value, destino_id: el("transferir-destino").value,
    origem_id: transferirCtx.origemId, cliente_ids: transferirCtx.clienteIds, ...extra,
  };
}

async function transferirChamar(payload) {
  const r = await fetch("/api/clientes/transferir-responsavel", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  return parseJsonResponse(r);
}

async function transferirSimular() {
  const lista = el("transferir-clientes");
  const inelegiveis = el("transferir-inelegiveis");
  const btn = el("transferir-confirmar");
  lista.innerHTML = "";
  inelegiveis.classList.add("hidden");
  btn.disabled = true;
  if (!el("transferir-destino").value) return;
  const data = await transferirChamar(transferirPayload({ simular: true }));
  if (!data.ok) return alert(data.error || "Falha ao simular.");
  data.transferiveis.forEach((c) => {
    const label = document.createElement("label");
    label.className = "usuario-check";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = true;
    cb.value = c.cliente_id;
    cb.addEventListener("change", () => { btn.disabled = !lista.querySelector("input:checked"); });
    label.append(cb, ` ${c.cliente}${c.atual_nome ? ` (hoje: ${c.atual_nome})` : ""}`);
    lista.appendChild(label);
  });
  if (!data.transferiveis.length) lista.textContent = "Nenhum cliente pode ir para esse destino.";
  if (data.inelegiveis.length) {
    inelegiveis.innerHTML = "";
    const p = document.createElement("p");
    p.textContent = "Sem destino elegível (não serão transferidos):";
    const ul = document.createElement("ul");
    data.inelegiveis.forEach((c) => {
      const li = document.createElement("li");
      li.textContent = `${c.cliente} — ${c.motivo}`;
      ul.appendChild(li);
    });
    inelegiveis.append(p, ul);
    inelegiveis.classList.remove("hidden");
  }
  btn.disabled = !data.transferiveis.length;
}

el("transferir-tipo").addEventListener("change", transferirCarregarDestinos);
el("transferir-destino").addEventListener("change", transferirSimular);
el("transferir-fechar").addEventListener("click", () => el("overlay-transferir").classList.add("hidden"));
el("transferir-confirmar").addEventListener("click", async () => {
  const ids = [...el("transferir-clientes").querySelectorAll("input:checked")].map((i) => Number(i.value));
  if (!ids.length) return;
  const btn = el("transferir-confirmar");
  btn.disabled = true;
  const data = await transferirChamar(transferirPayload({ cliente_ids: ids, motivo: el("transferir-motivo").value }));
  if (!data.ok) {
    btn.disabled = false;
    return alert(data.error || "Falha ao transferir.");
  }
  el("overlay-transferir").classList.add("hidden");
  alert(`${data.transferidos.length} cliente(s) transferido(s) para ${data.destino.nome}.`);
  delete nomesFiltroResponsaveisCache.cs;
  delete nomesFiltroResponsaveisCache.comercial;
  if (transferirCtx.aoConcluir) transferirCtx.aoConcluir();
});

// Seleção múltipla nas listas de clientes (só admin): checkbox na 1ª coluna
// + botão "Transferir responsável (N)" ao lado de `ancora`. Tipo pré-marcado
// pelo que a coluna mostra (implantador se todos em implantação), editável.
// Com `alternar` (botão ⇄, CRM > Clientes), os checkboxes só aparecem com o
// modo ligado; desligar limpa a seleção. Sem ele, ficam sempre visíveis.
const selecoesTransferencia = {};
const modosTransferencia = {};
function selecaoTransferencia(chave, corpo, ancora, aoConcluir, alternar = null) {
  if (alternar) alternar.classList.toggle("hidden", USUARIO_PERFIL_ATUAL !== "adm");
  if (USUARIO_PERFIL_ATUAL !== "adm" || !ancora) return null;
  const sel = (selecoesTransferencia[chave] ||= new Map());
  const tabela = corpo.closest("table");
  const trHead = tabela.querySelector("thead tr");
  if (trHead && !trHead.querySelector(".th-selecao")) {
    const th = document.createElement("th");
    th.className = "th-selecao";
    trHead.prepend(th);
  }
  let btn = document.getElementById(`btn-transferir-${chave}`);
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = `btn-transferir-${chave}`;
    btn.className = "btn-secondary";
    btn.addEventListener("click", () => {
      const clientes = [...sel.values()];
      abrirTransferirCarteira({
        tipo: clientes.every((c) => emImplantacao(c)) ? "implantador" : "csm",
        clienteIds: clientes.map((c) => c.id),
        aoConcluir: () => { sel.clear(); aoConcluir(); },
      });
    });
    ancora.after(btn);
  }
  const atualizar = () => {
    btn.textContent = `Transferir responsável (${sel.size})`;
    btn.classList.toggle("hidden", !sel.size);
  };
  if (alternar) {
    const aplicarModo = () => {
      const ligado = !!modosTransferencia[chave];
      tabela.classList.toggle("selecao-oculta", !ligado);
      alternar.classList.toggle("ativo", ligado);
      alternar.setAttribute("aria-pressed", String(ligado));
    };
    if (!alternar.dataset.instalado) {
      alternar.dataset.instalado = "1";
      alternar.addEventListener("click", () => {
        modosTransferencia[chave] = !modosTransferencia[chave];
        if (!modosTransferencia[chave]) {
          sel.clear();
          tabela.querySelectorAll(".td-selecao input").forEach((cb) => { cb.checked = false; });
        }
        aplicarModo();
        atualizar();
      });
    }
    aplicarModo();
  }
  atualizar();
  return {
    linha(tr, c) {
      const td = document.createElement("td");
      td.className = "td-selecao";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = sel.has(c.id);
      cb.title = "Selecionar para transferir responsável";
      cb.addEventListener("change", () => {
        if (cb.checked) sel.set(c.id, c); else sel.delete(c.id);
        atualizar();
      });
      // A célula inteira é a área do checkbox: clicar nela marca/desmarca e
      // não abre a ficha do cliente (o clique da linha fica de fora).
      td.addEventListener("click", (e) => {
        e.stopPropagation();
        if (e.target !== cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event("change")); }
      });
      td.appendChild(cb);
      tr.prepend(td);
    },
  };
}

// Rótulo de área (a subárea saiu em 2026-12-05).
function rotuloAreaUsuario(u) {
  return u.area || "";
}

// Erro dentro do próprio modal — mostrarErro() escreve na área principal, que
// fica atrás do overlay, e a falha passava despercebida ("não faz nada").
const usuariosErro = el("usuarios-erro");
function mostrarErroUsuarios(msg) {
  usuariosErro.textContent = msg ? "Erro: " + msg : "";
  usuariosErro.classList.toggle("hidden", !msg);
}

const usuarioPendentes = el("usuario-pendentes");
const usuarioSupervisao = criarGrupoFases(el("usuario-supervisiona"));
const usuarioCarteiraFases = criarGrupoFases(el("usuario-carteira-fases"));
const usuarioCarteira = ligarCarteiraUsuario({
  selArea: inputUsuarioArea,
  toggle: inputUsuarioTemCarteira,
  rotulo: el("usuario-tem-carteira-rotulo"),
  fases: usuarioCarteiraFases,
  secaoCarteira: el("usuario-secao-carteira"),
  secaoSupervisao: el("usuario-secao-supervisao"),
  selCargo: inputUsuarioCargo,
});
let editandoUsuarioAtivo = true;

// --- Perfil de acesso por aba no modal (2026-12-09, etapa 1) ---
// Template LIGADO: mudar o template muda pra todo mundo que segue ele.
// acessoPersonalizadas: null = segue o template (ou acesso total, sem
// template); objeto = personalizado, parou de seguir ({} = nenhuma aba além
// das sempre liberadas). NUNCA tratar null e {} como iguais. Mexer em
// qualquer checkbox vira personalizado; "Voltar a seguir o template" volta
// a null. Regra de resolução: permissoes.abas_efetivas (backend).
const selectUsuarioPerfilAcesso = el("usuario-perfil-acesso");
const usuarioAcessoAviso = el("usuario-acesso-aviso");
const usuarioAcessoSugestao = el("usuario-acesso-sugestao");
let acessoTemplateId = null;
let acessoPersonalizadas = null;
let acessoAviso = "";
let acessoTemplateEscolhidoAMao = false;
let acessoCarregamento = 0;
const arvoreUsuarioAcesso = criarArvoreAbas(el("usuario-acesso-arvore"), {
  aoMudar: (chaves) => {
    if (acessoPersonalizadas === null) {
      const template = perfilAcessoPorId(acessoTemplateId);
      acessoAviso = template
        ? `Este usuário vai deixar de seguir o template ${template.nome}.`
        : "Este usuário vai deixar de ver o padrão (todas as abas, menos Configurações) e passa a ver só as abas marcadas.";
    }
    acessoPersonalizadas = permissoesDeAbas(chaves);
    atualizarAcessoUsuario();
  },
});

function rotuloAcessoUsuario(u) {
  if (u.perfil === "adm") return "Acesso total";
  // != null: {} (personalizado sem nenhuma aba) também é personalizado.
  if (u.permissoes_personalizadas != null) return "Personalizado";
  if (u.perfil_acesso_id != null) return (perfilAcessoPorId(u.perfil_acesso_id) || {}).nome || "Template";
  return "Padrão";
}

function preencherSelectPerfilAcesso() {
  const templates = perfisAcessoCache || [];
  selectUsuarioPerfilAcesso.replaceChildren(
    new Option("Nenhum (todas as abas, menos Configurações)", ""),
    ...templates.map((t) => new Option(t.area ? `${t.nome} · ${t.area}` : t.nome, String(t.id))),
  );
  if (acessoTemplateId != null && !templates.some((t) => t.id === acessoTemplateId)) {
    selectUsuarioPerfilAcesso.add(new Option(`Template #${acessoTemplateId}`, String(acessoTemplateId)));
  }
  selectUsuarioPerfilAcesso.value = acessoTemplateId == null ? "" : String(acessoTemplateId);
}

function atualizarAcessoUsuario() {
  const template = perfilAcessoPorId(acessoTemplateId);
  const adm = inputUsuarioTipoAcesso.value === "adm";
  const personalizado = acessoPersonalizadas !== null;
  el("usuario-acesso-personalizado").classList.toggle("hidden", !personalizado);
  el("usuario-acesso-personalizado-rotulo").textContent = template
    ? `Personalizado (baseado em ${template.nome})` : "Personalizado";
  el("btn-usuario-voltar-template").textContent = acessoTemplateId != null
    ? "Voltar a seguir o template" : "Voltar ao padrão";
  usuarioAcessoAviso.textContent = acessoAviso;
  usuarioAcessoAviso.classList.toggle("hidden", !acessoAviso || adm);
  el("usuario-acesso-nota-adm").classList.toggle("hidden", !adm);
  let chaves;
  if (adm) chaves = todasAsAbas();
  else if (personalizado) chaves = abasDePermissoes(acessoPersonalizadas);
  else if (acessoTemplateId != null) chaves = template ? abasDePermissoes(template.permissoes) : new Set();
  else chaves = abasPadrao();
  arvoreUsuarioAcesso.definir(chaves);
  arvoreUsuarioAcesso.desabilitar(adm);
}

// Abre o painel com o estado do usuário (null = criando). Os templates vêm
// de /api/perfis-acesso; enquanto não chegam, o select mostra o id guardado.
async function iniciarAcessoUsuario(u) {
  const carregamento = ++acessoCarregamento;
  acessoTemplateId = u && u.perfil_acesso_id != null ? u.perfil_acesso_id : null;
  acessoPersonalizadas = u && u.permissoes_personalizadas != null ? u.permissoes_personalizadas : null;
  acessoAviso = "";
  acessoTemplateEscolhidoAMao = false;
  usuarioAcessoSugestao.classList.add("hidden");
  preencherSelectPerfilAcesso();
  atualizarAcessoUsuario();
  try {
    await carregarPerfisAcesso();
  } catch (erro) {
    return;
  }
  if (carregamento !== acessoCarregamento) return;
  preencherSelectPerfilAcesso();
  if (!u) sugerirPerfilAcessoPelaArea();
  atualizarAcessoUsuario();
}

// Ao CRIAR: sugere o template cuja área bate com a escolhida em "Dados do
// usuário" — só sugere (a pessoa pode trocar); para de sugerir depois que
// alguém escolheu o template à mão ou personalizou.
function sugerirPerfilAcessoPelaArea() {
  if (editandoUsuarioId || acessoTemplateEscolhidoAMao || acessoPersonalizadas !== null) return;
  const area = inputUsuarioArea.value;
  const sugerido = area ? (perfisAcessoCache || []).find((t) => t.area === area) : null;
  acessoTemplateId = sugerido ? sugerido.id : null;
  usuarioAcessoSugestao.textContent = sugerido ? `Sugerido pela área ${area}.` : "";
  usuarioAcessoSugestao.classList.toggle("hidden", !sugerido);
  preencherSelectPerfilAcesso();
  atualizarAcessoUsuario();
}

selectUsuarioPerfilAcesso.addEventListener("change", () => {
  // Escolher um template no select = passar a seguir ele (sai do personalizado).
  acessoTemplateId = selectUsuarioPerfilAcesso.value ? Number(selectUsuarioPerfilAcesso.value) : null;
  acessoPersonalizadas = null;
  acessoAviso = "";
  acessoTemplateEscolhidoAMao = true;
  usuarioAcessoSugestao.classList.add("hidden");
  atualizarAcessoUsuario();
});
el("btn-usuario-voltar-template").addEventListener("click", () => {
  acessoPersonalizadas = null;
  acessoAviso = "";
  atualizarAcessoUsuario();
});
inputUsuarioTipoAcesso.addEventListener("change", atualizarAcessoUsuario);
inputUsuarioArea.addEventListener("change", sugerirPerfilAcessoPelaArea);
// "Gerenciar templates" abre em outra aba do navegador (não perde o que já foi
// preenchido aqui); ao voltar pra esta, a lista de templates é recarregada.
window.addEventListener("focus", async () => {
  if (overlayUsuario.classList.contains("hidden")) return;
  try {
    await carregarPerfisAcesso();
  } catch (erro) {
    return;
  }
  preencherSelectPerfilAcesso();
  atualizarAcessoUsuario();
});

async function carregarAppUsuarios() {
  try {
    // Templates de acesso só pra tag "Abas" da lista — falha não bloqueia.
    const [r] = await Promise.all([fetch("/api/app-usuarios"), carregarPerfisAcesso().catch(() => null)]);
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroUsuarios(data.error || "Falha ao carregar usuários.");
    usuariosCache = data.usuarios || [];
    renderListaUsuarios();
  } catch (err) {
    mostrarErroUsuarios(String(err));
  }
}

function renderListaUsuarios() {
  listaUsuarios.innerHTML = "";
  if (usuariosCache.length === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum usuário cadastrado ainda.";
    listaUsuarios.appendChild(p);
    return;
  }

  const table = document.createElement("table");
  table.className = "tabela-credenciais";
  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  USUARIOS_COLUNAS.forEach((col) => {
    const th = document.createElement("th");
    th.textContent = col.rotulo;
    th.className = "th-ordenavel";
    th.title = "Clique para ordenar";
    if (usuariosOrdem.coluna === col.chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = usuariosOrdem.dir === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      usuariosOrdem = usuariosOrdem.coluna === col.chave
        ? { coluna: col.chave, dir: -usuariosOrdem.dir }
        : { coluna: col.chave, dir: 1 };
      renderListaUsuarios();
    });
    trHead.appendChild(th);
  });
  trHead.appendChild(document.createElement("th"));
  thead.appendChild(trHead);
  table.appendChild(thead);

  const colunaOrdem = USUARIOS_COLUNAS.find((c) => c.chave === usuariosOrdem.coluna) || USUARIOS_COLUNAS[0];

  const tbody = document.createElement("tbody");
  usuariosCache
    .slice()
    // Valor vazio sempre no fim, nas duas direções; empate desempata pelo
    // login. String() porque doc sem "usuario" quebrava o sort.
    .sort((a, b) => {
      const va = String(colunaOrdem.valor(a) || "");
      const vb = String(colunaOrdem.valor(b) || "");
      if (!va !== !vb) return va ? -1 : 1;
      return (va.localeCompare(vb, "pt-BR", { sensitivity: "base" }) * usuariosOrdem.dir)
        || String(a.usuario || "").localeCompare(String(b.usuario || ""), "pt-BR");
    })
    .forEach((u) => {
      const tr = document.createElement("tr");

      const tdNomeCompleto = document.createElement("td");
      tdNomeCompleto.textContent = [u.nome, u.sobrenome].filter(Boolean).join(" ") || "-";

      const tdNome = document.createElement("td");
      tdNome.textContent = u.usuario || "(sem nome)";
      if (u.senha_provisoria) {
        const tag = document.createElement("span");
        tag.className = "usuario-tag-senha-provisoria";
        tag.textContent = "senha provisória";
        tag.title = "Senha definida pelo admin — a pessoa ainda não trocou pela senha pessoal.";
        tdNome.append(" ", tag);
      }

      const tdTipoAcesso = document.createElement("td");
      tdTipoAcesso.textContent = TIPO_ACESSO_LABELS[u.perfil] || u.perfil;

      const tdAbas = document.createElement("td");
      const tagAbas = document.createElement("span");
      tagAbas.className = "tag-resumo usuario-chip usuario-tag-acesso";
      tagAbas.textContent = rotuloAcessoUsuario(u);
      if (tagAbas.textContent === "Personalizado") {
        tagAbas.classList.add("personalizado");
        const base = perfilAcessoPorId(u.perfil_acesso_id);
        if (base) tagAbas.title = `Baseado em ${base.nome}`;
      }
      tdAbas.appendChild(tagAbas);

      const tdArea = document.createElement("td");
      tdArea.textContent = u.area || "-";

      const tdAtribuicoes = document.createElement("td");
      const chips = chipsAtribuicoesUsuario(u);
      if (!chips.length) tdAtribuicoes.textContent = "-";
      chips.forEach((texto) => {
        const chip = document.createElement("span");
        chip.className = "tag-resumo usuario-chip";
        chip.textContent = texto;
        tdAtribuicoes.appendChild(chip);
      });

      // Contagem só pra quem tem carteira; sem carteira mas com cliente
      // pendurado (dado antigo) aparece com alerta.
      const tdClientes = document.createElement("td");
      const totalClientes = totalClientesUsuario(u);
      const c = u.clientes || {};
      tdClientes.title = ["csm", "implantador", "comercial"]
        .filter((k) => c[k]).map((k) => `${ROTULO_VINCULO_CLIENTE[k]}: ${c[k]}`).join(" · ");
      if (u.tem_carteira) {
        tdClientes.textContent = String(totalClientes);
      } else if (totalClientes) {
        tdClientes.textContent = `⚠ ${totalClientes}`;
        tdClientes.title = `Sem carteira, mas ainda responsável por clientes. ${tdClientes.title}`;
      } else {
        tdClientes.textContent = "-";
      }

      const tdCargo = document.createElement("td");
      tdCargo.textContent = u.cargo || "-";

      const tdResponsavel = document.createElement("td");
      tdResponsavel.textContent = u.nome_responsavel || "-";

      const tdUltimoAcesso = document.createElement("td");
      tdUltimoAcesso.className = "usuario-ultimo-acesso";
      if (u.ultimo_acesso) {
        tdUltimoAcesso.textContent = usuarioRotuloUltimoAcesso(u.ultimo_acesso);
        tdUltimoAcesso.title = feedFormatarData(u.ultimo_acesso);
        if (presencaOnline.has(u.id) && u.ativo !== false) tdUltimoAcesso.classList.add("online");
      } else {
        tdUltimoAcesso.textContent = "Nunca acessou";
        tdUltimoAcesso.classList.add("nunca");
      }

      const tdAtivo = document.createElement("td");
      const sw = document.createElement("label");
      sw.className = "switch-tema";
      sw.title = u.ativo === false ? "Desativado — clique para reativar" : "Ativo — clique para desativar";
      const swInput = document.createElement("input");
      swInput.type = "checkbox";
      swInput.checked = u.ativo !== false;
      const swTrilho = document.createElement("span");
      swTrilho.className = "switch-tema-trilho";
      sw.append(swInput, swTrilho);
      swInput.addEventListener("change", () => alternarAtivoUsuario(u, swInput));
      tdAtivo.appendChild(sw);
      if (u.ativo === false) tr.classList.add("usuario-inativo");

      const tdAcoes = document.createElement("td");
      tdAcoes.className = "acoes-credencial";

      // Só dois ícones (2026-12-05): lápis = editar (a transferência de
      // carteira fica dentro do modal), X = excluir.
      const btnEditar = criarBotaoIconeUsuario("Editar usuário", ICONE_LAPIS);
      btnEditar.addEventListener("click", () => abrirEdicaoUsuario(u));
      const btnExcluir = criarBotaoIconeUsuario("Excluir usuário", ICONE_X, true);
      btnExcluir.addEventListener("click", () => excluirAppUsuario(u.id));
      tdAcoes.classList.add("acoes-usuario-icone");
      tdAcoes.append(btnEditar, btnExcluir);

      tr.appendChild(tdNomeCompleto);
      tr.appendChild(tdResponsavel);
      tr.appendChild(tdNome);
      tr.appendChild(tdTipoAcesso);
      tr.appendChild(tdAbas);
      tr.appendChild(tdArea);
      tr.appendChild(tdCargo);
      tr.appendChild(tdAtribuicoes);
      tr.appendChild(tdClientes);
      tr.appendChild(tdUltimoAcesso);
      tr.appendChild(tdAtivo);
      tr.appendChild(tdAcoes);
      tbody.appendChild(tr);
    });
  table.appendChild(tbody);
  listaUsuarios.appendChild(table);
}

// "Online agora" / "há 12 min" / "há 3 dias" / "há 2 meses".
function usuarioRotuloUltimoAcesso(iso) {
  const seg = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seg < 180) return "Online agora";
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
  const dias = Math.floor(seg / 86400);
  if (dias < 60) return dias === 1 ? "ontem" : `há ${dias} dias`;
  return `há ${Math.floor(dias / 30)} meses`;
}

async function alternarAtivoUsuario(u, input) {
  const ativo = input.checked;
  if (!ativo && !confirm(`Desativar ${u.nome_responsavel || u.usuario}? A pessoa não consegue mais entrar e some das listas de responsável e menções. O histórico é mantido.`)) {
    input.checked = true;
    return;
  }
  input.disabled = true;
  try {
    const r = await fetch(`/api/app-usuarios/${encodeURIComponent(u.id)}/ativo`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo }),
    });
    const data = await parseJsonResponse(r);
    if (r.status === 409 && data.codigo === "clientes_pendentes") {
      input.checked = !ativo;
      input.disabled = false;
      renderClientesPendentesUsuario(usuariosErro, data, u);
      return;
    }
    if (!data.ok) throw new Error(data.error || "Falha ao alterar o status.");
    u.ativo = ativo;
    mentionUsuariosCache = null;
    mostrarErroUsuarios("");
    renderListaUsuarios();
  } catch (e) {
    input.checked = !ativo;
    input.disabled = false;
    mostrarErroUsuarios(e.message);
  }
}

function resetFormUsuario() {
  formNovoUsuario.reset();
  editandoUsuarioId = null;
  inputUsuarioSenha.placeholder = "Senha";
  inputUsuarioSenha.required = true;
  inputUsuarioTipoAcesso.value = "analista";
  montarSelectsAreaUsuario(inputUsuarioArea, inputUsuarioCargo);
  usuarioSupervisao.set([]);
  usuarioCarteiraFases.set([]);
  inputUsuarioTemCarteira.checked = false;
  inputUsuarioAtivo.checked = true;
  el("usuario-ativo-linha").classList.add("hidden"); // usuário novo nasce ativo
  usuarioEmEdicao = null;
  el("usuario-nav-transferir").classList.add("hidden");
  acessoCarregamento++; // descarta carregamento de templates ainda em andamento
  acessoTemplateId = null;
  acessoPersonalizadas = null;
  acessoAviso = "";
  mostrarPainelUsuario("dados");
  usuarioPendentes.classList.add("hidden");
  usuarioCarteira.atualizar();
  btnSalvarUsuario.textContent = "Adicionar";
  btnCancelarEdicaoUsuario.classList.add("hidden");
  usuarioFormTitulo.textContent = "Adicionar usuário";
  inputUsuarioSenha.type = "password";
  overlayUsuario.classList.add("hidden");
}

// Modal de criar/editar usuário (2026-12-01).
// Senha padrão (provisória — a pessoa é convidada a trocar no 1º acesso).
el("btn-usuario-senha-padrao").addEventListener("click", () => {
  inputUsuarioSenha.value = "123456";
  inputUsuarioSenha.type = "text"; // mostra pro admin ver o que foi preenchido
});
inputUsuarioSenha.addEventListener("input", () => { inputUsuarioSenha.type = "password"; });
const overlayUsuario = el("overlay-usuario");
el("btn-abrir-novo-usuario").addEventListener("click", () => {
  resetFormUsuario();
  iniciarAcessoUsuario(null);
  overlayUsuario.classList.remove("hidden");
  inputUsuarioPrimeiroNome.focus();
});
el("usuario-modal-fechar").addEventListener("click", resetFormUsuario);
overlayUsuario.addEventListener("keydown", (e) => { if (e.key === "Escape") resetFormUsuario(); });

function abrirEdicaoUsuario(u) {
  inputUsuarioNome.value = u.usuario;
  inputUsuarioSenha.value = "";
  inputUsuarioSenha.placeholder = "Senha (deixe em branco pra manter)";
  inputUsuarioSenha.required = false;
  inputUsuarioTipoAcesso.value = u.perfil || "analista";
  montarSelectsAreaUsuario(inputUsuarioArea, inputUsuarioCargo, u);
  usuarioSupervisao.set(u.supervisiona);
  usuarioCarteiraFases.set(u.carteira_fases);
  inputUsuarioTemCarteira.checked = !!u.tem_carteira;
  inputUsuarioAtivo.checked = u.ativo !== false;
  el("usuario-ativo-linha").classList.remove("hidden");
  usuarioEmEdicao = u;
  el("usuario-nav-transferir").classList.toggle("hidden",
    !(areaTemCarteira(u.area) && (u.tem_carteira || totalClientesUsuario(u))));
  mostrarPainelUsuario("dados");
  iniciarAcessoUsuario(u);
  usuarioPendentes.classList.add("hidden");
  usuarioCarteira.atualizar();
  inputUsuarioResponsavel.value = u.nome_responsavel || "";
  inputUsuarioPrimeiroNome.value = u.nome || "";
  inputUsuarioSobrenome.value = u.sobrenome || "";
  editandoUsuarioId = u.id;
  editandoUsuarioAtivo = u.ativo !== false;
  btnSalvarUsuario.textContent = "Salvar edição";
  btnCancelarEdicaoUsuario.classList.remove("hidden");
  usuarioFormTitulo.textContent = "Editar usuário";
  btnCancelarEdicaoUsuario.classList.add("hidden");
  overlayUsuario.classList.remove("hidden");
  inputUsuarioPrimeiroNome.focus();
}

btnCancelarEdicaoUsuario.addEventListener("click", resetFormUsuario);
montarSelectsAreaUsuario(inputUsuarioArea, inputUsuarioCargo);
usuarioCarteira.atualizar();

async function salvarAtivoUsuario(usuarioId, ativo) {
  const r = await fetch(`/api/app-usuarios/${encodeURIComponent(usuarioId)}/ativo`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo }),
  });
  return { r, data: await parseJsonResponse(r) };
}

// Campo obrigatório vazio no painel que não está aberto: o navegador não
// consegue mostrar o balão num campo escondido e o submit "não faz nada" —
// troca pro painel do campo antes da validação nativa rodar.
btnSalvarUsuario.addEventListener("click", () => {
  const invalido = formNovoUsuario.querySelector(":invalid");
  const painel = invalido && invalido.closest("[data-painel]");
  if (painel) mostrarPainelUsuario(painel.dataset.painel);
});

formNovoUsuario.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    usuario: inputUsuarioNome.value.trim(),
    senha: inputUsuarioSenha.value,
    perfil: inputUsuarioTipoAcesso.value,
    area: inputUsuarioArea.value,
    cargo: inputUsuarioCargo.value,
    nome_responsavel: inputUsuarioResponsavel.value,
    nome: inputUsuarioPrimeiroNome.value,
    sobrenome: inputUsuarioSobrenome.value,
    // Os dois sempre juntos (um PUT/POST só). null ≠ {} — ver acessoPersonalizadas.
    perfil_acesso_id: acessoTemplateId,
    permissoes_personalizadas: acessoPersonalizadas,
  };
  if (!payload.usuario) return;
  if (!editandoUsuarioId && !payload.senha) return;
  const atribuicoes = usuarioCarteira.ler(usuarioSupervisao);
  if (atribuicoes.erro) {
    mostrarPainelUsuario("dados");
    return alert(atribuicoes.erro);
  }
  Object.assign(payload, atribuicoes.payload);
  usuarioPendentes.classList.add("hidden");
  try {
    const url = editandoUsuarioId ? `/api/app-usuarios/${editandoUsuarioId}` : "/api/app-usuarios";
    const method = editandoUsuarioId ? "PUT" : "POST";
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (r.status === 409 && data.codigo === "clientes_pendentes") {
      return renderClientesPendentesUsuario(usuarioPendentes, data, usuariosCache.find((x) => x.id === editandoUsuarioId));
    }
    if (!data.ok) {
      // Erro de validação de outro painel (ex.: template/abas, último adm):
      // abre o painel certo antes de mostrar o erro.
      mostrarPainelUsuario(data.painel === "acesso" ? "acesso" : "dados");
      return alert(data.error || "Falha ao salvar usuário."); // modal aberto: erro em cima dele
    }
    // Ativo/inativo tem rota própria (mesmas travas do switch da tabela).
    if (editandoUsuarioId && inputUsuarioAtivo.checked !== editandoUsuarioAtivo) {
      const { r: rAtivo, data: dAtivo } = await salvarAtivoUsuario(editandoUsuarioId, inputUsuarioAtivo.checked);
      if (rAtivo.status === 409 && dAtivo.codigo === "clientes_pendentes") {
        await carregarAppUsuarios();
        return renderClientesPendentesUsuario(usuarioPendentes, dAtivo, usuariosCache.find((x) => x.id === editandoUsuarioId));
      }
      if (!dAtivo.ok) {
        await carregarAppUsuarios();
        return alert(dAtivo.error || "Dados salvos, mas falhou ao alterar o status.");
      }
      mentionUsuariosCache = null;
    }
    mostrarErroUsuarios("");
    resetFormUsuario();
    await carregarAppUsuarios();
  } catch (err) {
    mostrarErroUsuarios(String(err));
  }
});

// --- Adicionar usuários em massa (ex.: colar a lista inteira do Comercial) ---
// Login e senha são gerados pelo backend — essas pessoas não entram na
// ferramenta até um admin editar o usuário e definir senha pela tela normal.
const btnUsuariosLoteToggle = el("btn-usuarios-lote-toggle");
const usuariosLotePainel = el("usuarios-lote-painel");
const usuariosLoteNomes = el("usuarios-lote-nomes");
const usuariosLotePerfil = el("usuarios-lote-perfil");
const usuariosLoteArea = el("usuarios-lote-area");
const usuariosLoteCargo = el("usuarios-lote-cargo");
montarSelectsAreaUsuario(usuariosLoteArea, usuariosLoteCargo, { area: "Comercial" });
const usuariosLoteCarteira = ligarCarteiraUsuario({
  selArea: usuariosLoteArea,
  toggle: el("usuarios-lote-tem-carteira"),
  rotulo: el("usuarios-lote-tem-carteira-rotulo"),
  fases: criarGrupoFases(el("usuarios-lote-carteira-fases")),
  secaoCarteira: el("usuarios-lote-carteira"),
});
el("usuarios-lote-tem-carteira").checked = areaTemCarteira(usuariosLoteArea.value);
usuariosLoteCarteira.atualizar();
const btnUsuariosLoteCriar = el("btn-usuarios-lote-criar");
const usuariosLoteResultado = el("usuarios-lote-resultado");

function mostrarResultadoUsuariosLote(msg, erro) {
  usuariosLoteResultado.textContent = msg;
  usuariosLoteResultado.style.color = erro ? "#b91c1c" : "";
  usuariosLoteResultado.style.whiteSpace = "pre-line";
  usuariosLoteResultado.classList.toggle("hidden", !msg);
}

// Abre em modal (2026-12-01), igual ao "Adicionar usuário".
const overlayUsuariosLote = el("overlay-usuarios-lote");
btnUsuariosLoteToggle.addEventListener("click", () => {
  mostrarResultadoUsuariosLote("");
  overlayUsuariosLote.classList.remove("hidden");
  usuariosLoteNomes.focus();
});
el("usuarios-lote-fechar").addEventListener("click", () => overlayUsuariosLote.classList.add("hidden"));
overlayUsuariosLote.addEventListener("keydown", (e) => { if (e.key === "Escape") overlayUsuariosLote.classList.add("hidden"); });

btnUsuariosLoteCriar.addEventListener("click", async () => {
  const nomes = usuariosLoteNomes.value.split("\n").map((n) => n.trim()).filter(Boolean);
  if (!nomes.length) return mostrarResultadoUsuariosLote("Cole pelo menos um nome.", true);
  const atribuicoesLote = usuariosLoteCarteira.ler();
  if (atribuicoesLote.erro) return mostrarResultadoUsuariosLote(atribuicoesLote.erro, true);
  btnUsuariosLoteCriar.disabled = true;
  try {
    const r = await fetch("/api/app-usuarios/lote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nomes,
        perfil: usuariosLotePerfil.value,
        area: usuariosLoteArea.value,
        cargo: usuariosLoteCargo.value,
        ...atribuicoesLote.payload,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarResultadoUsuariosLote(data.error || "Falha ao criar usuários.", true);
    const lista = data.criados.map((c) => `${c.nome_responsavel} → login "${c.usuario}"`).join("\n");
    mostrarResultadoUsuariosLote(`${data.criados.length} usuário(s) criado(s):\n${lista}`, false);
    usuariosLoteNomes.value = "";
    await carregarAppUsuarios();
  } catch (err) {
    mostrarResultadoUsuariosLote(String(err), true);
  } finally {
    btnUsuariosLoteCriar.disabled = false;
  }
});

async function excluirAppUsuario(id) {
  if (!confirm("Excluir este usuário?")) return;
  try {
    const r = await fetch(`/api/app-usuarios/${id}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroUsuarios(data.error || "Falha ao excluir.");
    mostrarErroUsuarios("");
    await carregarAppUsuarios();
  } catch (err) {
    mostrarErroUsuarios(String(err));
  }
}

// --- MENU DA ENGRENAGEM (perfil / usuários) ---
const btnAppMenu = el("btn-app-menu");
const appMenuDropdown = el("app-menu-dropdown");

btnAppMenu.addEventListener("click", (e) => {
  e.stopPropagation();
  appMenuDropdown.classList.toggle("hidden");
});
document.addEventListener("click", (e) => {
  if (!appMenuDropdown.classList.contains("hidden") && !appMenuDropdown.contains(e.target)) {
    appMenuDropdown.classList.add("hidden");
  }
});

// --- NOTIFICAÇÕES (sininho) ---
// Sem pop-up (decisão do usuário) — só o contador de não lidas no botão e a
// lista ao abrir o painel. Atualiza por polling (mesmo padrão de status de
// job longo já usado no resto do projeto), nunca em tempo real.
const NOTIF_POLL_INTERVALO_MS = 60000;
const btnNotificacoes = el("topbar-notificacoes");
const notifDropdown = el("notif-dropdown");
const notifBadge = el("notif-badge");
const notifLista = el("notif-lista");
const btnNotifLerTodas = el("notif-ler-todas");
const btnNotifVerTodas = el("notif-ver-todas");
// O sininho mostra só as mais recentes; o resto fica na página Notificações
// ("Ver todas"), que carrega NOTIF_PAGINA_LIMITE por vez.
const NOTIF_DROPDOWN_LIMITE = 10;
const NOTIF_PAGINA_LIMITE = 30;

const NOTIF_ENTIDADE_TELA = { tarefa: "minha-conta", post: "feed" };

function notifFormatarData(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function notifAtualizarBadge(total) {
  notifBadge.textContent = total > 99 ? "99+" : String(total);
  notifBadge.classList.toggle("hidden", !total);
}

async function notifPolling() {
  try {
    const r = await fetch(`/api/notificacoes?limite=${NOTIF_DROPDOWN_LIMITE}`);
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    notifAtualizarBadge(data.total_nao_lidas || 0);
    notifRenderizarLista(data.notificacoes || []);
  } catch (e) {
    // Silencioso de propósito — sininho não deve incomodar com erro de rede.
  }
}

function notifRenderizarLista(notificacoes) {
  notifLista.innerHTML = "";
  if (!notificacoes.length) {
    const vazio = document.createElement("p");
    vazio.className = "notif-vazio";
    vazio.textContent = "Nenhuma notificação ainda.";
    notifLista.appendChild(vazio);
    return;
  }
  notificacoes.forEach((n) => notifLista.appendChild(notifConstruirItem(n)));
}

// Mesmo item no sininho e na página Notificações.
function notifConstruirItem(n) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "notif-item" + (n.lida ? "" : " notif-item-nao-lida");
  const dot = document.createElement("span");
  dot.className = "notif-item-dot";
  const corpo = document.createElement("span");
  corpo.className = "notif-item-corpo";
  const texto = document.createElement("span");
  texto.className = "notif-item-texto";
  texto.textContent = n.texto;
  const quando = document.createElement("span");
  quando.className = "notif-item-quando";
  quando.textContent = notifFormatarData(n.criado_em);
  corpo.appendChild(texto);
  corpo.appendChild(quando);
  item.appendChild(dot);
  item.appendChild(corpo);
  item.addEventListener("click", () => notifClicarItem(n));
  return item;
}

async function notifClicarItem(n) {
  notifDropdown.classList.add("hidden");
  if (!n.lida) {
    try { await fetch(`/api/notificacoes/${encodeURIComponent(n.id)}/ler`, { method: "POST" }); } catch (e) { /* não bloqueia navegação */ }
    n.lida = true;
    notifPolling();
  }
  if (n.entidade_tipo === "post" && n.entidade_id) {
    // Leva direto pra publicação em questão (não só pra tela do Feed) — pede
    // comentários abertos quando o motivo foi comentário/menção, já que é
    // provavelmente o que a pessoa quer ver.
    feedIrParaPost(n.entidade_id, n.tipo === "comentario" || n.tipo === "mencao");
    return;
  }
  if (n.entidade_tipo === "flag" && n.entidade_id) {
    abrirOcorrenciaFlag(Number(n.entidade_id));
    return;
  }
  // Tarefa abre direto no modal de detalhes (módulo React de tarefas). Se a
  // tarefa não existe mais, o próprio modal avisa e abre a Central. Sem o
  // build do React, cai no comportamento antigo (Minha Conta).
  if (n.entidade_tipo === "tarefa" && n.entidade_id && window.ilhasReactProntas) {
    window.abrirDetalhesTarefa(Number(n.entidade_id));
    return;
  }
  const tela = NOTIF_ENTIDADE_TELA[n.entidade_tipo];
  if (tela) irParaTela(tela);
}

btnNotificacoes.addEventListener("click", (e) => {
  e.stopPropagation();
  const abrindo = notifDropdown.classList.contains("hidden");
  notifDropdown.classList.toggle("hidden");
  if (abrindo) notifPolling();
});
document.addEventListener("click", (e) => {
  if (!notifDropdown.classList.contains("hidden") && !notifDropdown.contains(e.target) && e.target !== btnNotificacoes) {
    notifDropdown.classList.add("hidden");
  }
});
btnNotifLerTodas.addEventListener("click", async (e) => {
  e.stopPropagation();
  try {
    await fetch("/api/notificacoes/ler-todas", { method: "POST" });
    notifPolling();
  } catch (err) { /* ignora — próximo polling tenta de novo */ }
});

notifPolling();
setInterval(notifPolling, NOTIF_POLL_INTERVALO_MS);

btnNotifVerTodas.addEventListener("click", (e) => {
  e.stopPropagation();
  notifDropdown.classList.add("hidden");
  irParaTela("notificacoes");
});

// --- PÁGINA NOTIFICAÇÕES (/notificacoes) ---
// Lista completa, agrupada por dia, com filtro Todas/Não lidas e "Carregar
// mais" por cursor (antes_de_id = id da última já exibida).
//
// Trocar de filtro não espera o servidor: cada filtro guarda em cache o que
// já carregou e mostra na hora ("Não lidas" sem cache sai da lista de
// "Todas"); a busca no servidor roda por trás e só substitui a lista se
// ainda for a mais recente (notifPaginaSeq) — clique rápido no meio de uma
// busca não fica mais ignorado, e resposta atrasada não sobrescreve o filtro
// atual. Os objetos são os mesmos nos dois caches, então marcar uma como lida
// (notifClicarItem faz n.lida = true) já reflete nos dois.
const notifPaginaLista = el("notif-pagina-lista");
const btnNotifPaginaMais = el("notif-pagina-mais");
const notifPaginaErro = el("notif-pagina-erro");
let notifPaginaFiltro = "todas";
let notifPaginaCache = { todas: null, nao_lidas: null };
let notifPaginaSeq = 0;

function notifRotuloDia(iso) {
  const data = new Date(iso);
  const hoje = new Date();
  const ontem = new Date();
  ontem.setDate(hoje.getDate() - 1);
  const mesmoDia = (a, b) => a.toDateString() === b.toDateString();
  if (mesmoDia(data, hoje)) return "Hoje";
  if (mesmoDia(data, ontem)) return "Ontem";
  return data.toLocaleDateString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long",
    year: data.getFullYear() === hoje.getFullYear() ? undefined : "numeric",
  });
}

function notifPaginaEstado(filtro) {
  if (notifPaginaCache[filtro]) return notifPaginaCache[filtro];
  if (filtro === "nao_lidas" && notifPaginaCache.todas) {
    // Ainda sem resposta do servidor pra "Não lidas": mostra as não lidas
    // que já estão na lista de "Todas". "Carregar mais" fica escondido até
    // o servidor responder (não dá pra saber se tem mais).
    return { itens: notifPaginaCache.todas.itens, temMais: false };
  }
  return null;
}

function notifPaginaRenderizar() {
  notifPaginaLista.innerHTML = "";
  const estado = notifPaginaEstado(notifPaginaFiltro);
  if (!estado) {
    const carregando = document.createElement("p");
    carregando.className = "placeholder";
    carregando.textContent = "Carregando notificações...";
    notifPaginaLista.appendChild(carregando);
    btnNotifPaginaMais.classList.add("hidden");
    return;
  }
  const itens = notifPaginaFiltro === "nao_lidas" ? estado.itens.filter((n) => !n.lida) : estado.itens;
  if (!itens.length) {
    notifPaginaLista.appendChild(construirFichaHistoricoVazio(
      notifPaginaFiltro === "nao_lidas" ? "Nenhuma notificação não lida" : "Nenhuma notificação ainda",
      notifPaginaFiltro === "nao_lidas" ? "Você está em dia." : "",
    ));
  }
  let grupoAtual = null;
  let rotuloAtual = "";
  itens.forEach((n) => {
    const rotulo = notifRotuloDia(n.criado_em);
    if (rotulo !== rotuloAtual) {
      rotuloAtual = rotulo;
      grupoAtual = document.createElement("div");
      grupoAtual.className = "notif-pagina-grupo";
      const titulo = document.createElement("div");
      titulo.className = "notif-pagina-grupo-titulo";
      titulo.textContent = rotulo;
      grupoAtual.appendChild(titulo);
      notifPaginaLista.appendChild(grupoAtual);
    }
    grupoAtual.appendChild(notifConstruirItem(n));
  });
  btnNotifPaginaMais.classList.toggle("hidden", !estado.temMais);
}

async function carregarPaginaNotificacoes(continuar = false) {
  const seq = ++notifPaginaSeq;
  const filtro = notifPaginaFiltro;
  notifPaginaErro.classList.add("hidden");
  if (!continuar) notifPaginaRenderizar();
  const params = new URLSearchParams({ limite: String(NOTIF_PAGINA_LIMITE) });
  if (filtro === "nao_lidas") params.set("somente_nao_lidas", "1");
  const anterior = notifPaginaCache[filtro];
  const ultimo = continuar && anterior ? anterior.itens[anterior.itens.length - 1] : null;
  if (ultimo) params.set("antes_de_id", String(ultimo.id));
  btnNotifPaginaMais.disabled = continuar;
  try {
    const data = await parseJsonResponse(await fetch(`/api/notificacoes?${params.toString()}`));
    if (seq !== notifPaginaSeq) return; // chegou outra busca depois desta
    if (!data.ok) throw new Error(data.error || "Falha ao carregar notificações.");
    const novos = data.notificacoes || [];
    notifPaginaCache[filtro] = {
      itens: ultimo ? anterior.itens.concat(novos) : novos,
      temMais: Boolean(data.tem_mais),
    };
    notifAtualizarBadge(data.total_nao_lidas || 0);
    if (filtro === notifPaginaFiltro) notifPaginaRenderizar();
  } catch (e) {
    if (seq !== notifPaginaSeq) return;
    notifPaginaErro.textContent = e.message;
    notifPaginaErro.classList.remove("hidden");
  } finally {
    if (seq === notifPaginaSeq) btnNotifPaginaMais.disabled = false;
  }
}

document.querySelectorAll(".notif-pagina-filtro").forEach((botao) => {
  botao.addEventListener("click", () => {
    if (botao.dataset.filtro === notifPaginaFiltro) return;
    notifPaginaFiltro = botao.dataset.filtro;
    document.querySelectorAll(".notif-pagina-filtro").forEach((b) => b.classList.toggle("ativo", b === botao));
    carregarPaginaNotificacoes();
  });
});
btnNotifPaginaMais.addEventListener("click", () => carregarPaginaNotificacoes(true));
el("notif-pagina-ler-todas").addEventListener("click", async () => {
  // Marca na tela antes da resposta, igual à troca de filtro.
  Object.values(notifPaginaCache).forEach((c) => c && c.itens.forEach((n) => { n.lida = true; }));
  notifAtualizarBadge(0);
  notifPaginaRenderizar();
  try {
    await fetch("/api/notificacoes/ler-todas", { method: "POST" });
  } catch (e) { /* recarrega igual, mostra o estado real */ }
  notifPolling();
  carregarPaginaNotificacoes();
});

const btnConfiguracoes = el("btn-configuracoes");
if (btnConfiguracoes) {
  btnConfiguracoes.addEventListener("click", () => {
    appMenuDropdown.classList.add("hidden");
    irParaTela("configuracoes");
  });
}

// --- CONFIGURAÇÕES (admin) — sub-navegação local: Administração de Usuários / Integrações / Templates ---
const sidebarConfig = el("sidebar-config");
const configNavAdmin = el("config-nav-admin");
const configNavIntegracoes = el("config-nav-integracoes");
const configNavTemplates = el("config-nav-templates");
const configPainelInicio = el("config-painel-inicio");
const configPainelAdmin = el("config-painel-admin");
const configPainelIntegracoes = el("config-painel-integracoes");
const configPainelTemplates = el("config-painel-templates");
const configNavContatos = el("config-nav-contatos");
const configNavHealth = el("config-nav-health");
const configPainelHealth = el("config-painel-health");
const configPainelContatos = el("config-painel-contatos");
const configNavAtualizacoes = el("config-nav-atualizacoes");
const configPainelAtualizacoes = el("config-painel-atualizacoes");

// Painéis de Configurações navegáveis por URL (/configuracoes/<sub>) — mesmo
// padrão de prefixo usado por Ferramentas Auxiliares (ver FERRAMENTAS_SUBTELAS
// e resolverCaminho). "inicio" (cards Usuários/Templates/Integrações) é o
// padrão, sem sufixo na URL; "admin" é o painel de Usuários.
const CONFIG_PAINEIS_VALIDOS = ["inicio", "admin", "integracoes", "templates", "contatos", "health", "atualizacoes"];
let configPainelAtual = "inicio";

function mostrarConfigPainel(painel, sub2 = null, sub3 = null) {
  configPainelAtual = painel;
  configPainelInicio.classList.toggle("hidden", painel !== "inicio");
  configNavAdmin.classList.toggle("ativo", painel === "admin");
  configNavIntegracoes.classList.toggle("ativo", painel === "integracoes");
  configNavTemplates.classList.toggle("ativo", painel === "templates");
  configPainelAdmin.classList.toggle("hidden", painel !== "admin");
  configPainelIntegracoes.classList.toggle("hidden", painel !== "integracoes");
  configPainelTemplates.classList.toggle("hidden", painel !== "templates");
  configNavContatos.classList.toggle("ativo", painel === "contatos");
  configPainelContatos.classList.toggle("hidden", painel !== "contatos");
  if (painel === "contatos") carregarConfigContatos();
  configNavHealth.classList.toggle("ativo", painel === "health");
  configPainelHealth.classList.toggle("hidden", painel !== "health");
  if (painel === "health") carregarConfigHealth();
  configNavAtualizacoes.classList.toggle("ativo", painel === "atualizacoes");
  configPainelAtualizacoes.classList.toggle("hidden", painel !== "atualizacoes");
  if (painel === "atualizacoes") carregarAtualizacoes();
  if (painel === "admin") { resetFormUsuario(); mostrarErroUsuarios(""); carregarAppUsuarios(); }
  // Templates tem sub-abas (2026-12-09): objetivos | perfis-acesso.
  if (painel === "templates") mostrarSubTemplates(sub2);
  // Integrações também tem tela de escolha + áreas (2026-12-09):
  // urs | bases-sem-cliente | api (ver config-integracoes.js).
  if (painel === "integracoes") mostrarSubIntegracoes(sub2, sub3);
  else esconderChaveNovaApi();
}
if (configNavAdmin) {
  configNavAdmin.addEventListener("click", () => irParaTela("configuracoes", { sub: "admin" }));
  configNavIntegracoes.addEventListener("click", () => irParaTela("configuracoes", { sub: "integracoes" }));
  configNavTemplates.addEventListener("click", () => irParaTela("configuracoes", { sub: "templates" }));
  el("card-config-usuarios").addEventListener("click", () => irParaTela("configuracoes", { sub: "admin" }));
  el("card-config-templates").addEventListener("click", () => irParaTela("configuracoes", { sub: "templates" }));
  el("card-config-integracoes").addEventListener("click", () => irParaTela("configuracoes", { sub: "integracoes" }));
  configNavContatos.addEventListener("click", () => irParaTela("configuracoes", { sub: "contatos" }));
  el("card-config-contatos").addEventListener("click", () => irParaTela("configuracoes", { sub: "contatos" }));
  configNavHealth.addEventListener("click", () => irParaTela("configuracoes", { sub: "health" }));
  el("card-config-health").addEventListener("click", () => irParaTela("configuracoes", { sub: "health" }));
  configNavAtualizacoes.addEventListener("click", () => irParaTela("configuracoes", { sub: "atualizacoes" }));
  el("card-config-atualizacoes").addEventListener("click", () => irParaTela("configuracoes", { sub: "atualizacoes" }));
}

// Configurações > Últimas atualizações: lista de atualizacoes.json (GET /api/atualizacoes).
async function carregarAtualizacoes() {
  const lista = el("atualizacoes-lista");
  const status = el("atualizacoes-status");
  status.textContent = "Carregando…";
  lista.innerHTML = "";
  try {
    const data = await parseJsonResponse(await fetch("/api/atualizacoes"));
    if (!data.ok) throw new Error(data.error || "Falha ao carregar.");
    status.textContent = data.atualizacoes.length ? "" : "Nenhuma atualização registrada.";
    data.atualizacoes.forEach((a) => {
      const item = document.createElement("li");
      item.className = "atualizacao-item";
      const topo = document.createElement("div");
      topo.className = "atualizacao-topo";
      const quando = document.createElement("time");
      quando.className = "atualizacao-data";
      quando.dateTime = a.data;
      quando.textContent = formatarDataBRSimples(a.data) || a.data;
      const titulo = document.createElement("h4");
      titulo.className = "atualizacao-titulo";
      titulo.textContent = a.titulo;
      topo.append(quando, titulo);
      item.appendChild(topo);
      if (a.itens.length) {
        const ul = document.createElement("ul");
        ul.className = "atualizacao-itens";
        a.itens.forEach((t) => {
          const li = document.createElement("li");
          li.textContent = t;
          ul.appendChild(li);
        });
        item.appendChild(ul);
      }
      lista.appendChild(item);
    });
  } catch (e) {
    status.textContent = e.message || "Falha ao carregar.";
  }
}

const formObjetivoTemplate = el("form-objetivo-template");
const inputObjetivoTemplateNome = el("objetivo-template-nome");
const inputObjetivoTemplatePrazo = el("objetivo-template-prazo");
const listaObjetivoTemplateItens = el("objetivo-template-itens");
const listaObjetivosTemplates = el("objetivos-templates-lista");
const objetivoTemplateMensagem = el("objetivos-templates-mensagem");
const objetivoTemplateFormTitulo = el("objetivo-template-form-titulo");
const overlayObjetivoTemplate = el("overlay-objetivo-template");
const wrapObjetivoTemplateItemVarias = el("objetivo-template-item-varias-wrap");
const textareaObjetivoTemplateItemVarias = el("objetivo-template-item-varias-texto");
const objetivoTemplateFormMensagem = el("objetivo-template-form-mensagem");
const botaoCriarObjetivoTemplate = el("btn-criar-objetivo-template");
let objetivoTemplateEditandoId = null;
let elementoFocoAntesModalTemplate = null;

function mostrarMensagemTemplatesObjetivos(texto, erro = false) {
  objetivoTemplateMensagem.textContent = texto;
  objetivoTemplateMensagem.classList.toggle("hidden", !texto);
  objetivoTemplateMensagem.classList.toggle("erro", erro);
}

function mostrarErroFormObjetivoTemplate(texto) {
  objetivoTemplateFormMensagem.textContent = texto;
  objetivoTemplateFormMensagem.classList.toggle("hidden", !texto);
}

function abrirModalObjetivoTemplate(elementoOrigem = document.activeElement) {
  elementoFocoAntesModalTemplate = elementoOrigem;
  wrapObjetivoTemplateItemVarias.classList.add("hidden");
  textareaObjetivoTemplateItemVarias.value = "";
  overlayObjetivoTemplate.classList.remove("hidden");
  inputObjetivoTemplateNome.focus();
}

function fecharModalObjetivoTemplate() {
  overlayObjetivoTemplate.classList.add("hidden");
  if (elementoFocoAntesModalTemplate?.isConnected) elementoFocoAntesModalTemplate.focus();
  else botaoCriarObjetivoTemplate.focus();
  elementoFocoAntesModalTemplate = null;
}

function adicionarLinhaEditorObjetivo(container, item = {}) {
  const linha = document.createElement("div");
  linha.className = "objetivo-editor-linha";
  if (item.id !== undefined && item.id !== null) linha.dataset.id = String(item.id);

  const texto = document.createElement("input");
  texto.type = "text";
  texto.maxLength = 300;
  texto.required = true;
  texto.placeholder = "Descreva uma sub-atividade";
  texto.value = item.texto || "";
  texto.setAttribute("aria-label", "Descrição da sub-atividade");

  const moverCima = document.createElement("button");
  moverCima.type = "button";
  moverCima.className = "btn-secondary";
  moverCima.textContent = "↑";
  moverCima.title = "Mover para cima";
  moverCima.setAttribute("aria-label", "Mover sub-atividade para cima");
  moverCima.addEventListener("click", () => {
    const anterior = linha.previousElementSibling;
    if (anterior) container.insertBefore(linha, anterior);
  });

  const moverBaixo = document.createElement("button");
  moverBaixo.type = "button";
  moverBaixo.className = "btn-secondary";
  moverBaixo.textContent = "↓";
  moverBaixo.title = "Mover para baixo";
  moverBaixo.setAttribute("aria-label", "Mover sub-atividade para baixo");
  moverBaixo.addEventListener("click", () => {
    const proxima = linha.nextElementSibling;
    if (proxima) container.insertBefore(proxima, linha);
  });

  const remover = document.createElement("button");
  remover.type = "button";
  remover.className = "btn-remover-item-marco";
  remover.textContent = "×";
  remover.title = "Excluir sub-atividade";
  remover.setAttribute("aria-label", "Excluir sub-atividade");
  remover.addEventListener("click", () => linha.remove());
  linha.append(texto, moverCima, moverBaixo, remover);
  container.appendChild(linha);
}

function coletarItensEditorObjetivo(container) {
  return Array.from(container.children).map((linha) => ({
    id: linha.dataset.id || null,
    texto: linha.querySelector("input").value.trim(),
  }));
}

function limparFormObjetivoTemplate() {
  objetivoTemplateEditandoId = null;
  formObjetivoTemplate.reset();
  listaObjetivoTemplateItens.replaceChildren();
  objetivoTemplateFormTitulo.textContent = "Criar template";
  el("btn-salvar-objetivo-template").textContent = "Salvar template";
  mostrarErroFormObjetivoTemplate("");
  fecharModalObjetivoTemplate();
}

function editarTemplateObjetivo(template, elementoOrigem) {
  objetivoTemplateEditandoId = template.id;
  inputObjetivoTemplateNome.value = template.nome;
  inputObjetivoTemplatePrazo.value = template.prazo_dias ?? "";
  listaObjetivoTemplateItens.replaceChildren();
  template.itens.forEach((item) => adicionarLinhaEditorObjetivo(listaObjetivoTemplateItens, item));
  objetivoTemplateFormTitulo.textContent = "Editar template";
  el("btn-salvar-objetivo-template").textContent = "Salvar alterações";
  mostrarErroFormObjetivoTemplate("");
  abrirModalObjetivoTemplate(elementoOrigem);
}

function renderizarTemplatesObjetivosAdmin(templates) {
  listaObjetivosTemplates.replaceChildren();
  if (!templates.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum template cadastrado.";
    listaObjetivosTemplates.appendChild(vazio);
    return;
  }
  templates.forEach((template) => {
    const card = document.createElement("article");
    card.className = "objetivo-template-card";
    const cabecalho = document.createElement("div");
    cabecalho.className = "objetivo-template-card-cabecalho";
    const nome = document.createElement("strong");
    nome.textContent = template.nome;
    if (template.universal) {
      const universalChip = document.createElement("span");
      universalChip.className = "objetivo-template-prazo-chip";
      universalChip.title = "Copiado automaticamente para todo cliente novo de Implantação — não pode ser excluído.";
      universalChip.textContent = "Objetivo universal";
      nome.appendChild(universalChip);
    }
    if (template.prazo_dias) {
      const prazoChip = document.createElement("span");
      prazoChip.className = "objetivo-template-prazo-chip";
      prazoChip.textContent = `Prazo padrão: ${template.prazo_dias} dia${template.prazo_dias === 1 ? "" : "s"}`;
      nome.appendChild(prazoChip);
    }
    const acoes = document.createElement("div");
    const editar = document.createElement("button");
    editar.type = "button";
    editar.className = "btn-secondary";
    editar.textContent = "Editar";
    editar.addEventListener("click", (event) => editarTemplateObjetivo(template, event.currentTarget));
    acoes.appendChild(editar);
    if (!template.universal) {
      const excluir = document.createElement("button");
      excluir.type = "button";
      excluir.className = "btn-secondary";
      excluir.textContent = "Excluir";
      excluir.addEventListener("click", async () => {
        if (!confirm(`Excluir o template "${template.nome}"? Os objetivos já usados nas fichas dos clientes não serão alterados.`)) return;
        try {
          const response = await fetch(`/api/objetivos-templates/${template.id}`, { method: "DELETE" });
          const data = await parseJsonResponse(response);
          if (!data.ok) return mostrarMensagemTemplatesObjetivos(data.error || "Falha ao excluir template.", true);
          // Atualiza a lista local em vez de buscar tudo de novo no servidor —
          // evita o "Carregando templates..." e o round-trip extra a cada ação.
          objetivosTemplatesCache = (objetivosTemplatesCache || []).filter((t) => t.id !== template.id);
          if (objetivoTemplateEditandoId === template.id) limparFormObjetivoTemplate();
          renderizarTemplatesObjetivosAdmin(objetivosTemplatesCache);
          mostrarMensagemTemplatesObjetivos("Template excluído.");
        } catch (error) {
          mostrarMensagemTemplatesObjetivos(String(error), true);
        }
      });
      acoes.appendChild(excluir);
    }
    cabecalho.append(nome, acoes);
    card.appendChild(cabecalho);
    const lista = document.createElement("ol");
    template.itens.forEach((item) => {
      const linha = document.createElement("li");
      linha.textContent = item.texto;
      lista.appendChild(linha);
    });
    if (!template.itens.length) {
      const vazio = document.createElement("p");
      vazio.className = "placeholder";
      vazio.textContent = "Sem sub-atividades.";
      card.appendChild(vazio);
    } else {
      card.appendChild(lista);
    }
    listaObjetivosTemplates.appendChild(card);
  });
}

async function carregarTemplatesObjetivosAdmin() {
  mostrarMensagemTemplatesObjetivos("");
  listaObjetivosTemplates.innerHTML = '<p class="placeholder">Carregando templates...</p>';
  try {
    const response = await fetch("/api/objetivos-templates");
    const data = await parseJsonResponse(response);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar templates.");
    objetivosTemplatesCache = data.templates || [];
    renderizarTemplatesObjetivosAdmin(objetivosTemplatesCache);
  } catch (error) {
    mostrarMensagemTemplatesObjetivos(String(error), true);
    listaObjetivosTemplates.replaceChildren();
  }
}

el("btn-objetivo-template-item").addEventListener("click", () => {
  adicionarLinhaEditorObjetivo(listaObjetivoTemplateItens);
  listaObjetivoTemplateItens.lastElementChild.querySelector("input").focus();
});
el("btn-objetivo-template-item-varias").addEventListener("click", () => {
  wrapObjetivoTemplateItemVarias.classList.remove("hidden");
  textareaObjetivoTemplateItemVarias.focus();
});
el("btn-objetivo-template-item-varias-cancelar").addEventListener("click", () => {
  wrapObjetivoTemplateItemVarias.classList.add("hidden");
  textareaObjetivoTemplateItemVarias.value = "";
});
el("btn-objetivo-template-item-varias-confirmar").addEventListener("click", () => {
  const linhas = textareaObjetivoTemplateItemVarias.value
    .split("\n")
    .map((linha) => linha.trim())
    .filter(Boolean);
  linhas.forEach((texto) => adicionarLinhaEditorObjetivo(listaObjetivoTemplateItens, { texto }));
  wrapObjetivoTemplateItemVarias.classList.add("hidden");
  textareaObjetivoTemplateItemVarias.value = "";
});
botaoCriarObjetivoTemplate.addEventListener("click", () => {
  limparFormObjetivoTemplate();
  mostrarMensagemTemplatesObjetivos("");
  abrirModalObjetivoTemplate(botaoCriarObjetivoTemplate);
});
el("btn-fechar-objetivo-template").addEventListener("click", limparFormObjetivoTemplate);
el("btn-cancelar-objetivo-template").addEventListener("click", limparFormObjetivoTemplate);
// Clique fora NÃO fecha mais esse modal — fácil perder sub-atividades já
// digitadas num toque sem querer fora dele; fechar é só pelo X/Cancelar/Esc.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !overlayObjetivoTemplate.classList.contains("hidden")) {
    limparFormObjetivoTemplate();
  }
});
formObjetivoTemplate.addEventListener("submit", async (event) => {
  event.preventDefault();
  mostrarErroFormObjetivoTemplate("");
  const itens = coletarItensEditorObjetivo(listaObjetivoTemplateItens);
  if (itens.some((item) => !item.texto)) {
    mostrarErroFormObjetivoTemplate("Preencha ou remova as sub-atividades vazias.");
    return;
  }
  const templateId = objetivoTemplateEditandoId;
  const nomeDigitado = inputObjetivoTemplateNome.value.trim();
  const duplicado = (objetivosTemplatesCache || []).some(
    (t) => t.id !== templateId && t.nome.trim().toLowerCase() === nomeDigitado.toLowerCase(),
  );
  if (duplicado) {
    mostrarErroFormObjetivoTemplate("Já existe um template com esse nome.");
    return;
  }
  const prazoDigitado = inputObjetivoTemplatePrazo.value ? parseInt(inputObjetivoTemplatePrazo.value, 10) : null;
  const url = templateId ? `/api/objetivos-templates/${templateId}` : "/api/objetivos-templates";
  try {
    const response = await fetch(url, {
      method: templateId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: nomeDigitado, itens, prazo_dias: prazoDigitado }),
    });
    const data = await parseJsonResponse(response);
    if (!data.ok) return mostrarErroFormObjetivoTemplate(data.error || "Falha ao salvar template.");
    // Atualiza a lista local com o template que voltou do servidor, em vez
    // de buscar tudo de novo — era o que deixava a tela lenta/travada a cada
    // salvamento (fetch completo + "Carregando templates..." + rebuild).
    objetivosTemplatesCache = templateId
      ? (objetivosTemplatesCache || []).map((t) => (t.id === data.template.id ? data.template : t))
      : [...(objetivosTemplatesCache || []), data.template];
    limparFormObjetivoTemplate();
    renderizarTemplatesObjetivosAdmin(objetivosTemplatesCache);
    mostrarMensagemTemplatesObjetivos(templateId ? "Template atualizado." : "Template criado.");
    botaoCriarObjetivoTemplate.focus();
  } catch (error) {
    mostrarErroFormObjetivoTemplate(String(error));
  }
});

// --- MINHA SENHA (troca a própria senha de acesso à ferramenta) ---
const overlayMinhaSenha = el("overlay-minha-senha");
const formMinhaSenha = el("form-minha-senha");
const inputMinhaSenhaAtual = el("minha-senha-atual");
const inputMinhaSenhaNova = el("minha-senha-nova");
const minhaSenhaMsg = el("minha-senha-msg");

function abrirMinhaSenha() {
  appMenuDropdown.classList.add("hidden");
  overlayMinhaConta.classList.add("hidden");
  formMinhaSenha.reset();
  minhaSenhaMsg.textContent = "";
  overlayMinhaSenha.classList.remove("hidden");
}

el("btn-minha-conta-senha").addEventListener("click", abrirMinhaSenha);
el("minha-senha-fechar").addEventListener("click", () => overlayMinhaSenha.classList.add("hidden"));

// Senha provisória: troca obrigatória em /trocar-senha, antes de entrar
// (ver trocar_senha_app em app.py) — não passa mais por este modal.

el("btn-minha-conta").addEventListener("click", () => {
  appMenuDropdown.classList.add("hidden");
  irParaTela("minha-conta");
});

// --- MODAL DE EDIÇÃO DE "MINHA CONTA" (aberto pela engrenagem da tela) ---
const overlayMinhaConta = el("overlay-minha-conta");
el("btn-minha-conta-editar").addEventListener("click", () => overlayMinhaConta.classList.remove("hidden"));
el("minha-conta-fechar").addEventListener("click", () => overlayMinhaConta.classList.add("hidden"));

formMinhaSenha.addEventListener("submit", async (e) => {
  e.preventDefault();
  minhaSenhaMsg.textContent = "";
  try {
    const r = await fetch("/api/app-usuario/senha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        senha_atual: inputMinhaSenhaAtual.value,
        senha_nova: inputMinhaSenhaNova.value,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      minhaSenhaMsg.textContent = data.error || "Falha ao trocar senha.";
      minhaSenhaMsg.style.color = "#b91c1c";
      return;
    }
    formMinhaSenha.reset();
    el("minha-senha-aviso-provisoria").classList.add("hidden");
    el("minha-senha-depois").classList.add("hidden");
    minhaSenhaMsg.textContent = "Senha alterada com sucesso.";
    minhaSenhaMsg.style.color = "";
  } catch (err) {
    minhaSenhaMsg.textContent = String(err);
    minhaSenhaMsg.style.color = "#b91c1c";
  }
});

// --- MINHA CONTA (dados pessoais + foto de perfil) ---
const topbarAvatarImg = el("topbar-avatar-img");
const topbarAvatarPlaceholder = el("topbar-avatar-placeholder");
const minhaContaTitulo = el("minha-conta-titulo");
const minhaContaFotoImg = el("minha-conta-foto-img");
const minhaContaFotoPlaceholder = el("minha-conta-foto-placeholder");
const minhaContaMsg = el("minha-conta-msg");
const formMinhaConta = el("form-minha-conta");
// Guarda a foto (data URL já redimensionada) escolhida na tela, separado do
// que já está salvo — só vai pro banco quando o formulário é enviado.
let fotoMinhaContaAtual = "";

function aplicarFotoNoTopbar(foto) {
  const temFoto = !!foto;
  topbarAvatarImg.src = foto || "";
  topbarAvatarImg.classList.toggle("hidden", !temFoto);
  topbarAvatarPlaceholder.classList.toggle("hidden", temFoto);
}

const minhaContaAvatarHubImg = el("minha-conta-avatar-hub-img");
const minhaContaAvatarHubPlaceholder = el("minha-conta-avatar-hub-placeholder");

function aplicarFotoNaTelaConta(foto) {
  const temFoto = !!foto;
  minhaContaFotoImg.src = foto || "";
  minhaContaFotoImg.classList.toggle("hidden", !temFoto);
  minhaContaFotoPlaceholder.classList.toggle("hidden", temFoto);
  minhaContaAvatarHubImg.src = foto || "";
  minhaContaAvatarHubImg.classList.toggle("hidden", !temFoto);
  minhaContaAvatarHubPlaceholder.classList.toggle("hidden", temFoto);
}

function atualizarTituloMinhaConta(p) {
  const nomeCompleto = `${p.nome || ""} ${p.sobrenome || ""}`.trim();
  minhaContaTitulo.textContent = nomeCompleto || p.usuario || "";
}

// Não existe campo de "cargo" próprio ainda — usa o perfil de acesso (o que
// mais se aproxima de um cargo hoje) só pra identificação no cabeçalho.
const CARGO_POR_PERFIL = { adm: "Administrador", analista: "Analista", visualizacao: "Visualização" };
el("minha-conta-cargo").textContent = CARGO_POR_PERFIL[USUARIO_PERFIL_ATUAL] || "Analista";
// Versão curta só pra topbar (espaço apertado do lado do avatar) — a página
// Minha Conta continua com o nome completo do cargo.
const CARGO_CURTO_POR_PERFIL = { adm: "Admin", analista: "Analista", visualizacao: "Visualização" };
el("topbar-usuario-cargo").textContent = CARGO_CURTO_POR_PERFIL[USUARIO_PERFIL_ATUAL] || "Analista";

async function carregarMinhaConta() {
  minhaContaMsg.classList.add("hidden");
  try {
    const r = await fetch("/api/app-usuario/perfil");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    const p = data.perfil;
    el("minha-conta-nome").value = p.nome || "";
    el("minha-conta-sobrenome").value = p.sobrenome || "";
    const [mes, dia] = (p.aniversario || "").split("-");
    el("minha-conta-aniversario-dia").value = dia || "";
    el("minha-conta-aniversario-mes").value = mes || "";
    el("minha-conta-aniversario-banner").classList.toggle("hidden", !p.aniversario_hoje);
    el("minha-conta-login").value = p.usuario || "";
    el("minha-conta-telefone").value = p.telefone_profissional || "";
    el("minha-conta-email").value = p.email || "";
    fotoMinhaContaAtual = p.foto || "";
    aplicarFotoNaTelaConta(fotoMinhaContaAtual);
    atualizarTituloMinhaConta(p);
  } catch (err) {
    minhaContaMsg.textContent = String(err);
    minhaContaMsg.style.color = "#b91c1c";
    minhaContaMsg.classList.remove("hidden");
  }
}

// Painel de Tarefas do hub "Minha Conta" mostra só pendentes — concluídas
// ficam atrás do botão "Ver tarefas concluídas" (histórico à parte).
// Divide em "Minhas tarefas" (sou responsável) e "Tarefas delegadas" (criei
// pra outra pessoa executar), pra facilitar o monitoramento do que foi
// delegado sem misturar com o que eu mesmo preciso fazer.
async function carregarMinhasTarefas() {
  const container = el("minha-conta-tarefas-lista");
  const containerDelegadas = el("minha-conta-tarefas-delegadas-lista");
  container.innerHTML = '<p class="placeholder">Carregando...</p>';
  containerDelegadas.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    const r = await fetch("/api/tarefas?minhas_e_criadas=1");
    const data = await parseJsonResponse(r);
    container.innerHTML = "";
    containerDelegadas.innerHTML = "";
    if (!data.ok) {
      const p = document.createElement("p");
      p.className = "placeholder";
      p.textContent = `Erro: ${data.error || "falha ao carregar tarefas"}`;
      container.appendChild(p);
      el("minha-conta-tarefas-contagem").textContent = "0";
      el("minha-conta-tarefas-minhas-contagem").textContent = "0";
      el("minha-conta-tarefas-delegadas-contagem").textContent = "0";
      return;
    }
    const pendentes = (data.tarefas || []).filter((t) => !t.concluida);
    const minhas = pendentes.filter((t) => t.responsavel_id === USUARIO_ID_ATUAL);
    const delegadas = pendentes.filter((t) =>
      t.criado_por === USUARIO_ID_ATUAL && t.responsavel_id !== USUARIO_ID_ATUAL);

    el("minha-conta-tarefas-contagem").textContent = String(minhas.length + delegadas.length);
    el("minha-conta-tarefas-minhas-contagem").textContent = String(minhas.length);
    el("minha-conta-tarefas-delegadas-contagem").textContent = String(delegadas.length);

    container.appendChild(construirListaTarefas(minhas, {
      mostrarCliente: true,
      compacta: true,
      aoMudar: carregarMinhasTarefas,
      aoClicar: (t) => abrirDetalhesTarefa(t, carregarMinhasTarefas),
    }));
    containerDelegadas.appendChild(construirListaTarefas(delegadas, {
      mostrarCliente: true,
      mostrarResponsavel: true,
      compacta: true,
      aoMudar: carregarMinhasTarefas,
      aoClicar: (t) => abrirDetalhesTarefa(t, carregarMinhasTarefas),
    }));
  } catch (err) {
    container.innerHTML = "";
    containerDelegadas.innerHTML = "";
  }
}

el("btn-nova-tarefa-minha-conta").addEventListener("click", () => abrirModalTarefa({ aoSalvar: carregarMinhasTarefas }));

// --- CENTRAL DE TAREFAS (Minha Conta) ---
// Junta as tarefas em que sou responsável com as que criei pra outras
// pessoas (acompanhamento). Sempre abre em "Pendentes"; status, responsável
// e "só as que eu criei" filtram em memória, sem buscar de novo.
const centralTarefasStatus = el("central-tarefas-status");
const centralTarefasResponsavel = el("central-tarefas-responsavel");
const centralTarefasSoCriadas = el("central-tarefas-so-criadas");
let centralTarefasCache = [];
let centralTarefasFiltroStatus = "pendentes";

function statusCentralCombina(t, status) {
  if (status === "todas") return true;
  if (status === "pendentes") return !t.concluida;
  return t.concluida && resultadoTarefa(t) === status;
}

function renderizarCentralTarefas() {
  const responsavel = centralTarefasResponsavel.value;
  const soCriadas = centralTarefasSoCriadas.checked;
  // Contagem de cada aba respeita os filtros da direita, só não o de status.
  const base = centralTarefasCache.filter((t) =>
    (!responsavel || t.responsavel_id === responsavel)
    && (!soCriadas || t.criado_por === USUARIO_ID_ATUAL));

  centralTarefasStatus.querySelectorAll("button").forEach((btn) => {
    btn.classList.toggle("ativo", btn.dataset.status === centralTarefasFiltroStatus);
    btn.querySelector(".central-tarefas-contagem").textContent =
      `(${base.filter((t) => statusCentralCombina(t, btn.dataset.status)).length})`;
  });

  const container = el("central-tarefas-lista");
  container.innerHTML = "";
  container.appendChild(construirListaTarefas(
    base.filter((t) => statusCentralCombina(t, centralTarefasFiltroStatus)),
    {
      mostrarCliente: true,
      mostrarResponsavel: true,
      compacta: true,
      aoMudar: recarregarCentralTarefas,
      aoClicar: (t) => abrirDetalhesTarefa(t, recarregarCentralTarefas),
    },
  ));
}

async function carregarCentralTarefas() {
  const container = el("central-tarefas-lista");
  container.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    const r = await fetch("/api/tarefas?minhas_e_criadas=1");
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      container.innerHTML = "";
      const p = document.createElement("p");
      p.className = "placeholder";
      p.textContent = `Erro: ${data.error || "falha ao carregar tarefas"}`;
      container.appendChild(p);
      return;
    }
    // Pendentes por prazo (já vem assim do backend); finalizadas da mais
    // recente pra mais antiga.
    const lista = data.tarefas || [];
    centralTarefasCache = lista.filter((t) => !t.concluida)
      .concat(lista.filter((t) => t.concluida)
        .sort((a, b) => (b.concluida_em || "").localeCompare(a.concluida_em || "")));

    // Opções de responsável = quem aparece nas tarefas carregadas; mantém a
    // escolha atual se ela ainda existir (recarga depois de uma mudança).
    const escolhido = centralTarefasResponsavel.value;
    const nomes = {};
    centralTarefasCache.forEach((t) => {
      if (t.responsavel_id) nomes[t.responsavel_id] = t.responsavel_nome || "(sem nome)";
    });
    centralTarefasResponsavel.innerHTML = '<option value="">Todos os responsáveis</option>';
    Object.entries(nomes)
      .sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
      .forEach(([id, nome]) => {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = id === USUARIO_ID_ATUAL ? `${nome} (eu)` : nome;
        centralTarefasResponsavel.appendChild(opt);
      });
    centralTarefasResponsavel.value = nomes[escolhido] ? escolhido : "";

    renderizarCentralTarefas();
  } catch (err) {
    container.innerHTML = "";
  }
}

function abrirCentralTarefas() {
  centralTarefasFiltroStatus = "pendentes";
  centralTarefasResponsavel.value = "";
  centralTarefasSoCriadas.checked = false;
  el("overlay-central-tarefas").classList.remove("hidden");
  carregarCentralTarefas();
}

// Mudança feita na central (concluir, cancelar, editar...) também mexe no
// painel de Tarefas do hub, atrás dela.
function recarregarCentralTarefas() { carregarCentralTarefas(); carregarMinhasTarefas(); }

el("btn-central-tarefas").addEventListener("click", abrirCentralTarefas);
el("central-tarefas-fechar").addEventListener("click", () => el("overlay-central-tarefas").classList.add("hidden"));
centralTarefasStatus.querySelectorAll("button").forEach((btn) => {
  btn.addEventListener("click", () => {
    centralTarefasFiltroStatus = btn.dataset.status;
    renderizarCentralTarefas();
  });
});
centralTarefasResponsavel.addEventListener("change", renderizarCentralTarefas);
centralTarefasSoCriadas.addEventListener("change", renderizarCentralTarefas);

el("minha-conta-foto-btn").addEventListener("click", () => el("minha-conta-foto-input").click());
el("minha-conta-foto-trocar").addEventListener("click", () => el("minha-conta-foto-input").click());

el("minha-conta-foto-input").addEventListener("change", (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  if (!arquivo) return;
  const leitor = new FileReader();
  leitor.onload = () => {
    const img = new Image();
    img.onload = () => abrirCorteFoto(img);
    img.onerror = () => alert("Não foi possível abrir essa imagem.");
    img.src = leitor.result;
  };
  leitor.readAsDataURL(arquivo);
});

// --- AJUSTE DA FOTO DE PERFIL (arrastar + zoom, prévia em círculo) ---
// A imagem é posicionada dentro de um quadrado de FOTO_CORTE_VISOR px; ao
// confirmar, o mesmo enquadramento é redesenhado em FOTO_PERFIL_TAMANHO px e
// vira JPEG base64 — avatar pequeno, evita documento gigante no Firestore.
const FOTO_CORTE_VISOR = 260;
const FOTO_PERFIL_TAMANHO = 200;
const fotoCorteCanvas = el("foto-corte-canvas");
const fotoCorteZoom = el("foto-corte-zoom");
// escalaMin = menor escala que ainda cobre o quadrado inteiro (zoom 1);
// x/y = posição do canto superior esquerdo da imagem dentro do visor.
const fotoCorte = { img: null, escalaMin: 1, escala: 1, x: 0, y: 0 };

function limitarPosicaoFotoCorte() {
  // Nunca deixa aparecer "buraco" (fundo vazio) dentro do quadrado.
  const w = fotoCorte.img.width * fotoCorte.escala;
  const h = fotoCorte.img.height * fotoCorte.escala;
  fotoCorte.x = Math.min(0, Math.max(FOTO_CORTE_VISOR - w, fotoCorte.x));
  fotoCorte.y = Math.min(0, Math.max(FOTO_CORTE_VISOR - h, fotoCorte.y));
}

function desenharFotoCorte(canvas, tamanho) {
  const ctx = canvas.getContext("2d");
  const k = tamanho / FOTO_CORTE_VISOR;
  ctx.fillStyle = "#fff"; // JPEG não tem transparência — PNG transparente fica em fundo branco
  ctx.fillRect(0, 0, tamanho, tamanho);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    fotoCorte.img,
    fotoCorte.x * k, fotoCorte.y * k,
    fotoCorte.img.width * fotoCorte.escala * k, fotoCorte.img.height * fotoCorte.escala * k,
  );
}

function redesenharVisorFotoCorte() {
  const dpr = window.devicePixelRatio || 1;
  fotoCorteCanvas.width = FOTO_CORTE_VISOR * dpr;
  fotoCorteCanvas.height = FOTO_CORTE_VISOR * dpr;
  desenharFotoCorte(fotoCorteCanvas, FOTO_CORTE_VISOR * dpr);
}

function aplicarZoomFotoCorte(zoom, centroX, centroY) {
  // Mantém parado o ponto sob o cursor (ou o centro, pelo slider) enquanto
  // aproxima/afasta — senão a imagem "foge" pro canto ao dar zoom.
  zoom = Math.min(Number(fotoCorteZoom.max), Math.max(1, zoom));
  const cx = centroX ?? FOTO_CORTE_VISOR / 2;
  const cy = centroY ?? FOTO_CORTE_VISOR / 2;
  const novaEscala = fotoCorte.escalaMin * zoom;
  const fator = novaEscala / fotoCorte.escala;
  fotoCorte.x = cx - (cx - fotoCorte.x) * fator;
  fotoCorte.y = cy - (cy - fotoCorte.y) * fator;
  fotoCorte.escala = novaEscala;
  fotoCorteZoom.value = String(zoom);
  limitarPosicaoFotoCorte();
  redesenharVisorFotoCorte();
}

function abrirCorteFoto(img) {
  fotoCorte.img = img;
  fotoCorte.escalaMin = FOTO_CORTE_VISOR / Math.min(img.width, img.height);
  fotoCorte.escala = fotoCorte.escalaMin;
  // Começa centralizado — igual ao corte automático de antes.
  fotoCorte.x = (FOTO_CORTE_VISOR - img.width * fotoCorte.escala) / 2;
  fotoCorte.y = (FOTO_CORTE_VISOR - img.height * fotoCorte.escala) / 2;
  fotoCorteZoom.value = "1";
  redesenharVisorFotoCorte();
  el("overlay-foto-corte").classList.remove("hidden");
}

fotoCorteZoom.addEventListener("input", () => aplicarZoomFotoCorte(Number(fotoCorteZoom.value)));

fotoCorteCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = fotoCorteCanvas.getBoundingClientRect();
  const escalaTela = FOTO_CORTE_VISOR / r.width;
  aplicarZoomFotoCorte(
    Number(fotoCorteZoom.value) * (e.deltaY < 0 ? 1.08 : 1 / 1.08),
    (e.clientX - r.left) * escalaTela, (e.clientY - r.top) * escalaTela,
  );
}, { passive: false });

// Pointer events cobrem mouse e toque (celular) com o mesmo código.
let fotoCorteArrasto = null;
fotoCorteCanvas.addEventListener("pointerdown", (e) => {
  fotoCorteCanvas.setPointerCapture(e.pointerId);
  fotoCorteArrasto = { px: e.clientX, py: e.clientY, x: fotoCorte.x, y: fotoCorte.y };
  fotoCorteCanvas.classList.add("arrastando");
});
fotoCorteCanvas.addEventListener("pointermove", (e) => {
  if (!fotoCorteArrasto) return;
  const escalaTela = FOTO_CORTE_VISOR / fotoCorteCanvas.getBoundingClientRect().width;
  fotoCorte.x = fotoCorteArrasto.x + (e.clientX - fotoCorteArrasto.px) * escalaTela;
  fotoCorte.y = fotoCorteArrasto.y + (e.clientY - fotoCorteArrasto.py) * escalaTela;
  limitarPosicaoFotoCorte();
  redesenharVisorFotoCorte();
});
["pointerup", "pointercancel"].forEach((ev) => fotoCorteCanvas.addEventListener(ev, () => {
  fotoCorteArrasto = null;
  fotoCorteCanvas.classList.remove("arrastando");
}));

el("foto-corte-fechar").addEventListener("click", () => {
  el("overlay-foto-corte").classList.add("hidden");
  fotoCorte.img = null;
});

el("btn-foto-corte-aplicar").addEventListener("click", async () => {
  if (!fotoCorte.img) return;
  const canvas = document.createElement("canvas");
  canvas.width = FOTO_PERFIL_TAMANHO;
  canvas.height = FOTO_PERFIL_TAMANHO;
  desenharFotoCorte(canvas, FOTO_PERFIL_TAMANHO);
  const foto = canvas.toDataURL("image/jpeg", 0.85);

  // Grava a foto na hora (endpoint só dela) — assim o topbar já troca, sem
  // depender do "Salvar" do formulário de dados pessoais.
  const btn = el("btn-foto-corte-aplicar");
  btn.disabled = true;
  try {
    const r = await fetch("/api/app-usuario/foto", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ foto }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar a foto: ${data.error || "falha desconhecida"}`);
    fotoMinhaContaAtual = foto;
    aplicarFotoNaTelaConta(foto);
    aplicarFotoNoTopbar(foto);
    el("overlay-foto-corte").classList.add("hidden");
    fotoCorte.img = null;
  } catch (err) {
    alert(`Erro ao salvar a foto: ${String(err)}`);
  } finally {
    btn.disabled = false;
  }
});

formMinhaConta.addEventListener("submit", async (e) => {
  e.preventDefault();
  minhaContaMsg.classList.remove("hidden");
  minhaContaMsg.textContent = "Salvando...";
  minhaContaMsg.style.color = "";
  const dia = el("minha-conta-aniversario-dia").value;
  const mes = el("minha-conta-aniversario-mes").value;
  try {
    const r = await fetch("/api/app-usuario/perfil", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nome: el("minha-conta-nome").value.trim(),
        sobrenome: el("minha-conta-sobrenome").value.trim(),
        aniversario: dia && mes ? `${mes}-${dia}` : "",
        telefone_profissional: el("minha-conta-telefone").value.trim(),
        email: el("minha-conta-email").value.trim(),
        foto: fotoMinhaContaAtual,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      minhaContaMsg.textContent = data.error || "Falha ao salvar.";
      minhaContaMsg.style.color = "#b91c1c";
      return;
    }
    minhaContaMsg.textContent = "Dados salvos com sucesso.";
    aplicarFotoNoTopbar(fotoMinhaContaAtual);
    atualizarTituloMinhaConta(data.perfil);
  } catch (err) {
    minhaContaMsg.textContent = String(err);
    minhaContaMsg.style.color = "#b91c1c";
  }
});

