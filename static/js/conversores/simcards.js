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

