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

