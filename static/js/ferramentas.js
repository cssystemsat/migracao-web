const overlay = el("overlay");
const modalTitulo = el("modal-titulo");
const inputArquivo = el("input-arquivo");
const arquivoNome = el("arquivo-nome");
const importPassoUpload = el("import-passo-upload");
const importPassoOrigemConvcli = el("import-passo-origem-convcli");
const importOrigemConvcliTexto = el("import-origem-convcli-texto");
const mapaCampos = el("mapa-campos");
const btnIniciarImport = el("btn-iniciar-import");
const progressoContainer = el("progresso-container");
const progressoBar = el("progresso-bar");
const progressoStatus = el("progresso-status");
const progressoPct = el("progresso-pct");
const importLog = el("import-log");

// O endpoint /Login da SSX só devolve AccessToken + validade (confirmado no
// Swagger) — nenhum "nome da base". app.py decodifica o AccessToken (JWT) e
// devolve os claims crus em data.claims; aqui tenta achar, por um nome de
// chave plausível, algo que pareça o nome da base/central — sem garantia
// nenhuma de que a chave certa está nessa lista (ninguém confirmou ainda
// qual é), por isso cada tela também guarda os claims crus num title/tooltip
// pra conferir à mão caso nenhum candidato bata.
function extrairNomeBaseDeClaims(claims) {
  if (!claims || typeof claims !== "object") return "";
  const candidatos = [
    "CentralName", "central_name", "CentralNome", "NomeBase", "nome_base",
    "BaseName", "base_name", "CompanyName", "company_name", "Empresa", "empresa",
    "Central", "Base", "Account", "account_name", "Tenant", "tenant",
    "Organization", "organization", "Nome", "name",
  ];
  for (const chave of candidatos) {
    const valor = claims[chave];
    if (typeof valor === "string" && valor.trim()) return valor.trim();
  }
  return "";
}

async function atualizarStatus() {
  const r = await fetch("/api/status");
  const data = await parseJsonResponse(r);
  aplicarEstadoAuth(data.authenticated, data.idcentral || null);
}

function aplicarEstadoAuth(autenticado, idcentral) {
  estado.autenticado = autenticado;
  estado.idcentralAutenticado = idcentral || null;
  const pill = el("status-auth");
  const btnLogout = el("btn-logout");
  if (autenticado && idcentral) {
    // Vinculado a um cliente (autenticado pela Ficha) — as ferramentas
    // avulsas aqui em Ferramentas Auxiliares ficam bloqueadas até
    // reautenticar manualmente (o form abaixo faz isso ao submeter).
    pill.textContent = `Vinculado ao cliente ${idcentral}`;
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else if (autenticado) {
    pill.textContent = "Autenticado";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

// Nome do login salvo escolhido no <select> (se foi por lá que login/senha
// foram preenchidos) — só usado se a pessoa de fato clicar em "Autenticar"
// depois. Editar login/senha manualmente descarta essa associação, senão o
// crédito ficaria errado (mostrando o nome de um cliente salvo com uma
// senha diferente da que está de fato cadastrada).
let nomeCredencialPendente = null;

async function autenticarComCampos(nomeCredencial) {
  const login = el("login").value.trim();
  const senha = el("senha").value;
  if (!login || !senha) return;
  const btn = el("btn-autenticar");
  btn.disabled = true;
  btn.textContent = "Autenticando...";
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, senha }),
    });
    const data = await parseJsonResponse(r);
    if (data.ok) {
      aplicarEstadoAuth(true, null); // login manual (avulso) — nunca vinculado a cliente
      estado.credencialAtualNome = nomeCredencial || null;
      mostrarPlaceholder("Autenticado com sucesso! Escolha uma consulta ou importação.");
    } else {
      aplicarEstadoAuth(false, null);
      mostrarErro(data.error || "Falha ao autenticar.");
    }
  } catch (err) {
    mostrarErro(String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Autenticar";
  }
}

el("login").addEventListener("input", () => { nomeCredencialPendente = null; });
el("senha").addEventListener("input", () => { nomeCredencialPendente = null; });

el("form-login").addEventListener("submit", (e) => {
  e.preventDefault();
  autenticarComCampos(nomeCredencialPendente);
  nomeCredencialPendente = null;
});

el("btn-logout").addEventListener("click", async () => {
  // Esse botão é só da sessão avulsa da SSX (Área de Importação e Consulta) —
  // /api/logout faz session.clear() de propósito (é "Sair da ferramenta", no
  // menu da engrenagem) e deslogaria do app inteiro por engano.
  await fetch("/api/logout-avulso", { method: "POST" });
  aplicarEstadoAuth(false);
  estado.credencialAtualNome = null;
  mostrarPlaceholder("Sessão encerrada.");
});

// --- LOGINS SALVOS ---
const overlayCred = el("overlay-credenciais");
const selectCredencial = el("select-credencial");
const listaCredenciais = el("lista-credenciais");
const formCredencial = el("form-nova-credencial");
const inputCredNome = el("cred-nome");
const inputCredLogin = el("cred-login");
const inputCredSenha = el("cred-senha");
const btnSalvarCredencial = el("btn-salvar-credencial");
const btnCancelarEdicaoCredencial = el("btn-cancelar-edicao-credencial");

let credenciaisCache = [];
let editandoCredencialId = null;

async function carregarCredenciais() {
  const r = await fetch("/api/credenciais");
  const data = await parseJsonResponse(r);
  credenciaisCache = data.credenciais || [];
  renderSelectCredenciais();
  renderListaCredenciais();
}

function renderSelectCredenciais() {
  const atual = selectCredencial.value;
  selectCredencial.innerHTML = '<option value="">Cliente salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectCredencial.appendChild(opt);
  });
  selectCredencial.value = atual;
}

selectCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectCredencial.value);
  if (!cred) return;
  // Só preenche os campos — quem autentica de fato é o botão "Autenticar"
  // (form-login submit), pra nunca autenticar sozinho ao trocar a seleção.
  el("login").value = cred.login;
  el("senha").value = cred.senha;
  nomeCredencialPendente = cred.nome;
  selectCredencial.value = "";
});

function renderListaCredenciais() {
  listaCredenciais.innerHTML = "";
  if (credenciaisCache.length === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum login salvo ainda.";
    listaCredenciais.appendChild(p);
    return;
  }

  const table = document.createElement("table");
  table.className = "tabela-credenciais";
  const thead = document.createElement("thead");
  thead.innerHTML = "<tr><th>Nome</th><th>Login</th><th>Senha</th><th></th></tr>";
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  credenciaisCache.forEach((c) => {
    const tr = document.createElement("tr");

    const tdNome = document.createElement("td");
    tdNome.textContent = c.nome;
    if (c.origem === "cliente") {
      const tagCliente = document.createElement("span");
      tagCliente.className = "tag-momento";
      tagCliente.title = "Cadastrada na configuração do cliente (Ficha) — edite por lá.";
      tagCliente.textContent = " cliente";
      tdNome.appendChild(tagCliente);
    }

    const tdLogin = document.createElement("td");
    tdLogin.textContent = c.login;

    const tdSenha = document.createElement("td");
    const spanSenha = document.createElement("span");
    spanSenha.className = "senha-mascarada";
    spanSenha.textContent = "••••••";
    spanSenha.title = "Clique para mostrar/ocultar";
    let visivel = false;
    spanSenha.addEventListener("click", () => {
      visivel = !visivel;
      spanSenha.textContent = visivel ? c.senha : "••••••";
    });
    tdSenha.appendChild(spanSenha);

    const tdAcoes = document.createElement("td");
    tdAcoes.className = "acoes-credencial";

    const btnUsar = document.createElement("button");
    btnUsar.textContent = "Usar";
    btnUsar.addEventListener("click", async () => {
      el("login").value = c.login;
      el("senha").value = c.senha;
      overlayCred.classList.add("hidden");
      await autenticarComCampos(c.nome);
    });

    tdAcoes.appendChild(btnUsar);

    // Credencial "de cliente" (vinda da Ficha) só se edita/exclui por lá —
    // esta lista é read-only pra essas, pra nunca dessincronizar os dois
    // cadastros.
    if (c.origem !== "cliente") {
      const btnEditar = document.createElement("button");
      btnEditar.textContent = "Editar";
      btnEditar.className = "btn-secondary";
      btnEditar.addEventListener("click", () => abrirEdicaoCredencial(c));

      const btnExcluir = document.createElement("button");
      btnExcluir.textContent = "Excluir";
      btnExcluir.className = "btn-secondary";
      btnExcluir.addEventListener("click", () => excluirCredencial(c.id));

      tdAcoes.appendChild(btnEditar);
      tdAcoes.appendChild(btnExcluir);
    }

    tr.appendChild(tdNome);
    tr.appendChild(tdLogin);
    tr.appendChild(tdSenha);
    tr.appendChild(tdAcoes);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  listaCredenciais.appendChild(table);
}

function resetFormCredencial() {
  formCredencial.reset();
  editandoCredencialId = null;
  btnSalvarCredencial.textContent = "Adicionar";
  btnCancelarEdicaoCredencial.classList.add("hidden");
}

function abrirEdicaoCredencial(c) {
  inputCredNome.value = c.nome;
  inputCredLogin.value = c.login;
  inputCredSenha.value = c.senha;
  editandoCredencialId = c.id;
  btnSalvarCredencial.textContent = "Salvar edição";
  btnCancelarEdicaoCredencial.classList.remove("hidden");
  inputCredNome.focus();
}

btnCancelarEdicaoCredencial.addEventListener("click", resetFormCredencial);

formCredencial.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    nome: inputCredNome.value.trim(),
    login: inputCredLogin.value.trim(),
    senha: inputCredSenha.value,
  };
  if (!payload.nome || !payload.login || !payload.senha) return;
  try {
    const url = editandoCredencialId ? `/api/credenciais/${editandoCredencialId}` : "/api/credenciais";
    const method = editandoCredencialId ? "PUT" : "POST";
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao salvar login.");
    resetFormCredencial();
    await carregarCredenciais();
  } catch (err) {
    mostrarErro(String(err));
  }
});

async function excluirCredencial(id) {
  if (!confirm("Remover este login salvo?")) return;
  const r = await fetch(`/api/credenciais/${id}`, { method: "DELETE" });
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErro(data.error || "Falha ao excluir.");
  await carregarCredenciais();
}

const btnGerenciarLogins = el("btn-gerenciar-logins");
if (btnGerenciarLogins) {
  btnGerenciarLogins.addEventListener("click", () => {
    overlayCred.classList.remove("hidden");
  });
}
el("cred-fechar").addEventListener("click", () => {
  overlayCred.classList.add("hidden");
  resetFormCredencial();
});

carregarCredenciais();

el("botoes-consultas").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-tipo]");
  if (!btn) return;
  if (!estado.autenticado) return mostrarErro("Autentique-se primeiro.");
  const tipo = btn.dataset.tipo;
  mostrarPlaceholder("Consultando...");
  // Na sub-tela de Importação/Consulta o painel de Saída fica embaixo de
  // Autenticação + Importação + Consultas — rola até ele pra não deixar o
  // resultado escondido, exigindo rolar a página manualmente pra ver.
  el("tela-saida-wrapper").scrollIntoView({ behavior: "smooth", block: "nearest" });
  try {
    const r = await fetch(`/api/list/${tipo}`);
    const data = await parseJsonResponse(r);
    if (data.ok) {
      mostrarTabela(data.headers, data.rows, tipo);
    } else {
      mostrarErro(data.error || "Falha na consulta.");
    }
  } catch (err) {
    mostrarErro(String(err));
  }
});

// Perfil "visualizacao" nem tem essa seção no HTML (só lê, nenhuma ação) —
// #botoes-import não existe no DOM pra esse perfil.
if (el("botoes-import")) {
  el("botoes-import").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-tipo]");
    if (!btn) return;
    if (!estado.autenticado) return mostrarErro("Autentique-se primeiro.");
    if (btn.dataset.tipo === "deletar-veiculos") {
      abrirModalDeletarVeiculos();
      return;
    }
    if (btn.dataset.tipo === "associar-rastreadores") {
      abrirModalAssociarRastreadores();
      return;
    }
    abrirModalImport(btn.dataset.tipo);
  });
}

