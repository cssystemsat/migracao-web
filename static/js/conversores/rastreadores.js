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
  // linha"/etc. (só visuais, não específicas de veículo — ver static/css/ferramentas.css).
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

