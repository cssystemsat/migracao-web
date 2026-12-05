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