async function abrirModalImport(tipo, idcentral) {
  estado.importTipo = tipo;
  // Sempre sobrescreve (nunca preserva um valor antigo) — esse modal é um
  // singleton reaproveitado tanto pela Ficha quanto por Ferramentas
  // Auxiliares, então um idcentral de uma Ficha anterior nunca pode vazar
  // pra um uso avulso seguinte (ou vice-versa).
  estado.importIdcentral = idcentral || null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  inputArquivo.value = "";
  arquivoNome.textContent = "Nenhum arquivo selecionado";
  // Sempre volta pro modo "upload normal" — se a última abertura foi via
  // abrirModalImportDeConvcli() essa etapa ficou escondida.
  importPassoUpload.classList.remove("hidden");
  importPassoOrigemConvcli.classList.add("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const r = await fetch(`/api/import/params/${tipo}`);
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErro(data.error || "Tipo desconhecido.");

  modalTitulo.textContent = `Mapeamento: ${data.titulo}`;
  estado.campos = data.campos;
  renderMapaCampos();
  overlay.classList.remove("hidden");
}

// Variante usada pelo botão "Importar via API" do Conversor de Clientes:
// em vez do passo 1 pedir upload de um Excel novo, reaproveita os registros
// JÁ carregados/mapeados/editados na própria tela (convcliFileId), convertidos
// no servidor pra um "upload" do modal genérico (ver
// /api/conversor-clientes/usar-como-upload). O resto do fluxo (passo 2 em
// diante) é idêntico ao abrirModalImport — mesmo mapeamento, mesma
// importação, mesmo polling.
async function abrirModalImportDeConvcli() {
  estado.importTipo = "cliente";
  estado.importIdcentral = null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  importPassoUpload.classList.add("hidden");
  importPassoOrigemConvcli.classList.remove("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const rParams = await fetch("/api/import/params/cliente");
  const dataParams = await parseJsonResponse(rParams);
  if (!dataParams.ok) return mostrarErroConvcli(dataParams.error || "Tipo desconhecido.");
  modalTitulo.textContent = `Mapeamento: ${dataParams.titulo}`;
  estado.campos = dataParams.campos;

  importOrigemConvcliTexto.textContent = "Carregando a planilha do Conversor de Clientes...";
  overlay.classList.remove("hidden");

  try {
    const rUsar = await fetch("/api/conversor-clientes/usar-como-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId }),
    });
    const dataUsar = await parseJsonResponse(rUsar);
    if (!dataUsar.ok) {
      overlay.classList.add("hidden");
      return mostrarErroConvcli(dataUsar.error || "Falha ao preparar os dados pra importação.");
    }
    estado.fileId = dataUsar.file_id;
    estado.colunas = dataUsar.colunas;
    estado.mapeamentoSugerido = dataUsar.mapeamento_sugerido || null;
    importOrigemConvcliTexto.textContent = `Usando a planilha do Conversor de Clientes (${dataUsar.total_linhas} linha(s))`;
    btnIniciarImport.disabled = false;
  } catch (err) {
    overlay.classList.add("hidden");
    return mostrarErroConvcli(String(err));
  }

  renderMapaCampos();
}

// Mesma ideia de abrirModalImportDeConvcli, mas pro Conversor de Veículos:
// reaproveita os registros já carregados/mapeados em convveiFileId (ver
// /api/conversor-veiculos/usar-como-upload) em vez de pedir upload de novo.
async function abrirModalImportDeConvvei() {
  estado.importTipo = "veiculo";
  estado.importIdcentral = null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  importPassoUpload.classList.add("hidden");
  importPassoOrigemConvcli.classList.remove("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const rParams = await fetch("/api/import/params/veiculo");
  const dataParams = await parseJsonResponse(rParams);
  if (!dataParams.ok) return mostrarErroConvvei(dataParams.error || "Tipo desconhecido.");
  modalTitulo.textContent = `Mapeamento: ${dataParams.titulo}`;
  estado.campos = dataParams.campos;

  importOrigemConvcliTexto.textContent = "Carregando a planilha do Conversor de Veículos...";
  overlay.classList.remove("hidden");

  try {
    const rUsar = await fetch("/api/conversor-veiculos/usar-como-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId }),
    });
    const dataUsar = await parseJsonResponse(rUsar);
    if (!dataUsar.ok) {
      overlay.classList.add("hidden");
      return mostrarErroConvvei(dataUsar.error || "Falha ao preparar os dados pra importação.");
    }
    estado.fileId = dataUsar.file_id;
    estado.colunas = dataUsar.colunas;
    estado.mapeamentoSugerido = dataUsar.mapeamento_sugerido || null;
    importOrigemConvcliTexto.textContent = `Usando a planilha do Conversor de Veículos (${dataUsar.total_linhas} linha(s))`;
    btnIniciarImport.disabled = false;
  } catch (err) {
    overlay.classList.add("hidden");
    return mostrarErroConvvei(String(err));
  }

  renderMapaCampos();
}

// Mesma ideia de abrirModalImportDeConvvei, mas pro Conversor de
// Rastreadores: reaproveita os registros já carregados/mapeados em
// convrstFileId (ver /api/conversor-rastreadores/usar-como-upload).
async function abrirModalImportDeConvrst() {
  estado.importTipo = "rastreador";
  estado.importIdcentral = null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  importPassoUpload.classList.add("hidden");
  importPassoOrigemConvcli.classList.remove("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const rParams = await fetch("/api/import/params/rastreador");
  const dataParams = await parseJsonResponse(rParams);
  if (!dataParams.ok) return mostrarErroConvrst(dataParams.error || "Tipo desconhecido.");
  modalTitulo.textContent = `Mapeamento: ${dataParams.titulo}`;
  estado.campos = dataParams.campos;

  importOrigemConvcliTexto.textContent = "Carregando a planilha do Conversor de Rastreadores...";
  overlay.classList.remove("hidden");

  try {
    const rUsar = await fetch("/api/conversor-rastreadores/usar-como-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId }),
    });
    const dataUsar = await parseJsonResponse(rUsar);
    if (!dataUsar.ok) {
      overlay.classList.add("hidden");
      return mostrarErroConvrst(dataUsar.error || "Falha ao preparar os dados pra importação.");
    }
    estado.fileId = dataUsar.file_id;
    estado.colunas = dataUsar.colunas;
    estado.mapeamentoSugerido = dataUsar.mapeamento_sugerido || null;
    importOrigemConvcliTexto.textContent = `Usando a planilha do Conversor de Rastreadores (${dataUsar.total_linhas} linha(s))`;
    btnIniciarImport.disabled = false;
  } catch (err) {
    overlay.classList.add("hidden");
    return mostrarErroConvrst(String(err));
  }

  renderMapaCampos();
}

// Mesma ideia de abrirModalImportDeConvvei, mas pro Conversor de SIM Cards:
// reaproveita os registros já carregados/mapeados em convsimFileId (ver
// /api/conversor-simcards/usar-como-upload).
async function abrirModalImportDeConvsim() {
  estado.importTipo = "simcard";
  estado.importIdcentral = null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  importPassoUpload.classList.add("hidden");
  importPassoOrigemConvcli.classList.remove("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const rParams = await fetch("/api/import/params/simcard");
  const dataParams = await parseJsonResponse(rParams);
  if (!dataParams.ok) return mostrarErroConvsim(dataParams.error || "Tipo desconhecido.");
  modalTitulo.textContent = `Mapeamento: ${dataParams.titulo}`;
  estado.campos = dataParams.campos;

  importOrigemConvcliTexto.textContent = "Carregando a planilha do Conversor de SIM Cards...";
  overlay.classList.remove("hidden");

  try {
    const rUsar = await fetch("/api/conversor-simcards/usar-como-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId }),
    });
    const dataUsar = await parseJsonResponse(rUsar);
    if (!dataUsar.ok) {
      overlay.classList.add("hidden");
      return mostrarErroConvsim(dataUsar.error || "Falha ao preparar os dados pra importação.");
    }
    estado.fileId = dataUsar.file_id;
    estado.colunas = dataUsar.colunas;
    estado.mapeamentoSugerido = dataUsar.mapeamento_sugerido || null;
    importOrigemConvcliTexto.textContent = `Usando a planilha do Conversor de SIM Cards (${dataUsar.total_linhas} linha(s))`;
    btnIniciarImport.disabled = false;
  } catch (err) {
    overlay.classList.add("hidden");
    return mostrarErroConvsim(String(err));
  }

  renderMapaCampos();
}

// Mesma ideia de abrirModalImportDeConvvei, mas pro Conversor de Unidades
// Organizacionais: reaproveita os registros já carregados/mapeados em
// convuoFileId (ver /api/conversor-uo/usar-como-upload). Único Conversor
// onde este É o único caminho de conclusão (sem "Baixar arquivo" — a SSX
// não tem layout de arquivo pra Unidade Organizacional, só API).
// Mesma ideia de abrirModalImportDeConvrst, mas pro Conversor de
// Colaboradores: reaproveita os registros já carregados/mapeados em
// convcolFileId (ver /api/conversor-colaboradores/usar-como-upload).
async function abrirModalImportDeConvcol() {
  estado.importTipo = "colaborador";
  estado.importIdcentral = null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  importPassoUpload.classList.add("hidden");
  importPassoOrigemConvcli.classList.remove("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const rParams = await fetch("/api/import/params/colaborador");
  const dataParams = await parseJsonResponse(rParams);
  if (!dataParams.ok) return mostrarErroConvcol(dataParams.error || "Tipo desconhecido.");
  modalTitulo.textContent = `Mapeamento: ${dataParams.titulo}`;
  estado.campos = dataParams.campos;

  importOrigemConvcliTexto.textContent = "Carregando a planilha do Conversor de Colaboradores...";
  overlay.classList.remove("hidden");

  try {
    const rUsar = await fetch("/api/conversor-colaboradores/usar-como-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId }),
    });
    const dataUsar = await parseJsonResponse(rUsar);
    if (!dataUsar.ok) {
      overlay.classList.add("hidden");
      return mostrarErroConvcol(dataUsar.error || "Falha ao preparar os dados pra importação.");
    }
    estado.fileId = dataUsar.file_id;
    estado.colunas = dataUsar.colunas;
    estado.mapeamentoSugerido = dataUsar.mapeamento_sugerido || null;
    importOrigemConvcliTexto.textContent = `Usando a planilha do Conversor de Colaboradores (${dataUsar.total_linhas} linha(s))`;
    btnIniciarImport.disabled = false;
  } catch (err) {
    overlay.classList.add("hidden");
    return mostrarErroConvcol(String(err));
  }

  renderMapaCampos();
}

async function abrirModalImportDeConvuo() {
  estado.importTipo = "uo";
  estado.importIdcentral = null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  importPassoUpload.classList.add("hidden");
  importPassoOrigemConvcli.classList.remove("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const rParams = await fetch("/api/import/params/uo");
  const dataParams = await parseJsonResponse(rParams);
  if (!dataParams.ok) return mostrarErroConvuo(dataParams.error || "Tipo desconhecido.");
  modalTitulo.textContent = `Mapeamento: ${dataParams.titulo}`;
  estado.campos = dataParams.campos;

  importOrigemConvcliTexto.textContent = "Carregando a planilha do Conversor de Unidades Organizacionais...";
  overlay.classList.remove("hidden");

  try {
    const rUsar = await fetch("/api/conversor-uo/usar-como-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId }),
    });
    const dataUsar = await parseJsonResponse(rUsar);
    if (!dataUsar.ok) {
      overlay.classList.add("hidden");
      return mostrarErroConvuo(dataUsar.error || "Falha ao preparar os dados pra importação.");
    }
    estado.fileId = dataUsar.file_id;
    estado.colunas = dataUsar.colunas;
    estado.mapeamentoSugerido = dataUsar.mapeamento_sugerido || null;
    importOrigemConvcliTexto.textContent = `Usando a planilha do Conversor de Unidades Organizacionais (${dataUsar.total_linhas} linha(s))`;
    btnIniciarImport.disabled = false;
  } catch (err) {
    overlay.classList.add("hidden");
    return mostrarErroConvuo(String(err));
  }

  renderMapaCampos();
}

async function abrirModalImportDeConvare() {
  estado.importTipo = "area";
  estado.importIdcentral = null;
  estado.fileId = null;
  estado.colunas = [];
  estado.mapeamentoSugerido = null;
  importPassoUpload.classList.add("hidden");
  importPassoOrigemConvcli.classList.remove("hidden");
  progressoContainer.classList.add("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  importLog.innerHTML = "";
  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Iniciar Importação";

  const rParams = await fetch("/api/import/params/area");
  const dataParams = await parseJsonResponse(rParams);
  if (!dataParams.ok) return mostrarErroConvare(dataParams.error || "Tipo desconhecido.");
  modalTitulo.textContent = `Mapeamento: ${dataParams.titulo}`;
  estado.campos = dataParams.campos;

  importOrigemConvcliTexto.textContent = "Carregando a planilha do Conversor de Áreas...";
  overlay.classList.remove("hidden");

  try {
    const rUsar = await fetch("/api/conversor-areas/usar-como-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId }),
    });
    const dataUsar = await parseJsonResponse(rUsar);
    if (!dataUsar.ok) {
      overlay.classList.add("hidden");
      return mostrarErroConvare(dataUsar.error || "Falha ao preparar os dados pra importação.");
    }
    estado.fileId = dataUsar.file_id;
    estado.colunas = dataUsar.colunas;
    estado.mapeamentoSugerido = dataUsar.mapeamento_sugerido || null;
    importOrigemConvcliTexto.textContent = `Usando a planilha do Conversor de Áreas (${dataUsar.total_linhas} linha(s))`;
    btnIniciarImport.disabled = false;
  } catch (err) {
    overlay.classList.add("hidden");
    return mostrarErroConvare(String(err));
  }

  renderMapaCampos();
}

// Normaliza pra comparação de nomes: sem acento, minúsculo, só letras/dígitos
// (espaço, pontuação etc. somem) — "Nome do Cliente" e "nome_cliente" batem igual.
function normalizarBlobMapeamento(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Preposições/conectivos que uma planilha pode omitir ou incluir sem mudar o
// sentido do nome do campo ("Código Integração Cliente" == "Código de
// integração do cliente") — removidas numa segunda comparação pra não perder
// esses casos só porque o blob bruto não bate como substring contíguo.
const MAPEAMENTO_STOPWORDS = new Set(["de", "do", "da", "dos", "das", "e"]);
function normalizarBlobSemStopwordsMapeamento(txt) {
  const semAcento = String(txt || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return semAcento
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !MAPEAMENTO_STOPWORDS.has(t))
    .join("");
}

// Pontua um par (rótulo do campo, nome da coluna): 100 = igual, 50-90 = um
// "contém" o outro (pontuado pela proporção do menor dentro do maior), 0 =
// sem relação. Compara tanto o blob bruto quanto o blob sem stopwords e usa o
// melhor dos dois, pra "Login" bater em "Login do Cliente" (bruto) e
// "Código Integração Cliente" bater em "Código de integração do cliente"
// (sem stopwords) ao mesmo tempo.
function pontuarParMapeamento(rotulo, coluna) {
  const pares = [
    [normalizarBlobMapeamento(rotulo), normalizarBlobMapeamento(coluna)],
    [normalizarBlobSemStopwordsMapeamento(rotulo), normalizarBlobSemStopwordsMapeamento(coluna)],
  ];
  let melhor = 0;
  pares.forEach(([a, b]) => {
    if (!a || !b) return;
    let score = 0;
    if (a === b) {
      score = 100;
    } else if (a.includes(b) || b.includes(a)) {
      const menor = Math.min(a.length, b.length);
      const maior = Math.max(a.length, b.length);
      score = 50 + Math.round((menor / maior) * 40);
    }
    if (score > melhor) melhor = score;
  });
  return melhor;
}

// Sugere, pra cada campo da API, a coluna da planilha com nome mais parecido
// (normalizado). Cada coluna só é usada numa sugestão (a de maior score), o
// resto fica "(Não mapeado)" — a pessoa ajusta/sobrescreve tudo depois, isso
// é só ponto de partida.
function sugerirMapeamentoAutomatico(campos, colunas) {
  const usadas = new Set();
  const sugestao = {};

  campos.forEach((campo) => {
    if (!campo.rotulo) return;
    let melhorCol = null;
    let melhorScore = 0;
    colunas.forEach((col) => {
      if (usadas.has(col)) return;
      const score = pontuarParMapeamento(campo.rotulo, col);
      if (score > melhorScore) {
        melhorScore = score;
        melhorCol = col;
      }
    });
    if (melhorCol && melhorScore >= 60) {
      sugestao[campo.nome] = melhorCol;
      usadas.add(melhorCol);
    }
  });

  return sugestao;
}

function renderMapaCampos() {
  mapaCampos.innerHTML = "";
  // estado.mapeamentoSugerido: mapeamento exato vindo do servidor (ver
  // abrirModalImportDeConvcli) — usado no lugar do auto-mapeamento por texto
  // quando a correspondência é de SIGNIFICADO, não de nome parecido (ex.
  // "Registro" = "IE / RG"), que o algoritmo abaixo nunca acertaria.
  const sugestoes = estado.mapeamentoSugerido || sugerirMapeamentoAutomatico(estado.campos, estado.colunas);
  estado.campos.forEach((campo) => {
    const linha = document.createElement("div");
    linha.className = "mapa-linha";

    const nome = document.createElement("span");
    nome.className = "campo-nome";
    nome.textContent = campo.rotulo;
    nome.title = campo.nome;

    const select = document.createElement("select");
    select.dataset.campo = campo.nome;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "(Não mapeado)";
    select.appendChild(optVazio);
    estado.colunas.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (sugestoes[campo.nome]) {
      select.value = sugestoes[campo.nome];
    }

    linha.appendChild(nome);
    linha.appendChild(select);
    mapaCampos.appendChild(linha);
  });
}

el("modal-fechar").addEventListener("click", () => overlay.classList.add("hidden"));
inputArquivo.addEventListener("change", async () => {
  const file = inputArquivo.files[0];
  if (!file) return;
  arquivoNome.textContent = "Enviando...";
  const formData = new FormData();
  formData.append("arquivo", file);
  try {
    const r = await fetch("/api/import/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      arquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErro(data.error || "Falha ao enviar arquivo.");
    }
    estado.fileId = data.file_id;
    estado.colunas = data.colunas;
    arquivoNome.textContent = `${file.name} (${data.total_linhas} linhas)`;
    renderMapaCampos();
    btnIniciarImport.disabled = false;
  } catch (err) {
    arquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErro(String(err));
  }
});

let importLogsMostrados = 0;
let importPollTimer = null;

function pararPollingImport() {
  if (importPollTimer) {
    clearInterval(importPollTimer);
    importPollTimer = null;
  }
}

function iniciarPollingImport(jobId, logContainer) {
  importPollTimer = setInterval(async () => {
    try {
      const r = await fetch(`/api/import/run/status/${jobId}`);
      const job = await parseJsonResponse(r);
      if (!job.ok) {
        pararPollingImport();
        return mostrarErro(job.error || "Falha ao consultar andamento.");
      }

      const pct = job.total ? Math.min(Math.round((job.atual / job.total) * 100), 100) : 0;
      progressoBar.style.width = pct + "%";
      progressoPct.textContent = pct + "%";
      progressoStatus.textContent = `Processando ${job.atual} de ${job.total} (sucessos: ${job.sucessos}, erros: ${job.erros})`;

      for (let i = importLogsMostrados; i < job.logs.length; i++) {
        const linhaLog = document.createElement("div");
        linhaLog.className = "log-linha";
        linhaLog.textContent = job.logs[i];
        logContainer.appendChild(linhaLog);
      }
      importLogsMostrados = job.logs.length;

      if (job.status === "concluido") {
        pararPollingImport();

        const div = document.createElement("div");
        div.className = "resumo-final";
        div.textContent = `Concluído! Sucessos: ${job.sucessos} | Erros: ${job.erros}`;
        logContainer.appendChild(div);

        // Fica aberto mostrando o resultado — fecha só quando clicar em "Fechar".
        progressoStatus.textContent = `Concluído! Sucessos: ${job.sucessos} | Erros: ${job.erros}`;
        btnIniciarImport.disabled = true;
        btnIniciarImport.textContent = "Concluído — clique em Fechar";
      }
    } catch (err) {
      pararPollingImport();
      mostrarErro(String(err));
      btnIniciarImport.disabled = false;
      btnIniciarImport.textContent = "Iniciar Importação";
    }
  }, 1500);
}

btnIniciarImport.addEventListener("click", async () => {
  const mapping = {};
  mapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErro("Mapeie ao menos uma coluna antes de iniciar.");
  }

  btnIniciarImport.disabled = true;
  btnIniciarImport.textContent = "Importando...";
  progressoContainer.classList.remove("hidden");
  progressoBar.style.width = "0%";
  progressoPct.textContent = "0%";
  progressoStatus.textContent = "Iniciando...";

  // Log fica dentro do próprio modal (não mais em #saida) — #saida é uma
  // tela à parte que não aparece nem em Ferramentas Auxiliares nem na Ficha,
  // então o log ficava efetivamente escondido nos dois casos.
  importLog.innerHTML = "";
  const logContainer = importLog;
  importLogsMostrados = 0;

  try {
    const resp = await fetch("/api/import/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tipo: estado.importTipo,
        idcentral: estado.importIdcentral,
        file_id: estado.fileId,
        mapping,
      }),
    });
    const data = await parseJsonResponse(resp);
    if (!data.ok) throw new Error(data.error || "Falha ao iniciar importação.");
    iniciarPollingImport(data.job_id, logContainer);
  } catch (err) {
    mostrarErro(String(err));
    overlay.classList.add("hidden");
    btnIniciarImport.disabled = false;
    btnIniciarImport.textContent = "Iniciar Importação";
  }
});

