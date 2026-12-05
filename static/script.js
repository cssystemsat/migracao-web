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

document.querySelectorAll(".menu-cabecalho").forEach((cabecalho) => {
  cabecalho.addEventListener("click", () => {
    cabecalho.closest(".menu-grupo").classList.toggle("aberto");
  });
});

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

// --- CONVERSOR KML -> SSX (Áreas/Rotas) ---
// Sub-tela "/ferramentas/conversor-kml". Mesma engine e mesmo fluxo do conversor da Universidade
// Systemsat (src/app/components/conversor-kml-ssx): roda 100% no navegador — parse, validação,
// edição manual e geração do KML/CSV, sem enviar o arquivo pro servidor. conversorkml.py segue as
// mesmas regras (uso por linha de comando).
const conversorInputArquivo = el("conversor-input-arquivo");
const conversorArquivoNome = el("conversor-arquivo-nome");
const conversorCategoria = el("conversor-categoria");
const conversorGrupo = el("conversor-grupo");
const conversorTolerancia = el("conversor-tolerancia");
const conversorForcarAreas = el("conversor-forcar-areas");
const btnConversorConverter = el("btn-conversor-converter");
const conversorResultado = el("conversor-resultado");
const conversorCores = el("conversor-cores");

// Limites do manual de importação SSX.
const KML_MAX_NAME = 150;
const KML_MAX_DESCRIPTION = 500;
const KML_MAX_GEO_CODE = 40;
const KML_MAX_CATEGORY_CODE = 8000;
const KML_MAX_GROUP_CODE = 40;
const KML_MAX_COORDINATES = 8000;
const KML_MAX_LINHAS_IMPORTACAO = 3000; // manual SSX v1.4, 13/11/2025
const KML_TAMANHO_PARTE = 1000; // abaixo do limite de importação, pra manter os arquivos leves
const KML_LIMITE_PROBLEMATICOS = 500;
const KML_NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

// Avisos que aparecem em quase todo registro (ex.: forçar áreas): viram só uma contagem.
const KML_AVISOS_COMPACTAVEIS = ["GeoIntegrationCode truncado", "polígono fechado automaticamente", "Coordenadas excedem"];

const KML_TIPO_LABEL = { Polygon: "Área", LineString: "Rota", Point: "Ponto" };
const KML_TIPO_OPCOES = [
  { value: "Point", label: "Ponto" },
  { value: "LineString", label: "Rota" },
  { value: "Polygon", label: "Área" },
];

const KML_CORES_VALIDAS = new Set(CORES_SSX.map((c) => String(c.codigo)));

function kmlSemAcento(texto) {
  return (texto || "").normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

function kmlSlug(texto, maxLen = 20) {
  const limpo = kmlSemAcento(texto).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  return limpo.slice(0, maxLen) || "SEM_NOME";
}

function kmlEscapeXml(s) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function kmlTexto(elem) {
  return elem ? (elem.textContent || "").trim() : "";
}

// Google Earth/My Maps salvam a <description> como HTML ("<div>texto<br></div>"); dentro de CDATA
// o parser trata como texto, então as tags iriam literalmente pro SSX sem essa limpeza.
function kmlLimparDescricaoHtml(bruta) {
  const texto = (bruta || "").trim();
  if (!texto || !/<[a-z][\s\S]*>/i.test(texto)) return texto;
  const comQuebras = texto.replace(/<\s*br\s*\/?\s*>/gi, "\n").replace(/<\/\s*(p|div|li|tr)\s*>/gi, "\n");
  const doc = new DOMParser().parseFromString(comQuebras, "text/html");
  return (doc.body.textContent || "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .trim();
}

function kmlFilho(elem, nome) {
  return Array.from(elem.children).find((c) => c.localName === nome) || null;
}

function kmlDescendente(elem, nome) {
  for (const child of Array.from(elem.children)) {
    if (child.localName === nome) return child;
    const achado = kmlDescendente(child, nome);
    if (achado) return achado;
  }
  return null;
}

// Bloco {{Nome|Cat|Grupo|Tolerância|CódÁrea|Cor}} na descrição (padrão do manual).
function kmlExtrairBlocoDescricao(descricao) {
  const m = /\{\{([\s\S]*?)\}\}/.exec(descricao || "");
  if (!m) return [{}, (descricao || "").trim()];
  const partes = m[1].split("|").map((p) => p.trim());
  const campos = ["Name", "CategoryIntegrationCode", "GroupIntegrationCode", "Tolerance", "GeoIntegrationCode", "ColorCode"];
  const dados = {};
  campos.forEach((campo, i) => {
    if (partes[i]) dados[campo] = partes[i];
  });
  return [dados, (descricao || "").replace(/\{\{[\s\S]*?\}\}/g, "").replace(/ +/g, " ").trim()];
}

function kmlExtrairExtendedData(placemark) {
  const dados = {};
  const ext = kmlFilho(placemark, "ExtendedData");
  if (!ext) return dados;
  Array.from(ext.children)
    .filter((c) => c.localName === "Data")
    .forEach((data) => {
      const nome = (data.getAttribute("name") || "").trim();
      if (nome) dados[nome] = kmlTexto(kmlFilho(data, "value"));
    });
  return dados;
}

function kmlExtrairGeometria(placemark) {
  for (const tipo of ["Polygon", "LineString", "Point"]) {
    const geom = kmlDescendente(placemark, tipo);
    if (geom) return [tipo, kmlTexto(kmlDescendente(geom, "coordinates"))];
  }
  return [null, ""];
}

function kmlNormalizarCoordenadas(coordsTexto) {
  return coordsTexto
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const partes = token.split(",");
      if (partes.length < 2) throw new Error(`Coordenada inválida: '${token}'`);
      const lon = partes[0].trim();
      const lat = partes[1].trim();
      if (!KML_NUM_RE.test(lon) || !KML_NUM_RE.test(lat)) throw new Error(`Coordenada não numérica: '${token}'`);
      const lonF = parseFloat(lon);
      const latF = parseFloat(lat);
      if (lonF < -180 || lonF > 180 || latF < -90 || latF > 90) {
        throw new Error(`Coordenada fora do intervalo esperado (lon lat): '${token}'`);
      }
      return `${lon},${lat},0`;
    });
}

// GeoIntegrationCode gerado: Grupo_Nome_número (o número garante unicidade).
function kmlGerarGeoCode(grupo, nome, indice) {
  const idx = String(indice).padStart(3, "0");
  return `${(grupo || "").trim()}_${kmlSlug(nome)}_${idx}`.replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, KML_MAX_GEO_CODE);
}

function kmlMontarPlacemark(placemark, config, indice) {
  const erros = [];
  const avisos = [];

  let nome = kmlTexto(kmlFilho(placemark, "name"));
  const descricaoBruta = kmlLimparDescricaoHtml(kmlTexto(kmlFilho(placemark, "description")));

  // A tag do KML só serve pra achar as coordenadas: o tipo (Ponto/Rota/Área) vem das próprias
  // coordenadas, porque clientes exportam áreas como LineString quando o anel não fica fechado.
  const [geometria, coordsTexto] = kmlExtrairGeometria(placemark);
  if (geometria === null) erros.push("Placemark sem geometria (Polygon, LineString ou Point)");

  let pontos = [];
  let coordenadasInvalidas = false;
  if (geometria !== null) {
    try {
      pontos = kmlNormalizarCoordenadas(coordsTexto);
    } catch (e) {
      erros.push(e.message);
      coordenadasInvalidas = true;
    }
  }

  // Ponto: 1 coordenada. Área: 2+ com anel fechado (1ª = última). Rota: 2+ sem fechamento.
  let tipoOriginal = null;
  if (pontos.length === 1) tipoOriginal = "Point";
  else if (pontos.length >= 2) tipoOriginal = pontos[0] === pontos[pontos.length - 1] ? "Polygon" : "LineString";
  else if (geometria !== null && !coordenadasInvalidas) erros.push("Nenhuma coordenada encontrada na geometria");

  const dados = kmlExtrairExtendedData(placemark);
  const [bloco, descricaoBase] = kmlExtrairBlocoDescricao(descricaoBruta);
  let descricao = descricaoBase;
  Object.assign(dados, bloco);
  if (bloco.Name) nome = bloco.Name;

  if (!dados.CategoryIntegrationCode) {
    if (config.categoria) dados.CategoryIntegrationCode = config.categoria;
    else erros.push("Campo obrigatório 'CategoryIntegrationCode' não informado (defina um valor padrão)");
  }
  if (!dados.GroupIntegrationCode) {
    if (config.grupo) dados.GroupIntegrationCode = config.grupo;
    else erros.push("Campo obrigatório 'GroupIntegrationCode' não informado (defina um valor padrão)");
  }

  // GeoIntegrationCode informado no KML (ExtendedData ou {{...}}) é mantido; só gera quando falta.
  const codigoInformado = (dados.GeoIntegrationCode || "").trim();
  if (codigoInformado) {
    if (codigoInformado.length > KML_MAX_GEO_CODE) erros.push(`'GeoIntegrationCode' excede ${KML_MAX_GEO_CODE} caracteres`);
    dados.GeoIntegrationCode = codigoInformado;
  } else {
    const codigoGerado = kmlGerarGeoCode(dados.GroupIntegrationCode, nome, indice);
    if (`${dados.GroupIntegrationCode || ""}_${kmlSlug(nome)}_${String(indice).padStart(3, "0")}`.length > KML_MAX_GEO_CODE) {
      avisos.push(`GeoIntegrationCode truncado para ${KML_MAX_GEO_CODE} caracteres: ${codigoGerado}`);
    }
    dados.GeoIntegrationCode = codigoGerado;
  }

  // Sem Name no Placemark: usa o código de integração como nome.
  if (!nome) nome = dados.GeoIntegrationCode;

  let tipoFinal = tipoOriginal;
  let convertido = false;
  if (config.forcarAreas && tipoOriginal === "LineString") {
    tipoFinal = "Polygon";
    convertido = true;
    if (pontos.length > 0 && pontos[0] !== pontos[pontos.length - 1]) {
      pontos.push(pontos[0]);
      avisos.push("Rota convertida em área: polígono fechado automaticamente (ponto inicial repetido no final)");
    }
  }

  if (tipoFinal === "Point" && !dados.Tolerance) {
    if (config.tolerancia !== undefined && config.tolerancia !== null) dados.Tolerance = String(config.tolerancia);
    else erros.push("Tolerance é obrigatório para o tipo Ponto (defina uma tolerância padrão)");
  }

  if (!dados.ColorCode && config.cor) dados.ColorCode = String(config.cor);

  if (nome.length > KML_MAX_NAME) erros.push(`'Name' excede ${KML_MAX_NAME} caracteres (${nome.length})`);
  if (descricao.length > KML_MAX_DESCRIPTION) {
    avisos.push(`Descrição excedia ${KML_MAX_DESCRIPTION} caracteres (provável HTML bruto); substituída pelo nome da área`);
    descricao = nome;
  }
  if ((dados.CategoryIntegrationCode || "").length > KML_MAX_CATEGORY_CODE) {
    erros.push(`'CategoryIntegrationCode' excede ${KML_MAX_CATEGORY_CODE} caracteres`);
  }
  if ((dados.GroupIntegrationCode || "").length > KML_MAX_GROUP_CODE) {
    erros.push(`'GroupIntegrationCode' excede ${KML_MAX_GROUP_CODE} caracteres`);
  }
  if (dados.Tolerance && !/^-?\d+$/.test(dados.Tolerance.trim())) {
    erros.push(`'Tolerance' deve ser um número inteiro (metros): '${dados.Tolerance}'`);
  }
  if (dados.ColorCode) {
    let col = dados.ColorCode.trim();
    if (/^\d+$/.test(col)) col = String(parseInt(col, 10));
    dados.ColorCode = col;
    if (!KML_CORES_VALIDAS.has(col)) {
      avisos.push(`ColorCode '${dados.ColorCode}' fora da tabela (1 a 13); campo removido`);
      delete dados.ColorCode;
    }
  }

  if (tipoFinal === "Polygon" && pontos.length > 0) {
    const distintos = new Set(pontos).size;
    if (distintos < 3) erros.push(`Área deve ter no mínimo 3 pontos (encontrados ${distintos})`);
  }

  const coordsFinal = pontos.join("\n          ");
  if (coordsFinal.length > KML_MAX_COORDINATES) {
    avisos.push(`Coordenadas excedem ${KML_MAX_COORDINATES} caracteres (${coordsFinal.length}); o sistema pode rejeitar este registro`);
  }

  return { indice, nome, descricao, tipoOriginal, tipoFinal, convertido, pontos, dados, avisos, erros };
}

// KMZ é só um .kml compactado em .zip (geralmente como "doc.kml") junto com ícones/imagens.
// Lê o índice central do ZIP (sem lib externa) pra achar e descomprimir esse .kml.
async function kmlExtrairTextoDeKmz(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Localiza o End Of Central Directory varrendo de trás pra frente: o .zip pode
  // ter um comentário final de tamanho variável (até 65535 bytes) antes do fim do arquivo.
  let eocdOffset = -1;
  const limiteBusca = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= limiteBusca; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Arquivo .kmz inválido: não foi possível localizar o índice do pacote ZIP.");
  }

  const totalEntradas = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  const entradasKml = [];
  for (let i = 0; i < totalEntradas; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error("Arquivo .kmz inválido: índice do pacote ZIP corrompido.");
    }
    const metodoCompressao = view.getUint16(cdOffset + 10, true);
    const tamanhoComprimido = view.getUint32(cdOffset + 20, true);
    const tamanhoNome = view.getUint16(cdOffset + 28, true);
    const tamanhoExtra = view.getUint16(cdOffset + 30, true);
    const tamanhoComentario = view.getUint16(cdOffset + 32, true);
    const offsetLocal = view.getUint32(cdOffset + 42, true);
    const nome = new TextDecoder("utf-8").decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + tamanhoNome));

    if (nome.toLowerCase().endsWith(".kml")) {
      entradasKml.push({ nome, metodoCompressao, tamanhoComprimido, offsetLocal });
    }
    cdOffset += 46 + tamanhoNome + tamanhoExtra + tamanhoComentario;
  }

  if (entradasKml.length === 0) {
    throw new Error("O arquivo .kmz não contém nenhum .kml dentro do pacote.");
  }
  // Prioriza "doc.kml" (padrão do Google Earth/My Maps); senão usa o primeiro .kml encontrado.
  const entrada = entradasKml.find((e) => e.nome.toLowerCase().split("/").pop() === "doc.kml") || entradasKml[0];

  // O cabeçalho local pode ter nome/campo extra de tamanho diferente do índice central,
  // então é preciso reler esses tamanhos ali pra saber onde os dados comprimidos começam.
  const tamanhoNomeLocal = view.getUint16(entrada.offsetLocal + 26, true);
  const tamanhoExtraLocal = view.getUint16(entrada.offsetLocal + 28, true);
  const inicioDados = entrada.offsetLocal + 30 + tamanhoNomeLocal + tamanhoExtraLocal;
  const dadosComprimidos = bytes.subarray(inicioDados, inicioDados + entrada.tamanhoComprimido);

  let dadosFinais;
  if (entrada.metodoCompressao === 0) {
    dadosFinais = dadosComprimidos;
  } else if (entrada.metodoCompressao === 8) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Este navegador não sabe descompactar arquivos .kmz. Extraia o .kml de dentro do .kmz e envie-o diretamente.");
    }
    const stream = new Blob([dadosComprimidos]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    dadosFinais = new Uint8Array(await new Response(stream).arrayBuffer());
  } else {
    throw new Error(`O .kml dentro do .kmz usa um método de compressão não suportado (código ${entrada.metodoCompressao}).`);
  }

  return new TextDecoder("utf-8").decode(dadosFinais);
}

async function kmlLerArquivoConversor(file) {
  if (!/\.kmz$/i.test(file.name)) {
    return file.text();
  }
  const buffer = await file.arrayBuffer();
  return kmlExtrairTextoDeKmz(buffer);
}

function kmlProcessar(kmlText, config) {
  const doc = new DOMParser().parseFromString(kmlText, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error(
      "O arquivo de entrada não é um XML/KML válido. Dica: verifique se caracteres especiais na " +
        "<description> estão dentro de <![CDATA[ ]]> (ver manual, pág. 8)."
    );
  }
  const placemarks = Array.from(doc.getElementsByTagNameNS("*", "Placemark"));
  if (placemarks.length === 0) throw new Error("Nenhum <Placemark> encontrado no arquivo.");
  return placemarks.map((pm, i) => kmlMontarPlacemark(pm, config, i + 1));
}

function kmlMontarXmlPlacemark(registro) {
  const { dados, nome, descricao, tipoFinal, pontos } = registro;
  const coordsFinal = pontos.join("\n          ");
  const linhasExt = ["GeoIntegrationCode", "CategoryIntegrationCode", "GroupIntegrationCode", "Tolerance", "ColorCode"]
    .filter((campo) => dados[campo])
    .map((campo) => `      <Data name="${campo}">\n        <value>${kmlEscapeXml(dados[campo])}</value>\n      </Data>`);
  const extXml = `    <ExtendedData>\n${linhasExt.join("\n")}\n    </ExtendedData>`;
  const descXml = descricao ? `    <description><![CDATA[${descricao}]]></description>\n` : "";

  // Polygon precisa do wrapper OGC (outerBoundaryIs/LinearRing): sem ele o SSX aceita o arquivo
  // mas diz "Não tem registros nesse arquivo" (confirmado em teste real, 2026-09-29).
  let geomXml;
  if (tipoFinal === "Polygon") {
    geomXml =
      `    <Polygon>\n      <outerBoundaryIs>\n        <LinearRing>\n          <coordinates>\n` +
      `          ${coordsFinal}\n          </coordinates>\n        </LinearRing>\n      </outerBoundaryIs>\n    </Polygon>`;
  } else if (tipoFinal === "LineString") {
    geomXml = `    <LineString>\n      <coordinates>\n          ${coordsFinal}\n      </coordinates>\n    </LineString>`;
  } else {
    geomXml = `    <Point>\n      <coordinates>\n          ${coordsFinal}\n      </coordinates>\n    </Point>`;
  }
  return `  <Placemark>\n    <name>${kmlEscapeXml(nome)}</name>\n${descXml}${extXml}\n${geomXml}\n  </Placemark>`;
}

// Gera a partir exatamente dos registros recebidos (quem chama decide se já
// filtrou os com erro ou não — ver baixarConversao, que oferece as duas opções).
function kmlGerarKml(registros) {
  const blocos = registros.map(kmlMontarXmlPlacemark);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n' +
    blocos.join("\n") +
    "\n</Document>\n</kml>\n"
  );
}

const KML_TIPO_CSV = { Polygon: "1", LineString: "2", Point: "3" };
const KML_CSV_CABECALHO = "Nome;Descricao;Tipo;Coordenadas;Tolerancia;Cod.integracao;Cod.categoria;Cod.grupo;Cod.cor;";

// CSV do manual (pág. 2): sem acentos, ';' como separador, \r\n, coordenadas "lon lat" separadas por ','.
function kmlGerarCsv(registros) {
  const linhas = [KML_CSV_CABECALHO];
  registros.forEach((r) => {
    const coords = r.pontos
      .map((p) => {
        const [lon, lat] = p.split(",");
        return `${lon} ${lat}`;
      })
      .join(",");
    const campos = [
      r.nome,
      r.descricao,
      KML_TIPO_CSV[r.tipoFinal || ""] || "",
      coords,
      r.dados.Tolerance || "",
      r.dados.GeoIntegrationCode || "",
      r.dados.CategoryIntegrationCode || "",
      r.dados.GroupIntegrationCode || "",
      r.dados.ColorCode || "",
    ];
    linhas.push(campos.map((c) => kmlSemAcento(c).replace(/\r/g, " ").replace(/\n/g, " ").replace(/;/g, ",")).join(";") + ";");
  });
  return linhas.join("\r\n") + "\r\n";
}

function kmlBaixarArquivo(nomeArquivo, conteudo, mimetype) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: mimetype }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Resumo mostrado na tela: contagens, partes de até 1000 registros e lista de problemáticos.
function kmlMontarResultado(registros) {
  const nErro = registros.filter((r) => r.erros.length > 0).length;
  const nOk = registros.length - nErro;
  // Baseado no total (não só nos válidos): registros com erro também precisam de uma
  // "parte" pra morar, já que agora é possível baixá-los (ver baixarConversao).
  const nPartes = registros.length > KML_TAMANHO_PARTE ? Math.ceil(registros.length / KML_TAMANHO_PARTE) : 1;
  const avisosCompactados = { geoTruncado: 0, anelFechado: 0, coordenadasLongas: 0 };
  const problematicos = [];

  registros.forEach((r) => {
    if (r.erros.length === 0 && r.avisos.length === 0) return;
    const soCompactaveis =
      r.erros.length === 0 && r.avisos.every((av) => KML_AVISOS_COMPACTAVEIS.some((chave) => av.includes(chave)));
    if (soCompactaveis) {
      r.avisos.forEach((av) => {
        if (av.includes("GeoIntegrationCode truncado")) avisosCompactados.geoTruncado++;
        else if (av.includes("polígono fechado automaticamente")) avisosCompactados.anelFechado++;
        else if (av.includes("Coordenadas excedem")) avisosCompactados.coordenadasLongas++;
      });
      return;
    }
    problematicos.push(r);
  });

  return {
    registros,
    nOk,
    nErro,
    nPartes,
    avisosCompactados,
    problematicos: problematicos.slice(0, KML_LIMITE_PROBLEMATICOS),
    problematicosOcultos: Math.max(0, problematicos.length - KML_LIMITE_PROBLEMATICOS),
  };
}

// --- Estado da tela ---
let conversorNomeBase = "conversao";
let conversorRegistrosOriginais = null;
let conversorResultadoAtual = null;

function renderConversorCores() {
  conversorCores.innerHTML = "";

  const btnNenhuma = document.createElement("button");
  btnNenhuma.type = "button";
  btnNenhuma.className = "conversor-cor-swatch-nenhuma";
  btnNenhuma.textContent = "Padrão (1)";
  btnNenhuma.title = "Não escolher cor: o SSX grava com a cor padrão (código 1)";
  if (estado.conversorCor === null) btnNenhuma.classList.add("selecionada");
  btnNenhuma.addEventListener("click", () => {
    estado.conversorCor = null;
    renderConversorCores();
  });
  conversorCores.appendChild(btnNenhuma);

  CORES_SSX.forEach(({ codigo, hex }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "conversor-cor-swatch";
    btn.style.background = hex;
    btn.title = `Código ${codigo} (${hex})`;
    btn.textContent = String(codigo);
    if (estado.conversorCor === codigo) btn.classList.add("selecionada");
    btn.addEventListener("click", () => {
      estado.conversorCor = codigo;
      renderConversorCores();
    });
    conversorCores.appendChild(btn);
  });
}

function limparConversor() {
  estado.conversorArquivo = null;
  estado.conversorCor = null;
  conversorNomeBase = "conversao";
  conversorRegistrosOriginais = null;
  conversorResultadoAtual = null;
  conversorInputArquivo.value = "";
  conversorArquivoNome.textContent = "Nenhum arquivo selecionado";
  conversorCategoria.value = "";
  conversorGrupo.value = "";
  conversorTolerancia.value = "";
  conversorForcarAreas.checked = false;
  conversorResultado.innerHTML = "";
  renderConversorCores();
  btnConversorConverter.disabled = true;
  btnConversorConverter.textContent = "Converter arquivo";
}

// Estado inicial (inclusive quando a página abre direto em /ferramentas/conversor-kml).
limparConversor();

conversorInputArquivo.addEventListener("change", () => {
  const file = conversorInputArquivo.files[0];
  estado.conversorArquivo = file || null;
  conversorArquivoNome.textContent = file ? file.name : "Nenhum arquivo selecionado";
  conversorNomeBase = file ? file.name.replace(/\.(kml|kmz)$/i, "") : "conversao";
  conversorRegistrosOriginais = null;
  conversorResultadoAtual = null;
  conversorResultado.innerHTML = "";
  btnConversorConverter.disabled = !file;
});

function mostrarErroConversor(msg) {
  conversorResultado.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  conversorResultado.appendChild(p);
}

function kmlMensagens(r) {
  return [...r.erros.map((m) => `⛔ ${m}`), ...r.avisos.map((m) => `⚠️ ${m}`)].join("\n");
}

function baixarConversaoComoArquivo(fatia, formato, parte) {
  const sufixoParte = conversorResultadoAtual.nPartes > 1 ? `_parte${parte}` : "";
  if (formato === "kml") {
    kmlBaixarArquivo(`${conversorNomeBase}_SSX${sufixoParte}.kml`, kmlGerarKml(fatia), "application/vnd.google-earth.kml+xml");
  } else {
    kmlBaixarArquivo(`${conversorNomeBase}_SSX${sufixoParte}.csv`, kmlGerarCsv(fatia), "text/csv");
  }
}

// Confirmação antes de baixar quando a parte selecionada tem registro(s) com erro —
// modal próprio em vez de confirm() nativo, pra não quebrar a identidade visual do app
// (mesmo padrão de confirmarLiberarPlanilha).
const overlayConversorBaixarErro = el("overlay-conversor-baixar-erro");
const textoConversorBaixarErro = el("conversor-baixar-erro-texto");
let resolverConversorBaixarErro = null;
function fecharConversorBaixarErro(escolha) {
  overlayConversorBaixarErro.classList.add("hidden");
  const resolve = resolverConversorBaixarErro;
  resolverConversorBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConversorBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "registro não passou" : "registros não passaram";
  textoConversorBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;
  overlayConversorBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConversorBaixarErro = resolve; });
}
el("conversor-baixar-erro-fechar").addEventListener("click", () => fecharConversorBaixarErro("cancelar"));
el("btn-conversor-baixar-erro-cancelar").addEventListener("click", () => fecharConversorBaixarErro("cancelar"));
el("btn-conversor-baixar-com-erros").addEventListener("click", () => fecharConversorBaixarErro("com-erros"));
el("btn-conversor-baixar-sem-erros").addEventListener("click", () => fecharConversorBaixarErro("sem-erros"));

async function baixarConversao(parte, formato) {
  if (!conversorResultadoAtual) return;
  const fatiaCompleta = conversorResultadoAtual.registros.slice((parte - 1) * KML_TAMANHO_PARTE, parte * KML_TAMANHO_PARTE);
  if (fatiaCompleta.length === 0) return;
  const nComErro = fatiaCompleta.filter((r) => r.erros.length > 0).length;

  let fatiaFinal = fatiaCompleta;
  if (nComErro > 0) {
    const escolha = await confirmarConversorBaixarErro(nComErro);
    if (escolha === "cancelar") return;
    if (escolha === "sem-erros") {
      fatiaFinal = fatiaCompleta.filter((r) => r.erros.length === 0);
      if (fatiaFinal.length === 0) return; // essa parte era só registro(s) com erro
    }
  }
  baixarConversaoComoArquivo(fatiaFinal, formato, parte);
}

function renderConversorResultado() {
  const r = conversorResultadoAtual;
  conversorResultado.innerHTML = "";
  if (!r) return;

  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: r.nOk, label: "Válidos" },
    { valor: r.nErro, label: "Com erro" },
  ].forEach(({ valor, label }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    tiles.appendChild(tile);
  });
  conversorResultado.appendChild(tiles);

  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${r.nOk} de ${r.registros.length} registro(s) válidos para importar.`;
  conversorResultado.appendChild(legenda);

  if (r.nPartes > 1) {
    const aviso = document.createElement("p");
    aviso.className = "placeholder";
    aviso.style.color = "#a16207";
    aviso.textContent = `O SSX importa no máximo ${KML_MAX_LINHAS_IMPORTACAO} linhas por arquivo. Os ${r.registros.length} registro(s) foram divididos em ${r.nPartes} arquivo(s) de até ${KML_TAMANHO_PARTE} cada — importe um de cada vez.`;
    conversorResultado.appendChild(aviso);
  }

  const edicao = document.createElement("div");
  edicao.className = "conversor-edicao-toggle";
  const btnEditar = document.createElement("button");
  btnEditar.type = "button";
  btnEditar.className = "conversor-btn-editar";
  btnEditar.textContent = "✎ Edição manual";
  btnEditar.addEventListener("click", abrirEdicaoConversor);
  edicao.appendChild(btnEditar);
  conversorResultado.appendChild(edicao);

  // Botão aparece mesmo com nOk === 0 (todos com erro): ao clicar, baixarConversao()
  // mostra o pop-up perguntando se quer baixar com ou sem os registros com erro.
  const downloads = document.createElement("div");
  downloads.className = "conversor-downloads";
  for (let parte = 1; parte <= r.nPartes; parte++) {
    const sufixoParte = r.nPartes > 1 ? ` (parte ${parte}/${r.nPartes})` : "";
    ["kml", "csv"].forEach((formato) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-secondary";
      btn.textContent = `Baixar ${formato.toUpperCase()}${sufixoParte}`;
      btn.addEventListener("click", () => baixarConversao(parte, formato));
      downloads.appendChild(btn);
    });
  }
  conversorResultado.appendChild(downloads);

  const ac = r.avisosCompactados;
  const compactados = [
    ac.anelFechado ? `${ac.anelFechado} ${ac.anelFechado === 1 ? "polígono fechado" : "polígonos fechados"} automaticamente` : null,
    ac.geoTruncado ? `${ac.geoTruncado} GeoIntegrationCode(s) truncados` : null,
    ac.coordenadasLongas ? `${ac.coordenadasLongas} registro(s) com coordenadas longas` : null,
  ].filter(Boolean);
  if (compactados.length > 0) {
    const info = document.createElement("p");
    info.className = "placeholder";
    info.textContent = `Informativos: ${compactados.join(" · ")}.`;
    conversorResultado.appendChild(info);
  }

  if (r.problematicos.length > 0) {
    const titulo = document.createElement("h4");
    titulo.className = "conversor-problemas-titulo";
    titulo.textContent = `Registros com erro/aviso (${r.problematicos.length})`;
    conversorResultado.appendChild(titulo);

    const table = document.createElement("table");
    table.className = "tabela-saida";
    const thead = document.createElement("thead");
    thead.innerHTML = "<tr><th></th><th>Registro</th><th>Código</th><th>Mensagens</th></tr>";
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    r.problematicos.forEach((p) => {
      const tr = document.createElement("tr");
      const tdStatus = document.createElement("td");
      tdStatus.textContent = p.erros.length ? "🔴" : "🟢";
      const tdInfo = document.createElement("td");
      const nomeLinha = document.createElement("div");
      nomeLinha.textContent = `#${p.indice} · ${p.nome}`;
      const tipoLinha = document.createElement("div");
      tipoLinha.className = "conversor-tipo-registro";
      tipoLinha.textContent = (p.tipoOriginal || "sem geometria") + (p.convertido ? " → Área" : "");
      tdInfo.appendChild(nomeLinha);
      tdInfo.appendChild(tipoLinha);
      const tdCodigo = document.createElement("td");
      tdCodigo.className = "conversor-codigo";
      tdCodigo.textContent = p.dados.GeoIntegrationCode || "";
      const tdMsg = document.createElement("td");
      tdMsg.className = "conversor-mensagens";
      tdMsg.textContent = kmlMensagens(p);
      [tdStatus, tdInfo, tdCodigo, tdMsg].forEach((td) => tr.appendChild(td));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    conversorResultado.appendChild(table);

    if (r.problematicosOcultos > 0) {
      const oculto = document.createElement("p");
      oculto.className = "placeholder";
      oculto.textContent = `... e mais ${r.problematicosOcultos} registro(s) com erro/aviso não exibido(s) aqui (os arquivos gerados já refletem todos).`;
      conversorResultado.appendChild(oculto);
    }
  }
}

btnConversorConverter.addEventListener("click", async () => {
  if (!estado.conversorArquivo) return;
  btnConversorConverter.disabled = true;
  btnConversorConverter.textContent = "Convertendo...";
  conversorResultado.innerHTML = "";
  try {
    const kmlText = await kmlLerArquivoConversor(estado.conversorArquivo);
    const tolTexto = conversorTolerancia.value.trim();
    const config = {
      categoria: conversorCategoria.value.trim() || undefined,
      grupo: conversorGrupo.value.trim() || undefined,
      tolerancia: tolTexto === "" ? undefined : Number(tolTexto),
      cor: estado.conversorCor === null ? undefined : estado.conversorCor,
      forcarAreas: conversorForcarAreas.checked,
    };
    conversorRegistrosOriginais = kmlProcessar(kmlText, config);
    conversorResultadoAtual = kmlMontarResultado(conversorRegistrosOriginais);
    renderConversorResultado();
  } catch (err) {
    mostrarErroConversor(err.message || String(err));
  } finally {
    btnConversorConverter.disabled = false;
    btnConversorConverter.textContent = "Converter arquivo";
  }
});

// --- Edição manual ---
// Uma linha por registro. Coordenadas só aparecem (não são editáveis): trocar o Tipo reaproveita as
// que já existem (fechando o anel quando vira Área) — nunca inventa nem descarta coordenada.
const overlayConversorEdicao = el("overlay-conversor-edicao");
const conversorEdicaoTitulo = el("conversor-edicao-titulo");
const conversorEdicaoTbody = el("conversor-edicao-tbody");
const conversorEdicaoTamanho = el("conversor-edicao-tamanho");
const conversorEdicaoPaginacao = el("conversor-edicao-paginacao");
const conversorEdicaoFeedback = el("conversor-edicao-feedback");
let conversorLinhasEdicao = [];
let conversorEdicaoPagina = 1;
let conversorEdicaoTimeout = null;

function kmlParaLinhaEdicao(r) {
  return {
    indice: r.indice,
    nome: r.nome,
    descricao: r.descricao,
    tipoOriginal: r.tipoOriginal,
    tipo: r.tipoFinal || r.tipoOriginal || "LineString",
    pontos: [...r.pontos],
    tolerancia: r.dados.Tolerance || "",
    geoCode: r.dados.GeoIntegrationCode || "",
    categoria: r.dados.CategoryIntegrationCode || "",
    grupo: r.dados.GroupIntegrationCode || "",
    cor: r.dados.ColorCode ? parseInt(r.dados.ColorCode, 10) : null,
    erros: [...r.erros],
    avisos: [...r.avisos],
  };
}

function kmlParaRegistroFinal(l) {
  const dados = {
    GeoIntegrationCode: l.geoCode.trim(),
    CategoryIntegrationCode: l.categoria.trim(),
    GroupIntegrationCode: l.grupo.trim(),
  };
  if (l.tolerancia.trim()) dados.Tolerance = l.tolerancia.trim();
  if (l.cor) dados.ColorCode = String(l.cor);
  return {
    indice: l.indice,
    nome: l.nome.trim(),
    descricao: l.descricao.trim(),
    tipoOriginal: l.tipoOriginal,
    tipoFinal: l.tipo,
    convertido: l.tipoOriginal !== null && l.tipo !== l.tipoOriginal,
    pontos: l.pontos,
    dados,
    avisos: l.avisos,
    erros: l.erros,
  };
}

// Revalida só a linha alterada. Tipo incompatível com o nº de coordenadas vira erro (não trunca
// nem gera coordenada); a única exceção é fechar o anel da Área com a 1ª coordenada existente.
function kmlRevalidarLinha(l) {
  const erros = [];
  const avisos = [];
  if (l.tipo === "Point") {
    if (l.pontos.length !== 1) {
      erros.push(
        `'Ponto' aceita só 1 coordenada — este registro tem ${l.pontos.length}. Coordenadas não são ` +
          "editáveis aqui: escolha outro tipo ou ajuste o KML original."
      );
    }
  } else if (l.tipo === "Polygon") {
    if (l.pontos.length > 0 && l.pontos[0] !== l.pontos[l.pontos.length - 1]) {
      l.pontos = [...l.pontos, l.pontos[0]];
      avisos.push("Polígono fechado automaticamente (ponto inicial repetido no final).");
    }
    const distintos = new Set(l.pontos).size;
    if (distintos < 3) {
      erros.push(`'Área' exige no mínimo 3 coordenadas distintas — este registro tem ${distintos}. Escolha outro tipo ou ajuste o KML original.`);
    }
  } else if (l.tipo === "LineString" && l.pontos.length < 2) {
    erros.push(`'Rota' exige no mínimo 2 coordenadas — este registro tem ${l.pontos.length}. Escolha outro tipo ou ajuste o KML original.`);
  }

  if (l.tipoOriginal && l.tipo !== l.tipoOriginal) {
    avisos.push(`Tipo alterado manualmente: ${KML_TIPO_LABEL[l.tipoOriginal]} → ${KML_TIPO_LABEL[l.tipo]}.`);
  }
  if (!l.nome.trim()) erros.push("'Nome' não pode ficar vazio.");
  else if (l.nome.length > KML_MAX_NAME) erros.push(`'Nome' excede ${KML_MAX_NAME} caracteres.`);
  if (l.descricao.length > KML_MAX_DESCRIPTION) erros.push(`'Descrição' excede ${KML_MAX_DESCRIPTION} caracteres.`);
  if (!l.categoria.trim()) erros.push("'Cod.categoria' é obrigatório.");
  else if (l.categoria.length > KML_MAX_CATEGORY_CODE) erros.push(`'Cod.categoria' excede ${KML_MAX_CATEGORY_CODE} caracteres.`);
  if (!l.grupo.trim()) erros.push("'Cod.grupo' é obrigatório.");
  else if (l.grupo.length > KML_MAX_GROUP_CODE) erros.push(`'Cod.grupo' excede ${KML_MAX_GROUP_CODE} caracteres.`);
  if (l.tipo === "Point" && !l.tolerancia.trim()) erros.push("'Tolerância' é obrigatória para o tipo Ponto.");
  else if (l.tolerancia.trim() && !/^-?\d+$/.test(l.tolerancia.trim())) erros.push("'Tolerância' deve ser um número inteiro (metros).");
  if (!l.geoCode.trim()) erros.push("'Cod.integração' é obrigatório.");
  else if (l.geoCode.length > KML_MAX_GEO_CODE) erros.push(`'Cod.integração' excede ${KML_MAX_GEO_CODE} caracteres.`);

  l.erros = erros;
  l.avisos = avisos;
}

function conversorEdicaoTotalPaginas() {
  return Math.max(1, Math.ceil(conversorLinhasEdicao.length / Number(conversorEdicaoTamanho.value)));
}

// Monta (ou remonta) uma linha da tabela de edição; mudanças revalidam e redesenham só ela.
function montarLinhaEdicao(l) {
  const tr = document.createElement("tr");
  if (l.erros.length > 0) tr.classList.add("conversor-edicao-linha-erro");

  const atualizar = () => {
    kmlRevalidarLinha(l);
    tr.replaceWith(montarLinhaEdicao(l));
  };
  const tdInput = (campo, classe) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = l[campo];
    if (classe) input.className = classe;
    input.addEventListener("input", () => {
      l[campo] = input.value;
    });
    input.addEventListener("change", atualizar);
    td.appendChild(input);
    return td;
  };

  tr.appendChild(tdInput("nome"));
  tr.appendChild(tdInput("descricao"));

  const tdTipo = document.createElement("td");
  tdTipo.className = "conversor-edicao-col-tipo";
  const select = document.createElement("select");
  KML_TIPO_OPCOES.forEach(({ value, label }) => {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    select.appendChild(opt);
  });
  select.value = l.tipo;
  select.addEventListener("change", () => {
    l.tipo = select.value;
    atualizar();
  });
  tdTipo.appendChild(select);
  tr.appendChild(tdTipo);

  const tdCoords = document.createElement("td");
  tdCoords.className = "conversor-edicao-col-coords";
  tdCoords.textContent = `${l.pontos.length} ${l.pontos.length === 1 ? "ponto" : "pontos"}`;
  tdCoords.title = l.pontos.join(" ");
  tr.appendChild(tdCoords);

  tr.appendChild(tdInput("tolerancia", "conversor-edicao-estreito"));
  tr.appendChild(tdInput("geoCode"));
  tr.appendChild(tdInput("categoria"));
  tr.appendChild(tdInput("grupo"));

  const tdCor = document.createElement("td");
  const grupoCores = document.createElement("div");
  grupoCores.className = "conversor-cor-mini-grupo";
  [{ codigo: null, hex: null }, ...CORES_SSX].forEach(({ codigo, hex }) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "conversor-cor-mini" + (codigo === null ? " conversor-cor-mini-nenhuma" : "");
    if (hex) b.style.background = hex;
    b.textContent = codigo === null ? "1" : String(codigo);
    b.title = codigo === null ? "Padrão (1)" : `Código ${codigo} (${hex})`;
    if (l.cor === codigo) b.classList.add("selecionada");
    b.addEventListener("click", () => {
      l.cor = codigo;
      atualizar();
    });
    grupoCores.appendChild(b);
  });
  tdCor.appendChild(grupoCores);
  tr.appendChild(tdCor);

  const tdStatus = document.createElement("td");
  tdStatus.className = "conversor-edicao-col-status";
  if (l.erros.length > 0) tdStatus.classList.add("status-erro");
  else if (l.avisos.length > 0) tdStatus.classList.add("status-aviso");
  tdStatus.textContent = kmlMensagens(l) || "OK";
  tr.appendChild(tdStatus);
  return tr;
}

function renderEdicaoConversor() {
  conversorEdicaoTitulo.textContent = `Edição manual — ${conversorLinhasEdicao.length} registro(s)`;
  const tamanho = Number(conversorEdicaoTamanho.value);
  conversorEdicaoPagina = Math.min(Math.max(1, conversorEdicaoPagina), conversorEdicaoTotalPaginas());
  const inicio = (conversorEdicaoPagina - 1) * tamanho;
  conversorEdicaoTbody.innerHTML = "";
  conversorLinhasEdicao.slice(inicio, inicio + tamanho).forEach((l) => conversorEdicaoTbody.appendChild(montarLinhaEdicao(l)));

  conversorEdicaoPaginacao.innerHTML = "";
  const total = conversorEdicaoTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = conversorEdicaoPagina === 1;
    anterior.addEventListener("click", () => {
      conversorEdicaoPagina--;
      renderEdicaoConversor();
    });
    const info = document.createElement("span");
    info.textContent = `Página ${conversorEdicaoPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = conversorEdicaoPagina === total;
    proxima.addEventListener("click", () => {
      conversorEdicaoPagina++;
      renderEdicaoConversor();
    });
    [anterior, info, proxima].forEach((n) => conversorEdicaoPaginacao.appendChild(n));
  }
}

function feedbackEdicaoConversor(mensagem, tipo) {
  conversorEdicaoFeedback.textContent = `${tipo === "erro" ? "⚠️" : tipo === "info" ? "↺" : "✔️"} ${mensagem}`;
  conversorEdicaoFeedback.className = `conversor-edicao-feedback conversor-edicao-feedback-${tipo}`;
  clearTimeout(conversorEdicaoTimeout);
  conversorEdicaoTimeout = setTimeout(() => conversorEdicaoFeedback.classList.add("hidden"), 5000);
}

function abrirEdicaoConversor() {
  if (!conversorResultadoAtual) return;
  conversorLinhasEdicao = conversorResultadoAtual.registros.map(kmlParaLinhaEdicao);
  conversorEdicaoPagina = 1;
  conversorEdicaoFeedback.classList.add("hidden");
  renderEdicaoConversor();
  overlayConversorEdicao.classList.remove("hidden");
}

function fecharEdicaoConversor() {
  overlayConversorEdicao.classList.add("hidden");
}

conversorEdicaoTamanho.addEventListener("change", () => {
  conversorEdicaoPagina = 1;
  renderEdicaoConversor();
});
el("conversor-edicao-fechar-x").addEventListener("click", fecharEdicaoConversor);
el("btn-conversor-edicao-fechar").addEventListener("click", fecharEdicaoConversor);
overlayConversorEdicao.addEventListener("click", (e) => {
  if (e.target === overlayConversorEdicao) fecharEdicaoConversor();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !overlayConversorEdicao.classList.contains("hidden")) fecharEdicaoConversor();
});

el("btn-conversor-edicao-aplicar").addEventListener("click", () => {
  conversorResultadoAtual = kmlMontarResultado(conversorLinhasEdicao.map(kmlParaRegistroFinal));
  renderConversorResultado();
  const r = conversorResultadoAtual;
  feedbackEdicaoConversor(
    r.nErro > 0
      ? `Alterações aplicadas — ${r.nOk} pronto(s), ${r.nErro} ainda com erro.`
      : `Alterações aplicadas — ${r.nOk} registro(s) pronto(s) para importar.`,
    r.nErro > 0 ? "erro" : "sucesso"
  );
});

el("btn-conversor-edicao-reverter").addEventListener("click", () => {
  if (!conversorRegistrosOriginais) return;
  conversorResultadoAtual = kmlMontarResultado(conversorRegistrosOriginais);
  renderConversorResultado();
  conversorLinhasEdicao = conversorResultadoAtual.registros.map(kmlParaLinhaEdicao);
  conversorEdicaoPagina = 1;
  renderEdicaoConversor();
  const r = conversorResultadoAtual;
  feedbackEdicaoConversor(
    `Revertido — voltou para o resultado original da conversão (${r.nOk} pronto(s), ${r.nErro} com erro).`,
    "info"
  );
});

// --- CONVERSOR DE CLIENTES -> SSX ---
// Sub-tela "/ferramentas/conversor-clientes": upload -> mapear colunas ->
// ajustar/transformar -> validar -> exportar. Diferente do conversor KML (que
// roda 100% no navegador), aqui o processamento roda no servidor
// (conversor_clientes.py + validador_importacao/) — reaproveita o motor de
// validação em Python como única fonte de verdade das ~30 regras oficiais da
// SSX, em vez de duplicar tudo em JS.
const convcliInputArquivo = el("convcli-input-arquivo");
const convcliArquivoNome = el("convcli-arquivo-nome");
const convcliSecaoMapeamento = el("convcli-secao-mapeamento");
const convcliMapaCampos = el("convcli-mapa-campos");
const convcliMapaResumo = el("convcli-mapa-resumo");
const convcliMapaResumoTexto = el("convcli-mapa-resumo-texto");
const convcliMapaDetalhe = el("convcli-mapa-detalhe");
const btnConvcliMapear = el("btn-convcli-mapear");
const convcliSecaoTrabalho = el("convcli-secao-trabalho");
const convcliResumo = el("convcli-resumo");
const convcliTabelaThead = el("convcli-tabela-thead");
const convcliTabelaTbody = el("convcli-tabela-tbody");
const convcliTabelaElemento = convcliTabelaThead.closest("table");
const convcliTamanhoPagina = el("convcli-tamanho-pagina");
const convcliPaginacao = el("convcli-paginacao");
const convcliTabelaArea = el("convcli-tabela-area");
const CONVCLI_LARGURAS_KEY = "larguraColunas_convcliClientes";

// A área da tabela (ver .convcli-tabela-area no CSS) ocupa a altura visível
// de main.conteudo — não dá pra resolver só com flex/CSS porque os
// ancestrais entre main.conteudo e esta área (.panel, .ferramentas-subtela,
// .convcli-secao) são blocos comuns a outras sub-telas de Ferramentas e não
// podem virar flex de altura esticada só por causa desta. Reage a resize da
// janela E a mudanças no próprio main.conteudo (ex.: sidebar recolhendo não
// muda a altura, mas é barato observar mesmo assim).
function ajustarAlturaConvcliTabelaArea() {
  if (!convcliTabelaArea || !elConteudoPrincipal) return;
  // -24 = o margin-top da área (ver CSS) — sem descontar, margem + altura
  // passariam do espaço disponível e sobrariam 24px de rolagem "fantasma".
  convcliTabelaArea.style.height = `${elConteudoPrincipal.clientHeight - 24}px`;
}
if (elConteudoPrincipal && window.ResizeObserver) {
  new ResizeObserver(ajustarAlturaConvcliTabelaArea).observe(elConteudoPrincipal);
}
window.addEventListener("resize", ajustarAlturaConvcliTabelaArea);

let convcliFileId = null;
let convcliColunasOrigem = [];
let convcliCampos = [];          // definição oficial (chave, rótulo, obrigatório, tipo, tamanho_max)
let convcliCamposMapeados = [];  // subconjunto de convcliCampos que entrou no mapeamento aplicado
let convcliRegistros = [];       // [{indice, original, dados}]
let convcliProblemasPorIndice = {}; // {indice: {erros:[...], avisos:[...]}}, populado por /validar
let convcliDuplicadosPorIndice = {}; // idem, mas populado por /verificar-duplicidade (SSX) — store separado pra um não apagar o outro
let convcliNomeBase = "clientes";
let convcliPagina = 1;
let convcliOrdenacao = null; // { chave: "indice" | <campo.chave>, direcao: 1 | -1 }

// Autenticação na SSX pra "Verificar na SSX": de propósito NÃO reaproveita
// estado.autenticado (sessão global, que sobrevive a F5 via cookie) — aqui a
// confirmação é só pra ESTA planilha carregada nesta aba. Começa falso
// sempre (recarregar a página já zera isso sozinho, só por ser variável de
// JS) e volta a falso ao trocar de arquivo — melhor pedir login de novo
// vezes demais do que arriscar verificar/importar com a sessão errada.
let convcliSsxOk = false;
let convcliSsxLogin = "";
let convcliSsxBase = "";
let convcliSsxClaimsRaw = null;

function convcliAtualizarPillAuth() {
  const pill = el("convcli-status-auth");
  const btnLogout = el("btn-convcli-logout-ssx");
  if (convcliSsxOk) {
    pill.textContent = convcliSsxLogin
      ? `Autenticado na SSX (${convcliSsxLogin}${convcliSsxBase ? " — " + convcliSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = convcliSsxClaimsRaw ? JSON.stringify(convcliSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

function limparConvcli() {
  convcliFileId = null;
  convcliColunasOrigem = [];
  convcliCamposMapeados = [];
  convcliRegistros = [];
  convcliProblemasPorIndice = {};
  convcliDuplicadosPorIndice = {};
  convcliSsxOk = false;
  convcliSsxLogin = "";
  convcliSsxBase = "";
  convcliSsxClaimsRaw = null;
  convcliAtualizarPillAuth();
  convcliNomeBase = "clientes";
  convcliPagina = 1;
  convcliOrdenacao = null;
  convcliInputArquivo.value = "";
  convcliArquivoNome.textContent = "Nenhum arquivo selecionado";
  convcliSecaoMapeamento.classList.add("hidden");
  convcliSecaoTrabalho.classList.add("hidden");
  convcliMapaResumo.classList.add("hidden");
  convcliMapaDetalhe.classList.remove("hidden");
  convcliMapaCampos.innerHTML = "";
  convcliResumo.innerHTML = "";
  convcliTabelaThead.innerHTML = "";
  convcliTabelaTbody.innerHTML = "";
  convcliPaginacao.innerHTML = "";
  btnConvcliMapear.disabled = true;
}
limparConvcli();

function mostrarErroConvcli(msg) {
  convcliResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  convcliResumo.appendChild(p);
}

function mostrarInfoConvcli(msg) {
  convcliResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  convcliResumo.appendChild(p);
}

async function carregarConvcliCampos() {
  if (convcliCampos.length) return convcliCampos;
  const r = await fetch("/api/conversor-clientes/campos");
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar os campos da SSX.");
  convcliCampos = data.campos;
  return convcliCampos;
}

// Mapeamento padrão: posicional, pela ordem oficial do manual da SSX (campo 1
// do manual <- coluna 1 da planilha enviada, campo 2 <- coluna 2, ...) —
// independente do nome que a coluna tem na planilha de origem. Se a planilha
// tiver menos colunas que os 30 campos oficiais, os campos que sobram (sempre
// os últimos da ordem oficial) ficam sem sugestão — a usuária ajusta na mão o
// que precisar.
function renderConvcliMapaCampos() {
  convcliMapaCampos.innerHTML = "";
  convcliCampos.forEach((campo, i) => {
    const linha = document.createElement("div");
    linha.className = "convcli-mapa-linha";

    const nome = document.createElement("span");
    nome.className = "convcli-mapa-nome";
    const marca = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marca;
    nome.title = campo.rotulo + marca; // rótulo pode truncar na coluna estreita — mostra inteiro no hover

    const select = document.createElement("select");
    select.dataset.campo = campo.chave;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "— não mapear —";
    select.appendChild(optVazio);
    convcliColunasOrigem.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (convcliColunasOrigem[i] !== undefined) select.value = convcliColunasOrigem[i];

    linha.appendChild(nome);
    linha.appendChild(select);
    convcliMapaCampos.appendChild(linha);
  });
}

el("btn-convcli-mapear-limpar").addEventListener("click", () => {
  convcliMapaCampos.querySelectorAll("select").forEach((sel) => { sel.value = ""; });
});

// Mesma regra posicional do preenchimento inicial (coluna 1 -> campo 1, ...) —
// pra voltar pro automático depois de limpar ou mexer manualmente.
el("btn-convcli-mapear-auto").addEventListener("click", () => {
  convcliMapaCampos.querySelectorAll("select").forEach((sel, i) => {
    sel.value = convcliColunasOrigem[i] !== undefined ? convcliColunasOrigem[i] : "";
  });
});

el("btn-convcli-mapa-editar").addEventListener("click", () => {
  convcliMapaResumo.classList.add("hidden");
  convcliMapaDetalhe.classList.remove("hidden");
});

convcliInputArquivo.addEventListener("change", async () => {
  const file = convcliInputArquivo.files[0];
  if (!file) return;
  convcliArquivoNome.textContent = "Enviando...";
  convcliSecaoTrabalho.classList.add("hidden");
  convcliSecaoMapeamento.classList.add("hidden");
  // Trocou de planilha — some com a confirmação de SSX anterior, nem que seja
  // o mesmo arquivo reenviado: melhor pedir login de novo do que arriscar
  // verificar/importar com a sessão errada (ver convcliSsxOk acima).
  convcliSsxOk = false;
  convcliDuplicadosPorIndice = {};
  convcliAtualizarPillAuth();
  convcliTemplatesResultado = null;
  try {
    await carregarConvcliCampos();
    const formData = new FormData();
    formData.append("arquivo", file);
    const r = await fetch("/api/conversor-clientes/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      convcliArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroConvcli(data.error || "Falha ao enviar arquivo.");
    }
    convcliFileId = data.file_id;
    convcliColunasOrigem = data.colunas;
    convcliNomeBase = file.name.replace(/\.(xlsx|xls|csv)$/i, "");
    convcliArquivoNome.textContent = `${file.name} (${data.total_linhas} linha(s))`;
    renderConvcliMapaCampos();
    convcliSecaoMapeamento.classList.remove("hidden");
    btnConvcliMapear.disabled = false;
  } catch (err) {
    convcliArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroConvcli(err.message || String(err));
  }
});

btnConvcliMapear.addEventListener("click", async () => {
  const mapping = {};
  convcliMapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErroConvcli("Mapeie ao menos uma coluna antes de continuar.");
  }
  btnConvcliMapear.disabled = true;
  btnConvcliMapear.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/conversor-clientes/mapear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId, mapping }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcli(data.error || "Falha ao aplicar o mapeamento.");
    convcliRegistros = data.registros;
    convcliCamposMapeados = convcliCampos.filter((c) => mapping[c.chave]);
    convcliProblemasPorIndice = {};
    convcliDuplicadosPorIndice = {};
    convcliPagina = 1;
    convcliOrdenacao = null;
    convcliSecaoTrabalho.classList.remove("hidden");
    ajustarAlturaConvcliTabelaArea();
    renderConvcliTabelaCabecalho();
    renderConvcliTabela();
    // Validação local (motor oficial + duplicidade dentro da planilha) já
    // roda sozinha aqui — só "Verificar na SSX" continua precisando de
    // clique manual (depende de login/rede, não dá pra disparar sozinho).
    await rodarValidacaoConvcli();

    // Recolhe o mapeamento depois de aplicado — a grade de 30 campos some e
    // sobra só um resumo + "Editar mapeamento", liberando a tela pra tabela
    // (senão a barra de rolagem horizontal ficava lá embaixo, fora da vista).
    const n = convcliCamposMapeados.length;
    convcliMapaResumoTexto.textContent = `${n} campo${n === 1 ? "" : "s"} mapeado${n === 1 ? "" : "s"}.`;
    convcliMapaDetalhe.classList.add("hidden");
    convcliMapaResumo.classList.remove("hidden");
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
  } finally {
    btnConvcliMapear.disabled = false;
    btnConvcliMapear.textContent = "Aplicar mapeamento";
  }
});

// Ordenação por coluna: clique alterna crescente ("menor pro maior"/A-Z) e
// decrescente, mesmo padrão visual (th-ordenavel/seta-ordenacao) das outras
// tabelas do app (ver valorOrdenavel/ordenarLinhas, linha ~116).
function convcliValorColuna(registro, chave) {
  return chave === "indice" ? registro.indice : registro.dados[chave];
}

function ordenarConvcliRegistros(registros) {
  if (!convcliOrdenacao) return registros;
  const { chave, direcao } = convcliOrdenacao;
  return registros.slice().sort((a, b) => {
    const va = valorOrdenavel(convcliValorColuna(a, chave));
    const vb = valorOrdenavel(convcliValorColuna(b, chave));
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

function renderConvcliTabelaCabecalho() {
  convcliTabelaThead.innerHTML = "";
  const tr = document.createElement("tr");

  const criarThOrdenavel = (texto, chave, larguraPadrao) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${larguraPadrao}px`; // ponto de partida; tornarColunasRedimensionaveis troca pela largura salva, se tiver
    th.textContent = texto;
    if (convcliOrdenacao && convcliOrdenacao.chave === chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = convcliOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = convcliOrdenacao && convcliOrdenacao.chave === chave ? -convcliOrdenacao.direcao : 1;
      convcliOrdenacao = { chave, direcao };
      convcliPagina = 1;
      renderConvcliTabelaCabecalho();
      renderConvcliTabela();
    });
    return th;
  };

  tr.appendChild(criarThOrdenavel("#", "indice", 60));
  convcliCamposMapeados.forEach((campo) => tr.appendChild(criarThOrdenavel(campo.rotulo, campo.chave, 180)));

  // Coluna de ações (excluir linha) — sem ordenação, só o botão.
  const thAcoes = document.createElement("th");
  thAcoes.style.width = "46px";
  thAcoes.textContent = "";
  tr.appendChild(thAcoes);

  convcliTabelaThead.appendChild(tr);
}

function convcliTotalPaginas() {
  return Math.max(1, Math.ceil(convcliRegistros.length / Number(convcliTamanhoPagina.value)));
}

// Mescla a validação local (/validar) com a duplicidade da SSX
// (/verificar-duplicidade) — stores separados (um não apaga o outro ao
// rodar de novo), combinados só na hora de exibir.
function convcliProblemaCombinado(indice) {
  const a = convcliProblemasPorIndice[indice];
  const b = convcliDuplicadosPorIndice[indice];
  if (!a && !b) return null;
  return {
    erros: [...(a ? a.erros : []), ...(b ? b.erros : [])],
    avisos: [...(a ? a.avisos : []), ...(b ? b.avisos : [])],
  };
}

function montarLinhaConvcli(registro) {
  const tr = document.createElement("tr");
  tr.dataset.indice = registro.indice; // usado por irParaPrimeiroErroConvcli pra achar a linha depois de re-renderizar
  const problema = convcliProblemaCombinado(registro.indice);

  const tdIndice = document.createElement("td");
  let icone = "";
  if (problema && problema.erros.length > 0) {
    icone = "🔴 ";
    tr.classList.add("conversor-edicao-linha-erro");
  } else if (problema && problema.avisos.length > 0) {
    icone = "⚠️ ";
  } else if (problema) {
    icone = "✓ ";
  }
  tdIndice.textContent = icone + registro.indice;
  if (problema) {
    const msgs = [...problema.erros.map((e) => `⛔ ${e.mensagem}`), ...problema.avisos.map((a) => `⚠️ ${a.mensagem}`)];
    tr.title = msgs.join("\n");
  }
  tr.appendChild(tdIndice);

  // Duplicata marca o PRÓPRIO campo, não só o ícone da linha — mais fácil de
  // ver qual valor exato está repetido. Duas cores conforme a gravidade:
  // "duplicado_ssx" (vermelho) = já existe um cliente ATIVO na SSX com esse
  // valor; "duplicado_planilha" (amarelo) = só se repete dentro da própria
  // planilha sendo importada agora (pode ser coincidência). Mapeia por
  // rótulo do campo porque é assim que vem em "campo" nos avisos (ver
  // verificar_duplicidade_ssx/verificar_duplicidade_interna em
  // conversor_clientes.py — mesmo rótulo de CampoSpec.rotulo). Processa SSX
  // por último de propósito: se os dois baterem no mesmo campo, o vermelho
  // (mais grave) prevalece sobre o amarelo.
  const duplicadosPorCampo = {};
  if (problema) {
    const todos = [...problema.erros, ...problema.avisos];
    todos.filter((p) => p.categoria === "duplicado_planilha").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
    todos.filter((p) => p.categoria === "duplicado_ssx").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
  }

  convcliCamposMapeados.forEach((campo) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = registro.dados[campo.chave] || "";
    const duplicado = duplicadosPorCampo[campo.rotulo];
    if (duplicado) {
      input.classList.add(duplicado.categoria === "duplicado_ssx" ? "convcli-campo-duplicado" : "convcli-campo-duplicado-planilha");
      input.title = duplicado.mensagem;
    }
    input.addEventListener("change", async () => {
      registro.dados[campo.chave] = input.value;
      try {
        const r = await fetch("/api/conversor-clientes/editar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file_id: convcliFileId, indice: registro.indice, campo: campo.chave, valor: input.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErroConvcli(data.error || "Falha ao salvar a edição.");
        // Validação local (duplicidade dentro da planilha incluída) roda de
        // novo sozinha a cada edição — "em tempo real", sem precisar clicar
        // em "Validar planilha". Só "Verificar na SSX" continua manual.
        await rodarValidacaoConvcli();
      } catch (err) {
        mostrarErroConvcli(err.message || String(err));
      }
    });
    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "convcli-td-acoes";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-secondary convcli-btn-excluir-linha";
  btnExcluir.textContent = "🗑️";
  btnExcluir.title = "Excluir esta linha";
  btnExcluir.addEventListener("click", () => excluirLinhaConvcli(registro.indice));
  tdAcoes.appendChild(btnExcluir);
  tr.appendChild(tdAcoes);

  return tr;
}

function renderConvcliTabela() {
  const tamanho = Number(convcliTamanhoPagina.value);
  const registrosOrdenados = ordenarConvcliRegistros(convcliRegistros);
  convcliPagina = Math.min(Math.max(1, convcliPagina), convcliTotalPaginas());
  const inicio = (convcliPagina - 1) * tamanho;
  convcliTabelaTbody.innerHTML = "";
  registrosOrdenados.slice(inicio, inicio + tamanho).forEach((r) => convcliTabelaTbody.appendChild(montarLinhaConvcli(r)));
  // Larguras de coluna arrastáveis, igual Excel — tbody é recriado a cada
  // página/transformação/validação, por isso chama de novo a cada vez aqui
  // (a função é idempotente: não duplica alça, só reaplica largura salva).
  tornarColunasRedimensionaveis(convcliTabelaElemento, CONVCLI_LARGURAS_KEY);

  convcliPaginacao.innerHTML = "";
  const total = convcliTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = convcliPagina === 1;
    anterior.addEventListener("click", () => { convcliPagina--; renderConvcliTabela(); });
    const info = document.createElement("span");
    info.textContent = `Página ${convcliPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = convcliPagina === total;
    proxima.addEventListener("click", () => { convcliPagina++; renderConvcliTabela(); });
    [anterior, info, proxima].forEach((n) => convcliPaginacao.appendChild(n));
  }
}
convcliTamanhoPagina.addEventListener("change", () => { convcliPagina = 1; renderConvcliTabela(); });

// --- EXCLUIR / ADICIONAR LINHA ---
async function excluirLinhaConvcli(indice) {
  if (!convcliFileId) return;
  if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
  try {
    const r = await fetch("/api/conversor-clientes/excluir-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId, indice }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcli(data.error || "Falha ao excluir a linha.");
    convcliRegistros = convcliRegistros.filter((r2) => r2.indice !== indice);
    delete convcliDuplicadosPorIndice[indice];
    // Revalida tudo (não só tira a linha excluída do dict): excluir pode
    // "limpar" uma duplicata que só existia por causa dela — ex. se a linha
    // excluída era a 1ª ocorrência de um nome repetido, a que restou deixa
    // de ser duplicata depois que ela sai.
    await rodarValidacaoConvcli();
    mostrarInfoConvcli(`Linha ${indice} excluída.`);
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
  }
}

el("btn-convcli-adicionar-linha").addEventListener("click", async () => {
  if (!convcliFileId) return;
  try {
    const r = await fetch("/api/conversor-clientes/adicionar-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcli(data.error || "Falha ao adicionar a linha.");
    convcliRegistros.push(data.registro);
    // Sem ordenação ativa a linha nova sempre cai no fim — com ordenação
    // ativa, a posição dela ia depender dos valores (todos vazios) de um
    // jeito pouco previsível; mais simples voltar pra ordem natural aqui.
    convcliOrdenacao = null;
    renderConvcliTabelaCabecalho();
    convcliPagina = convcliTotalPaginas(); // pula pra última página, onde a linha nova vai aparecer
    // Já valida — linha nova costuma faltar campo obrigatório (ex.: nome,
    // código de integração), fica visível de cara sem precisar editar nada
    // primeiro pra só então descobrir.
    await rodarValidacaoConvcli();
    mostrarInfoConvcli(`Linha ${data.registro.indice} adicionada — preencha os campos.`);
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
  }
});

el("btn-convcli-limpar-vazias").addEventListener("click", async () => {
  if (!convcliFileId) return;
  try {
    const r = await fetch("/api/conversor-clientes/limpar-vazias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcli(data.error || "Falha ao limpar as linhas vazias.");
    convcliRegistros = convcliRegistros.filter((reg) => Object.values(reg.dados).some((v) => (v || "").trim()));
    convcliPagina = 1;
    await rodarValidacaoConvcli();
    mostrarInfoConvcli(data.removidos ? `${data.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
  }
});

// Transformações em massa (seção 6 do pedido): roda no servidor sobre TODAS as
// linhas mapeadas (seleção de linhas específicas fica pra uma próxima etapa) e
// devolve só os registros que mudaram, pra não precisar redesenhar tudo.
// `montarMensagem`, se passado, recebe a resposta inteira do servidor e monta
// a mensagem de resumo — sem ele, usa a mensagem genérica de sempre.
async function rodarTransformacaoConvcli(acao, params, montarMensagem) {
  if (!convcliFileId) return;
  try {
    const r = await fetch("/api/conversor-clientes/transformar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId, acao, params: params || {} }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcli(data.error || "Falha ao aplicar a transformação.");
    const porIndice = new Map(data.registros.map((r2) => [r2.indice, r2]));
    convcliRegistros = convcliRegistros.map((r2) => porIndice.get(r2.indice) || r2);
    // Validação local roda de novo sozinha (duplicidade dentro da planilha
    // incluída) — a transformação pode ter mudado Nome/CPF/Login/etc. Já
    // redesenha a tabela sozinha, não precisa chamar renderConvcliTabela()
    // de novo aqui. Só "Verificar na SSX" continua manual.
    await rodarValidacaoConvcli();
    mostrarInfoConvcli(montarMensagem ? montarMensagem(data) : `${data.total_alterados} registro(s) alterado(s).`);
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
  }
}

el("btn-convcli-limpar-docs").addEventListener("click", () => rodarTransformacaoConvcli("limpar_documentos"));
el("btn-convcli-gerar-emails").addEventListener("click", () => {
  const dominio = el("convcli-dominio-email").value.trim();
  if (!dominio) return mostrarErroConvcli("Informe o domínio pra gerar os logins ausentes.");
  rodarTransformacaoConvcli("gerar_emails", { dominio });
});
el("btn-convcli-preencher-senhas").addEventListener("click", () => {
  const senha = el("convcli-senha-padrao").value.trim();
  if (!senha) return mostrarErroConvcli("Informe a senha a ser preenchida.");
  const sobrescrever = el("convcli-senha-sobrescrever").checked;
  rodarTransformacaoConvcli("preencher_senhas", { senha, sobrescrever });
});
el("btn-convcli-ajustar-tipo-pessoa").addEventListener("click", () => {
  rodarTransformacaoConvcli("ajustar_tipo_pessoa", {}, (data) =>
    `${data.pessoas_fisicas} pessoa(s) física(s), ${data.pessoas_juridicas} pessoa(s) jurídica(s) identificada(s)`
    + (data.indefinidos ? ` e ${data.indefinidos} linha(s) sem CPF/CNPJ reconhecível (correção manual).` : "."));
});
el("btn-convcli-separar-endereco").addEventListener("click", () => {
  rodarTransformacaoConvcli("separar_endereco", {}, (data) =>
    `${data.enderecos_separados} endereço(s) separado(s)`
    + (data.enderecos_ignorados ? ` e ${data.enderecos_ignorados} linha(s) sem endereço combinado reconhecível (já estava só a rua, ou vazio).` : "."));
});
el("btn-convcli-ajustar-telefones").addEventListener("click", () => {
  const dddPadrao = el("convcli-ddd-padrao").value.trim() || "55";
  rodarTransformacaoConvcli("ajustar_telefones", { ddd_padrao: dddPadrao }, (data) =>
    `${data.telefones_ajustados} telefone(s) ajustado(s)`
    + (data.telefones_nao_reconhecidos ? ` e ${data.telefones_nao_reconhecidos} número(s) com quantidade de dígitos não reconhecida (correção manual).` : "."));
});
el("btn-convcli-repetir-nome-usuario").addEventListener("click", () => {
  rodarTransformacaoConvcli("repetir_nome_usuario", {}, (data) => `${data.repetidos} nome(s) repetido(s) em Nome do usuário.`);
});
el("btn-convcli-repetir-codigo-pessoa").addEventListener("click", () => {
  rodarTransformacaoConvcli("repetir_codigo_integracao_pessoa", {}, (data) => `${data.repetidos} código(s) repetido(s) em Código integração pessoa.`);
});
el("btn-convcli-preencher-template").addEventListener("click", () => {
  const valor = el("convcli-template-cliente-valor").value.trim();
  if (!valor) return mostrarErroConvcli("Informe o template do cliente a ser preenchido.");
  rodarTransformacaoConvcli("preencher_template_cliente", { valor }, (data) => `${data.preenchidos} linha(s) preenchida(s) com o template "${valor}".`);
});
el("btn-convcli-preencher-perfil").addEventListener("click", () => {
  const valor = el("convcli-perfil-acesso-valor").value.trim();
  if (!valor) return mostrarErroConvcli("Informe o perfil de acesso a ser preenchido.");
  rodarTransformacaoConvcli("preencher_perfil_acesso", { valor }, (data) => `${data.preenchidos} linha(s) preenchida(s) com o perfil "${valor}".`);
});

function renderConvcliResumo(data) {
  convcliResumo.innerHTML = "";
  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.n_ok, label: "Válidos" },
    { valor: data.n_erro, label: "Com erro", clicavel: data.n_erro > 0 },
  ].forEach(({ valor, label, clicavel }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    if (clicavel) {
      tile.classList.add("stat-tile-clicavel");
      tile.title = "Ir para o primeiro registro com erro";
      tile.addEventListener("click", irParaPrimeiroErroConvcli);
    }
    tiles.appendChild(tile);
  });
  convcliResumo.appendChild(tiles);
  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${data.n_ok} de ${data.total} registro(s) válidos para importar.`;
  convcliResumo.appendChild(legenda);
}

// Pula pro primeiro registro com ERRO (não aviso), na mesma ordem em que a
// tabela está exibida agora (respeita ordenação por coluna, se tiver uma
// ativa) — troca de página se precisar e rola/realça a linha, pra não
// obrigar a usuária a caçar manualmente entre centenas de linhas.
function irParaPrimeiroErroConvcli() {
  const ordenados = ordenarConvcliRegistros(convcliRegistros);
  const posicao = ordenados.findIndex((r) => {
    const p = convcliProblemaCombinado(r.indice);
    return p && p.erros.length > 0;
  });
  if (posicao === -1) return;

  const tamanho = Number(convcliTamanhoPagina.value);
  convcliPagina = Math.floor(posicao / tamanho) + 1;
  renderConvcliTabela();

  const indice = ordenados[posicao].indice;
  const tr = convcliTabelaTbody.querySelector(`tr[data-indice="${indice}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: "smooth", block: "center" });
  tr.classList.add("convcli-linha-destacada");
  setTimeout(() => tr.classList.remove("convcli-linha-destacada"), 2200);
}

async function rodarValidacaoConvcli() {
  if (!convcliFileId) return null;
  try {
    const r = await fetch("/api/conversor-clientes/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      mostrarErroConvcli(data.error || "Falha ao validar.");
      return null;
    }
    convcliProblemasPorIndice = {};
    data.problemas.forEach((p) => { convcliProblemasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvcliResumo(data);
    renderConvcliTabela();
    return data;
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
    return null;
  }
}
el("btn-convcli-validar").addEventListener("click", () => rodarValidacaoConvcli());

// --- VERIFICAR DUPLICIDADE NA SSX (opcional — exige login na API da SSX) ---
// O /api/login chamado aqui é o mesmo da Área de Importação e Consulta (POST
// /Login da SSX, token guardado na sessão Flask) — então dá pra reaproveitar
// os logins salvos e o próprio backend não muda nada. Mas a CONFIRMAÇÃO de
// "pode verificar/importar" (convcliSsxOk, acima) é local a esta tela e esta
// planilha: não confia num token de sessão que ainda esteja válido de uma
// aba/recarregamento anterior — sempre exige passar pelo modal de login de
// novo depois de F5 ou de trocar de arquivo, de propósito (ver convcliSsxOk).
// Como é opcional e não faz parte do fluxo normal (CSV), esse login só
// aparece quando a usuária de fato pede pra verificar, num modal próprio —
// não tem campo de login fixo na tela.
const overlayConvcliLogin = el("overlay-convcli-login");
const selectConvcliCredencial = el("convcli-select-credencial");

function renderSelectConvcliCredenciais() {
  selectConvcliCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectConvcliCredencial.appendChild(opt);
  });
}

selectConvcliCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectConvcliCredencial.value);
  if (!cred) return;
  el("convcli-login").value = cred.login;
  el("convcli-senha").value = cred.senha;
  selectConvcliCredencial.value = "";
});

// Esse login é compartilhado por dois gatilhos ("Verificar na SSX" e
// "Importar via API") que precisam continuar em lugares diferentes depois de
// logar — null = padrão (verificar duplicidade); setado antes de abrir o
// overlay quando quem chamou precisa seguir pra outro lugar.
let convcliLoginAoEntrar = null;

el("convcli-login-fechar").addEventListener("click", () => {
  convcliLoginAoEntrar = null;
  overlayConvcliLogin.classList.add("hidden");
});

el("form-convcli-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("convcli-login").value.trim();
  const senha = el("convcli-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-convcli-autenticar");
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
      mostrarErroConvcli(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    convcliSsxOk = true;
    convcliSsxLogin = login;
    convcliSsxBase = extrairNomeBaseDeClaims(data.claims);
    convcliSsxClaimsRaw = data.claims || null;
    convcliAtualizarPillAuth();
    overlayConvcliLogin.classList.add("hidden");
    el("convcli-senha").value = "";
    const aoEntrar = convcliLoginAoEntrar;
    convcliLoginAoEntrar = null;
    if (aoEntrar) return await aoEntrar();
    await rodarVerificacaoDuplicidadeConvcli();
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-convcli-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  convcliSsxOk = false;
  convcliSsxLogin = "";
  convcliSsxBase = "";
  convcliSsxClaimsRaw = null;
  convcliAtualizarPillAuth();
  // Some com o resultado de "Verificar na SSX" (destaque vermelho) junto —
  // ele veio de uma sessão que acabou de ser encerrada, não faz sentido
  // continuar mostrando como se ainda valesse.
  convcliDuplicadosPorIndice = {};
  renderConvcliTabela();
  mostrarInfoConvcli("Sessão da SSX encerrada.");
});

async function rodarVerificacaoDuplicidadeConvcli() {
  if (!convcliFileId) return null;
  const btn = el("btn-convcli-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-clientes/verificar-duplicidade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convcliSsxOk = false;
        convcliAtualizarPillAuth();
        renderSelectConvcliCredenciais();
        overlayConvcliLogin.classList.remove("hidden");
        return null;
      }
      mostrarErroConvcli(data.error || "Falha ao verificar duplicidade na SSX.");
      return null;
    }
    convcliDuplicadosPorIndice = {};
    data.problemas.forEach((p) => { convcliDuplicadosPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvcliTabela();
    mostrarInfoConvcli(
      data.total_duplicados
        ? `${data.total_duplicados} de ${data.total_verificados} registro(s) com possível duplicata na SSX (só clientes ativos são comparados).`
        : `Nenhuma duplicata encontrada entre os ${data.total_verificados} registro(s) verificados (só clientes ativos são comparados).`
    );
    return data;
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar na SSX";
  }
}

el("btn-convcli-verificar-ssx").addEventListener("click", () => {
  if (!convcliFileId) return;
  if (!convcliSsxOk) {
    convcliLoginAoEntrar = null;
    renderSelectConvcliCredenciais();
    overlayConvcliLogin.classList.remove("hidden");
    return;
  }
  rodarVerificacaoDuplicidadeConvcli();
});

// Botão "Templates": lista o Template de cliente, a Unidade organizacional e
// o Perfil de acesso usados na planilha inteira — aparece SEMPRE, direto de
// convcliRegistros (já em memória), sem exigir login. Mesma ideia do botão
// equivalente do Conversor de Veículos (ver abrirModalConvveiTemplates
// acima) — a cor vermelha (⚠ "falta cadastrar") só aparece depois de
// "Verificar cadastro na SSX", que aí sim pede autenticação.
const overlayConvcliTemplates = el("overlay-convcli-templates");
const convcliTemplatesListaTemplates = el("convcli-templates-lista-templates");
const convcliTemplatesListaUos = el("convcli-templates-lista-uos");
const convcliTemplatesListaPerfis = el("convcli-templates-lista-perfis");
const convcliTemplatesLegenda = el("convcli-templates-legenda");
// null = ainda não verificado na SSX nesta planilha; senão
// {templates:[{valor,cadastrado}], uos:[...], perfis:[...]} vindo de
// /listar-templates-perfis — reseta ao trocar de arquivo.
let convcliTemplatesResultado = null;

function convcliValoresDistintos(campo) {
  const vistos = new Set();
  convcliRegistros.forEach((r) => {
    const valor = (r.dados[campo] || "").trim();
    if (valor) vistos.add(valor);
  });
  return Array.from(vistos).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function renderConvcliTemplatesLista(container, itens) {
  container.innerHTML = "";
  itens.forEach(({ valor, cadastrado }) => {
    const li = document.createElement("li");
    if (cadastrado === false) {
      li.classList.add("convvei-templates-faltando");
      li.textContent = `⚠ ${valor}`;
      li.title = "Falta cadastrar na SSX";
    } else if (cadastrado === true) {
      li.textContent = `✓ ${valor}`;
      li.title = "Já cadastrado na SSX";
    } else {
      li.textContent = valor;
    }
    container.appendChild(li);
  });
}

function renderConvcliTemplatesModal() {
  if (convcliTemplatesResultado) {
    renderConvcliTemplatesLista(convcliTemplatesListaTemplates, convcliTemplatesResultado.templates);
    renderConvcliTemplatesLista(convcliTemplatesListaUos, convcliTemplatesResultado.uos);
    renderConvcliTemplatesLista(convcliTemplatesListaPerfis, convcliTemplatesResultado.perfis);
    convcliTemplatesLegenda.textContent = "⚠ em vermelho = falta cadastrar na SSX; ✓ = já cadastrado.";
  } else {
    const templates = convcliValoresDistintos("template_cliente").map((valor) => ({ valor }));
    const uos = convcliValoresDistintos("unidade_organizacional").map((valor) => ({ valor }));
    const perfis = convcliValoresDistintos("perfil_acesso").map((valor) => ({ valor }));
    renderConvcliTemplatesLista(convcliTemplatesListaTemplates, templates);
    renderConvcliTemplatesLista(convcliTemplatesListaUos, uos);
    renderConvcliTemplatesLista(convcliTemplatesListaPerfis, perfis);
    convcliTemplatesLegenda.textContent = 'Valores usados na planilha — clique em "Verificar cadastro na SSX" pra ver o que já está cadastrado.';
  }
}

async function verificarConvcliTemplatesNaSsx() {
  if (!convcliFileId) return;
  const btn = el("btn-convcli-templates-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-clientes/listar-templates-perfis", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcliFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convcliSsxOk = false;
        convcliAtualizarPillAuth();
        convcliLoginAoEntrar = verificarConvcliTemplatesNaSsx;
        renderSelectConvcliCredenciais();
        overlayConvcliLogin.classList.remove("hidden");
        return;
      }
      mostrarErroConvcli(data.error || "Falha ao consultar templates/UO/perfis na SSX.");
      return;
    }
    convcliTemplatesResultado = { templates: data.templates, uos: data.uos, perfis: data.perfis };
    renderConvcliTemplatesModal();
  } catch (err) {
    mostrarErroConvcli(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar cadastro na SSX";
  }
}

el("btn-convcli-templates").addEventListener("click", () => {
  if (!convcliFileId) {
    return mostrarErroConvcli("Carregue e mapeie uma planilha no Conversor de Clientes antes.");
  }
  renderConvcliTemplatesModal();
  overlayConvcliTemplates.classList.remove("hidden");
});

el("btn-convcli-templates-verificar-ssx").addEventListener("click", () => {
  if (!convcliSsxOk) {
    convcliLoginAoEntrar = verificarConvcliTemplatesNaSsx;
    renderSelectConvcliCredenciais();
    overlayConvcliLogin.classList.remove("hidden");
    return;
  }
  verificarConvcliTemplatesNaSsx();
});

el("convcli-templates-fechar").addEventListener("click", () => {
  overlayConvcliTemplates.classList.add("hidden");
});

function baixarConvcliArquivo(modo) {
  const a = document.createElement("a");
  a.href = `/api/conversor-clientes/exportar/${convcliFileId}/${modo}`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// Pop-up "tem cliente com erro" — mesmo padrão visual/fluxo do pop-up equivalente
// do conversor KML (.modal-aviso-erro em style.css), com os textos certos pro
// contexto de clientes.
const overlayConvcliBaixarErro = el("overlay-convcli-baixar-erro");
const textoConvcliBaixarErro = el("convcli-baixar-erro-texto");
let resolverConvcliBaixarErro = null;
function fecharConvcliBaixarErro(escolha) {
  overlayConvcliBaixarErro.classList.add("hidden");
  const resolve = resolverConvcliBaixarErro;
  resolverConvcliBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConvcliBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "cliente não passou" : "clientes não passaram";
  textoConvcliBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;
  overlayConvcliBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConvcliBaixarErro = resolve; });
}
el("convcli-baixar-erro-fechar").addEventListener("click", () => fecharConvcliBaixarErro("cancelar"));
el("btn-convcli-baixar-erro-cancelar").addEventListener("click", () => fecharConvcliBaixarErro("cancelar"));
el("btn-convcli-baixar-com-erros").addEventListener("click", () => fecharConvcliBaixarErro("com-erros"));
el("btn-convcli-baixar-sem-erros").addEventListener("click", () => fecharConvcliBaixarErro("sem-erros"));

el("btn-convcli-baixar").addEventListener("click", async () => {
  if (!convcliFileId) return;
  const resultado = await rodarValidacaoConvcli();
  if (!resultado) return;
  if (resultado.n_erro > 0) {
    const escolha = await confirmarConvcliBaixarErro(resultado.n_erro);
    if (escolha === "cancelar") return;
    baixarConvcliArquivo(escolha === "com-erros" ? "todos" : "validos");
  } else {
    baixarConvcliArquivo("todos");
  }
});

// Alternativa ao "Baixar arquivo para importação": abre o mesmo modal de
// importação genérico (upload -> mapear colunas -> progresso) usado em Área
// de Importação e Consulta, já pronto pro tipo "cliente" — não reaproveita o
// arquivo/mapeamento já carregados aqui (planilha de origem e layout costumam
// ser diferentes do CSV da SSX), é um fluxo de importação à parte.
el("btn-convcli-importar-api").addEventListener("click", () => {
  if (!convcliFileId) {
    return mostrarErroConvcli("Carregue e mapeie uma planilha no Conversor de Clientes antes.");
  }
  // Mesma sessão avulsa de "Verificar na SSX" (/api/login grava o mesmo
  // session["token"] dos dois) — não existe uma autenticação "global"
  // separada; se ainda não logou aqui nesta aba, abre o mesmo login, igual
  // o botão "Verificar na SSX" faz.
  if (!convcliSsxOk) {
    convcliLoginAoEntrar = abrirModalImportDeConvcli;
    renderSelectConvcliCredenciais();
    overlayConvcliLogin.classList.remove("hidden");
    return;
  }
  abrirModalImportDeConvcli();
});

// --- CONVERSOR DE VEÍCULOS -> SSX ---
// Sub-tela "/ferramentas/conversor-veiculos": mesmo fluxo e mesmo molde da
// seção "CONVERSOR DE CLIENTES -> SSX" acima (upload -> mapear colunas ->
// ajustar/transformar -> validar -> exportar), rodando no servidor
// (conversor_veiculos.py + validador_importacao/) — só as transformações em
// massa mudam (campos de veículo/rastreador/chip em vez de pessoa/endereço).
const convveiInputArquivo = el("convvei-input-arquivo");
const convveiArquivoNome = el("convvei-arquivo-nome");
const convveiSecaoMapeamento = el("convvei-secao-mapeamento");
const convveiMapaCampos = el("convvei-mapa-campos");
const convveiMapaResumo = el("convvei-mapa-resumo");
const convveiMapaResumoTexto = el("convvei-mapa-resumo-texto");
const convveiMapaDetalhe = el("convvei-mapa-detalhe");
const btnConvveiMapear = el("btn-convvei-mapear");
const convveiSecaoTrabalho = el("convvei-secao-trabalho");
const convveiResumo = el("convvei-resumo");
const convveiTabelaThead = el("convvei-tabela-thead");
const convveiTabelaTbody = el("convvei-tabela-tbody");
const convveiTabelaElemento = convveiTabelaThead.closest("table");
const convveiTamanhoPagina = el("convvei-tamanho-pagina");
const convveiPaginacao = el("convvei-paginacao");
const convveiTabelaArea = el("convvei-tabela-area");
const CONVVEI_LARGURAS_KEY = "larguraColunas_convveiVeiculos";

// Mesmo ajuste de altura do Conversor de Clientes (ver ajustarAlturaConvcliTabelaArea
// acima) — reaproveita o mesmo elConteudoPrincipal/ResizeObserver já criados lá.
function ajustarAlturaConvveiTabelaArea() {
  if (!convveiTabelaArea || !elConteudoPrincipal) return;
  convveiTabelaArea.style.height = `${elConteudoPrincipal.clientHeight - 24}px`;
}
if (elConteudoPrincipal && window.ResizeObserver) {
  new ResizeObserver(ajustarAlturaConvveiTabelaArea).observe(elConteudoPrincipal);
}
window.addEventListener("resize", ajustarAlturaConvveiTabelaArea);

let convveiFileId = null;
let convveiColunasOrigem = [];
let convveiCampos = [];          // definição oficial (chave, rótulo, obrigatório, tipo, tamanho_max)
let convveiCamposMapeados = [];  // subconjunto de convveiCampos que entrou no mapeamento aplicado
let convveiRegistros = [];       // [{indice, original, dados}]
let convveiProblemasPorIndice = {}; // {indice: {erros:[...], avisos:[...]}}, populado por /validar
let convveiDuplicadosPorIndice = {}; // idem, mas populado por /verificar-duplicidade (SSX) — store separado pra um não apagar o outro
let convveiNomeBase = "veiculos";
let convveiPagina = 1;
let convveiOrdenacao = null; // { chave: "indice" | "problema" | <campo.chave>, direcao: 1 | -1 }

// Autenticação na SSX pra "Verificar na SSX" — flag PRÓPRIA desta tela (nunca
// estado.autenticado, de outra tela — ver gotcha nº1 do Conversor de Clientes).
// Começa falsa sempre e volta a falsa ao trocar de arquivo.
let convveiSsxOk = false;
let convveiSsxLogin = "";
let convveiSsxBase = "";
let convveiSsxClaimsRaw = null;

function convveiAtualizarPillAuth() {
  const pill = el("convvei-status-auth");
  const btnLogout = el("btn-convvei-logout-ssx");
  if (convveiSsxOk) {
    pill.textContent = convveiSsxLogin
      ? `Autenticado na SSX (${convveiSsxLogin}${convveiSsxBase ? " — " + convveiSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = convveiSsxClaimsRaw ? JSON.stringify(convveiSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

function limparConvvei() {
  convveiFileId = null;
  convveiColunasOrigem = [];
  convveiCamposMapeados = [];
  convveiRegistros = [];
  convveiProblemasPorIndice = {};
  convveiDuplicadosPorIndice = {};
  convveiSsxOk = false;
  convveiSsxLogin = "";
  convveiSsxBase = "";
  convveiSsxClaimsRaw = null;
  convveiAtualizarPillAuth();
  convveiNomeBase = "veiculos";
  convveiPagina = 1;
  convveiOrdenacao = null;
  convveiInputArquivo.value = "";
  convveiArquivoNome.textContent = "Nenhum arquivo selecionado";
  convveiSecaoMapeamento.classList.add("hidden");
  convveiSecaoTrabalho.classList.add("hidden");
  convveiMapaResumo.classList.add("hidden");
  convveiMapaDetalhe.classList.remove("hidden");
  convveiMapaCampos.innerHTML = "";
  convveiResumo.innerHTML = "";
  convveiTabelaThead.innerHTML = "";
  convveiTabelaTbody.innerHTML = "";
  convveiPaginacao.innerHTML = "";
  btnConvveiMapear.disabled = true;
}
limparConvvei();

// mostrarErro() genérico escreve no painel "Saída", escondido em Ferramentas
// Auxiliares (ver gotcha nº2 do Conversor de Clientes) — por isso função
// própria, que escreve dentro desta sub-tela.
function mostrarErroConvvei(msg) {
  convveiResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  convveiResumo.appendChild(p);
}

function mostrarInfoConvvei(msg) {
  convveiResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  convveiResumo.appendChild(p);
}

async function carregarConvveiCampos() {
  if (convveiCampos.length) return convveiCampos;
  const r = await fetch("/api/conversor-veiculos/campos");
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar os campos da SSX.");
  convveiCampos = data.campos;
  return convveiCampos;
}

// Mapeamento padrão: posicional, pela ordem oficial do manual da SSX — mesma
// regra do Conversor de Clientes (ver renderConvcliMapaCampos).
function renderConvveiMapaCampos() {
  convveiMapaCampos.innerHTML = "";
  convveiCampos.forEach((campo, i) => {
    const linha = document.createElement("div");
    linha.className = "convcli-mapa-linha";

    const nome = document.createElement("span");
    nome.className = "convcli-mapa-nome";
    const marca = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marca;
    nome.title = campo.rotulo + marca;

    const select = document.createElement("select");
    select.dataset.campo = campo.chave;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "— não mapear —";
    select.appendChild(optVazio);
    convveiColunasOrigem.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (convveiColunasOrigem[i] !== undefined) select.value = convveiColunasOrigem[i];

    linha.appendChild(nome);
    linha.appendChild(select);
    convveiMapaCampos.appendChild(linha);
  });
}

el("btn-convvei-mapear-limpar").addEventListener("click", () => {
  convveiMapaCampos.querySelectorAll("select").forEach((sel) => { sel.value = ""; });
});

el("btn-convvei-mapear-auto").addEventListener("click", () => {
  convveiMapaCampos.querySelectorAll("select").forEach((sel, i) => {
    sel.value = convveiColunasOrigem[i] !== undefined ? convveiColunasOrigem[i] : "";
  });
});

el("btn-convvei-mapa-editar").addEventListener("click", () => {
  convveiMapaResumo.classList.add("hidden");
  convveiMapaDetalhe.classList.remove("hidden");
});

convveiInputArquivo.addEventListener("change", async () => {
  const file = convveiInputArquivo.files[0];
  if (!file) return;
  convveiArquivoNome.textContent = "Enviando...";
  convveiSecaoTrabalho.classList.add("hidden");
  convveiSecaoMapeamento.classList.add("hidden");
  convveiSsxOk = false;
  convveiDuplicadosPorIndice = {};
  convveiAtualizarPillAuth();
  resetarConvveiGt06();
  convveiTemplatesResultado = null;
  try {
    await carregarConvveiCampos();
    const formData = new FormData();
    formData.append("arquivo", file);
    const r = await fetch("/api/conversor-veiculos/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      convveiArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroConvvei(data.error || "Falha ao enviar arquivo.");
    }
    convveiFileId = data.file_id;
    convveiColunasOrigem = data.colunas;
    convveiNomeBase = file.name.replace(/\.(xlsx|xls|csv)$/i, "");
    convveiArquivoNome.textContent = `${file.name} (${data.total_linhas} linha(s))`;
    renderConvveiMapaCampos();
    convveiSecaoMapeamento.classList.remove("hidden");
    btnConvveiMapear.disabled = false;
  } catch (err) {
    convveiArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroConvvei(err.message || String(err));
  }
});

btnConvveiMapear.addEventListener("click", async () => {
  const mapping = {};
  convveiMapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErroConvvei("Mapeie ao menos uma coluna antes de continuar.");
  }
  btnConvveiMapear.disabled = true;
  btnConvveiMapear.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/conversor-veiculos/mapear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId, mapping }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvvei(data.error || "Falha ao aplicar o mapeamento.");
    convveiRegistros = data.registros;
    convveiCamposMapeados = convveiCampos.filter((c) => mapping[c.chave]);
    convveiProblemasPorIndice = {};
    convveiDuplicadosPorIndice = {};
    convveiPagina = 1;
    convveiOrdenacao = null;
    convveiSecaoTrabalho.classList.remove("hidden");
    ajustarAlturaConvveiTabelaArea();
    renderConvveiTabelaCabecalho();
    renderConvveiTabela();
    await rodarValidacaoConvvei();

    const n = convveiCamposMapeados.length;
    convveiMapaResumoTexto.textContent = `${n} campo${n === 1 ? "" : "s"} mapeado${n === 1 ? "" : "s"}.`;
    convveiMapaDetalhe.classList.add("hidden");
    convveiMapaResumo.classList.remove("hidden");
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
  } finally {
    btnConvveiMapear.disabled = false;
    btnConvveiMapear.textContent = "Aplicar mapeamento";
  }
});

function convveiValorColuna(registro, chave) {
  if (chave === "indice") return registro.indice;
  if (chave === "problema") return convveiRegistroTemProblema(registro.indice) ? 1 : 0;
  return registro.dados[chave];
}

function ordenarConvveiRegistros(registros) {
  if (!convveiOrdenacao) return registros;
  const { chave, direcao } = convveiOrdenacao;
  return registros.slice().sort((a, b) => {
    const va = valorOrdenavel(convveiValorColuna(a, chave));
    const vb = valorOrdenavel(convveiValorColuna(b, chave));
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

function renderConvveiTabelaCabecalho() {
  convveiTabelaThead.innerHTML = "";
  const tr = document.createElement("tr");

  const criarThOrdenavel = (texto, chave, larguraPadrao) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${larguraPadrao}px`;
    th.textContent = texto;
    if (convveiOrdenacao && convveiOrdenacao.chave === chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = convveiOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = convveiOrdenacao && convveiOrdenacao.chave === chave ? -convveiOrdenacao.direcao : 1;
      convveiOrdenacao = { chave, direcao };
      convveiPagina = 1;
      renderConvveiTabelaCabecalho();
      renderConvveiTabela();
    });
    return th;
  };

  // "Linha" e "Problema" — colunas próprias (separadas do "#" único de
  // antes), só com ordenação (sem filtro) — congeladas com largura fixa
  // (ver larguraFixaPorIndice em tornarColunasRedimensionaveis, chamada em
  // renderConvveiTabela): fixa porque o CSS trava o "left" da 2ª coluna num
  // valor fixo (52px, a largura exata da 1ª), não dava pra deixar
  // redimensionável sem recalcular esse offset a cada arrasto.
  const thLinha = criarThOrdenavel("Linha", "indice", 52);
  thLinha.classList.add("convvei-th-linha");
  tr.appendChild(thLinha);
  const thProblema = criarThOrdenavel("Prob.", "problema", 40);
  thProblema.classList.add("convvei-th-problema");
  tr.appendChild(thProblema);

  convveiCamposMapeados.forEach((campo) => tr.appendChild(criarThOrdenavel(campo.rotulo, campo.chave, 180)));

  const thAcoes = document.createElement("th");
  thAcoes.style.width = "46px";
  thAcoes.textContent = "";
  tr.appendChild(thAcoes);

  convveiTabelaThead.appendChild(tr);
}

function convveiTotalPaginas() {
  return Math.max(1, Math.ceil(convveiRegistros.length / Number(convveiTamanhoPagina.value)));
}

function convveiProblemaCombinado(indice) {
  const a = convveiProblemasPorIndice[indice];
  const b = convveiDuplicadosPorIndice[indice];
  if (!a && !b) return null;
  return {
    erros: [...(a ? a.erros : []), ...(b ? b.erros : [])],
    avisos: [...(a ? a.avisos : []), ...(b ? b.avisos : [])],
  };
}

function convveiRegistroTemProblema(indice) {
  const p = convveiProblemaCombinado(indice);
  return !!(p && (p.erros.length > 0 || p.avisos.length > 0));
}

function montarLinhaConvvei(registro) {
  const tr = document.createElement("tr");
  tr.dataset.indice = registro.indice;
  const problema = convveiProblemaCombinado(registro.indice);

  // "Linha" e "Problema" — colunas separadas (antes era um "#" só, com
  // ícone + número juntos no mesmo texto).
  const tdLinha = document.createElement("td");
  tdLinha.className = "convvei-td-linha";
  tdLinha.textContent = String(registro.indice);
  tr.appendChild(tdLinha);

  const tdProblema = document.createElement("td");
  tdProblema.className = "convvei-td-problema";
  let icone = "";
  if (problema && problema.erros.length > 0) {
    icone = "🔴";
    tr.classList.add("conversor-edicao-linha-erro");
  } else if (problema && problema.avisos.length > 0) {
    icone = "⚠️";
  } else if (problema) {
    icone = "✓";
  }
  tdProblema.textContent = icone;
  if (problema) {
    const msgs = [...problema.erros.map((e) => `⛔ ${e.mensagem}`), ...problema.avisos.map((a) => `⚠️ ${a.mensagem}`)];
    tr.title = msgs.join("\n");
    tdProblema.title = tr.title;
  }
  tr.appendChild(tdProblema);

  // "duplicado_ssx" (vermelho) e "nao_cadastrado_ssx" (vermelho também —
  // referência que deveria existir na SSX e não existe, mesma gravidade de
  // uma duplicata real) vêm de "Verificar na SSX"; "duplicado_planilha"
  // (amarelo) é só dentro da própria planilha, sempre local/automático.
  const duplicadosPorCampo = {};
  if (problema) {
    const todos = [...problema.erros, ...problema.avisos];
    todos.filter((p) => p.categoria === "duplicado_planilha").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
    todos.filter((p) => p.categoria === "duplicado_ssx" || p.categoria === "nao_cadastrado_ssx").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
  }

  convveiCamposMapeados.forEach((campo) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = registro.dados[campo.chave] || "";
    const duplicado = duplicadosPorCampo[campo.rotulo];
    if (duplicado) {
      input.classList.add((duplicado.categoria === "duplicado_ssx" || duplicado.categoria === "nao_cadastrado_ssx") ? "convcli-campo-duplicado" : "convcli-campo-duplicado-planilha");
      input.title = duplicado.mensagem;
    }
    input.addEventListener("change", async () => {
      registro.dados[campo.chave] = input.value;
      try {
        const r = await fetch("/api/conversor-veiculos/editar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file_id: convveiFileId, indice: registro.indice, campo: campo.chave, valor: input.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErroConvvei(data.error || "Falha ao salvar a edição.");
        await rodarValidacaoConvvei();
      } catch (err) {
        mostrarErroConvvei(err.message || String(err));
      }
    });
    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "convcli-td-acoes";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-secondary convcli-btn-excluir-linha";
  btnExcluir.textContent = "🗑️";
  btnExcluir.title = "Excluir esta linha";
  btnExcluir.addEventListener("click", () => excluirLinhaConvvei(registro.indice));
  tdAcoes.appendChild(btnExcluir);
  tr.appendChild(tdAcoes);

  return tr;
}

function renderConvveiTabela() {
  const tamanho = Number(convveiTamanhoPagina.value);
  const registrosOrdenados = ordenarConvveiRegistros(convveiRegistros);
  convveiPagina = Math.min(Math.max(1, convveiPagina), convveiTotalPaginas());
  const inicio = (convveiPagina - 1) * tamanho;
  convveiTabelaTbody.innerHTML = "";
  registrosOrdenados.slice(inicio, inicio + tamanho).forEach((r) => convveiTabelaTbody.appendChild(montarLinhaConvvei(r)));
  // "Linha"/"Problema" ficam de fora do redimensionamento (ver
  // larguraFixaPorIndice) — largura sempre fixa (52px/40px), pra bater com o
  // "left" fixo das duas colunas congeladas no CSS (.convvei-td-problema).
  tornarColunasRedimensionaveis(convveiTabelaElemento, CONVVEI_LARGURAS_KEY, { 0: 52, 1: 40 });
  atualizarConvveiGt06Lista();

  convveiPaginacao.innerHTML = "";
  const total = convveiTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = convveiPagina === 1;
    anterior.addEventListener("click", () => { convveiPagina--; renderConvveiTabela(); });
    const info = document.createElement("span");
    info.textContent = `Página ${convveiPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = convveiPagina === total;
    proxima.addEventListener("click", () => { convveiPagina++; renderConvveiTabela(); });
    [anterior, info, proxima].forEach((n) => convveiPaginacao.appendChild(n));
  }
}
convveiTamanhoPagina.addEventListener("change", () => { convveiPagina = 1; renderConvveiTabela(); });

// --- EXCLUIR / ADICIONAR LINHA (Conversor de Veículos) ---
async function excluirLinhaConvvei(indice) {
  if (!convveiFileId) return;
  if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
  try {
    const r = await fetch("/api/conversor-veiculos/excluir-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId, indice }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvvei(data.error || "Falha ao excluir a linha.");
    convveiRegistros = convveiRegistros.filter((r2) => r2.indice !== indice);
    delete convveiDuplicadosPorIndice[indice];
    await rodarValidacaoConvvei();
    mostrarInfoConvvei(`Linha ${indice} excluída.`);
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
  }
}

el("btn-convvei-adicionar-linha").addEventListener("click", async () => {
  if (!convveiFileId) return;
  try {
    const r = await fetch("/api/conversor-veiculos/adicionar-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvvei(data.error || "Falha ao adicionar a linha.");
    convveiRegistros.push(data.registro);
    convveiOrdenacao = null;
    renderConvveiTabelaCabecalho();
    convveiPagina = convveiTotalPaginas();
    await rodarValidacaoConvvei();
    mostrarInfoConvvei(`Linha ${data.registro.indice} adicionada — preencha os campos.`);
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
  }
});

el("btn-convvei-limpar-vazias").addEventListener("click", async () => {
  if (!convveiFileId) return;
  try {
    const r = await fetch("/api/conversor-veiculos/limpar-vazias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvvei(data.error || "Falha ao limpar as linhas vazias.");
    convveiRegistros = convveiRegistros.filter((reg) => Object.values(reg.dados).some((v) => (v || "").trim()));
    convveiPagina = 1;
    await rodarValidacaoConvvei();
    mostrarInfoConvvei(data.removidos ? `${data.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
  }
});

// Transformações em massa: roda no servidor sobre TODAS as linhas mapeadas e
// devolve só os registros que mudaram — mesmo padrão de
// rodarTransformacaoConvcli (Conversor de Clientes).
async function rodarTransformacaoConvvei(acao, params, montarMensagem) {
  if (!convveiFileId) return;
  try {
    const r = await fetch("/api/conversor-veiculos/transformar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId, acao, params: params || {} }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvvei(data.error || "Falha ao aplicar a transformação.");
    const porIndice = new Map(data.registros.map((r2) => [r2.indice, r2]));
    convveiRegistros = convveiRegistros.map((r2) => porIndice.get(r2.indice) || r2);
    await rodarValidacaoConvvei();
    mostrarInfoConvvei(montarMensagem ? montarMensagem(data) : `${data.total_alterados} registro(s) alterado(s).`);
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
  }
}

el("btn-convvei-limpar-placa").addEventListener("click", () =>
  rodarTransformacaoConvvei("limpar_campo", { campo: "placa" }, (data) => `${data.ajustados} placa(s) limpa(s).`));
el("btn-convvei-ajustar-chips").addEventListener("click", () => {
  const dddPadrao = el("convvei-ddd-padrao").value.trim() || "55";
  rodarTransformacaoConvvei("ajustar_chips", { ddd_padrao: dddPadrao }, (data) =>
    `${data.linhas_ajustadas} linha(s) com DDI/DDD de chip ajustado(s).`);
});

// "Padrão GT06": a lista de templates distintos de Rastreador 1 usados na
// planilha (considerando TODAS as linhas, não só a página visível — vem de
// convveiRegistros, já carregado inteiro em memória) aparece sozinha, sem
// precisar de um botão "identificar" — atualizarConvveiGt06Lista() é
// chamada a cada renderConvveiTabela() (ou seja, a cada upload/mapeamento/
// transformação/edição/validação). Só mexe no DOM quando a lista de
// templates realmente muda, pra não perder o que já estava marcado nem o
// foco só por causa de troca de página.
const convveiGt06Vazio = el("convvei-gt06-vazio");
const convveiGt06Lista = el("convvei-gt06-lista");
const convveiGt06AplicarWrap = el("convvei-gt06-aplicar-wrap");
let convveiGt06UltimaListaTemplates = null; // string[] da última renderização
let convveiGt06Marcados = new Set(); // nomes marcados — sobrevive a reconstruções da lista

function resetarConvveiGt06() {
  convveiGt06UltimaListaTemplates = null;
  convveiGt06Marcados = new Set();
  convveiGt06Lista.innerHTML = "";
  convveiGt06Lista.classList.add("hidden");
  convveiGt06AplicarWrap.classList.add("hidden");
  convveiGt06Vazio.classList.remove("hidden");
}

function convveiTemplatesDistintosRastreador1() {
  const vistos = new Set();
  convveiRegistros.forEach((r) => {
    const valor = (r.dados.rastreador1_template || "").trim();
    if (valor) vistos.add(valor);
  });
  return Array.from(vistos).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function atualizarConvveiGt06Lista() {
  const templates = convveiTemplatesDistintosRastreador1();
  const mudou = !convveiGt06UltimaListaTemplates
    || templates.length !== convveiGt06UltimaListaTemplates.length
    || templates.some((t, i) => t !== convveiGt06UltimaListaTemplates[i]);
  if (!mudou) return;
  convveiGt06UltimaListaTemplates = templates;
  convveiGt06Marcados = new Set([...convveiGt06Marcados].filter((t) => templates.includes(t)));

  convveiGt06Lista.innerHTML = "";
  if (templates.length === 0) {
    convveiGt06Lista.classList.add("hidden");
    convveiGt06AplicarWrap.classList.add("hidden");
    convveiGt06Vazio.classList.remove("hidden");
    return;
  }
  templates.forEach((t, i) => {
    const label = document.createElement("label");
    label.className = "convcli-checkbox-inline";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = t;
    input.id = `convvei-gt06-template-${i}`;
    input.checked = convveiGt06Marcados.has(t);
    input.addEventListener("change", () => {
      if (input.checked) convveiGt06Marcados.add(t);
      else convveiGt06Marcados.delete(t);
    });
    label.appendChild(input);
    label.appendChild(document.createTextNode(t));
    convveiGt06Lista.appendChild(label);
  });
  convveiGt06Vazio.classList.add("hidden");
  convveiGt06Lista.classList.remove("hidden");
  convveiGt06AplicarWrap.classList.remove("hidden");
}

function convveiGt06Selecionados() {
  return Array.from(convveiGt06Marcados);
}

el("btn-convvei-gt06-aplicar").addEventListener("click", () => {
  const selecionados = convveiGt06Selecionados();
  if (selecionados.length === 0) {
    return mostrarErroConvvei("Selecione ao menos um template antes de aplicar o padrão GT06.");
  }
  rodarTransformacaoConvvei("aplicar_gt06", { templates: selecionados }, (data) =>
    `${data.ajustados} identificação(ões) e ${data.ajustados_codigo_integracao} código(s) de integração de Rastreador 1 ajustado(s) (zero inicial) para o(s) template(s): ${selecionados.join(", ")}.`);
});

// "Limpar padrão GT06": remove só o 1º zero do início da identificação E do
// código de integração — oposto de "Aplicar padrão GT06". Sem nenhum
// template marcado, vale pra TODOS os templates da lista (ver
// conversor_veiculos.limpar_padrao_gt06), mas só depois de confirmar —
// ação mais ampla, risco maior de engano.
el("btn-convvei-gt06-limpar").addEventListener("click", () => {
  const selecionados = convveiGt06Selecionados();
  if (selecionados.length === 0) {
    const confirmado = confirm(
      "Nenhum template selecionado. Isso vai remover o zero inicial da identificação e do código de integração de TODOS os templates da lista. Confirma?"
    );
    if (!confirmado) return;
  }
  rodarTransformacaoConvvei("limpar_gt06", { templates: selecionados }, (data) =>
    `${data.ajustados} identificação(ões) e ${data.ajustados_codigo_integracao} código(s) de integração de Rastreador 1 com o zero inicial removido`
    + (selecionados.length ? ` para o(s) template(s): ${selecionados.join(", ")}.` : " (todos os templates)."));
});

el("btn-convvei-repetir-codigo-veiculo-cliente").addEventListener("click", () => {
  rodarTransformacaoConvvei(
    "repetir_campo", { origem: "codigo_integracao_veiculo", destino: "veiculo_cliente" },
    (data) => `${data.repetidos} código(s) de veículo repetido(s) em Código de integração do veículo do cliente.`
  );
});
el("btn-convvei-repetir-placa-identificacao").addEventListener("click", () => {
  rodarTransformacaoConvvei("repetir_campo", { origem: "placa", destino: "identificacao" }, (data) =>
    `${data.repetidos} placa(s) repetida(s) em Identificação.`);
});
el("btn-convvei-repetir-placa-codigo-veiculo").addEventListener("click", () => {
  rodarTransformacaoConvvei("repetir_campo", { origem: "placa", destino: "codigo_integracao_veiculo" }, (data) =>
    `${data.repetidos} placa(s) repetida(s) em Código de integração do veículo.`);
});
el("btn-convvei-repetir-rastreador1-codigo").addEventListener("click", () => {
  rodarTransformacaoConvvei(
    "repetir_campo", { origem: "rastreador1_identificacao", destino: "rastreador1_codigo_integracao" },
    (data) => `${data.repetidos} identificação(ões) repetida(s) em Código de integração (Rastreador 1).`
  );
});

// "Preencher pra todas as linhas" — um único handler genérico (acao
// "preencher_campo", igual o backend espera), reaproveitado pelos botões
// de ícone/cor do mapa em vez de repetir a mesma lógica duas vezes.
function ligarBtnConvveiPreencherTodas(idBotao, idInput, campo, rotuloErro) {
  el(idBotao).addEventListener("click", () => {
    const valor = el(idInput).value.trim();
    if (!valor) return mostrarErroConvvei(`Informe ${rotuloErro} a ser preenchido.`);
    rodarTransformacaoConvvei("preencher_campo", { campo, valor }, (data) =>
      `${data.preenchidos} linha(s) preenchida(s) com "${valor}".`);
  });
}
ligarBtnConvveiPreencherTodas("btn-convvei-preencher-icone", "convvei-icone-mapa-valor", "icone_mapa", "o ícone do mapa");

// Cor do ícone do mapa: escala de cores (CORES_SSX, já usada pelo Conversor
// KML — mesma tabela "Cores de Ícones do Mapa" do manual) em vez de pedir
// pra digitar o número de cor de cabeça — mesmo componente visual
// (".conversor-cor-mini-grupo"/".conversor-cor-mini") usado na edição manual
// do Conversor KML, só que aqui pra escolher UM valor que vale pra toda a
// planilha ao clicar "Preencher todas" (não por linha).
let convveiCorIconeMapaSelecionada = null;
const convveiCorIconeMapaSwatches = el("convvei-cor-icone-mapa-swatches");

function renderConvveiCorIconeMapaSwatches() {
  convveiCorIconeMapaSwatches.innerHTML = "";
  CORES_SSX.forEach(({ codigo, hex }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "conversor-cor-mini";
    btn.style.background = hex;
    btn.title = `Código ${codigo} (${hex})`;
    btn.textContent = String(codigo);
    if (convveiCorIconeMapaSelecionada === codigo) btn.classList.add("selecionada");
    btn.addEventListener("click", () => {
      convveiCorIconeMapaSelecionada = convveiCorIconeMapaSelecionada === codigo ? null : codigo;
      renderConvveiCorIconeMapaSwatches();
    });
    convveiCorIconeMapaSwatches.appendChild(btn);
  });
}
renderConvveiCorIconeMapaSwatches();

el("btn-convvei-preencher-cor-icone").addEventListener("click", () => {
  if (!convveiCorIconeMapaSelecionada) return mostrarErroConvvei("Selecione uma cor na escala antes de preencher.");
  const valor = String(convveiCorIconeMapaSelecionada);
  rodarTransformacaoConvvei("preencher_campo", { campo: "cor_icone_mapa", valor }, (data) =>
    `${data.preenchidos} linha(s) preenchida(s) com a cor ${valor}.`);
});

// Preenchimento em massa dos 4 status do mapa — só os campos marcados nos
// checkboxes são preenchidos (com "1"), os demais ficam intocados. Se
// nenhum estiver marcado, orienta a selecionar ao menos um em vez de
// mandar a requisição (o backend também recusa, mas aqui evita a ida e
// volta e dá a mensagem na hora).
const CONVVEI_CAMPOS_STATUS_MAPA = [
  { id: "convvei-status-ignicao", campo: "exibir_status_ignicao", rotulo: "Exibir status ignição" },
  { id: "convvei-status-operacional", campo: "exibir_status_operacional", rotulo: "Exibir status operacional" },
  { id: "convvei-status-gps", campo: "exibir_status_gps", rotulo: "Exibir status GPS" },
  { id: "convvei-status-violacao", campo: "exibir_status_violacao", rotulo: "Exibir status violação" },
];
el("btn-convvei-preencher-status").addEventListener("click", () => {
  // Os 4 campos são sempre preenchidos: marcado -> 1, não marcado -> 0 (ver
  // conversor_veiculos.preencher_status_mapa) — inclusive sem nenhum
  // checkbox marcado, que preenche os 4 com "0" em vez de bloquear.
  const marcados = CONVVEI_CAMPOS_STATUS_MAPA.filter((s) => el(s.id).checked);
  rodarTransformacaoConvvei("preencher_status", { campos: marcados.map((s) => s.campo) }, (data) =>
    CONVVEI_CAMPOS_STATUS_MAPA.map((s) => {
      const marcado = marcados.some((m) => m.campo === s.campo);
      return `${s.rotulo} = ${marcado ? "1" : "0"} (${data.preenchidos_por_campo[s.campo]} linha(s))`;
    }).join("; ") + ".");
});

function renderConvveiResumo(data) {
  convveiResumo.innerHTML = "";
  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.n_ok, label: "Válidos" },
    { valor: data.n_erro, label: "Com erro", clicavel: data.n_erro > 0 },
  ].forEach(({ valor, label, clicavel }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    if (clicavel) {
      tile.classList.add("stat-tile-clicavel");
      tile.title = "Ir para o primeiro registro com erro";
      tile.addEventListener("click", irParaPrimeiroErroConvvei);
    }
    tiles.appendChild(tile);
  });
  convveiResumo.appendChild(tiles);
  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${data.n_ok} de ${data.total} registro(s) válidos para importar.`;
  convveiResumo.appendChild(legenda);
}

function irParaPrimeiroErroConvvei() {
  const ordenados = ordenarConvveiRegistros(convveiRegistros);
  const posicao = ordenados.findIndex((r) => {
    const p = convveiProblemaCombinado(r.indice);
    return p && p.erros.length > 0;
  });
  if (posicao === -1) return;

  const tamanho = Number(convveiTamanhoPagina.value);
  convveiPagina = Math.floor(posicao / tamanho) + 1;
  renderConvveiTabela();

  const indice = ordenados[posicao].indice;
  const tr = convveiTabelaTbody.querySelector(`tr[data-indice="${indice}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: "smooth", block: "center" });
  tr.classList.add("convcli-linha-destacada");
  setTimeout(() => tr.classList.remove("convcli-linha-destacada"), 2200);
}

async function rodarValidacaoConvvei() {
  if (!convveiFileId) return null;
  try {
    const r = await fetch("/api/conversor-veiculos/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      mostrarErroConvvei(data.error || "Falha ao validar.");
      return null;
    }
    convveiProblemasPorIndice = {};
    data.problemas.forEach((p) => { convveiProblemasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvveiResumo(data);
    renderConvveiTabela();
    return data;
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
    return null;
  }
}
el("btn-convvei-validar").addEventListener("click", () => rodarValidacaoConvvei());

// --- VERIFICAR DUPLICIDADE NA SSX (Conversor de Veículos, opcional) ---
const overlayConvveiLogin = el("overlay-convvei-login");
const selectConvveiCredencial = el("convvei-select-credencial");

function renderSelectConvveiCredenciais() {
  selectConvveiCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectConvveiCredencial.appendChild(opt);
  });
}

selectConvveiCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectConvveiCredencial.value);
  if (!cred) return;
  el("convvei-login").value = cred.login;
  el("convvei-senha").value = cred.senha;
  selectConvveiCredencial.value = "";
});

// Callback setado antes de abrir o login, executado 1x depois de autenticar
// e resetado pra null em todo caminho que fecha/reabre o modal — mesmo
// padrão de convcliLoginAoEntrar (ver gotcha nº3 do Conversor de Clientes).
let convveiLoginAoEntrar = null;

el("convvei-login-fechar").addEventListener("click", () => {
  convveiLoginAoEntrar = null;
  overlayConvveiLogin.classList.add("hidden");
});

el("form-convvei-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("convvei-login").value.trim();
  const senha = el("convvei-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-convvei-autenticar");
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
      mostrarErroConvvei(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    convveiSsxOk = true;
    convveiSsxLogin = login;
    convveiSsxBase = extrairNomeBaseDeClaims(data.claims);
    convveiSsxClaimsRaw = data.claims || null;
    convveiAtualizarPillAuth();
    overlayConvveiLogin.classList.add("hidden");
    el("convvei-senha").value = "";
    const aoEntrar = convveiLoginAoEntrar;
    convveiLoginAoEntrar = null;
    if (aoEntrar) return await aoEntrar();
    await rodarVerificacaoDuplicidadeConvvei();
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-convvei-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  convveiSsxOk = false;
  convveiSsxLogin = "";
  convveiSsxBase = "";
  convveiSsxClaimsRaw = null;
  convveiAtualizarPillAuth();
  convveiDuplicadosPorIndice = {};
  renderConvveiTabela();
  mostrarInfoConvvei("Sessão da SSX encerrada.");
});

async function rodarVerificacaoDuplicidadeConvvei() {
  if (!convveiFileId) return null;
  const btn = el("btn-convvei-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-veiculos/verificar-duplicidade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convveiSsxOk = false;
        convveiAtualizarPillAuth();
        renderSelectConvveiCredenciais();
        overlayConvveiLogin.classList.remove("hidden");
        return null;
      }
      mostrarErroConvvei(data.error || "Falha ao verificar duplicidade na SSX.");
      return null;
    }
    convveiDuplicadosPorIndice = {};
    data.problemas.forEach((p) => { convveiDuplicadosPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvveiTabela();
    // Mistura duas checagens (ver conversor_veiculos.verificar_duplicidade_ssx
    // e verificar_referencias_ssx) — a mensagem fica genérica de propósito,
    // os detalhes (qual campo, duplicata ou referência não cadastrada)
    // aparecem no hover da célula/linha marcada.
    mostrarInfoConvvei(
      data.total_duplicados
        ? `${data.total_duplicados} de ${data.total_verificados} registro(s) com possível problema na SSX (duplicata ou referência — cliente, template, APN, responsável — não cadastrada).`
        : `Nenhum problema encontrado entre os ${data.total_verificados} registro(s) verificados (duplicata e referências na SSX).`
    );
    return data;
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar na SSX";
  }
}

el("btn-convvei-verificar-ssx").addEventListener("click", () => {
  if (!convveiFileId) return;
  if (!convveiSsxOk) {
    convveiLoginAoEntrar = null;
    renderSelectConvveiCredenciais();
    overlayConvveiLogin.classList.remove("hidden");
    return;
  }
  rodarVerificacaoDuplicidadeConvvei();
});

// Botão "Templates": lista os Templates de rastreador e APNs usados na
// planilha inteira — aparece SEMPRE, direto de convveiRegistros (já em
// memória), sem exigir login. A cor vermelha (⚠ "falta cadastrar") é um
// passo à parte e opcional ("Verificar cadastro na SSX" dentro do modal),
// que só então pede autenticação — mesma sessão/login de "Verificar na
// SSX" (convveiSsxOk/convveiLoginAoEntrar).
const overlayConvveiTemplates = el("overlay-convvei-templates");
const convveiTemplatesListaTemplates = el("convvei-templates-lista-templates");
const convveiTemplatesListaApns = el("convvei-templates-lista-apns");
const convveiTemplatesLegenda = el("convvei-templates-legenda");
// null = ainda não verificado na SSX nesta planilha; senão {templates:[{valor,cadastrado}], apns:[...]}
// vindo de /listar-templates-apns — reseta ao trocar de arquivo (ver convveiInputArquivo "change").
let convveiTemplatesResultado = null;

function convveiValoresDistintos(campos) {
  const vistos = new Set();
  convveiRegistros.forEach((r) => {
    campos.forEach((chave) => {
      const valor = (r.dados[chave] || "").trim();
      if (valor) vistos.add(valor);
    });
  });
  return Array.from(vistos).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function renderConvveiTemplatesLista(container, itens) {
  container.innerHTML = "";
  itens.forEach(({ valor, cadastrado }) => {
    const li = document.createElement("li");
    if (cadastrado === false) {
      li.classList.add("convvei-templates-faltando");
      li.textContent = `⚠ ${valor}`;
      li.title = "Falta cadastrar na SSX";
    } else if (cadastrado === true) {
      li.textContent = `✓ ${valor}`;
      li.title = "Já cadastrado na SSX";
    } else {
      li.textContent = valor;
    }
    container.appendChild(li);
  });
}

function renderConvveiTemplatesModal() {
  if (convveiTemplatesResultado) {
    renderConvveiTemplatesLista(convveiTemplatesListaTemplates, convveiTemplatesResultado.templates);
    renderConvveiTemplatesLista(convveiTemplatesListaApns, convveiTemplatesResultado.apns);
    convveiTemplatesLegenda.textContent = "⚠ em vermelho = falta cadastrar na SSX; ✓ = já cadastrado.";
  } else {
    const templates = convveiValoresDistintos(["rastreador1_template", "rastreador2_template"]).map((valor) => ({ valor }));
    const apns = convveiValoresDistintos(["rastreador1_apn1", "rastreador1_apn2", "rastreador2_apn1", "rastreador2_apn2"]).map((valor) => ({ valor }));
    renderConvveiTemplatesLista(convveiTemplatesListaTemplates, templates);
    renderConvveiTemplatesLista(convveiTemplatesListaApns, apns);
    convveiTemplatesLegenda.textContent = 'Valores usados na planilha — clique em "Verificar cadastro na SSX" pra ver o que já está cadastrado.';
  }
}

async function verificarConvveiTemplatesNaSsx() {
  if (!convveiFileId) return;
  const btn = el("btn-convvei-templates-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-veiculos/listar-templates-apns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convveiFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convveiSsxOk = false;
        convveiAtualizarPillAuth();
        convveiLoginAoEntrar = verificarConvveiTemplatesNaSsx;
        renderSelectConvveiCredenciais();
        overlayConvveiLogin.classList.remove("hidden");
        return;
      }
      mostrarErroConvvei(data.error || "Falha ao consultar templates/APNs na SSX.");
      return;
    }
    convveiTemplatesResultado = { templates: data.templates, apns: data.apns };
    renderConvveiTemplatesModal();
  } catch (err) {
    mostrarErroConvvei(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar cadastro na SSX";
  }
}

el("btn-convvei-templates").addEventListener("click", () => {
  if (!convveiFileId) {
    return mostrarErroConvvei("Carregue e mapeie uma planilha no Conversor de Veículos antes.");
  }
  renderConvveiTemplatesModal();
  overlayConvveiTemplates.classList.remove("hidden");
});

el("btn-convvei-templates-verificar-ssx").addEventListener("click", () => {
  if (!convveiSsxOk) {
    convveiLoginAoEntrar = verificarConvveiTemplatesNaSsx;
    renderSelectConvveiCredenciais();
    overlayConvveiLogin.classList.remove("hidden");
    return;
  }
  verificarConvveiTemplatesNaSsx();
});

el("convvei-templates-fechar").addEventListener("click", () => {
  overlayConvveiTemplates.classList.add("hidden");
});

function baixarConvveiArquivo(modo) {
  const a = document.createElement("a");
  a.href = `/api/conversor-veiculos/exportar/${convveiFileId}/${modo}`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const overlayConvveiBaixarErro = el("overlay-convvei-baixar-erro");
const textoConvveiBaixarErro = el("convvei-baixar-erro-texto");
let resolverConvveiBaixarErro = null;
function fecharConvveiBaixarErro(escolha) {
  overlayConvveiBaixarErro.classList.add("hidden");
  const resolve = resolverConvveiBaixarErro;
  resolverConvveiBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConvveiBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "veículo não passou" : "veículos não passaram";
  textoConvveiBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;
  overlayConvveiBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConvveiBaixarErro = resolve; });
}
el("convvei-baixar-erro-fechar").addEventListener("click", () => fecharConvveiBaixarErro("cancelar"));
el("btn-convvei-baixar-erro-cancelar").addEventListener("click", () => fecharConvveiBaixarErro("cancelar"));
el("btn-convvei-baixar-com-erros").addEventListener("click", () => fecharConvveiBaixarErro("com-erros"));
el("btn-convvei-baixar-sem-erros").addEventListener("click", () => fecharConvveiBaixarErro("sem-erros"));

el("btn-convvei-baixar").addEventListener("click", async () => {
  if (!convveiFileId) return;
  const resultado = await rodarValidacaoConvvei();
  if (!resultado) return;
  if (resultado.n_erro > 0) {
    const escolha = await confirmarConvveiBaixarErro(resultado.n_erro);
    if (escolha === "cancelar") return;
    baixarConvveiArquivo(escolha === "com-erros" ? "todos" : "validos");
  } else {
    baixarConvveiArquivo("todos");
  }
});

el("btn-convvei-importar-api").addEventListener("click", () => {
  if (!convveiFileId) {
    return mostrarErroConvvei("Carregue e mapeie uma planilha no Conversor de Veículos antes.");
  }
  if (!convveiSsxOk) {
    convveiLoginAoEntrar = abrirModalImportDeConvvei;
    renderSelectConvveiCredenciais();
    overlayConvveiLogin.classList.remove("hidden");
    return;
  }
  abrirModalImportDeConvvei();
});

// --- CONVERSOR DE RASTREADORES -> SSX ---
// Sub-tela "/ferramentas/conversor-rastreadores": mesmo fluxo e mesmo molde
// da seção "CONVERSOR DE VEÍCULOS -> SSX" acima (upload -> mapear colunas ->
// ajustar/transformar -> validar -> exportar), rodando no servidor
// (conversor_rastreadores.py + validador_importacao/) — domínio bem menor
// (10 campos, sem "slots" repetidos), então sem GT06/cores de ícone, mas com
// botão "Templates" (Template + Status de rastreador são referências que
// precisam já existir na SSX).
const convrstInputArquivo = el("convrst-input-arquivo");
const convrstArquivoNome = el("convrst-arquivo-nome");
const convrstSecaoMapeamento = el("convrst-secao-mapeamento");
const convrstMapaCampos = el("convrst-mapa-campos");
const convrstMapaResumo = el("convrst-mapa-resumo");
const convrstMapaResumoTexto = el("convrst-mapa-resumo-texto");
const convrstMapaDetalhe = el("convrst-mapa-detalhe");
const btnConvrstMapear = el("btn-convrst-mapear");
const convrstSecaoTrabalho = el("convrst-secao-trabalho");
const convrstResumo = el("convrst-resumo");
const convrstTabelaThead = el("convrst-tabela-thead");
const convrstTabelaTbody = el("convrst-tabela-tbody");
const convrstTabelaElemento = convrstTabelaThead.closest("table");
const convrstTamanhoPagina = el("convrst-tamanho-pagina");
const convrstPaginacao = el("convrst-paginacao");
const convrstTabelaArea = el("convrst-tabela-area");
const CONVRST_LARGURAS_KEY = "larguraColunas_convrstRastreadores";

function ajustarAlturaConvrstTabelaArea() {
  if (!convrstTabelaArea || !elConteudoPrincipal) return;
  convrstTabelaArea.style.height = `${elConteudoPrincipal.clientHeight - 24}px`;
}
if (elConteudoPrincipal && window.ResizeObserver) {
  new ResizeObserver(ajustarAlturaConvrstTabelaArea).observe(elConteudoPrincipal);
}
window.addEventListener("resize", ajustarAlturaConvrstTabelaArea);

let convrstFileId = null;
let convrstColunasOrigem = [];
let convrstCampos = [];
let convrstCamposMapeados = [];
let convrstRegistros = [];
let convrstProblemasPorIndice = {};
let convrstDuplicadosPorIndice = {};
let convrstNomeBase = "rastreadores";
let convrstPagina = 1;
let convrstOrdenacao = null;

// Autenticação na SSX — flag PRÓPRIA desta tela (nunca estado.autenticado,
// de outra tela — ver gotcha nº1 do Conversor de Clientes).
let convrstSsxOk = false;
let convrstSsxLogin = "";
let convrstSsxBase = "";
let convrstSsxClaimsRaw = null;

function convrstAtualizarPillAuth() {
  const pill = el("convrst-status-auth");
  const btnLogout = el("btn-convrst-logout-ssx");
  if (convrstSsxOk) {
    pill.textContent = convrstSsxLogin
      ? `Autenticado na SSX (${convrstSsxLogin}${convrstSsxBase ? " — " + convrstSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = convrstSsxClaimsRaw ? JSON.stringify(convrstSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

// null = ainda não verificado na SSX nesta planilha; senão {templates:[...], status:[...]}
// vindo de /listar-templates-status — reseta ao trocar de arquivo.
let convrstTemplatesResultado = null;

function limparConvrst() {
  convrstFileId = null;
  convrstColunasOrigem = [];
  convrstCamposMapeados = [];
  convrstRegistros = [];
  convrstProblemasPorIndice = {};
  convrstDuplicadosPorIndice = {};
  convrstSsxOk = false;
  convrstSsxLogin = "";
  convrstSsxBase = "";
  convrstSsxClaimsRaw = null;
  convrstAtualizarPillAuth();
  convrstNomeBase = "rastreadores";
  convrstPagina = 1;
  convrstOrdenacao = null;
  convrstInputArquivo.value = "";
  convrstArquivoNome.textContent = "Nenhum arquivo selecionado";
  convrstSecaoMapeamento.classList.add("hidden");
  convrstSecaoTrabalho.classList.add("hidden");
  convrstMapaResumo.classList.add("hidden");
  convrstMapaDetalhe.classList.remove("hidden");
  convrstMapaCampos.innerHTML = "";
  convrstResumo.innerHTML = "";
  convrstTabelaThead.innerHTML = "";
  convrstTabelaTbody.innerHTML = "";
  convrstPaginacao.innerHTML = "";
  btnConvrstMapear.disabled = true;
  convrstTemplatesResultado = null;
}
limparConvrst();

// mostrarErro() genérico escreve no painel "Saída", escondido em Ferramentas
// Auxiliares (ver gotcha nº2 do Conversor de Clientes) — por isso função
// própria, que escreve dentro desta sub-tela.
function mostrarErroConvrst(msg) {
  convrstResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  convrstResumo.appendChild(p);
}

function mostrarInfoConvrst(msg) {
  convrstResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  convrstResumo.appendChild(p);
}

async function carregarConvrstCampos() {
  if (convrstCampos.length) return convrstCampos;
  const r = await fetch("/api/conversor-rastreadores/campos");
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar os campos da SSX.");
  convrstCampos = data.campos;
  return convrstCampos;
}

// Mapeamento padrão: posicional, pela ordem oficial do manual da SSX — mesma
// regra do Conversor de Clientes/Veículos.
function renderConvrstMapaCampos() {
  convrstMapaCampos.innerHTML = "";
  convrstCampos.forEach((campo, i) => {
    const linha = document.createElement("div");
    linha.className = "convcli-mapa-linha";

    const nome = document.createElement("span");
    nome.className = "convcli-mapa-nome";
    const marca = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marca;
    nome.title = campo.rotulo + marca;

    const select = document.createElement("select");
    select.dataset.campo = campo.chave;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "— não mapear —";
    select.appendChild(optVazio);
    convrstColunasOrigem.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (convrstColunasOrigem[i] !== undefined) select.value = convrstColunasOrigem[i];

    linha.appendChild(nome);
    linha.appendChild(select);
    convrstMapaCampos.appendChild(linha);
  });
}

el("btn-convrst-mapear-limpar").addEventListener("click", () => {
  convrstMapaCampos.querySelectorAll("select").forEach((sel) => { sel.value = ""; });
});

el("btn-convrst-mapear-auto").addEventListener("click", () => {
  convrstMapaCampos.querySelectorAll("select").forEach((sel, i) => {
    sel.value = convrstColunasOrigem[i] !== undefined ? convrstColunasOrigem[i] : "";
  });
});

el("btn-convrst-mapa-editar").addEventListener("click", () => {
  convrstMapaResumo.classList.add("hidden");
  convrstMapaDetalhe.classList.remove("hidden");
});

convrstInputArquivo.addEventListener("change", async () => {
  const file = convrstInputArquivo.files[0];
  if (!file) return;
  convrstArquivoNome.textContent = "Enviando...";
  convrstSecaoTrabalho.classList.add("hidden");
  convrstSecaoMapeamento.classList.add("hidden");
  convrstSsxOk = false;
  convrstDuplicadosPorIndice = {};
  convrstAtualizarPillAuth();
  resetarConvrstGt06();
  convrstTemplatesResultado = null;
  try {
    await carregarConvrstCampos();
    const formData = new FormData();
    formData.append("arquivo", file);
    const r = await fetch("/api/conversor-rastreadores/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      convrstArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroConvrst(data.error || "Falha ao enviar arquivo.");
    }
    convrstFileId = data.file_id;
    convrstColunasOrigem = data.colunas;
    convrstNomeBase = file.name.replace(/\.(xlsx|xls|csv)$/i, "");
    convrstArquivoNome.textContent = `${file.name} (${data.total_linhas} linha(s))`;
    renderConvrstMapaCampos();
    convrstSecaoMapeamento.classList.remove("hidden");
    btnConvrstMapear.disabled = false;
  } catch (err) {
    convrstArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroConvrst(err.message || String(err));
  }
});

btnConvrstMapear.addEventListener("click", async () => {
  const mapping = {};
  convrstMapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErroConvrst("Mapeie ao menos uma coluna antes de continuar.");
  }
  btnConvrstMapear.disabled = true;
  btnConvrstMapear.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/conversor-rastreadores/mapear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId, mapping }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvrst(data.error || "Falha ao aplicar o mapeamento.");
    convrstRegistros = data.registros;
    convrstCamposMapeados = convrstCampos.filter((c) => mapping[c.chave]);
    convrstProblemasPorIndice = {};
    convrstDuplicadosPorIndice = {};
    convrstPagina = 1;
    convrstOrdenacao = null;
    convrstSecaoTrabalho.classList.remove("hidden");
    ajustarAlturaConvrstTabelaArea();
    renderConvrstTabelaCabecalho();
    renderConvrstTabela();
    await rodarValidacaoConvrst();

    const n = convrstCamposMapeados.length;
    convrstMapaResumoTexto.textContent = `${n} campo${n === 1 ? "" : "s"} mapeado${n === 1 ? "" : "s"}.`;
    convrstMapaDetalhe.classList.add("hidden");
    convrstMapaResumo.classList.remove("hidden");
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
  } finally {
    btnConvrstMapear.disabled = false;
    btnConvrstMapear.textContent = "Aplicar mapeamento";
  }
});

function convrstValorColuna(registro, chave) {
  if (chave === "indice") return registro.indice;
  if (chave === "problema") return convrstRegistroTemProblema(registro.indice) ? 1 : 0;
  return registro.dados[chave];
}

function ordenarConvrstRegistros(registros) {
  if (!convrstOrdenacao) return registros;
  const { chave, direcao } = convrstOrdenacao;
  return registros.slice().sort((a, b) => {
    const va = valorOrdenavel(convrstValorColuna(a, chave));
    const vb = valorOrdenavel(convrstValorColuna(b, chave));
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

function renderConvrstTabelaCabecalho() {
  convrstTabelaThead.innerHTML = "";
  const tr = document.createElement("tr");

  const criarThOrdenavel = (texto, chave, larguraPadrao) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${larguraPadrao}px`;
    th.textContent = texto;
    if (convrstOrdenacao && convrstOrdenacao.chave === chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = convrstOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = convrstOrdenacao && convrstOrdenacao.chave === chave ? -convrstOrdenacao.direcao : 1;
      convrstOrdenacao = { chave, direcao };
      convrstPagina = 1;
      renderConvrstTabelaCabecalho();
      renderConvrstTabela();
    });
    return th;
  };

  // "Linha" e "Problema" — colunas próprias, congeladas, só com ordenação
  // (sem filtro) — reaproveita as classes "convvei-th-linha"/"convvei-td-
  // linha"/etc. (só visuais, não específicas de veículo — ver style.css).
  const thLinha = criarThOrdenavel("Linha", "indice", 52);
  thLinha.classList.add("convvei-th-linha");
  tr.appendChild(thLinha);
  const thProblema = criarThOrdenavel("Prob.", "problema", 40);
  thProblema.classList.add("convvei-th-problema");
  tr.appendChild(thProblema);

  convrstCamposMapeados.forEach((campo) => tr.appendChild(criarThOrdenavel(campo.rotulo, campo.chave, 180)));

  const thAcoes = document.createElement("th");
  thAcoes.style.width = "46px";
  thAcoes.textContent = "";
  tr.appendChild(thAcoes);

  convrstTabelaThead.appendChild(tr);
}

function convrstTotalPaginas() {
  return Math.max(1, Math.ceil(convrstRegistros.length / Number(convrstTamanhoPagina.value)));
}

function convrstProblemaCombinado(indice) {
  const a = convrstProblemasPorIndice[indice];
  const b = convrstDuplicadosPorIndice[indice];
  if (!a && !b) return null;
  return {
    erros: [...(a ? a.erros : []), ...(b ? b.erros : [])],
    avisos: [...(a ? a.avisos : []), ...(b ? b.avisos : [])],
  };
}

function convrstRegistroTemProblema(indice) {
  const p = convrstProblemaCombinado(indice);
  return !!(p && (p.erros.length > 0 || p.avisos.length > 0));
}

function montarLinhaConvrst(registro) {
  const tr = document.createElement("tr");
  tr.dataset.indice = registro.indice;
  const problema = convrstProblemaCombinado(registro.indice);

  const tdLinha = document.createElement("td");
  tdLinha.className = "convvei-td-linha";
  tdLinha.textContent = String(registro.indice);
  tr.appendChild(tdLinha);

  const tdProblema = document.createElement("td");
  tdProblema.className = "convvei-td-problema";
  let icone = "";
  if (problema && problema.erros.length > 0) {
    icone = "🔴";
    tr.classList.add("conversor-edicao-linha-erro");
  } else if (problema && problema.avisos.length > 0) {
    icone = "⚠️";
  } else if (problema) {
    icone = "✓";
  }
  tdProblema.textContent = icone;
  if (problema) {
    const msgs = [...problema.erros.map((e) => `⛔ ${e.mensagem}`), ...problema.avisos.map((a) => `⚠️ ${a.mensagem}`)];
    tr.title = msgs.join("\n");
    tdProblema.title = tr.title;
  }
  tr.appendChild(tdProblema);

  // "duplicado_ssx" (vermelho) e "nao_cadastrado_ssx" (vermelho também —
  // referência que deveria existir na SSX e não existe) vêm de "Verificar na
  // SSX"; "duplicado_planilha" (amarelo) é só dentro da própria planilha.
  const duplicadosPorCampo = {};
  if (problema) {
    const todos = [...problema.erros, ...problema.avisos];
    todos.filter((p) => p.categoria === "duplicado_planilha").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
    todos.filter((p) => p.categoria === "duplicado_ssx" || p.categoria === "nao_cadastrado_ssx").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
  }

  convrstCamposMapeados.forEach((campo) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = registro.dados[campo.chave] || "";
    const duplicado = duplicadosPorCampo[campo.rotulo];
    if (duplicado) {
      input.classList.add((duplicado.categoria === "duplicado_ssx" || duplicado.categoria === "nao_cadastrado_ssx") ? "convcli-campo-duplicado" : "convcli-campo-duplicado-planilha");
      input.title = duplicado.mensagem;
    }
    input.addEventListener("change", async () => {
      registro.dados[campo.chave] = input.value;
      try {
        const r = await fetch("/api/conversor-rastreadores/editar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file_id: convrstFileId, indice: registro.indice, campo: campo.chave, valor: input.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErroConvrst(data.error || "Falha ao salvar a edição.");
        await rodarValidacaoConvrst();
      } catch (err) {
        mostrarErroConvrst(err.message || String(err));
      }
    });
    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "convcli-td-acoes";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-secondary convcli-btn-excluir-linha";
  btnExcluir.textContent = "🗑️";
  btnExcluir.title = "Excluir esta linha";
  btnExcluir.addEventListener("click", () => excluirLinhaConvrst(registro.indice));
  tdAcoes.appendChild(btnExcluir);
  tr.appendChild(tdAcoes);

  return tr;
}

function renderConvrstTabela() {
  const tamanho = Number(convrstTamanhoPagina.value);
  const registrosOrdenados = ordenarConvrstRegistros(convrstRegistros);
  convrstPagina = Math.min(Math.max(1, convrstPagina), convrstTotalPaginas());
  const inicio = (convrstPagina - 1) * tamanho;
  convrstTabelaTbody.innerHTML = "";
  registrosOrdenados.slice(inicio, inicio + tamanho).forEach((r) => convrstTabelaTbody.appendChild(montarLinhaConvrst(r)));
  tornarColunasRedimensionaveis(convrstTabelaElemento, CONVRST_LARGURAS_KEY, { 0: 52, 1: 40 });
  atualizarConvrstGt06Lista();

  convrstPaginacao.innerHTML = "";
  const total = convrstTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = convrstPagina === 1;
    anterior.addEventListener("click", () => { convrstPagina--; renderConvrstTabela(); });
    const info = document.createElement("span");
    info.textContent = `Página ${convrstPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = convrstPagina === total;
    proxima.addEventListener("click", () => { convrstPagina++; renderConvrstTabela(); });
    [anterior, info, proxima].forEach((n) => convrstPaginacao.appendChild(n));
  }
}
convrstTamanhoPagina.addEventListener("change", () => { convrstPagina = 1; renderConvrstTabela(); });

// --- EXCLUIR / ADICIONAR LINHA (Conversor de Rastreadores) ---
async function excluirLinhaConvrst(indice) {
  if (!convrstFileId) return;
  if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
  try {
    const r = await fetch("/api/conversor-rastreadores/excluir-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId, indice }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvrst(data.error || "Falha ao excluir a linha.");
    convrstRegistros = convrstRegistros.filter((r2) => r2.indice !== indice);
    delete convrstDuplicadosPorIndice[indice];
    await rodarValidacaoConvrst();
    mostrarInfoConvrst(`Linha ${indice} excluída.`);
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
  }
}

el("btn-convrst-adicionar-linha").addEventListener("click", async () => {
  if (!convrstFileId) return;
  try {
    const r = await fetch("/api/conversor-rastreadores/adicionar-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvrst(data.error || "Falha ao adicionar a linha.");
    convrstRegistros.push(data.registro);
    convrstOrdenacao = null;
    renderConvrstTabelaCabecalho();
    convrstPagina = convrstTotalPaginas();
    await rodarValidacaoConvrst();
    mostrarInfoConvrst(`Linha ${data.registro.indice} adicionada — preencha os campos.`);
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
  }
});

el("btn-convrst-limpar-vazias").addEventListener("click", async () => {
  if (!convrstFileId) return;
  try {
    const r = await fetch("/api/conversor-rastreadores/limpar-vazias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvrst(data.error || "Falha ao limpar as linhas vazias.");
    convrstRegistros = convrstRegistros.filter((reg) => Object.values(reg.dados).some((v) => (v || "").trim()));
    convrstPagina = 1;
    await rodarValidacaoConvrst();
    mostrarInfoConvrst(data.removidos ? `${data.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
  }
});

// Transformações em massa: roda no servidor sobre TODAS as linhas mapeadas e
// devolve só os registros que mudaram — mesmo padrão de
// rodarTransformacaoConvvei.
async function rodarTransformacaoConvrst(acao, params, montarMensagem) {
  if (!convrstFileId) return;
  try {
    const r = await fetch("/api/conversor-rastreadores/transformar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId, acao, params: params || {} }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvrst(data.error || "Falha ao aplicar a transformação.");
    const porIndice = new Map(data.registros.map((r2) => [r2.indice, r2]));
    convrstRegistros = convrstRegistros.map((r2) => porIndice.get(r2.indice) || r2);
    await rodarValidacaoConvrst();
    mostrarInfoConvrst(montarMensagem ? montarMensagem(data) : `${data.total_alterados} registro(s) alterado(s).`);
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
  }
}

el("btn-convrst-limpar-iccid1").addEventListener("click", () =>
  rodarTransformacaoConvrst("limpar_campo", { campo: "iccid1" }, (data) => `${data.ajustados} ICCID1 limpo(s).`));
el("btn-convrst-limpar-iccid2").addEventListener("click", () =>
  rodarTransformacaoConvrst("limpar_campo", { campo: "iccid2" }, (data) => `${data.ajustados} ICCID2 limpo(s).`));
el("btn-convrst-limpar-imei").addEventListener("click", () =>
  rodarTransformacaoConvrst("limpar_campo", { campo: "imei" }, (data) => `${data.ajustados} IMEI limpo(s).`));

el("btn-convrst-repetir-identificacao-codigo").addEventListener("click", () => {
  rodarTransformacaoConvrst(
    "repetir_campo", { origem: "identificacao", destino: "codigo_integracao" },
    (data) => `${data.repetidos} identificação(ões) repetida(s) em Código de integração.`
  );
});

// "Padrão GT06": a lista de templates distintos usados na planilha
// (considerando TODAS as linhas, não só a página visível — vem de
// convrstRegistros, já carregado inteiro em memória) aparece sozinha, sem
// precisar de um botão "identificar" — atualizarConvrstGt06Lista() é
// chamada a cada renderConvrstTabela() (ou seja, a cada upload/mapeamento/
// transformação/edição/validação). Só mexe no DOM quando a lista de
// templates realmente muda, pra não perder o que já estava marcado nem o
// foco só por causa de troca de página. Mesmo padrão de
// atualizarConvveiGt06Lista (Conversor de Veículos) — aqui sem "slot" de
// rastreador (só existe um "Template"/"Identificação" por linha).
const convrstGt06Vazio = el("convrst-gt06-vazio");
const convrstGt06Lista = el("convrst-gt06-lista");
const convrstGt06AplicarWrap = el("convrst-gt06-aplicar-wrap");
let convrstGt06UltimaListaTemplates = null; // string[] da última renderização
let convrstGt06Marcados = new Set(); // nomes marcados — sobrevive a reconstruções da lista

function resetarConvrstGt06() {
  convrstGt06UltimaListaTemplates = null;
  convrstGt06Marcados = new Set();
  convrstGt06Lista.innerHTML = "";
  convrstGt06Lista.classList.add("hidden");
  convrstGt06AplicarWrap.classList.add("hidden");
  convrstGt06Vazio.classList.remove("hidden");
}

function atualizarConvrstGt06Lista() {
  const templates = convrstValoresDistintos("template");
  const mudou = !convrstGt06UltimaListaTemplates
    || templates.length !== convrstGt06UltimaListaTemplates.length
    || templates.some((t, i) => t !== convrstGt06UltimaListaTemplates[i]);
  if (!mudou) return;
  convrstGt06UltimaListaTemplates = templates;
  convrstGt06Marcados = new Set([...convrstGt06Marcados].filter((t) => templates.includes(t)));

  convrstGt06Lista.innerHTML = "";
  if (templates.length === 0) {
    convrstGt06Lista.classList.add("hidden");
    convrstGt06AplicarWrap.classList.add("hidden");
    convrstGt06Vazio.classList.remove("hidden");
    return;
  }
  templates.forEach((t, i) => {
    const label = document.createElement("label");
    label.className = "convcli-checkbox-inline";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = t;
    input.id = `convrst-gt06-template-${i}`;
    input.checked = convrstGt06Marcados.has(t);
    input.addEventListener("change", () => {
      if (input.checked) convrstGt06Marcados.add(t);
      else convrstGt06Marcados.delete(t);
    });
    label.appendChild(input);
    label.appendChild(document.createTextNode(t));
    convrstGt06Lista.appendChild(label);
  });
  convrstGt06Vazio.classList.add("hidden");
  convrstGt06Lista.classList.remove("hidden");
  convrstGt06AplicarWrap.classList.remove("hidden");
}

function convrstGt06Selecionados() {
  return Array.from(convrstGt06Marcados);
}

el("btn-convrst-gt06-aplicar").addEventListener("click", () => {
  const selecionados = convrstGt06Selecionados();
  if (selecionados.length === 0) {
    return mostrarErroConvrst("Selecione ao menos um template antes de aplicar o padrão GT06.");
  }
  rodarTransformacaoConvrst("aplicar_gt06", { templates: selecionados }, (data) =>
    `${data.ajustados} identificação(ões) e ${data.ajustados_codigo_integracao} código(s) de integração ajustado(s) (zero inicial) para o(s) template(s): ${selecionados.join(", ")}.`);
});

// "Limpar padrão GT06": remove só o 1º zero do início da identificação E do
// código de integração — oposto de "Aplicar padrão GT06". Sem nenhum
// template marcado, vale pra TODOS os templates da lista (ver
// conversor_rastreadores.limpar_padrao_gt06), mas só depois de confirmar —
// ação mais ampla, risco maior de engano.
el("btn-convrst-gt06-limpar").addEventListener("click", () => {
  const selecionados = convrstGt06Selecionados();
  if (selecionados.length === 0) {
    const confirmado = confirm(
      "Nenhum template selecionado. Isso vai remover o zero inicial da identificação e do código de integração de TODOS os templates da lista. Confirma?"
    );
    if (!confirmado) return;
  }
  rodarTransformacaoConvrst("limpar_gt06", { templates: selecionados }, (data) =>
    `${data.ajustados} identificação(ões) e ${data.ajustados_codigo_integracao} código(s) de integração com o zero inicial removido`
    + (selecionados.length ? ` para o(s) template(s): ${selecionados.join(", ")}.` : " (todos os templates)."));
});

// "Preencher pra todas as linhas" — um único handler genérico (acao
// "preencher_campo", igual o backend espera), reaproveitado pelos 3 botões
// de Template/Status/Código do cliente.
function ligarBtnConvrstPreencherTodas(idBotao, idInput, campo, rotuloErro) {
  el(idBotao).addEventListener("click", () => {
    const valor = el(idInput).value.trim();
    if (!valor) return mostrarErroConvrst(`Informe ${rotuloErro} a ser preenchido.`);
    rodarTransformacaoConvrst("preencher_campo", { campo, valor }, (data) =>
      `${data.preenchidos} linha(s) preenchida(s) com "${valor}".`);
  });
}
ligarBtnConvrstPreencherTodas("btn-convrst-preencher-template", "convrst-template-valor", "template", "o template");
ligarBtnConvrstPreencherTodas("btn-convrst-preencher-status", "convrst-status-valor", "status", "o status");
ligarBtnConvrstPreencherTodas("btn-convrst-preencher-cliente", "convrst-cliente-valor", "codigo_integracao_cliente", "o código do cliente");

function renderConvrstResumo(data) {
  convrstResumo.innerHTML = "";
  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.n_ok, label: "Válidos" },
    { valor: data.n_erro, label: "Com erro", clicavel: data.n_erro > 0 },
  ].forEach(({ valor, label, clicavel }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    if (clicavel) {
      tile.classList.add("stat-tile-clicavel");
      tile.title = "Ir para o primeiro registro com erro";
      tile.addEventListener("click", irParaPrimeiroErroConvrst);
    }
    tiles.appendChild(tile);
  });
  convrstResumo.appendChild(tiles);
  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${data.n_ok} de ${data.total} registro(s) válidos para importar.`;
  convrstResumo.appendChild(legenda);
}

function irParaPrimeiroErroConvrst() {
  const ordenados = ordenarConvrstRegistros(convrstRegistros);
  const posicao = ordenados.findIndex((r) => {
    const p = convrstProblemaCombinado(r.indice);
    return p && p.erros.length > 0;
  });
  if (posicao === -1) return;

  const tamanho = Number(convrstTamanhoPagina.value);
  convrstPagina = Math.floor(posicao / tamanho) + 1;
  renderConvrstTabela();

  const indice = ordenados[posicao].indice;
  const tr = convrstTabelaTbody.querySelector(`tr[data-indice="${indice}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: "smooth", block: "center" });
  tr.classList.add("convcli-linha-destacada");
  setTimeout(() => tr.classList.remove("convcli-linha-destacada"), 2200);
}

async function rodarValidacaoConvrst() {
  if (!convrstFileId) return null;
  try {
    const r = await fetch("/api/conversor-rastreadores/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      mostrarErroConvrst(data.error || "Falha ao validar.");
      return null;
    }
    convrstProblemasPorIndice = {};
    data.problemas.forEach((p) => { convrstProblemasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvrstResumo(data);
    renderConvrstTabela();
    return data;
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
    return null;
  }
}
el("btn-convrst-validar").addEventListener("click", () => rodarValidacaoConvrst());

// --- VERIFICAR DUPLICIDADE NA SSX (Conversor de Rastreadores, opcional) ---
const overlayConvrstLogin = el("overlay-convrst-login");
const selectConvrstCredencial = el("convrst-select-credencial");

function renderSelectConvrstCredenciais() {
  selectConvrstCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectConvrstCredencial.appendChild(opt);
  });
}

selectConvrstCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectConvrstCredencial.value);
  if (!cred) return;
  el("convrst-login").value = cred.login;
  el("convrst-senha").value = cred.senha;
  selectConvrstCredencial.value = "";
});

// Callback setado antes de abrir o login, executado 1x depois de autenticar
// e resetado pra null em todo caminho que fecha/reabre o modal — mesmo
// padrão de convcliLoginAoEntrar (ver gotcha nº3 do Conversor de Clientes).
let convrstLoginAoEntrar = null;

el("convrst-login-fechar").addEventListener("click", () => {
  convrstLoginAoEntrar = null;
  overlayConvrstLogin.classList.add("hidden");
});

el("form-convrst-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("convrst-login").value.trim();
  const senha = el("convrst-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-convrst-autenticar");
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
      mostrarErroConvrst(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    convrstSsxOk = true;
    convrstSsxLogin = login;
    convrstSsxBase = extrairNomeBaseDeClaims(data.claims);
    convrstSsxClaimsRaw = data.claims || null;
    convrstAtualizarPillAuth();
    overlayConvrstLogin.classList.add("hidden");
    el("convrst-senha").value = "";
    const aoEntrar = convrstLoginAoEntrar;
    convrstLoginAoEntrar = null;
    if (aoEntrar) return await aoEntrar();
    await rodarVerificacaoDuplicidadeConvrst();
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-convrst-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  convrstSsxOk = false;
  convrstSsxLogin = "";
  convrstSsxBase = "";
  convrstSsxClaimsRaw = null;
  convrstAtualizarPillAuth();
  convrstDuplicadosPorIndice = {};
  renderConvrstTabela();
  mostrarInfoConvrst("Sessão da SSX encerrada.");
});

async function rodarVerificacaoDuplicidadeConvrst() {
  if (!convrstFileId) return null;
  const btn = el("btn-convrst-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-rastreadores/verificar-duplicidade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convrstSsxOk = false;
        convrstAtualizarPillAuth();
        renderSelectConvrstCredenciais();
        overlayConvrstLogin.classList.remove("hidden");
        return null;
      }
      mostrarErroConvrst(data.error || "Falha ao verificar duplicidade na SSX.");
      return null;
    }
    convrstDuplicadosPorIndice = {};
    data.problemas.forEach((p) => { convrstDuplicadosPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvrstTabela();
    mostrarInfoConvrst(
      data.total_duplicados
        ? `${data.total_duplicados} de ${data.total_verificados} registro(s) com possível problema na SSX (duplicata ou referência — template, status, cliente, ICCID — não cadastrada).`
        : `Nenhum problema encontrado entre os ${data.total_verificados} registro(s) verificados (duplicata e referências na SSX).`
    );
    return data;
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar na SSX";
  }
}

el("btn-convrst-verificar-ssx").addEventListener("click", () => {
  if (!convrstFileId) return;
  if (!convrstSsxOk) {
    convrstLoginAoEntrar = null;
    renderSelectConvrstCredenciais();
    overlayConvrstLogin.classList.remove("hidden");
    return;
  }
  rodarVerificacaoDuplicidadeConvrst();
});

// Botão "Templates": lista os Templates e Status de rastreador usados na
// planilha inteira — aparece SEMPRE, direto de convrstRegistros (já em
// memória), sem exigir login. A cor vermelha (⚠ "falta cadastrar") é um
// passo à parte e opcional ("Verificar cadastro na SSX" dentro do modal),
// que só então pede autenticação — mesma sessão/login de "Verificar na SSX"
// (convrstSsxOk/convrstLoginAoEntrar).
const overlayConvrstTemplates = el("overlay-convrst-templates");
const convrstTemplatesListaTemplates = el("convrst-templates-lista-templates");
const convrstTemplatesListaStatus = el("convrst-templates-lista-status");
const convrstTemplatesLegenda = el("convrst-templates-legenda");

function convrstValoresDistintos(chave) {
  const vistos = new Set();
  convrstRegistros.forEach((r) => {
    const valor = (r.dados[chave] || "").trim();
    if (valor) vistos.add(valor);
  });
  return Array.from(vistos).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function renderConvrstTemplatesLista(container, itens) {
  container.innerHTML = "";
  itens.forEach(({ valor, cadastrado }) => {
    const li = document.createElement("li");
    if (cadastrado === false) {
      li.classList.add("convvei-templates-faltando");
      li.textContent = `⚠ ${valor}`;
      li.title = "Falta cadastrar na SSX";
    } else if (cadastrado === true) {
      li.textContent = `✓ ${valor}`;
      li.title = "Já cadastrado na SSX";
    } else {
      li.textContent = valor;
    }
    container.appendChild(li);
  });
}

function renderConvrstTemplatesModal() {
  if (convrstTemplatesResultado) {
    renderConvrstTemplatesLista(convrstTemplatesListaTemplates, convrstTemplatesResultado.templates);
    renderConvrstTemplatesLista(convrstTemplatesListaStatus, convrstTemplatesResultado.status);
    convrstTemplatesLegenda.textContent = "⚠ em vermelho = falta cadastrar na SSX; ✓ = já cadastrado.";
  } else {
    const templates = convrstValoresDistintos("template").map((valor) => ({ valor }));
    const status = convrstValoresDistintos("status").map((valor) => ({ valor }));
    renderConvrstTemplatesLista(convrstTemplatesListaTemplates, templates);
    renderConvrstTemplatesLista(convrstTemplatesListaStatus, status);
    convrstTemplatesLegenda.textContent = 'Valores usados na planilha — clique em "Verificar cadastro na SSX" pra ver o que já está cadastrado.';
  }
}

async function verificarConvrstTemplatesNaSsx() {
  if (!convrstFileId) return;
  const btn = el("btn-convrst-templates-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-rastreadores/listar-templates-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convrstFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convrstSsxOk = false;
        convrstAtualizarPillAuth();
        convrstLoginAoEntrar = verificarConvrstTemplatesNaSsx;
        renderSelectConvrstCredenciais();
        overlayConvrstLogin.classList.remove("hidden");
        return;
      }
      mostrarErroConvrst(data.error || "Falha ao consultar templates/status na SSX.");
      return;
    }
    convrstTemplatesResultado = { templates: data.templates, status: data.status };
    renderConvrstTemplatesModal();
  } catch (err) {
    mostrarErroConvrst(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar cadastro na SSX";
  }
}

el("btn-convrst-templates").addEventListener("click", () => {
  if (!convrstFileId) {
    return mostrarErroConvrst("Carregue e mapeie uma planilha no Conversor de Rastreadores antes.");
  }
  renderConvrstTemplatesModal();
  overlayConvrstTemplates.classList.remove("hidden");
});

el("btn-convrst-templates-verificar-ssx").addEventListener("click", () => {
  if (!convrstSsxOk) {
    convrstLoginAoEntrar = verificarConvrstTemplatesNaSsx;
    renderSelectConvrstCredenciais();
    overlayConvrstLogin.classList.remove("hidden");
    return;
  }
  verificarConvrstTemplatesNaSsx();
});

el("convrst-templates-fechar").addEventListener("click", () => {
  overlayConvrstTemplates.classList.add("hidden");
});

function baixarConvrstArquivo(modo) {
  const a = document.createElement("a");
  a.href = `/api/conversor-rastreadores/exportar/${convrstFileId}/${modo}`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const overlayConvrstBaixarErro = el("overlay-convrst-baixar-erro");
const textoConvrstBaixarErro = el("convrst-baixar-erro-texto");
let resolverConvrstBaixarErro = null;
function fecharConvrstBaixarErro(escolha) {
  overlayConvrstBaixarErro.classList.add("hidden");
  const resolve = resolverConvrstBaixarErro;
  resolverConvrstBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConvrstBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "rastreador não passou" : "rastreadores não passaram";
  textoConvrstBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;
  overlayConvrstBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConvrstBaixarErro = resolve; });
}
el("convrst-baixar-erro-fechar").addEventListener("click", () => fecharConvrstBaixarErro("cancelar"));
el("btn-convrst-baixar-erro-cancelar").addEventListener("click", () => fecharConvrstBaixarErro("cancelar"));
el("btn-convrst-baixar-com-erros").addEventListener("click", () => fecharConvrstBaixarErro("com-erros"));
el("btn-convrst-baixar-sem-erros").addEventListener("click", () => fecharConvrstBaixarErro("sem-erros"));

el("btn-convrst-baixar").addEventListener("click", async () => {
  if (!convrstFileId) return;
  const resultado = await rodarValidacaoConvrst();
  if (!resultado) return;
  if (resultado.n_erro > 0) {
    const escolha = await confirmarConvrstBaixarErro(resultado.n_erro);
    if (escolha === "cancelar") return;
    baixarConvrstArquivo(escolha === "com-erros" ? "todos" : "validos");
  } else {
    baixarConvrstArquivo("todos");
  }
});

el("btn-convrst-importar-api").addEventListener("click", () => {
  if (!convrstFileId) {
    return mostrarErroConvrst("Carregue e mapeie uma planilha no Conversor de Rastreadores antes.");
  }
  if (!convrstSsxOk) {
    convrstLoginAoEntrar = abrirModalImportDeConvrst;
    renderSelectConvrstCredenciais();
    overlayConvrstLogin.classList.remove("hidden");
    return;
  }
  abrirModalImportDeConvrst();
});

// --- CONVERSOR DE SIM CARDS -> SSX ---
// Sub-tela "/ferramentas/conversor-simcards": mesmo fluxo e mesmo molde das
// seções acima — domínio o mais simples da Central de Importação (10 campos,
// nenhum campo de referência a um cadastro que precise já existir na SSX —
// ver conversor_simcards.py), por isso sem botão "Templates" e com
// "Verificar na SSX" checando só duplicidade de ICCID.
const convsimInputArquivo = el("convsim-input-arquivo");
const convsimArquivoNome = el("convsim-arquivo-nome");
const convsimSecaoMapeamento = el("convsim-secao-mapeamento");
const convsimMapaCampos = el("convsim-mapa-campos");
const convsimMapaResumo = el("convsim-mapa-resumo");
const convsimMapaResumoTexto = el("convsim-mapa-resumo-texto");
const convsimMapaDetalhe = el("convsim-mapa-detalhe");
const btnConvsimMapear = el("btn-convsim-mapear");
const convsimSecaoTrabalho = el("convsim-secao-trabalho");
const convsimResumo = el("convsim-resumo");
const convsimTabelaThead = el("convsim-tabela-thead");
const convsimTabelaTbody = el("convsim-tabela-tbody");
const convsimTabelaElemento = convsimTabelaThead.closest("table");
const convsimTamanhoPagina = el("convsim-tamanho-pagina");
const convsimPaginacao = el("convsim-paginacao");
const convsimTabelaArea = el("convsim-tabela-area");
const CONVSIM_LARGURAS_KEY = "larguraColunas_convsimSimcards";

function ajustarAlturaConvsimTabelaArea() {
  if (!convsimTabelaArea || !elConteudoPrincipal) return;
  convsimTabelaArea.style.height = `${elConteudoPrincipal.clientHeight - 24}px`;
}
if (elConteudoPrincipal && window.ResizeObserver) {
  new ResizeObserver(ajustarAlturaConvsimTabelaArea).observe(elConteudoPrincipal);
}
window.addEventListener("resize", ajustarAlturaConvsimTabelaArea);

let convsimFileId = null;
let convsimColunasOrigem = [];
let convsimCampos = [];
let convsimCamposMapeados = [];
let convsimRegistros = [];
let convsimProblemasPorIndice = {};
let convsimDuplicadosPorIndice = {};
let convsimNomeBase = "simcards";
let convsimPagina = 1;
let convsimOrdenacao = null;

let convsimSsxOk = false;
let convsimSsxLogin = "";
let convsimSsxBase = "";
let convsimSsxClaimsRaw = null;

function convsimAtualizarPillAuth() {
  const pill = el("convsim-status-auth");
  const btnLogout = el("btn-convsim-logout-ssx");
  if (convsimSsxOk) {
    pill.textContent = convsimSsxLogin
      ? `Autenticado na SSX (${convsimSsxLogin}${convsimSsxBase ? " — " + convsimSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = convsimSsxClaimsRaw ? JSON.stringify(convsimSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

function limparConvsim() {
  convsimFileId = null;
  convsimColunasOrigem = [];
  convsimCamposMapeados = [];
  convsimRegistros = [];
  convsimProblemasPorIndice = {};
  convsimDuplicadosPorIndice = {};
  convsimSsxOk = false;
  convsimSsxLogin = "";
  convsimSsxBase = "";
  convsimSsxClaimsRaw = null;
  convsimAtualizarPillAuth();
  convsimNomeBase = "simcards";
  convsimPagina = 1;
  convsimOrdenacao = null;
  convsimInputArquivo.value = "";
  convsimArquivoNome.textContent = "Nenhum arquivo selecionado";
  convsimSecaoMapeamento.classList.add("hidden");
  convsimSecaoTrabalho.classList.add("hidden");
  convsimMapaResumo.classList.add("hidden");
  convsimMapaDetalhe.classList.remove("hidden");
  convsimMapaCampos.innerHTML = "";
  convsimResumo.innerHTML = "";
  convsimTabelaThead.innerHTML = "";
  convsimTabelaTbody.innerHTML = "";
  convsimPaginacao.innerHTML = "";
  btnConvsimMapear.disabled = true;
}
limparConvsim();

function mostrarErroConvsim(msg) {
  convsimResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  convsimResumo.appendChild(p);
}

function mostrarInfoConvsim(msg) {
  convsimResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  convsimResumo.appendChild(p);
}

async function carregarConvsimCampos() {
  if (convsimCampos.length) return convsimCampos;
  const r = await fetch("/api/conversor-simcards/campos");
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar os campos da SSX.");
  convsimCampos = data.campos;
  return convsimCampos;
}

function renderConvsimMapaCampos() {
  convsimMapaCampos.innerHTML = "";
  convsimCampos.forEach((campo, i) => {
    const linha = document.createElement("div");
    linha.className = "convcli-mapa-linha";

    const nome = document.createElement("span");
    nome.className = "convcli-mapa-nome";
    const marca = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marca;
    nome.title = campo.rotulo + marca;

    const select = document.createElement("select");
    select.dataset.campo = campo.chave;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "— não mapear —";
    select.appendChild(optVazio);
    convsimColunasOrigem.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (convsimColunasOrigem[i] !== undefined) select.value = convsimColunasOrigem[i];

    linha.appendChild(nome);
    linha.appendChild(select);
    convsimMapaCampos.appendChild(linha);
  });
}

el("btn-convsim-mapear-limpar").addEventListener("click", () => {
  convsimMapaCampos.querySelectorAll("select").forEach((sel) => { sel.value = ""; });
});

el("btn-convsim-mapear-auto").addEventListener("click", () => {
  convsimMapaCampos.querySelectorAll("select").forEach((sel, i) => {
    sel.value = convsimColunasOrigem[i] !== undefined ? convsimColunasOrigem[i] : "";
  });
});

el("btn-convsim-mapa-editar").addEventListener("click", () => {
  convsimMapaResumo.classList.add("hidden");
  convsimMapaDetalhe.classList.remove("hidden");
});

convsimInputArquivo.addEventListener("change", async () => {
  const file = convsimInputArquivo.files[0];
  if (!file) return;
  convsimArquivoNome.textContent = "Enviando...";
  convsimSecaoTrabalho.classList.add("hidden");
  convsimSecaoMapeamento.classList.add("hidden");
  convsimSsxOk = false;
  convsimDuplicadosPorIndice = {};
  convsimAtualizarPillAuth();
  try {
    await carregarConvsimCampos();
    const formData = new FormData();
    formData.append("arquivo", file);
    const r = await fetch("/api/conversor-simcards/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      convsimArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroConvsim(data.error || "Falha ao enviar arquivo.");
    }
    convsimFileId = data.file_id;
    convsimColunasOrigem = data.colunas;
    convsimNomeBase = file.name.replace(/\.(xlsx|xls|csv)$/i, "");
    convsimArquivoNome.textContent = `${file.name} (${data.total_linhas} linha(s))`;
    renderConvsimMapaCampos();
    convsimSecaoMapeamento.classList.remove("hidden");
    btnConvsimMapear.disabled = false;
  } catch (err) {
    convsimArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroConvsim(err.message || String(err));
  }
});

btnConvsimMapear.addEventListener("click", async () => {
  const mapping = {};
  convsimMapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErroConvsim("Mapeie ao menos uma coluna antes de continuar.");
  }
  btnConvsimMapear.disabled = true;
  btnConvsimMapear.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/conversor-simcards/mapear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId, mapping }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvsim(data.error || "Falha ao aplicar o mapeamento.");
    convsimRegistros = data.registros;
    convsimCamposMapeados = convsimCampos.filter((c) => mapping[c.chave]);
    convsimProblemasPorIndice = {};
    convsimDuplicadosPorIndice = {};
    convsimPagina = 1;
    convsimOrdenacao = null;
    convsimSecaoTrabalho.classList.remove("hidden");
    ajustarAlturaConvsimTabelaArea();
    renderConvsimTabelaCabecalho();
    renderConvsimTabela();
    await rodarValidacaoConvsim();

    const n = convsimCamposMapeados.length;
    convsimMapaResumoTexto.textContent = `${n} campo${n === 1 ? "" : "s"} mapeado${n === 1 ? "" : "s"}.`;
    convsimMapaDetalhe.classList.add("hidden");
    convsimMapaResumo.classList.remove("hidden");
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
  } finally {
    btnConvsimMapear.disabled = false;
    btnConvsimMapear.textContent = "Aplicar mapeamento";
  }
});

function convsimValorColuna(registro, chave) {
  if (chave === "indice") return registro.indice;
  if (chave === "problema") return convsimRegistroTemProblema(registro.indice) ? 1 : 0;
  return registro.dados[chave];
}

function ordenarConvsimRegistros(registros) {
  if (!convsimOrdenacao) return registros;
  const { chave, direcao } = convsimOrdenacao;
  return registros.slice().sort((a, b) => {
    const va = valorOrdenavel(convsimValorColuna(a, chave));
    const vb = valorOrdenavel(convsimValorColuna(b, chave));
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

function renderConvsimTabelaCabecalho() {
  convsimTabelaThead.innerHTML = "";
  const tr = document.createElement("tr");

  const criarThOrdenavel = (texto, chave, larguraPadrao) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${larguraPadrao}px`;
    th.textContent = texto;
    if (convsimOrdenacao && convsimOrdenacao.chave === chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = convsimOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = convsimOrdenacao && convsimOrdenacao.chave === chave ? -convsimOrdenacao.direcao : 1;
      convsimOrdenacao = { chave, direcao };
      convsimPagina = 1;
      renderConvsimTabelaCabecalho();
      renderConvsimTabela();
    });
    return th;
  };

  const thLinha = criarThOrdenavel("Linha", "indice", 52);
  thLinha.classList.add("convvei-th-linha");
  tr.appendChild(thLinha);
  const thProblema = criarThOrdenavel("Prob.", "problema", 40);
  thProblema.classList.add("convvei-th-problema");
  tr.appendChild(thProblema);

  convsimCamposMapeados.forEach((campo) => tr.appendChild(criarThOrdenavel(campo.rotulo, campo.chave, 180)));

  const thAcoes = document.createElement("th");
  thAcoes.style.width = "46px";
  thAcoes.textContent = "";
  tr.appendChild(thAcoes);

  convsimTabelaThead.appendChild(tr);
}

function convsimTotalPaginas() {
  return Math.max(1, Math.ceil(convsimRegistros.length / Number(convsimTamanhoPagina.value)));
}

function convsimProblemaCombinado(indice) {
  const a = convsimProblemasPorIndice[indice];
  const b = convsimDuplicadosPorIndice[indice];
  if (!a && !b) return null;
  return {
    erros: [...(a ? a.erros : []), ...(b ? b.erros : [])],
    avisos: [...(a ? a.avisos : []), ...(b ? b.avisos : [])],
  };
}

function convsimRegistroTemProblema(indice) {
  const p = convsimProblemaCombinado(indice);
  return !!(p && (p.erros.length > 0 || p.avisos.length > 0));
}

function montarLinhaConvsim(registro) {
  const tr = document.createElement("tr");
  tr.dataset.indice = registro.indice;
  const problema = convsimProblemaCombinado(registro.indice);

  const tdLinha = document.createElement("td");
  tdLinha.className = "convvei-td-linha";
  tdLinha.textContent = String(registro.indice);
  tr.appendChild(tdLinha);

  const tdProblema = document.createElement("td");
  tdProblema.className = "convvei-td-problema";
  let icone = "";
  if (problema && problema.erros.length > 0) {
    icone = "🔴";
    tr.classList.add("conversor-edicao-linha-erro");
  } else if (problema && problema.avisos.length > 0) {
    icone = "⚠️";
  } else if (problema) {
    icone = "✓";
  }
  tdProblema.textContent = icone;
  if (problema) {
    const msgs = [...problema.erros.map((e) => `⛔ ${e.mensagem}`), ...problema.avisos.map((a) => `⚠️ ${a.mensagem}`)];
    tr.title = msgs.join("\n");
    tdProblema.title = tr.title;
  }
  tr.appendChild(tdProblema);

  const duplicadosPorCampo = {};
  if (problema) {
    const todos = [...problema.erros, ...problema.avisos];
    todos.filter((p) => p.categoria === "duplicado_planilha").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
    todos.filter((p) => p.categoria === "duplicado_ssx").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
  }

  convsimCamposMapeados.forEach((campo) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = registro.dados[campo.chave] || "";
    const duplicado = duplicadosPorCampo[campo.rotulo];
    if (duplicado) {
      input.classList.add(duplicado.categoria === "duplicado_ssx" ? "convcli-campo-duplicado" : "convcli-campo-duplicado-planilha");
      input.title = duplicado.mensagem;
    }
    input.addEventListener("change", async () => {
      registro.dados[campo.chave] = input.value;
      try {
        const r = await fetch("/api/conversor-simcards/editar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file_id: convsimFileId, indice: registro.indice, campo: campo.chave, valor: input.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErroConvsim(data.error || "Falha ao salvar a edição.");
        await rodarValidacaoConvsim();
      } catch (err) {
        mostrarErroConvsim(err.message || String(err));
      }
    });
    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "convcli-td-acoes";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-secondary convcli-btn-excluir-linha";
  btnExcluir.textContent = "🗑️";
  btnExcluir.title = "Excluir esta linha";
  btnExcluir.addEventListener("click", () => excluirLinhaConvsim(registro.indice));
  tdAcoes.appendChild(btnExcluir);
  tr.appendChild(tdAcoes);

  return tr;
}

function renderConvsimTabela() {
  const tamanho = Number(convsimTamanhoPagina.value);
  const registrosOrdenados = ordenarConvsimRegistros(convsimRegistros);
  convsimPagina = Math.min(Math.max(1, convsimPagina), convsimTotalPaginas());
  const inicio = (convsimPagina - 1) * tamanho;
  convsimTabelaTbody.innerHTML = "";
  registrosOrdenados.slice(inicio, inicio + tamanho).forEach((r) => convsimTabelaTbody.appendChild(montarLinhaConvsim(r)));
  tornarColunasRedimensionaveis(convsimTabelaElemento, CONVSIM_LARGURAS_KEY, { 0: 52, 1: 40 });

  convsimPaginacao.innerHTML = "";
  const total = convsimTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = convsimPagina === 1;
    anterior.addEventListener("click", () => { convsimPagina--; renderConvsimTabela(); });
    const info = document.createElement("span");
    info.textContent = `Página ${convsimPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = convsimPagina === total;
    proxima.addEventListener("click", () => { convsimPagina++; renderConvsimTabela(); });
    [anterior, info, proxima].forEach((n) => convsimPaginacao.appendChild(n));
  }
}
convsimTamanhoPagina.addEventListener("change", () => { convsimPagina = 1; renderConvsimTabela(); });

// --- EXCLUIR / ADICIONAR LINHA (Conversor de SIM Cards) ---
async function excluirLinhaConvsim(indice) {
  if (!convsimFileId) return;
  if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
  try {
    const r = await fetch("/api/conversor-simcards/excluir-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId, indice }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvsim(data.error || "Falha ao excluir a linha.");
    convsimRegistros = convsimRegistros.filter((r2) => r2.indice !== indice);
    delete convsimDuplicadosPorIndice[indice];
    await rodarValidacaoConvsim();
    mostrarInfoConvsim(`Linha ${indice} excluída.`);
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
  }
}

el("btn-convsim-adicionar-linha").addEventListener("click", async () => {
  if (!convsimFileId) return;
  try {
    const r = await fetch("/api/conversor-simcards/adicionar-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvsim(data.error || "Falha ao adicionar a linha.");
    convsimRegistros.push(data.registro);
    convsimOrdenacao = null;
    renderConvsimTabelaCabecalho();
    convsimPagina = convsimTotalPaginas();
    await rodarValidacaoConvsim();
    mostrarInfoConvsim(`Linha ${data.registro.indice} adicionada — preencha os campos.`);
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
  }
});

el("btn-convsim-limpar-vazias").addEventListener("click", async () => {
  if (!convsimFileId) return;
  try {
    const r = await fetch("/api/conversor-simcards/limpar-vazias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvsim(data.error || "Falha ao limpar as linhas vazias.");
    convsimRegistros = convsimRegistros.filter((reg) => Object.values(reg.dados).some((v) => (v || "").trim()));
    convsimPagina = 1;
    await rodarValidacaoConvsim();
    mostrarInfoConvsim(data.removidos ? `${data.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
  }
});

async function rodarTransformacaoConvsim(acao, params, montarMensagem) {
  if (!convsimFileId) return;
  try {
    const r = await fetch("/api/conversor-simcards/transformar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId, acao, params: params || {} }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvsim(data.error || "Falha ao aplicar a transformação.");
    const porIndice = new Map(data.registros.map((r2) => [r2.indice, r2]));
    convsimRegistros = convsimRegistros.map((r2) => porIndice.get(r2.indice) || r2);
    await rodarValidacaoConvsim();
    mostrarInfoConvsim(montarMensagem ? montarMensagem(data) : `${data.total_alterados} registro(s) alterado(s).`);
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
  }
}

el("btn-convsim-limpar-iccid").addEventListener("click", () =>
  rodarTransformacaoConvsim("limpar_campo", { campo: "iccid" }, (data) => `${data.ajustados} ICCID limpo(s).`));
el("btn-convsim-ajustar-telefone").addEventListener("click", () => {
  const dddPadrao = el("convsim-ddd-padrao").value.trim() || "55";
  rodarTransformacaoConvsim("ajustar_telefone", { ddd_padrao: dddPadrao }, (data) =>
    `${data.linhas_ajustadas} linha(s) com DDI/DDD do telefone ajustado(s).`);
});

function ligarBtnConvsimPreencherTodas(idBotao, idInput, campo, rotuloErro) {
  el(idBotao).addEventListener("click", () => {
    const valor = el(idInput).value.trim();
    if (!valor) return mostrarErroConvsim(`Informe ${rotuloErro} a ser preenchido.`);
    rodarTransformacaoConvsim("preencher_campo", { campo, valor }, (data) =>
      `${data.preenchidos} linha(s) preenchida(s) com "${valor}".`);
  });
}
ligarBtnConvsimPreencherTodas("btn-convsim-preencher-apn", "convsim-apn-valor", "apn_dominio", "o domínio da APN");
ligarBtnConvsimPreencherTodas("btn-convsim-preencher-corte", "convsim-corte-valor", "dia_corte", "o dia de corte");

function renderConvsimResumo(data) {
  convsimResumo.innerHTML = "";
  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.n_ok, label: "Válidos" },
    { valor: data.n_erro, label: "Com erro", clicavel: data.n_erro > 0 },
  ].forEach(({ valor, label, clicavel }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    if (clicavel) {
      tile.classList.add("stat-tile-clicavel");
      tile.title = "Ir para o primeiro registro com erro";
      tile.addEventListener("click", irParaPrimeiroErroConvsim);
    }
    tiles.appendChild(tile);
  });
  convsimResumo.appendChild(tiles);
  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${data.n_ok} de ${data.total} registro(s) válidos para importar.`;
  convsimResumo.appendChild(legenda);
}

function irParaPrimeiroErroConvsim() {
  const ordenados = ordenarConvsimRegistros(convsimRegistros);
  const posicao = ordenados.findIndex((r) => {
    const p = convsimProblemaCombinado(r.indice);
    return p && p.erros.length > 0;
  });
  if (posicao === -1) return;

  const tamanho = Number(convsimTamanhoPagina.value);
  convsimPagina = Math.floor(posicao / tamanho) + 1;
  renderConvsimTabela();

  const indice = ordenados[posicao].indice;
  const tr = convsimTabelaTbody.querySelector(`tr[data-indice="${indice}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: "smooth", block: "center" });
  tr.classList.add("convcli-linha-destacada");
  setTimeout(() => tr.classList.remove("convcli-linha-destacada"), 2200);
}

async function rodarValidacaoConvsim() {
  if (!convsimFileId) return null;
  try {
    const r = await fetch("/api/conversor-simcards/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      mostrarErroConvsim(data.error || "Falha ao validar.");
      return null;
    }
    convsimProblemasPorIndice = {};
    data.problemas.forEach((p) => { convsimProblemasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvsimResumo(data);
    renderConvsimTabela();
    return data;
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
    return null;
  }
}
el("btn-convsim-validar").addEventListener("click", () => rodarValidacaoConvsim());

// --- VERIFICAR DUPLICIDADE NA SSX (Conversor de SIM Cards, opcional) ---
const overlayConvsimLogin = el("overlay-convsim-login");
const selectConvsimCredencial = el("convsim-select-credencial");

function renderSelectConvsimCredenciais() {
  selectConvsimCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectConvsimCredencial.appendChild(opt);
  });
}

selectConvsimCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectConvsimCredencial.value);
  if (!cred) return;
  el("convsim-login").value = cred.login;
  el("convsim-senha").value = cred.senha;
  selectConvsimCredencial.value = "";
});

let convsimLoginAoEntrar = null;

el("convsim-login-fechar").addEventListener("click", () => {
  convsimLoginAoEntrar = null;
  overlayConvsimLogin.classList.add("hidden");
});

el("form-convsim-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("convsim-login").value.trim();
  const senha = el("convsim-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-convsim-autenticar");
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
      mostrarErroConvsim(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    convsimSsxOk = true;
    convsimSsxLogin = login;
    convsimSsxBase = extrairNomeBaseDeClaims(data.claims);
    convsimSsxClaimsRaw = data.claims || null;
    convsimAtualizarPillAuth();
    overlayConvsimLogin.classList.add("hidden");
    el("convsim-senha").value = "";
    const aoEntrar = convsimLoginAoEntrar;
    convsimLoginAoEntrar = null;
    if (aoEntrar) return await aoEntrar();
    await rodarVerificacaoDuplicidadeConvsim();
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-convsim-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  convsimSsxOk = false;
  convsimSsxLogin = "";
  convsimSsxBase = "";
  convsimSsxClaimsRaw = null;
  convsimAtualizarPillAuth();
  convsimDuplicadosPorIndice = {};
  renderConvsimTabela();
  mostrarInfoConvsim("Sessão da SSX encerrada.");
});

async function rodarVerificacaoDuplicidadeConvsim() {
  if (!convsimFileId) return null;
  const btn = el("btn-convsim-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-simcards/verificar-duplicidade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convsimFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convsimSsxOk = false;
        convsimAtualizarPillAuth();
        renderSelectConvsimCredenciais();
        overlayConvsimLogin.classList.remove("hidden");
        return null;
      }
      mostrarErroConvsim(data.error || "Falha ao verificar duplicidade na SSX.");
      return null;
    }
    convsimDuplicadosPorIndice = {};
    data.problemas.forEach((p) => { convsimDuplicadosPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvsimTabela();
    mostrarInfoConvsim(
      data.total_duplicados
        ? `${data.total_duplicados} de ${data.total_verificados} registro(s) com ICCID já cadastrado na SSX.`
        : `Nenhum ICCID duplicado encontrado entre os ${data.total_verificados} registro(s) verificados.`
    );
    return data;
  } catch (err) {
    mostrarErroConvsim(err.message || String(err));
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar na SSX";
  }
}

el("btn-convsim-verificar-ssx").addEventListener("click", () => {
  if (!convsimFileId) return;
  if (!convsimSsxOk) {
    convsimLoginAoEntrar = null;
    renderSelectConvsimCredenciais();
    overlayConvsimLogin.classList.remove("hidden");
    return;
  }
  rodarVerificacaoDuplicidadeConvsim();
});

function baixarConvsimArquivo(modo) {
  const a = document.createElement("a");
  a.href = `/api/conversor-simcards/exportar/${convsimFileId}/${modo}`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const overlayConvsimBaixarErro = el("overlay-convsim-baixar-erro");
const textoConvsimBaixarErro = el("convsim-baixar-erro-texto");
let resolverConvsimBaixarErro = null;
function fecharConvsimBaixarErro(escolha) {
  overlayConvsimBaixarErro.classList.add("hidden");
  const resolve = resolverConvsimBaixarErro;
  resolverConvsimBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConvsimBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "SIM card não passou" : "SIM cards não passaram";
  textoConvsimBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;
  overlayConvsimBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConvsimBaixarErro = resolve; });
}
el("convsim-baixar-erro-fechar").addEventListener("click", () => fecharConvsimBaixarErro("cancelar"));
el("btn-convsim-baixar-erro-cancelar").addEventListener("click", () => fecharConvsimBaixarErro("cancelar"));
el("btn-convsim-baixar-com-erros").addEventListener("click", () => fecharConvsimBaixarErro("com-erros"));
el("btn-convsim-baixar-sem-erros").addEventListener("click", () => fecharConvsimBaixarErro("sem-erros"));

el("btn-convsim-baixar").addEventListener("click", async () => {
  if (!convsimFileId) return;
  const resultado = await rodarValidacaoConvsim();
  if (!resultado) return;
  if (resultado.n_erro > 0) {
    const escolha = await confirmarConvsimBaixarErro(resultado.n_erro);
    if (escolha === "cancelar") return;
    baixarConvsimArquivo(escolha === "com-erros" ? "todos" : "validos");
  } else {
    baixarConvsimArquivo("todos");
  }
});

el("btn-convsim-importar-api").addEventListener("click", () => {
  if (!convsimFileId) {
    return mostrarErroConvsim("Carregue e mapeie uma planilha no Conversor de SIM Cards antes.");
  }
  if (!convsimSsxOk) {
    convsimLoginAoEntrar = abrirModalImportDeConvsim;
    renderSelectConvsimCredenciais();
    overlayConvsimLogin.classList.remove("hidden");
    return;
  }
  abrirModalImportDeConvsim();
});

// --- CONVERSOR DE COLABORADORES -> SSX ---
// Sub-tela "/ferramentas/conversor-colaboradores": mesmo fluxo e mesmo
// molde das seções acima. Mesmo molde de "CONVERSOR DE RASTREADORES"
// (export .txt + Importar via API + duplicidade/referências combinadas num
// só "Verificar na SSX") — vários botões são diretamente análogos aos do
// Conversor de Clientes (Limpar CPF, Preencher senhas, Preencher pra todas
// as linhas), ver conversor_colaboradores.py.
const convcolInputArquivo = el("convcol-input-arquivo");
const convcolArquivoNome = el("convcol-arquivo-nome");
const convcolSecaoMapeamento = el("convcol-secao-mapeamento");
const convcolMapaCampos = el("convcol-mapa-campos");
const convcolMapaResumo = el("convcol-mapa-resumo");
const convcolMapaResumoTexto = el("convcol-mapa-resumo-texto");
const convcolMapaDetalhe = el("convcol-mapa-detalhe");
const btnConvcolMapear = el("btn-convcol-mapear");
const convcolSecaoTrabalho = el("convcol-secao-trabalho");
const convcolResumo = el("convcol-resumo");
const convcolTabelaThead = el("convcol-tabela-thead");
const convcolTabelaTbody = el("convcol-tabela-tbody");
const convcolTabelaElemento = convcolTabelaThead.closest("table");
const convcolTamanhoPagina = el("convcol-tamanho-pagina");
const convcolPaginacao = el("convcol-paginacao");
const convcolTabelaArea = el("convcol-tabela-area");
const CONVCOL_LARGURAS_KEY = "larguraColunas_convcolColaboradores";

function ajustarAlturaConvcolTabelaArea() {
  if (!convcolTabelaArea || !elConteudoPrincipal) return;
  convcolTabelaArea.style.height = `${elConteudoPrincipal.clientHeight - 24}px`;
}
if (elConteudoPrincipal && window.ResizeObserver) {
  new ResizeObserver(ajustarAlturaConvcolTabelaArea).observe(elConteudoPrincipal);
}
window.addEventListener("resize", ajustarAlturaConvcolTabelaArea);

let convcolFileId = null;
let convcolColunasOrigem = [];
let convcolCampos = [];
let convcolCamposMapeados = [];
let convcolRegistros = [];
let convcolProblemasPorIndice = {};
let convcolDuplicadosPorIndice = {};
let convcolNomeBase = "colaboradores";
let convcolPagina = 1;
let convcolOrdenacao = null;

let convcolSsxOk = false;
let convcolSsxLogin = "";
let convcolSsxBase = "";
let convcolSsxClaimsRaw = null;

function convcolAtualizarPillAuth() {
  const pill = el("convcol-status-auth");
  const btnLogout = el("btn-convcol-logout-ssx");
  if (convcolSsxOk) {
    pill.textContent = convcolSsxLogin
      ? `Autenticado na SSX (${convcolSsxLogin}${convcolSsxBase ? " — " + convcolSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = convcolSsxClaimsRaw ? JSON.stringify(convcolSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

function limparConvcol() {
  convcolFileId = null;
  convcolColunasOrigem = [];
  convcolCamposMapeados = [];
  convcolRegistros = [];
  convcolProblemasPorIndice = {};
  convcolDuplicadosPorIndice = {};
  convcolSsxOk = false;
  convcolSsxLogin = "";
  convcolSsxBase = "";
  convcolSsxClaimsRaw = null;
  convcolAtualizarPillAuth();
  convcolNomeBase = "colaboradores";
  convcolPagina = 1;
  convcolOrdenacao = null;
  convcolInputArquivo.value = "";
  convcolArquivoNome.textContent = "Nenhum arquivo selecionado";
  convcolSecaoMapeamento.classList.add("hidden");
  convcolSecaoTrabalho.classList.add("hidden");
  convcolMapaResumo.classList.add("hidden");
  convcolMapaDetalhe.classList.remove("hidden");
  convcolMapaCampos.innerHTML = "";
  convcolResumo.innerHTML = "";
  convcolTabelaThead.innerHTML = "";
  convcolTabelaTbody.innerHTML = "";
  convcolPaginacao.innerHTML = "";
  btnConvcolMapear.disabled = true;
}
limparConvcol();

function mostrarErroConvcol(msg) {
  convcolResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  convcolResumo.appendChild(p);
}

function mostrarInfoConvcol(msg) {
  convcolResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  convcolResumo.appendChild(p);
}

async function carregarConvcolCampos() {
  if (convcolCampos.length) return convcolCampos;
  const r = await fetch("/api/conversor-colaboradores/campos");
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar os campos da SSX.");
  convcolCampos = data.campos;
  return convcolCampos;
}

function renderConvcolMapaCampos() {
  convcolMapaCampos.innerHTML = "";
  convcolCampos.forEach((campo, i) => {
    const linha = document.createElement("div");
    linha.className = "convcli-mapa-linha";

    const nome = document.createElement("span");
    nome.className = "convcli-mapa-nome";
    const marca = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marca;
    nome.title = campo.rotulo + marca;

    const select = document.createElement("select");
    select.dataset.campo = campo.chave;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "— não mapear —";
    select.appendChild(optVazio);
    convcolColunasOrigem.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (convcolColunasOrigem[i] !== undefined) select.value = convcolColunasOrigem[i];

    linha.appendChild(nome);
    linha.appendChild(select);
    convcolMapaCampos.appendChild(linha);
  });
}

el("btn-convcol-mapear-limpar").addEventListener("click", () => {
  convcolMapaCampos.querySelectorAll("select").forEach((sel) => { sel.value = ""; });
});

el("btn-convcol-mapear-auto").addEventListener("click", () => {
  convcolMapaCampos.querySelectorAll("select").forEach((sel, i) => {
    sel.value = convcolColunasOrigem[i] !== undefined ? convcolColunasOrigem[i] : "";
  });
});

el("btn-convcol-mapa-editar").addEventListener("click", () => {
  convcolMapaResumo.classList.add("hidden");
  convcolMapaDetalhe.classList.remove("hidden");
});

convcolInputArquivo.addEventListener("change", async () => {
  const file = convcolInputArquivo.files[0];
  if (!file) return;
  convcolArquivoNome.textContent = "Enviando...";
  convcolSecaoTrabalho.classList.add("hidden");
  convcolSecaoMapeamento.classList.add("hidden");
  convcolSsxOk = false;
  convcolDuplicadosPorIndice = {};
  convcolAtualizarPillAuth();
  try {
    await carregarConvcolCampos();
    const formData = new FormData();
    formData.append("arquivo", file);
    const r = await fetch("/api/conversor-colaboradores/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      convcolArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroConvcol(data.error || "Falha ao enviar arquivo.");
    }
    convcolFileId = data.file_id;
    convcolColunasOrigem = data.colunas;
    convcolNomeBase = file.name.replace(/\.(xlsx|xls|csv)$/i, "");
    convcolArquivoNome.textContent = `${file.name} (${data.total_linhas} linha(s))`;
    renderConvcolMapaCampos();
    convcolSecaoMapeamento.classList.remove("hidden");
    btnConvcolMapear.disabled = false;
  } catch (err) {
    convcolArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroConvcol(err.message || String(err));
  }
});

btnConvcolMapear.addEventListener("click", async () => {
  const mapping = {};
  convcolMapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErroConvcol("Mapeie ao menos uma coluna antes de continuar.");
  }
  btnConvcolMapear.disabled = true;
  btnConvcolMapear.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/conversor-colaboradores/mapear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId, mapping }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcol(data.error || "Falha ao aplicar o mapeamento.");
    convcolRegistros = data.registros;
    convcolCamposMapeados = convcolCampos.filter((c) => mapping[c.chave]);
    convcolProblemasPorIndice = {};
    convcolDuplicadosPorIndice = {};
    convcolPagina = 1;
    convcolOrdenacao = null;
    convcolSecaoTrabalho.classList.remove("hidden");
    ajustarAlturaConvcolTabelaArea();
    renderConvcolTabelaCabecalho();
    renderConvcolTabela();
    await rodarValidacaoConvcol();

    const n = convcolCamposMapeados.length;
    convcolMapaResumoTexto.textContent = `${n} campo${n === 1 ? "" : "s"} mapeado${n === 1 ? "" : "s"}.`;
    convcolMapaDetalhe.classList.add("hidden");
    convcolMapaResumo.classList.remove("hidden");
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
  } finally {
    btnConvcolMapear.disabled = false;
    btnConvcolMapear.textContent = "Aplicar mapeamento";
  }
});

function convcolValorColuna(registro, chave) {
  if (chave === "indice") return registro.indice;
  if (chave === "problema") return convcolRegistroTemProblema(registro.indice) ? 1 : 0;
  return registro.dados[chave];
}

function ordenarConvcolRegistros(registros) {
  if (!convcolOrdenacao) return registros;
  const { chave, direcao } = convcolOrdenacao;
  return registros.slice().sort((a, b) => {
    const va = valorOrdenavel(convcolValorColuna(a, chave));
    const vb = valorOrdenavel(convcolValorColuna(b, chave));
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

function renderConvcolTabelaCabecalho() {
  convcolTabelaThead.innerHTML = "";
  const tr = document.createElement("tr");

  const criarThOrdenavel = (texto, chave, larguraPadrao) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${larguraPadrao}px`;
    th.textContent = texto;
    if (convcolOrdenacao && convcolOrdenacao.chave === chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = convcolOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = convcolOrdenacao && convcolOrdenacao.chave === chave ? -convcolOrdenacao.direcao : 1;
      convcolOrdenacao = { chave, direcao };
      convcolPagina = 1;
      renderConvcolTabelaCabecalho();
      renderConvcolTabela();
    });
    return th;
  };

  const thLinha = criarThOrdenavel("Linha", "indice", 52);
  thLinha.classList.add("convvei-th-linha");
  tr.appendChild(thLinha);
  const thProblema = criarThOrdenavel("Prob.", "problema", 40);
  thProblema.classList.add("convvei-th-problema");
  tr.appendChild(thProblema);

  convcolCamposMapeados.forEach((campo) => tr.appendChild(criarThOrdenavel(campo.rotulo, campo.chave, 180)));

  const thAcoes = document.createElement("th");
  thAcoes.style.width = "46px";
  thAcoes.textContent = "";
  tr.appendChild(thAcoes);

  convcolTabelaThead.appendChild(tr);
}

function convcolTotalPaginas() {
  return Math.max(1, Math.ceil(convcolRegistros.length / Number(convcolTamanhoPagina.value)));
}

function convcolProblemaCombinado(indice) {
  const a = convcolProblemasPorIndice[indice];
  const b = convcolDuplicadosPorIndice[indice];
  if (!a && !b) return null;
  return {
    erros: [...(a ? a.erros : []), ...(b ? b.erros : [])],
    avisos: [...(a ? a.avisos : []), ...(b ? b.avisos : [])],
  };
}

function convcolRegistroTemProblema(indice) {
  const p = convcolProblemaCombinado(indice);
  return !!(p && (p.erros.length > 0 || p.avisos.length > 0));
}

function montarLinhaConvcol(registro) {
  const tr = document.createElement("tr");
  tr.dataset.indice = registro.indice;
  const problema = convcolProblemaCombinado(registro.indice);

  const tdLinha = document.createElement("td");
  tdLinha.className = "convvei-td-linha";
  tdLinha.textContent = String(registro.indice);
  tr.appendChild(tdLinha);

  const tdProblema = document.createElement("td");
  tdProblema.className = "convvei-td-problema";
  let icone = "";
  if (problema && problema.erros.length > 0) {
    icone = "🔴";
    tr.classList.add("conversor-edicao-linha-erro");
  } else if (problema && problema.avisos.length > 0) {
    icone = "⚠️";
  } else if (problema) {
    icone = "✓";
  }
  tdProblema.textContent = icone;
  if (problema) {
    const msgs = [...problema.erros.map((e) => `⛔ ${e.mensagem}`), ...problema.avisos.map((a) => `⚠️ ${a.mensagem}`)];
    tr.title = msgs.join("\n");
    tdProblema.title = tr.title;
  }
  tr.appendChild(tdProblema);

  const duplicadosPorCampo = {};
  if (problema) {
    const todos = [...problema.erros, ...problema.avisos];
    todos.filter((p) => p.categoria === "duplicado_planilha").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
    todos.filter((p) => p.categoria === "duplicado_ssx" || p.categoria === "nao_cadastrado_ssx").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
  }

  convcolCamposMapeados.forEach((campo) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = registro.dados[campo.chave] || "";
    const duplicado = duplicadosPorCampo[campo.rotulo];
    if (duplicado) {
      input.classList.add((duplicado.categoria === "duplicado_ssx" || duplicado.categoria === "nao_cadastrado_ssx") ? "convcli-campo-duplicado" : "convcli-campo-duplicado-planilha");
      input.title = duplicado.mensagem;
    }
    input.addEventListener("change", async () => {
      registro.dados[campo.chave] = input.value;
      try {
        const r = await fetch("/api/conversor-colaboradores/editar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file_id: convcolFileId, indice: registro.indice, campo: campo.chave, valor: input.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErroConvcol(data.error || "Falha ao salvar a edição.");
        await rodarValidacaoConvcol();
      } catch (err) {
        mostrarErroConvcol(err.message || String(err));
      }
    });
    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "convcli-td-acoes";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-secondary convcli-btn-excluir-linha";
  btnExcluir.textContent = "🗑️";
  btnExcluir.title = "Excluir esta linha";
  btnExcluir.addEventListener("click", () => excluirLinhaConvcol(registro.indice));
  tdAcoes.appendChild(btnExcluir);
  tr.appendChild(tdAcoes);

  return tr;
}

function renderConvcolTabela() {
  const tamanho = Number(convcolTamanhoPagina.value);
  const registrosOrdenados = ordenarConvcolRegistros(convcolRegistros);
  convcolPagina = Math.min(Math.max(1, convcolPagina), convcolTotalPaginas());
  const inicio = (convcolPagina - 1) * tamanho;
  convcolTabelaTbody.innerHTML = "";
  registrosOrdenados.slice(inicio, inicio + tamanho).forEach((r) => convcolTabelaTbody.appendChild(montarLinhaConvcol(r)));
  tornarColunasRedimensionaveis(convcolTabelaElemento, CONVCOL_LARGURAS_KEY, { 0: 52, 1: 40 });

  convcolPaginacao.innerHTML = "";
  const total = convcolTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = convcolPagina === 1;
    anterior.addEventListener("click", () => { convcolPagina--; renderConvcolTabela(); });
    const info = document.createElement("span");
    info.textContent = `Página ${convcolPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = convcolPagina === total;
    proxima.addEventListener("click", () => { convcolPagina++; renderConvcolTabela(); });
    [anterior, info, proxima].forEach((n) => convcolPaginacao.appendChild(n));
  }
}
convcolTamanhoPagina.addEventListener("change", () => { convcolPagina = 1; renderConvcolTabela(); });

// --- EXCLUIR / ADICIONAR LINHA (Conversor de Colaboradores) ---
async function excluirLinhaConvcol(indice) {
  if (!convcolFileId) return;
  if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
  try {
    const r = await fetch("/api/conversor-colaboradores/excluir-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId, indice }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcol(data.error || "Falha ao excluir a linha.");
    convcolRegistros = convcolRegistros.filter((r2) => r2.indice !== indice);
    delete convcolDuplicadosPorIndice[indice];
    await rodarValidacaoConvcol();
    mostrarInfoConvcol(`Linha ${indice} excluída.`);
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
  }
}

el("btn-convcol-adicionar-linha").addEventListener("click", async () => {
  if (!convcolFileId) return;
  try {
    const r = await fetch("/api/conversor-colaboradores/adicionar-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcol(data.error || "Falha ao adicionar a linha.");
    convcolRegistros.push(data.registro);
    convcolOrdenacao = null;
    renderConvcolTabelaCabecalho();
    convcolPagina = convcolTotalPaginas();
    await rodarValidacaoConvcol();
    mostrarInfoConvcol(`Linha ${data.registro.indice} adicionada — preencha os campos.`);
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
  }
});

el("btn-convcol-limpar-vazias").addEventListener("click", async () => {
  if (!convcolFileId) return;
  try {
    const r = await fetch("/api/conversor-colaboradores/limpar-vazias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcol(data.error || "Falha ao limpar as linhas vazias.");
    convcolRegistros = convcolRegistros.filter((reg) => Object.values(reg.dados).some((v) => (v || "").trim()));
    convcolPagina = 1;
    await rodarValidacaoConvcol();
    mostrarInfoConvcol(data.removidos ? `${data.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
  }
});

async function rodarTransformacaoConvcol(acao, params, montarMensagem) {
  if (!convcolFileId) return;
  try {
    const r = await fetch("/api/conversor-colaboradores/transformar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId, acao, params: params || {} }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvcol(data.error || "Falha ao aplicar a transformação.");
    const porIndice = new Map(data.registros.map((r2) => [r2.indice, r2]));
    convcolRegistros = convcolRegistros.map((r2) => porIndice.get(r2.indice) || r2);
    await rodarValidacaoConvcol();
    mostrarInfoConvcol(montarMensagem ? montarMensagem(data) : `${data.total_alterados} registro(s) alterado(s).`);
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
  }
}

// Mesma ideia de conversor_clientes.limpar_cpf_cnpj (botão "Limpar
// CPF/CNPJ"), mas só CPF — backend não devolve contagem própria, mensagem
// padrão de rodarTransformacaoConvcol ("N registro(s) alterado(s).") já
// cobre, mesmo padrão de btn-convcli-limpar-docs.
el("btn-convcol-limpar-cpf").addEventListener("click", () => rodarTransformacaoConvcol("limpar_cpf"));

el("btn-convcol-ajustar-telefone").addEventListener("click", () => {
  const dddPadrao = el("convcol-ddd-padrao").value.trim() || "55";
  rodarTransformacaoConvcol("ajustar_telefone", { ddd_padrao: dddPadrao }, (data) =>
    `${data.linhas_ajustadas} linha(s) com DDI/DDD/Celular ajustado(s).`);
});

// Mesma ideia de conversor_clientes.preencher_senha (botão "Preencher
// senhas"): só preenche quem está vazio, a menos que "Sobrescrever" esteja
// marcado.
el("btn-convcol-preencher-senhas").addEventListener("click", () => {
  const senha = el("convcol-senha-padrao").value;
  const sobrescrever = el("convcol-senha-sobrescrever").checked;
  if (!senha) return mostrarErroConvcol("Informe a senha a ser preenchida.");
  rodarTransformacaoConvcol("preencher_senhas", { senha, sobrescrever }, (data) =>
    `${data.total_alterados} senha(s) preenchida(s).`);
});

// "Preencher pra todas as linhas" — mesmo handler genérico (acao
// "preencher_campo") reaproveitado pelos 3 botões, igual
// ligarBtnConvrstPreencherTodas.
function ligarBtnConvcolPreencherTodas(idBotao, idInput, campo, rotuloErro) {
  el(idBotao).addEventListener("click", () => {
    const valor = el(idInput).value.trim();
    if (!valor) return mostrarErroConvcol(`Informe ${rotuloErro} a ser preenchido.`);
    rodarTransformacaoConvcol("preencher_campo", { campo, valor }, (data) =>
      `${data.preenchidos} linha(s) preenchida(s) com "${valor}".`);
  });
}
ligarBtnConvcolPreencherTodas("btn-convcol-preencher-cargo", "convcol-cargo-valor", "cargo", "o cargo");
ligarBtnConvcolPreencherTodas("btn-convcol-preencher-perfil", "convcol-perfil-acesso-valor", "perfil_acesso", "o perfil de acesso");
ligarBtnConvcolPreencherTodas("btn-convcol-preencher-uo", "convcol-uo-valor", "unidade_organizacional", "a unidade organizacional");

function renderConvcolResumo(data) {
  convcolResumo.innerHTML = "";
  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.n_ok, label: "Válidos" },
    { valor: data.n_erro, label: "Com erro", clicavel: data.n_erro > 0 },
  ].forEach(({ valor, label, clicavel }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    if (clicavel) {
      tile.classList.add("stat-tile-clicavel");
      tile.title = "Ir para o primeiro registro com erro";
      tile.addEventListener("click", irParaPrimeiroErroConvcol);
    }
    tiles.appendChild(tile);
  });
  convcolResumo.appendChild(tiles);
  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${data.n_ok} de ${data.total} registro(s) válidos para importar.`;
  convcolResumo.appendChild(legenda);
}

function irParaPrimeiroErroConvcol() {
  const ordenados = ordenarConvcolRegistros(convcolRegistros);
  const posicao = ordenados.findIndex((r) => {
    const p = convcolProblemaCombinado(r.indice);
    return p && p.erros.length > 0;
  });
  if (posicao === -1) return;

  const tamanho = Number(convcolTamanhoPagina.value);
  convcolPagina = Math.floor(posicao / tamanho) + 1;
  renderConvcolTabela();

  const indice = ordenados[posicao].indice;
  const tr = convcolTabelaTbody.querySelector(`tr[data-indice="${indice}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: "smooth", block: "center" });
  tr.classList.add("convcli-linha-destacada");
  setTimeout(() => tr.classList.remove("convcli-linha-destacada"), 2200);
}

async function rodarValidacaoConvcol() {
  if (!convcolFileId) return null;
  try {
    const r = await fetch("/api/conversor-colaboradores/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      mostrarErroConvcol(data.error || "Falha ao validar.");
      return null;
    }
    convcolProblemasPorIndice = {};
    data.problemas.forEach((p) => { convcolProblemasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvcolResumo(data);
    renderConvcolTabela();
    return data;
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
    return null;
  }
}
el("btn-convcol-validar").addEventListener("click", () => rodarValidacaoConvcol());

// --- VERIFICAR DUPLICIDADE/REFERÊNCIAS NA SSX (Conversor de Colaboradores, opcional) ---
const overlayConvcolLogin = el("overlay-convcol-login");
const selectConvcolCredencial = el("convcol-select-credencial");

function renderSelectConvcolCredenciais() {
  selectConvcolCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectConvcolCredencial.appendChild(opt);
  });
}

selectConvcolCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectConvcolCredencial.value);
  if (!cred) return;
  el("convcol-login").value = cred.login;
  el("convcol-senha").value = cred.senha;
  selectConvcolCredencial.value = "";
});

let convcolLoginAoEntrar = null;

el("convcol-login-fechar").addEventListener("click", () => {
  convcolLoginAoEntrar = null;
  overlayConvcolLogin.classList.add("hidden");
});

el("form-convcol-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("convcol-login").value.trim();
  const senha = el("convcol-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-convcol-autenticar");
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
      mostrarErroConvcol(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    convcolSsxOk = true;
    convcolSsxLogin = login;
    convcolSsxBase = extrairNomeBaseDeClaims(data.claims);
    convcolSsxClaimsRaw = data.claims || null;
    convcolAtualizarPillAuth();
    overlayConvcolLogin.classList.add("hidden");
    el("convcol-senha").value = "";
    const aoEntrar = convcolLoginAoEntrar;
    convcolLoginAoEntrar = null;
    if (aoEntrar) return await aoEntrar();
    await rodarVerificacaoDuplicidadeConvcol();
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-convcol-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  convcolSsxOk = false;
  convcolSsxLogin = "";
  convcolSsxBase = "";
  convcolSsxClaimsRaw = null;
  convcolAtualizarPillAuth();
  convcolDuplicadosPorIndice = {};
  renderConvcolTabela();
  mostrarInfoConvcol("Sessão da SSX encerrada.");
});

async function rodarVerificacaoDuplicidadeConvcol() {
  if (!convcolFileId) return null;
  const btn = el("btn-convcol-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-colaboradores/verificar-duplicidade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convcolFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convcolSsxOk = false;
        convcolAtualizarPillAuth();
        renderSelectConvcolCredenciais();
        overlayConvcolLogin.classList.remove("hidden");
        return null;
      }
      mostrarErroConvcol(data.error || "Falha ao verificar na SSX.");
      return null;
    }
    convcolDuplicadosPorIndice = {};
    data.problemas.forEach((p) => { convcolDuplicadosPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvcolTabela();
    mostrarInfoConvcol(
      data.total_duplicados
        ? `${data.total_duplicados} de ${data.total_verificados} registro(s) com possível problema na SSX (duplicata de código/CPF/login, ou Unidade organizacional/Perfil de acesso não cadastrado).`
        : `Nenhum problema encontrado entre os ${data.total_verificados} registro(s) verificados (duplicata e referências na SSX).`
    );
    return data;
  } catch (err) {
    mostrarErroConvcol(err.message || String(err));
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar na SSX";
  }
}

el("btn-convcol-verificar-ssx").addEventListener("click", () => {
  if (!convcolFileId) return;
  if (!convcolSsxOk) {
    convcolLoginAoEntrar = null;
    renderSelectConvcolCredenciais();
    overlayConvcolLogin.classList.remove("hidden");
    return;
  }
  rodarVerificacaoDuplicidadeConvcol();
});

function baixarConvcolArquivo(modo) {
  const a = document.createElement("a");
  a.href = `/api/conversor-colaboradores/exportar/${convcolFileId}/${modo}`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const overlayConvcolBaixarErro = el("overlay-convcol-baixar-erro");
const textoConvcolBaixarErro = el("convcol-baixar-erro-texto");
let resolverConvcolBaixarErro = null;
function fecharConvcolBaixarErro(escolha) {
  overlayConvcolBaixarErro.classList.add("hidden");
  const resolve = resolverConvcolBaixarErro;
  resolverConvcolBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConvcolBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "colaborador não passou" : "colaboradores não passaram";
  textoConvcolBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;
  overlayConvcolBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConvcolBaixarErro = resolve; });
}
el("convcol-baixar-erro-fechar").addEventListener("click", () => fecharConvcolBaixarErro("cancelar"));
el("btn-convcol-baixar-erro-cancelar").addEventListener("click", () => fecharConvcolBaixarErro("cancelar"));
el("btn-convcol-baixar-com-erros").addEventListener("click", () => fecharConvcolBaixarErro("com-erros"));
el("btn-convcol-baixar-sem-erros").addEventListener("click", () => fecharConvcolBaixarErro("sem-erros"));

el("btn-convcol-baixar").addEventListener("click", async () => {
  if (!convcolFileId) return;
  const resultado = await rodarValidacaoConvcol();
  if (!resultado) return;
  if (resultado.n_erro > 0) {
    const escolha = await confirmarConvcolBaixarErro(resultado.n_erro);
    if (escolha === "cancelar") return;
    baixarConvcolArquivo(escolha === "com-erros" ? "todos" : "validos");
  } else {
    baixarConvcolArquivo("todos");
  }
});

el("btn-convcol-importar-api").addEventListener("click", () => {
  if (!convcolFileId) {
    return mostrarErroConvcol("Carregue e mapeie uma planilha no Conversor de Colaboradores antes.");
  }
  if (!convcolSsxOk) {
    convcolLoginAoEntrar = abrirModalImportDeConvcol;
    renderSelectConvcolCredenciais();
    overlayConvcolLogin.classList.remove("hidden");
    return;
  }
  abrirModalImportDeConvcol();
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

// --- CONVERSOR DE UNIDADES ORGANIZACIONAIS -> SSX ---
// Sub-tela "/ferramentas/conversor-uo": mesmo fluxo e mesmo molde das
// seções acima. ÚNICO conversor sem "Baixar arquivo" — a SSX não tem
// layout de arquivo pra Unidade Organizacional (só
// `OrganizationalUnit/Insert`, confirmado no Swagger) — por isso não há
// overlay de "baixar com erro" nem função de exportar aqui, diferente de
// todos os outros 4 (ver conversor_uo.py).
const convuoInputArquivo = el("convuo-input-arquivo");
const convuoArquivoNome = el("convuo-arquivo-nome");
const convuoSecaoMapeamento = el("convuo-secao-mapeamento");
const convuoMapaCampos = el("convuo-mapa-campos");
const convuoMapaResumo = el("convuo-mapa-resumo");
const convuoMapaResumoTexto = el("convuo-mapa-resumo-texto");
const convuoMapaDetalhe = el("convuo-mapa-detalhe");
const btnConvuoMapear = el("btn-convuo-mapear");
const convuoSecaoTrabalho = el("convuo-secao-trabalho");
const convuoResumo = el("convuo-resumo");
const convuoTabelaThead = el("convuo-tabela-thead");
const convuoTabelaTbody = el("convuo-tabela-tbody");
const convuoTabelaElemento = convuoTabelaThead.closest("table");
const convuoTamanhoPagina = el("convuo-tamanho-pagina");
const convuoPaginacao = el("convuo-paginacao");
const convuoTabelaArea = el("convuo-tabela-area");
const CONVUO_LARGURAS_KEY = "larguraColunas_convuoUnidadesOrganizacionais";

function ajustarAlturaConvuoTabelaArea() {
  if (!convuoTabelaArea || !elConteudoPrincipal) return;
  convuoTabelaArea.style.height = `${elConteudoPrincipal.clientHeight - 24}px`;
}
if (elConteudoPrincipal && window.ResizeObserver) {
  new ResizeObserver(ajustarAlturaConvuoTabelaArea).observe(elConteudoPrincipal);
}
window.addEventListener("resize", ajustarAlturaConvuoTabelaArea);

let convuoFileId = null;
let convuoColunasOrigem = [];
let convuoCampos = [];
let convuoCamposMapeados = [];
let convuoRegistros = [];
let convuoProblemasPorIndice = {};
let convuoDuplicadosPorIndice = {};
let convuoNomeBase = "unidades_organizacionais";
let convuoPagina = 1;
let convuoOrdenacao = null;

let convuoSsxOk = false;
let convuoSsxLogin = "";
let convuoSsxBase = "";
let convuoSsxClaimsRaw = null;

function convuoAtualizarPillAuth() {
  const pill = el("convuo-status-auth");
  const btnLogout = el("btn-convuo-logout-ssx");
  if (convuoSsxOk) {
    pill.textContent = convuoSsxLogin
      ? `Autenticado na SSX (${convuoSsxLogin}${convuoSsxBase ? " — " + convuoSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = convuoSsxClaimsRaw ? JSON.stringify(convuoSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

function limparConvuo() {
  convuoFileId = null;
  convuoColunasOrigem = [];
  convuoCamposMapeados = [];
  convuoRegistros = [];
  convuoProblemasPorIndice = {};
  convuoDuplicadosPorIndice = {};
  convuoSsxOk = false;
  convuoSsxLogin = "";
  convuoSsxBase = "";
  convuoSsxClaimsRaw = null;
  convuoAtualizarPillAuth();
  convuoNomeBase = "unidades_organizacionais";
  convuoPagina = 1;
  convuoOrdenacao = null;
  convuoInputArquivo.value = "";
  convuoArquivoNome.textContent = "Nenhum arquivo selecionado";
  convuoSecaoMapeamento.classList.add("hidden");
  convuoSecaoTrabalho.classList.add("hidden");
  convuoMapaResumo.classList.add("hidden");
  convuoMapaDetalhe.classList.remove("hidden");
  convuoMapaCampos.innerHTML = "";
  convuoResumo.innerHTML = "";
  convuoTabelaThead.innerHTML = "";
  convuoTabelaTbody.innerHTML = "";
  convuoPaginacao.innerHTML = "";
  btnConvuoMapear.disabled = true;
}
limparConvuo();

function mostrarErroConvuo(msg) {
  convuoResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  convuoResumo.appendChild(p);
}

function mostrarInfoConvuo(msg) {
  convuoResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  convuoResumo.appendChild(p);
}

async function carregarConvuoCampos() {
  if (convuoCampos.length) return convuoCampos;
  const r = await fetch("/api/conversor-uo/campos");
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar os campos da SSX.");
  convuoCampos = data.campos;
  return convuoCampos;
}

function renderConvuoMapaCampos() {
  convuoMapaCampos.innerHTML = "";
  convuoCampos.forEach((campo, i) => {
    const linha = document.createElement("div");
    linha.className = "convcli-mapa-linha";

    const nome = document.createElement("span");
    nome.className = "convcli-mapa-nome";
    const marca = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marca;
    nome.title = campo.rotulo + marca;

    const select = document.createElement("select");
    select.dataset.campo = campo.chave;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "— não mapear —";
    select.appendChild(optVazio);
    convuoColunasOrigem.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (convuoColunasOrigem[i] !== undefined) select.value = convuoColunasOrigem[i];

    linha.appendChild(nome);
    linha.appendChild(select);
    convuoMapaCampos.appendChild(linha);
  });
}

el("btn-convuo-mapear-limpar").addEventListener("click", () => {
  convuoMapaCampos.querySelectorAll("select").forEach((sel) => { sel.value = ""; });
});

el("btn-convuo-mapear-auto").addEventListener("click", () => {
  convuoMapaCampos.querySelectorAll("select").forEach((sel, i) => {
    sel.value = convuoColunasOrigem[i] !== undefined ? convuoColunasOrigem[i] : "";
  });
});

el("btn-convuo-mapa-editar").addEventListener("click", () => {
  convuoMapaResumo.classList.add("hidden");
  convuoMapaDetalhe.classList.remove("hidden");
});

convuoInputArquivo.addEventListener("change", async () => {
  const file = convuoInputArquivo.files[0];
  if (!file) return;
  convuoArquivoNome.textContent = "Enviando...";
  convuoSecaoTrabalho.classList.add("hidden");
  convuoSecaoMapeamento.classList.add("hidden");
  convuoSsxOk = false;
  convuoDuplicadosPorIndice = {};
  convuoAtualizarPillAuth();
  try {
    await carregarConvuoCampos();
    const formData = new FormData();
    formData.append("arquivo", file);
    const r = await fetch("/api/conversor-uo/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      convuoArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroConvuo(data.error || "Falha ao enviar arquivo.");
    }
    convuoFileId = data.file_id;
    convuoColunasOrigem = data.colunas;
    convuoNomeBase = file.name.replace(/\.(xlsx|xls|csv)$/i, "");
    convuoArquivoNome.textContent = `${file.name} (${data.total_linhas} linha(s))`;
    renderConvuoMapaCampos();
    convuoSecaoMapeamento.classList.remove("hidden");
    btnConvuoMapear.disabled = false;
  } catch (err) {
    convuoArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroConvuo(err.message || String(err));
  }
});

btnConvuoMapear.addEventListener("click", async () => {
  const mapping = {};
  convuoMapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErroConvuo("Mapeie ao menos uma coluna antes de continuar.");
  }
  btnConvuoMapear.disabled = true;
  btnConvuoMapear.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/conversor-uo/mapear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId, mapping }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvuo(data.error || "Falha ao aplicar o mapeamento.");
    convuoRegistros = data.registros;
    convuoCamposMapeados = convuoCampos.filter((c) => mapping[c.chave]);
    convuoProblemasPorIndice = {};
    convuoDuplicadosPorIndice = {};
    convuoPagina = 1;
    convuoOrdenacao = null;
    convuoSecaoTrabalho.classList.remove("hidden");
    ajustarAlturaConvuoTabelaArea();
    renderConvuoTabelaCabecalho();
    renderConvuoTabela();
    await rodarValidacaoConvuo();

    const n = convuoCamposMapeados.length;
    convuoMapaResumoTexto.textContent = `${n} campo${n === 1 ? "" : "s"} mapeado${n === 1 ? "" : "s"}.`;
    convuoMapaDetalhe.classList.add("hidden");
    convuoMapaResumo.classList.remove("hidden");
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
  } finally {
    btnConvuoMapear.disabled = false;
    btnConvuoMapear.textContent = "Aplicar mapeamento";
  }
});

function convuoValorColuna(registro, chave) {
  if (chave === "indice") return registro.indice;
  if (chave === "problema") return convuoRegistroTemProblema(registro.indice) ? 1 : 0;
  return registro.dados[chave];
}

function ordenarConvuoRegistros(registros) {
  if (!convuoOrdenacao) return registros;
  const { chave, direcao } = convuoOrdenacao;
  return registros.slice().sort((a, b) => {
    const va = valorOrdenavel(convuoValorColuna(a, chave));
    const vb = valorOrdenavel(convuoValorColuna(b, chave));
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

function renderConvuoTabelaCabecalho() {
  convuoTabelaThead.innerHTML = "";
  const tr = document.createElement("tr");

  const criarThOrdenavel = (texto, chave, larguraPadrao) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${larguraPadrao}px`;
    th.textContent = texto;
    if (convuoOrdenacao && convuoOrdenacao.chave === chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = convuoOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = convuoOrdenacao && convuoOrdenacao.chave === chave ? -convuoOrdenacao.direcao : 1;
      convuoOrdenacao = { chave, direcao };
      convuoPagina = 1;
      renderConvuoTabelaCabecalho();
      renderConvuoTabela();
    });
    return th;
  };

  const thLinha = criarThOrdenavel("Linha", "indice", 52);
  thLinha.classList.add("convvei-th-linha");
  tr.appendChild(thLinha);
  const thProblema = criarThOrdenavel("Prob.", "problema", 40);
  thProblema.classList.add("convvei-th-problema");
  tr.appendChild(thProblema);

  convuoCamposMapeados.forEach((campo) => tr.appendChild(criarThOrdenavel(campo.rotulo, campo.chave, 180)));

  const thAcoes = document.createElement("th");
  thAcoes.style.width = "46px";
  thAcoes.textContent = "";
  tr.appendChild(thAcoes);

  convuoTabelaThead.appendChild(tr);
}

function convuoTotalPaginas() {
  return Math.max(1, Math.ceil(convuoRegistros.length / Number(convuoTamanhoPagina.value)));
}

function convuoProblemaCombinado(indice) {
  const a = convuoProblemasPorIndice[indice];
  const b = convuoDuplicadosPorIndice[indice];
  if (!a && !b) return null;
  return {
    erros: [...(a ? a.erros : []), ...(b ? b.erros : [])],
    avisos: [...(a ? a.avisos : []), ...(b ? b.avisos : [])],
  };
}

function convuoRegistroTemProblema(indice) {
  const p = convuoProblemaCombinado(indice);
  return !!(p && (p.erros.length > 0 || p.avisos.length > 0));
}

function montarLinhaConvuo(registro) {
  const tr = document.createElement("tr");
  tr.dataset.indice = registro.indice;
  const problema = convuoProblemaCombinado(registro.indice);

  const tdLinha = document.createElement("td");
  tdLinha.className = "convvei-td-linha";
  tdLinha.textContent = String(registro.indice);
  tr.appendChild(tdLinha);

  const tdProblema = document.createElement("td");
  tdProblema.className = "convvei-td-problema";
  let icone = "";
  if (problema && problema.erros.length > 0) {
    icone = "🔴";
    tr.classList.add("conversor-edicao-linha-erro");
  } else if (problema && problema.avisos.length > 0) {
    icone = "⚠️";
  } else if (problema) {
    icone = "✓";
  }
  tdProblema.textContent = icone;
  if (problema) {
    const msgs = [...problema.erros.map((e) => `⛔ ${e.mensagem}`), ...problema.avisos.map((a) => `⚠️ ${a.mensagem}`)];
    tr.title = msgs.join("\n");
    tdProblema.title = tr.title;
  }
  tr.appendChild(tdProblema);

  const duplicadosPorCampo = {};
  if (problema) {
    const todos = [...problema.erros, ...problema.avisos];
    todos.filter((p) => p.categoria === "duplicado_planilha").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
    todos.filter((p) => p.categoria === "duplicado_ssx").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
  }

  convuoCamposMapeados.forEach((campo) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = registro.dados[campo.chave] || "";
    const duplicado = duplicadosPorCampo[campo.rotulo];
    if (duplicado) {
      input.classList.add(duplicado.categoria === "duplicado_ssx" ? "convcli-campo-duplicado" : "convcli-campo-duplicado-planilha");
      input.title = duplicado.mensagem;
    }
    input.addEventListener("change", async () => {
      registro.dados[campo.chave] = input.value;
      try {
        const r = await fetch("/api/conversor-uo/editar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file_id: convuoFileId, indice: registro.indice, campo: campo.chave, valor: input.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErroConvuo(data.error || "Falha ao salvar a edição.");
        await rodarValidacaoConvuo();
      } catch (err) {
        mostrarErroConvuo(err.message || String(err));
      }
    });
    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "convcli-td-acoes";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-secondary convcli-btn-excluir-linha";
  btnExcluir.textContent = "🗑️";
  btnExcluir.title = "Excluir esta linha";
  btnExcluir.addEventListener("click", () => excluirLinhaConvuo(registro.indice));
  tdAcoes.appendChild(btnExcluir);
  tr.appendChild(tdAcoes);

  return tr;
}

function renderConvuoTabela() {
  const tamanho = Number(convuoTamanhoPagina.value);
  const registrosOrdenados = ordenarConvuoRegistros(convuoRegistros);
  convuoPagina = Math.min(Math.max(1, convuoPagina), convuoTotalPaginas());
  const inicio = (convuoPagina - 1) * tamanho;
  convuoTabelaTbody.innerHTML = "";
  registrosOrdenados.slice(inicio, inicio + tamanho).forEach((r) => convuoTabelaTbody.appendChild(montarLinhaConvuo(r)));
  tornarColunasRedimensionaveis(convuoTabelaElemento, CONVUO_LARGURAS_KEY, { 0: 52, 1: 40 });

  convuoPaginacao.innerHTML = "";
  const total = convuoTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = convuoPagina === 1;
    anterior.addEventListener("click", () => { convuoPagina--; renderConvuoTabela(); });
    const info = document.createElement("span");
    info.textContent = `Página ${convuoPagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = convuoPagina === total;
    proxima.addEventListener("click", () => { convuoPagina++; renderConvuoTabela(); });
    [anterior, info, proxima].forEach((n) => convuoPaginacao.appendChild(n));
  }
}
convuoTamanhoPagina.addEventListener("change", () => { convuoPagina = 1; renderConvuoTabela(); });

// --- EXCLUIR / ADICIONAR LINHA (Conversor de Unidades Organizacionais) ---
async function excluirLinhaConvuo(indice) {
  if (!convuoFileId) return;
  if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
  try {
    const r = await fetch("/api/conversor-uo/excluir-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId, indice }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvuo(data.error || "Falha ao excluir a linha.");
    convuoRegistros = convuoRegistros.filter((r2) => r2.indice !== indice);
    delete convuoDuplicadosPorIndice[indice];
    await rodarValidacaoConvuo();
    mostrarInfoConvuo(`Linha ${indice} excluída.`);
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
  }
}

el("btn-convuo-adicionar-linha").addEventListener("click", async () => {
  if (!convuoFileId) return;
  try {
    const r = await fetch("/api/conversor-uo/adicionar-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvuo(data.error || "Falha ao adicionar a linha.");
    convuoRegistros.push(data.registro);
    convuoOrdenacao = null;
    renderConvuoTabelaCabecalho();
    convuoPagina = convuoTotalPaginas();
    await rodarValidacaoConvuo();
    mostrarInfoConvuo(`Linha ${data.registro.indice} adicionada — preencha os campos.`);
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
  }
});

el("btn-convuo-limpar-vazias").addEventListener("click", async () => {
  if (!convuoFileId) return;
  try {
    const r = await fetch("/api/conversor-uo/limpar-vazias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvuo(data.error || "Falha ao limpar as linhas vazias.");
    convuoRegistros = convuoRegistros.filter((reg) => Object.values(reg.dados).some((v) => (v || "").trim()));
    convuoPagina = 1;
    await rodarValidacaoConvuo();
    mostrarInfoConvuo(data.removidos ? `${data.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
  }
});

async function rodarTransformacaoConvuo(acao, params, montarMensagem) {
  if (!convuoFileId) return;
  try {
    const r = await fetch("/api/conversor-uo/transformar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId, acao, params: params || {} }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvuo(data.error || "Falha ao aplicar a transformação.");
    const porIndice = new Map(data.registros.map((r2) => [r2.indice, r2]));
    convuoRegistros = convuoRegistros.map((r2) => porIndice.get(r2.indice) || r2);
    await rodarValidacaoConvuo();
    mostrarInfoConvuo(montarMensagem ? montarMensagem(data) : `${data.total_alterados} registro(s) alterado(s).`);
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
  }
}

function ligarBtnConvuoPreencherTodas(idBotao, idInput, campo, rotuloErro) {
  el(idBotao).addEventListener("click", () => {
    const valor = el(idInput).value.trim();
    if (!valor) return mostrarErroConvuo(`Informe ${rotuloErro} a ser preenchido.`);
    rodarTransformacaoConvuo("preencher_campo", { campo, valor }, (data) =>
      `${data.preenchidos} linha(s) preenchida(s) com "${valor}".`);
  });
}
ligarBtnConvuoPreencherTodas("btn-convuo-preencher-tipo", "convuo-tipo-valor", "tipo", "o tipo da Unidade Organizacional");
ligarBtnConvuoPreencherTodas("btn-convuo-preencher-cliente", "convuo-cliente-valor", "codigo_integracao_cliente", "o código de integração do cliente");
ligarBtnConvuoPreencherTodas("btn-convuo-preencher-pai", "convuo-pai-valor", "unidade_pai", "o código da Unidade Organizacional pai");

function renderConvuoResumo(data) {
  convuoResumo.innerHTML = "";
  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.n_ok, label: "Válidos" },
    { valor: data.n_erro, label: "Com erro", clicavel: data.n_erro > 0 },
  ].forEach(({ valor, label, clicavel }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    if (clicavel) {
      tile.classList.add("stat-tile-clicavel");
      tile.title = "Ir para o primeiro registro com erro";
      tile.addEventListener("click", irParaPrimeiroErroConvuo);
    }
    tiles.appendChild(tile);
  });
  convuoResumo.appendChild(tiles);
  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${data.n_ok} de ${data.total} registro(s) válidos para importar.`;
  convuoResumo.appendChild(legenda);
}

function irParaPrimeiroErroConvuo() {
  const ordenados = ordenarConvuoRegistros(convuoRegistros);
  const posicao = ordenados.findIndex((r) => {
    const p = convuoProblemaCombinado(r.indice);
    return p && p.erros.length > 0;
  });
  if (posicao === -1) return;

  const tamanho = Number(convuoTamanhoPagina.value);
  convuoPagina = Math.floor(posicao / tamanho) + 1;
  renderConvuoTabela();

  const indice = ordenados[posicao].indice;
  const tr = convuoTabelaTbody.querySelector(`tr[data-indice="${indice}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: "smooth", block: "center" });
  tr.classList.add("convcli-linha-destacada");
  setTimeout(() => tr.classList.remove("convcli-linha-destacada"), 2200);
}

async function rodarValidacaoConvuo() {
  if (!convuoFileId) return null;
  try {
    const r = await fetch("/api/conversor-uo/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      mostrarErroConvuo(data.error || "Falha ao validar.");
      return null;
    }
    convuoProblemasPorIndice = {};
    data.problemas.forEach((p) => { convuoProblemasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvuoResumo(data);
    renderConvuoTabela();
    return data;
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
    return null;
  }
}
el("btn-convuo-validar").addEventListener("click", () => rodarValidacaoConvuo());

// --- VERIFICAR DUPLICIDADE/REFERÊNCIAS NA SSX (Conversor de Unidades Organizacionais, opcional) ---
const overlayConvuoLogin = el("overlay-convuo-login");
const selectConvuoCredencial = el("convuo-select-credencial");

function renderSelectConvuoCredenciais() {
  selectConvuoCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectConvuoCredencial.appendChild(opt);
  });
}

selectConvuoCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectConvuoCredencial.value);
  if (!cred) return;
  el("convuo-login").value = cred.login;
  el("convuo-senha").value = cred.senha;
  selectConvuoCredencial.value = "";
});

let convuoLoginAoEntrar = null;

el("convuo-login-fechar").addEventListener("click", () => {
  convuoLoginAoEntrar = null;
  overlayConvuoLogin.classList.add("hidden");
});

el("form-convuo-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("convuo-login").value.trim();
  const senha = el("convuo-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-convuo-autenticar");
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
      mostrarErroConvuo(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    convuoSsxOk = true;
    convuoSsxLogin = login;
    convuoSsxBase = extrairNomeBaseDeClaims(data.claims);
    convuoSsxClaimsRaw = data.claims || null;
    convuoAtualizarPillAuth();
    overlayConvuoLogin.classList.add("hidden");
    el("convuo-senha").value = "";
    const aoEntrar = convuoLoginAoEntrar;
    convuoLoginAoEntrar = null;
    if (aoEntrar) return await aoEntrar();
    await rodarVerificacaoDuplicidadeConvuo();
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-convuo-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  convuoSsxOk = false;
  convuoSsxLogin = "";
  convuoSsxBase = "";
  convuoSsxClaimsRaw = null;
  convuoAtualizarPillAuth();
  convuoDuplicadosPorIndice = {};
  renderConvuoTabela();
  mostrarInfoConvuo("Sessão da SSX encerrada.");
});

async function rodarVerificacaoDuplicidadeConvuo() {
  if (!convuoFileId) return null;
  const btn = el("btn-convuo-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-uo/verificar-duplicidade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convuoFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convuoSsxOk = false;
        convuoAtualizarPillAuth();
        renderSelectConvuoCredenciais();
        overlayConvuoLogin.classList.remove("hidden");
        return null;
      }
      mostrarErroConvuo(data.error || "Falha ao verificar na SSX.");
      return null;
    }
    convuoDuplicadosPorIndice = {};
    data.problemas.forEach((p) => { convuoDuplicadosPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvuoTabela();
    mostrarInfoConvuo(
      data.total_duplicados
        ? `${data.total_duplicados} de ${data.total_verificados} registro(s) com algum alerta (código já cadastrado, ou Unidade pai/Cliente não encontrados na SSX).`
        : `Nenhum alerta encontrado entre os ${data.total_verificados} registro(s) verificados.`
    );
    return data;
  } catch (err) {
    mostrarErroConvuo(err.message || String(err));
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar na SSX";
  }
}

el("btn-convuo-verificar-ssx").addEventListener("click", () => {
  if (!convuoFileId) return;
  if (!convuoSsxOk) {
    convuoLoginAoEntrar = null;
    renderSelectConvuoCredenciais();
    overlayConvuoLogin.classList.remove("hidden");
    return;
  }
  rodarVerificacaoDuplicidadeConvuo();
});

el("btn-convuo-importar-api").addEventListener("click", () => {
  if (!convuoFileId) {
    return mostrarErroConvuo("Carregue e mapeie uma planilha no Conversor de Unidades Organizacionais antes.");
  }
  if (!convuoSsxOk) {
    convuoLoginAoEntrar = abrirModalImportDeConvuo;
    renderSelectConvuoCredenciais();
    overlayConvuoLogin.classList.remove("hidden");
    return;
  }
  abrirModalImportDeConvuo();
});

// --- CONVERSOR DE ÁREAS -> SSX ---
// Sub-tela "/ferramentas/conversor-areas": mesmo fluxo e mesmo molde das
// seções acima — caminho "via planilha" da importação de Áreas/Rotas/
// Pontos (complementa o Conversor KML -> SSX, 100% client-side, que cobre
// o caminho "via arquivo de mapa"). Não existe "Geography/List" no Swagger
// (só Insert/Update/Delete/ListCategories/ListGroups) — por isso
// "Verificar na SSX" só confere Categoria/Grupo (verificar_referencias_ssx),
// nunca duplicidade de área de verdade, e tem um botão extra
// "Categorias/Grupos" (mesmo padrão do botão "Templates" do Conversor de
// Rastreadores) pra conferir em lote o que falta cadastrar.
const convareInputArquivo = el("convare-input-arquivo");
const convareArquivoNome = el("convare-arquivo-nome");
const convareSecaoMapeamento = el("convare-secao-mapeamento");
const convareMapaCampos = el("convare-mapa-campos");
const convareMapaResumo = el("convare-mapa-resumo");
const convareMapaResumoTexto = el("convare-mapa-resumo-texto");
const convareMapaDetalhe = el("convare-mapa-detalhe");
const btnConvareMapear = el("btn-convare-mapear");
const convareSecaoTrabalho = el("convare-secao-trabalho");
const convareResumo = el("convare-resumo");
const convareTabelaThead = el("convare-tabela-thead");
const convareTabelaTbody = el("convare-tabela-tbody");
const convareTabelaElemento = convareTabelaThead.closest("table");
const convareTamanhoPagina = el("convare-tamanho-pagina");
const convarePaginacao = el("convare-paginacao");
const convareTabelaArea = el("convare-tabela-area");
const CONVARE_LARGURAS_KEY = "larguraColunas_convareAreas";

function ajustarAlturaConvareTabelaArea() {
  if (!convareTabelaArea || !elConteudoPrincipal) return;
  convareTabelaArea.style.height = `${elConteudoPrincipal.clientHeight - 24}px`;
}
if (elConteudoPrincipal && window.ResizeObserver) {
  new ResizeObserver(ajustarAlturaConvareTabelaArea).observe(elConteudoPrincipal);
}
window.addEventListener("resize", ajustarAlturaConvareTabelaArea);

let convareFileId = null;
let convareColunasOrigem = [];
let convareCampos = [];
let convareCamposMapeados = [];
let convareRegistros = [];
let convareProblemasPorIndice = {};
let convareReferenciasPorIndice = {};
let convareNomeBase = "areas";
let convarePagina = 1;
let convareOrdenacao = null;

let convareSsxOk = false;
let convareSsxLogin = "";
let convareSsxBase = "";
let convareSsxClaimsRaw = null;

function convareAtualizarPillAuth() {
  const pill = el("convare-status-auth");
  const btnLogout = el("btn-convare-logout-ssx");
  if (convareSsxOk) {
    pill.textContent = convareSsxLogin
      ? `Autenticado na SSX (${convareSsxLogin}${convareSsxBase ? " — " + convareSsxBase : ""})`
      : "Autenticado na SSX";
    pill.title = convareSsxClaimsRaw ? JSON.stringify(convareSsxClaimsRaw) : "";
    pill.className = "status-pill status-on";
    btnLogout.classList.remove("hidden");
  } else {
    pill.textContent = "Não autenticado na SSX";
    pill.className = "status-pill status-off";
    btnLogout.classList.add("hidden");
  }
}

function limparConvare() {
  convareFileId = null;
  convareColunasOrigem = [];
  convareCamposMapeados = [];
  convareRegistros = [];
  convareProblemasPorIndice = {};
  convareReferenciasPorIndice = {};
  convareSsxOk = false;
  convareSsxLogin = "";
  convareSsxBase = "";
  convareSsxClaimsRaw = null;
  convareAtualizarPillAuth();
  convareNomeBase = "areas";
  convarePagina = 1;
  convareOrdenacao = null;
  convareInputArquivo.value = "";
  convareArquivoNome.textContent = "Nenhum arquivo selecionado";
  convareSecaoMapeamento.classList.add("hidden");
  convareSecaoTrabalho.classList.add("hidden");
  convareMapaResumo.classList.add("hidden");
  convareMapaDetalhe.classList.remove("hidden");
  convareMapaCampos.innerHTML = "";
  convareResumo.innerHTML = "";
  convareTabelaThead.innerHTML = "";
  convareTabelaTbody.innerHTML = "";
  convarePaginacao.innerHTML = "";
  btnConvareMapear.disabled = true;
}
limparConvare();

function mostrarErroConvare(msg) {
  convareResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  convareResumo.appendChild(p);
}

function mostrarInfoConvare(msg) {
  convareResumo.innerHTML = "";
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  convareResumo.appendChild(p);
}

async function carregarConvareCampos() {
  if (convareCampos.length) return convareCampos;
  const r = await fetch("/api/conversor-areas/campos");
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar os campos da SSX.");
  convareCampos = data.campos;
  return convareCampos;
}

function renderConvareMapaCampos() {
  convareMapaCampos.innerHTML = "";
  convareCampos.forEach((campo, i) => {
    const linha = document.createElement("div");
    linha.className = "convcli-mapa-linha";

    const nome = document.createElement("span");
    nome.className = "convcli-mapa-nome";
    const marca = campo.obrigatorio === true ? " *" : campo.obrigatorio === "condicional" ? " (condicional)" : "";
    nome.textContent = campo.rotulo + marca;
    nome.title = campo.rotulo + marca;

    const select = document.createElement("select");
    select.dataset.campo = campo.chave;
    const optVazio = document.createElement("option");
    optVazio.value = "";
    optVazio.textContent = "— não mapear —";
    select.appendChild(optVazio);
    convareColunasOrigem.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = col;
      select.appendChild(opt);
    });
    if (convareColunasOrigem[i] !== undefined) select.value = convareColunasOrigem[i];

    linha.appendChild(nome);
    linha.appendChild(select);
    convareMapaCampos.appendChild(linha);
  });
}

el("btn-convare-mapear-limpar").addEventListener("click", () => {
  convareMapaCampos.querySelectorAll("select").forEach((sel) => { sel.value = ""; });
});

el("btn-convare-mapear-auto").addEventListener("click", () => {
  convareMapaCampos.querySelectorAll("select").forEach((sel, i) => {
    sel.value = convareColunasOrigem[i] !== undefined ? convareColunasOrigem[i] : "";
  });
});

el("btn-convare-mapa-editar").addEventListener("click", () => {
  convareMapaResumo.classList.add("hidden");
  convareMapaDetalhe.classList.remove("hidden");
});

convareInputArquivo.addEventListener("change", async () => {
  const file = convareInputArquivo.files[0];
  if (!file) return;
  convareArquivoNome.textContent = "Enviando...";
  convareSecaoTrabalho.classList.add("hidden");
  convareSecaoMapeamento.classList.add("hidden");
  convareSsxOk = false;
  convareReferenciasPorIndice = {};
  convareAtualizarPillAuth();
  try {
    await carregarConvareCampos();
    const formData = new FormData();
    formData.append("arquivo", file);
    const r = await fetch("/api/conversor-areas/upload", { method: "POST", body: formData });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      convareArquivoNome.textContent = "Nenhum arquivo selecionado";
      return mostrarErroConvare(data.error || "Falha ao enviar arquivo.");
    }
    convareFileId = data.file_id;
    convareColunasOrigem = data.colunas;
    convareNomeBase = file.name.replace(/\.(xlsx|xls|csv)$/i, "");
    convareArquivoNome.textContent = `${file.name} (${data.total_linhas} linha(s))`;
    renderConvareMapaCampos();
    convareSecaoMapeamento.classList.remove("hidden");
    btnConvareMapear.disabled = false;
  } catch (err) {
    convareArquivoNome.textContent = "Nenhum arquivo selecionado";
    mostrarErroConvare(err.message || String(err));
  }
});

btnConvareMapear.addEventListener("click", async () => {
  const mapping = {};
  convareMapaCampos.querySelectorAll("select").forEach((sel) => {
    if (sel.value) mapping[sel.dataset.campo] = sel.value;
  });
  if (Object.keys(mapping).length === 0) {
    return mostrarErroConvare("Mapeie ao menos uma coluna antes de continuar.");
  }
  btnConvareMapear.disabled = true;
  btnConvareMapear.textContent = "Aplicando...";
  try {
    const r = await fetch("/api/conversor-areas/mapear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId, mapping }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvare(data.error || "Falha ao aplicar o mapeamento.");
    convareRegistros = data.registros;
    convareCamposMapeados = convareCampos.filter((c) => mapping[c.chave]);
    convareProblemasPorIndice = {};
    convareReferenciasPorIndice = {};
    convarePagina = 1;
    convareOrdenacao = null;
    convareSecaoTrabalho.classList.remove("hidden");
    ajustarAlturaConvareTabelaArea();
    renderConvareTabelaCabecalho();
    renderConvareTabela();
    await rodarValidacaoConvare();

    const n = convareCamposMapeados.length;
    convareMapaResumoTexto.textContent = `${n} campo${n === 1 ? "" : "s"} mapeado${n === 1 ? "" : "s"}.`;
    convareMapaDetalhe.classList.add("hidden");
    convareMapaResumo.classList.remove("hidden");
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
  } finally {
    btnConvareMapear.disabled = false;
    btnConvareMapear.textContent = "Aplicar mapeamento";
  }
});

function convareValorColuna(registro, chave) {
  if (chave === "indice") return registro.indice;
  if (chave === "problema") return convareRegistroTemProblema(registro.indice) ? 1 : 0;
  return registro.dados[chave];
}

function ordenarConvareRegistros(registros) {
  if (!convareOrdenacao) return registros;
  const { chave, direcao } = convareOrdenacao;
  return registros.slice().sort((a, b) => {
    const va = valorOrdenavel(convareValorColuna(a, chave));
    const vb = valorOrdenavel(convareValorColuna(b, chave));
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

function renderConvareTabelaCabecalho() {
  convareTabelaThead.innerHTML = "";
  const tr = document.createElement("tr");

  const criarThOrdenavel = (texto, chave, larguraPadrao) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.style.width = `${larguraPadrao}px`;
    th.textContent = texto;
    if (convareOrdenacao && convareOrdenacao.chave === chave) {
      const seta = document.createElement("span");
      seta.className = "seta-ordenacao";
      seta.textContent = convareOrdenacao.direcao === 1 ? " ▲" : " ▼";
      th.appendChild(seta);
    }
    th.addEventListener("click", () => {
      const direcao = convareOrdenacao && convareOrdenacao.chave === chave ? -convareOrdenacao.direcao : 1;
      convareOrdenacao = { chave, direcao };
      convarePagina = 1;
      renderConvareTabelaCabecalho();
      renderConvareTabela();
    });
    return th;
  };

  const thLinha = criarThOrdenavel("Linha", "indice", 52);
  thLinha.classList.add("convvei-th-linha");
  tr.appendChild(thLinha);
  const thProblema = criarThOrdenavel("Prob.", "problema", 40);
  thProblema.classList.add("convvei-th-problema");
  tr.appendChild(thProblema);

  convareCamposMapeados.forEach((campo) => tr.appendChild(criarThOrdenavel(campo.rotulo, campo.chave, 180)));

  const thAcoes = document.createElement("th");
  thAcoes.style.width = "46px";
  thAcoes.textContent = "";
  tr.appendChild(thAcoes);

  convareTabelaThead.appendChild(tr);
}

function convareTotalPaginas() {
  return Math.max(1, Math.ceil(convareRegistros.length / Number(convareTamanhoPagina.value)));
}

function convareProblemaCombinado(indice) {
  const a = convareProblemasPorIndice[indice];
  const b = convareReferenciasPorIndice[indice];
  if (!a && !b) return null;
  return {
    erros: [...(a ? a.erros : []), ...(b ? b.erros : [])],
    avisos: [...(a ? a.avisos : []), ...(b ? b.avisos : [])],
  };
}

function convareRegistroTemProblema(indice) {
  const p = convareProblemaCombinado(indice);
  return !!(p && (p.erros.length > 0 || p.avisos.length > 0));
}

function montarLinhaConvare(registro) {
  const tr = document.createElement("tr");
  tr.dataset.indice = registro.indice;
  const problema = convareProblemaCombinado(registro.indice);

  const tdLinha = document.createElement("td");
  tdLinha.className = "convvei-td-linha";
  tdLinha.textContent = String(registro.indice);
  tr.appendChild(tdLinha);

  const tdProblema = document.createElement("td");
  tdProblema.className = "convvei-td-problema";
  let icone = "";
  if (problema && problema.erros.length > 0) {
    icone = "🔴";
    tr.classList.add("conversor-edicao-linha-erro");
  } else if (problema && problema.avisos.length > 0) {
    icone = "⚠️";
  } else if (problema) {
    icone = "✓";
  }
  tdProblema.textContent = icone;
  if (problema) {
    const msgs = [...problema.erros.map((e) => `⛔ ${e.mensagem}`), ...problema.avisos.map((a) => `⚠️ ${a.mensagem}`)];
    tr.title = msgs.join("\n");
    tdProblema.title = tr.title;
  }
  tr.appendChild(tdProblema);

  const duplicadosPorCampo = {};
  if (problema) {
    const todos = [...problema.erros, ...problema.avisos];
    todos.filter((p) => p.categoria === "duplicado_planilha").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
    todos.filter((p) => p.categoria === "duplicado_ssx" || p.categoria === "nao_cadastrado_ssx").forEach((p) => { duplicadosPorCampo[p.campo] = p; });
  }

  convareCamposMapeados.forEach((campo) => {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = registro.dados[campo.chave] || "";
    const duplicado = duplicadosPorCampo[campo.rotulo];
    if (duplicado) {
      input.classList.add((duplicado.categoria === "duplicado_ssx" || duplicado.categoria === "nao_cadastrado_ssx") ? "convcli-campo-duplicado" : "convcli-campo-duplicado-planilha");
      input.title = duplicado.mensagem;
    }
    input.addEventListener("change", async () => {
      registro.dados[campo.chave] = input.value;
      try {
        const r = await fetch("/api/conversor-areas/editar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file_id: convareFileId, indice: registro.indice, campo: campo.chave, valor: input.value }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return mostrarErroConvare(data.error || "Falha ao salvar a edição.");
        await rodarValidacaoConvare();
      } catch (err) {
        mostrarErroConvare(err.message || String(err));
      }
    });
    td.appendChild(input);
    tr.appendChild(td);
  });

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "convcli-td-acoes";
  const btnExcluir = document.createElement("button");
  btnExcluir.type = "button";
  btnExcluir.className = "btn-secondary convcli-btn-excluir-linha";
  btnExcluir.textContent = "🗑️";
  btnExcluir.title = "Excluir esta linha";
  btnExcluir.addEventListener("click", () => excluirLinhaConvare(registro.indice));
  tdAcoes.appendChild(btnExcluir);
  tr.appendChild(tdAcoes);

  return tr;
}

function renderConvareTabela() {
  const tamanho = Number(convareTamanhoPagina.value);
  const registrosOrdenados = ordenarConvareRegistros(convareRegistros);
  convarePagina = Math.min(Math.max(1, convarePagina), convareTotalPaginas());
  const inicio = (convarePagina - 1) * tamanho;
  convareTabelaTbody.innerHTML = "";
  registrosOrdenados.slice(inicio, inicio + tamanho).forEach((r) => convareTabelaTbody.appendChild(montarLinhaConvare(r)));
  tornarColunasRedimensionaveis(convareTabelaElemento, CONVARE_LARGURAS_KEY, { 0: 52, 1: 40 });

  convarePaginacao.innerHTML = "";
  const total = convareTotalPaginas();
  if (total > 1) {
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "btn-secondary";
    anterior.textContent = "‹ Anterior";
    anterior.disabled = convarePagina === 1;
    anterior.addEventListener("click", () => { convarePagina--; renderConvareTabela(); });
    const info = document.createElement("span");
    info.textContent = `Página ${convarePagina} de ${total}`;
    const proxima = document.createElement("button");
    proxima.type = "button";
    proxima.className = "btn-secondary";
    proxima.textContent = "Próxima ›";
    proxima.disabled = convarePagina === total;
    proxima.addEventListener("click", () => { convarePagina++; renderConvareTabela(); });
    [anterior, info, proxima].forEach((n) => convarePaginacao.appendChild(n));
  }
}
convareTamanhoPagina.addEventListener("change", () => { convarePagina = 1; renderConvareTabela(); });

// --- EXCLUIR / ADICIONAR LINHA (Conversor de Áreas) ---
async function excluirLinhaConvare(indice) {
  if (!convareFileId) return;
  if (!confirm(`Excluir a linha ${indice}? Essa ação não pode ser desfeita.`)) return;
  try {
    const r = await fetch("/api/conversor-areas/excluir-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId, indice }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvare(data.error || "Falha ao excluir a linha.");
    convareRegistros = convareRegistros.filter((r2) => r2.indice !== indice);
    delete convareReferenciasPorIndice[indice];
    await rodarValidacaoConvare();
    mostrarInfoConvare(`Linha ${indice} excluída.`);
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
  }
}

el("btn-convare-adicionar-linha").addEventListener("click", async () => {
  if (!convareFileId) return;
  try {
    const r = await fetch("/api/conversor-areas/adicionar-linha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvare(data.error || "Falha ao adicionar a linha.");
    convareRegistros.push(data.registro);
    convareOrdenacao = null;
    renderConvareTabelaCabecalho();
    convarePagina = convareTotalPaginas();
    await rodarValidacaoConvare();
    mostrarInfoConvare(`Linha ${data.registro.indice} adicionada — preencha os campos.`);
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
  }
});

el("btn-convare-limpar-vazias").addEventListener("click", async () => {
  if (!convareFileId) return;
  try {
    const r = await fetch("/api/conversor-areas/limpar-vazias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvare(data.error || "Falha ao limpar as linhas vazias.");
    convareRegistros = convareRegistros.filter((reg) => Object.values(reg.dados).some((v) => (v || "").trim()));
    convarePagina = 1;
    await rodarValidacaoConvare();
    mostrarInfoConvare(data.removidos ? `${data.removidos} linha(s) vazia(s) removida(s).` : "Nenhuma linha vazia encontrada.");
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
  }
});

async function rodarTransformacaoConvare(acao, params, montarMensagem) {
  if (!convareFileId) return;
  try {
    const r = await fetch("/api/conversor-areas/transformar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId, acao, params: params || {} }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroConvare(data.error || "Falha ao aplicar a transformação.");
    const porIndice = new Map(data.registros.map((r2) => [r2.indice, r2]));
    convareRegistros = convareRegistros.map((r2) => porIndice.get(r2.indice) || r2);
    await rodarValidacaoConvare();
    mostrarInfoConvare(montarMensagem ? montarMensagem(data) : `${data.total_alterados} registro(s) alterado(s).`);
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
  }
}

el("btn-convare-fechar-anel").addEventListener("click", () =>
  rodarTransformacaoConvare("fechar_anel", {}, (data) => `${data.fechados} área(s) com o anel fechado.`));

el("btn-convare-padronizar-coordenadas").addEventListener("click", () =>
  rodarTransformacaoConvare("padronizar_coordenadas", {}, (data) =>
    data.padronizados ? `${data.padronizados} linha(s) com coordenadas padronizadas.` : "Todas as coordenadas já estavam no formato padrão."));

el("btn-convare-inverter-latlong").addEventListener("click", () =>
  rodarTransformacaoConvare("inverter_lat_long", {}, (data) =>
    data.invertidos ? `${data.invertidos} linha(s) com a ordem das coordenadas invertida.` : "Nenhuma linha tinha coordenadas pra inverter."));

function ligarBtnConvarePreencherTodas(idBotao, idInput, campo, rotuloErro) {
  el(idBotao).addEventListener("click", () => {
    const valor = el(idInput).value.trim();
    if (!valor) return mostrarErroConvare(`Informe ${rotuloErro} a ser preenchido.`);
    rodarTransformacaoConvare("preencher_campo", { campo, valor }, (data) =>
      `${data.preenchidos} linha(s) preenchida(s) com "${valor}".`);
  });
}
ligarBtnConvarePreencherTodas("btn-convare-preencher-categoria", "convare-categoria-valor", "categoria", "a categoria");
ligarBtnConvarePreencherTodas("btn-convare-preencher-grupo", "convare-grupo-valor", "grupo", "o grupo");

// Tolerância: diferente dos outros preenchimentos em massa, valor vazio é
// uma ação válida (limpa a tolerância de todas as linhas) — pedido
// explícito, já que ela deixa de ser obrigatória quando o Tipo muda de
// Ponto pra Área/Rota.
el("btn-convare-preencher-tolerancia").addEventListener("click", () => {
  const valor = el("convare-tolerancia-valor").value.trim();
  rodarTransformacaoConvare("preencher_campo", { campo: "tolerancia", valor }, (data) =>
    valor ? `${data.preenchidos} linha(s) preenchida(s) com tolerância "${valor}".` : `${data.preenchidos} linha(s) com a tolerância limpa.`);
});

// Cor: escala de cores (CORES_SSX, mesma tabela do manual já usada pelo
// Conversor KML e pelo "Cor do ícone" de Veículos) em vez de pedir pra
// digitar o número de cabeça — mesmo componente visual
// (".conversor-cor-mini-grupo"/".conversor-cor-mini") usado nos dois,
// aqui pra escolher UM valor que vale pra toda a planilha ao clicar
// "Preencher todas" (não por linha).
let convareCorSelecionada = null;
const convareCorSwatches = el("convare-cor-swatches");

function renderConvareCorSwatches() {
  convareCorSwatches.innerHTML = "";
  CORES_SSX.forEach(({ codigo, hex }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "conversor-cor-mini";
    btn.style.background = hex;
    btn.title = `Código ${codigo} (${hex})`;
    btn.textContent = String(codigo);
    if (convareCorSelecionada === codigo) btn.classList.add("selecionada");
    btn.addEventListener("click", () => {
      convareCorSelecionada = convareCorSelecionada === codigo ? null : codigo;
      renderConvareCorSwatches();
    });
    convareCorSwatches.appendChild(btn);
  });
}
renderConvareCorSwatches();

el("btn-convare-preencher-cor").addEventListener("click", () => {
  if (!convareCorSelecionada) return mostrarErroConvare("Selecione uma cor na escala antes de preencher.");
  const valor = String(convareCorSelecionada);
  rodarTransformacaoConvare("preencher_campo", { campo: "cor", valor }, (data) =>
    `${data.preenchidos} linha(s) preenchida(s) com a cor ${valor}.`);
});

function renderConvareResumo(data) {
  convareResumo.innerHTML = "";
  const tiles = document.createElement("div");
  tiles.className = "dashboard-tiles";
  [
    { valor: data.n_ok, label: "Válidos" },
    { valor: data.n_erro, label: "Com erro", clicavel: data.n_erro > 0 },
  ].forEach(({ valor, label, clicavel }) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-valor";
    v.textContent = valor;
    tile.appendChild(l);
    tile.appendChild(v);
    if (clicavel) {
      tile.classList.add("stat-tile-clicavel");
      tile.title = "Ir para o primeiro registro com erro";
      tile.addEventListener("click", irParaPrimeiroErroConvare);
    }
    tiles.appendChild(tile);
  });
  convareResumo.appendChild(tiles);
  const legenda = document.createElement("p");
  legenda.className = "placeholder";
  legenda.textContent = `${data.n_ok} de ${data.total} registro(s) válidos para importar.`;
  convareResumo.appendChild(legenda);
}

function irParaPrimeiroErroConvare() {
  const ordenados = ordenarConvareRegistros(convareRegistros);
  const posicao = ordenados.findIndex((r) => {
    const p = convareProblemaCombinado(r.indice);
    return p && p.erros.length > 0;
  });
  if (posicao === -1) return;

  const tamanho = Number(convareTamanhoPagina.value);
  convarePagina = Math.floor(posicao / tamanho) + 1;
  renderConvareTabela();

  const indice = ordenados[posicao].indice;
  const tr = convareTabelaTbody.querySelector(`tr[data-indice="${indice}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: "smooth", block: "center" });
  tr.classList.add("convcli-linha-destacada");
  setTimeout(() => tr.classList.remove("convcli-linha-destacada"), 2200);
}

async function rodarValidacaoConvare() {
  if (!convareFileId) return null;
  try {
    const r = await fetch("/api/conversor-areas/validar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      mostrarErroConvare(data.error || "Falha ao validar.");
      return null;
    }
    convareProblemasPorIndice = {};
    data.problemas.forEach((p) => { convareProblemasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvareResumo(data);
    renderConvareTabela();
    return data;
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
    return null;
  }
}
el("btn-convare-validar").addEventListener("click", () => rodarValidacaoConvare());

// --- VERIFICAR REFERÊNCIAS NA SSX (Conversor de Áreas, opcional) ---
const overlayConvareLogin = el("overlay-convare-login");
const selectConvareCredencial = el("convare-select-credencial");

function renderSelectConvareCredenciais() {
  selectConvareCredencial.innerHTML = '<option value="">Login salvo...</option>';
  credenciaisCache.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome;
    selectConvareCredencial.appendChild(opt);
  });
}

selectConvareCredencial.addEventListener("change", () => {
  const cred = credenciaisCache.find((c) => c.id === selectConvareCredencial.value);
  if (!cred) return;
  el("convare-login").value = cred.login;
  el("convare-senha").value = cred.senha;
  selectConvareCredencial.value = "";
});

let convareLoginAoEntrar = null;

el("convare-login-fechar").addEventListener("click", () => {
  convareLoginAoEntrar = null;
  overlayConvareLogin.classList.add("hidden");
});

el("form-convare-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const login = el("convare-login").value.trim();
  const senha = el("convare-senha").value;
  if (!login || !senha) return;
  const btn = el("btn-convare-autenticar");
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
      mostrarErroConvare(data.error || "Falha ao autenticar na SSX.");
      return;
    }
    convareSsxOk = true;
    convareSsxLogin = login;
    convareSsxBase = extrairNomeBaseDeClaims(data.claims);
    convareSsxClaimsRaw = data.claims || null;
    convareAtualizarPillAuth();
    overlayConvareLogin.classList.add("hidden");
    el("convare-senha").value = "";
    const aoEntrar = convareLoginAoEntrar;
    convareLoginAoEntrar = null;
    if (aoEntrar) return await aoEntrar();
    await rodarVerificacaoReferenciasConvare();
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

el("btn-convare-logout-ssx").addEventListener("click", async () => {
  await fetch("/api/logout-avulso", { method: "POST" });
  convareSsxOk = false;
  convareSsxLogin = "";
  convareSsxBase = "";
  convareSsxClaimsRaw = null;
  convareAtualizarPillAuth();
  convareReferenciasPorIndice = {};
  renderConvareTabela();
  mostrarInfoConvare("Sessão da SSX encerrada.");
});

async function rodarVerificacaoReferenciasConvare() {
  if (!convareFileId) return null;
  const btn = el("btn-convare-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-areas/verificar-duplicidade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convareSsxOk = false;
        convareAtualizarPillAuth();
        renderSelectConvareCredenciais();
        overlayConvareLogin.classList.remove("hidden");
        return null;
      }
      mostrarErroConvare(data.error || "Falha ao verificar referências na SSX.");
      return null;
    }
    convareReferenciasPorIndice = {};
    data.problemas.forEach((p) => { convareReferenciasPorIndice[p.indice] = { erros: p.erros, avisos: p.avisos }; });
    renderConvareTabela();
    mostrarInfoConvare(
      data.total_duplicados
        ? `${data.total_duplicados} de ${data.total_verificados} registro(s) com Categoria/Grupo ainda não cadastrado na SSX.`
        : `Categoria e Grupo de todos os ${data.total_verificados} registro(s) já estão cadastrados na SSX.`
    );
    return data;
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar na SSX";
  }
}

el("btn-convare-verificar-ssx").addEventListener("click", () => {
  if (!convareFileId) return;
  if (!convareSsxOk) {
    convareLoginAoEntrar = null;
    renderSelectConvareCredenciais();
    overlayConvareLogin.classList.remove("hidden");
    return;
  }
  rodarVerificacaoReferenciasConvare();
});

// Botão "Categorias/Grupos": checklist do que a planilha usa — mesmo
// padrão do botão "Templates" do Conversor de Rastreadores. Aparece
// sempre, direto de convareRegistros (já em memória), sem exigir login; a
// checagem de quem já está cadastrado na SSX é um passo à parte, opcional
// (mesma sessão/login de "Verificar na SSX" — convareSsxOk/convareLoginAoEntrar).
const overlayConvareCategorias = el("overlay-convare-categorias");
const convareCategoriasListaCategorias = el("convare-categorias-lista-categorias");
const convareCategoriasListaGrupos = el("convare-categorias-lista-grupos");
const convareCategoriasLegenda = el("convare-categorias-legenda");
let convareCategoriasResultado = null;

function convareValoresDistintosGrupo() {
  const vistos = new Set();
  convareRegistros.forEach((r) => {
    const valor = (r.dados.grupo || "").trim();
    if (valor) vistos.add(valor);
  });
  return Array.from(vistos).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

// "Categoria" pode ter vários códigos separados por vírgula numa única
// célula (ex.: "COD1,COD2") — cada código conta como um valor distinto,
// mesmo critério de conversor_areas.listar_categorias_e_grupos no backend.
function convareValoresDistintosCategoria() {
  const vistos = new Set();
  convareRegistros.forEach((r) => {
    (r.dados.categoria || "").split(",").forEach((c) => {
      const valor = c.trim();
      if (valor) vistos.add(valor);
    });
  });
  return Array.from(vistos).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function renderConvareCategoriasLista(container, itens) {
  container.innerHTML = "";
  itens.forEach(({ valor, cadastrado }) => {
    const li = document.createElement("li");
    if (cadastrado === false) {
      li.classList.add("convvei-templates-faltando");
      li.textContent = `⚠ ${valor}`;
      li.title = "Falta cadastrar na SSX";
    } else if (cadastrado === true) {
      li.textContent = `✓ ${valor}`;
      li.title = "Já cadastrado na SSX";
    } else {
      li.textContent = valor;
    }
    container.appendChild(li);
  });
}

function renderConvareCategoriasModal() {
  if (convareCategoriasResultado) {
    renderConvareCategoriasLista(convareCategoriasListaCategorias, convareCategoriasResultado.categorias);
    renderConvareCategoriasLista(convareCategoriasListaGrupos, convareCategoriasResultado.grupos);
    convareCategoriasLegenda.textContent = "⚠ em vermelho = falta cadastrar na SSX; ✓ = já cadastrado.";
  } else {
    const categorias = convareValoresDistintosCategoria().map((valor) => ({ valor }));
    const grupos = convareValoresDistintosGrupo().map((valor) => ({ valor }));
    renderConvareCategoriasLista(convareCategoriasListaCategorias, categorias);
    renderConvareCategoriasLista(convareCategoriasListaGrupos, grupos);
    convareCategoriasLegenda.textContent = 'Valores usados na planilha — clique em "Verificar cadastro na SSX" pra ver o que já está cadastrado.';
  }
}

async function verificarConvareCategoriasNaSsx() {
  if (!convareFileId) return;
  const btn = el("btn-convare-categorias-verificar-ssx");
  btn.disabled = true;
  btn.textContent = "Verificando...";
  try {
    const r = await fetch("/api/conversor-areas/listar-categorias-grupos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: convareFileId }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (r.status === 401 || r.status === 409) {
        convareSsxOk = false;
        convareAtualizarPillAuth();
        convareLoginAoEntrar = verificarConvareCategoriasNaSsx;
        renderSelectConvareCredenciais();
        overlayConvareLogin.classList.remove("hidden");
        return;
      }
      mostrarErroConvare(data.error || "Falha ao consultar categorias/grupos na SSX.");
      return;
    }
    convareCategoriasResultado = { categorias: data.categorias, grupos: data.grupos };
    renderConvareCategoriasModal();
  } catch (err) {
    mostrarErroConvare(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Verificar cadastro na SSX";
  }
}

el("btn-convare-categorias").addEventListener("click", () => {
  if (!convareFileId) {
    return mostrarErroConvare("Carregue e mapeie uma planilha no Conversor de Áreas antes.");
  }
  renderConvareCategoriasModal();
  overlayConvareCategorias.classList.remove("hidden");
});

el("btn-convare-categorias-verificar-ssx").addEventListener("click", () => {
  if (!convareSsxOk) {
    convareLoginAoEntrar = verificarConvareCategoriasNaSsx;
    renderSelectConvareCredenciais();
    overlayConvareLogin.classList.remove("hidden");
    return;
  }
  verificarConvareCategoriasNaSsx();
});

el("convare-categorias-fechar").addEventListener("click", () => {
  overlayConvareCategorias.classList.add("hidden");
});

function baixarConvareArquivo(modo) {
  const a = document.createElement("a");
  a.href = `/api/conversor-areas/exportar/${convareFileId}/${modo}`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const overlayConvareBaixarErro = el("overlay-convare-baixar-erro");
const textoConvareBaixarErro = el("convare-baixar-erro-texto");
let resolverConvareBaixarErro = null;
function fecharConvareBaixarErro(escolha) {
  overlayConvareBaixarErro.classList.add("hidden");
  const resolve = resolverConvareBaixarErro;
  resolverConvareBaixarErro = null;
  if (resolve) resolve(escolha);
}
function confirmarConvareBaixarErro(nComErro) {
  const plural = nComErro === 1 ? "área não passou" : "áreas não passaram";
  textoConvareBaixarErro.textContent =
    `${nComErro} ${plural} na validação e podem ser rejeitadas pelo SSX na importação. Baixe só as válidas, ou inclua as com erro pra corrigir depois.`;
  overlayConvareBaixarErro.classList.remove("hidden");
  return new Promise((resolve) => { resolverConvareBaixarErro = resolve; });
}
el("convare-baixar-erro-fechar").addEventListener("click", () => fecharConvareBaixarErro("cancelar"));
el("btn-convare-baixar-erro-cancelar").addEventListener("click", () => fecharConvareBaixarErro("cancelar"));
el("btn-convare-baixar-com-erros").addEventListener("click", () => fecharConvareBaixarErro("com-erros"));
el("btn-convare-baixar-sem-erros").addEventListener("click", () => fecharConvareBaixarErro("sem-erros"));

el("btn-convare-baixar").addEventListener("click", async () => {
  if (!convareFileId) return;
  const resultado = await rodarValidacaoConvare();
  if (!resultado) return;
  if (resultado.n_erro > 0) {
    const escolha = await confirmarConvareBaixarErro(resultado.n_erro);
    if (escolha === "cancelar") return;
    baixarConvareArquivo(escolha === "com-erros" ? "todos" : "validos");
  } else {
    baixarConvareArquivo("todos");
  }
});

el("btn-convare-importar-api").addEventListener("click", () => {
  if (!convareFileId) {
    return mostrarErroConvare("Carregue e mapeie uma planilha no Conversor de Áreas antes.");
  }
  if (!convareSsxOk) {
    convareLoginAoEntrar = abrirModalImportDeConvare;
    renderSelectConvareCredenciais();
    overlayConvareLogin.classList.remove("hidden");
    return;
  }
  abrirModalImportDeConvare();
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

// --- Flag na Ficha (fase 4, 2026-12-05) -------------------------------------
// As ocorrências vêm junto com /api/ficha (implantacao.flags, mais recente
// primeiro). Toda ação usa os componentes da página Flags
// (abrirOcorrenciaFlag / abrirEncerrarFlag) e, no fim, fichaFlagsAtualizar()
// rebusca só as flags e redesenha cabeçalho + Visão Geral.
const FLAG_NIVEIS_ORDEM = ["yellow", "red", "black"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function fichaFlagAberta(implantacao) {
  return ((implantacao && implantacao.flags) || []).find((f) => f.aberta) || null;
}

function fichaFlagTextoResumo(implantacao) {
  const f = fichaFlagAberta(implantacao);
  return f ? `${f.flag} · ${flagDiasTexto(f)}` : "Sem flag";
}

function fichaFlagComCliente(f, implantacao) {
  return { ...f, cliente: { id: implantacao.id, nome: implantacao.cliente, idcentral: implantacao.idcentral } };
}

async function fichaFlagsAtualizar() {
  const atual = fichaClienteAtual;
  if (!atual || !atual.implantacao) return;
  try {
    const { flags } = await flagApi(`/api/clientes/${atual.implantacao.id}/flags`);
    if (fichaClienteAtual !== atual) return; // trocou de cliente nesse meio tempo
    atual.implantacao.flags = flags;
    const aberta = flags.find((f) => f.aberta);
    atual.implantacao.flag = aberta ? aberta.flag : "";
    fichaClienteCache.delete(atual.idcentral);
    const cab = el("ficha-cliente-cabecalho");
    cab.innerHTML = "";
    cab.appendChild(construirFichaHeader(atual.implantacao, atual.migracao, true));
    if (fichaAbaAtual === "geral" || fichaAbaAtual === "historico") mostrarFichaAba(fichaAbaAtual, { semHistorico: true });
  } catch (e) {
    // Silencioso: a ação em si já deu certo; o F5 mostra o estado novo.
  }
}

function fichaAbrirTratativa(f) {
  abrirOcorrenciaFlag(f.id, { aoMudar: fichaFlagsAtualizar });
}

// Tag da flag aberta (clicável, com menu) ou botão discreto "Sinalizar".
function construirFichaFlagCabecalho(implantacao) {
  if (!implantacao || !implantacao.id) return null;
  const aberta = fichaFlagAberta(implantacao);
  const pode = podeOperarFicha();
  if (!aberta && !pode) return null;
  // Cliente cancelado não abre flag nova (o servidor também recusa).
  if (!aberta && implantacao.churn) return null;

  const wrap = document.createElement("span");
  wrap.className = "ficha-header-nova-tarefa-wrap ficha-flag-wrap";
  const btn = document.createElement("button");
  btn.type = "button";
  const menu = document.createElement("div");
  menu.className = "app-menu-dropdown ficha-header-nova-tarefa-menu hidden";
  wrap.append(btn, menu);

  if (aberta) {
    btn.className = `tag-resumo ${classeFlagTag(aberta.flag)} ficha-flag-tag`;
    btn.innerHTML = '<span class="tag-resumo-bolinha"></span><span></span>';
    btn.lastChild.textContent = `${aberta.flag} · ${flagDiasTexto(aberta)}`;
    btn.title = `${FLAGS_STATUS_ROTULO[aberta.status] || aberta.status} · ${aberta.dias_no_status}d no status`;
    menu.setAttribute("role", "menu");
    const fechar = ligarMenuCabecalhoFicha(wrap, btn, menu);
    menu.appendChild(criarItemMenuCabecalhoFicha("Ver tratativa", () => { fechar(); fichaAbrirTratativa(aberta); }));
    if (pode) {
      FLAG_NIVEIS_ORDEM.filter((n) => n !== aberta.nivel).forEach((n) => {
        const subir = FLAG_NIVEIS_ORDEM.indexOf(n) > FLAG_NIVEIS_ORDEM.indexOf(aberta.nivel);
        menu.appendChild(criarItemMenuCabecalhoFicha(`${subir ? "Escalar" : "Rebaixar"} para ${FLAGS_NIVEL_ROTULO[n]}`, async () => {
          fechar();
          try {
            await flagApi(`/api/flags/${aberta.id}/nivel`, "PUT", { nivel: n });
            fichaFlagsAtualizar();
          } catch (e) {
            alert(e.message);
          }
        }));
      });
      menu.appendChild(criarItemMenuCabecalhoFicha("Encerrar flag", () => {
        fechar();
        abrirEncerrarFlag(fichaFlagComCliente(aberta, implantacao), fichaFlagsAtualizar);
      }, "ficha-flag-menu-encerrar"));
    }
    return wrap;
  }

  // Sem flag aberta: "Sinalizar" -> popover com nível + problema (obrigatório).
  btn.className = "btn-ghost btn-sm ficha-flag-sinalizar";
  btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">flag</span><span>Sinalizar</span>';
  btn.title = "Abrir uma flag para este cliente";
  menu.classList.add("ficha-flag-popover");
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", "Sinalizar flag");
  menu.innerHTML = `
    <label class="flags-campo"><span>Nível</span><select>
      <option value="yellow">Yellow</option><option value="red">Red</option><option value="black">Black</option>
    </select></label>
    <label class="flags-campo"><span>Problema</span><textarea rows="3" maxlength="4000" placeholder="Qual é o problema do cliente?"></textarea></label>
    <p class="feed-erro hidden"></p>
    <div class="form-credencial-botoes">
      <button type="button" class="btn-primary btn-sm">Abrir flag</button>
      <button type="button" class="btn-ghost btn-sm">Cancelar</button>
    </div>`;
  const fechar = ligarMenuCabecalhoFicha(wrap, btn, menu);
  const [sel] = menu.getElementsByTagName("select");
  const [txt] = menu.getElementsByTagName("textarea");
  const erro = menu.querySelector(".feed-erro");
  const [btnAbrir, btnCancelar] = menu.querySelectorAll(".form-credencial-botoes button");
  btn.addEventListener("click", () => setTimeout(() => txt.focus(), 0));
  btnCancelar.addEventListener("click", () => fechar());
  btnAbrir.addEventListener("click", async () => {
    erro.classList.add("hidden");
    btnAbrir.disabled = true;
    try {
      // Sem "acompanhantes": o servidor sugere o supervisor da fase.
      await flagApi("/api/flags", "POST", { cliente_id: implantacao.id, nivel: sel.value, problema: txt.value });
      fechar();
      fichaFlagsAtualizar();
    } catch (e) {
      erro.textContent = e.message;
      erro.classList.remove("hidden");
    } finally {
      btnAbrir.disabled = false;
    }
  });
  return wrap;
}

// Tag "Cancelado em dd/mm/aaaa" (cliente com churn), clicável, no mesmo
// padrão da tag da flag. Sem aba nova na Ficha (decisão 2026-12-05).
function construirFichaChurnCabecalho(implantacao) {
  const churn = implantacao && implantacao.churn;
  if (!churn) return null;
  const pode = podeOperarFicha();

  const wrap = document.createElement("span");
  wrap.className = "ficha-header-nova-tarefa-wrap ficha-flag-wrap";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tag-resumo tag-cancelado ficha-flag-tag";
  btn.textContent = `Cancelado em ${formatarDataBRSimples(churn.data_saida) || churn.data_saida}`;
  const motivo = String(churn.motivo_cancelamento || "");
  btn.title = [churn.tipo && `Fase: ${churn.tipo}`, motivo && `Motivo: ${motivo.length > 200 ? `${motivo.slice(0, 200)}…` : motivo}`]
    .filter(Boolean).join("\n");
  const menu = document.createElement("div");
  menu.className = "app-menu-dropdown ficha-header-nova-tarefa-menu hidden";
  menu.setAttribute("role", "menu");
  wrap.append(btn, menu);

  const fechar = ligarMenuCabecalhoFicha(wrap, btn, menu);
  menu.appendChild(criarItemMenuCabecalhoFicha(pode ? "Ver / editar" : "Ver detalhes", () => {
    fechar();
    abrirFormularioChurn(implantacao.id, { aoSalvar: fichaRecarregarAposChurn });
  }));
  if (pode) {
    menu.appendChild(criarItemMenuCabecalhoFicha("Desfazer cancelamento", () => {
      fechar();
      desfazerChurn(implantacao.id, implantacao.cliente, fichaRecarregarAposChurn);
    }, "app-menu-perigo"));
  }
  return wrap;
}

function flagMesAno(iso) {
  const d = new Date(iso);
  return `${MESES_CURTOS[d.getMonth()]}/${d.getFullYear()}`;
}

// Painel da Visão Geral: flag aberta -> card na cor do nível; só histórico ->
// linha discreta; nunca teve -> nada.
function construirFichaFlagsPainel(implantacao) {
  const flags = (implantacao && implantacao.flags) || [];
  if (!flags.length) return null;
  const aberta = fichaFlagAberta(implantacao);

  if (!aberta) {
    const ultima = flags[0];
    const linha = document.createElement("p");
    linha.className = "ficha-flag-historico-linha";
    linha.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">flag</span><span></span>';
    const qtd = `${flags.length} ocorrência${flags.length === 1 ? "" : "s"}`;
    const desfecho = FLAGS_DESFECHO_ROTULO[ultima.desfecho] || ultima.desfecho;
    linha.lastChild.textContent = `Histórico de flags: ${qtd} · última ${FLAGS_NIVEL_ROTULO[ultima.nivel]} em ${flagMesAno(ultima.aberta_em)} (${desfecho})`;
    const ver = document.createElement("button");
    ver.type = "button";
    ver.className = "btn-link-inline";
    ver.textContent = "ver";
    ver.addEventListener("click", () => abrirListaFlagsFicha(implantacao));
    linha.appendChild(ver);
    return linha;
  }

  const card = document.createElement("section");
  card.className = `ficha-flag-painel ficha-flag-painel-${aberta.nivel}`;
  const topo = document.createElement("div");
  topo.className = "ficha-flag-painel-topo";
  const titulo = document.createElement("strong");
  titulo.textContent = `${aberta.flag} · ${flagDiasTexto(aberta)} em flag`;
  const status = document.createElement("span");
  status.className = "ficha-flag-painel-status";
  status.textContent = `${FLAGS_STATUS_ROTULO[aberta.status] || aberta.status} há ${aberta.dias_no_status}d`;
  topo.append(flagBadge(aberta.nivel), titulo, status);

  const problema = document.createElement("p");
  problema.className = "ficha-flag-painel-problema";
  problema.textContent = aberta.problema;

  const rodape = document.createElement("div");
  rodape.className = "ficha-flag-painel-rodape";
  const resp = document.createElement("span");
  resp.textContent = `Responsável: ${aberta.responsavel_nome || "—"}`;
  rodape.appendChild(resp);
  const acoes = document.createElement("div");
  acoes.className = "ficha-flag-painel-acoes";
  if (flags.length > 1) {
    const hist = document.createElement("button");
    hist.type = "button";
    hist.className = "btn-ghost btn-sm";
    hist.textContent = `Histórico (${flags.length})`;
    hist.addEventListener("click", () => abrirListaFlagsFicha(implantacao));
    acoes.appendChild(hist);
  }
  const ver = document.createElement("button");
  ver.type = "button";
  ver.className = "btn-secondary btn-sm";
  ver.textContent = "Ver tratativa";
  ver.addEventListener("click", () => fichaAbrirTratativa(aberta));
  acoes.appendChild(ver);
  rodape.appendChild(acoes);

  card.append(topo, problema, rodape);
  return card;
}

// Várias ocorrências -> lista primeiro, depois o detalhe; uma só -> direto.
function abrirListaFlagsFicha(implantacao) {
  const flags = (implantacao && implantacao.flags) || [];
  if (flags.length === 1) return fichaAbrirTratativa(flags[0]);
  el("flag-lista-titulo").textContent = `Flags · ${implantacao.cliente}`;
  const lista = el("flag-lista");
  lista.innerHTML = "";
  flags.forEach((f) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "flag-lista-item";
    const info = document.createElement("span");
    info.className = "flag-lista-info";
    const periodo = f.aberta
      ? `Aberta desde ${f.data_aproximada ? "~" : ""}${flagDataBR(f.aberta_em)} · ${flagDiasTexto(f)}`
      : `${f.data_aproximada ? "~" : ""}${flagDataBR(f.aberta_em)} → ${flagDataBR(f.encerrada_em)} · ${flagDiasTexto(f)}`;
    const estado = f.aberta ? (FLAGS_STATUS_ROTULO[f.status] || f.status) : (FLAGS_DESFECHO_ROTULO[f.desfecho] || f.desfecho);
    info.innerHTML = "<strong></strong><small></small>";
    info.firstChild.textContent = f.problema;
    info.lastChild.textContent = `${periodo} · ${estado}`;
    b.append(flagBadge(f.nivel), info);
    b.addEventListener("click", () => {
      el("overlay-flag-lista").classList.add("hidden");
      fichaAbrirTratativa(f);
    });
    li.appendChild(b);
    lista.appendChild(li);
  });
  el("overlay-flag-lista").classList.remove("hidden");
}

el("flag-lista-fechar").addEventListener("click", () => el("overlay-flag-lista").classList.add("hidden"));
el("overlay-flag-lista").addEventListener("keydown", (e) => { if (e.key === "Escape") el("overlay-flag-lista").classList.add("hidden"); });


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

// Voltar/Avançar do navegador: não empurra uma URL nova, só reflete a que já
// está na barra de endereço (ou o estado salvo no pushState, se houver).
window.addEventListener("popstate", (e) => {
  const resolvido = resolverCaminho(window.location.pathname);
  const estado = e.state && e.state.tela ? e.state : {};
  const sub = resolvido.tela === "ficha" ? (resolvido.sub || estado.sub) : estado.sub;
  if (resolvido.tela === "ficha"
    && telaNavAtual === "ficha"
    && fichaClienteAtual?.idcentral === resolvido.idcentral) {
    fichaOrigem = estado.origem || fichaOrigem;
    mostrarFichaAba(sub || "geral", { semHistorico: true });
    return;
  }
  irParaTela(
    estado.tela || resolvido.tela,
    {
      semHistorico: true,
      idcentral: estado.idcentral || resolvido.idcentral,
      usuarioId: resolvido.usuarioId,
      sub: sub || resolvido.sub,
      origem: estado.origem,
    }
  );
});

// Sair da aba Marcos com checklist alterado e não salvo pede confirmação.
function podeSairDaAbaFicha() {
  if (fichaAbaAtual === "marcos") return confirmarDescartarMarcos();
  if (fichaAbaAtual === "implantacao") return confirmarDescartarObjetivosImplantacao();
  if (fichaAbaAtual === "informacoes") return confirmarDescartarFichaCadastro();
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
// plano, ver carregarWootricFicha), "erro" se a API da Wootric falhou. Card
// não aparece se o cliente não tem nenhuma avaliação (nem carregando nem com
// erro) — não precisa de bloco vazio.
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
  if (!wootricState.length) return null;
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
      gridComercial.appendChild(criarInfoItem("Objetivo", implantacao.objetivo));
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

// Progresso — um bloco por cadastro (Implantação/Migração), cada um só com o
// stepper e, quando existir atraso, um callout curto acima dele. Sem atraso,
// não tem texto nenhum: o stepper já mostra em que marco o cliente está.
function construirFichaProgressoCard(implantacao, migracao) {
  const temImplantacao = clienteUsaMarcos(implantacao);
  if (!temImplantacao && !migracao) return null;
  const card = document.createElement("div");
  card.className = "ficha-painel";
  const h = document.createElement("h3");
  h.textContent = "Progresso";
  card.appendChild(h);

  if (temImplantacao) {
    const bloco = document.createElement("div");
    bloco.className = "ficha-progresso-bloco";
    const titulo = document.createElement("div");
    titulo.className = "ficha-progresso-titulo";
    const h4 = document.createElement("h4");
    h4.textContent = "Implantação";
    titulo.appendChild(h4);
    bloco.appendChild(titulo);

    if (implantacaoAtrasada(implantacao)) {
      const label = nomeCurtoEtapaImplantacao(implantacao.etapa);
      const diasAtraso = diasAtrasoImplantacao(implantacao);
      const p = document.createElement("p");
      p.className = "progresso-alerta-atraso";
      p.textContent = diasAtraso !== null
        ? `🔴 ${label} atrasado há ${diasAtraso} dia${diasAtraso === 1 ? "" : "s"}`
        : `🔴 ${label} atrasado`;
      bloco.appendChild(p);
    }
    bloco.appendChild(construirStepper(IMPLANTACAO_ETAPAS_ORDEM, IMPLANTACAO_ETAPA_LABELS, implantacao.etapa, implantacaoAtrasada(implantacao)));
    // O stepper usa os rótulos curtos do Kanban; o nome do marco atual (e de
    // quem é a responsabilidade) aparece por extenso só aqui na Ficha.
    const info = IMPLANTACAO_MARCOS_INFO[implantacao.etapa];
    if (info) {
      const atual = document.createElement("p");
      atual.className = "ficha-marco-atual";
      atual.textContent = `Agora: ${nomeCompletoMarco(implantacao.etapa)} · responsabilidade de ${info.dono} `;
      const btnMarcos = document.createElement("button");
      btnMarcos.type = "button";
      btnMarcos.className = "btn-link-inline";
      btnMarcos.textContent = "Abrir onboarding →";
      btnMarcos.addEventListener("click", () => mostrarFichaAba("marcos"));
      atual.appendChild(btnMarcos);
      bloco.appendChild(atual);
    }
    card.appendChild(bloco);
  }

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
function construirFichaIndicadoresPlanilha(implantacao, incluirLocalizacao) {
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
  if (!itensIndicadores.length) return null;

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
  ["valor_contrato", "Valor de contrato"], ["objetivo", "Objetivo"], ["momento", "Momento do Cliente"],
  ["estado", "Estado"], ["cidade", "Cidade"],
];

function fichaCadastroMigracaoAtiva(migracoes) {
  return (migracoes || []).find((m) => m.status === "em_andamento") || null;
}

function valoresFichaCadastro(c, migracaoAtiva) {
  return {
    cliente: c.cliente || "",
    idcentral: c.idcentral || "",
    codigo_idcentral: c.codigo_idcentral || "",
    data_entrada: c.data_entrada || "",
    persona: c.persona || "",
    csm: c.csm || "",
    implantador: c.implantador || "",
    vendedor: c.vendedor || "",
    decisor_nome: c.decisor_nome || "",
    decisor_whatsapp: c.decisor_whatsapp || "",
    valor_contrato: Number(c.valor_contrato) ? String(c.valor_contrato) : "",
    objetivo: c.objetivo || "",
    momento: c.momento || "",
    estado: c.estado || "",
    cidade: c.cidade || "",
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
    estagio: v.estagio,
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
    controle.addEventListener("input", () => atualizar(controle.value));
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
function construirFichaCadastroLocalizacaoEdicao(valores) {
  const frag = document.createDocumentFragment();
  const comboEstado = criarComboboxPesquisavel("Digite o estado...");
  const comboCidade = criarComboboxPesquisavel("Escolha o estado primeiro");
  comboCidade.input.disabled = true;
  const sincronizarCidade = () => {
    valores.cidade = comboCidade.valor || (comboCidade.modoLivre ? comboCidade.input.value.trim() : "");
  };
  comboCidade.aoSelecionar = sincronizarCidade;
  comboCidade.input.addEventListener("input", sincronizarCidade);
  comboEstado.aoSelecionar = (uf) => {
    valores.estado = uf;
    valores.cidade = "";
    carregarMunicipiosDoEstado(uf, "", comboCidade);
  };
  comboEstado.input.addEventListener("input", () => {
    if (!comboEstado.valor && valores.estado) {
      valores.estado = "";
      valores.cidade = "";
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
    if (valores.estado) {
      comboEstado.setValor(valores.estado);
      await carregarMunicipiosDoEstado(valores.estado, valores.cidade, comboCidade);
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
    { chave: "objetivo", rotulo: "Objetivo", tipo: "textarea", full: true },
  ], valores, emEdicao));

  principal.appendChild(construirFichaCadastroSecao("Localização",
    emEdicao ? [] : [
      { chave: "estado", rotulo: "Estado", tipo: "texto" },
      { chave: "cidade", rotulo: "Cidade", tipo: "texto" },
    ],
    valores, emEdicao,
    emEdicao ? { extra: construirFichaCadastroLocalizacaoEdicao(valores) } : {}));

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


// --- Aba Timeline (Histórico da Ficha) ---
// "Caminho do cliente" em zigue-zague, mesmo formato do Acompanhamento de
// Cliente do kanban_dashboard_dev — mas sem busca de cliente: usa sempre o
// cliente da própria Ficha (implantacao.id). Eventos vêm do mesmo
// /api/clientes/<id>/eventos já usado pela linha do tempo em modal
// (abrirTimelineImplantacao) — não duplica cadastro, só a visualização.

// Filtro "por exclusão" (igual ao AutoFiltro do Excel): tudo marcado = mostra
// tudo; desmarcar um valor some só com ele. O conjunto guarda o que está
// DESMARCADO (vazio = nenhum filtro ativo) — não reseta ao trocar de
// cliente, de propósito (é preferência de quem está navegando, não do
// cliente específico). Sentinela "" representa "(Sem tag)" — evento sem tag
// (ex.: chamado do ssxdesk).
let fichaTimelineTagsExcluidas = new Set();
let fichaTimelineSetoresExcluidos = new Set();
const FICHA_TIMELINE_SEM_TAG = "";

// Monta um filtro "Excel" genérico: botão que abre um popover com checkbox
// "Selecionar todos" + um checkbox por valor distinto. `excluidos` é o Set
// mutado em place (mesma referência guardada no estado do módulo);
// `aoMudar` é chamado a cada alteração pra redesenhar a Timeline.
function construirFiltroExcelCheckbox(rotuloBotao, opcoes, excluidos, aoMudar) {
  const wrap = document.createElement("div");
  wrap.className = "filtro-excel-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary filtro-excel-btn";
  const iconeFunil = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8v6l-4 2v-8z"></path></svg>';
  const atualizarRotuloBtn = () => {
    const ativos = opcoes.length - excluidos.size;
    btn.innerHTML = `${iconeFunil}<span>${rotuloBotao}${excluidos.size ? ` (${ativos}/${opcoes.length})` : ""}</span>`;
  };
  atualizarRotuloBtn();

  const popover = document.createElement("div");
  popover.className = "filtro-excel-popover hidden";

  const linhaTodos = document.createElement("label");
  linhaTodos.className = "filtro-excel-item filtro-excel-item-todos";
  const checkTodos = document.createElement("input");
  checkTodos.type = "checkbox";
  linhaTodos.appendChild(checkTodos);
  linhaTodos.appendChild(document.createTextNode("Selecionar todos"));
  popover.appendChild(linhaTodos);
  popover.appendChild(Object.assign(document.createElement("div"), { className: "filtro-excel-separador" }));

  const atualizarCheckTodos = () => {
    checkTodos.checked = excluidos.size === 0;
    checkTodos.indeterminate = excluidos.size > 0 && excluidos.size < opcoes.length;
  };
  atualizarCheckTodos();

  const checksIndividuais = [];
  opcoes.forEach(([valor, rotuloOpcao, cor]) => {
    const linha = document.createElement("label");
    linha.className = "filtro-excel-item";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = !excluidos.has(valor);
    check.addEventListener("change", () => {
      if (check.checked) excluidos.delete(valor); else excluidos.add(valor);
      atualizarCheckTodos();
      atualizarRotuloBtn();
      aoMudar();
    });
    linha.appendChild(check);
    if (cor) {
      const bolinha = document.createElement("span");
      bolinha.className = "filtro-excel-bolinha";
      bolinha.style.backgroundColor = cor;
      linha.appendChild(bolinha);
    }
    linha.appendChild(document.createTextNode(rotuloOpcao));
    popover.appendChild(linha);
    checksIndividuais.push(check);
  });

  checkTodos.addEventListener("change", () => {
    if (checkTodos.checked) {
      excluidos.clear();
    } else {
      opcoes.forEach(([valor]) => excluidos.add(valor));
    }
    checksIndividuais.forEach((check, i) => { check.checked = !excluidos.has(opcoes[i][0]); });
    atualizarCheckTodos();
    atualizarRotuloBtn();
    aoMudar();
  });

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    document.querySelectorAll(".filtro-excel-popover").forEach((p) => { if (p !== popover) p.classList.add("hidden"); });
    popover.classList.toggle("hidden");
  });

  wrap.appendChild(btn);
  wrap.appendChild(popover);
  return wrap;
}

// Fecha qualquer popover de filtro aberto ao clicar fora dele — um listener
// só, registrado uma vez (os popovers em si são recriados a cada render da
// Timeline, mas a busca abaixo é sempre pelo que está no DOM agora).
document.addEventListener("click", (e) => {
  document.querySelectorAll(".filtro-excel-popover").forEach((pop) => {
    if (!pop.classList.contains("hidden") && !pop.parentElement.contains(e.target)) {
      pop.classList.add("hidden");
    }
  });
});
let fichaTimelineClienteIdCache = null;
let fichaTimelineEventosCache = [];

function invalidarCacheFichaTimeline(clienteId) {
  if (fichaTimelineClienteIdCache !== null && fichaTimelineClienteIdCache !== clienteId) return;
  fichaTimelineClienteIdCache = null;
  fichaTimelineEventosCache = [];
}

async function obterFichaTimelineEventos(clienteId, forcarRecarga) {
  if (!forcarRecarga && fichaTimelineClienteIdCache === clienteId) return fichaTimelineEventosCache;
  const r = await fetch(`/api/clientes/${encodeURIComponent(clienteId)}/eventos`);
  const data = await parseJsonResponse(r);
  fichaTimelineClienteIdCache = clienteId;
  fichaTimelineEventosCache = data.ok ? (data.eventos || []) : [];
  return fichaTimelineEventosCache;
}

// Diferença em dias corridos entre duas datas "AAAA-MM-DD" (sem hora, pra não
// variar por fuso) — mesma ideia de diasDesdeEntrada, mas entre duas datas
// quaisquer em vez de "até hoje".
function diasEntreDatasIso(dataA, dataB) {
  const partesA = String(dataA || "").split("-");
  const partesB = String(dataB || "").split("-");
  if (partesA.length !== 3 || partesB.length !== 3) return null;
  const [anoA, mesA, diaA] = partesA.map(Number);
  const [anoB, mesB, diaB] = partesB.map(Number);
  const a = new Date(anoA, mesA - 1, diaA);
  const b = new Date(anoB, mesB - 1, diaB);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b - a) / 86400000);
}

function construirFichaTimelineGap(dias) {
  const gap = document.createElement("span");
  gap.className = "ficha-timeline-gap";
  gap.textContent = dias === null ? "" : `${dias} dia${Math.abs(dias) === 1 ? "" : "s"}`;
  return gap;
}

function construirFichaTimelineItem(ev) {
  const item = document.createElement("div");
  item.className = "ficha-timeline-item";

  const data = document.createElement("span");
  data.className = "ficha-timeline-item-data";
  data.textContent = formatarDataBRSimples(ev.data) || "Sem data";
  item.appendChild(data);

  const bolinha = document.createElement("button");
  bolinha.type = "button";
  bolinha.className = "ficha-timeline-item-bolinha";
  bolinha.style.backgroundColor = ev.cor
    || (ev.tag && EVENTO_TAG_COR[ev.tag])
    || IMPLANTACAO_SETOR_COR[ev.setor]
    || EVENTO_TAG_COR_PADRAO;
  bolinha.setAttribute("aria-expanded", "false");
  bolinha.title = `Abrir detalhes: ${ev.titulo}`;
  item.appendChild(bolinha);

  const rotulo = document.createElement("p");
  rotulo.className = "ficha-timeline-item-rotulo";
  rotulo.textContent = ev.titulo;
  item.appendChild(rotulo);

  const detalhe = document.createElement("div");
  detalhe.className = "ficha-timeline-item-detalhe hidden";
  const dTitulo = document.createElement("p");
  dTitulo.className = "ficha-timeline-item-detalhe-titulo";
  dTitulo.textContent = "Detalhes do acontecimento";
  detalhe.appendChild(dTitulo);
  [
    ["Setor", ev.setor || "—"],
    ["Tag", ev.tag || "Sem tag"],
    ["Descrição", ev.descricao || "—"],
    ["CSM", ev.responsavel || "Não informado"],
  ].forEach(([rotuloCampo, valor]) => {
    const p = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = `${rotuloCampo}: `;
    p.appendChild(strong);
    p.appendChild(document.createTextNode(valor));
    detalhe.appendChild(p);
  });
  item.appendChild(detalhe);

  bolinha.addEventListener("click", () => {
    const vaiAbrir = detalhe.classList.contains("hidden");
    detalhe.classList.toggle("hidden", !vaiAbrir);
    bolinha.setAttribute("aria-expanded", String(vaiAbrir));
  });

  return item;
}

// Largura "ocupada" por um acontecimento na linha, pra decidir quantos cabem
// por linha a partir da largura REAL do container (em vez de um número fixo
// que ou sobrava espaço vazio enorme numa tela larga — o que estica os
// pontos pra extremidades e quebra o efeito "cobrinha" — ou não cabia numa
// tela estreita). min-width do item (.ficha-timeline-item) é 77px; soma-se
// o gap da linha (5px) e uma margem pro badge "N dias" entre itens.
const FICHA_TIMELINE_LARGURA_POR_ITEM = 108;
const FICHA_TIMELINE_ITENS_POR_LINHA_MIN = 2;
const FICHA_TIMELINE_ITENS_POR_LINHA_MAX = 6;
// Espaço horizontal reservado após o último ponto antes da curva de descida.
const FICHA_TIMELINE_RESPIRO_VIRADA = 88;

// Calcula quantos acontecimentos cabem na largura restante após reservar
// espaço para a curva (recalculado no render e a cada resize).
function calcularFichaTimelineItensPorLinha(larguraContainer) {
  if (!larguraContainer || larguraContainer <= 0) return 4;
  const larguraUtil = larguraContainer - (2 * FICHA_TIMELINE_RESPIRO_VIRADA);
  const cabem = Math.floor(larguraUtil / FICHA_TIMELINE_LARGURA_POR_ITEM);
  return Math.max(FICHA_TIMELINE_ITENS_POR_LINHA_MIN, Math.min(FICHA_TIMELINE_ITENS_POR_LINHA_MAX, cabem));
}

// Cria (ou reaproveita) o <svg> que desenha o traçado "cobrinha" — fica
// sempre como primeiro filho do container, atrás de tudo (z-index 0).
function obterOuCriarSvgCobrinha(container) {
  let svg = container.querySelector(":scope > svg.ficha-timeline-cobrinha-svg");
  if (!svg) {
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ficha-timeline-cobrinha-svg");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("class", "ficha-timeline-cobrinha-path");
    svg.appendChild(path);
    container.prepend(svg);
  }
  return svg;
}

function pontoNaDistancia(de, para, distancia) {
  const dx = para.x - de.x, dy = para.y - de.y;
  const d = Math.hypot(dx, dy) || 1;
  const t = Math.min(distancia, d) / d;
  return { x: de.x + dx * t, y: de.y + dy * t };
}

// Prolonga a reta de "de" até "para" por mais "distancia" ALÉM de "para" —
// ao contrário de pontoNaDistancia (que nunca passa de "para"), este
// extrapola na mesma direção. Usado pro respiro horizontal depois do
// último ponto de uma linha.
function pontoAlemDe(de, para, distancia) {
  const dx = para.x - de.x, dy = para.y - de.y;
  const d = Math.hypot(dx, dy) || 1;
  const t = distancia / d;
  return { x: para.x + dx * t, y: para.y + dy * t };
}

// Monta o "d" de um path reto entre todos os pontos, arredondando cada
// vértice (onde o traçado muda de direção) com uma curva — é isso que dá o
// efeito "cobrinha" de uma linha única e contínua em vez de segmentos soltos.
// `viradas` é um Set com os índices i tais que pontos[i] é o ÚLTIMO ponto de
// uma linha e pontos[i+1] é o PRIMEIRO da linha seguinte. Nesses casos, o
// traçado continua reto além do último evento, desce pelo afastamento e volta
// horizontalmente até o primeiro evento da linha seguinte.
function montarCaminhoSvgArredondado(pontos, raio, viradas) {
  if (pontos.length < 2) return "";
  viradas = viradas || new Set();

  // Expande cada virada com dois pontos virtuais: o fim do respiro horizontal
  // e o fim da descida vertical, ambos afastados dos marcadores.
  const expandido = [];
  for (let k = 0; k < pontos.length; k++) {
    const atual = pontos[k];
    const ehVirada = viradas.has(k) && k > 0 && k < pontos.length - 1;
    const inicioAposVirada = k > 0 && viradas.has(k - 1);
    expandido.push({ pt: atual, reto: ehVirada || inicioAposVirada });
    if (ehVirada) {
      const respiro = pontoAlemDe(pontos[k - 1], atual, FICHA_TIMELINE_RESPIRO_VIRADA);
      expandido.push({ pt: respiro, reto: false });
      expandido.push({ pt: { x: respiro.x, y: pontos[k + 1].y }, reto: false });
    }
  }

  let d = `M ${expandido[0].pt.x} ${expandido[0].pt.y}`;
  for (let i = 1; i < expandido.length - 1; i++) {
    const atual = expandido[i].pt;
    if (expandido[i].reto) {
      // Passagem reta (sem mudança de direção): o ponto do evento fica
      // exatamente em cima do traçado, sem arredondar.
      d += ` L ${atual.x} ${atual.y}`;
      continue;
    }
    const anterior = expandido[i - 1].pt, proximo = expandido[i + 1].pt;
    const distAnterior = Math.hypot(atual.x - anterior.x, atual.y - anterior.y);
    const distProximo = Math.hypot(proximo.x - atual.x, proximo.y - atual.y);
    // O raio nunca passa de metade da distância pros vizinhos — é isso que
    // garante que a curva de virada de linha nunca estoure o espaço vertical
    // real disponível entre as linhas (gap menor → raio menor, automático).
    const r = Math.min(raio, distAnterior / 2, distProximo / 2);
    const entrada = pontoNaDistancia(atual, anterior, r);
    const saida = pontoNaDistancia(atual, proximo, r);
    d += ` L ${entrada.x} ${entrada.y} Q ${atual.x} ${atual.y} ${saida.x} ${saida.y}`;
  }
  const ultimo = expandido[expandido.length - 1].pt;
  d += ` L ${ultimo.x} ${ultimo.y}`;
  return d;
}

// Redesenha o traçado "cobrinha" (Início + todos os acontecimentos, na ordem
// em que aparecem no DOM — que já é a ordem cronológica do caminho, mesmo
// nas linhas invertidas em row-reverse) e reposiciona os badges "N dias"
// entre linhas, medindo a posição REAL de cada bolinha via
// getBoundingClientRect — não um valor fixo em CSS, que quebrava sempre que
// o container mudava de largura (ex.: sidebar retrátil abrindo/fechando).
// Chamada no render e pelo ResizeObserver sempre que o container mudar de
// tamanho (ver final de renderFichaTimelineCaminho), pra nunca ficar
// desalinhada do layout de verdade.
function atualizarTimelineCaminhoVisual(container) {
  // Agrupadas por .ficha-timeline-linha (em vez de uma busca única "achatada")
  // pra saber exatamente onde cada linha termina — é essa fronteira que marca
  // uma "virada" (último ponto da linha → primeiro da próxima), sem alterar
  // a ordem cronológica dos pontos.
  const linhasEls = container.querySelectorAll(".ficha-timeline-linha");
  const bolinhasPorLinha = Array.from(linhasEls).map((linha) =>
    Array.from(linha.querySelectorAll(".ficha-timeline-inicio-bolinha, .ficha-timeline-item-bolinha"))
  );
  const bolinhas = bolinhasPorLinha.flat();
  const svg = obterOuCriarSvgCobrinha(container);
  const path = svg.querySelector("path");
  if (!bolinhas.length) {
    path.setAttribute("d", "");
    return;
  }
  // getBoundingClientRect vem na escala da tela; o SVG e os badges são
  // posicionados em px de CSS — divide pelo zoom da interface (escalaUi).
  const z = escalaUi();
  const r0 = container.getBoundingClientRect();
  const baseRect = { left: r0.left, top: r0.top, width: r0.width / z, height: r0.height / z };
  const centro = (el) => {
    const r = el.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - baseRect.left) / z, y: (r.top + r.height / 2 - baseRect.top) / z };
  };
  const pontos = Array.from(bolinhas).map(centro);

  const viradas = new Set();
  let acumulado = -1;
  bolinhasPorLinha.forEach((itensDaLinha) => {
    acumulado += itensDaLinha.length;
    if (acumulado < pontos.length - 1) viradas.add(acumulado);
  });

  svg.setAttribute("width", baseRect.width);
  svg.setAttribute("height", baseRect.height);
  svg.setAttribute("viewBox", `0 0 ${baseRect.width} ${baseRect.height}`);
  path.setAttribute("d", montarCaminhoSvgArredondado(pontos, 16, viradas));

  container.querySelectorAll(".ficha-timeline-gap-entre-linhas").forEach((gap) => {
    if (!gap._anchorA || !gap._anchorB) return;
    const a = centro(gap._anchorA);
    const b = centro(gap._anchorB);
    gap.style.left = `${(a.x + b.x) / 2}px`;
    gap.style.top = `${(a.y + b.y) / 2}px`;
  });
}

// ResizeObserver do "Caminho do cliente": um por contêiner, criado antes do
// primeiro desenho (inclusive do adiado) e mantido entre re-renders.
function observarLarguraTimelineCaminho(container) {
  // Redesenha o traçado sempre que o container mudar de tamanho — inclusive
  // ao recolher/expandir o sidebar retrátil, que muda a largura da área de
  // conteúdo e, por consequência, a posição de cada bolinha. Observer é
  // criado uma única vez por container (guardado nele mesmo) e sobrevive a
  // re-renders (filtro de tag/setor, por exemplo), já que container.innerHTML
  // = "" não apaga propriedades JS do próprio elemento.
  if (typeof ResizeObserver !== "undefined" && !container._cobrinhaResizeObserver) {
    const ro = new ResizeObserver(() => {
      // Bloqueio de reentrância: um reflow completo (innerHTML = "" +
      // reconstrução) pode por si só mudar a altura do container e,
      // por tabela, fazer a barra de rolagem aparecer/desaparecer — o que
      // dispara ESTE MESMO observer de novo. Sem essa trava, isso oscila
      // indefinidamente e congela a aba inteira (foi o que travou o
      // carregamento do SSXDesk). Ignora qualquer notificação que chegue
      // enquanto um reflow nosso ainda está assentando.
      if (container._cobrinhaReflowTravado) return;
      const larguraAtual = container.getBoundingClientRect().width / escalaUi();
      const itensPorLinhaAtual = calcularFichaTimelineItensPorLinha(larguraAtual);
      // Só refaz a distribuição inteira se a largura mudou o bastante (> 40px
      // — bem maior que uma barra de rolagem, ~15-17px) E isso de fato muda
      // quantos acontecimentos cabem por linha. Resize pequeno só redesenha
      // o traçado por cima do layout atual.
      // "??" e não "||": largura 0 guardada é valor, não ausência.
      const larguraAnterior = container._cobrinhaLarguraRender ?? larguraAtual;
      const mudouBastante = Math.abs(larguraAtual - larguraAnterior) > 40;
      if (mudouBastante && itensPorLinhaAtual !== container._cobrinhaItensPorLinha && container._cobrinhaArgsRender) {
        container._cobrinhaReflowTravado = true;
        const a = container._cobrinhaArgsRender;
        renderFichaTimelineCaminho(container, a.contadorEl, a.eventosTodos, a.tagsExcluidas, a.setoresExcluidos, a.dataEntrada);
        // Duas animation frames pra deixar o layout (e uma eventual
        // barra de rolagem) assentar antes de voltar a reagir a resize.
        requestAnimationFrame(() => requestAnimationFrame(() => {
          container._cobrinhaReflowTravado = false;
        }));
      } else {
        atualizarTimelineCaminhoVisual(container);
      }
    });
    ro.observe(container);
    container._cobrinhaResizeObserver = ro;
  }
}

// Monta o "Caminho do cliente": linhas de N eventos em zigue-zague (linha par
// → esquerda pra direita, ímpar → invertida), com o marcador "Início" antes
// do primeiro evento, um badge de dias entre cada par de eventos consecutivos
// (dentro da linha ou entre linhas) e detalhe que expande ao clicar na
// bolinha. O traçado "cobrinha" entre as bolinhas é desenhado à parte, por
// atualizarTimelineCaminhoVisual, no final desta função.
function renderFichaTimelineCaminho(container, contadorEl, eventosTodos, tagsExcluidas, setoresExcluidos, dataEntrada) {
  // Guardado no próprio container pra o ResizeObserver (no final desta
  // função) conseguir chamar renderFichaTimelineCaminho de novo — com os
  // MESMOS dados/filtros — quando a largura mudar o suficiente pra alterar
  // quantos acontecimentos cabem por linha. Sem isso, um resize só redesenha
  // o traçado por cima da distribuição antiga (fixa), que é o motivo de a
  // "cobrinha" ficar errada ao redimensionar.
  container._cobrinhaArgsRender = { contadorEl, eventosTodos, tagsExcluidas, setoresExcluidos, dataEntrada };

  const filtroAtivo = tagsExcluidas.size > 0 || setoresExcluidos.size > 0;
  const eventos = (eventosTodos || [])
    .filter((ev) => !tagsExcluidas.has(ev.tag || FICHA_TIMELINE_SEM_TAG))
    .filter((ev) => !ev.setor || !setoresExcluidos.has(ev.setor))
    .slice()
    .sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));

  contadorEl.textContent = `${eventos.length} acontecimento${eventos.length === 1 ? "" : "s"}`;

  // Sem largura = ainda fora da página ou oculto (ex.: cartão montado antes
  // de entrar no DOM, com os dados em cache). Antes disso caía no padrão de
  // 4 por linha e ficava preso nele — por isso o formato mudava conforme o
  // caminho até a aba. Agora espera: o observer (abaixo) ou o próximo frame
  // desenham assim que houver largura real.
  observarLarguraTimelineCaminho(container);
  if (!container.isConnected || container.getBoundingClientRect().width <= 0) {
    container._cobrinhaPendente = true;
    requestAnimationFrame(() => {
      if (container._cobrinhaPendente && container.isConnected && container.getBoundingClientRect().width > 0) {
        const a = container._cobrinhaArgsRender;
        renderFichaTimelineCaminho(container, a.contadorEl, a.eventosTodos, a.tagsExcluidas, a.setoresExcluidos, a.dataEntrada);
      }
    });
    return;
  }
  container._cobrinhaPendente = false;

  // Largura real do container ANTES de reconstruir o conteúdo (innerHTML =
  // "" não muda a largura, já que ela vem do pai via flex column / block,
  // não do conteúdo) — é a partir dela que se decide quantos acontecimentos
  // cabem por linha, nunca um número fixo.
  const larguraContainer = container.getBoundingClientRect().width / escalaUi();
  const itensPorLinha = calcularFichaTimelineItensPorLinha(larguraContainer);
  container._cobrinhaItensPorLinha = itensPorLinha;
  container._cobrinhaLarguraRender = larguraContainer;

  container.innerHTML = "";
  if (!eventos.length) {
    // O marcador "Início" não depende de haver acontecimentos — só da data de
    // entrada do cliente. Sem eventos E sem data de entrada, não há nada pra
    // desenhar; com data de entrada, mostra só o "Início" sozinho.
    if (!dataEntrada) {
      container.appendChild(construirFichaHistoricoVazio(
        "Nenhum acontecimento ainda",
        filtroAtivo ? "Nenhum acontecimento bate com os filtros marcados." : 'Clique em "Adicionar acontecimento" pra começar a registrar.'
      ));
      return;
    }
  }

  const linhas = [];
  let inicioLinha = 0;
  while (inicioLinha < eventos.length) {
    // A primeira linha também contém o marcador "Início", então reserva um
    // lugar a menos para que o traçado tenha espaço até a curva.
    const limiteLinha = linhas.length === 0 ? Math.max(1, itensPorLinha - 1) : itensPorLinha;
    linhas.push(eventos.slice(inicioLinha, inicioLinha + limiteLinha));
    inicioLinha += limiteLinha;
  }
  // Sem acontecimentos mas com data de entrada: linha única só com o
  // marcador "Início" (o forEach abaixo precisa de ao menos uma linha pra
  // entrar no ramo idxLinha === 0 que o desenha).
  if (!linhas.length) linhas.push([]);

  // Badge "N dias" entre a linha atual e a próxima, criado logo após a linha
  // atual (pra manter a ordem certa no DOM no fallback mobile, que volta a
  // posição estática) — a âncora B (primeira bolinha da próxima linha) só é
  // preenchida na iteração seguinte, antes de atualizarTimelineCaminhoVisual
  // rodar.
  let gapEntreLinhasPendente = null;

  linhas.forEach((eventosDaLinha, idxLinha) => {
    const invertida = idxLinha % 2 === 1;
    const linha = document.createElement("div");
    linha.className = "ficha-timeline-linha" + (invertida ? " invertida" : "");
    linha.style.setProperty("--ficha-timeline-respiro-virada", `${FICHA_TIMELINE_RESPIRO_VIRADA}px`);
    let primeiraBolinha = null;
    let ultimaBolinha = null;

    if (idxLinha === 0) {
      const inicio = document.createElement("div");
      inicio.className = "ficha-timeline-inicio";
      // Mesmo padrão dos itens normais (data em cima, bolinha, rótulo
      // embaixo) — "Início" vira o rótulo, no lugar do título do evento.
      if (dataEntrada) {
        const dataInicio = document.createElement("span");
        dataInicio.className = "ficha-timeline-inicio-data";
        dataInicio.textContent = formatarDataBRSimples(dataEntrada) || "";
        inicio.appendChild(dataInicio);
      }
      const bolinhaInicio = document.createElement("span");
      bolinhaInicio.className = "ficha-timeline-inicio-bolinha";
      inicio.appendChild(bolinhaInicio);
      const rotuloInicio = document.createElement("span");
      rotuloInicio.className = "ficha-timeline-inicio-rotulo";
      rotuloInicio.textContent = "Início";
      inicio.appendChild(rotuloInicio);
      linha.appendChild(inicio);
      primeiraBolinha = bolinhaInicio;
    }

    eventosDaLinha.forEach((ev, idxNaLinha) => {
      if (idxNaLinha > 0) {
        linha.appendChild(construirFichaTimelineGap(diasEntreDatasIso(eventosDaLinha[idxNaLinha - 1].data, ev.data)));
      }
      const item = construirFichaTimelineItem(ev);
      linha.appendChild(item);
      const bolinha = item.querySelector(".ficha-timeline-item-bolinha");
      if (!primeiraBolinha) primeiraBolinha = bolinha;
      ultimaBolinha = bolinha;
    });

    if (gapEntreLinhasPendente) {
      gapEntreLinhasPendente._anchorB = primeiraBolinha;
      gapEntreLinhasPendente = null;
    }
    container.appendChild(linha);

    const proximaLinha = linhas[idxLinha + 1];
    if (proximaLinha) {
      const ultimoDaLinha = eventosDaLinha[eventosDaLinha.length - 1];
      const gap = construirFichaTimelineGap(diasEntreDatasIso(ultimoDaLinha.data, proximaLinha[0].data));
      gap.classList.add("ficha-timeline-gap-entre-linhas");
      gap._anchorA = ultimaBolinha;
      container.appendChild(gap);
      gapEntreLinhasPendente = gap;
    }
  });

  atualizarTimelineCaminhoVisual(container);
}


async function carregarFichaTimeline(implantacao, forcarRecarga, card) {
  const contadorEl = card._fichaTimelineContador;
  const caminhoWrap = card._fichaTimelineCaminhoWrap;
  caminhoWrap.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    const eventos = await obterFichaTimelineEventos(implantacao.id, forcarRecarga);
    const chamados = construirEventosSinteticosChamados(fichaChamadosConcluidosGeralAtuais(implantacao.id));
    const wootric = construirEventosSinteticosWootric(fichaWootricAtuaisValidas(implantacao.id));
    renderFichaTimelineCaminho(
      caminhoWrap, contadorEl, eventos.concat(chamados).concat(wootric).concat(construirEventosSinteticosFlags(fichaFlagsAtuais(implantacao), true)),
      fichaTimelineTagsExcluidas, fichaTimelineSetoresExcluidos, implantacao.data_entrada
    );
  } catch (err) {
    mostrarErroEmNode(caminhoWrap, String(err));
  }
}

// Estado vazio padrão das abas da Histórico (sem Implantação, área sem
// registro ainda etc.) — cartão discreto com ícone, em vez de um parágrafo
// solto, pra manter a mesma linguagem visual em toda a aba.
function construirFichaHistoricoVazio(titulo, texto) {
  const vazio = document.createElement("div");
  vazio.className = "ficha-historico-vazio";
  vazio.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>';
  const h4 = document.createElement("p");
  h4.className = "ficha-historico-vazio-titulo";
  h4.textContent = titulo;
  vazio.appendChild(h4);
  if (texto) {
    const p = document.createElement("p");
    p.className = "ficha-historico-vazio-texto";
    p.textContent = texto;
    vazio.appendChild(p);
  }
  return vazio;
}

// `barra`: linha de controles do Histórico (ver construirFichaHistorico).
function construirFichaTimelineCard(implantacao, barra) {
  const card = document.createElement("div");
  card.className = "ficha-painel";

  if (!implantacao) {
    card.appendChild(construirFichaHistoricoVazio(
      "Sem Implantação",
      "Esse cliente não tem Implantação — não há linha do tempo pra mostrar."
    ));
    return card;
  }

  // Controles na barra única do Histórico, no mesmo padrão do Detalhado
  // (2026-12-04): Adicionar acontecimento + Tags + Atualizar + ⓘ à direita.
  // A legenda de cores das tags fica no topo do cartão, como antes.
  const legendaWrap = document.createElement("div");
  legendaWrap.className = "ficha-timeline-toolbar";
  const legenda = document.createElement("div");
  legenda.className = "ficha-timeline-legenda";
  const legendaTitulo = document.createElement("span");
  legendaTitulo.className = "ficha-timeline-legenda-titulo";
  legendaTitulo.textContent = "TAGS";
  legenda.appendChild(legendaTitulo);
  EVENTO_TAGS_FILTRAVEIS.forEach(([nome, cor]) => {
    const item = document.createElement("span");
    item.className = "ficha-timeline-legenda-item";
    const bolinha = document.createElement("span");
    bolinha.className = "ficha-timeline-legenda-bolinha";
    bolinha.style.backgroundColor = cor;
    item.appendChild(bolinha);
    item.appendChild(document.createTextNode(nome));
    legenda.appendChild(item);
  });
  legendaWrap.appendChild(legenda);
  card.appendChild(legendaWrap);
  const rerenderTimelineFiltrada = () => {
    const chamadosAtuais = construirEventosSinteticosChamados(fichaChamadosConcluidosGeralAtuais(implantacao.id));
    const wootricAtuais = construirEventosSinteticosWootric(fichaWootricAtuaisValidas(implantacao.id));
    renderFichaTimelineCaminho(
      card._fichaTimelineCaminhoWrap, card._fichaTimelineContador,
      fichaTimelineEventosCache.concat(chamadosAtuais).concat(wootricAtuais).concat(construirEventosSinteticosFlags(fichaFlagsAtuais(implantacao), true)), fichaTimelineTagsExcluidas, fichaTimelineSetoresExcluidos,
      implantacao.data_entrada
    );
  };
  const opcoesTags = EVENTO_TAGS_FILTRAVEIS.map(([nome, cor]) => [nome, nome, cor])
    .concat([[FICHA_TIMELINE_SEM_TAG, "(Sem tag)", EVENTO_TAG_COR_PADRAO]]);
  const direita = document.createElement("div");
  direita.className = "ficha-historico-topo-direita";
  if (podeOperarFicha()) {
    const btnAdicionar = document.createElement("button");
    btnAdicionar.type = "button";
    btnAdicionar.className = "btn-secondary";
    btnAdicionar.textContent = "Adicionar acontecimento";
    btnAdicionar.addEventListener("click", () => abrirModalFichaChatEvento(implantacao));
    direita.appendChild(btnAdicionar);
  }
  direita.appendChild(construirFiltroExcelCheckbox("Tags", opcoesTags, fichaTimelineTagsExcluidas, rerenderTimelineFiltrada));
  direita.appendChild(construirBotaoAtualizarHistorico(() => carregarFichaTimeline(implantacao, true, card)));
  direita.appendChild(construirInfoHistorico(
    "Timeline: acontecimentos registrados, chamados do SSXDesk e avaliações NPS, em ordem de data. Notas não aparecem aqui."
  ));
  barra.appendChild(direita);

  const corpo = document.createElement("div");
  corpo.className = "ficha-timeline-corpo";
  card.appendChild(corpo);

  const cabecalho = document.createElement("div");
  cabecalho.className = "ficha-timeline-cabecalho";
  const tituloCaminho = document.createElement("div");
  tituloCaminho.className = "ficha-timeline-cabecalho-titulo";
  tituloCaminho.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13v8"></path><path d="M12 3v3"></path><path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z"></path></svg><span>Caminho do cliente</span>';
  cabecalho.appendChild(tituloCaminho);
  const contador = document.createElement("span");
  contador.className = "ficha-timeline-contador";
  cabecalho.appendChild(contador);
  corpo.appendChild(cabecalho);

  const caminhoWrap = document.createElement("div");
  caminhoWrap.className = "ficha-timeline-caminho";
  corpo.appendChild(caminhoWrap);

  card._fichaTimelineContador = contador;
  card._fichaTimelineCaminhoWrap = caminhoWrap;

  if (fichaTimelineClienteIdCache === implantacao.id) {
    const chamados = construirEventosSinteticosChamados(fichaChamadosConcluidosGeralAtuais(implantacao.id));
    const wootric = construirEventosSinteticosWootric(fichaWootricAtuaisValidas(implantacao.id));
    renderFichaTimelineCaminho(
      caminhoWrap, contador, fichaTimelineEventosCache.concat(chamados).concat(wootric).concat(construirEventosSinteticosFlags(fichaFlagsAtuais(implantacao), true)),
      fichaTimelineTagsExcluidas, fichaTimelineSetoresExcluidos, implantacao.data_entrada
    );
  } else {
    caminhoWrap.innerHTML = '<p class="placeholder">Carregando...</p>';
    carregarFichaTimeline(implantacao, false, card);
  }

  return card;
}

// --- Aba Detalhado (Histórico da Ficha) — eventos em formato de chat ---
// Mesmos eventos da Timeline (/api/clientes/<id>/eventos, cache
// compartilhado via obterFichaTimelineEventos) + as tentativas de migração
// "traduzidas" em eventos sintéticos (tag "Migração", não gravados no
// backend) — tudo numa lista só, ordenada por data crescente (mais antigo no
// topo, mais recente embaixo), aberta já rolada pro final. Um composer fixo
// embaixo registra um novo acontecimento de verdade, com os mesmos campos do
// modal de acontecimento (Setor/Título/Tag/Descrição/Data/Responsável).

// Início/fim de uma tentativa de migração viram "acontecimentos" de leitura
// (sem id real no backend — nunca editáveis/excluíveis por aqui), pra
// aparecerem misturados aos outros no mesmo chat cronológico.
function construirEventosSinteticosMigracao(migracoes) {
  const eventos = [];
  (migracoes || []).forEach((m) => {
    if (m.data_inicio) {
      eventos.push({
        id: `sintetico-mig-inicio-${m.id}`,
        setor: "Migração",
        tag: "Migração",
        titulo: "Migração iniciada",
        descricao: m.motivo ? `Motivo: ${m.motivo}` : "",
        data: m.data_inicio,
        responsavel: "",
        sintetico: true,
        sinteticoRotulo: "registrado no cadastro de migração",
      });
    }
    if (m.data_fim) {
      eventos.push({
        id: `sintetico-mig-fim-${m.id}`,
        setor: "Migração",
        tag: "Migração",
        titulo: `Migração ${MIGRACAO_STATUS_LABELS[m.status] || m.status}`,
        descricao: m.motivo ? `Motivo: ${m.motivo}` : "",
        data: m.data_fim,
        responsavel: "",
        sintetico: true,
        sinteticoRotulo: "registrado no cadastro de migração",
      });
    }
  });
  return eventos;
}

// As duas únicas categorias que a API do ssxdesk devolve hoje (conferido
// direto na resposta real — não é um enum documentado à parte): "Geral" é
// chamado de verdade (aberto por alguém, com título/descrição própria);
// "Atendimento Chat" é registro automático de uma conversa de chat. Usado
// pra filtrar a aba Suporte e pra decidir o que entra na Timeline (só Geral
// — ver eventosTimelineComChamados) vs. no Detalhado (os dois).
const CHAMADO_CATEGORIA_GERAL = "Geral";
const CHAMADO_CATEGORIA_ATENDIMENTO_CHAT = "Atendimento Chat";

// Chamados CONCLUÍDOS do ssxdesk viram "acontecimentos" de leitura do setor
// Suporte (mesma ideia de construirEventosSinteticosMigracao — sem id real
// no nosso backend, nunca editáveis/excluíveis por aqui) pra aparecerem
// misturados com o resto na Timeline e no chat Detalhado. Os em aberto ficam
// só no card da Visão Geral — aqui é histórico, então só os concluídos.
//
// Vínculo automático setor->tag: todo chamado vindo da API já nasce com
// tag "Suporte" (mesma regra que os eventos sintéticos de Migração sempre
// tiveram pra tag "Migração") — a cor vem de EVENTO_TAG_COR["Suporte"],
// então nunca dessincroniza com a cor do setor Suporte (ver
// IMPLANTACAO_SETOR_COR). Só "Atendimento Chat" ganha um `cor` PRÓPRIO,
// mais claro, pra diferenciar dos "Geral" quando os dois aparecem juntos no
// Detalhado (na Timeline só entra "Geral" — ver fichaChamadosConcluidosGeralAtuais).
function construirEventosSinteticosChamados(chamadosConcluidos) {
  return (chamadosConcluidos || []).map((c) => ({
    id: `sintetico-chamado-${c.id}`,
    setor: "Suporte",
    tag: "Suporte",
    categoriaChamado: c.category,
    titulo: c.title || "(sem título)",
    descricao: [c.category, c.description].filter(Boolean).join(" — "),
    data: String(c.createdAt || "").slice(0, 10), // ISO datetime -> "AAAA-MM-DD"
    responsavel: "",
    sintetico: true,
    sinteticoRotulo: "importado do ssxdesk",
    cor: c.category === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? "var(--violeta-claro)" : null,
  }));
}

// Avaliações de NPS da Wootric viram "acontecimentos" de leitura do setor
// NPS (mesma ideia de construirEventosSinteticosChamados/Migração — sem id
// real no nosso backend, nunca editáveis/excluíveis por aqui), pra
// aparecerem misturados com o resto na Timeline e no chat Detalhado.
// Vínculo automático setor->tag: toda avaliação já nasce com tag "NPS" —
// a cor vem de EVENTO_TAG_COR["NPS"], nunca dessincroniza da cor do setor
// NPS (ver IMPLANTACAO_SETOR_COR), mesmo racional do setor Suporte.
function construirEventosSinteticosWootric(avaliacoes) {
  return (avaliacoes || []).map((a) => ({
    id: `sintetico-wootric-${a.wootric_id}`,
    setor: "NPS",
    tag: "NPS",
    titulo: `Avaliação NPS: ${a.score}/10`,
    descricao: (a.text || "").trim() || "O cliente não deixou comentário.",
    data: String(a.created_at || "").slice(0, 10), // ISO datetime -> "AAAA-MM-DD"
    responsavel: "",
    sintetico: true,
    sinteticoRotulo: "importado da Wootric",
  }));
}

// Ocorrências de flag (implantacao.flags, cada uma com seus eventos) viram
// acontecimentos de leitura do setor CS. Na Timeline entram só os marcos
// (abertura, mudança de nível, encerramento); no Detalhado, TODOS os eventos
// (status, notas, data corrigida, notificação...). Não são gravados em
// cliente_eventos: a fonte é sempre flag_eventos, então nunca duplicam nem
// dessincronizam. A cor da bolinha segue o nível da flag naquele momento.
const FLAG_EVENTOS_MARCO = new Set(["abertura", "mudou_nivel", "encerramento"]);
const FLAG_NIVEL_COR_TIMELINE = { yellow: "#EAB308", red: "#DC2626", black: "#111827" };
function construirEventosSinteticosFlags(flags, soMarcos) {
  const eventos = [];
  (flags || []).forEach((f) => {
    let nivel = f.nivel;
    (f.eventos || []).forEach((e) => {
      if (e.tipo === "abertura" || e.tipo === "mudou_nivel") nivel = e.para || nivel;
      if (soMarcos && !FLAG_EVENTOS_MARCO.has(e.tipo)) return;
      const titulo = (FLAG_EVENTO_TITULO[e.tipo] || (() => e.tipo))(e);
      eventos.push({
        id: `sintetico-flag-${e.id}`,
        setor: "CS",
        tag: "",
        cor: e.tipo === "encerramento" ? "var(--cinza-400)" : (FLAG_NIVEL_COR_TIMELINE[nivel] || "#DC2626"),
        titulo: e.tipo === "nota" ? "Nota na flag" : titulo,
        descricao: e.texto || (e.tipo === "abertura" ? f.problema : "") || "",
        data: String(e.data || "").slice(0, 10),
        responsavel: e.autor_nome || "",
        sintetico: true,
        sinteticoRotulo: "registrado na flag",
      });
    });
  });
  return eventos;
}

function fichaFlagsAtuais(implantacao) {
  return (implantacao && implantacao.flags) || [];
}

function montarFichaChatEventos(eventosReais, migracoes, chamadosConcluidos, avaliacoesWootric, flags) {
  return (eventosReais || [])
    .concat(construirEventosSinteticosFlags(flags, false))
    .concat(construirEventosSinteticosMigracao(migracoes))
    .concat(construirEventosSinteticosChamados(chamadosConcluidos))
    .concat(construirEventosSinteticosWootric(avaliacoesWootric))
    .slice()
    .sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));
}

// Cor da bolinha do rail (timeline à esquerda do chat) — mesma lógica de
// prioridade que antes virava borda do cartão: Tag primeiro, senão Setor.
function corFichaChatEvento(ev) {
  if (ev.cor) return ev.cor;
  return ev.tag ? (EVENTO_TAG_COR[ev.tag] || EVENTO_TAG_COR_PADRAO) : (IMPLANTACAO_SETOR_COR[ev.setor] || "var(--cinza-300)");
}

// Callback de "editar" do chat — só o Detalhado liga (ver renderFichaDetalhado).
let fichaChatAoEditarEvento = null;

// Cartão compacto do acontecimento (2026-12-04), em 2 linhas:
//   1) tag + título (negrito) + data à direita (+ editado / lápis)
//   2) autor · setor · origem (importado…) · descrição (1 linha)
// A descrição fica cortada; clicar no cartão mostra ela inteira.
function construirFichaChatMensagem(ev) {
  const bolha = document.createElement("div");
  bolha.className = "ficha-chat-mensagem" + (ev.sintetico ? " sintetico" : "");
  // Faixa de cor à esquerda = cor da tag (senão a do setor).
  bolha.style.setProperty("--ficha-chat-acento", corFichaChatEvento(ev));

  const linha1 = document.createElement("div");
  linha1.className = "ficha-chat-mensagem-linha1";
  if (ev.tag) {
    const chip = EVENTO_TAG_CHIP[ev.tag];
    const tagSpan = document.createElement("span");
    tagSpan.className = "ficha-chat-mensagem-tag";
    tagSpan.style.backgroundColor = chip ? chip.bg : "var(--cinza-100)";
    tagSpan.style.color = chip ? chip.fg : "var(--cinza-700)";
    tagSpan.textContent = ev.tag;
    linha1.appendChild(tagSpan);
  }
  const titulo = document.createElement("span");
  titulo.className = "ficha-chat-mensagem-titulo";
  titulo.textContent = ev.titulo;
  titulo.title = ev.titulo || "";
  linha1.appendChild(titulo);
  if (ev.editado_em) {
    const ed = document.createElement("span");
    ed.className = "ficha-chat-mensagem-editado";
    const quando = new Date(ev.editado_em);
    const txt = Number.isNaN(quando.getTime()) ? "" : `${quando.toLocaleDateString("pt-BR")} ${horaLocalDe(ev.editado_em)}`;
    ed.textContent = "(editado)";
    ed.title = `Editado em ${txt}${ev.editado_por ? ` por ${ev.editado_por}` : ""}`;
    linha1.appendChild(ed);
  }
  if (ev.data) {
    const dataSpan = document.createElement("time");
    dataSpan.className = "ficha-chat-mensagem-data";
    dataSpan.dateTime = ev.data;
    dataSpan.textContent = formatarDataBRSimples(ev.data);
    linha1.appendChild(dataSpan);
  }
  if (!ev.sintetico && ev.id && fichaChatAoEditarEvento && podeOperarFicha()) {
    const btnEditar = document.createElement("button");
    btnEditar.type = "button";
    btnEditar.className = "ficha-chat-mensagem-editar";
    btnEditar.title = "Editar acontecimento";
    btnEditar.setAttribute("aria-label", "Editar acontecimento");
    btnEditar.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';
    const cb = fichaChatAoEditarEvento;
    btnEditar.addEventListener("click", (e) => { e.stopPropagation(); cb(ev); });
    linha1.appendChild(btnEditar);
  }
  bolha.appendChild(linha1);

  const linha2 = document.createElement("div");
  linha2.className = "ficha-chat-mensagem-linha2";
  const partes = [];
  if (ev.responsavel) partes.push(["ficha-chat-mensagem-responsavel", ev.responsavel]);
  if (ev.setor) partes.push(["ficha-chat-mensagem-setor", ev.setor]);
  if (ev.sintetico) partes.push(["ficha-chat-mensagem-sintetico-rotulo", ev.sinteticoRotulo || "registrado no cadastro de migração"]);
  partes.forEach(([classe, texto]) => {
    const span = document.createElement("span");
    span.className = classe;
    span.textContent = texto;
    linha2.appendChild(span);
  });
  if (ev.descricao) {
    const desc = document.createElement("span");
    desc.className = "ficha-chat-mensagem-descricao";
    desc.textContent = ev.descricao;
    linha2.appendChild(desc);
    bolha.classList.add("com-descricao");
    bolha.title = "Clique para ver a descrição inteira";
    bolha.addEventListener("click", () => bolha.classList.toggle("expandido"));
  }
  if (linha2.children.length) bolha.appendChild(linha2);
  return bolha;
}

// Linha do rail (bolinha + linha vertical contínua) + o cartão da mensagem —
// é o "item" que entra na lista do chat (a linha conecta visualmente um item
// ao próximo via CSS, ver .ficha-chat-rail::before).
function construirFichaChatItem(ev) {
  const item = document.createElement("div");
  item.className = "ficha-chat-item";

  const rail = document.createElement("div");
  rail.className = "ficha-chat-rail";
  const ponto = document.createElement("span");
  ponto.className = "ficha-chat-rail-ponto";
  ponto.style.backgroundColor = corFichaChatEvento(ev);
  rail.appendChild(ponto);
  item.appendChild(rail);

  item.appendChild(construirFichaChatMensagem(ev));
  return item;
}

// --- Notas (Histórico → Detalhado) ---
// Na tela é "Nota" (2026-12-04); no banco/API continua "comentário".
// Nota é anotação interna: mora em /api/clientes/<id>/comentarios
// (tabela própria), aparece SÓ no Detalhado e nunca vira acontecimento —
// não entra na Timeline, nas abas por setor nem na "última ação" do cliente.
let fichaComentariosClienteId = null;
let fichaComentariosCache = [];

async function obterFichaComentarios(clienteId, forcarRecarga) {
  if (!forcarRecarga && fichaComentariosClienteId === clienteId) return fichaComentariosCache;
  const r = await fetch(`/api/clientes/${encodeURIComponent(clienteId)}/comentarios`);
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "falha ao carregar comentários");
  fichaComentariosClienteId = clienteId;
  fichaComentariosCache = data.comentarios || [];
  return fichaComentariosCache;
}

// Balão de nota (Detalhado e painel de Notas — mesmo visual nos dois).
// Ações (registrar como acontecimento / excluir) ficam no canto superior
// direito do balão e só aparecem ao passar o mouse; em tela de toque viram
// um menu "⋯" da nota.
const ICONE_ACONTECIMENTO_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13v8"></path><path d="M12 3v3"></path><path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z"></path></svg>';
const ICONE_LIXEIRA_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"></path><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>';

function construirFichaComentarioItem(c, aoExcluir, aoRegistrar) {
  const item = document.createElement("div");
  item.className = "ficha-chat-item ficha-chat-item-comentario";

  const rail = document.createElement("div");
  rail.className = "ficha-chat-rail";
  const ponto = document.createElement("span");
  ponto.className = "ficha-chat-rail-ponto comentario";
  rail.appendChild(ponto);
  item.appendChild(rail);

  const bolha = document.createElement("div");
  bolha.className = "ficha-comentario";

  const avatar = document.createElement("span");
  avatar.className = "ficha-comentario-avatar";
  avatar.textContent = iniciaisNome(c.autor_nome) || "?";
  avatar.setAttribute("aria-hidden", "true");
  bolha.appendChild(avatar);

  const conteudo = document.createElement("div");
  conteudo.className = "ficha-comentario-conteudo";

  const topo = document.createElement("div");
  topo.className = "ficha-comentario-topo";
  const autor = document.createElement("span");
  autor.className = "ficha-comentario-autor";
  autor.textContent = c.autor_nome || "Usuário";
  topo.appendChild(autor);
  const hora = document.createElement("time");
  hora.className = "ficha-comentario-hora";
  hora.dateTime = c.criado_em;
  hora.textContent = `${formatarDataBRSimples(dataLocalIsoDe(c.criado_em))} às ${horaLocalDe(c.criado_em)}`;
  hora.title = formatarDataHoraChamado(c.criado_em);
  topo.appendChild(hora);
  conteudo.appendChild(topo);

  const podeRegistrar = !!aoRegistrar && podeOperarFicha();
  const podeExcluir = !!(c.pode_excluir && aoExcluir);
  if (podeRegistrar || podeExcluir) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-comentario-acoes";
    const btnMais = document.createElement("button");
    btnMais.type = "button";
    btnMais.className = "ficha-comentario-acao ficha-comentario-mais";
    btnMais.title = "Ações da nota";
    btnMais.setAttribute("aria-label", "Ações da nota");
    btnMais.setAttribute("aria-expanded", "false");
    btnMais.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">more_horiz</span>';
    btnMais.addEventListener("click", (e) => {
      e.stopPropagation();
      const abrir = !acoes.classList.contains("aberto");
      document.querySelectorAll(".ficha-comentario-acoes.aberto").forEach((a) => a.classList.remove("aberto"));
      acoes.classList.toggle("aberto", abrir);
      btnMais.setAttribute("aria-expanded", String(abrir));
    });
    acoes.appendChild(btnMais);
    const grupo = document.createElement("div");
    grupo.className = "ficha-comentario-acoes-grupo";
    if (podeRegistrar) {
      const btnReg = document.createElement("button");
      btnReg.type = "button";
      btnReg.className = "ficha-comentario-acao";
      btnReg.title = "Registrar como acontecimento";
      btnReg.setAttribute("aria-label", "Registrar como acontecimento");
      btnReg.innerHTML = ICONE_ACONTECIMENTO_SVG + '<span class="ficha-comentario-acao-rotulo">Registrar como acontecimento</span>';
      btnReg.addEventListener("click", () => { acoes.classList.remove("aberto"); aoRegistrar(c); });
      grupo.appendChild(btnReg);
    }
    if (podeExcluir) {
      const btnExcluir = document.createElement("button");
      btnExcluir.type = "button";
      btnExcluir.className = "ficha-comentario-acao ficha-comentario-excluir";
      btnExcluir.title = "Excluir nota";
      btnExcluir.setAttribute("aria-label", "Excluir nota");
      btnExcluir.innerHTML = ICONE_LIXEIRA_SVG + '<span class="ficha-comentario-acao-rotulo">Excluir nota</span>';
      btnExcluir.addEventListener("click", () => { acoes.classList.remove("aberto"); aoExcluir(c, btnExcluir); });
      grupo.appendChild(btnExcluir);
    }
    acoes.appendChild(grupo);
    conteudo.appendChild(acoes);
  }

  const texto = document.createElement("p");
  texto.className = "ficha-comentario-texto";
  texto.textContent = c.texto;
  conteudo.appendChild(texto);

  bolha.appendChild(conteudo);
  item.appendChild(bolha);
  return item;
}
// Toque fora fecha o menu "⋯" aberto de uma nota.
document.addEventListener("click", (e) => {
  if (e.target.closest && e.target.closest(".ficha-comentario-acoes")) return;
  document.querySelectorAll(".ficha-comentario-acoes.aberto").forEach((a) => a.classList.remove("aberto"));
});

function construirFichaChatDivisorData(dataIso) {
  const divisor = document.createElement("div");
  divisor.className = "ficha-chat-divisor";
  const span = document.createElement("span");
  span.textContent = formatarDataBRSimples(dataIso) || "Sem data";
  divisor.appendChild(span);
  return divisor;
}

// Rola pro final só depois do nó estar de verdade no documento (scrollHeight
// de um elemento ainda desconectado vem zerado) — por isso o rAF, tanto na
// primeira montagem quanto depois de registrar um acontecimento novo.
//
// `comentarios` (opcional, só o Detalhado passa) entram misturados com os
// acontecimentos: no mesmo dia, acontecimentos (que só têm data) vêm antes
// e os comentários depois, na ordem da hora em que foram escritos.
function renderFichaChat(container, eventos, comentarios = [], opcoes = {}) {
  container.innerHTML = "";
  const itens = (eventos || []).map((ev) => ({
    dia: ev.data || "", chave: `${ev.data || ""} 0`, montar: () => construirFichaChatItem(ev),
  })).concat((comentarios || []).map((c) => {
    const dia = dataLocalIsoDe(c.criado_em);
    return { dia, chave: `${dia} 1 ${c.criado_em}`, montar: () => construirFichaComentarioItem(c, opcoes.aoExcluirComentario, opcoes.aoRegistrarComentario) };
  }));
  if (!itens.length) {
    container.appendChild(construirFichaHistoricoVazio(
      opcoes.vazioTitulo || "Nenhum acontecimento ainda",
      opcoes.vazioTexto || 'Clique em "Adicionar acontecimento" para registrar o primeiro.'
    ));
    return;
  }
  // Formato chat: mais antigo em cima, mais recente embaixo (e rola pro fim).
  itens.sort((a, b) => a.chave.localeCompare(b.chave));
  // Mensagens do mesmo dia ficam juntas sob um só divisor de data (igual
  // chat de verdade) — cada mensagem individual não repete mais a data.
  let dataAnterior = null;
  itens.forEach((it) => {
    if (it.dia !== dataAnterior) {
      container.appendChild(construirFichaChatDivisorData(it.dia));
      dataAnterior = it.dia;
    }
    container.appendChild(it.montar());
  });
  requestAnimationFrame(() => { container.scrollTop = container.scrollHeight; });
}

// --- Modal "Novo acontecimento" compartilhado pela Timeline e Detalhado ---
// Setor e Tag são chips (radio) no próprio modal; a cor de cada chip vem de
// IMPLANTACAO_SETOR_COR/EVENTO_TAG_COR (mesma cor da Timeline).
const overlayFichaChatEvento = el("overlay-ficha-chat-evento");
const formFichaChatEvento = el("form-ficha-chat-evento");
const inputFichaChatEventoTitulo = el("ficha-chat-evento-titulo");
const inputFichaChatEventoData = el("ficha-chat-evento-data");
const inputFichaChatEventoResponsavel = el("ficha-chat-evento-responsavel");
const textareaFichaChatEventoDescricao = el("ficha-chat-evento-descricao");
const btnSalvarFichaChatEvento = el("btn-salvar-ficha-chat-evento");
const fichaChatEventoTextoBotaoSalvar = btnSalvarFichaChatEvento.textContent;
let fichaChatEventoImplantacaoAtual = null;
let fichaChatEventoEditandoId = null;
let fichaChatEventoAoSalvar = null;

el("ficha-chat-evento-setores").querySelectorAll("input").forEach((input) => {
  input.parentElement.style.setProperty("--chip-cor", IMPLANTACAO_SETOR_COR[input.value] || "var(--cinza-500)");
});
el("ficha-chat-evento-tags").querySelectorAll("input").forEach((input) => {
  input.parentElement.style.setProperty("--chip-cor", (input.value && EVENTO_TAG_COR[input.value]) || EVENTO_TAG_COR_PADRAO);
});

function valorRadioFichaChatEvento(nome) {
  const marcado = formFichaChatEvento.querySelector(`input[name="${nome}"]:checked`);
  return marcado ? marcado.value : "";
}

function abrirModalFichaChatEvento(implantacao, evento = null, opcoes = {}) {
  fichaChatEventoImplantacaoAtual = implantacao;
  fichaChatEventoAoSalvar = opcoes.aoSalvar || null;
  fichaChatEventoEditandoId = evento ? evento.id : null;
  formFichaChatEvento.reset();
  el("ficha-chat-evento-modal-titulo").textContent = evento ? "Editar acontecimento" : "Novo acontecimento";
  btnSalvarFichaChatEvento.textContent = evento ? "Salvar alterações" : fichaChatEventoTextoBotaoSalvar;
  if (evento) {
    const marcar = (nome, valor) => {
      const input = [...formFichaChatEvento.querySelectorAll(`input[name="${nome}"]`)].find((i) => i.value === (valor || ""));
      if (input) input.checked = true;
    };
    marcar("ficha-chat-evento-setor", evento.setor);
    marcar("ficha-chat-evento-tag", evento.tag);
    inputFichaChatEventoTitulo.value = evento.titulo || "";
    textareaFichaChatEventoDescricao.value = evento.descricao || "";
    inputFichaChatEventoData.value = evento.data || "";
    inputFichaChatEventoResponsavel.value = evento.responsavel || "";
    overlayFichaChatEvento.classList.remove("hidden");
    inputFichaChatEventoTitulo.focus();
    return;
  }
  if (opcoes.setor) {
    const inputSetor = [...formFichaChatEvento.querySelectorAll('input[name="ficha-chat-evento-setor"]')].find((i) => i.value === opcoes.setor);
    if (inputSetor) inputSetor.checked = true;
  }
  inputFichaChatEventoData.value = dataLocalIsoDe(Date.now());
  inputFichaChatEventoResponsavel.value = document.body.dataset.usuarioResponsavel || "";
  // Texto vindo da caixa do Detalhado / de uma nota vira a descrição.
  if (opcoes.descricao) textareaFichaChatEventoDescricao.value = opcoes.descricao;
  overlayFichaChatEvento.classList.remove("hidden");
  inputFichaChatEventoTitulo.focus();
}

function fecharModalFichaChatEvento() {
  overlayFichaChatEvento.classList.add("hidden");
}

el("ficha-chat-evento-modal-fechar").addEventListener("click", fecharModalFichaChatEvento);
el("ficha-chat-evento-cancelar").addEventListener("click", fecharModalFichaChatEvento);
overlayFichaChatEvento.addEventListener("keydown", (e) => {
  if (e.key === "Escape") fecharModalFichaChatEvento();
});

formFichaChatEvento.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!fichaChatEventoImplantacaoAtual) return;
  const payload = {
    setor: valorRadioFichaChatEvento("ficha-chat-evento-setor"),
    titulo: inputFichaChatEventoTitulo.value.trim(),
    tag: valorRadioFichaChatEvento("ficha-chat-evento-tag"),
    descricao: textareaFichaChatEventoDescricao.value.trim(),
    data: inputFichaChatEventoData.value,
    responsavel: inputFichaChatEventoResponsavel.value.trim(),
  };
  if (!payload.titulo) return;
  btnSalvarFichaChatEvento.disabled = true;
  try {
    const base = `/api/clientes/${fichaChatEventoImplantacaoAtual.id}/eventos`;
    const r = await fetch(fichaChatEventoEditandoId ? `${base}/${fichaChatEventoEditandoId}` : base, {
      method: fichaChatEventoEditandoId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao registrar: ${data.error || "falha desconhecida"}`);
    // Cache da Timeline fica desatualizada com o evento novo — força
    // recarregar na próxima vez que qualquer uma das duas abas for aberta.
    invalidarCacheFichaTimeline(fichaChatEventoImplantacaoAtual.id);
    fecharModalFichaChatEvento();
    if (fichaChatEventoAoSalvar) await fichaChatEventoAoSalvar();
    if (fichaAbaAtual === "historico") mostrarFichaAba("historico");
  } catch (err) {
    alert(`Erro ao registrar: ${String(err)}`);
  } finally {
    btnSalvarFichaChatEvento.disabled = false;
  }
});

// --- Histórico da Ficha (2026-12-04) ---
// Um nível só: seletor [Timeline | Detalhado], sem abas internas.
// - Timeline: "Caminho do cliente", como antes; filtro só de Tags.
// - Detalhado: história completa — acontecimentos registrados + automáticos
//   de migração + chamados/atendimentos (SSXDesk) + NPS (Wootric) + notas.
//   Filtros combináveis: tipo (Tudo/Acontecimentos/Notas), chips de setor
//   (reproduzem as antigas abas CS/Treinamento/Suporte/Comercial/
//   Financeiro/NPS), Tags e, só com o chip Suporte, Chamado/Atendimento/
//   Registrado.
// "Nota" é o rótulo de tela do que o banco chama de comentário
// (cliente_comentarios) — só mudou o nome exibido.

const FICHA_HISTORICO_VISOES = [["timeline", "Timeline"], ["detalhado", "Detalhado"]];
let fichaHistoricoVisao = "timeline";

// Tipo: Chamados e NPS NÃO são tipos — aparecem em "Tudo" e nos chips de
// setor (Suporte, NPS). "Acontecimentos" = registrados + automáticos de
// migração.
const FICHA_DETALHADO_FILTROS = [
  ["tudo", "Tudo"],
  ["acontecimentos", "Acontecimentos"],
  ["notas", "Notas"],
];
let fichaDetalhadoFiltro = "tudo";

// [chave, rótulo, setores dos acontecimentos que entram]. CS junta
// Implantação e Migração, igual à antiga aba CS. Nota entra no chip da
// ÁREA ATUAL de quem escreveu (autor_area, de usuarios.area).
const FICHA_HISTORICO_SETORES = [
  ["", "Todos", []],
  ["cs", "CS", ["CS", "Implantação", "Migração"]],
  ["treinamento", "Treinamento", ["Treinamento"]],
  ["suporte", "Suporte", ["Suporte"]],
  ["comercial", "Comercial", ["Comercial"]],
  ["financeiro", "Financeiro", ["Financeiro"]],
  ["nps", "NPS", ["NPS"]],
];
let fichaDetalhadoSetor = "";

const FICHA_SUPORTE_FILTROS_CATEGORIA = [
  ["", "Todos os tipos"],
  ["chamado", "Chamado"],
  ["atendimento", "Atendimento"],
  ["registrado", "Acontecimento registrado"],
];
let fichaSuporteFiltroCategoria = "";

// Texto digitado e ainda não salvo na caixa do Detalhado: sobrevive ao
// redesenho da aba (troca de filtro, chamados/NPS chegando em segundo plano).
let fichaNotaRascunho = { clienteId: null, texto: "" };

function podeOperarFicha() {
  return document.body.dataset.usuarioPerfil !== "visualizacao";
}

// Chamado/atendimento do SSXDesk e avaliação da Wootric: entram em "Tudo" e
// nos chips, nunca em "Acontecimentos".
function eventoHistoricoExterno(ev) {
  const id = String(ev.id || "");
  return id.startsWith("sintetico-chamado-") || id.startsWith("sintetico-wootric-");
}

function categoriaSuporteDoEvento(ev) {
  if (String(ev.id || "").startsWith("sintetico-chamado-")) {
    return ev.categoriaChamado === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? "atendimento" : "chamado";
  }
  return "registrado";
}

// Aplica setor + tags (+ subfiltro do Suporte) e separa por tipo — os
// contadores do filtro de tipo mostram o que sobra com os outros filtros.
function filtrarFichaDetalhado(eventos, notas) {
  const setores = (FICHA_HISTORICO_SETORES.find(([chave]) => chave === fichaDetalhadoSetor) || FICHA_HISTORICO_SETORES[0])[2];
  const subfiltroSuporte = fichaDetalhadoSetor === "suporte" ? fichaSuporteFiltroCategoria : "";
  const filtroTagAtivo = fichaTimelineTagsExcluidas.size > 0;

  const eventosFiltrados = (eventos || []).filter((ev) =>
    (!setores.length || setores.includes(ev.setor))
    && !fichaTimelineTagsExcluidas.has(ev.tag || FICHA_TIMELINE_SEM_TAG)
    && (!subfiltroSuporte || categoriaSuporteDoEvento(ev) === subfiltroSuporte)
  );
  // Nota não tem tag nem categoria de suporte: some com esses filtros.
  const notasFiltradas = filtroTagAtivo || subfiltroSuporte ? [] : (notas || []).filter((n) =>
    !setores.length || setores.includes(n.autor_area)
  );
  const acontecimentos = eventosFiltrados.filter((ev) => !eventoHistoricoExterno(ev));
  return {
    tudo: { eventos: eventosFiltrados, notas: notasFiltradas },
    acontecimentos: { eventos: acontecimentos, notas: [] },
    notas: { eventos: [], notas: notasFiltradas },
  };
}

// Avisos de fonte que não carregou (ou ainda está carregando) — só quando o
// filtro atual mostraria dados dela.
function avisosFichaDetalhado(implantacao) {
  const avisos = [];
  const mostraChamados = fichaDetalhadoFiltro === "tudo" && ["", "suporte"].includes(fichaDetalhadoSetor);
  const mostraWootric = fichaDetalhadoFiltro === "tudo" && ["", "nps"].includes(fichaDetalhadoSetor);
  if (mostraChamados) {
    const carregando = fichaChamadosClienteId !== implantacao.id || fichaChamadosAtual === null;
    if (carregando) avisos.push("Buscando chamados e atendimentos do SSXDesk...");
    else if (fichaChamadosAtual === "erro") avisos.push(`Não foi possível carregar chamados do SSXDesk: ${fichaChamadosErro || "tente novamente mais tarde."}`);
  }
  if (mostraWootric && fichaWootricClienteId === implantacao.id && fichaWootricAtual === "erro") {
    avisos.push("Não foi possível carregar as avaliações da Wootric. Os acontecimentos NPS registrados continuam disponíveis.");
  }
  return avisos;
}

function renderFichaDetalhado(card, implantacao) {
  const migracoes = (fichaClienteAtual && fichaClienteAtual.migracoes) || [];
  const eventos = montarFichaChatEventos(
    fichaTimelineClienteIdCache === implantacao.id ? fichaTimelineEventosCache : [], migracoes,
    fichaChamadosConcluidosAtuais(implantacao.id), fichaWootricAtuaisValidas(implantacao.id),
    fichaFlagsAtuais(implantacao)
  );
  const notas = fichaComentariosClienteId === implantacao.id ? fichaComentariosCache : [];
  const porTipo = filtrarFichaDetalhado(eventos, notas);

  FICHA_DETALHADO_FILTROS.forEach(([chave]) => {
    const grupo = porTipo[chave];
    card._fichaDetalhadoContadores[chave].textContent = String(grupo.eventos.length + grupo.notas.length);
  });

  card._fichaDetalhadoAvisos.innerHTML = "";
  avisosFichaDetalhado(implantacao).forEach((texto) => {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = texto;
    card._fichaDetalhadoAvisos.appendChild(p);
  });

  const filtroAtivo = fichaDetalhadoSetor || fichaTimelineTagsExcluidas.size > 0;
  const atual = porTipo[fichaDetalhadoFiltro] || porTipo.tudo;
  fichaChatAoEditarEvento = (ev) => abrirModalFichaChatEvento(implantacao, ev);
  renderFichaChat(card._fichaChatLista, atual.eventos, atual.notas, {
    aoExcluirComentario: (c, btn) => excluirFichaComentario(implantacao, c, btn),
    aoRegistrarComentario: (c) => abrirModalFichaChatEvento(implantacao, null, { descricao: c.texto }),
    vazioTitulo: filtroAtivo ? "Nada com esses filtros"
      : fichaDetalhadoFiltro === "notas" ? "Nenhuma nota ainda" : "Nada registrado ainda",
    vazioTexto: filtroAtivo ? "Troque o setor ou as tags para ver mais registros."
      : fichaDetalhadoFiltro === "notas" ? "Escreva no campo abaixo — notas ficam só aqui, fora da Timeline."
      : "Registre um acontecimento ou escreva uma nota no campo abaixo.",
  });
  fichaChatAoEditarEvento = null;
}

async function carregarFichaDetalhadoChat(implantacao, forcarRecarga, card) {
  const chatEl = card._fichaChatLista;
  chatEl.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    await Promise.all([
      obterFichaTimelineEventos(implantacao.id, forcarRecarga),
      obterFichaComentarios(implantacao.id, forcarRecarga),
    ]);
    renderFichaDetalhado(card, implantacao);
  } catch (err) {
    mostrarErroEmNode(chatEl, String(err));
  }
}

// Notas mudaram (criada/excluída): redesenha quem estiver mostrando elas.
// Ponto único de aviso — o painel lateral de Notas (etapa 5) entra aqui.
function fichaNotasMudaram(clienteId) {
  atualizarContadorNotas(clienteId);
  if (painelNotasAberto() && painelNotasCliente?.id === clienteId) renderPainelNotas();
  if (fichaAbaAtual === "historico" && fichaHistoricoVisao === "detalhado"
    && fichaClienteAtual?.implantacao?.id === clienteId) {
    mostrarFichaAba("historico");
  }
}

// Grava uma nota e atualiza o cache compartilhado. Usado pela caixa do
// Detalhado (e, na etapa 5, pelo painel de Notas). Lança erro se falhar.
async function salvarNotaFicha(clienteId, texto) {
  const r = await fetch(`/api/clientes/${clienteId}/comentarios`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texto }),
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "falha desconhecida");
  if (fichaComentariosClienteId === clienteId) fichaComentariosCache = fichaComentariosCache.concat([data.comentario]);
  fichaNotasMudaram(clienteId);
  return data.comentario;
}

// --- Painel lateral "Notas" da Ficha (2026-12-04) ---
// Drawer por cima do conteúdo (position: fixed, ~380px; tela inteira no
// celular): não empurra nem redimensiona a página — nenhuma aba muda de
// layout ao abrir/fechar (a Timeline, que recalcula pela largura, nem
// percebe). Lê e grava as MESMAS notas do Histórico → Detalhado
// (cache fichaComentariosCache + salvarNotaFicha/fichaNotasMudaram).
// Desligável em produção: NOTAS_PAINEL_ATIVO=0 (app.py) esconde o botão.
let painelNotasCliente = null;
let painelNotasRascunho = { clienteId: null, texto: "" };

function painelNotasHabilitado() {
  return document.body.dataset.painelNotas === "1";
}

function painelNotasAberto() {
  const painel = el("painel-notas");
  return !!painel && !painel.classList.contains("hidden");
}

// Botão "Notas (N)" do cabeçalho da Ficha, ao lado do lápis.
function construirBotaoNotasCabecalho(implantacao) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary ficha-header-notas";
  btn.id = "ficha-header-notas";
  btn.title = "Notas do cliente";
  btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">sticky_note_2</span><span class="ficha-header-notas-texto">Notas</span>';
  btn.addEventListener("click", () => abrirPainelNotas(implantacao));
  // Contagem: do cache se já carregado pra este cliente; senão busca.
  if (fichaComentariosClienteId === implantacao.id) {
    atualizarContadorNotas(implantacao.id, btn);
  } else {
    obterFichaComentarios(implantacao.id, false)
      .then(() => atualizarContadorNotas(implantacao.id))
      .catch(() => {});
  }
  return btn;
}

// `btn`: o botão recém-criado (ainda fora da página); sem ele, usa o do
// cabeçalho atual — só se o cabeçalho for deste mesmo cliente.
function atualizarContadorNotas(clienteId, btn) {
  if (fichaComentariosClienteId !== clienteId) return;
  const n = fichaComentariosCache.length;
  if (!btn && fichaClienteAtual?.implantacao?.id === clienteId) btn = el("ficha-header-notas");
  if (btn) {
    btn.querySelector(".ficha-header-notas-texto").textContent = `Notas (${n})`;
    btn.setAttribute("aria-label", `Notas do cliente: ${n}`);
  }
  const contador = el("painel-notas-contador");
  if (contador && painelNotasCliente?.id === clienteId) contador.textContent = `(${n})`;
}

async function abrirPainelNotas(implantacao) {
  if (!implantacao) return;
  painelNotasCliente = implantacao;
  const painel = el("painel-notas");
  const rodape = el("painel-notas-rodape");
  rodape.innerHTML = "";
  let composer = null;
  if (podeOperarFicha()) {
    composer = construirComposerNota(implantacao, {
      classe: "painel-notas-composer",
      placeholder: "Escreva uma nota…",
      rotuloSalvar: "Salvar",
      dica: "Ctrl+Enter salva",
      rascunho: {
        ler: () => (painelNotasRascunho.clienteId === implantacao.id ? painelNotasRascunho.texto : ""),
        gravar: (texto) => { painelNotasRascunho = { clienteId: implantacao.id, texto }; },
      },
    });
    rodape.appendChild(composer);
  }
  rodape.classList.toggle("hidden", !composer);
  el("painel-notas-fundo").classList.remove("hidden");
  painel.classList.remove("hidden");
  el("ficha-header-notas")?.setAttribute("aria-expanded", "true");
  if (composer) { composer._ajustar(); composer._focar(); } else el("painel-notas-fechar").focus({ preventScroll: true });

  const lista = el("painel-notas-lista");
  if (fichaComentariosClienteId !== implantacao.id) {
    lista.innerHTML = '<p class="placeholder">Carregando...</p>';
    try {
      await obterFichaComentarios(implantacao.id, false);
    } catch (err) {
      lista.innerHTML = "";
      mostrarErroEmNode(lista, String(err));
      return;
    }
  }
  renderPainelNotas();
}

function fecharPainelNotas() {
  if (!painelNotasAberto()) return;
  el("painel-notas").classList.add("hidden");
  el("painel-notas-fundo").classList.add("hidden");
  const btn = el("ficha-header-notas");
  if (btn) {
    btn.setAttribute("aria-expanded", "false");
    // Sem rolar: o foco volta ao botão sem mexer na posição da página.
    if (telaNavAtual === "ficha") btn.focus({ preventScroll: true });
  }
}

// Formato chat: mais antiga em cima, mais recente embaixo (junto da caixa),
// abrindo já rolado até o fim. Mesmo balão do Detalhado.
function renderPainelNotas() {
  const implantacao = painelNotasCliente;
  const lista = el("painel-notas-lista");
  if (!implantacao || !lista) return;
  lista.innerHTML = "";
  const notas = fichaComentariosClienteId === implantacao.id ? fichaComentariosCache.slice() : [];
  atualizarContadorNotas(implantacao.id);
  if (!notas.length) {
    lista.appendChild(construirFichaHistoricoVazio(
      "Nenhuma nota ainda",
      podeOperarFicha() ? "Escreva no campo abaixo. Notas ficam só aqui e no Detalhado, fora da Timeline." : "Esse cliente ainda não tem notas."
    ));
    return;
  }
  notas.sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)));
  notas.forEach((c) => {
    const item = construirFichaComentarioItem(
      c,
      (nota, btn) => excluirFichaComentario(implantacao, nota, btn),
      (nota) => abrirModalFichaChatEvento(implantacao, null, { descricao: nota.texto })
    );
    item.classList.add("painel-notas-item");
    lista.appendChild(item);
  });
  lista.scrollTop = lista.scrollHeight;
}

el("painel-notas-fechar").addEventListener("click", fecharPainelNotas);
el("painel-notas-fundo").addEventListener("click", fecharPainelNotas);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !painelNotasAberto()) return;
  // Esc dentro de um modal (ex.: "Novo acontecimento" aberto pelo painel)
  // fecha só o modal.
  if (e.target.closest && e.target.closest(".overlay")) return;
  if (document.querySelector(".overlay:not(.hidden)")) return;
  fecharPainelNotas();
});
async function excluirFichaComentario(implantacao, comentario, btn) {
  if (!confirm("Excluir esta nota?")) return;
  btn.disabled = true;
  try {
    const r = await fetch(`/api/clientes/${implantacao.id}/comentarios/${comentario.id}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      btn.disabled = false;
      return alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`);
    }
    if (fichaComentariosClienteId === implantacao.id) {
      fichaComentariosCache = fichaComentariosCache.filter((c) => c.id !== comentario.id);
    }
    fichaNotasMudaram(implantacao.id);
  } catch (err) {
    btn.disabled = false;
    alert(`Erro ao excluir: ${String(err)}`);
  }
}

// Caixa de escrita de nota — componente único (Detalhado e painel de Notas).
// opcoes: rascunho {ler(), gravar(texto)}, placeholder, rotuloSalvar, dica,
// classe, comAcontecimento (botão "Registrar acontecimento", só no
// Detalhado — abre a janela de sempre com o texto digitado), aoSalvar.
function construirComposerNota(implantacao, opcoes = {}) {
  const rascunho = opcoes.rascunho || {
    ler: () => (fichaNotaRascunho.clienteId === implantacao.id ? fichaNotaRascunho.texto : ""),
    gravar: (texto) => { fichaNotaRascunho = { clienteId: implantacao.id, texto }; },
  };
  const composer = document.createElement("form");
  composer.className = "ficha-comentario-composer" + (opcoes.classe ? ` ${opcoes.classe}` : "");

  const textarea = document.createElement("textarea");
  textarea.className = "ficha-comentario-composer-texto";
  textarea.rows = 1;
  textarea.maxLength = 4000;
  textarea.placeholder = opcoes.placeholder || "Escreva uma nota…";
  textarea.setAttribute("aria-label", "Nova nota");
  textarea.value = rascunho.ler();
  composer.appendChild(textarea);

  const acoes = document.createElement("div");
  acoes.className = "ficha-comentario-composer-acoes";
  const dica = document.createElement("span");
  dica.className = "ficha-comentario-composer-dica";
  dica.textContent = opcoes.dica || "Ctrl + Enter salva a nota";
  acoes.appendChild(dica);

  if (opcoes.comAcontecimento) {
  const btnAcontecimento = document.createElement("button");
  btnAcontecimento.type = "button";
  btnAcontecimento.className = "btn-secondary ficha-comentario-composer-btn";
  btnAcontecimento.title = "Registrar um acontecimento (entra na Timeline)";
  btnAcontecimento.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13v8"></path><path d="M12 3v3"></path><path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z"></path></svg><span>Registrar acontecimento</span>';
  btnAcontecimento.addEventListener("click", () => {
    abrirModalFichaChatEvento(implantacao, null, {
      descricao: textarea.value.trim(),
      aoSalvar: () => rascunho.gravar(""),
    });
  });
  acoes.appendChild(btnAcontecimento);
  }

  const btnEnviar = document.createElement("button");
  btnEnviar.type = "submit";
  btnEnviar.className = "btn-primary ficha-comentario-composer-btn";
  btnEnviar.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><span>${opcoes.rotuloSalvar || "Salvar nota"}</span>`;
  acoes.appendChild(btnEnviar);
  composer.appendChild(acoes);

  // Cresce com o texto até um limite (depois rola dentro do próprio campo).
  let enviando = false;
  const ajustarAltura = () => {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 112)}px`; // ~5 linhas
    // Barra de rolagem só quando passa do limite.
    textarea.style.overflowY = textarea.scrollHeight > 112 ? "auto" : "hidden";
    btnEnviar.disabled = enviando || !textarea.value.trim();
  };
  textarea.addEventListener("input", () => {
    rascunho.gravar(textarea.value);
    ajustarAltura();
  });
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      composer.requestSubmit();
    }
  });
  requestAnimationFrame(ajustarAltura);

  composer.addEventListener("submit", async (e) => {
    e.preventDefault();
    const texto = textarea.value.trim();
    if (!texto || enviando) return;
    enviando = true;
    btnEnviar.disabled = true;
    textarea.disabled = true;
    try {
      rascunho.gravar("");
      await salvarNotaFicha(implantacao.id, texto);
      // Se a caixa continua na tela (painel), limpa e devolve o foco.
      enviando = false;
      textarea.disabled = false;
      textarea.value = "";
      ajustarAltura();
      if (composer.isConnected) textarea.focus({ preventScroll: true });
      opcoes.aoSalvar?.();
    } catch (err) {
      rascunho.gravar(texto);
      alert(`Erro ao salvar nota: ${String(err.message || err)}`);
      enviando = false;
      textarea.disabled = false;
      ajustarAltura();
    }
  });
  composer._focar = () => textarea.focus({ preventScroll: true });
  composer._ajustar = ajustarAltura;
  return composer;
}

function construirFichaDetalhadoComposer(implantacao) {
  return construirComposerNota(implantacao, {
    comAcontecimento: true,
    placeholder: "Escreva uma nota… (não entra na Timeline)",
  });
}

// Controle segmentado (mesmo visual do filtro de tipo do Detalhado).
function construirSeletorSegmentadoFicha(opcoes, ativa, aoTrocar, rotuloAria) {
  const grupo = document.createElement("div");
  grupo.className = "ficha-detalhado-filtros";
  grupo.setAttribute("role", "tablist");
  if (rotuloAria) grupo.setAttribute("aria-label", rotuloAria);
  const botoes = {};
  opcoes.forEach(([chave, rotulo]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ficha-detalhado-filtro" + (chave === ativa ? " ativo" : "");
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(chave === ativa));
    const texto = document.createElement("span");
    texto.textContent = rotulo;
    btn.appendChild(texto);
    btn.addEventListener("click", () => { if (chave !== ativa) aoTrocar(chave); });
    botoes[chave] = btn;
    grupo.appendChild(btn);
  });
  grupo._botoes = botoes;
  return grupo;
}

// `barra`: a linha de controles do Histórico (já com [Timeline | Detalhado]);
// tipo, setor, subfiltro do Suporte, Tags, Atualizar e ⓘ entram nela.
function construirFichaDetalhadoChat(implantacao, barra) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-detalhado-card";

  if (!implantacao) {
    card.appendChild(construirFichaHistoricoVazio(
      "Sem Implantação",
      "Esse cliente não tem Implantação — não há histórico detalhado pra mostrar."
    ));
    return card;
  }

  // Tipo (com contadores).
  const tipos = construirSeletorSegmentadoFicha(FICHA_DETALHADO_FILTROS, fichaDetalhadoFiltro, (chave) => {
    fichaDetalhadoFiltro = chave;
    mostrarFichaAba("historico");
  }, "Tipo de registro");
  card._fichaDetalhadoContadores = {};
  Object.entries(tipos._botoes).forEach(([chave, btn]) => {
    const contador = document.createElement("span");
    contador.className = "ficha-detalhado-filtro-contador";
    contador.textContent = "–";
    btn.appendChild(contador);
    card._fichaDetalhadoContadores[chave] = contador;
  });
  barra.appendChild(tipos);

  // Setor: dropdown (sem rótulo). CS = CS + Implantação + Migração.
  const selectSetor = document.createElement("select");
  selectSetor.className = "ficha-historico-select";
  selectSetor.setAttribute("aria-label", "Setor");
  FICHA_HISTORICO_SETORES.forEach(([chave, rotulo]) => {
    const opt = document.createElement("option");
    opt.value = chave;
    opt.textContent = chave ? rotulo : "Todos os setores";
    selectSetor.appendChild(opt);
  });
  selectSetor.value = fichaDetalhadoSetor;
  selectSetor.classList.toggle("ativo", !!fichaDetalhadoSetor);
  selectSetor.addEventListener("change", () => {
    fichaDetalhadoSetor = selectSetor.value;
    mostrarFichaAba("historico");
  });
  barra.appendChild(selectSetor);

  // Só com Suporte: Chamado / Atendimento / Registrado.
  if (fichaDetalhadoSetor === "suporte") {
    const selectCategoria = document.createElement("select");
    selectCategoria.className = "ficha-historico-select";
    selectCategoria.setAttribute("aria-label", "Tipo no suporte");
    FICHA_SUPORTE_FILTROS_CATEGORIA.forEach(([valor, rotulo]) => {
      const opt = document.createElement("option");
      opt.value = valor;
      opt.textContent = rotulo;
      selectCategoria.appendChild(opt);
    });
    selectCategoria.value = fichaSuporteFiltroCategoria;
    selectCategoria.classList.toggle("ativo", !!fichaSuporteFiltroCategoria);
    selectCategoria.addEventListener("change", () => {
      fichaSuporteFiltroCategoria = selectCategoria.value;
      mostrarFichaAba("historico");
    });
    barra.appendChild(selectCategoria);
  }

  // Tags (mesmo filtro da Timeline) + Atualizar + ⓘ, à direita.
  const direita = document.createElement("div");
  direita.className = "ficha-historico-topo-direita";
  const opcoesTags = EVENTO_TAGS_FILTRAVEIS.map(([nome, cor]) => [nome, nome, cor])
    .concat([[FICHA_TIMELINE_SEM_TAG, "(Sem tag)", EVENTO_TAG_COR_PADRAO]]);
  direita.appendChild(construirFiltroExcelCheckbox("Tags", opcoesTags, fichaTimelineTagsExcluidas, () => renderFichaDetalhado(card, implantacao)));
  direita.appendChild(construirBotaoAtualizarHistorico(() => carregarFichaDetalhadoChat(implantacao, true, card)));
  direita.appendChild(construirInfoHistorico(
    "Acontecimento: entra na Timeline. Nota: anotação interna, só aparece aqui."
  ));
  barra.appendChild(direita);

  const avisos = document.createElement("div");
  avisos.className = "ficha-detalhado-avisos";
  card.appendChild(avisos);
  card._fichaDetalhadoAvisos = avisos;

  const chat = document.createElement("div");
  chat.className = "ficha-chat-lista";
  card.appendChild(chat);
  card._fichaChatLista = chat;

  // Caixa de escrita fixa no rodapé (formato chat).
  if (podeOperarFicha()) card.appendChild(construirFichaDetalhadoComposer(implantacao));

  if (fichaTimelineClienteIdCache === implantacao.id && fichaComentariosClienteId === implantacao.id) {
    renderFichaDetalhado(card, implantacao);
  } else {
    carregarFichaDetalhadoChat(implantacao, false, card);
  }
  return card;
}

// Atualizar (só ícone) e ⓘ da barra do Histórico — mesmos nas duas visões.
function construirBotaoAtualizarHistorico(aoClicar) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary ficha-historico-btn-icone";
  btn.title = "Atualizar";
  btn.setAttribute("aria-label", "Atualizar");
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>';
  btn.addEventListener("click", aoClicar);
  return btn;
}

function construirInfoHistorico(texto) {
  const info = document.createElement("span");
  info.className = "material-symbols-outlined ficha-historico-info";
  info.textContent = "info";
  info.tabIndex = 0;
  info.title = texto;
  info.setAttribute("aria-label", texto);
  return info;
}

function construirFichaHistorico(implantacao) {
  const wrap = document.createElement("div");
  wrap.className = "ficha-historico-wrap";
  const topo = document.createElement("div");
  topo.className = "ficha-historico-topo";
  topo.appendChild(construirSeletorSegmentadoFicha(FICHA_HISTORICO_VISOES, fichaHistoricoVisao, (chave) => {
    fichaHistoricoVisao = chave;
    mostrarFichaAba("historico");
  }, "Visualização do histórico"));
  wrap.appendChild(topo);
  wrap.appendChild(fichaHistoricoVisao === "detalhado"
    ? construirFichaDetalhadoChat(implantacao, topo)
    : construirFichaTimelineCard(implantacao, topo));
  return wrap;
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
  if (card) slot.appendChild(card);
}

// Dados de chamados/NPS chegaram: na Visão Geral, só o cartão muda; no
// Histórico (Timeline/Detalhado/Suporte/NPS, que misturam esses dados nos
// acontecimentos) a aba é redesenhada como antes.
function atualizarFichaAposSegundoPlano(tipo, areasHistorico) {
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
  // Avaliações de NPS (Wootric, buscadas pelo IdCentral) — carrega em segundo
  // plano (ver carregarWootricFicha); fichaWootricAtual só tem dado de
  // verdade se for deste mesmo cliente.
  // Cada um num "slot" próprio (display: contents) que é preenchido de novo
  // sozinho quando os dados chegam — ver preencherSlotFicha.
  const slotWootric = document.createElement("div");
  slotWootric.id = "ficha-slot-wootric";
  slotWootric.className = "ficha-slot";
  preencherSlotFicha(slotWootric, "wootric", implantacao);
  colEsquerda.appendChild(slotWootric);
  // Chamados de suporte abertos (ssxdesk, buscados pelo IdCentral) — mesmo
  // padrão de carregamento em segundo plano (ver carregarChamadosFicha).
  const slotChamados = document.createElement("div");
  slotChamados.id = "ficha-slot-chamados";
  slotChamados.className = "ficha-slot";
  preencherSlotFicha(slotChamados, "chamados", implantacao);
  colEsquerda.appendChild(slotChamados);

  const colDireita = document.createElement("div");
  colDireita.className = "ficha-coluna";
  colDireita.appendChild(construirFichaResumoCard(implantacao, migracao));
  const operacional = construirFichaOperacionalCard(idcentral, implantacao, credencialConfigurada, credencialLogin, false);
  if (operacional) colDireita.appendChild(operacional);

  colunas.appendChild(colEsquerda);
  colunas.appendChild(colDireita);
  wrap.appendChild(colunas);

  return wrap;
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
  grid.appendChild(criarInfoItem("Responsável", responsavelExibido(implantacao)));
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

  const acoes = document.createElement("div");
  acoes.className = "ficha-acoes";

  const btnEmail = document.createElement("button");
  btnEmail.className = "btn-secondary";
  btnEmail.textContent = "Gerar e-mail de boas-vindas";
  btnEmail.addEventListener("click", () => abrirEmailBoasVindas());
  acoes.appendChild(btnEmail);
  sec.appendChild(acoes);

  wrap.appendChild(sec);
  wrap.appendChild(construirFichaDescricaoImplantacaoCard(implantacao));
  wrap.appendChild(construirPainelDiagnosticoProntidao());
  wrap.appendChild(construirPainelObjetivosImplantacao());
  return wrap;
}

// ── Projetos do cliente (2026-12) ──────────────────────────────────────────
// Aba Projetos da Ficha: seletor [Ativos | Histórico (N)] (troca de
// visualização, não sub-aba — regra de 2026-12-04), cartões dos projetos e
// o detalhe de um projeto (Dados, Etapas, Histórico do projeto). Encerrado
// (concluído/cancelado) é só leitura, com "Reabrir". O cartão
// (construirCardProjeto) é o mesmo do CRM → Projetos.
// URL: /cliente/<IdCentral>/projetos?projeto=<id> abre direto um projeto.
const PROJETO_STATUS_LABELS = {
  planejado: "Planejado",
  em_andamento: "Em andamento",
  paralisado: "Paralisado",
  concluido: "Concluído",
  cancelado: "Cancelado",
};
const PROJETO_STATUS_ATIVOS = ["planejado", "em_andamento", "paralisado"];
const PROJETO_ETAPA_ESTADOS = [["pendente", "Pendente"], ["em_andamento", "Em andamento"], ["concluido", "Concluído"]];
const FICHA_PROJETOS_VISOES = (totalHistorico) => [
  ["ativos", "Ativos"],
  ["historico", `Histórico${totalHistorico ? ` (${totalHistorico})` : ""}`],
];

let fichaProjetosVisao = "ativos";
let fichaProjetosClienteId = null;
let fichaProjetoAbertoId = null;
// Projeto a abrir quando a aba montar: vindo do ?projeto= da URL (F5/link
// direto — lido já no carregamento, porque a troca de aba reescreve a URL
// sem a query) ou do clique num cartão do CRM → Projetos.
let fichaProjetoPendente = (() => {
  if (!/\/projetos\/?$/.test(window.location.pathname)) return null;
  const id = Number(new URLSearchParams(window.location.search).get("projeto"));
  return id || null;
})();

async function requisicaoProjeto(url, method = "GET", body) {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Erro ao salvar.");
  return data;
}

function seloStatusProjeto(status) {
  const selo = document.createElement("span");
  selo.className = `proj-selo proj-selo-${status}`;
  selo.textContent = PROJETO_STATUS_LABELS[status] || status;
  return selo;
}

function textoPrazoProjeto(p) {
  if (!p.prazo) return "Sem prazo";
  return formatarDataBRSimples(p.prazo) || p.prazo;
}

function construirBarraProgressoProjeto(p) {
  const wrap = document.createElement("div");
  wrap.className = "proj-progresso";
  const topo = document.createElement("div");
  topo.className = "proj-progresso-topo";
  const rotulo = document.createElement("span");
  rotulo.textContent = "Progresso";
  const valor = document.createElement("strong");
  valor.textContent = `${p.progresso}%`;
  topo.append(rotulo, valor);
  const barra = document.createElement("span");
  barra.className = "ficha-objetivo-progresso-barra";
  const fill = document.createElement("span");
  fill.className = "ficha-objetivo-progresso-barra-fill";
  fill.style.width = `${p.progresso}%`;
  barra.appendChild(fill);
  wrap.append(topo, barra);
  return wrap;
}

// Cartão de um projeto — Ficha (sem dados do cliente) e CRM → Projetos
// (`comCliente`: nome do cliente, fase, CSM e Comercial).
function construirCardProjeto(p, { comCliente = false, aoAbrir } = {}) {
  const card = document.createElement("article");
  card.className = "proj-card" + (p.ativo ? "" : " encerrado");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.addEventListener("click", () => aoAbrir && aoAbrir(p));
  card.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && aoAbrir) { e.preventDefault(); aoAbrir(p); }
  });

  const topo = document.createElement("div");
  topo.className = "proj-card-topo";
  const titulo = document.createElement("h4");
  titulo.className = "proj-card-titulo";
  titulo.textContent = p.titulo;
  topo.appendChild(titulo);
  topo.appendChild(seloStatusProjeto(p.status));
  card.appendChild(topo);

  const c = p.cliente;
  if (comCliente && c) {
    const nome = document.createElement("p");
    nome.className = "proj-card-cliente";
    nome.textContent = c.cliente || c.idcentral;
    card.appendChild(nome);
  }

  const selos = document.createElement("div");
  selos.className = "proj-card-selos";
  if (comCliente && c) {
    const fase = document.createElement("span");
    fase.className = "proj-selo proj-selo-fase";
    fase.textContent = faseExibida(c) || "—";
    selos.appendChild(fase);
  }
  if (p.sem_movimentacao) {
    const parado = document.createElement("span");
    parado.className = "proj-selo proj-selo-alerta";
    parado.textContent = `Sem movimentação há ${p.dias_sem_movimentacao} dias`;
    selos.appendChild(parado);
  }
  if (selos.childElementCount) card.appendChild(selos);

  const info = document.createElement("dl");
  info.className = "proj-card-info";
  const linha = (rotulo, valor, classe) => {
    const dt = document.createElement("dt");
    dt.textContent = rotulo;
    const dd = document.createElement("dd");
    dd.textContent = valor === null || valor === undefined || valor === "" ? "—" : String(valor);
    if (classe) dd.className = classe;
    info.append(dt, dd);
  };
  if (comCliente && c) {
    linha("CSM", responsavelExibido(c));
    linha("Comercial", c.vendedor);
  }
  linha("Prazo", textoPrazoProjeto(p), p.prazo_vencido ? "proj-prazo-vencido" : "");
  linha("Placas", p.qtd_placas);
  if (!p.ativo) linha("Encerrado em", formatarDataBRSimples(p.data_fim) || p.data_fim);
  card.appendChild(info);

  if (p.status === "paralisado" && p.motivo_parado) {
    const motivo = document.createElement("p");
    motivo.className = "proj-card-motivo";
    motivo.textContent = `Parado: ${p.motivo_parado}`;
    card.appendChild(motivo);
  }
  card.appendChild(construirBarraProgressoProjeto(p));
  return card;
}

// Depois de qualquer escrita: relê os projetos do cliente, atualiza a
// contagem "Projetos (N)" e a Timeline (os marcos viram acontecimentos).
async function recarregarProjetosFicha(clienteId) {
  const data = await requisicaoProjeto(`/api/clientes/${clienteId}/projetos`);
  if (!fichaClienteAtual || fichaClienteAtual.implantacao?.id !== clienteId) return;
  fichaClienteAtual.projetos = data.projetos || [];
  fichaClienteAtual.implantacao.projetos_ativos = fichaClienteAtual.projetos.filter((p) => p.ativo).length;
  invalidarCacheFichaTimeline(clienteId);
  aplicarVisibilidadeAbasFicha(fichaClienteAtual);
  if (fichaAbaAtual === "projetos") mostrarFichaAba("projetos");
}

function sincronizarUrlProjetoFicha() {
  if (fichaAbaAtual !== "projetos" || !fichaClienteAtual) return;
  const caminho = caminhoFichaCliente(fichaClienteAtual.idcentral, "projetos");
  const alvo = caminho + (fichaProjetoAbertoId ? `?projeto=${fichaProjetoAbertoId}` : "");
  if (window.location.pathname + window.location.search !== alvo) {
    history.replaceState({ ...(history.state || {}), sub: "projetos" }, "", alvo);
  }
}

function abrirProjetoNaFicha(projetoId) {
  fichaProjetoAbertoId = projetoId;
  mostrarFichaAba("projetos");
  window.scrollTo({ top: 0 });
}

function construirFichaProjetos(implantacao, projetos) {
  const wrap = document.createElement("div");
  wrap.className = "proj-ficha";
  if (!implantacao) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Esse cliente não tem cadastro — não há projetos pra mostrar.";
    wrap.appendChild(p);
    return wrap;
  }
  // Trocou de cliente: volta pra lista de ativos (ou abre o projeto pedido).
  if (fichaProjetosClienteId !== implantacao.id) {
    fichaProjetosClienteId = implantacao.id;
    fichaProjetosVisao = "ativos";
    fichaProjetoAbertoId = null;
  }
  if (fichaProjetoPendente) {
    fichaProjetoAbertoId = fichaProjetoPendente;
    fichaProjetoPendente = null;
  }
  const lista = projetos || [];
  const aberto = fichaProjetoAbertoId ? lista.find((p) => p.id === fichaProjetoAbertoId) : null;
  if (fichaProjetoAbertoId && !aberto) fichaProjetoAbertoId = null;
  queueMicrotask(sincronizarUrlProjetoFicha);
  if (aberto) {
    wrap.appendChild(construirDetalheProjeto(implantacao, aberto));
    return wrap;
  }

  const ativos = lista.filter((p) => p.ativo);
  const encerrados = lista.filter((p) => !p.ativo);
  const topo = document.createElement("div");
  topo.className = "proj-ficha-topo";
  topo.appendChild(construirSeletorSegmentadoFicha(FICHA_PROJETOS_VISOES(encerrados.length), fichaProjetosVisao, (chave) => {
    fichaProjetosVisao = chave;
    mostrarFichaAba("projetos");
  }, "Projetos ativos ou histórico"));
  if (USUARIO_PERFIL_ATUAL !== "visualizacao") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-primary";
    btn.textContent = "+ Novo projeto";
    btn.addEventListener("click", () => abrirModalNovoProjeto(implantacao));
    topo.appendChild(btn);
  }
  wrap.appendChild(topo);

  const visiveis = fichaProjetosVisao === "historico" ? encerrados : ativos;
  if (!visiveis.length) {
    const vazio = document.createElement("div");
    vazio.className = "ficha-painel";
    vazio.appendChild(construirFichaHistoricoVazio(
      fichaProjetosVisao === "historico" ? "Nenhum projeto encerrado" : "Nenhum projeto ativo",
      fichaProjetosVisao === "historico"
        ? "Projetos concluídos ou cancelados aparecem aqui."
        : (encerrados.length
          ? `Os projetos encerrados (${encerrados.length}) estão em Histórico.`
          : "Esse cliente ainda não tem projetos."),
    ));
    wrap.appendChild(vazio);
    return wrap;
  }
  const grade = document.createElement("div");
  grade.className = "proj-grade";
  visiveis.forEach((p) => grade.appendChild(construirCardProjeto(p, { aoAbrir: (x) => abrirProjetoNaFicha(x.id) })));
  wrap.appendChild(grade);
  return wrap;
}

function construirKpiProjeto(rotulo, valor, classe) {
  const item = document.createElement("div");
  item.className = "proj-kpi" + (classe ? ` ${classe}` : "");
  const v = document.createElement("strong");
  v.textContent = valor;
  const r = document.createElement("span");
  r.textContent = rotulo;
  item.append(v, r);
  return item;
}

async function executarAcaoProjeto(btn, clienteId, fn) {
  btn.disabled = true;
  try {
    await fn();
    await recarregarProjetosFicha(clienteId);
  } catch (err) {
    alert(String(err.message || err));
    btn.disabled = false;
  }
}

function criarBotaoProjeto(texto, classe, aoClicar) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = classe;
  btn.textContent = texto;
  btn.addEventListener("click", () => aoClicar(btn));
  return btn;
}

function construirDetalheProjeto(implantacao, p) {
  const operador = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const podeEditar = operador && p.ativo;
  const base = `/api/clientes/${implantacao.id}/projetos/${p.id}`;
  const executar = (btn, fn) => executarAcaoProjeto(btn, implantacao.id, fn);
  const wrap = document.createElement("div");
  wrap.className = "proj-detalhe";

  // Cabeçalho: voltar + título + selo + ações.
  const topo = document.createElement("div");
  topo.className = "proj-detalhe-topo";
  topo.appendChild(criarBotaoProjeto("← Projetos", "btn-secondary", () => {
    fichaProjetosVisao = p.ativo ? "ativos" : "historico";
    fichaProjetoAbertoId = null;
    mostrarFichaAba("projetos");
  }));
  const titulo = document.createElement("h3");
  titulo.className = "proj-detalhe-titulo";
  titulo.textContent = p.titulo;
  topo.append(titulo, seloStatusProjeto(p.status));

  const acoes = document.createElement("div");
  acoes.className = "proj-detalhe-acoes";
  if (operador && p.ativo) {
    acoes.appendChild(criarBotaoProjeto("Concluir projeto", "btn-primary", (btn) => {
      if (!confirm(`Concluir o projeto "${p.titulo}"? Ele vai pro Histórico e fica só leitura.`)) return;
      executar(btn, () => requisicaoProjeto(`${base}/encerrar`, "POST", { status: "concluido" }));
    }));
    acoes.appendChild(criarBotaoProjeto("Cancelar projeto", "btn-secondary", (btn) => {
      const motivo = prompt(`Cancelar o projeto "${p.titulo}"? Ele vai pro Histórico (nada é apagado).\n\nMotivo do cancelamento (opcional):`);
      if (motivo === null) return;
      executar(btn, () => requisicaoProjeto(`${base}/encerrar`, "POST", { status: "cancelado", motivo }));
    }));
  } else if (operador) {
    acoes.appendChild(criarBotaoProjeto("Reabrir", "btn-primary", (btn) => {
      if (!confirm(`Reabrir o projeto "${p.titulo}"? Ele volta como Em andamento.`)) return;
      executar(btn, async () => {
        await requisicaoProjeto(`${base}/reabrir`, "POST");
        fichaProjetosVisao = "ativos";
      });
    }));
  }
  if (USUARIO_PERFIL_ATUAL === "adm") {
    const excluir = criarBotaoProjeto("Excluir", "btn-secondary proj-btn-excluir", (btn) => {
      if (!confirm(`Excluir DE VEZ o projeto "${p.titulo}"? Use só pra cadastro feito por engano — o normal é cancelar.`)) return;
      executar(btn, async () => {
        await requisicaoProjeto(base, "DELETE");
        fichaProjetoAbertoId = null;
      });
    });
    excluir.title = "Só administrador. No uso normal, cancele em vez de excluir.";
    acoes.appendChild(excluir);
  }
  topo.appendChild(acoes);
  wrap.appendChild(topo);

  if (!p.ativo) {
    const aviso = document.createElement("p");
    aviso.className = "proj-aviso-encerrado";
    aviso.textContent = `Projeto ${PROJETO_STATUS_LABELS[p.status].toLowerCase()} em ${formatarDataBRSimples(p.data_fim) || p.data_fim || "?"} — só leitura. Pra alterar, reabra.`;
    wrap.appendChild(aviso);
  }

  // KPIs: Progresso / Etapas / Prazo (+ Sem movimentação, se for o caso).
  const kpis = document.createElement("div");
  kpis.className = "proj-kpis";
  kpis.append(
    construirKpiProjeto("Progresso", `${p.progresso}%`),
    construirKpiProjeto("Etapas", `${p.etapas_concluidas}/${p.etapas_total}`),
    construirKpiProjeto(p.prazo_vencido ? "Prazo vencido" : "Prazo", textoPrazoProjeto(p), p.prazo_vencido ? "alerta" : ""),
  );
  if (p.sem_movimentacao) kpis.appendChild(construirKpiProjeto("Sem movimentação", `${p.dias_sem_movimentacao} dias`, "alerta"));
  wrap.appendChild(kpis);

  wrap.appendChild(construirDadosProjeto(implantacao, p, podeEditar, base));
  wrap.appendChild(construirEtapasProjeto(implantacao, p, podeEditar, base));
  wrap.appendChild(construirHistoricoProjeto(base));
  return wrap;
}

function campoProjeto(rotulo, input, classe) {
  const label = document.createElement("label");
  label.className = "proj-campo" + (classe ? ` ${classe}` : "");
  const span = document.createElement("span");
  span.className = "proj-campo-rotulo";
  span.textContent = rotulo;
  label.append(span, input);
  return label;
}

function inputProjeto(tipo, valor, disabled, attrs = {}) {
  const input = document.createElement(tipo === "textarea" ? "textarea" : "input");
  if (tipo !== "textarea") input.type = tipo;
  else input.rows = 3;
  input.value = valor === null || valor === undefined ? "" : String(valor);
  input.disabled = disabled;
  Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
  return input;
}

function formatarDataHoraProjeto(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function construirDadosProjeto(implantacao, p, podeEditar, base) {
  const sec = document.createElement("section");
  sec.className = "ficha-painel proj-dados";
  const h = document.createElement("h3");
  h.textContent = "Dados do projeto";
  sec.appendChild(h);

  const ro = !podeEditar;
  const titulo = inputProjeto("text", p.titulo, ro, { maxlength: "200" });
  const placas = inputProjeto("number", p.qtd_placas, ro, { min: "0" });
  const hardware = inputProjeto("text", p.hardware, ro, { maxlength: "200" });
  const prazo = inputProjeto("date", p.prazo, ro);
  const status = document.createElement("select");
  status.disabled = ro;
  (p.ativo ? PROJETO_STATUS_ATIVOS : [p.status]).forEach((s) => {
    const o = document.createElement("option");
    o.value = s;
    o.textContent = PROJETO_STATUS_LABELS[s];
    o.selected = s === p.status;
    status.appendChild(o);
  });
  const oQueFalta = inputProjeto("textarea", p.o_que_falta, ro);
  const motivo = inputProjeto("textarea", p.motivo_parado, ro);
  const anotacoes = inputProjeto("textarea", p.anotacoes, ro);

  const grade = document.createElement("div");
  grade.className = "proj-dados-grade";
  const campoMotivo = campoProjeto("Por que parou", motivo, "largo");
  grade.append(
    campoProjeto("Título", titulo, "largo"),
    campoProjeto("Estado atual", status),
    campoProjeto("Quantidade de placas", placas),
    campoProjeto("Hardware", hardware),
    campoProjeto("Prazo", prazo),
    campoProjeto("O que falta", oQueFalta, "largo"),
    campoMotivo,
    campoProjeto("Anotações gerais", anotacoes, "largo"),
  );
  sec.appendChild(grade);
  // "Por que parou" só aparece quando faz sentido (paralisado, ou já tem texto).
  const atualizarMotivo = () => {
    const paralisado = status.value === "paralisado";
    campoMotivo.classList.toggle("hidden", !paralisado && !motivo.value.trim());
    campoMotivo.querySelector(".proj-campo-rotulo").textContent = paralisado ? "Por que parou *" : "Por que parou";
  };
  status.addEventListener("change", atualizarMotivo);
  atualizarMotivo();

  const meta = document.createElement("p");
  meta.className = "proj-meta";
  const criado = p.criado_em ? formatarDataHoraProjeto(p.criado_em) : "";
  const atualizado = p.atualizado_em ? formatarDataHoraProjeto(p.atualizado_em) : "";
  meta.textContent = `Criado${p.criado_por_nome ? ` por ${p.criado_por_nome}` : ""}${criado ? ` em ${criado}` : ""}`
    + ` · Início ${formatarDataBRSimples(p.data_inicio) || "—"}`
    + (atualizado ? ` · Última mudança ${atualizado}${p.atualizado_por_nome ? ` (${p.atualizado_por_nome})` : ""}` : "");
  sec.appendChild(meta);

  if (podeEditar) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-acoes";
    acoes.appendChild(criarBotaoProjeto("Salvar dados", "btn-primary", (btn) => {
      if (status.value === "paralisado" && !motivo.value.trim()) {
        alert("Informe por que o projeto parou.");
        motivo.focus();
        return;
      }
      executarAcaoProjeto(btn, implantacao.id, () => requisicaoProjeto(base, "PUT", {
        titulo: titulo.value, status: status.value, qtd_placas: placas.value,
        hardware: hardware.value, prazo: prazo.value, o_que_falta: oQueFalta.value,
        motivo_parado: motivo.value, anotacoes: anotacoes.value,
      }));
    }));
    sec.appendChild(acoes);
  }
  return sec;
}

function construirEtapasProjeto(implantacao, p, podeEditar, base) {
  const sec = document.createElement("section");
  sec.className = "ficha-painel proj-etapas";
  const h = document.createElement("h3");
  h.textContent = "Acompanhamento por etapas";
  sec.appendChild(h);
  const executar = (btn, fn) => executarAcaoProjeto(btn, implantacao.id, fn);

  if (!p.etapas.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhuma etapa.";
    sec.appendChild(vazio);
  }
  p.etapas.forEach((e, idx) => {
    const linha = document.createElement("div");
    linha.className = `proj-etapa estado-${e.estado}`;
    const num = document.createElement("span");
    num.className = "proj-etapa-num";
    num.textContent = String(idx + 1);
    const nome = inputProjeto("text", e.nome, !podeEditar, { maxlength: "200", "aria-label": "Nome da etapa" });
    nome.classList.add("proj-etapa-nome");
    const estado = document.createElement("select");
    estado.disabled = !podeEditar;
    estado.setAttribute("aria-label", "Estado da etapa");
    PROJETO_ETAPA_ESTADOS.forEach(([v, r]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = r;
      o.selected = v === e.estado;
      estado.appendChild(o);
    });
    const data = inputProjeto("date", e.data, !podeEditar, { "aria-label": "Data da etapa" });
    const obs = inputProjeto("text", e.observacao, !podeEditar, { placeholder: "Observação", "aria-label": "Observação" });
    obs.classList.add("proj-etapa-obs");
    linha.append(num, nome, estado, data, obs);
    if (podeEditar) {
      linha.appendChild(criarBotaoProjeto("Salvar", "btn-secondary", (btn) => executar(btn, () => requisicaoProjeto(`${base}/etapas/${e.id}`, "PUT", {
        nome: nome.value, estado: estado.value, data: data.value, observacao: obs.value,
      }))));
      const excluir = criarBotaoProjeto("", "btn-secondary proj-etapa-excluir", (btn) => {
        if (!confirm(`Excluir a etapa "${e.nome}"?`)) return;
        executar(btn, () => requisicaoProjeto(`${base}/etapas/${e.id}`, "DELETE"));
      });
      excluir.title = "Excluir etapa";
      excluir.setAttribute("aria-label", "Excluir etapa");
      excluir.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">delete</span>';
      linha.appendChild(excluir);
    } else if (e.concluida_em) {
      const quando = document.createElement("span");
      quando.className = "proj-etapa-quando";
      quando.textContent = `Concluída em ${formatarDataHoraProjeto(e.concluida_em)}`;
      linha.appendChild(quando);
    }
    sec.appendChild(linha);
  });

  if (podeEditar) {
    const nova = document.createElement("form");
    nova.className = "proj-etapa-nova";
    const nome = inputProjeto("text", "", false, { placeholder: "Nome da nova etapa", maxlength: "200", "aria-label": "Nome da nova etapa", required: "" });
    const data = inputProjeto("date", "", false, { "aria-label": "Data da nova etapa" });
    const btn = document.createElement("button");
    btn.type = "submit";
    btn.className = "btn-secondary";
    btn.textContent = "+ Adicionar etapa";
    nova.append(nome, data, btn);
    nova.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (!nome.value.trim()) return;
      executar(btn, () => requisicaoProjeto(`${base}/etapas`, "POST", { nome: nome.value, data: data.value }));
    });
    sec.appendChild(nova);
  }
  return sec;
}

// Linha do tempo do projeto = log de auditoria (quem, quando, antes → depois).
function construirHistoricoProjeto(base) {
  const sec = document.createElement("section");
  sec.className = "ficha-painel proj-historico";
  const h = document.createElement("h3");
  h.textContent = "Histórico do projeto";
  sec.appendChild(h);
  const lista = document.createElement("ol");
  lista.className = "proj-historico-lista";
  const aviso = (texto) => {
    lista.innerHTML = "";
    const li = document.createElement("li");
    li.className = "placeholder";
    li.textContent = texto;
    lista.appendChild(li);
  };
  aviso("Carregando...");
  sec.appendChild(lista);
  requisicaoProjeto(`${base}/historico`)
    .then((data) => {
      const itens = data.historico || [];
      if (!itens.length) { aviso("Nenhum registro."); return; }
      lista.innerHTML = "";
      itens.forEach((log) => {
        const li = document.createElement("li");
        li.className = "proj-historico-item";
        const cab = document.createElement("div");
        cab.className = "proj-historico-cab";
        const t = document.createElement("strong");
        t.textContent = log.titulo || log.acao;
        const quem = document.createElement("span");
        quem.textContent = `${formatarDataHoraProjeto(log.timestamp)}${log.usuario_nome ? ` · ${log.usuario_nome}` : ""}`;
        cab.append(t, quem);
        li.appendChild(cab);
        // Na criação, só os campos preenchidos (o "de" é sempre vazio).
        const mudancas = (log.mudancas || []).filter((m) => log.acao !== "criar" || m.valor_para);
        if (mudancas.length) {
          const ul = document.createElement("ul");
          ul.className = "proj-historico-mudancas";
          mudancas.forEach((m) => {
            const item = document.createElement("li");
            const rot = document.createElement("span");
            rot.className = "proj-historico-rotulo";
            rot.textContent = `${m.rotulo}: `;
            item.appendChild(rot);
            if (m.valor_de && log.acao !== "criar") {
              const de = document.createElement("s");
              de.textContent = m.valor_de;
              item.append(de, document.createTextNode(" → "));
            }
            const para = document.createElement("span");
            para.textContent = m.valor_para || "(vazio)";
            item.appendChild(para);
            ul.appendChild(item);
          });
          li.appendChild(ul);
        }
        lista.appendChild(li);
      });
    })
    .catch((err) => aviso(`Erro ao carregar o histórico: ${String(err.message || err)}`));
  return sec;
}

// Texto livre da aba Implantação — o que está sendo implantado para esse
// cliente. Fica salvo por endpoint dedicado (PUT .../descricao-implantacao),
// separado do formulário geral, pra não ser apagado numa edição comum.
function construirFichaDescricaoImplantacaoCard(implantacao) {
  const podeEditar = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const card = document.createElement("section");
  card.className = "ficha-painel ficha-descricao-implantacao";
  const h = document.createElement("h3");
  h.textContent = "Descrição da implantação";
  card.appendChild(h);

  const textarea = document.createElement("textarea");
  textarea.className = "ficha-descricao-implantacao-textarea";
  textarea.rows = 4;
  textarea.maxLength = 4000;
  textarea.disabled = !podeEditar;
  textarea.placeholder = "Descreva o que está sendo implantado para esse cliente...";
  textarea.value = implantacao.descricao_implantacao || "";
  card.appendChild(textarea);

  if (podeEditar) {
    const salvar = document.createElement("button");
    salvar.type = "button";
    salvar.className = "btn-secondary ficha-descricao-implantacao-salvar";
    salvar.textContent = "Salvar";
    salvar.addEventListener("click", async () => {
      salvar.disabled = true;
      try {
        const r = await fetch(`/api/clientes/${implantacao.id}/descricao-implantacao`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ descricao_implantacao: textarea.value.trim() }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
        implantacao.descricao_implantacao = data.descricao_implantacao;
        const noCache = implantacaoClientesCache.find((c) => c.id === implantacao.id);
        if (noCache) noCache.descricao_implantacao = data.descricao_implantacao;
      } catch (err) {
        alert(`Erro ao salvar: ${String(err)}`);
      } finally {
        salvar.disabled = false;
      }
    });
    card.appendChild(salvar);
  }

  return card;
}

function construirPainelObjetivosImplantacao() {
  const painel = document.createElement("section");
  painel.className = "ficha-painel ficha-objetivos-painel";
  const podeEditar = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const resumoProgresso = calcularResumoProgressoObjetivosImplantacao();
  const cabecalho = document.createElement("div");
  cabecalho.className = "ficha-objetivos-cabecalho";
  const tituloGrupo = document.createElement("div");
  tituloGrupo.className = "ficha-objetivos-titulo-grupo";
  const tituloLinha = document.createElement("div");
  tituloLinha.className = "ficha-objetivos-titulo-linha";
  const iconeTitulo = document.createElement("span");
  iconeTitulo.className = "material-symbols-outlined ficha-objetivos-icone";
  iconeTitulo.textContent = "checklist";
  iconeTitulo.setAttribute("aria-hidden", "true");
  const titulo = document.createElement("h3");
  titulo.textContent = "Objetivos de Implantação";
  tituloLinha.append(iconeTitulo, titulo);
  const descricao = document.createElement("p");
  descricao.className = "ficha-objetivos-descricao";
  descricao.textContent = "Defina as metas essenciais e acompanhe a evolução desta conta";
  tituloGrupo.append(tituloLinha, descricao);
  cabecalho.appendChild(tituloGrupo);
  painel.appendChild(cabecalho);

  const percentualGeral = resumoProgresso.percentual;
  const progressoGeral = document.createElement("div");
  progressoGeral.className = "ficha-objetivos-progresso-geral";
  const progressoGeralResumo = document.createElement("div");
  progressoGeralResumo.className = "ficha-objetivos-progresso-geral-resumo";
  const progressoGeralRotulo = document.createElement("span");
  progressoGeralRotulo.className = "ficha-objetivos-progresso-geral-rotulo";
  progressoGeralRotulo.textContent = "Progresso geral";
  const progressoGeralValores = document.createElement("div");
  progressoGeralValores.className = "ficha-objetivos-progresso-geral-valores";
  const textoResumo = document.createElement("span");
  textoResumo.className = "ficha-objetivos-contador-texto";
  textoResumo.textContent = `${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos concluídos · ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades`;
  const percentualResumo = document.createElement("strong");
  percentualResumo.className = "ficha-objetivos-progresso-geral-percentual";
  percentualResumo.textContent = `${percentualGeral}%`;
  progressoGeralValores.append(textoResumo, percentualResumo);
  progressoGeralResumo.append(progressoGeralRotulo, progressoGeralValores);
  const trilhoProgresso = document.createElement("div");
  trilhoProgresso.className = "ficha-objetivos-progresso-geral-trilho";
  trilhoProgresso.setAttribute("role", "progressbar");
  trilhoProgresso.setAttribute("aria-label", "Progresso geral dos objetivos de implantação");
  trilhoProgresso.setAttribute("aria-valuemin", "0");
  trilhoProgresso.setAttribute("aria-valuemax", "100");
  trilhoProgresso.setAttribute("aria-valuenow", String(percentualGeral));
  trilhoProgresso.setAttribute(
    "aria-valuetext",
    `${percentualGeral}% de progresso geral; ${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos e ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades concluídas`,
  );
  const preenchimentoProgresso = document.createElement("span");
  preenchimentoProgresso.className = "ficha-objetivos-progresso-geral-preenchimento";
  preenchimentoProgresso.style.width = `${percentualGeral}%`;
  trilhoProgresso.appendChild(preenchimentoProgresso);
  progressoGeral.append(progressoGeralResumo, trilhoProgresso);
  progressoGeral.classList.toggle(
    "concluido",
    resumoProgresso.totalObjetivos > 0 && percentualGeral === 100,
  );
  painel.appendChild(progressoGeral);

  const lista = document.createElement("div");
  lista.className = `ficha-objetivos-lista${objetivosImplantacaoRascunho.length ? "" : " vazia"}`;
  if (objetivosImplantacaoRascunho.length === 0) {
    const vazio = document.createElement("div");
    vazio.className = "ficha-objetivos-vazio";
    const iconeVazioWrap = document.createElement("span");
    iconeVazioWrap.className = "ficha-objetivos-vazio-icone";
    const iconeVazio = document.createElement("span");
    iconeVazio.className = "material-symbols-outlined";
    iconeVazio.textContent = "checklist";
    iconeVazio.setAttribute("aria-hidden", "true");
    iconeVazioWrap.appendChild(iconeVazio);
    const textoVazio = document.createElement("div");
    textoVazio.className = "ficha-objetivos-vazio-texto";
    const tituloVazio = document.createElement("strong");
    tituloVazio.textContent = "Nenhum objetivo cadastrado";
    const descricaoVazia = document.createElement("p");
    descricaoVazia.textContent = podeEditar
      ? "Adicione os objetivos definidos para esta implantação escolhendo um template pronto ou criando uma meta personalizada abaixo."
      : "Ainda não há objetivos cadastrados para esta implantação.";
    textoVazio.append(tituloVazio, descricaoVazia);
    vazio.append(iconeVazioWrap, textoVazio);
    lista.appendChild(vazio);
  }
  objetivosImplantacaoRascunho.forEach((item) => {
    lista.appendChild(construirCartaoObjetivo(item, podeEditar));
  });
  painel.appendChild(lista);

  if (podeEditar) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-objetivos-acoes";
    const btnAdicionarObjetivo = document.createElement("button");
    btnAdicionarObjetivo.type = "button";
    btnAdicionarObjetivo.className = "btn-secondary ficha-objetivos-abrir-adicionar";
    const iconeAdicionarObjetivo = document.createElement("span");
    iconeAdicionarObjetivo.className = "material-symbols-outlined";
    iconeAdicionarObjetivo.textContent = "add_circle";
    iconeAdicionarObjetivo.setAttribute("aria-hidden", "true");
    btnAdicionarObjetivo.append(iconeAdicionarObjetivo, document.createTextNode("Adicionar objetivo"));
    btnAdicionarObjetivo.addEventListener("click", () => abrirModalAdicionarObjetivo());
    acoes.appendChild(btnAdicionarObjetivo);
    painel.appendChild(acoes);
  }

  if (podeEditar) {
    // Sem botão de salvar — toda alteração salva sozinha em segundo plano
    // (ver marcarObjetivosImplantacaoAlterados); isso aqui é só o indicador
    // de status, pra confirmar que não ficou nada pendente.
    const rodape = document.createElement("div");
    rodape.className = "ficha-objetivos-rodape";
    const estadoSalvamento = document.createElement("span");
    estadoSalvamento.className = "ficha-objetivos-estado-salvamento";
    estadoSalvamento.textContent = objetivosImplantacaoAlterado ? "Salvando alterações..." : "Tudo salvo";
    estadoSalvamento.classList.toggle("pendente", objetivosImplantacaoAlterado);
    rodape.appendChild(estadoSalvamento);
    painel.appendChild(rodape);
  }
  return painel;
}

// Chamado ao usar um template ou criar um objetivo personalizado — insere só
// o cartão novo no DOM em vez de reconstruir o painel inteiro (ver
// construirCartaoObjetivo). Se a lista estava vazia (saindo do estado
// "nenhum objetivo cadastrado"), cai pro rebuild completo — é uma transição
// rara e a estrutura do painel muda (placeholder vazio some).
function adicionarObjetivosImplantacaoNaTela(novosObjetivos) {
  const adicionados = novosObjetivos.filter((objetivo) => objetivo && objetivo.nome);
  if (!adicionados.length) return;
  const eraVazia = objetivosImplantacaoRascunho.length === 0;
  objetivosImplantacaoRascunho.push(...adicionados);
  marcarObjetivosImplantacaoAlterados();
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  if (!painel) return;
  const lista = painel.querySelector(".ficha-objetivos-lista");
  if (!lista) return;
  if (eraVazia) {
    lista.classList.remove("vazia");
    lista.replaceChildren();
  }
  adicionados.forEach((objetivo) => {
    lista.appendChild(construirCartaoObjetivo(objetivo, USUARIO_PERFIL_ATUAL !== "visualizacao"));
  });
  atualizarResumoVisualObjetivosImplantacao();
}

// Troca só o cartão de UM objetivo no DOM — usado por ações que mudam as
// sub-atividades dele (mover/adicionar/remover), que não afetam mais nenhum
// outro objetivo nem o contador do cabeçalho (conclusão é independente das
// sub-atividades, ver objetivoImplantacaoFeito).
function substituirCartaoObjetivoImplantacao(item) {
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  const atual = painel && painel.querySelector(`.ficha-objetivo[data-objetivo-id="${CSS.escape(String(item.id))}"]`);
  if (!atual) { atualizarPainelObjetivosImplantacao(); return; }
  atual.replaceWith(construirCartaoObjetivo(item, USUARIO_PERFIL_ATUAL !== "visualizacao"));
}

// Um cartão de objetivo é independente dos outros — ações que só afetam ESTE
// objetivo (mover/adicionar/remover sub-atividade) reconstroem só este
// elemento (ver substituirCartaoObjetivoImplantacao), em vez do
// construirPainelObjetivosImplantacao inteiro. Antes disso, qualquer clique
// num objetivo recriava TODOS os cartões + todos os listeners da tela — é o
// que deixava a Ficha lenta em clientes com vários objetivos/sub-atividades.
function construirCartaoObjetivo(item, podeEditar) {
    const objetivo = document.createElement("article");
    const objetivoId = String(item.id);
    const editando = objetivosImplantacaoEmEdicao.has(objetivoId);
    objetivo.className = `ficha-objetivo${item.universal ? " universal" : ""}${objetivoImplantacaoFeito(item) ? " feito" : ""}${editando ? " editando" : ""}`;
    objetivo.dataset.objetivoId = String(item.id);
    const cabecalho = document.createElement("div");
    cabecalho.className = "ficha-objetivo-cabecalho";
    const nome = document.createElement(editando ? "input" : "span");
    if (editando) {
      nome.type = "text";
      nome.maxLength = 300;
      nome.value = item.nome;
      nome.setAttribute("aria-label", "Nome do objetivo");
      nome.addEventListener("change", () => {
        const novoNome = nome.value.trim();
        if (!novoNome) {
          nome.value = item.nome;
          return;
        }
        item.nome = novoNome;
        marcarObjetivosImplantacaoAlterados();
      });
    } else {
      nome.className = "ficha-objetivo-nome";
      nome.textContent = item.nome;
    }
    cabecalho.appendChild(nome);
    if (item.universal) {
      const universalChip = document.createElement("span");
      universalChip.className = "objetivo-template-prazo-chip";
      universalChip.title = "Objetivo obrigatório de todo cliente de Implantação — não pode ser excluído.";
      universalChip.textContent = "Universal";
      cabecalho.appendChild(universalChip);
    }
    if (podeEditar && !editando) {
      const botaoEditar = document.createElement("button");
      botaoEditar.type = "button";
      botaoEditar.className = "btn-secondary ficha-objetivo-editar";
      botaoEditar.textContent = "Editar";
      botaoEditar.setAttribute("aria-expanded", "false");
      botaoEditar.setAttribute("aria-label", `Editar objetivo ${item.nome}`);
      botaoEditar.addEventListener("click", () => {
        objetivosImplantacaoEmEdicao.add(objetivoId);
        substituirCartaoObjetivoImplantacao(item);
      });
      cabecalho.appendChild(botaoEditar);
    }
    objetivo.appendChild(cabecalho);

    // Conclusão/prazo do objetivo — sempre manuais e independentes das
    // sub-atividades abaixo (ver objetivoImplantacaoFeito). `concluido_em` é
    // carimbado com a data de hoje ao marcar concluído (se ainda vazio); a
    // edição manual fica disponível no modo de edição do objetivo.
    const controle = document.createElement("div");
    controle.className = "ficha-objetivo-controle";
    const concluidoLabel = document.createElement("label");
    concluidoLabel.className = `ficha-objetivo-feito${item.feito ? " marcado" : ""}`;
    const concluidoCheckbox = document.createElement("input");
    concluidoCheckbox.type = "checkbox";
    concluidoCheckbox.checked = item.feito === true;
    concluidoCheckbox.disabled = !podeEditar;
    concluidoCheckbox.setAttribute("aria-label", `Marcar objetivo "${item.nome}" como concluído`);
    const dataConcluido = document.createElement("input");
    dataConcluido.type = "date";
    dataConcluido.className = "ficha-objetivo-data-conclusao";
    dataConcluido.value = item.concluido_em || "";
    dataConcluido.disabled = !podeEditar;
    dataConcluido.setAttribute("aria-label", `Data de conclusão de "${item.nome}"`);
    concluidoCheckbox.addEventListener("change", () => {
      item.feito = concluidoCheckbox.checked;
      if (concluidoCheckbox.checked && !item.concluido_em) {
        item.concluido_em = new Date().toISOString().slice(0, 10);
        dataConcluido.value = item.concluido_em;
      } else if (!concluidoCheckbox.checked) {
        item.concluido_em = "";
        dataConcluido.value = "";
      }
      concluidoLabel.classList.toggle("marcado", concluidoCheckbox.checked);
      dataResumo.textContent = item.concluido_em
        ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
        : "Sem data de conclusão";
      marcarObjetivosImplantacaoAlterados();
      atualizarResumoVisualObjetivosImplantacao();
    });
    dataConcluido.addEventListener("change", () => {
      item.concluido_em = dataConcluido.value || "";
      dataResumo.textContent = item.concluido_em
        ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
        : "Sem data de conclusão";
      marcarObjetivosImplantacaoAlterados();
    });
    const dataResumo = document.createElement("span");
    dataResumo.className = "ficha-objetivo-data-resumo";
    dataResumo.textContent = item.concluido_em
      ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
      : "Sem data de conclusão";
    concluidoLabel.append(concluidoCheckbox, document.createTextNode("Objetivo concluído"), dataResumo, dataConcluido);

    const prazoLabel = document.createElement("label");
    prazoLabel.className = "ficha-objetivo-prazo ficha-objetivo-edicao";
    const prazoInput = document.createElement("input");
    prazoInput.type = "number";
    prazoInput.min = "1";
    prazoInput.max = "3650";
    prazoInput.placeholder = "—";
    prazoInput.value = item.prazo_dias ?? "";
    prazoInput.disabled = !podeEditar;
    prazoInput.setAttribute("aria-label", `Prazo em dias de "${item.nome}"`);
    prazoInput.addEventListener("change", () => {
      const valor = parseInt(prazoInput.value, 10);
      item.prazo_dias = Number.isFinite(valor) && valor > 0 ? valor : null;
      prazoInput.value = item.prazo_dias ?? "";
      marcarObjetivosImplantacaoAlterados();
    });
    prazoLabel.append(document.createTextNode("Prazo (dias)"), prazoInput);

    controle.append(concluidoLabel, prazoLabel);
    if (item.prazo_dias && item.dias_impedimento > 0) {
      const prazoAjustadoChip = document.createElement("span");
      prazoAjustadoChip.className = "ficha-objetivo-prazo-ajustado-chip";
      prazoAjustadoChip.title = `Prazo original: ${item.prazo_dias} dia(s) — ${item.dias_impedimento} dia(s) em impedimento.`;
      prazoAjustadoChip.textContent = `Prazo ajustado: ${item.prazo_ajustado_dias} dia${item.prazo_ajustado_dias === 1 ? "" : "s"}`;
      controle.appendChild(prazoAjustadoChip);
    }

    const itens = item.itens || [];
    const concluidos = itens.filter((subatividade) => subatividade.feito).length;
    const percentual = itens.length ? Math.round(concluidos / itens.length * 100) : 0;
    const progresso = document.createElement("p");
    progresso.className = "ficha-objetivo-progresso";
    const progressoTexto = document.createElement("span");
    progressoTexto.className = "ficha-objetivo-progresso-texto";
    progressoTexto.textContent = `${concluidos} de ${itens.length} sub-atividades concluídas (${percentual}%)`;
    const progressoBarra = document.createElement("span");
    progressoBarra.className = "ficha-objetivo-progresso-barra";
    const progressoBarraFill = document.createElement("span");
    progressoBarraFill.className = "ficha-objetivo-progresso-barra-fill";
    progressoBarraFill.style.width = `${percentual}%`;
    objetivo.classList.toggle("subatividades-concluidas", itens.length > 0 && concluidos === itens.length);
    progressoBarra.appendChild(progressoBarraFill);
    progresso.append(progressoTexto, progressoBarra);
    objetivo.appendChild(progresso);
    objetivo.appendChild(controle);
    if (itens.length) {
      const subLista = document.createElement("div");
      subLista.className = "ficha-objetivo-subatividades";
      itens.forEach((subatividade, indice) => {
        const linha = document.createElement("div");
        linha.className = `ficha-objetivo-subatividade${subatividade.feito ? " feito" : ""}`;
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = subatividade.feito === true;
        checkbox.disabled = !podeEditar;
        checkbox.setAttribute("aria-label", `Marcar "${subatividade.texto}" como ${checkbox.checked ? "pendente" : "concluída"}`);
        checkbox.addEventListener("change", () => {
          subatividade.feito = checkbox.checked;
          if (checkbox.checked && !subatividade.concluido_em) {
            subatividade.concluido_em = new Date().toISOString().slice(0, 10);
          } else if (!checkbox.checked) {
            subatividade.concluido_em = "";
          }
          linha.classList.toggle("feito", checkbox.checked);
          data.textContent = subatividade.feito && subatividade.concluido_em
            ? (formatarDataBRSimples(subatividade.concluido_em) || subatividade.concluido_em)
            : "";
          atualizarProgressoVisualCartaoObjetivo(item, objetivo);
          marcarObjetivosImplantacaoAlterados();
          atualizarResumoVisualObjetivosImplantacao();
        });
        const texto = document.createElement(editando ? "input" : "span");
        if (editando) {
          texto.type = "text";
          texto.maxLength = 300;
          texto.value = subatividade.texto;
          texto.setAttribute("aria-label", "Descrição da sub-atividade");
          texto.addEventListener("change", () => {
            const novoTexto = texto.value.trim();
            if (!novoTexto) {
              texto.value = subatividade.texto;
              return;
            }
            subatividade.texto = novoTexto;
            marcarObjetivosImplantacaoAlterados();
          });
        } else {
          texto.className = "ficha-objetivo-subatividade-texto";
          texto.textContent = subatividade.texto;
        }
        const data = document.createElement("span");
        data.className = "ficha-objetivo-subatividade-data";
        data.textContent = subatividade.feito && subatividade.concluido_em
          ? (formatarDataBRSimples(subatividade.concluido_em) || subatividade.concluido_em)
          : "";
        const cima = document.createElement("button");
        cima.type = "button";
        cima.className = "btn-secondary ficha-objetivo-edicao";
        cima.textContent = "↑";
        cima.title = "Mover sub-atividade para cima";
        cima.disabled = !podeEditar || indice === 0;
        cima.addEventListener("click", () => {
          [itens[indice - 1], itens[indice]] = [itens[indice], itens[indice - 1]];
          marcarObjetivosImplantacaoAlterados();
          substituirCartaoObjetivoImplantacao(item);
        });
        const baixo = document.createElement("button");
        baixo.type = "button";
        baixo.className = "btn-secondary ficha-objetivo-edicao";
        baixo.textContent = "↓";
        baixo.title = "Mover sub-atividade para baixo";
        baixo.disabled = !podeEditar || indice === itens.length - 1;
        baixo.addEventListener("click", () => {
          [itens[indice], itens[indice + 1]] = [itens[indice + 1], itens[indice]];
          marcarObjetivosImplantacaoAlterados();
          substituirCartaoObjetivoImplantacao(item);
        });
        const removerItem = document.createElement("button");
        removerItem.type = "button";
        removerItem.className = "btn-remover-item-marco ficha-objetivo-edicao";
        removerItem.textContent = "×";
        removerItem.title = "Remover sub-atividade";
        removerItem.disabled = !podeEditar;
        removerItem.addEventListener("click", () => {
          item.itens = item.itens.filter((entrada) => entrada.id !== subatividade.id);
          marcarObjetivosImplantacaoAlterados();
          substituirCartaoObjetivoImplantacao(item);
        });
        linha.append(checkbox, texto, data, cima, baixo, removerItem);
        subLista.appendChild(linha);
      });
      objetivo.appendChild(subLista);
    } else {
      const vazio = document.createElement("p");
      vazio.className = "placeholder ficha-objetivo-sem-subatividades ficha-objetivo-edicao";
      vazio.textContent = "Sem sub-atividades cadastradas.";
      objetivo.appendChild(vazio);
    }

    if (!objetivoImplantacaoFeito(item)) {
      objetivo.appendChild(construirPainelImpedimentosObjetivo(item, podeEditar));
    }

    if (podeEditar && editando) {
      const formItem = document.createElement("form");
      formItem.className = "marco-extra-form ficha-objetivo-subatividade-form ficha-objetivo-edicao";
      const inputItem = document.createElement("input");
      inputItem.type = "text";
      inputItem.maxLength = 300;
      inputItem.placeholder = "Nova sub-atividade...";
      inputItem.setAttribute("aria-label", `Nova sub-atividade para ${item.nome}`);
      const adicionarItem = document.createElement("button");
      adicionarItem.type = "submit";
      adicionarItem.className = "btn-add-inline btn-sm";
      adicionarItem.textContent = "Adicionar etapa";
      formItem.append(inputItem, adicionarItem);
      formItem.addEventListener("submit", (event) => {
        event.preventDefault();
        const textoNovo = inputItem.value.trim();
        if (!textoNovo) return;
        item.itens = item.itens || [];
        item.itens.push({ id: novoIdItemMarco(), texto: textoNovo, feito: false });
        marcarObjetivosImplantacaoAlterados();
        substituirCartaoObjetivoImplantacao(item);
      });
      objetivo.appendChild(formItem);

      const acoesEdicao = document.createElement("div");
      acoesEdicao.className = "ficha-objetivo-acoes-edicao";
      if (!item.universal) {
        const excluirObjetivo = document.createElement("button");
        excluirObjetivo.type = "button";
        excluirObjetivo.className = "btn-secondary ficha-objetivo-excluir";
        excluirObjetivo.textContent = "Excluir objetivo";
        excluirObjetivo.addEventListener("click", () => {
          if (!confirm(`Excluir o objetivo "${item.nome}" e todas as suas sub-atividades?`)) return;
          objetivosImplantacaoEmEdicao.delete(objetivoId);
          const eraUltimo = objetivosImplantacaoRascunho.length === 1;
          objetivosImplantacaoRascunho = objetivosImplantacaoRascunho.filter((outro) => outro.id !== item.id);
          marcarObjetivosImplantacaoAlterados();
          if (eraUltimo) { atualizarPainelObjetivosImplantacao(); return; }
          objetivo.remove();
          atualizarResumoVisualObjetivosImplantacao();
        });
        acoesEdicao.appendChild(excluirObjetivo);
      }
      const salvarEdicao = document.createElement("button");
      salvarEdicao.type = "button";
      salvarEdicao.className = "btn-primary ficha-objetivo-salvar-edicao";
      salvarEdicao.textContent = "Concluir edição";
      salvarEdicao.title = "As alterações já salvam sozinhas — isso só fecha o modo de edição.";
      salvarEdicao.addEventListener("click", () => salvarObjetivosImplantacao(objetivoId));
      acoesEdicao.appendChild(salvarEdicao);
      objetivo.appendChild(acoesEdicao);
    }
    return objetivo;
}

// Conclusão do objetivo é sempre manual e independente das sub-atividades
// (decisão do Dashboard de Implantação, ver docs/HISTORICO_DECISOES.md) — os
// itens abaixo são só um checklist de apoio, nunca determinam `feito`.
function objetivoImplantacaoFeito(item) {
  return item.feito === true;
}

const DIAGNOSTICO_PRONTIDAO_PERGUNTAS = [
  ["possui_equipamentos", "Possui equipamentos?"],
  ["possui_chips", "Possui chips/SIM cards?"],
  ["possui_operacao_definida", "Possui operação definida?"],
  ["possui_clientes_proprios", "Possui clientes para iniciar?"],
  ["equipe_disponivel_treinamento", "Possui equipe disponível para treinamento?"],
  ["estrutura_para_operar", "Já possui estrutura para começar a operar?"],
];
const DIAGNOSTICO_PRONTIDAO_CLASSIFICACOES = {
  pronto: "Pronto para iniciar",
  parcial: "Parcialmente preparado",
  nao_preparado: "Não preparado para iniciar",
  nao_avaliado: "Não avaliado",
};

function textoResumoDiagnostico(diagnostico) {
  const rotulo = DIAGNOSTICO_PRONTIDAO_CLASSIFICACOES[diagnostico.classificacao] || diagnostico.classificacao;
  return diagnostico.nota != null ? `Nota ${diagnostico.nota.toFixed(1)}/10 — ${rotulo}` : rotulo;
}

function construirPainelDiagnosticoProntidao() {
  const podeEditar = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const secao = document.createElement("section");
  secao.className = "ficha-painel ficha-diagnostico-secao";
  const titulo = document.createElement("h3");
  titulo.textContent = "Diagnóstico de Implantação";
  secao.appendChild(titulo);

  const cabecalho = document.createElement("button");
  cabecalho.type = "button";
  cabecalho.className = "btn-secondary ficha-objetivo-impedimentos-toggle";
  cabecalho.disabled = true;
  cabecalho.append(document.createTextNode("Ver/editar"));
  const resumoChip = document.createElement("span");
  resumoChip.className = "ficha-diagnostico-classificacao";
  resumoChip.textContent = "Carregando...";
  cabecalho.appendChild(resumoChip);
  cabecalho.setAttribute("aria-expanded", "false");

  // Corpo colapsado por padrão e recolhido de novo depois de salvar — o
  // resumo (nota + classificação) no botão já basta pra leitura rápida, sem
  // deixar o card do objetivo universal poluído de informação (pedido
  // explícito da usuária).
  const corpo = document.createElement("div");
  corpo.className = "ficha-diagnostico-corpo";
  corpo.hidden = true;

  cabecalho.addEventListener("click", () => {
    if (cabecalho.disabled) return;
    const abrir = corpo.hidden;
    corpo.hidden = !abrir;
    cabecalho.setAttribute("aria-expanded", abrir ? "true" : "false");
  });

  secao.append(cabecalho, corpo);

  const cliente = objetivosImplantacaoCliente;
  if (cliente) {
    fetch(`/api/clientes/${cliente.id}/diagnostico-prontidao`)
      .then(parseJsonResponse)
      .then((data) => {
        cabecalho.disabled = false;
        if (!data.ok) {
          resumoChip.textContent = data.error || "Falha ao carregar";
          return;
        }
        resumoChip.className = `ficha-diagnostico-classificacao ficha-diagnostico-classificacao-${data.diagnostico.classificacao}`;
        resumoChip.textContent = textoResumoDiagnostico(data.diagnostico);
        corpo.appendChild(construirFormDiagnosticoProntidao(cliente.id, data.diagnostico, podeEditar, resumoChip, corpo, cabecalho));
      })
      .catch((error) => {
        cabecalho.disabled = false;
        resumoChip.textContent = String(error);
      });
  }

  return secao;
}

function construirFormDiagnosticoProntidao(clienteId, diagnostico, podeEditar, resumoChip, corpo, cabecalho) {
  const form = document.createElement("div");
  form.className = "ficha-diagnostico-form";

  const selects = {};
  DIAGNOSTICO_PRONTIDAO_PERGUNTAS.forEach(([campo, pergunta]) => {
    const label = document.createElement("label");
    label.className = "ficha-diagnostico-campo";
    label.appendChild(document.createTextNode(pergunta));
    const select = document.createElement("select");
    select.disabled = !podeEditar;
    [["", "Não avaliado"], ["true", "Sim"], ["false", "Não"]].forEach(([valor, texto]) => {
      const opcao = document.createElement("option");
      opcao.value = valor;
      opcao.textContent = texto;
      select.appendChild(opcao);
    });
    const atual = diagnostico[campo];
    select.value = atual === true ? "true" : atual === false ? "false" : "";
    selects[campo] = select;
    label.appendChild(select);
    form.appendChild(label);
  });

  const observacoesLabel = document.createElement("label");
  observacoesLabel.className = "ficha-diagnostico-campo ficha-diagnostico-campo-largo";
  observacoesLabel.appendChild(document.createTextNode("Observações"));
  const observacoesInput = document.createElement("textarea");
  observacoesInput.maxLength = 2000;
  observacoesInput.rows = 2;
  observacoesInput.disabled = !podeEditar;
  observacoesInput.value = diagnostico.observacoes || "";
  observacoesLabel.appendChild(observacoesInput);
  form.appendChild(observacoesLabel);

  if (podeEditar) {
    const salvar = document.createElement("button");
    salvar.type = "button";
    salvar.className = "btn-primary";
    salvar.textContent = "Salvar diagnóstico";
    salvar.addEventListener("click", async () => {
      salvar.disabled = true;
      try {
        const corpo = { observacoes: observacoesInput.value.trim() };
        DIAGNOSTICO_PRONTIDAO_PERGUNTAS.forEach(([campo]) => {
          const valor = selects[campo].value;
          corpo[campo] = valor === "" ? null : valor === "true";
        });
        const response = await fetch(`/api/clientes/${clienteId}/diagnostico-prontidao`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
        });
        const data = await parseJsonResponse(response);
        if (!data.ok) { alert(data.error || "Falha ao salvar o diagnóstico."); return; }
        resumoChip.className = `ficha-diagnostico-classificacao ficha-diagnostico-classificacao-${data.diagnostico.classificacao}`;
        resumoChip.textContent = textoResumoDiagnostico(data.diagnostico);
        // Recolhe de novo depois de salvar — evita o card do objetivo
        // universal ficar com o formulário inteiro aberto pra sempre.
        corpo.hidden = true;
        cabecalho.setAttribute("aria-expanded", "false");
      } finally {
        salvar.disabled = false;
      }
    });
    form.appendChild(salvar);
  }

  return form;
}

function construirPainelImpedimentosObjetivo(item, podeEditar) {
  const painel = document.createElement("div");
  painel.className = "ficha-objetivo-impedimentos";

  const aberto = objetivosImpedimentosAbertos.has(String(item.id));
  const cabecalho = document.createElement("button");
  cabecalho.type = "button";
  cabecalho.className = "ficha-objetivo-impedimentos-toggle ficha-disclosure-toggle";
  cabecalho.setAttribute("aria-expanded", aberto ? "true" : "false");
  const rotulo = item.impedimentos_ativos
    ? `Impedimentos (${item.impedimentos_ativos} ativo${item.impedimentos_ativos === 1 ? "" : "s"})`
    : "Impedimentos";
  // Seta de disclosure (mesmo ícone/comportamento dos grupos do sidebar:
  // expand_more, girando com aria-expanded) — deixa claro que é um
  // expandir/recolher, não uma ação.
  const seta = document.createElement("span");
  seta.className = "material-symbols-outlined ficha-objetivo-impedimentos-seta";
  seta.textContent = "expand_more";
  seta.setAttribute("aria-hidden", "true");
  cabecalho.append(document.createTextNode(rotulo), seta);

  // Classe "hidden" (padrão do projeto, display:none !important) em vez do
  // atributo nativo hidden — a classe ficha-objetivo-impedimentos-corpo tem
  // display:flex no CSS, que empata em especificidade com o [hidden] do
  // navegador e ganha por vir depois; o atributo sozinho nunca escondia nada.
  const corpo = document.createElement("div");
  corpo.className = `ficha-objetivo-impedimentos-corpo${aberto ? "" : " hidden"}`;

  cabecalho.addEventListener("click", async () => {
    const abrir = corpo.classList.contains("hidden");
    corpo.classList.toggle("hidden", !abrir);
    cabecalho.setAttribute("aria-expanded", abrir ? "true" : "false");
    if (abrir) {
      objetivosImpedimentosAbertos.add(String(item.id));
      await renderizarCorpoImpedimentosObjetivo(item, corpo, podeEditar);
    } else {
      objetivosImpedimentosAbertos.delete(String(item.id));
    }
  });

  painel.append(cabecalho, corpo);
  if (aberto) renderizarCorpoImpedimentosObjetivo(item, corpo, podeEditar);
  return painel;
}

// Cache (objetivosImpedimentosCache) é lido aqui antes de ir pra rede — sem
// isso, toda vez que o card reconstrói com o painel já aberto (re-render do
// auto-save, trocar de aba e voltar, etc.) refazia a mesma consulta. Só
// invalida de verdade quando o impedimento muda (resolver/reabrir/criar).
async function renderizarCorpoImpedimentosObjetivo(item, corpo, podeEditar) {
  const idStr = String(item.id);
  if (objetivosImpedimentosCache.has(idStr)) {
    renderizarListaImpedimentos(objetivosImpedimentosCache.get(idStr), item, corpo, podeEditar);
    return;
  }
  corpo.replaceChildren();
  const carregando = document.createElement("p");
  carregando.className = "placeholder";
  carregando.textContent = "Carregando impedimentos...";
  corpo.appendChild(carregando);

  const cliente = objetivosImplantacaoCliente;
  if (!cliente) return;
  let impedimentos;
  try {
    const response = await fetch(`/api/clientes/${cliente.id}/objetivos/${item.id}/impedimentos`);
    const data = await parseJsonResponse(response);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar impedimentos.");
    impedimentos = data.impedimentos;
    objetivosImpedimentosCache.set(idStr, impedimentos);
  } catch (error) {
    corpo.replaceChildren();
    const erro = document.createElement("p");
    erro.className = "placeholder";
    erro.textContent = String(error.message || error);
    corpo.appendChild(erro);
    return;
  }
  renderizarListaImpedimentos(impedimentos, item, corpo, podeEditar);
}

function renderizarListaImpedimentos(impedimentos, item, corpo, podeEditar) {
  corpo.replaceChildren();
  if (!impedimentos.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum impedimento registrado.";
    corpo.appendChild(vazio);
  } else {
    const lista = document.createElement("div");
    lista.className = "ficha-objetivo-impedimentos-lista";
    impedimentos.forEach((impedimento) => lista.appendChild(construirLinhaImpedimento(impedimento, item, corpo, podeEditar)));
    corpo.appendChild(lista);
  }

  if (podeEditar) {
    corpo.appendChild(construirFormNovoImpedimento(item, corpo));
  }
}

function construirLinhaImpedimento(impedimento, item, corpo, podeEditar) {
  const linha = document.createElement("article");
  linha.className = `ficha-impedimento${impedimento.status === "resolvido" ? " resolvido" : ""}`;

  const cabecalho = document.createElement("div");
  cabecalho.className = "ficha-impedimento-cabecalho";
  const titulo = document.createElement("strong");
  titulo.textContent = `${impedimento.categoria} — ${RESPONSABILIDADE_ROTULOS[impedimento.responsabilidade] || impedimento.responsabilidade}`;
  const statusChip = document.createElement("span");
  statusChip.className = `ficha-impedimento-status ${impedimento.status}`;
  statusChip.textContent = impedimento.status === "resolvido" ? "Resolvido" : "Ativo";
  cabecalho.append(titulo, statusChip);
  linha.appendChild(cabecalho);

  const datas = document.createElement("p");
  datas.className = "ficha-impedimento-datas";
  const inicio = impedimento.data_inicio ? (formatarDataBRSimples(impedimento.data_inicio) || impedimento.data_inicio) : "—";
  const fim = impedimento.data_resolucao ? (formatarDataBRSimples(impedimento.data_resolucao) || impedimento.data_resolucao) : "em aberto";
  datas.textContent = `De ${inicio} até ${fim}`;
  linha.appendChild(datas);

  if (impedimento.descricao) {
    const descricao = document.createElement("p");
    descricao.textContent = impedimento.descricao;
    linha.appendChild(descricao);
  }
  if (impedimento.proxima_acao) {
    const proximaAcao = document.createElement("p");
    proximaAcao.className = "ficha-impedimento-proxima-acao";
    proximaAcao.textContent = `Próxima ação: ${impedimento.proxima_acao}`;
    linha.appendChild(proximaAcao);
  }

  if (podeEditar) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-impedimento-acoes";
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "btn-secondary";
    const resolvendo = impedimento.status !== "resolvido";
    botao.textContent = resolvendo ? "Marcar como resolvido" : "Reabrir";
    botao.addEventListener("click", async () => {
      botao.disabled = true;
      try {
        const url = resolvendo ? `/api/impedimentos/${impedimento.id}/resolver` : `/api/impedimentos/${impedimento.id}/reabrir`;
        const response = await fetch(url, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const data = await parseJsonResponse(response);
        if (!data.ok) { alert(data.error || "Falha ao atualizar impedimento."); return; }
        objetivosImpedimentosCache.delete(String(item.id));
        await atualizarObjetivosImplantacaoAposImpedimento(item.id);
      } finally {
        botao.disabled = false;
      }
    });
    acoes.appendChild(botao);
    linha.appendChild(acoes);
  }

  return linha;
}

function construirFormNovoImpedimento(item, corpo) {
  const form = document.createElement("form");
  form.className = "marco-extra-form ficha-impedimento-form";

  const responsabilidadeSelect = document.createElement("select");
  responsabilidadeSelect.setAttribute("aria-label", "Responsabilidade do impedimento");
  [["", "Responsabilidade..."], ["cliente", "Cliente"], ["systemsat", "Systemsat"], ["terceiro", "Terceiro"]]
    .forEach(([valor, texto]) => {
      const opcao = document.createElement("option");
      opcao.value = valor;
      opcao.textContent = texto;
      responsabilidadeSelect.appendChild(opcao);
    });

  const categoriaSelect = document.createElement("select");
  categoriaSelect.setAttribute("aria-label", "Categoria do impedimento");
  categoriaSelect.disabled = true;
  const opcaoCategoriaPadrao = document.createElement("option");
  opcaoCategoriaPadrao.value = "";
  opcaoCategoriaPadrao.textContent = "Categoria...";
  categoriaSelect.appendChild(opcaoCategoriaPadrao);

  responsabilidadeSelect.addEventListener("change", async () => {
    categoriaSelect.replaceChildren(opcaoCategoriaPadrao);
    categoriaSelect.disabled = !responsabilidadeSelect.value;
    if (!responsabilidadeSelect.value) return;
    const categorias = await obterCategoriasImpedimento();
    (categorias[responsabilidadeSelect.value] || []).forEach((categoria) => {
      const opcao = document.createElement("option");
      opcao.value = categoria;
      opcao.textContent = categoria;
      categoriaSelect.appendChild(opcao);
    });
  });

  const descricaoInput = document.createElement("input");
  descricaoInput.type = "text";
  descricaoInput.maxLength = 2000;
  descricaoInput.placeholder = "Descrição do impedimento...";
  descricaoInput.setAttribute("aria-label", "Descrição do impedimento");

  const dataInicioInput = document.createElement("input");
  dataInicioInput.type = "date";
  dataInicioInput.setAttribute("aria-label", "Data de início do impedimento");

  const adicionar = document.createElement("button");
  adicionar.type = "submit";
  adicionar.className = "btn-add-inline btn-sm";
  adicionar.textContent = "Registrar impedimento";

  form.append(responsabilidadeSelect, categoriaSelect, descricaoInput, dataInicioInput, adicionar);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!responsabilidadeSelect.value || !categoriaSelect.value) {
      alert("Selecione a responsabilidade e a categoria do impedimento.");
      return;
    }
    const cliente = objetivosImplantacaoCliente;
    if (!cliente) return;
    adicionar.disabled = true;
    try {
      const response = await fetch(`/api/clientes/${cliente.id}/objetivos/${item.id}/impedimentos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          responsabilidade: responsabilidadeSelect.value,
          categoria: categoriaSelect.value,
          descricao: descricaoInput.value.trim(),
          data_inicio: dataInicioInput.value || "",
        }),
      });
      const data = await parseJsonResponse(response);
      if (!data.ok) { alert(data.error || "Falha ao registrar impedimento."); return; }
      objetivosImpedimentosCache.delete(String(item.id));
      await atualizarObjetivosImplantacaoAposImpedimento(item.id);
    } finally {
      adicionar.disabled = false;
    }
  });
  return form;
}

let _categoriasImpedimentoCache = null;
async function obterCategoriasImpedimento() {
  if (_categoriasImpedimentoCache) return _categoriasImpedimentoCache;
  const response = await fetch("/api/impedimentos/categorias");
  const data = await parseJsonResponse(response);
  _categoriasImpedimentoCache = data.ok ? data.categorias : {};
  return _categoriasImpedimentoCache;
}

// Depois de criar/resolver/reabrir um impedimento, recarrega os objetivos do
// servidor (prazo_ajustado_dias/impedimentos_ativos mudaram) e redesenha só
// o cartão afetado, preservando o painel de impedimentos aberto.
async function atualizarObjetivosImplantacaoAposImpedimento(objetivoId) {
  const cliente = objetivosImplantacaoCliente;
  if (!cliente) return;
  try {
    const response = await fetch(`/api/clientes/${cliente.id}/objetivos-implantacao-detalhados`);
    const data = await parseJsonResponse(response);
    if (!data.ok) return;
    objetivosImplantacaoRascunho = data.objetivos;
    const atualizado = objetivosImplantacaoRascunho.find((obj) => String(obj.id) === String(objetivoId));
    if (atualizado) substituirCartaoObjetivoImplantacao(atualizado);
    atualizarResumoVisualObjetivosImplantacao();
  } catch (error) {
    // Silencioso — a próxima abertura da ficha/painel traz o estado certo.
  }
}

function calcularResumoProgressoObjetivosImplantacao() {
  const totalObjetivos = objetivosImplantacaoRascunho.length;
  let objetivosConcluidos = 0;
  let totalSubatividades = 0;
  let subatividadesConcluidas = 0;
  let progressoAcumulado = 0;

  objetivosImplantacaoRascunho.forEach((item) => {
    const subatividades = item.itens || [];
    const concluidas = subatividades.filter((subatividade) => subatividade.feito).length;
    totalSubatividades += subatividades.length;
    subatividadesConcluidas += concluidas;
    if (objetivoImplantacaoFeito(item)) objetivosConcluidos += 1;
    progressoAcumulado += objetivoImplantacaoFeito(item)
      ? 1
      : subatividades.length
        ? concluidas / subatividades.length
        : 0;
  });

  return {
    objetivosConcluidos,
    totalObjetivos,
    subatividadesConcluidas,
    totalSubatividades,
    percentual: totalObjetivos ? Math.round(progressoAcumulado / totalObjetivos * 100) : 0,
  };
}

function atualizarProgressoVisualCartaoObjetivo(item, objetivo) {
  const subatividades = item.itens || [];
  const concluidos = subatividades.filter((subatividade) => subatividade.feito).length;
  const percentual = subatividades.length ? Math.round(concluidos / subatividades.length * 100) : 0;
  const progressoTexto = objetivo.querySelector(".ficha-objetivo-progresso-texto");
  if (progressoTexto) {
    progressoTexto.textContent = `${concluidos} de ${subatividades.length} sub-atividades concluídas (${percentual}%)`;
  }
  const progressoBarraFill = objetivo.querySelector(".ficha-objetivo-progresso-barra-fill");
  if (progressoBarraFill) progressoBarraFill.style.width = `${percentual}%`;
  objetivo.classList.toggle("subatividades-concluidas", subatividades.length > 0 && concluidos === subatividades.length);
  objetivo.querySelectorAll(".ficha-objetivo-subatividade").forEach((linha, indice) => {
    linha.classList.toggle("feito", subatividades[indice]?.feito === true);
  });
}

function atualizarResumoVisualObjetivosImplantacao() {
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  if (!painel) return;
  const resumoProgresso = calcularResumoProgressoObjetivosImplantacao();
  const textoResumo = painel.querySelector(".ficha-objetivos-contador-texto");
  const progressoGeral = painel.querySelector(".ficha-objetivos-progresso-geral");
  const percentualGeral = resumoProgresso.percentual;
  if (progressoGeral) {
    progressoGeral.classList.toggle(
      "concluido",
      resumoProgresso.totalObjetivos > 0 && percentualGeral === 100,
    );
    if (textoResumo) {
      textoResumo.textContent = `${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos concluídos · ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades`;
    }
    const percentualResumo = progressoGeral.querySelector(".ficha-objetivos-progresso-geral-percentual");
    if (percentualResumo) percentualResumo.textContent = `${percentualGeral}%`;
    const trilhoProgresso = progressoGeral.querySelector(".ficha-objetivos-progresso-geral-trilho");
    if (trilhoProgresso) {
      trilhoProgresso.setAttribute("aria-valuenow", String(percentualGeral));
      trilhoProgresso.setAttribute(
        "aria-valuetext",
        `${percentualGeral}% de progresso geral; ${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos e ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades concluídas`,
      );
    }
    const preenchimentoProgresso = progressoGeral.querySelector(".ficha-objetivos-progresso-geral-preenchimento");
    if (preenchimentoProgresso) preenchimentoProgresso.style.width = `${percentualGeral}%`;
  }

  objetivosImplantacaoRascunho.forEach((item) => {
    const objetivo = painel.querySelector(`.ficha-objetivo[data-objetivo-id="${CSS.escape(String(item.id))}"]`);
    if (!objetivo) return;
    const concluido = objetivoImplantacaoFeito(item);
    objetivo.classList.toggle("feito", concluido);
    atualizarProgressoVisualCartaoObjetivo(item, objetivo);
    const dataResumo = objetivo.querySelector(".ficha-objetivo-data-resumo");
    if (dataResumo) {
      dataResumo.textContent = item.concluido_em
        ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
        : "Sem data de conclusão";
    }
  });
}

function marcarObjetivosImplantacaoAlterados() {
  objetivosImplantacaoAlterado = true;
  atualizarEstadoSalvamentoObjetivosImplantacao("Salvando alterações...", true);
  // Debounce: só dispara o PUT depois de meio segundo sem nenhuma mudança
  // nova, pra um clique rápido em vários checkboxes/sub-atividades virar um
  // salvamento só, não um por clique.
  if (objetivosImplantacaoAutoSalvarTimer) clearTimeout(objetivosImplantacaoAutoSalvarTimer);
  objetivosImplantacaoAutoSalvarTimer = setTimeout(() => {
    objetivosImplantacaoAutoSalvarTimer = null;
    salvarObjetivosImplantacao();
  }, 600);
}

// Atualiza só o texto de status (sem reconstruir os cartões) — chamado o
// tempo todo pelo auto-save, inclusive enquanto um cartão está em edição
// (reconstruir tudo nesse momento perderia o foco/texto sendo digitado).
function atualizarEstadoSalvamentoObjetivosImplantacao(texto, pendente) {
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  const estadoSalvamento = painel?.querySelector(".ficha-objetivos-estado-salvamento");
  if (!estadoSalvamento) return;
  estadoSalvamento.textContent = texto;
  estadoSalvamento.classList.toggle("pendente", pendente);
}

function selecionarAbaAdicionarObjetivo(aba) {
  const usarTemplates = aba === "template";
  document.querySelectorAll(".objetivo-adicionar-tab").forEach((botao) => {
    const ativo = botao.dataset.tab === aba;
    botao.classList.toggle("ativo", ativo);
    botao.setAttribute("aria-selected", String(ativo));
  });
  el("objetivo-adicionar-painel-template").classList.toggle("hidden", !usarTemplates);
  formularioObjetivoPersonalizado.classList.toggle("hidden", usarTemplates);
}

function atualizarBotaoAplicarTemplatesObjetivo() {
  botaoAplicarTemplatesAdicionarObjetivo.disabled = objetivosAdicionarTemplatesSelecionados.size === 0;
  const quantidade = objetivosAdicionarTemplatesSelecionados.size;
  botaoAplicarTemplatesAdicionarObjetivo.querySelector(".objetivo-adicionar-aplicar-texto").textContent =
    quantidade > 1 ? `Aplicar ${quantidade} templates selecionados` : "Aplicar template selecionado";
}

function renderizarTemplatesModalAdicionarObjetivo() {
  gridTemplatesAdicionarObjetivo.replaceChildren();
  const templates = objetivosTemplatesCache || [];
  if (!templates.length) {
    estadoTemplatesAdicionarObjetivo.textContent = "Nenhum template disponível. Você pode criar um objetivo personalizado na outra opção.";
    estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
    atualizarBotaoAplicarTemplatesObjetivo();
    return;
  }

  estadoTemplatesAdicionarObjetivo.textContent = "";
  estadoTemplatesAdicionarObjetivo.classList.add("hidden");
  templates.forEach((template) => {
    const opcao = document.createElement("label");
    opcao.className = "objetivo-adicionar-template";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = String(template.id);
    checkbox.checked = objetivosAdicionarTemplatesSelecionados.has(checkbox.value);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) objetivosAdicionarTemplatesSelecionados.add(checkbox.value);
      else objetivosAdicionarTemplatesSelecionados.delete(checkbox.value);
      opcao.classList.toggle("selecionado", checkbox.checked);
      atualizarBotaoAplicarTemplatesObjetivo();
    });

    const conteudo = document.createElement("span");
    conteudo.className = "objetivo-adicionar-template-conteudo";
    const topo = document.createElement("span");
    topo.className = "objetivo-adicionar-template-topo";
    const nome = document.createElement("strong");
    nome.textContent = template.nome;
    topo.appendChild(nome);
    if (template.prazo_dias) {
      const prazo = document.createElement("span");
      prazo.className = "objetivo-adicionar-template-prazo";
      prazo.textContent = `${template.prazo_dias} dias`;
      topo.appendChild(prazo);
    }
    const resumo = document.createElement("span");
    resumo.className = "objetivo-adicionar-template-resumo";
    const itens = template.itens || [];
    resumo.textContent = itens.length
      ? `${itens.length} sub-atividade${itens.length === 1 ? "" : "s"}`
      : "Sem sub-atividades";
    conteudo.append(topo, resumo);
    opcao.append(checkbox, conteudo);
    opcao.classList.toggle("selecionado", checkbox.checked);
    gridTemplatesAdicionarObjetivo.appendChild(opcao);
  });
  atualizarBotaoAplicarTemplatesObjetivo();
}

async function carregarTemplatesModalAdicionarObjetivo() {
  estadoTemplatesAdicionarObjetivo.textContent = "Carregando templates...";
  estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
  botaoAplicarTemplatesAdicionarObjetivo.disabled = true;
  try {
    if (!objetivosTemplatesCache) {
      if (!objetivosTemplatesRequisicao) {
        objetivosTemplatesRequisicao = fetch("/api/objetivos-templates")
          .then(parseJsonResponse)
          .then((data) => {
            if (!data.ok) throw new Error(data.error || "Falha ao carregar templates.");
            objetivosTemplatesCache = data.templates || [];
            return objetivosTemplatesCache;
          })
          .finally(() => { objetivosTemplatesRequisicao = null; });
      }
      await objetivosTemplatesRequisicao;
    }
    if (!overlayAdicionarObjetivo.isConnected || overlayAdicionarObjetivo.classList.contains("hidden")) return;
    renderizarTemplatesModalAdicionarObjetivo();
  } catch (error) {
    if (overlayAdicionarObjetivo.classList.contains("hidden")) return;
    gridTemplatesAdicionarObjetivo.replaceChildren();
    estadoTemplatesAdicionarObjetivo.textContent = `Não foi possível carregar templates: ${String(error)}`;
    estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
    atualizarBotaoAplicarTemplatesObjetivo();
  }
}

function abrirModalAdicionarObjetivo() {
  objetivosAdicionarTemplatesSelecionados.clear();
  objetivoAdicionarElementoOrigem = document.activeElement;
  selecionarAbaAdicionarObjetivo("template");
  gridTemplatesAdicionarObjetivo.replaceChildren();
  estadoTemplatesAdicionarObjetivo.textContent = "Carregando templates...";
  estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
  atualizarBotaoAplicarTemplatesObjetivo();
  overlayAdicionarObjetivo.classList.remove("hidden");
  carregarTemplatesModalAdicionarObjetivo();
  el("objetivo-adicionar-fechar").focus();
}

function fecharModalAdicionarObjetivo() {
  if (overlayAdicionarObjetivo.classList.contains("hidden")) return;
  overlayAdicionarObjetivo.classList.add("hidden");
  const origem = objetivoAdicionarElementoOrigem;
  objetivoAdicionarElementoOrigem = null;
  if (origem?.isConnected) origem.focus();
  else el("ficha-cliente-corpo").querySelector(".ficha-objetivos-abrir-adicionar")?.focus();
}

el("objetivo-adicionar-fechar").addEventListener("click", fecharModalAdicionarObjetivo);
overlayAdicionarObjetivo.addEventListener("click", (event) => {
  if (event.target === overlayAdicionarObjetivo) fecharModalAdicionarObjetivo();
});
document.querySelectorAll(".objetivo-adicionar-tab").forEach((botao) => {
  botao.addEventListener("click", () => selecionarAbaAdicionarObjetivo(botao.dataset.tab));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !overlayAdicionarObjetivo.classList.contains("hidden")) {
    fecharModalAdicionarObjetivo();
  }
});

botaoAplicarTemplatesAdicionarObjetivo.addEventListener("click", () => {
  const selecionados = (objetivosTemplatesCache || []).filter((template) =>
    objetivosAdicionarTemplatesSelecionados.has(String(template.id))
  );
  if (!selecionados.length) return;
  const ordemInicial = objetivosImplantacaoRascunho.length;
  adicionarObjetivosImplantacaoNaTela(selecionados.map((template, indice) => ({
    id: novoIdItemMarco(),
    nome: template.nome,
    ordem: ordemInicial + indice,
    feito: false,
    concluido_em: "",
    prazo_dias: template.prazo_dias ?? null,
    origem_template_id: template.id,
    itens: (template.itens || []).map((subatividade) => ({
      id: novoIdItemMarco(),
      texto: subatividade.texto,
      feito: false,
      concluido_em: "",
    })),
  })));
  fecharModalAdicionarObjetivo();
});

function atualizarPrevisaoObjetivoPersonalizado() {
  const prazoDias = Number(inputPrazoObjetivoPersonalizado.value);
  const prazoValido = Number.isInteger(prazoDias) && prazoDias > 0 && prazoDias <= 3650;
  if (!prazoValido) {
    previsaoObjetivoPersonalizado.textContent = "";
    previsaoObjetivoPersonalizado.classList.add("hidden");
    return;
  }
  const data = new Date();
  data.setHours(0, 0, 0, 0);
  data.setDate(data.getDate() + prazoDias);
  previsaoObjetivoPersonalizado.textContent =
    `Previsão de conclusão: ${data.toLocaleDateString("pt-BR")} (${prazoDias} dias a partir de hoje).`;
  previsaoObjetivoPersonalizado.classList.remove("hidden");
}

inputPrazoObjetivoPersonalizado.addEventListener("input", atualizarPrevisaoObjetivoPersonalizado);
formularioObjetivoPersonalizado.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!formularioObjetivoPersonalizado.reportValidity()) return;
  const nome = inputNomeObjetivoPersonalizado.value.trim();
  if (!nome) {
    inputNomeObjetivoPersonalizado.focus();
    return;
  }
  const prazoValor = inputPrazoObjetivoPersonalizado.value.trim();
  const prazoDias = prazoValor ? Number(prazoValor) : null;
  if (prazoDias !== null && (!Number.isInteger(prazoDias) || prazoDias < 1 || prazoDias > 3650)) {
    inputPrazoObjetivoPersonalizado.setCustomValidity("Informe um prazo entre 1 e 3650 dias.");
    formularioObjetivoPersonalizado.reportValidity();
    inputPrazoObjetivoPersonalizado.addEventListener("input", () => inputPrazoObjetivoPersonalizado.setCustomValidity(""), { once: true });
    return;
  }
  adicionarObjetivosImplantacaoNaTela([{
    id: novoIdItemMarco(),
    nome,
    ordem: objetivosImplantacaoRascunho.length,
    feito: false,
    concluido_em: "",
    prazo_dias: prazoDias,
    origem_template_id: null,
    itens: [],
  }]);
  formularioObjetivoPersonalizado.reset();
  atualizarPrevisaoObjetivoPersonalizado();
  fecharModalAdicionarObjetivo();
});

function atualizarPainelObjetivosImplantacao() {
  const atual = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  if (!atual) return;
  atual.replaceWith(construirPainelObjetivosImplantacao());
}

// Reconcilia só os ids depois de um salvamento — objetivo/sub-atividade
// novos nascem com id temporário no front (novoIdItemMarco) e só ganham o id
// de verdade do Postgres na resposta deste PUT. "enviados" é o clone exato
// do que foi mandado (mesma ordem/tamanho da resposta, sempre), usado só pra
// casar posição a posição; quem é atualizado de fato é o rascunho AO VIVO
// (por isso não dá pra simplesmente substituir o rascunho pela resposta:
// perderia qualquer edição feita em outro cartão enquanto este PUT estava no
// ar). Resolve também objetivosImplantacaoEmEdicao, que guarda esses ids.
function aplicarIdsReaisObjetivosImplantacao(enviados, recebidos) {
  const mapaIds = new Map();
  enviados.forEach((objetivoEnviado, indice) => {
    const objetivoRecebido = recebidos[indice];
    if (!objetivoRecebido) return;
    if (String(objetivoEnviado.id) !== String(objetivoRecebido.id)) {
      mapaIds.set(String(objetivoEnviado.id), objetivoRecebido.id);
    }
    (objetivoEnviado.itens || []).forEach((itemEnviado, indiceItem) => {
      const itemRecebido = (objetivoRecebido.itens || [])[indiceItem];
      if (itemRecebido && String(itemEnviado.id) !== String(itemRecebido.id)) {
        mapaIds.set(String(itemEnviado.id), itemRecebido.id);
      }
    });
  });
  if (mapaIds.size === 0) return;
  objetivosImplantacaoRascunho.forEach((objetivo) => {
    if (mapaIds.has(String(objetivo.id))) objetivo.id = mapaIds.get(String(objetivo.id));
    (objetivo.itens || []).forEach((item) => {
      if (mapaIds.has(String(item.id))) item.id = mapaIds.get(String(item.id));
    });
  });
  mapaIds.forEach((novoId, idAntigo) => {
    if (objetivosImplantacaoEmEdicao.has(idAntigo)) {
      objetivosImplantacaoEmEdicao.delete(idAntigo);
      objetivosImplantacaoEmEdicao.add(String(novoId));
    }
  });
}

async function salvarObjetivosImplantacao(objetivoIdFecharEdicao = null) {
  const cliente = objetivosImplantacaoCliente;
  if (!cliente) return;
  // Já tem um salvamento no ar: não dispara outro em cima (duplicaria
  // objetivo/sub-atividade nova, que ainda não tem id real) — só marca pra
  // salvar de novo assim que esse terminar, com o estado mais recente.
  if (objetivosImplantacaoSalvando) {
    objetivosImplantacaoReSalvarPendente = true;
    if (objetivoIdFecharEdicao !== null) objetivosImplantacaoReSalvarFecharEdicaoId = objetivoIdFecharEdicao;
    return;
  }
  if (!objetivosImplantacaoAlterado) {
    if (objetivoIdFecharEdicao !== null) {
      objetivosImplantacaoEmEdicao.delete(String(objetivoIdFecharEdicao));
      const objetivo = objetivosImplantacaoRascunho.find((item) => String(item.id) === String(objetivoIdFecharEdicao));
      if (objetivo) substituirCartaoObjetivoImplantacao(objetivo);
    }
    return;
  }
  if (objetivosImplantacaoAutoSalvarTimer) {
    clearTimeout(objetivosImplantacaoAutoSalvarTimer);
    objetivosImplantacaoAutoSalvarTimer = null;
  }
  objetivosImplantacaoSalvando = true;
  // Clone fixo do que está sendo enviado agora — ver aplicarIdsReaisObjetivosImplantacao.
  const enviados = JSON.parse(JSON.stringify(objetivosImplantacaoRascunho));
  let sucesso = false;
  try {
    const response = await fetch(`/api/clientes/${cliente.id}/objetivos-implantacao-detalhados`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objetivos: enviados }),
    });
    const data = await parseJsonResponse(response);
    if (!data.ok) {
      alert(`Erro ao salvar objetivos: ${data.error || "falha desconhecida"}`);
      atualizarEstadoSalvamentoObjetivosImplantacao("Erro ao salvar — tente de novo", true);
      return;
    }
    invalidarCacheFichaTimeline(cliente.id);
    cliente.objetivos_implantacao_detalhados = objetivosImplantacaoRascunho;
    aplicarIdsReaisObjetivosImplantacao(enviados, data.objetivos);
    if (objetivoIdFecharEdicao !== null) {
      objetivosImplantacaoEmEdicao.delete(String(objetivoIdFecharEdicao));
    }
    sucesso = true;
  } catch (error) {
    alert(`Erro ao salvar objetivos: ${String(error)}`);
    atualizarEstadoSalvamentoObjetivosImplantacao("Erro ao salvar — tente de novo", true);
  } finally {
    objetivosImplantacaoSalvando = false;
    if (objetivosImplantacaoReSalvarPendente) {
      objetivosImplantacaoReSalvarPendente = false;
      const fecharEdicaoId = objetivosImplantacaoReSalvarFecharEdicaoId;
      objetivosImplantacaoReSalvarFecharEdicaoId = null;
      salvarObjetivosImplantacao(fecharEdicaoId);
    } else {
      if (sucesso) objetivosImplantacaoAlterado = false;
      if (fichaClienteAtual?.implantacao?.id === cliente.id && objetivosImplantacaoEmEdicao.size === 0) {
        atualizarPainelObjetivosImplantacao();
      } else if (sucesso) {
        atualizarEstadoSalvamentoObjetivosImplantacao("Tudo salvo", false);
      }
    }
  }
}

// E-mail de boas-vindas. Texto padrão da Systemsat com os dados de acesso do
// cliente preenchidos. Enquanto o e-mail do cliente não é informado no modal,
// aparece o marcador EMAIL DO CLIENTE pra não sair em branco por engano.
const EMAIL_BOAS_VINDAS_MARCADOR_EMAIL = "EMAIL DO CLIENTE";

function montarEmailBoasVindas(emailCliente, nomeUsuario) {
  const email = emailCliente || EMAIL_BOAS_VINDAS_MARCADOR_EMAIL;
  const assinante = nomeUsuario || "NOME DO USUARIO";

  const paragrafos = [
    "Sejam bem-vindos à Systemsat.",
    "Em nome de toda a nossa equipe, queremos expressar a satisfação em tê-los como parceiros. Estamos animados para embarcar nessa jornada conjunta e confiantes de que essa parceria será um passo importante para alcançarmos excelentes resultados.",
    [
      "Informações de acesso ao SSX:",
      "Acesse a plataforma:",
      `LOGIN: ${email}`,
      "SENHA: admin",
    ].join("\n"),
    [
      "Material de apoio ao uso:",
      "Pensando em proporcionar uma experiência fluida desde o início, disponibilizamos a nossa universidade online — um ambiente completo de aprendizado, desenvolvido para apoiar cada etapa da sua operação dentro da plataforma SSX.",
      "Lá, vocês terão acesso a trilhas de treinamento estruturadas, conteúdos práticos, vídeos explicativos e boas práticas de mercado, tudo organizado para acelerar a adoção da plataforma e potencializar os resultados da operação.",
    ].join("\n\n"),
    [
      "Informações de acesso à universidade:",
      "Link: https://universidadesystemsat.com.br/login",
      `E-mail: ${email}`,
      "Senha provisória: 123456",
    ].join("\n"),
    "Recomendamos que a equipe explore os conteúdos desde o início — isso fará toda a diferença na autonomia e performance ao longo da jornada.",
    "Conte conosco ao longo desse caminho. Estamos à disposição para apoiar no que for necessário para o sucesso da operação.",
    [
      "Atenciosamente,",
      assinante,
      "Sucesso do Cliente",
    ].join("\n"),
  ];
  return {
    assunto: "Sejam bem-vindos à Systemsat!",
    corpo: paragrafos.join("\n\n"),
  };
}

const overlayEmailBoasVindas = el("overlay-email-boas-vindas");
const inputEmailBoasVindasEmailCliente = el("email-boas-vindas-email-cliente");
const inputEmailBoasVindasAssunto = el("email-boas-vindas-assunto");
const inputEmailBoasVindasCorpo = el("email-boas-vindas-corpo");
const btnEmailBoasVindasCopiar = el("btn-email-boas-vindas-copiar");

function abrirEmailBoasVindas() {
  // O nome de quem está logado é o Responsável (CS) ligado ao login — o mesmo
  // que o servidor já guarda na sessão e expõe no body da página.
  const { assunto, corpo } = montarEmailBoasVindas("", document.body.dataset.usuarioResponsavel || "");
  inputEmailBoasVindasEmailCliente.value = "";
  inputEmailBoasVindasAssunto.value = assunto;
  inputEmailBoasVindasCorpo.value = corpo;
  btnEmailBoasVindasCopiar.textContent = "Copiar";
  overlayEmailBoasVindas.classList.remove("hidden");
  inputEmailBoasVindasEmailCliente.focus();
}

// Troca só as linhas "LOGIN:" e "E-mail:" (com âncora de linha), em vez de gerar
// o texto de novo — assim o resto do que a pessoa já editou na mensagem não se perde.
inputEmailBoasVindasEmailCliente.addEventListener("input", () => {
  const novo = inputEmailBoasVindasEmailCliente.value.trim() || EMAIL_BOAS_VINDAS_MARCADOR_EMAIL;
  inputEmailBoasVindasCorpo.value = inputEmailBoasVindasCorpo.value
    .replace(/^LOGIN: .*$/m, `LOGIN: ${novo}`)
    .replace(/^E-mail: .*$/m, `E-mail: ${novo}`);
});

el("email-boas-vindas-modal-fechar").addEventListener("click", () => overlayEmailBoasVindas.classList.add("hidden"));

btnEmailBoasVindasCopiar.addEventListener("click", async () => {
  const texto = `Assunto: ${inputEmailBoasVindasAssunto.value}\n\n${inputEmailBoasVindasCorpo.value}`;
  try {
    await navigator.clipboard.writeText(texto);
    btnEmailBoasVindasCopiar.textContent = "Copiado ✓";
    setTimeout(() => { btnEmailBoasVindasCopiar.textContent = "Copiar"; }, 1500);
  } catch (err) {
    alert(`Não foi possível copiar: ${String(err)}`);
  }
});

// Linha de acesso rápido (login/senha da plataforma de origem) com botão de
// copiar e, pra senha, um "olhinho" (👁) pra revelar antes de copiar — ela
// nasce mascarada (••••••••), igual ao padrão já usado na lista de logins
// salvos da tela de entrada (spanSenha em renderListaCredenciais).
function criarLinhaAcessoCopiavel(label, valor, mascarar) {
  const linha = document.createElement("div");
  linha.className = "acesso-origem-linha";

  const lbl = document.createElement("span");
  lbl.className = "acesso-origem-label";
  lbl.textContent = label;
  linha.appendChild(lbl);

  const span = document.createElement("span");
  span.className = "acesso-origem-valor";
  let revelado = !mascarar;
  const renderizar = () => { span.textContent = valor ? (revelado ? valor : "••••••••") : "-"; };
  renderizar();
  linha.appendChild(span);

  if (mascarar && valor) {
    const btnOlho = document.createElement("button");
    btnOlho.type = "button";
    btnOlho.className = "acesso-origem-botao";
    btnOlho.title = "Mostrar/ocultar";
    btnOlho.textContent = "👁";
    btnOlho.addEventListener("click", () => {
      revelado = !revelado;
      renderizar();
    });
    linha.appendChild(btnOlho);
  }

  if (valor) {
    const btnCopiar = document.createElement("button");
    btnCopiar.type = "button";
    btnCopiar.className = "acesso-origem-botao";
    btnCopiar.title = "Copiar";
    btnCopiar.textContent = "📋";
    btnCopiar.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(valor);
        btnCopiar.textContent = "✓";
        setTimeout(() => { btnCopiar.textContent = "📋"; }, 1200);
      } catch (err) {
        alert(`Não foi possível copiar: ${String(err)}`);
      }
    });
    linha.appendChild(btnCopiar);
  }

  return linha;
}

// Card de acesso rápido à plataforma de origem — o cliente costuma passar
// link/login/senha de lá pra gente exportar os dados dele na migração.
function construirCardAcessoOrigem(migracao) {
  const card = document.createElement("div");
  card.className = "acesso-origem-card";

  const cabecalho = document.createElement("div");
  cabecalho.className = "acesso-origem-cabecalho";
  const titulo = document.createElement("h3");
  titulo.textContent = "Acesso à plataforma de origem";
  cabecalho.appendChild(titulo);
  if (migracao.link_acesso_origem) {
    const btnAbrir = document.createElement("button");
    btnAbrir.type = "button";
    btnAbrir.className = "acesso-origem-abrir";
    btnAbrir.textContent = "Abrir ↗";
    btnAbrir.addEventListener("click", () => window.open(migracao.link_acesso_origem, "_blank", "noopener"));
    cabecalho.appendChild(btnAbrir);
  }
  card.appendChild(cabecalho);

  if (!migracao.link_acesso_origem && !migracao.login_acesso_origem && !migracao.senha_acesso_origem) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum acesso cadastrado ainda.";
    card.appendChild(p);
    return card;
  }

  const corpo = document.createElement("div");
  corpo.className = "acesso-origem-corpo";
  corpo.appendChild(criarLinhaAcessoCopiavel("Login", migracao.login_acesso_origem, false));
  corpo.appendChild(criarLinhaAcessoCopiavel("Senha", migracao.senha_acesso_origem, true));
  card.appendChild(corpo);

  return card;
}

// Tabela "Modelo | % | Aguardando | Enviar | Enviado | Comunicou | Total" —
// valores já calculados na aba "Infos gerais" da planilha (fórmulas de lá),
// só lidos e exibidos aqui depois de "Importar da planilha". Sem textContent
// com dado de planilha em innerHTML — evita XSS se alguém digitar algo
// esquisito numa célula "Modelo".
function renderResumoModelos(container, resumo) {
  container.innerHTML = "";
  if (!resumo || !resumo.length) return;
  const titulo = document.createElement("h4");
  titulo.className = "form-credencial-titulo";
  titulo.textContent = "Resumo por modelo (da planilha)";
  container.appendChild(titulo);
  const table = document.createElement("table");
  table.className = "tabela-credenciais";
  const thead = document.createElement("thead");
  const trCab = document.createElement("tr");
  ["Modelo", "%", "Aguardando", "Enviar", "Enviado", "Comunicou", "Total"].forEach((rotulo) => {
    const th = document.createElement("th");
    th.textContent = rotulo;
    trCab.appendChild(th);
  });
  thead.appendChild(trCab);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  resumo.forEach((linha) => {
    const tr = document.createElement("tr");
    ["modelo", "percentual", "aguardando", "enviar", "enviado", "comunicou", "total"].forEach((campo) => {
      const td = document.createElement("td");
      td.textContent = linha[campo] || "";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

// --- ABA MIGRAÇÃO DA FICHA: Ativa | Histórico (2026-11-26) ---
// Só UMA migração ativa por cliente. Enquanto ela está ativa, tudo que o
// cliente mandar entra nela. Ao finalizar (formulário de finalização) ou
// cancelar, ela vira um card no Histórico, com os números congelados no
// encerramento (snapshot_encerramento, gravado pelo backend) — e não pode
// mais ser alterada. Migração é criada a partir de um cliente já cadastrado:
// "+ Adicionar migração" (Controle de Migração) ou "Iniciar migração" aqui.
let fichaMigracaoSubAba = "ativa";
let fichaMigracaoSubAbaClienteId = null;

const MIGRACAO_RESULTADO_LABELS = {
  concluida: "Concluída",
  concluida_pendencias: "Concluída com pendências",
};

async function iniciarMigracaoParaCliente(clienteId) {
  const r = await fetch(`/api/clientes/${clienteId}/migracoes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "falha desconhecida");
  return data.migracao;
}

// Recarrega a Ficha (sem trocar de tela) e volta pra aba Migração na
// sub-aba pedida — usado depois de iniciar/finalizar/cancelar.
async function recarregarFichaNaMigracao(idcentral, subAba) {
  const rf = await fetch(`/api/ficha/${encodeURIComponent(idcentral)}`);
  const dataFicha = await parseJsonResponse(rf);
  if (!dataFicha.ok) return;
  fichaClienteAtual = dataFicha;
  fichaClienteCache.set(idcentral, dataFicha);
  aplicarVisibilidadeAbasFicha(dataFicha);
  // Cabeçalho também muda (tag "Migração" some quando não há mais ativa).
  const cabecalho = el("ficha-cliente-cabecalho");
  cabecalho.innerHTML = "";
  cabecalho.appendChild(construirFichaHeader(dataFicha.implantacao, dataFicha.migracao, true));
  fichaMigracaoSubAba = subAba;
  mostrarFichaAba("migracao");
}

function construirFichaMigracaoSubAbas(ativa, totalHistorico) {
  return construirAbasNavegador(
    [
      ["ativa", "Ativa", "sync_alt"],
      ["historico", `Histórico${totalHistorico ? ` (${totalHistorico})` : ""}`, "history"],
    ],
    ativa,
    (chave) => {
      fichaMigracaoSubAba = chave;
      mostrarFichaAba("migracao");
    },
  );
}

function construirFichaMigracao(implantacao, migracao, migracoes) {
  const wrap = document.createElement("div");
  if (!implantacao) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Esse cliente não tem cadastro — não há migração pra mostrar.";
    wrap.appendChild(p);
    return wrap;
  }
  // Trocou de cliente: sempre começa na sub-aba Ativa.
  if (fichaMigracaoSubAbaClienteId !== implantacao.id) {
    fichaMigracaoSubAbaClienteId = implantacao.id;
    fichaMigracaoSubAba = "ativa";
  }
  const lista = migracoes || [];
  const ativa = lista.find((m) => m.status === "em_andamento") || null;
  const encerradas = lista
    .filter((m) => m.status !== "em_andamento")
    .sort((a, b) => String(b.data_fim || b.data_inicio || "").localeCompare(String(a.data_fim || a.data_inicio || "")));

  wrap.appendChild(construirFichaMigracaoSubAbas(fichaMigracaoSubAba, encerradas.length));
  if (fichaMigracaoSubAba === "historico") {
    wrap.appendChild(construirFichaMigracaoHistorico(implantacao, encerradas));
  } else if (ativa) {
    wrap.appendChild(construirFichaMigracaoAtiva(implantacao, ativa));
  } else {
    wrap.appendChild(construirFichaMigracaoSemAtiva(implantacao, encerradas.length));
  }
  return wrap;
}

function construirFichaMigracaoSemAtiva(implantacao, totalHistorico) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-migracao-vazia";
  const titulo = document.createElement("h3");
  titulo.textContent = "Nenhuma migração ativa no momento";
  card.appendChild(titulo);
  const texto = document.createElement("p");
  texto.textContent = totalHistorico
    ? `As migrações anteriores (${totalHistorico}) estão na aba Histórico.`
    : "Esse cliente ainda não teve nenhuma migração.";
  card.appendChild(texto);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-primary ficha-migracao-iniciar";
  btn.textContent = "Iniciar migração";
  btn.addEventListener("click", async () => {
    if (!confirm(`Iniciar uma nova migração para "${implantacao.cliente}"?`)) return;
    btn.disabled = true;
    try {
      await iniciarMigracaoParaCliente(implantacao.id);
      await recarregarFichaNaMigracao(implantacao.idcentral, "ativa");
    } catch (err) {
      alert(`Erro ao iniciar migração: ${String(err.message || err)}`);
      btn.disabled = false;
    }
  });
  card.appendChild(btn);
  return card;
}

function construirFichaMigracaoAtiva(implantacao, migracao) {
  const wrap = document.createElement("div");
  const sec = document.createElement("div");
  sec.className = "ficha-secao";
  const grid = document.createElement("div");
  grid.className = "info-grid";
  const diasMigracao = diasDesdeEntrada(migracao.data_inicio);
  grid.appendChild(criarInfoItem("Etapa", MIGRACAO_ETAPA_LABELS[migracao.etapa] || migracao.etapa));
  grid.appendChild(criarInfoItem("Plataforma de origem", migracao.plataforma_origem));
  // Referência guardada pra "Importar da planilha" atualizar o número na hora.
  const itemProgressoMigracao = criarInfoItem("Progresso da migração", `${migracao.percentual_migracao || 0}%`);
  grid.appendChild(itemProgressoMigracao);
  grid.appendChild(criarInfoItem(
    "Dias em migração",
    diasMigracao === null ? "-" : `${diasMigracao} dia${diasMigracao === 1 ? "" : "s"}`
  ));
  grid.appendChild(criarInfoItem("Início", formatarDataBRSimples(migracao.data_inicio) || migracao.data_inicio));
  sec.appendChild(grid);

  const acoes = document.createElement("div");
  acoes.className = "ficha-acoes";
  const novoBotao = (texto, aoClicar, classe = "btn-secondary") => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = classe;
    b.textContent = texto;
    b.addEventListener("click", aoClicar);
    acoes.appendChild(b);
    return b;
  };
  novoBotao("Ver veículos", () => abrirVeiculosCliente(implantacao.id, migracao.id, implantacao.cliente));
  novoBotao("Informações da migração", () => abrirConfigMigracaoCliente(implantacao, migracao));
  novoBotao("Planilha de Migração", () => {
    if (!migracao.link_planilha) {
      return alert('Nenhuma planilha vinculada ainda. Crie ou informe o link em "Informações da migração".');
    }
    window.open(migracao.link_planilha, "_blank", "noopener");
  });

  // Resumo por modelo/progresso: calculado em cima de `migracao_veiculos`
  // (local, pelo backend). Atualiza ao abrir a aba e após "Importar".
  const resumoModelosDiv = document.createElement("div");
  resumoModelosDiv.className = "resumo-modelos-planilha";

  if (migracao.link_planilha) {
    const btnImportar = novoBotao("Importar da planilha", async () => {
      const textoOriginal = btnImportar.textContent;
      btnImportar.disabled = true;
      btnImportar.textContent = "Importando...";
      try {
        const r = await fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/importar-planilha`, { method: "POST" });
        const data = await parseJsonResponse(r);
        if (!data.ok) return alert(`Erro ao importar: ${data.error || "falha desconhecida"}`);
        alert(`Importação concluída: ${data.importados} veículo(s) (${data.qtd_clientes} cliente(s), ${data.qtd_placas} placa(s)).`);
        renderResumoModelos(resumoModelosDiv, data.resumo_modelos);
        const valorProgresso = itemProgressoMigracao.querySelector(".info-item-valor");
        if (valorProgresso && data.percentual_migracao !== undefined) {
          valorProgresso.textContent = `${data.percentual_migracao}%`;
        }
      } catch (err) {
        alert(`Erro ao importar: ${String(err)}`);
      } finally {
        btnImportar.disabled = false;
        btnImportar.textContent = textoOriginal;
      }
    });
    btnImportar.title = "Lê a aba \"Migração\" da planilha e atualiza os veículos desta migração (cliente+veículo repetido só atualiza, não duplica).";
  }

  // Encerrar: Finalizar (formulário) ou Cancelar (motivo) — os dois levam a
  // migração pro Histórico.
  const separador = document.createElement("span");
  separador.className = "ficha-acoes-separador";
  acoes.appendChild(separador);
  novoBotao("Finalizar migração", () => abrirModalFinalizarMigracao(implantacao, migracao), "btn-primary ficha-migracao-finalizar");
  novoBotao("Cancelar migração", async () => {
    if (!confirm(`Cancelar a migração de "${implantacao.cliente}"? Os veículos continuam registrados e a migração vai pro Histórico como cancelada.`)) return;
    const motivo = prompt("Motivo do cancelamento (opcional):", "") || "";
    try {
      const r = await fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/cancelar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo }),
      });
      const data = await parseJsonResponse(r);
      if (!data.ok) return alert(`Erro ao cancelar: ${data.error || "falha desconhecida"}`);
      await recarregarFichaNaMigracao(implantacao.idcentral, "historico");
    } catch (err) {
      alert(`Erro ao cancelar: ${String(err)}`);
    }
  });

  sec.appendChild(acoes);
  sec.appendChild(resumoModelosDiv);
  if (migracao.link_planilha) {
    fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/resumo-planilha`)
      .then(parseJsonResponse)
      .then((data) => {
        if (!data.ok) return;
        renderResumoModelos(resumoModelosDiv, data.resumo_modelos);
        if (data.percentual_migracao !== null && data.percentual_migracao !== undefined) {
          const valorProgresso = itemProgressoMigracao.querySelector(".info-item-valor");
          if (valorProgresso) valorProgresso.textContent = `${data.percentual_migracao}%`;
        }
      })
      .catch(() => {}); // só um "a mais" — a Ficha já carregou normalmente
  }

  wrap.appendChild(sec);
  wrap.appendChild(construirCardAcessoOrigem(migracao));
  return wrap;
}

function construirFichaMigracaoHistorico(implantacao, encerradas) {
  const wrap = document.createElement("div");
  wrap.className = "ficha-migracao-historico";
  if (!encerradas.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhuma migração encerrada ainda. Quando uma migração for finalizada ou cancelada, ela aparece aqui.";
    wrap.appendChild(p);
    return wrap;
  }
  encerradas.forEach((m, idx) => {
    wrap.appendChild(construirCardHistoricoMigracao(implantacao, m, encerradas.length - idx));
  });
  return wrap;
}

function construirCardHistoricoMigracao(implantacao, m, numero) {
  const snap = m.snapshot_encerramento || null;
  const cancelada = m.status === "cancelada";
  const card = document.createElement("article");
  card.className = "ficha-painel ficha-migracao-hist-card" + (cancelada ? " cancelada" : "");

  const topo = document.createElement("div");
  topo.className = "ficha-migracao-hist-topo";
  const titulo = document.createElement("h3");
  const plataforma = (snap && snap.plataforma_origem) || m.plataforma_origem;
  titulo.textContent = `Migração ${numero}${plataforma ? ` · ${plataforma}` : ""}`;
  topo.appendChild(titulo);
  const selo = document.createElement("span");
  const chaveSelo = cancelada ? "cancelada" : (m.resultado || "concluida");
  selo.className = `ficha-migracao-hist-selo selo-${chaveSelo}`;
  selo.textContent = cancelada ? "Cancelada" : (MIGRACAO_RESULTADO_LABELS[m.resultado] || "Concluída");
  topo.appendChild(selo);
  card.appendChild(topo);

  const meta = document.createElement("p");
  meta.className = "ficha-migracao-hist-meta";
  const inicio = formatarDataBRSimples(m.data_inicio) || m.data_inicio || "?";
  const fim = formatarDataBRSimples(m.data_fim) || m.data_fim || "?";
  const dias = m.data_inicio && m.data_fim ? diasEntre(m.data_inicio, m.data_fim) : null;
  meta.textContent = `${inicio} → ${fim}${dias !== null ? ` (${dias} dia${dias === 1 ? "" : "s"})` : ""}`
    + (m.encerrado_por ? ` · ${cancelada ? "cancelada" : "finalizada"} por ${m.encerrado_por}` : "");
  card.appendChild(meta);

  // Números congelados no encerramento. Migração encerrada antes desse
  // registro existir (sem snapshot) só não mostra os números.
  if (snap) {
    const numeros = document.createElement("div");
    numeros.className = "ficha-migracao-hist-numeros";
    [
      ["Veículos", snap.veiculos_validos],
      ["Comunicando", snap.comunicando],
      ["Não comunicando", snap.nao_comunicando],
      ["Sem rastreador", snap.sem_rastreador],
      ["Progresso", `${snap.percentual_migracao || 0}%`],
    ].forEach(([rotulo, valor]) => {
      const item = document.createElement("div");
      item.className = "ficha-migracao-hist-numero";
      const v = document.createElement("strong");
      v.textContent = valor === undefined || valor === null ? "—" : String(valor);
      const r = document.createElement("span");
      r.textContent = rotulo;
      item.append(v, r);
      numeros.appendChild(item);
    });
    card.appendChild(numeros);
  }

  const blocoTexto = (rotulo, texto) => {
    if (!texto) return;
    const b = document.createElement("div");
    b.className = "ficha-migracao-hist-texto";
    const h = document.createElement("h4");
    h.textContent = rotulo;
    const p = document.createElement("p");
    p.textContent = texto;
    b.append(h, p);
    card.appendChild(b);
  };
  if (cancelada) {
    blocoTexto("Motivo do cancelamento", m.motivo || "Não informado.");
  } else {
    blocoTexto("O que aconteceu", m.resumo);
    blocoTexto("Pendências / problemas", m.pendencias);
  }

  const acoes = document.createElement("div");
  acoes.className = "ficha-acoes";
  const btnVeiculos = document.createElement("button");
  btnVeiculos.type = "button";
  btnVeiculos.className = "btn-secondary";
  btnVeiculos.textContent = "Ver veículos";
  btnVeiculos.addEventListener("click", () => abrirVeiculosCliente(implantacao.id, m.id, `${implantacao.cliente} (Migração ${numero})`, true));
  acoes.appendChild(btnVeiculos);
  const link = (snap && snap.link_planilha) || m.link_planilha;
  if (link) {
    const a = document.createElement("a");
    a.className = "btn-secondary ficha-migracao-hist-link";
    a.href = link;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Planilha usada";
    acoes.appendChild(a);
  }
  card.appendChild(acoes);
  return card;
}

// --- Formulário de finalização ---
const overlayFinalizarMigracao = el("overlay-finalizar-migracao");
const formFinalizarMigracao = el("form-finalizar-migracao");
let finalizarMigracaoContexto = null; // { implantacao, migracao }

function abrirModalFinalizarMigracao(implantacao, migracao) {
  finalizarMigracaoContexto = { implantacao, migracao };
  el("finalizar-migracao-titulo").textContent = `Finalizar migração — ${implantacao.cliente}`;
  formFinalizarMigracao.reset();
  el("finalizar-migracao-data").value = new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD local
  el("finalizar-migracao-pendencias-obrig").classList.add("hidden");
  el("finalizar-migracao-salvar").disabled = false;
  overlayFinalizarMigracao.classList.remove("hidden");
}

function fecharModalFinalizarMigracao() {
  overlayFinalizarMigracao.classList.add("hidden");
  finalizarMigracaoContexto = null;
}
el("finalizar-migracao-fechar").addEventListener("click", fecharModalFinalizarMigracao);
el("finalizar-migracao-cancelar").addEventListener("click", fecharModalFinalizarMigracao);
formFinalizarMigracao.querySelectorAll('input[name="finalizar-migracao-resultado"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    el("finalizar-migracao-pendencias-obrig").classList.toggle("hidden", radio.value !== "concluida_pendencias" || !radio.checked);
  });
});

formFinalizarMigracao.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!finalizarMigracaoContexto) return;
  const { implantacao, migracao } = finalizarMigracaoContexto;
  const marcado = formFinalizarMigracao.querySelector('input[name="finalizar-migracao-resultado"]:checked');
  const resumo = el("finalizar-migracao-resumo").value.trim();
  const pendencias = el("finalizar-migracao-pendencias").value.trim();
  if (!marcado) return alert("Escolha o resultado da migração.");
  if (!resumo) { el("finalizar-migracao-resumo").focus(); return alert("Descreva o que aconteceu na migração."); }
  if (marcado.value === "concluida_pendencias" && !pendencias) {
    el("finalizar-migracao-pendencias").focus();
    return alert("Descreva as pendências encontradas.");
  }
  const btn = el("finalizar-migracao-salvar");
  btn.disabled = true;
  try {
    const r = await fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/finalizar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resultado: marcado.value, resumo, pendencias, data_fim: el("finalizar-migracao-data").value,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      btn.disabled = false;
      return alert(`Erro ao finalizar: ${data.error || "falha desconhecida"}`);
    }
    fecharModalFinalizarMigracao();
    if (data.aviso) alert(data.aviso);
    await recarregarFichaNaMigracao(implantacao.idcentral, "historico");
  } catch (err) {
    btn.disabled = false;
    alert(`Erro ao finalizar: ${String(err)}`);
  }
});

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
  // Ver regras em "Aba Detalhado (Histórico)" no style.css.
  el("tela-ficha-cliente").classList.toggle("ficha-na-aba-historico", aba === "historico");
  el("tela-ficha-cliente").classList.toggle(
    "ficha-historico-detalhado-ativo",
    aba === "historico" && fichaHistoricoVisao !== "timeline",
  );
  if (!fichaClienteAtual) return;
  const { idcentral, implantacao, migracao, migracoes, credencial_configurada, credencial_login, documentos } = fichaClienteAtual;
  // Visão geral e Informações usam a mesma função (eram sub-abas dela).
  if (aba === "geral" || aba === "informacoes") corpo.appendChild(construirFichaVisaoGeral(idcentral, implantacao, migracao, credencial_configurada, credencial_login, aba, documentos, migracoes));
  if (aba === "implantacao") corpo.appendChild(construirFichaImplantacao(implantacao, migracao));
  if (aba === "marcos") corpo.appendChild(construirFichaMarcos(implantacao, migracao));
  if (aba === "migracao") corpo.appendChild(construirFichaMigracao(implantacao, migracao, migracoes));
  if (aba === "projetos") corpo.appendChild(construirFichaProjetos(implantacao, fichaClienteAtual.projetos));
  if (aba === "financeiro") corpo.appendChild(construirFichaFinanceiro(implantacao));
  if (aba === "historico") corpo.appendChild(construirFichaHistorico(implantacao, migracao));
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
  };
}

// Abas que podem sumir conforme o cliente (as outras aparecem sempre).
const FICHA_ABAS_OPCIONAIS = ["implantacao", "marcos", "ongoing", "migracao", "projetos"];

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
  const abasPrevias = abasFichaConhecidas(idcentral) || { implantacao: false, marcos: false, migracao: false };
  aplicarAbasFicha(abasPrevias);
  marcarAbasSidebarFicha(abasPrevias[aba] === false ? "geral" : aba);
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
    const abaAtual = rotaAtual.tela === "ficha" && rotaAtual.idcentral === String(idcentral)
      ? rotaAtual.sub
      : aba;
    const abasEscondidas = FICHA_ABAS_OPCIONAIS.filter((a) => !abasDoCliente[a]);
    const abaFinal = abasEscondidas.includes(abaAtual) ? "geral" : abaAtual;
    // Chamados (ssxdesk) e NPS (Wootric) em segundo plano, disparados ANTES
    // do render: assim a Visão Geral já nasce com os cartões em "Carregando..."
    // no lugar certo, e quando os dados chegam só o conteúdo do cartão é
    // trocado (ver preencherSlotFicha) — a página não é redesenhada.
    if (data.implantacao) carregarChamadosFicha(data.implantacao.id);
    if (data.implantacao) carregarWootricFicha(data.implantacao.id);
    mostrarFichaAba(abaFinal, { semHistorico: abaFinal !== abaAtual });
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

const rotaInicial = resolverCaminho(window.location.pathname);
irParaTela(rotaInicial.tela, {
  semHistorico: true,
  idcentral: rotaInicial.idcentral,
  usuarioId: rotaInicial.usuarioId,
  sub: rotaInicial.sub,
});
const estadoInicialHistorico = history.state && typeof history.state === "object" ? history.state : {};
history.replaceState({
  ...estadoInicialHistorico,
  tela: rotaInicial.tela,
  idcentral: rotaInicial.idcentral,
  usuarioId: rotaInicial.usuarioId,
  sub: rotaInicial.sub,
  origem: rotaInicial.tela === "ficha" ? fichaOrigem : undefined,
  indiceHistoricoApp: Number.isInteger(estadoInicialHistorico.indiceHistoricoApp)
    ? estadoInicialHistorico.indiceHistoricoApp
    : 0,
}, "", window.location.pathname);
atualizarSidebarVoltar();

atualizarStatus();

