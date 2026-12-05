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