// --- ENVIO DE COMANDO (SMS Market) ---
// Formulário fica direto na sub-tela "/ferramentas/comandos"; a engrenagem do cabeçalho
// abre o "Gerenciar modelos de comando" (modal).
const comandoModelo = el("comando-modelo");
const comandoTipo = el("comando-tipo");
const comandoOperadora = el("comando-operadora");
const comandoIdInput = el("comando-id");
const comandoApnInput = el("comando-apn");
const comandoLoginApnInput = el("comando-loginapn");
const comandoPortaInput = el("comando-porta");
const comandoPreview = el("comando-preview");
const comandoSaldo = el("comando-saldo");
const comandoResposta = el("comando-resposta");
const comandoArquivoNome = el("comando-arquivo-nome");
const btnComandoEnviarMassa = el("btn-comando-enviar-massa");
const comandoMassaProgresso = el("comando-massa-progresso");
const comandoMassaBar = el("comando-massa-bar");
const comandoMassaStatus = el("comando-massa-status");
const comandoMassaPct = el("comando-massa-pct");
const comandoMassaLog = el("comando-massa-log");

const MODELOS_RASTREADOR = [
  "E3/E3+", "F1/M1", "GTK LW", "GV-50", "GV-55", "GV-75", "ITR-120/155", "J16",
  "JC181", "JC400D", "JC400AD", "JC450", "VL01/02/03", "LV12", "MXT-140", "N4",
  "NT20", "Oneblock", "ST3XX", "ST40XX", "ST80XX", "TK311", "TR05",
];

const COMANDOS_POR_MODELO = {
  "E3/E3+": ["REG000000#", "SMS1", "IP/Porta1", "IP/Porta2", "SMS0"],
  "F1/M1": ["IP/Porta", "APN", "Reset"],
  "GTK LW": ["IP/Porta", "APN", "Reset"],
  "GV-50": ["IP/Porta", "APN", "Reset"],
  "GV-55": ["IP/Porta", "APN", "Reset"],
  "GV-75": ["IP/Porta", "APN", "Reset"],
  "ITR-120/155": ["IP/Porta", "APN", "Reset"],
  "J16": ["IP/Porta", "APN", "Reset"],
  "JC181": ["COREKITSW,0", "APN", "URLTYPE,2", "SERVER"],
  "JC400D": ["APN", "SERVER", "RSERVICE", "UPLOAD", "RESET"],
  "JC400AD": ["COREKITSW", "APN", "SERVER", "RSERVICE", "UPLOAD", "FILELIST", "Reset"],
  "JC450": ["URLTYPE,2", "APN", "SERVER", "LOCATEREP", "SHUTDOWNTIME", "WAKEMODE"],
  "VL01/02/03": ["IP/Porta", "APN", "Reset"],
  "LV12": ["IP/Porta", "APN", "Reset"],
  "MXT-140": ["IP/Porta"],
  "N4": ["IP/Porta", "APN", "Reset"],
  "NT20": ["IP/Porta", "APN", "Reset"],
  "Oneblock": ["IP/Porta", "APN", "Reset"],
  "ST3XX": ["IP/Porta", "Rede zip", "Reset"],
  "ST40XX": ["IP/Porta", "APN", "Rede zip", "IG Física", "Reset"],
  "ST80XX": ["IP/Porta", "APN", "Rede zip", "IG Física", "Reset"],
  "TK311": ["IP/Porta", "Reset"],
  "TR05": ["IP/Porta", "APN", "Reset"],
};

function popularSelect(select, opcoes, placeholder) {
  select.innerHTML = "";
  const optVazio = document.createElement("option");
  optVazio.value = "";
  optVazio.textContent = placeholder;
  select.appendChild(optVazio);
  opcoes.forEach((o) => {
    const opt = document.createElement("option");
    opt.value = o;
    opt.textContent = o;
    select.appendChild(opt);
  });
}

popularSelect(comandoModelo, MODELOS_RASTREADOR, "Selecione o modelo...");

comandoModelo.addEventListener("change", () => {
  popularSelect(comandoTipo, COMANDOS_POR_MODELO[comandoModelo.value] || [], "Selecione o comando...");
});

el("form-comando-auth").addEventListener("submit", async (e) => {
  e.preventDefault();
  const usuario = el("comando-usuario").value.trim();
  const senha = el("comando-senha").value;
  if (!usuario || !senha) return;
  try {
    const r = await fetch("/api/comando/autenticar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario, senha }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      comandoSaldo.textContent = "Saldo: -";
      comandoSaldo.className = "status-pill status-off";
      return mostrarErro(data.error || "Falha ao autenticar na SMS Market.");
    }
    comandoSaldo.textContent = `Saldo: ${data.saldo}`;
    comandoSaldo.className = "status-pill status-on";
  } catch (err) {
    mostrarErro(String(err));
  }
});

el("btn-comando-gerar").addEventListener("click", async () => {
  const payload = {
    modelo: comandoModelo.value,
    comando: comandoTipo.value,
    id: comandoIdInput.value,
    apn: comandoApnInput.value,
    loginapn: comandoLoginApnInput.value,
    porta: comandoPortaInput.value,
    operadora: comandoOperadora.value,
  };
  try {
    const r = await fetch("/api/comando/gerar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    comandoPreview.textContent = data.ok ? data.texto : (data.error || "Comando não implementado para este modelo.");
  } catch (err) {
    mostrarErro(String(err));
  }
});

el("btn-comando-limpar").addEventListener("click", () => {
  comandoIdInput.value = "";
  comandoApnInput.value = "";
  comandoLoginApnInput.value = "";
  comandoPortaInput.value = "";
  comandoPreview.textContent = "Escolha o modelo, um comando e clique em Gerar";
});

el("btn-comando-copiar").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(comandoPreview.textContent);
    comandoResposta.textContent = "Comando copiado para a área de transferência.";
  } catch (err) {
    mostrarErro("Não foi possível copiar: " + String(err));
  }
});

async function enviarComandoSms(numero, conteudo, campaignId) {
  try {
    const r = await fetch("/api/comando/enviar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ numero, conteudo, campaign_id: campaignId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao enviar SMS.");
    if (data.saldo !== undefined && data.saldo !== null) {
      comandoSaldo.textContent = `Saldo: ${data.saldo}`;
    }
    comandoResposta.textContent = `Resposta: ${data.resposta}`;
  } catch (err) {
    mostrarErro(String(err));
  }
}

