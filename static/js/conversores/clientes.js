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
// do conversor KML (.modal-aviso-erro em static/css/ferramentas.css), com os textos certos pro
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

