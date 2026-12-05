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