el("btn-comando-enviar-gerado").addEventListener("click", () => {
  const numero = el("comando-numero").value.trim();
  const conteudo = comandoPreview.textContent;
  if (!numero || !conteudo) return mostrarErro("Gere o comando e informe o N° linha.");
  enviarComandoSms(numero, conteudo, "Envio de comando pronto");
});

el("btn-comando-enviar-livre").addEventListener("click", () => {
  const numero = el("comando-numero").value.trim();
  const conteudo = el("comando-texto-livre").value;
  if (!numero || !conteudo) return mostrarErro("Informe o texto e o N° linha.");
  enviarComandoSms(numero, conteudo, "Envio de comando livre");
});

let comandoMassaFileId = null;

el("comando-input-arquivo").addEventListener("change", async () => {
  const file = el("comando-input-arquivo").files[0];
  if (!file) return;
  comandoArquivoNome.textContent = "Enviando...";
  const formData = new FormData();
  formData.append("arquivo", file);
  try {
    const r = await fetch("/api/comando/upload-massa", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      comandoArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErro(data.error || "Falha ao enviar arquivo.");
    }
    comandoMassaFileId = data.file_id;
    comandoArquivoNome.textContent = `${file.name} (~${data.total_linhas} linhas)`;
    btnComandoEnviarMassa.disabled = false;
  } catch (err) {
    comandoArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErro(String(err));
  }
});

let comandoMassaLogsMostrados = 0;
let comandoMassaPollTimer = null;

function pararPollingMassa() {
  if (comandoMassaPollTimer) {
    clearInterval(comandoMassaPollTimer);
    comandoMassaPollTimer = null;
  }
}

function iniciarPollingMassa(jobId) {
  comandoMassaPollTimer = setInterval(async () => {
    try {
      const r = await fetch(`/api/comando/enviar-massa/status/${jobId}`);
      const job = await parseJsonResponse(r);
      if (!job.ok) {
        pararPollingMassa();
        return mostrarErro(job.error || "Falha ao consultar andamento.");
      }

      const pct = job.total ? Math.min(Math.round((job.atual / job.total) * 100), 100) : 0;
      comandoMassaBar.style.width = pct + "%";
      comandoMassaPct.textContent = pct + "%";
      comandoMassaStatus.textContent = `Linha ${job.atual} de ${job.total} (sucessos: ${job.sucessos}, erros: ${job.erros})`;

      for (let i = comandoMassaLogsMostrados; i < job.logs.length; i++) {
        const div = document.createElement("div");
        div.className = "log-linha";
        div.textContent = job.logs[i];
        comandoMassaLog.appendChild(div);
      }
      comandoMassaLogsMostrados = job.logs.length;

      if (job.status === "concluido") {
        pararPollingMassa();
        const div = document.createElement("div");
        div.className = "resumo-final";
        div.textContent = `Concluído! Sucessos: ${job.sucessos} | Erros: ${job.erros}`;
        comandoMassaLog.appendChild(div);
        if (job.saldo !== undefined && job.saldo !== null) {
          comandoSaldo.textContent = `Saldo: ${job.saldo}`;
        }
        btnComandoEnviarMassa.disabled = false;
        btnComandoEnviarMassa.textContent = "Enviar";
        comandoMassaFileId = null;
        comandoArquivoNome.textContent = "Nenhum arquivo selecionado";
        el("comando-input-arquivo").value = "";
      }
    } catch (err) {
      pararPollingMassa();
      mostrarErro(String(err));
    }
  }, 1500);
}

btnComandoEnviarMassa.addEventListener("click", async () => {
  if (!comandoMassaFileId) return;
  const intervalo = el("comando-intervalo").value || "5";
  btnComandoEnviarMassa.disabled = true;
  btnComandoEnviarMassa.textContent = "Enviando...";
  comandoMassaProgresso.classList.remove("hidden");
  comandoMassaBar.style.width = "0%";
  comandoMassaPct.textContent = "0%";
  comandoMassaLog.innerHTML = "";
  comandoMassaLogsMostrados = 0;

  try {
    const resp = await fetch("/api/comando/enviar-massa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: comandoMassaFileId, intervalo }),
    });
    const data = await parseJsonResponse(resp);
    if (!data.ok) throw new Error(data.error || "Falha ao iniciar envio em massa.");
    iniciarPollingMassa(data.job_id);
  } catch (err) {
    mostrarErro(String(err));
    btnComandoEnviarMassa.disabled = false;
    btnComandoEnviarMassa.textContent = "Enviar";
  }
});

// --- DELETAR VEÍCULOS EM MASSA ---
const overlayDeletarVeiculos = el("overlay-deletar-veiculos");
const deletarVeiculosInputArquivo = el("deletar-veiculos-input-arquivo");
const deletarVeiculosArquivoNome = el("deletar-veiculos-arquivo-nome");
const btnDeletarVeiculosIniciar = el("btn-deletar-veiculos-iniciar");
const deletarVeiculosProgresso = el("deletar-veiculos-progresso");
const deletarVeiculosBar = el("deletar-veiculos-bar");
const deletarVeiculosStatus = el("deletar-veiculos-status");
const deletarVeiculosPct = el("deletar-veiculos-pct");
const deletarVeiculosLog = el("deletar-veiculos-log");

let deletarVeiculosFileId = null;
let deletarVeiculosTotalLinhas = 0;
// idcentral da Ficha que abriu o modal, se veio de lá — null em uso avulso.
let deletarVeiculosIdcentralAtual = null;

function abrirModalDeletarVeiculos(idcentral) {
  deletarVeiculosIdcentralAtual = idcentral || null;
  deletarVeiculosFileId = null;
  deletarVeiculosTotalLinhas = 0;
  deletarVeiculosInputArquivo.value = "";
  deletarVeiculosArquivoNome.textContent = "Nenhum arquivo selecionado";
  btnDeletarVeiculosIniciar.disabled = true;
  btnDeletarVeiculosIniciar.textContent = "Excluir veículos";
  deletarVeiculosProgresso.classList.add("hidden");
  deletarVeiculosLog.innerHTML = "";
  overlayDeletarVeiculos.classList.remove("hidden");
}

el("deletar-veiculos-fechar").addEventListener("click", () => overlayDeletarVeiculos.classList.add("hidden"));

deletarVeiculosInputArquivo.addEventListener("change", async () => {
  const file = deletarVeiculosInputArquivo.files[0];
  if (!file) return;
  deletarVeiculosArquivoNome.textContent = "Enviando...";
  const formData = new FormData();
  formData.append("arquivo", file);
  try {
    const r = await fetch("/api/deletar-veiculos/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      deletarVeiculosArquivoNome.textContent = "Nenhum arquivo selecionado";
      return alert(`Erro ao enviar arquivo: ${data.error || "falha desconhecida"}`);
    }
    deletarVeiculosFileId = data.file_id;
    deletarVeiculosTotalLinhas = data.total_linhas;
    deletarVeiculosArquivoNome.textContent = `${file.name} (${data.total_linhas} código(s))`;
    btnDeletarVeiculosIniciar.disabled = false;
  } catch (err) {
    deletarVeiculosArquivoNome.textContent = "Nenhum arquivo selecionado";
    alert(`Erro ao enviar arquivo: ${String(err)}`);
  }
});

let deletarVeiculosLogsMostrados = 0;
let deletarVeiculosPollTimer = null;

function pararPollingDeletarVeiculos() {
  if (deletarVeiculosPollTimer) {
    clearInterval(deletarVeiculosPollTimer);
    deletarVeiculosPollTimer = null;
  }
}

function iniciarPollingDeletarVeiculos(jobId) {
  deletarVeiculosPollTimer = setInterval(async () => {
    try {
      const r = await fetch(`/api/deletar-veiculos/status/${jobId}`);
      const job = await parseJsonResponse(r);
      if (!job.ok) {
        pararPollingDeletarVeiculos();
        return alert(`Erro ao consultar andamento: ${job.error || "falha desconhecida"}`);
      }

      const pct = job.total ? Math.min(Math.round((job.atual / job.total) * 100), 100) : 0;
      deletarVeiculosBar.style.width = pct + "%";
      deletarVeiculosPct.textContent = pct + "%";
      deletarVeiculosStatus.textContent = `Linha ${job.atual} de ${job.total} (sucessos: ${job.sucessos}, erros: ${job.erros})`;

      for (let i = deletarVeiculosLogsMostrados; i < job.logs.length; i++) {
        const div = document.createElement("div");
        div.className = "log-linha";
        div.textContent = job.logs[i];
        deletarVeiculosLog.appendChild(div);
      }
      deletarVeiculosLogsMostrados = job.logs.length;

      if (job.status === "concluido") {
        pararPollingDeletarVeiculos();
        const div = document.createElement("div");
        div.className = "resumo-final";
        div.textContent = `Concluído! Excluídos: ${job.sucessos} | Erros: ${job.erros}`;
        deletarVeiculosLog.appendChild(div);
        btnDeletarVeiculosIniciar.disabled = false;
        btnDeletarVeiculosIniciar.textContent = "Excluir veículos";
        deletarVeiculosFileId = null;
        deletarVeiculosArquivoNome.textContent = "Nenhum arquivo selecionado";
        deletarVeiculosInputArquivo.value = "";
      }
    } catch (err) {
      pararPollingDeletarVeiculos();
      alert(`Erro ao consultar andamento: ${String(err)}`);
    }
  }, 1500);
}

btnDeletarVeiculosIniciar.addEventListener("click", async () => {
  if (!deletarVeiculosFileId) return;
  if (!confirm(`Isso vai excluir permanentemente ${deletarVeiculosTotalLinhas} veículo(s) da SSX. Essa ação NÃO pode ser desfeita. Confirma?`)) return;

  btnDeletarVeiculosIniciar.disabled = true;
  btnDeletarVeiculosIniciar.textContent = "Excluindo...";
  deletarVeiculosProgresso.classList.remove("hidden");
  deletarVeiculosBar.style.width = "0%";
  deletarVeiculosPct.textContent = "0%";
  deletarVeiculosLog.innerHTML = "";
  deletarVeiculosLogsMostrados = 0;

  try {
    const resp = await fetch("/api/deletar-veiculos/executar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: deletarVeiculosFileId, idcentral: deletarVeiculosIdcentralAtual }),
    });
    const data = await parseJsonResponse(resp);
    if (!data.ok) throw new Error(data.error || "Falha ao iniciar exclusão em massa.");
    iniciarPollingDeletarVeiculos(data.job_id);
  } catch (err) {
    alert(`Erro: ${String(err)}`);
    btnDeletarVeiculosIniciar.disabled = false;
    btnDeletarVeiculosIniciar.textContent = "Excluir veículos";
  }
});

// --- ASSOCIAR RASTREADORES EM MASSA ---
const overlayAssociarRastreadores = el("overlay-associar-rastreadores");
const associarRastreadoresInputArquivo = el("associar-rastreadores-input-arquivo");
const associarRastreadoresArquivoNome = el("associar-rastreadores-arquivo-nome");
const btnAssociarRastreadoresIniciar = el("btn-associar-rastreadores-iniciar");
const associarRastreadoresProgresso = el("associar-rastreadores-progresso");
const associarRastreadoresBar = el("associar-rastreadores-bar");
const associarRastreadoresStatus = el("associar-rastreadores-status");
const associarRastreadoresPct = el("associar-rastreadores-pct");
const associarRastreadoresLog = el("associar-rastreadores-log");

let associarRastreadoresFileId = null;
let associarRastreadoresTotalLinhas = 0;
// idcentral da Ficha que abriu o modal, se veio de lá — null em uso avulso.
let associarRastreadoresIdcentralAtual = null;

function abrirModalAssociarRastreadores(idcentral) {
  associarRastreadoresIdcentralAtual = idcentral || null;
  associarRastreadoresFileId = null;
  associarRastreadoresTotalLinhas = 0;
  associarRastreadoresInputArquivo.value = "";
  associarRastreadoresArquivoNome.textContent = "Nenhum arquivo selecionado";
  btnAssociarRastreadoresIniciar.disabled = true;
  btnAssociarRastreadoresIniciar.textContent = "Associar rastreadores";
  associarRastreadoresProgresso.classList.add("hidden");
  associarRastreadoresLog.innerHTML = "";
  overlayAssociarRastreadores.classList.remove("hidden");
}

el("associar-rastreadores-fechar").addEventListener("click", () => overlayAssociarRastreadores.classList.add("hidden"));

associarRastreadoresInputArquivo.addEventListener("change", async () => {
  const file = associarRastreadoresInputArquivo.files[0];
  if (!file) return;
  associarRastreadoresArquivoNome.textContent = "Enviando...";
  const formData = new FormData();
  formData.append("arquivo", file);
  try {
    const r = await fetch("/api/associar-rastreadores/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      associarRastreadoresArquivoNome.textContent = "Nenhum arquivo selecionado";
      return alert(`Erro ao enviar arquivo: ${data.error || "falha desconhecida"}`);
    }
    associarRastreadoresFileId = data.file_id;
    associarRastreadoresTotalLinhas = data.total_linhas;
    associarRastreadoresArquivoNome.textContent = `${file.name} (${data.total_linhas} par(es))`;
    btnAssociarRastreadoresIniciar.disabled = false;
  } catch (err) {
    associarRastreadoresArquivoNome.textContent = "Nenhum arquivo selecionado";
    alert(`Erro ao enviar arquivo: ${String(err)}`);
  }
});

let associarRastreadoresLogsMostrados = 0;
let associarRastreadoresPollTimer = null;

function pararPollingAssociarRastreadores() {
  if (associarRastreadoresPollTimer) {
    clearInterval(associarRastreadoresPollTimer);
    associarRastreadoresPollTimer = null;
  }
}

function iniciarPollingAssociarRastreadores(jobId) {
  associarRastreadoresPollTimer = setInterval(async () => {
    try {
      const r = await fetch(`/api/associar-rastreadores/status/${jobId}`);
      const job = await parseJsonResponse(r);
      if (!job.ok) {
        pararPollingAssociarRastreadores();
        return alert(`Erro ao consultar andamento: ${job.error || "falha desconhecida"}`);
      }

      const pct = job.total ? Math.min(Math.round((job.atual / job.total) * 100), 100) : 0;
      associarRastreadoresBar.style.width = pct + "%";
      associarRastreadoresPct.textContent = pct + "%";
      associarRastreadoresStatus.textContent = `Linha ${job.atual} de ${job.total} (sucessos: ${job.sucessos}, erros: ${job.erros})`;

      for (let i = associarRastreadoresLogsMostrados; i < job.logs.length; i++) {
        const div = document.createElement("div");
        div.className = "log-linha";
        div.textContent = job.logs[i];
        associarRastreadoresLog.appendChild(div);
      }
      associarRastreadoresLogsMostrados = job.logs.length;

      if (job.status === "concluido") {
        pararPollingAssociarRastreadores();
        const div = document.createElement("div");
        div.className = "resumo-final";
        div.textContent = `Concluído! Associados: ${job.sucessos} | Erros: ${job.erros}`;
        associarRastreadoresLog.appendChild(div);
        btnAssociarRastreadoresIniciar.disabled = false;
        btnAssociarRastreadoresIniciar.textContent = "Associar rastreadores";
        associarRastreadoresFileId = null;
        associarRastreadoresArquivoNome.textContent = "Nenhum arquivo selecionado";
        associarRastreadoresInputArquivo.value = "";
      }
    } catch (err) {
      pararPollingAssociarRastreadores();
      alert(`Erro ao consultar andamento: ${String(err)}`);
    }
  }, 1500);
}

btnAssociarRastreadoresIniciar.addEventListener("click", async () => {
  if (!associarRastreadoresFileId) return;
  if (!confirm(`Isso vai associar ${associarRastreadoresTotalLinhas} par(es) de veículo/rastreador na SSX. Confirma?`)) return;

  btnAssociarRastreadoresIniciar.disabled = true;
  btnAssociarRastreadoresIniciar.textContent = "Associando...";
  associarRastreadoresProgresso.classList.remove("hidden");
  associarRastreadoresBar.style.width = "0%";
  associarRastreadoresPct.textContent = "0%";
  associarRastreadoresLog.innerHTML = "";
  associarRastreadoresLogsMostrados = 0;

  try {
    const resp = await fetch("/api/associar-rastreadores/executar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: associarRastreadoresFileId, idcentral: associarRastreadoresIdcentralAtual }),
    });
    const data = await parseJsonResponse(resp);
    if (!data.ok) throw new Error(data.error || "Falha ao iniciar associação em massa.");
    iniciarPollingAssociarRastreadores(data.job_id);
  } catch (err) {
    alert(`Erro: ${String(err)}`);
    btnAssociarRastreadoresIniciar.disabled = false;
    btnAssociarRastreadoresIniciar.textContent = "Associar rastreadores";
  }
});

// --- OPERAÇÕES EM MASSA (Atalhos -> SSX) ---
// Sub-tela "/ferramentas/atalhos": ainda "em construção" (os 3 botões de
// ação continuam disabled), mas já com o login na SSX pronto, no mesmo
// padrão dos Conversores — flag de autenticação PRÓPRIA desta tela (nunca
// estado.autenticado de outra tela, ver gotcha nº1 do Conversor de
// Clientes), reseta sempre que a pessoa entra nesta tela de novo (mesma
// ideia de limparConvcli/limparConvcol, chamada no clique do card).
let atalhosSsxOk = false;
let atalhosSsxLogin = "";
let atalhosSsxBase = "";
let atalhosSsxClaimsRaw = null;
let atalhosExclusaoTipoAtual = "cliente";
let atalhosExclusaoRegistros = [];
let atalhosExclusaoSelecionados = new Set(); // códigos (únicos entre elegíveis)
let atalhosExclusaoOrdenacao = null; // {chave, direcao} | null
let atalhosExclusaoFiltros = {};
let atalhosExclusaoAncoraSelecao = null;
let atalhosExclusaoCheckboxesVisiveis = new Map();
let atalhosExclusaoContadorEl = null;
let atalhosExclusaoBtnExcluirEl = null;
let atalhosExclusaoPollTimer = null;

function atalhosAtualizarPillAuth() {
  const pill = el("atalhos-status-auth");
  const btnLogout = el("btn-atalhos-logout-ssx");
  if (atalhosSsxOk) {
    pill.textContent = atalhosSsxLogin
      ? `Autenticado na SSX (${atalhosSsxLogin}${atalhosSsxBase ? " — " + atalhosSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = atalhosSsxClaimsRaw ? JSON.stringify(atalhosSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

function limparAtalhos() {
  atalhosSsxOk = false;
  atalhosSsxLogin = "";
  atalhosSsxBase = "";
  atalhosSsxClaimsRaw = null;
  atalhosAtualizarPillAuth();
  el("atalhos-exclusao-painel").classList.add("hidden");
  el("btn-atalhos-exclusao-massa").classList.remove("atalhos-operacao-card-ativo");
  atalhosExclusaoTipoAtual = "cliente";
  atalhosExclusaoRegistros = [];
  atalhosExclusaoSelecionados = new Set();
  atalhosExclusaoOrdenacao = null;
  atalhosExclusaoFiltros = {};
  atalhosExclusaoAncoraSelecao = null;
  const radioCliente = document.querySelector('input[name="atalhos-exclusao-tipo"][value="cliente"]');
  if (radioCliente) radioCliente.checked = true;
  const resultadoEl = el("atalhos-exclusao-resultado");
  if (resultadoEl) resultadoEl.innerHTML = '<p class="placeholder">Selecione um tipo de cadastro acima pra listar os registros da SSX.</p>';
  if (atalhosExclusaoPollTimer) {
    clearInterval(atalhosExclusaoPollTimer);
    atalhosExclusaoPollTimer = null;
  }
  el("overlay-atalhos-excluir").classList.add("hidden");
}
limparAtalhos();

const overlayAtalhosLogin = el("overlay-atalhos-login");
const selectAtalhosCredencial = el("atalhos-select-credencial");

function renderSelectAtalhosCredenciais() {
  selectAtalhosCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectAtalhosCredencial.appendChild(opt);
  });
}

selectAtalhosCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectAtalhosCredencial.value);
  if (!cred) return;
  el("atalhos-login").value = cred.login;
  el("atalhos-senha").value = cred.senha;
  selectAtalhosCredencial.value = "";
});

// Callback setado antes de abrir o login, executado 1x depois de autenticar
// e resetado pra null em todo caminho que fecha/reabre o modal — mesmo
// padrão de convcliLoginAoEntrar (ver gotcha nº3 do Conversor de Clientes).
// Ainda sem nenhum botão de ação ligado (os 3 continuam disabled), mas já
// preparado pra quando entrarem em funcionamento.
let atalhosLoginAoEntrar = null;

el("atalhos-login-fechar").addEventListener("click", () => {
  atalhosLoginAoEntrar = null;
  overlayAtalhosLogin.classList.add("hidden");
});

el("form-atalhos-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("atalhos-login").value.trim();
  const senha = el("atalhos-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-atalhos-autenticar");
  btn.disabled = true;
  btn.textContent = "Entrando...";
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, senha }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    atalhosSsxOk = true;
    atalhosSsxLogin = login;
    atalhosSsxBase = extrairNomeBaseDeClaims(data.claims);
    atalhosSsxClaimsRaw = data.claims || null;
    atalhosAtualizarPillAuth();
    overlayAtalhosLogin.classList.add("hidden");
    el("atalhos-senha").value = "";
    const aoEntrar = atalhosLoginAoEntrar;
    atalhosLoginAoEntrar = null;
    if (aoEntrar) await aoEntrar();
  } catch (err) {
    alert(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-atalhos-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  atalhosSsxOk = false;
  atalhosSsxLogin = "";
  atalhosSsxBase = "";
  atalhosSsxClaimsRaw = null;
  atalhosAtualizarPillAuth();
});

el("btn-atalhos-verificar-ssx").addEventListener("click", () => {
  if (atalhosSsxOk) return;
  atalhosLoginAoEntrar = null;
  renderSelectAtalhosCredenciais();
  overlayAtalhosLogin.classList.remove("hidden");
});

// Único dos 3 botões de operação já clicável — Associação/Desassociação
// continuam disabled ("Ainda não implementado"). "Excluir selecionados"
// também continua disabled de propósito: listar/selecionar já funciona de
// verdade (bate na SSX com o login desta tela), mas a exclusão em si é uma
// ação destrutiva e irreversível — fica pra um pedido explícito à parte.
const atalhosExclusaoPainel = el("atalhos-exclusao-painel");
const atalhosExclusaoResultado = el("atalhos-exclusao-resultado");

el("btn-atalhos-exclusao-massa").addEventListener("click", () => {
  const visivel = !atalhosExclusaoPainel.classList.contains("hidden");
  atalhosExclusaoPainel.classList.toggle("hidden", visivel);
  el("btn-atalhos-exclusao-massa").classList.toggle("atalhos-operacao-card-ativo", !visivel);
  if (!visivel) carregarAtalhosExclusao(atalhosExclusaoTipoAtual);
});

document.querySelectorAll('input[name="atalhos-exclusao-tipo"]').forEach((input) => {
  input.addEventListener("change", () => {
    atalhosExclusaoTipoAtual = input.value;
    carregarAtalhosExclusao(atalhosExclusaoTipoAtual);
  });
});

function mostrarInfoAtalhosExclusao(msg) {
  atalhosExclusaoResultado.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  atalhosExclusaoResultado.appendChild(p);
}

function mostrarErroAtalhosExclusao(msg) {
  atalhosExclusaoResultado.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  atalhosExclusaoResultado.appendChild(p);
}

async function carregarAtalhosExclusao(tipo) {
  // "Áreas" não tem endpoint de consulta (List) na SSX — nem tenta bater na
  // API, mostra o aviso na hora (ver conversor_areas.py pro mesmo limite).
  if (tipo === "area") {
    atalhosExclusaoRegistros = [];
    atalhosExclusaoSelecionados = new Set();
    atalhosExclusaoFiltros = {};
    atalhosExclusaoAncoraSelecao = null;
    return mostrarInfoAtalhosExclusao(
      "Não é possível listar Áreas — a SSX não tem endpoint de consulta (List) pra esse cadastro, só Insert/Update/Delete."
    );
  }
  if (!atalhosSsxOk) {
    atalhosLoginAoEntrar = () => carregarAtalhosExclusao(tipo);
    renderSelectAtalhosCredenciais();
    overlayAtalhosLogin.classList.remove("hidden");
    return;
  }
  mostrarInfoAtalhosExclusao("Carregando...");
  try {
    const r = await fetch(`/api/atalhos/listar/${tipo}`, { method: "POST" });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        atalhosSsxOk = false;
        atalhosAtualizarPillAuth();
        atalhosLoginAoEntrar = () => carregarAtalhosExclusao(tipo);
        renderSelectAtalhosCredenciais();
        overlayAtalhosLogin.classList.remove("hidden");
        return;
      }
      return mostrarErroAtalhosExclusao(data.error || "Falha ao listar os registros.");
    }
    atalhosExclusaoRegistros = data.registros;
    atalhosExclusaoSelecionados = new Set();
    atalhosExclusaoOrdenacao = null;
    atalhosExclusaoFiltros = {};
    atalhosExclusaoAncoraSelecao = null;
    renderAtalhosExclusaoResultado();
  } catch (err) {
    mostrarErroAtalhosExclusao(err.message || String(err));
  }
}

function atualizarSelecaoAtalhosExclusao(codigosAlterados = []) {
  codigosAlterados.forEach((codigo) => {
    const checkbox = atalhosExclusaoCheckboxesVisiveis.get(codigo);
    if (checkbox) checkbox.checked = atalhosExclusaoSelecionados.has(codigo);
  });

  const total = atalhosExclusaoSelecionados.size;
  const contador = atalhosExclusaoContadorEl;
  if (contador) {
    contador.className = `status-pill ${total > 0 ? "status-on" : "status-off"} atalhos-exclusao-contador`;
    contador.textContent = `${total} selecionado(s)`;
  }

  const btnExcluir = atalhosExclusaoBtnExcluirEl;
  if (btnExcluir) {
    btnExcluir.textContent = `Excluir selecionados (${total})`;
    btnExcluir.disabled = total === 0;
  }
}

function renderAtalhosExclusaoResultado() {
  atalhosExclusaoResultado.innerHTML = "";
  atalhosExclusaoCheckboxesVisiveis = new Map();
  atalhosExclusaoContadorEl = null;
  atalhosExclusaoBtnExcluirEl = null;

  if (atalhosExclusaoRegistros.length === 0) {
    return mostrarInfoAtalhosExclusao("Nenhum registro encontrado na SSX pra esse tipo de cadastro.");
  }

  const elegiveis = atalhosExclusaoRegistros.filter((r) => r.elegivel);
  const colunas = [
    { titulo: atalhosExclusaoTipoAtual === "veiculo" ? "Veículo" : "Cadastro", chave: "nome", valor: (r) => r.nome, largura: 260 },
  ];
  if (atalhosExclusaoTipoAtual === "veiculo") {
    colunas.push(
      { titulo: "Cliente", chave: "cliente", valor: (r) => r.cliente || "(sem cliente)", largura: 220 },
      { titulo: "ID do rastreador", chave: "id_rastreador", valor: (r) => r.id_rastreador || "(sem ID do rastreador)", largura: 180 },
    );
  }
  colunas.push({
    titulo: "Código",
    chave: "codigo",
    valor: (r) => r.elegivel ? r.codigo : "Sem código de integração",
    largura: 200,
  });
  const registrosOrdenados = atalhosExclusaoOrdenacao
    ? ordenarLinhas(atalhosExclusaoRegistros, atalhosExclusaoOrdenacao.chave, atalhosExclusaoOrdenacao.direcao)
    : atalhosExclusaoRegistros;
  const normalizar = (valor) => String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
  const obterRegistrosFiltrados = () => registrosOrdenados.filter((registro) =>
    colunas.every((coluna) => {
      const filtro = normalizar(atalhosExclusaoFiltros[coluna.chave] || "").trim();
      return !filtro || normalizar(coluna.valor(registro)).includes(filtro);
    })
  );

  const toolbar = document.createElement("div");
  toolbar.className = "convcli-toolbar-validar";

  const btnSelecionar = document.createElement("button");
  btnSelecionar.type = "button";
  btnSelecionar.className = "btn-secondary";
  btnSelecionar.textContent = "Selecionar elegíveis filtrados";
  btnSelecionar.addEventListener("click", () => {
    const alterados = [];
    obterRegistrosFiltrados().forEach((registro) => {
      if (registro.elegivel && !atalhosExclusaoSelecionados.has(registro.codigo)) {
        atalhosExclusaoSelecionados.add(registro.codigo);
        alterados.push(registro.codigo);
      }
    });
    atualizarSelecaoAtalhosExclusao(alterados);
  });
  toolbar.appendChild(btnSelecionar);

  const btnDesmarcar = document.createElement("button");
  btnDesmarcar.type = "button";
  btnDesmarcar.className = "btn-secondary";
  btnDesmarcar.textContent = "Desmarcar todos";
  btnDesmarcar.addEventListener("click", () => {
    const alterados = Array.from(atalhosExclusaoSelecionados);
    atalhosExclusaoSelecionados = new Set();
    atualizarSelecaoAtalhosExclusao(alterados);
  });
  toolbar.appendChild(btnDesmarcar);

  const contador = document.createElement("span");
  contador.className = "status-pill " + (atalhosExclusaoSelecionados.size > 0 ? "status-on" : "status-off");
  contador.classList.add("atalhos-exclusao-contador");
  contador.textContent = `${atalhosExclusaoSelecionados.size} selecionado(s)`;
  atalhosExclusaoContadorEl = contador;
  toolbar.appendChild(contador);

  atalhosExclusaoResultado.appendChild(toolbar);

  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${atalhosExclusaoRegistros.length} registro(s) — ${elegiveis.length} elegível(eis), `
    + `${atalhosExclusaoRegistros.length - elegiveis.length} sem código de integração (não podem ser excluído(s) por esta operação).`;
  atalhosExclusaoResultado.appendChild(legenda);

  // Tabela com altura fixa e rolagem (não ocupa a tela inteira) — mesmo
  // padrão visual e de redimensão de coluna das planilhas dos Conversores
  // (.convcli-tabela/tornarColunasRedimensionaveis), só com um teto de
  // altura (.atalhos-exclusao-tabela-wrap) já que aqui é só mais um bloco
  // da página, não a tela toda.
  const wrap = document.createElement("div");
  wrap.className = "convcli-tabela-wrap atalhos-exclusao-tabela-wrap";
  const table = document.createElement("table");
  table.className = "tabela-saida convcli-tabela";

  const thead = document.createElement("thead");
  const trCabecalho = document.createElement("tr");
  const thCheck = document.createElement("th");
  thCheck.style.width = "36px";
  trCabecalho.appendChild(thCheck);

  const criarThOrdenavel = (coluna) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${coluna.largura}px`;
    th.textContent = coluna.titulo;
    if (atalhosExclusaoOrdenacao && atalhosExclusaoOrdenacao.chave === coluna.chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = atalhosExclusaoOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = atalhosExclusaoOrdenacao && atalhosExclusaoOrdenacao.chave === coluna.chave ? -atalhosExclusaoOrdenacao.direcao : 1;
      atalhosExclusaoOrdenacao = { chave: coluna.chave, direcao };
      renderAtalhosExclusaoResultado();
    });
    return th;
  };
  colunas.forEach((coluna) => trCabecalho.appendChild(criarThOrdenavel(coluna)));
  thead.appendChild(trCabecalho);

  const trFiltros = document.createElement("tr");
  trFiltros.className = "atalhos-exclusao-filtros";
  trFiltros.appendChild(document.createElement("th"));
  colunas.forEach((coluna) => {
    const th = document.createElement("th");
    const input = document.createElement("input");
    input.type = "search";
    input.className = "atalhos-exclusao-filtro-coluna";
    input.placeholder = "Filtrar";
    input.setAttribute("aria-label", `Filtrar ${coluna.titulo}`);
    input.value = atalhosExclusaoFiltros[coluna.chave] || "";
    input.addEventListener("input", () => {
      atalhosExclusaoFiltros[coluna.chave] = input.value;
      atualizarLinhas();
    });
    th.appendChild(input);
    trFiltros.appendChild(th);
  });
  thead.appendChild(trFiltros);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  const atualizarLinhas = () => {
    tbody.replaceChildren();
    atalhosExclusaoCheckboxesVisiveis.clear();
    const registrosFiltrados = obterRegistrosFiltrados();
    legenda.textContent = `${registrosFiltrados.length} de ${atalhosExclusaoRegistros.length} registro(s) exibido(s) — `
      + `${elegiveis.length} elegível(eis), ${atalhosExclusaoRegistros.length - elegiveis.length} sem código de integração.`;
    if (registrosFiltrados.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = colunas.length + 1;
      td.textContent = "Nenhum registro corresponde aos filtros.";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    registrosFiltrados.forEach((registro) => {
      const tr = document.createElement("tr");

      const tdCheck = document.createElement("td");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.disabled = !registro.elegivel;
      checkbox.checked = atalhosExclusaoSelecionados.has(registro.codigo);
      atalhosExclusaoCheckboxesVisiveis.set(registro.codigo, checkbox);
      checkbox.addEventListener("click", (event) => {
        const selecionado = !atalhosExclusaoSelecionados.has(registro.codigo);
        const indiceAncora = registrosFiltrados.indexOf(atalhosExclusaoAncoraSelecao);
        const indiceAtual = registrosFiltrados.indexOf(registro);
        const alterados = [];
        if (event.shiftKey && indiceAncora !== -1) {
          const inicio = Math.min(indiceAncora, indiceAtual);
          const fim = Math.max(indiceAncora, indiceAtual);
          registrosFiltrados.slice(inicio, fim + 1)
            .filter((item) => item.elegivel)
            .forEach((item) => {
              if (selecionado && !atalhosExclusaoSelecionados.has(item.codigo)) {
                atalhosExclusaoSelecionados.add(item.codigo);
                alterados.push(item.codigo);
              } else if (!selecionado && atalhosExclusaoSelecionados.delete(item.codigo)) {
                alterados.push(item.codigo);
              }
            });
        } else {
          if (selecionado) atalhosExclusaoSelecionados.add(registro.codigo);
          else atalhosExclusaoSelecionados.delete(registro.codigo);
          alterados.push(registro.codigo);
          atalhosExclusaoAncoraSelecao = registro;
        }
        atualizarSelecaoAtalhosExclusao(alterados);
      });
      tdCheck.appendChild(checkbox);
      tr.appendChild(tdCheck);

      colunas.forEach((coluna) => {
        const td = document.createElement("td");
        td.textContent = coluna.valor(registro);
        if (coluna.chave === "codigo" && !registro.elegivel) {
          td.title = "Não pode ser excluído por esta operação: a SSX exige código de integração pra excluir.";
          td.style.color = "#b45309";
        }
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });
  };
  atualizarLinhas();
  table.appendChild(tbody);
  wrap.appendChild(table);
  atalhosExclusaoResultado.appendChild(wrap);
  tornarColunasRedimensionaveis(table, "larguraColunas_atalhosExclusao", { 0: 36 });

  const toolbarInferior = document.createElement("div");
  toolbarInferior.className = "convcli-toolbar-validar atalhos-exclusao-toolbar-inferior";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-danger btn-sm atalhos-exclusao-btn-excluir";
  btnExcluir.textContent = `Excluir selecionados (${atalhosExclusaoSelecionados.size})`;
  btnExcluir.disabled = atalhosExclusaoSelecionados.size === 0;
  atalhosExclusaoBtnExcluirEl = btnExcluir;
  btnExcluir.addEventListener("click", () => abrirModalAtalhosExcluir());
  toolbarInferior.appendChild(btnExcluir);
  atalhosExclusaoResultado.appendChild(toolbarInferior);
}

// --- EXECUTAR EXCLUSÃO EM MASSA (Atalhos) ---
// Modal de confirmação com resumo de quantos registros serão excluídos —
// o progresso e o log da API aparecem dentro desse MESMO modal depois que
// a pessoa confirma (não mais inline na página). Mesmo padrão de job/
// thread/polling de iniciarPollingDeletarVeiculos (Área de Importação):
// barra de progresso + log linha a linha, um código que falha não trava
// os demais.
const overlayAtalhosExcluir = el("overlay-atalhos-excluir");
const atalhosExcluirResumoTexto = el("atalhos-excluir-resumo-texto");
const atalhosExcluirProgresso = el("atalhos-excluir-progresso");
const atalhosExcluirBar = el("atalhos-excluir-bar");
const atalhosExcluirStatusEl = el("atalhos-excluir-status");
const atalhosExcluirPct = el("atalhos-excluir-pct");
const atalhosExcluirLog = el("atalhos-excluir-log");
const btnAtalhosExcluirConfirmar = el("btn-atalhos-excluir-confirmar");
const btnAtalhosExcluirCancelar = el("btn-atalhos-excluir-cancelar");
let atalhosExclusaoLogsMostrados = 0;

const ATALHOS_ROTULO_TIPO = { cliente: "cliente(s)", veiculo: "veículo(s)", rastreador: "rastreador(es)", simcard: "SIM card(s)" };

function abrirModalAtalhosExcluir() {
  const codigos = Array.from(atalhosExclusaoSelecionados);
  if (codigos.length === 0) return;
  const rotulo = ATALHOS_ROTULO_TIPO[atalhosExclusaoTipoAtual] || "registro(s)";
  atalhosExcluirResumoTexto.textContent =
    `Isso vai excluir permanentemente ${codigos.length} ${rotulo} da SSX. Essa ação NÃO pode ser desfeita.`;
  atalhosExcluirProgresso.classList.add("hidden");
  atalhosExcluirLog.innerHTML = "";
  btnAtalhosExcluirConfirmar.classList.remove("hidden");
  btnAtalhosExcluirConfirmar.disabled = false;
  btnAtalhosExcluirConfirmar.textContent = "Excluir";
  btnAtalhosExcluirCancelar.classList.remove("hidden");
  overlayAtalhosExcluir.classList.remove("hidden");
}

function fecharModalAtalhosExcluir() {
  overlayAtalhosExcluir.classList.add("hidden");
}
el("atalhos-excluir-fechar-x").addEventListener("click", fecharModalAtalhosExcluir);
btnAtalhosExcluirCancelar.addEventListener("click", fecharModalAtalhosExcluir);

function pararPollingAtalhosExclusao() {
  if (atalhosExclusaoPollTimer) {
    clearInterval(atalhosExclusaoPollTimer);
    atalhosExclusaoPollTimer = null;
  }
}

function iniciarPollingAtalhosExclusao(jobId) {
  atalhosExclusaoPollTimer = setInterval(async () => {
    try {
      const r = await fetch(`/api/atalhos/excluir/status/${jobId}`);
      const job = await parseJsonResponse(r);
      if (!job.ok) {
        pararPollingAtalhosExclusao();
        return alert(`Erro ao consultar andamento: ${job.error || "falha desconhecida"}`);
      }

      const pct = job.total ? Math.min(Math.round((job.atual / job.total) * 100), 100) : 0;
      atalhosExcluirBar.style.width = pct + "%";
      atalhosExcluirPct.textContent = pct + "%";
      atalhosExcluirStatusEl.textContent = `${job.atual} de ${job.total} (sucessos: ${job.sucessos}, erros: ${job.erros})`;

      for (let i = atalhosExclusaoLogsMostrados; i < job.logs.length; i++) {
        const div = document.createElement("div");
        div.className = "log-linha";
        div.textContent = job.logs[i];
        atalhosExcluirLog.appendChild(div);
      }
      atalhosExclusaoLogsMostrados = job.logs.length;

      if (job.status === "concluido") {
        pararPollingAtalhosExclusao();
        const div = document.createElement("div");
        div.className = "resumo-final";
        div.textContent = `Concluído! Excluídos: ${job.sucessos} | Erros: ${job.erros}`;
        atalhosExcluirLog.appendChild(div);
        btnAtalhosExcluirConfirmar.classList.add("hidden");
        btnAtalhosExcluirCancelar.textContent = "Fechar";
        btnAtalhosExcluirCancelar.disabled = false;
        // Recarrega a lista — os excluídos com sucesso somem dela.
        carregarAtalhosExclusao(atalhosExclusaoTipoAtual);
      }
    } catch (err) {
      pararPollingAtalhosExclusao();
      alert(`Erro ao consultar andamento: ${String(err)}`);
    }
  }, 1500);
}

btnAtalhosExcluirConfirmar.addEventListener("click", async () => {
  const codigos = Array.from(atalhosExclusaoSelecionados);
  if (codigos.length === 0) return;

  btnAtalhosExcluirConfirmar.disabled = true;
  btnAtalhosExcluirCancelar.classList.add("hidden");
  atalhosExcluirProgresso.classList.remove("hidden");
  atalhosExcluirBar.style.width = "0%";
  atalhosExcluirPct.textContent = "0%";
  atalhosExcluirStatusEl.textContent = "Iniciando...";
  atalhosExcluirLog.innerHTML = "";
  atalhosExclusaoLogsMostrados = 0;

  try {
    const r = await fetch("/api/atalhos/excluir/executar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo: atalhosExclusaoTipoAtual, codigos }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao iniciar a exclusão em massa.");
    btnAtalhosExcluirConfirmar.classList.add("hidden");
    iniciarPollingAtalhosExclusao(data.job_id);
  } catch (err) {
    atalhosExcluirProgresso.classList.add("hidden");
    btnAtalhosExcluirConfirmar.classList.remove("hidden");
    btnAtalhosExcluirConfirmar.disabled = false;
    btnAtalhosExcluirCancelar.classList.remove("hidden");
    alert(`Erro: ${String(err)}`);
  }
});

// --- VALIDADOR DE PLANILHA DE IMPORTAÇÃO (Ferramentas Auxiliares) ---
// A importação da SSX é posicional (a planilha tem que seguir a ORDEM oficial
// do layout do manual, com todas as posições presentes mesmo quando o campo
// não é obrigatório) — por isso o mapeamento aqui é por ORDEM da coluna, não
// pelo nome do cabeçalho.
const overlayValidador = el("overlay-validador");
const validadorTipoSelect = el("validador-tipo");
const validadorInputArquivo = el("validador-input-arquivo");
const validadorArquivoNome = el("validador-arquivo-nome");
const validadorContagemColunas = el("validador-contagem-colunas");
const validadorMapaCampos = el("validador-mapa-campos");
const btnValidadorRodar = el("btn-validador-rodar");
const validadorResultado = el("validador-resultado");

const VALIDADOR_CATEGORIA_LABEL = {
  campo_nao_informado: "Campo não informado",
  tamanho_incorreto: "Tamanho incorreto",
  formato_incorreto: "Formato incorreto",
  inconsistencia: "Inconsistência",
  duplicidade: "Duplicidade",
  digito_verificador: "Dígito verificador inválido",
  atencao: "Atenção",
};

let validadorTiposCarregados = false;
let validadorCamposAtuais = [];
let validadorColunas = [];
let validadorFileId = null;

function mostrarErroValidador(msg) {
  validadorResultado.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  validadorResultado.appendChild(p);
}

async function carregarValidadorTipos() {
  const r = await fetch("/api/validador/tipos");
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErroValidador(data.error || "Falha ao carregar tipos.");
  validadorTipoSelect.innerHTML = "";
  (data.tipos || []).forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t.chave;
    opt.textContent = t.titulo;
    validadorTipoSelect.appendChild(opt);
  });
  validadorTiposCarregados = true;
}

function renderValidadorMapaCampos() {
  validadorMapaCampos.innerHTML = "";
  validadorCamposAtuais.forEach((campo, indice) => {
    const linha = document.createElement("div");
    linha.className = "mapa-linha";

    const posicao = document.createElement("span");
    posicao.className = "campo-nome";
    posicao.style.flex = "0 0 34px";
    posicao.textContent = indice + 1;

    const nome = document.createElement("span");
    nome.className = "campo-nome";
    const marcador = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marcador;
    nome.title = campo.chave;

    const coluna = document.createElement("span");
    coluna.className = "campo-nome";
    coluna.textContent = validadorColunas[indice] !== undefined
      ? `→ ${validadorColunas[indice]}`
      : "→ (sem coluna nessa posição)";
    if (validadorColunas[indice] === undefined) coluna.style.color = "#b91c1c";

    linha.appendChild(posicao);
    linha.appendChild(nome);
    linha.appendChild(coluna);
    validadorMapaCampos.appendChild(linha);
  });
}

function atualizarContagemColunas() {
  if (validadorColunas.length === 0 || validadorCamposAtuais.length === 0) {
    validadorContagemColunas.classList.add("hidden");
    return;
  }
  const esperado = validadorCamposAtuais.length;
  const recebido = validadorColunas.length;
  validadorContagemColunas.classList.remove("hidden");
  validadorContagemColunas.textContent = `Sua planilha tem ${recebido} coluna(s); o layout de ${validadorTipoSelect.selectedOptions[0]?.textContent || "importação"} tem ${esperado}.`;
  validadorContagemColunas.style.color = recebido === esperado ? "" : "#b91c1c";
}

async function carregarValidadorCampos(tipo) {
  const r = await fetch(`/api/validador/campos/${tipo}`);
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErroValidador(data.error || "Tipo desconhecido.");
  validadorCamposAtuais = data.campos;
  renderValidadorMapaCampos();
  atualizarContagemColunas();
}

async function abrirModalValidador() {
  validadorFileId = null;
  validadorColunas = [];
  validadorInputArquivo.value = "";
  validadorArquivoNome.textContent = "Nenhum arquivo selecionado";
  validadorResultado.innerHTML = "";
  validadorContagemColunas.classList.add("hidden");
  btnValidadorRodar.disabled = true;
  btnValidadorRodar.textContent = "Validar planilha";
  overlayValidador.classList.remove("hidden");

  if (!validadorTiposCarregados) await carregarValidadorTipos();
  if (validadorTipoSelect.value) await carregarValidadorCampos(validadorTipoSelect.value);
}

el("card-ferramentas-validador").addEventListener("click", () => {
  abrirModalValidador();
});

el("validador-modal-fechar").addEventListener("click", () => overlayValidador.classList.add("hidden"));

validadorTipoSelect.addEventListener("change", () => {
  if (validadorTipoSelect.value) carregarValidadorCampos(validadorTipoSelect.value);
});

validadorInputArquivo.addEventListener("change", async () => {
  const file = validadorInputArquivo.files[0];
  if (!file) return;
  validadorArquivoNome.textContent = "Enviando...";
  const formData = new FormData();
  formData.append("arquivo", file);
  try {
    const r = await fetch("/api/validador/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      validadorArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroValidador(data.error || "Falha ao enviar arquivo.");
    }
    validadorFileId = data.file_id;
    validadorColunas = data.colunas;
    validadorArquivoNome.textContent = `${file.name} (${data.total_linhas} linhas)`;
    renderValidadorMapaCampos();
    atualizarContagemColunas();
    btnValidadorRodar.disabled = false;
  } catch (err) {
    validadorArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroValidador(String(err));
  }
});

function renderValidadorResultado(data) {
  validadorResultado.innerHTML = "";

  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.total_linhas, label: "Linhas na planilha" },
    { valor: data.linhas_com_erro, label: "Linhas com problema" },
    { valor: data.total_erros, label: "Problemas encontrados" },
  ].forEach(({ valor, label }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const tileLabel = document.createElement("div");
    tileLabel.className = "stat-tile-label";
    tileLabel.textContent = label;
    const tileValor = document.createElement("div");
    tileValor.className = "stat-tile-valor";
    tileValor.textContent = valor;
    tile.appendChild(tileLabel);
    tile.appendChild(tileValor);
    tiles.appendChild(tile);
  });
  validadorResultado.appendChild(tiles);

  if (data.erros.length === 0) {
    const ok = document.createElement("p");
    ok.className = "resumo-final";
    ok.textContent = "Nenhum problema encontrado.";
    validadorResultado.appendChild(ok);
    return;
  }

  const titulo = document.createElement("h4");
  titulo.textContent = `Problemas encontrados (${data.erros.length})`;
  validadorResultado.appendChild(titulo);

  const table = document.createElement("table");
  table.className = "tabela-saida";
  const thead = document.createElement("thead");
  thead.innerHTML = "<tr><th>Linha</th><th>Campo</th><th>Tipo</th><th>Mensagem</th></tr>";
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  data.erros.forEach((erro) => {
    const tr = document.createElement("tr");
    [erro.linha, erro.campo, VALIDADOR_CATEGORIA_LABEL[erro.categoria] || erro.categoria, erro.mensagem].forEach((texto) => {
      const td = document.createElement("td");
      td.textContent = texto;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  validadorResultado.appendChild(table);
}

btnValidadorRodar.addEventListener("click", async () => {
  btnValidadorRodar.disabled = true;
  btnValidadorRodar.textContent = "Validando...";
  validadorResultado.innerHTML = "";

  try {
    const r = await fetch("/api/validador/rodar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo: validadorTipoSelect.value, file_id: validadorFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao validar planilha.");
    renderValidadorResultado(data);
  } catch (err) {
    mostrarErroValidador(String(err));
  } finally {
    btnValidadorRodar.disabled = false;
    btnValidadorRodar.textContent = "Validar planilha";
  }
});

// --- COMANDOS DE RASTREADORES (Ferramentas > Comandos) ---
const overlayComandos = el("overlay-comandos");
const comandosSelectModelo = el("comandos-select-modelo");
const btnComandosNovoModelo = el("btn-comandos-novo-modelo");
const btnComandosRenomearModelo = el("btn-comandos-renomear-modelo");
const btnComandosExcluirModelo = el("btn-comandos-excluir-modelo");
const formComandosModelo = el("form-comandos-modelo");
const inputComandosModeloNome = el("comandos-modelo-nome");
const btnComandosModeloCancelar = el("btn-comandos-modelo-cancelar");
const comandosPlaceholder = el("comandos-placeholder");
const comandosListaBloco = el("comandos-lista-bloco");
const comandosListaItens = el("comandos-lista-itens");
const formComandoItem = el("form-comando-item");
const inputComandoItemNome = el("comando-item-nome");
const inputComandoItemComando = el("comando-item-comando");
const btnSalvarComandoItem = el("btn-salvar-comando-item");
const btnCancelarEdicaoComandoItem = el("btn-cancelar-edicao-comando-item");
const comandosItemFormTitulo = el("comandos-item-form-titulo");

let comandosModelosCache = [];
let comandosItensCache = [];
let comandosEditandoModeloId = null; // null = criando modelo novo
let comandosEditandoItemId = null; // null = criando comando novo

async function carregarComandosModelos() {
  const r = await fetch("/api/comando-modelos");
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErro(data.error || "Falha ao carregar modelos.");
  comandosModelosCache = data.modelos || [];
  renderComandosSelectModelo();
}

function renderComandosSelectModelo() {
  const atual = comandosSelectModelo.value;
  comandosSelectModelo.innerHTML = '<option value="">Selecione um modelo...</option>';
  comandosModelosCache
    .slice()
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.nome;
      comandosSelectModelo.appendChild(opt);
    });
  comandosSelectModelo.value = comandosModelosCache.some((m) => m.id === atual) ? atual : "";
  atualizarComandosBotoesModelo();
}

function atualizarComandosBotoesModelo() {
  const temModelo = !!comandosSelectModelo.value;
  btnComandosRenomearModelo.disabled = !temModelo;
  btnComandosExcluirModelo.disabled = !temModelo;
}

async function carregarComandosItens() {
  const r = await fetch("/api/comando-itens");
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErro(data.error || "Falha ao carregar comandos.");
  comandosItensCache = data.itens || [];
  renderComandosLista();
}

function renderComandosLista() {
  const modeloId = comandosSelectModelo.value;
  if (!modeloId) {
    comandosListaBloco.classList.add("hidden");
    comandosPlaceholder.classList.remove("hidden");
    return;
  }
  comandosPlaceholder.classList.add("hidden");
  comandosListaBloco.classList.remove("hidden");

  const itens = comandosItensCache.filter((i) => i.modeloId === modeloId);
  comandosListaItens.innerHTML = "";

  if (itens.length === 0) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum comando cadastrado para este modelo ainda.";
    comandosListaItens.appendChild(p);
    return;
  }

  const table = document.createElement("table");
  table.className = "tabela-credenciais";
  const thead = document.createElement("thead");
  thead.innerHTML = "<tr><th>Nome</th><th>Comando</th><th></th></tr>";
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  itens
    .slice()
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .forEach((item) => {
      const tr = document.createElement("tr");

      const tdNome = document.createElement("td");
      tdNome.textContent = item.nome;

      const tdComando = document.createElement("td");
      tdComando.textContent = item.comando;
      tdComando.className = "comando-item-valor";

      const tdAcoes = document.createElement("td");
      tdAcoes.className = "acoes-credencial";

      const btnEditar = document.createElement("button");
      btnEditar.textContent = "Editar";
      btnEditar.className = "btn-secondary";
      btnEditar.addEventListener("click", () => abrirEdicaoComandoItem(item));

      const btnExcluir = document.createElement("button");
      btnExcluir.textContent = "Excluir";
      btnExcluir.className = "btn-secondary";
      btnExcluir.addEventListener("click", () => excluirComandoItem(item.id));

      tdAcoes.appendChild(btnEditar);
      tdAcoes.appendChild(btnExcluir);

      tr.appendChild(tdNome);
      tr.appendChild(tdComando);
      tr.appendChild(tdAcoes);
      tbody.appendChild(tr);
    });
  table.appendChild(tbody);
  comandosListaItens.appendChild(table);
}

function resetFormComandoItem() {
  formComandoItem.reset();
  comandosEditandoItemId = null;
  btnSalvarComandoItem.textContent = "Adicionar";
  btnCancelarEdicaoComandoItem.classList.add("hidden");
  comandosItemFormTitulo.textContent = "Adicionar comando";
}

function abrirEdicaoComandoItem(item) {
  inputComandoItemNome.value = item.nome;
  inputComandoItemComando.value = item.comando;
  comandosEditandoItemId = item.id;
  btnSalvarComandoItem.textContent = "Salvar edição";
  btnCancelarEdicaoComandoItem.classList.remove("hidden");
  comandosItemFormTitulo.textContent = "Editar comando";
  inputComandoItemNome.focus();
}

btnCancelarEdicaoComandoItem.addEventListener("click", resetFormComandoItem);

formComandoItem.addEventListener("submit", async (e) => {
  e.preventDefault();
  const modeloId = comandosSelectModelo.value;
  if (!modeloId) return;
  const payload = {
    modeloId,
    nome: inputComandoItemNome.value.trim(),
    comando: inputComandoItemComando.value.trim(),
  };
  if (!payload.nome || !payload.comando) return;
  try {
    const url = comandosEditandoItemId ? `/api/comando-itens/${comandosEditandoItemId}` : "/api/comando-itens";
    const method = comandosEditandoItemId ? "PUT" : "POST";
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao salvar comando.");
    resetFormComandoItem();
    await carregarComandosItens();
  } catch (err) {
    mostrarErro(String(err));
  }
});

async function excluirComandoItem(id) {
  if (!confirm("Excluir este comando?")) return;
  const r = await fetch(`/api/comando-itens/${id}`, { method: "DELETE" });
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErro(data.error || "Falha ao excluir.");
  await carregarComandosItens();
}

function resetFormComandosModelo() {
  formComandosModelo.reset();
  formComandosModelo.classList.add("hidden");
  comandosEditandoModeloId = null;
}

btnComandosNovoModelo.addEventListener("click", () => {
  formComandosModelo.reset();
  comandosEditandoModeloId = null;
  formComandosModelo.classList.remove("hidden");
  inputComandosModeloNome.focus();
});

btnComandosRenomearModelo.addEventListener("click", () => {
  const modelo = comandosModelosCache.find((m) => m.id === comandosSelectModelo.value);
  if (!modelo) return;
  inputComandosModeloNome.value = modelo.nome;
  comandosEditandoModeloId = modelo.id;
  formComandosModelo.classList.remove("hidden");
  inputComandosModeloNome.focus();
});

btnComandosModeloCancelar.addEventListener("click", resetFormComandosModelo);

formComandosModelo.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = inputComandosModeloNome.value.trim();
  if (!nome) return;
  try {
    const url = comandosEditandoModeloId ? `/api/comando-modelos/${comandosEditandoModeloId}` : "/api/comando-modelos";
    const method = comandosEditandoModeloId ? "PUT" : "POST";
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErro(data.error || "Falha ao salvar modelo.");
    const modeloId = data.modelo.id;
    resetFormComandosModelo();
    await carregarComandosModelos();
    comandosSelectModelo.value = modeloId;
    atualizarComandosBotoesModelo();
    renderComandosLista();
  } catch (err) {
    mostrarErro(String(err));
  }
});

btnComandosExcluirModelo.addEventListener("click", async () => {
  const modeloId = comandosSelectModelo.value;
  const modelo = comandosModelosCache.find((m) => m.id === modeloId);
  if (!modelo) return;
  if (!confirm(`Excluir o modelo "${modelo.nome}" e todos os comandos cadastrados nele?`)) return;
  const r = await fetch(`/api/comando-modelos/${modeloId}`, { method: "DELETE" });
  const data = await parseJsonResponse(r);
  if (!data.ok) return mostrarErro(data.error || "Falha ao excluir modelo.");
  await carregarComandosModelos();
  await carregarComandosItens();
});

comandosSelectModelo.addEventListener("change", () => {
  atualizarComandosBotoesModelo();
  resetFormComandoItem();
  renderComandosLista();
});

el("btn-abrir-comandos-modelos").addEventListener("click", () => {
  overlayComandos.classList.remove("hidden");
  resetFormComandosModelo();
  resetFormComandoItem();
  comandosSelectModelo.value = "";
  atualizarComandosBotoesModelo();
  renderComandosLista();
  carregarComandosModelos();
  carregarComandosItens();
});

el("comandos-modal-fechar").addEventListener("click", () => overlayComandos.classList.add("hidden"));

const PREPARAR_FERRAMENTA_PARA_ABRIR = {
  "conversor-kml": limparConversor,
  "conversor-clientes": limparConvcli,
  "conversor-veiculos": limparConvvei,
  "conversor-rastreadores": limparConvrst,
  "conversor-simcards": limparConvsim,
  "conversor-areas": limparConvare,
  "conversor-uo": limparConvuo,
  "conversor-colaboradores": limparConvcol,
  atalhos: limparAtalhos,
};

Object.entries(NAV_BOTOES_FERRAMENTAS).forEach(([sub, botao]) => {
  if (!botao) return;
  botao.addEventListener("click", () => {
    if (sub === "overview") {
      irParaTela("ferramentas");
      return;
    }
    if (PREPARAR_FERRAMENTA_PARA_ABRIR[sub]) PREPARAR_FERRAMENTA_PARA_ABRIR[sub]();
    irParaTela("ferramentas", { sub });
  });
});

el("card-ferramentas-importacao").addEventListener("click", () => irParaTela("ferramentas", { sub: "importacao-consulta" }));
// Perfil "visualizacao" não tem esse card no HTML (só lê, nenhuma ação).
if (el("card-ferramentas-comandos")) {
  el("card-ferramentas-comandos").addEventListener("click", () => irParaTela("ferramentas", { sub: "comandos" }));
}
if (el("card-ferramentas-sync-planilha")) {
  el("card-ferramentas-sync-planilha").addEventListener("click", () => irParaTela("ferramentas", { sub: "sync-planilha" }));
}
el("card-ferramentas-quebra-string").addEventListener("click", () => irParaTela("ferramentas", { sub: "quebra-string" }));
el("card-ferramentas-central-importacao").addEventListener("click", () => irParaTela("ferramentas", { sub: "central-importacao" }));
// Pelo card o formulário do conversor começa limpo; Voltar/Avançar do navegador mantém o que estava.
// Os dois cards de Áreas (Planilha e KML) agora vivem dentro da Central de
// Importação, não mais soltos no grid raiz de Ferramentas Auxiliares — ver
// SUBTELAS_FILHAS_DA_CENTRAL_IMPORTACAO.
el("card-central-areas-kml").addEventListener("click", () => {
  limparConversor();
  irParaTela("ferramentas", { sub: "conversor-kml" });
});
el("card-central-areas-planilha").addEventListener("click", () => {
  limparConvare();
  irParaTela("ferramentas", { sub: "conversor-areas" });
});
el("card-central-clientes").addEventListener("click", () => {
  limparConvcli();
  irParaTela("ferramentas", { sub: "conversor-clientes" });
});
el("card-central-veiculos").addEventListener("click", () => {
  limparConvvei();
  irParaTela("ferramentas", { sub: "conversor-veiculos" });
});
el("card-central-rastreadores").addEventListener("click", () => {
  limparConvrst();
  irParaTela("ferramentas", { sub: "conversor-rastreadores" });
});
el("card-central-simcards").addEventListener("click", () => {
  limparConvsim();
  irParaTela("ferramentas", { sub: "conversor-simcards" });
});
el("card-central-uo").addEventListener("click", () => {
  limparConvuo();
  irParaTela("ferramentas", { sub: "conversor-uo" });
});
el("card-central-colaboradores").addEventListener("click", () => {
  limparConvcol();
  irParaTela("ferramentas", { sub: "conversor-colaboradores" });
});
el("card-central-viagens").addEventListener("click", () => {
  irParaTela("ferramentas", { sub: "conversor-viagens" });
});
el("card-central-abastecimento").addEventListener("click", () => {
  irParaTela("ferramentas", { sub: "conversor-abastecimento" });
});
el("card-central-atalhos").addEventListener("click", () => {
  limparAtalhos();
  irParaTela("ferramentas", { sub: "atalhos" });
});

// --- SINCRONIZAR PLANILHA (planilha de CS -> cadastro de cliente do app) ---
// Fluxo em 2 passos, mesmo racional do preview/confirmar da Importação de
// Clientes: 1) busca a planilha e mostra o que mudaria (nada é gravado ainda,
// sync_id fica guardado no backend); 2) só grava de fato quando confirma no
// botão "Aplicar sincronização".
let syncPlanilhaIdAtual = null;

function formatarValorMudanca(campo, valor) {
  if (campo === "valor_contrato") return formatarMoedaBRL(valor);
  const texto = String(valor ?? "").trim();
  return texto || "(vazio)";
}

function renderSyncPlanilhaResultado(data) {
  const container = el("sync-planilha-resultado");
  container.innerHTML = "";

  const resumo = document.createElement("p");
  resumo.className = "placeholder";
  resumo.textContent = `${data.total_linhas} linhas na planilha — `
    + `${data.resumo.criar} cliente${data.resumo.criar === 1 ? "" : "s"} novo${data.resumo.criar === 1 ? "" : "s"}, `
    + `${data.resumo.atualizar} pra atualizar, `
    + `${data.resumo.sem_idcentral} sem Id central (ignorado${data.resumo.sem_idcentral === 1 ? "" : "s"}).`;
  container.appendChild(resumo);

  if (data.sem_idcentral && data.sem_idcentral.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = `Sem Id central na planilha: ${data.sem_idcentral.join(", ")}`;
    container.appendChild(p);
  }

  if (!data.itens.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nada pra sincronizar — o app já está igual à planilha.";
    container.appendChild(p);
    return;
  }

  const table = document.createElement("table");
  table.className = "tabela-saida";
  const thead = document.createElement("thead");
  thead.innerHTML = "<tr><th>Cliente</th><th>Ação</th><th>Campo</th><th>De</th><th>Para</th></tr>";
  table.appendChild(thead);
  const tbody = document.createElement("tbody");

  data.itens.forEach((item) => {
    item.mudancas.forEach((m, idx) => {
      const tr = document.createElement("tr");
      const tdCliente = document.createElement("td");
      tdCliente.textContent = idx === 0 ? (item.cliente || item.idcentral) : "";
      const tdAcao = document.createElement("td");
      tdAcao.textContent = idx === 0 ? (item.acao === "criar" ? "Criar cliente" : "Atualizar") : "";
      const tdCampo = document.createElement("td");
      tdCampo.textContent = m.rotulo;
      const tdDe = document.createElement("td");
      tdDe.textContent = formatarValorMudanca(m.campo, m.de);
      const tdPara = document.createElement("td");
      tdPara.textContent = formatarValorMudanca(m.campo, m.para);
      tr.appendChild(tdCliente);
      tr.appendChild(tdAcao);
      tr.appendChild(tdCampo);
      tr.appendChild(tdDe);
      tr.appendChild(tdPara);
      tbody.appendChild(tr);
    });
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

el("btn-buscar-sync-planilha").addEventListener("click", async () => {
  const status = el("sync-planilha-status");
  const btnAplicar = el("btn-aplicar-sync-planilha");
  btnAplicar.classList.add("hidden");
  syncPlanilhaIdAtual = null;
  status.textContent = "Buscando planilha...";
  el("sync-planilha-resultado").innerHTML = "";
  try {
    const r = await fetch("/api/clientes/sync-planilha/preview");
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      status.textContent = `Erro: ${data.error || "falha desconhecida"}`;
      return;
    }
    status.textContent = "";
    syncPlanilhaIdAtual = data.sync_id;
    renderSyncPlanilhaResultado(data);
    if (data.itens.length) btnAplicar.classList.remove("hidden");
  } catch (err) {
    status.textContent = `Erro: ${String(err)}`;
  }
});

el("btn-aplicar-sync-planilha").addEventListener("click", async () => {
  if (!syncPlanilhaIdAtual) return;
  const status = el("sync-planilha-status");
  const btnAplicar = el("btn-aplicar-sync-planilha");
  btnAplicar.disabled = true;
  status.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/clientes/sync-planilha/aplicar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sync_id: syncPlanilhaIdAtual }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      status.textContent = `Erro: ${data.error || "falha desconhecida"}`;
      btnAplicar.disabled = false;
      return;
    }
    let texto = `Aplicado: ${data.criados} criado${data.criados === 1 ? "" : "s"}, `
      + `${data.atualizados} atualizado${data.atualizados === 1 ? "" : "s"}.`;
    if (data.ignorados && data.ignorados.length) {
      texto += ` ${data.ignorados.length} ignorado${data.ignorados.length === 1 ? "" : "s"} (mudou nesse meio tempo).`;
    }
    status.textContent = texto;
    btnAplicar.classList.add("hidden");
    syncPlanilhaIdAtual = null;
    el("sync-planilha-resultado").innerHTML = "";
  } catch (err) {
    status.textContent = `Erro: ${String(err)}`;
    btnAplicar.disabled = false;
  }
});
