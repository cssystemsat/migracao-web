const el = (id) => document.getElementById(id);

// Zoom da interface (html { zoom: var(--ui-zoom) } em static/css/base.css). Medidas da
// tela (getBoundingClientRect, clientX) vêm já reduzidas; pra virar px de CSS
// é preciso dividir por este fator.
function escalaUi() {
  return parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
}

// Cola datas em qualquer <input type="date"> da ferramenta (atual ou futuro,
// via listener no document). O paste nativo do navegador só aceita o texto
// exatamente no formato de exibição do locale — colar uma data copiada de
// planilha/sistema (dd/mm/aaaa, dd-mm-aaaa ou aaaa-mm-dd) simplesmente não
// fazia nada. Aqui a gente intercepta, reconhece o formato e seta o valor.
document.addEventListener("paste", (e) => {
  const input = e.target.closest && e.target.closest('input[type="date"]');
  if (!input) return;
  const texto = (e.clipboardData || window.clipboardData).getData("text").trim();
  const isoDireto = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const diaMesAno = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  let iso = null;
  if (isoDireto) {
    iso = `${isoDireto[1]}-${isoDireto[2].padStart(2, "0")}-${isoDireto[3].padStart(2, "0")}`;
  } else if (diaMesAno) {
    iso = `${diaMesAno[3]}-${diaMesAno[2].padStart(2, "0")}-${diaMesAno[1].padStart(2, "0")}`;
  }
  if (!iso) return;
  e.preventDefault();
  input.value = iso;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});

// Ícone único de engrenagem (configurar/editar) usado em toda a ferramenta. Botões do HTML marcam
// com data-icone="engrenagem" e recebem o ícone no carregamento; os criados via JS usam
// aplicarIconeEngrenagem. O title do botão vira também o aria-label.
const ICONE_ENGRENAGEM =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';

function aplicarIconeEngrenagem(btn) {
  btn.innerHTML = ICONE_ENGRENAGEM;
  if (btn.title) btn.setAttribute("aria-label", btn.title);
  return btn;
}

document.querySelectorAll('[data-icone="engrenagem"]').forEach(aplicarIconeEngrenagem);

// "adm" | "analista" | "visualizacao" — usado pra travar o campo IdCentral
// (só admin altera um valor já existente) na tela.
const USUARIO_PERFIL_ATUAL = document.body.dataset.usuarioPerfil || "adm";
// Id do app_usuarios do usuário logado — usado pra pré-selecionar "eu mesmo"
// como responsável ao criar uma tarefa nova.
const USUARIO_ID_ATUAL = document.body.dataset.usuarioId || "";

// Roda fn quando as funções React (frontend/src/main.tsx) já existem. A
// entrada é type="module" e roda depois destes scripts; ela marca
// window.ilhasReactProntas e dispara "ilhas-react-prontas". Mesmo padrão do
// montarIlhaReact (navegacao.js), mas pela marca, que vale para qualquer
// função React (ex.: window.abrirDetalhesTarefa, window.montarPainelTarefas).
function quandoIlhasReactProntas(fn) {
  if (window.ilhasReactProntas) fn();
  else window.addEventListener("ilhas-react-prontas", fn, { once: true });
}

// Lê a resposta como texto e só então tenta JSON.parse — se vier HTML (ex.: página
// de erro do proxy quando o Render "acorda" do modo ocioso), mostra uma mensagem
// clara em vez do erro cru "Unexpected token '<'".
async function parseJsonResponse(resp) {
  const texto = await resp.text();
  if (resp.redirected && new URL(resp.url).pathname === "/login-app") {
    throw new Error("Sua sessão expirou. Entre novamente e repita a operação.");
  }
  try {
    return JSON.parse(texto);
  } catch (err) {
    if (!resp.ok) {
      throw new Error("O servidor demorou para responder. Tente novamente em alguns segundos.");
    }
    throw new Error("Resposta inesperada do servidor.");
  }
}

const saida = el("saida");
const btnExportarExcel = el("btn-exportar-excel");
const saidaTitulo = el("saida-titulo");
const btnLimpar = el("btn-limpar");

// O painel de Saída é compartilhado por 3 contextos (Kanban de Implantação,
// Kanban de Migração, resultado de Consultas em Ferramentas) — título e botão
// Limpar mudam conforme quem está usando o painel no momento.
function atualizarSaidaHeader(titulo, mostrarLimpar) {
  saidaTitulo.textContent = titulo;
  // Implantação/Migração: o título já está na topbar, então esconde aqui
  // (sem Limpar/Exportar visíveis, o cabeçalho inteiro some — ver CSS).
  // "Saída" (Ferramentas) continua, é rótulo da área de resultado.
  saidaTitulo.classList.toggle("oculto-topbar", !mostrarLimpar);
  btnLimpar.classList.toggle("hidden", !mostrarLimpar);
}

function setSaida(node) {
  saida.innerHTML = "";
  saida.appendChild(node);
  estado.ultimaConsulta = null;
  btnExportarExcel.classList.add("hidden");
}

function mostrarPlaceholder(msg) {
  const p = document.createElement("p");
  p.className = "placeholder";
  p.textContent = msg;
  setSaida(p);
}

function mostrarErro(msg) {
  const p = document.createElement("p");
  p.className = "placeholder";
  p.style.color = "#b91c1c";
  p.textContent = "Erro: " + msg;
  setSaida(p);
}

// null/"" sempre vão pro fim, independente da direção; números comparam como número
// e o resto vira texto (localeCompare com "numeric" pra ordenar "2" antes de "10").
function valorOrdenavel(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
}

function ordenarLinhas(rows, coluna, direcao) {
  return rows.slice().sort((a, b) => {
    const va = valorOrdenavel(a[coluna]);
    const vb = valorOrdenavel(b[coluna]);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * direcao;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * direcao;
  });
}

// Seta de ordenação das tabelas antigas (th.th-ordenavel), igual à do
// componente React CabecalhoOrdenavel: ⌃⌄ nas colunas paradas, ↑/↓ azul na
// ordenada. direcao: 1 = crescente, -1 = decrescente, null = não ordenada.
// Põe a seta no th (trocando a anterior) e marca o th ordenado.
function aplicarSetaOrdenacao(th, direcao) {
  th.querySelector(".seta-ordenacao")?.remove();
  const ativo = direcao === 1 || direcao === -1;
  th.classList.toggle("th-ordenado", ativo);
  const caminho = !ativo ? "m7 15 5 5 5-5M7 9l5-5 5 5"
    : direcao === 1 ? "M12 19V5M5 12l7-7 7 7" : "M12 5v14M19 12l-7 7-7-7";
  const seta = document.createElement("span");
  seta.className = "seta-ordenacao" + (ativo ? " ativo" : "");
  seta.setAttribute("aria-hidden", "true");
  seta.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${caminho}"/></svg>`;
  th.appendChild(seta);
}

function mostrarTabela(headers, rows, tipoExport, sortState) {
  const table = document.createElement("table");
  table.className = "tabela-saida";
  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  headers.forEach((h, i) => {
    const th = document.createElement("th");
    th.className = "th-ordenavel";
    th.textContent = h;
    aplicarSetaOrdenacao(th, sortState && sortState.coluna === i ? sortState.direcao : null);
    th.addEventListener("click", () => {
      const direcao = sortState && sortState.coluna === i ? -sortState.direcao : 1;
      mostrarTabela(headers, ordenarLinhas(rows, i, direcao), tipoExport, { coluna: i, direcao });
    });
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (rows.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = headers.length;
    td.textContent = "Nenhum registro encontrado.";
    td.style.color = "#6b7280";
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
  rows.forEach((row) => {
    const tr = document.createElement("tr");
    row.forEach((v) => {
      const td = document.createElement("td");
      td.textContent = v === null || v === undefined ? "" : String(v);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  setSaida(table);

  if (tipoExport) {
    estado.ultimaConsulta = { tipo: tipoExport, headers, rows };
    btnExportarExcel.classList.remove("hidden");
  }
}

btnExportarExcel.addEventListener("click", async () => {
  if (!estado.ultimaConsulta) return;
  btnExportarExcel.disabled = true;
  try {
    const r = await fetch("/api/exportar-excel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(estado.ultimaConsulta),
    });
    if (!r.ok) throw new Error("Falha ao gerar a planilha.");
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${estado.ultimaConsulta.tipo}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert(`Erro ao exportar: ${String(err)}`);
  } finally {
    btnExportarExcel.disabled = false;
  }
});

el("btn-limpar").addEventListener("click", () => {
  mostrarPlaceholder("Saída limpa.");
});

// --- COMBOBOX PESQUISÁVEL (genérico) ---
// Input de texto que filtra uma lista de opções {value, label} conforme
// digita, mostra sugestões abaixo, seleciona no clique. Usado hoje só em
// Estado/Cidade do Decisor, mas serve pra qualquer lista suspensa grande.
function criarComboboxPesquisavel(placeholder) {
  const wrap = document.createElement("div");
  wrap.className = "combobox-pesquisavel";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = placeholder || "Digite para buscar...";
  input.autocomplete = "off";
  wrap.appendChild(input);

  const lista = document.createElement("div");
  lista.className = "combobox-lista hidden";
  wrap.appendChild(lista);

  // modoLivre: quando não há lista pra escolher (ex.: API do IBGE fora do ar),
  // o campo vira texto livre de verdade — não limpa ao perder o foco, e não
  // mostra "nenhuma opção encontrada" enquanto digita.
  const api = { wrap, input, opcoes: [], valor: "", aoSelecionar: null, modoLivre: false };

  function normalizar(txt) {
    return String(txt || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  function renderLista() {
    if (api.modoLivre && api.opcoes.length === 0) {
      lista.classList.add("hidden");
      return;
    }
    const termo = normalizar(input.value);
    const filtradas = termo
      ? api.opcoes.filter((o) => normalizar(o.label).includes(termo))
      : api.opcoes;
    lista.innerHTML = "";
    if (filtradas.length === 0) {
      const vazio = document.createElement("div");
      vazio.className = "combobox-item combobox-item-vazio";
      vazio.textContent = "Nenhuma opção encontrada";
      lista.appendChild(vazio);
    } else {
      filtradas.slice(0, 200).forEach((o) => {
        const item = document.createElement("div");
        item.className = "combobox-item";
        item.textContent = o.label;
        // mousedown (não click) pra disparar antes do blur do input fechar a lista.
        item.addEventListener("mousedown", (e) => {
          e.preventDefault();
          api.valor = o.value;
          input.value = o.label;
          lista.classList.add("hidden");
          if (api.aoSelecionar) api.aoSelecionar(o.value, o);
        });
        lista.appendChild(item);
      });
    }
    lista.classList.remove("hidden");
  }

  input.addEventListener("focus", () => {
    if (!input.disabled) { if (!api.modoLivre) input.select(); renderLista(); }
  });
  input.addEventListener("input", () => {
    if (api.modoLivre) { api.valor = input.value; return; }
    const opcaoAtual = api.opcoes.find((o) => o.value === api.valor);
    if (!opcaoAtual || opcaoAtual.label !== input.value) api.valor = "";
    renderLista();
  });
  input.addEventListener("blur", () => {
    setTimeout(() => lista.classList.add("hidden"), 150);
    if (!api.modoLivre && !api.valor) input.value = "";
  });

  api.setOpcoes = (opcoes) => { api.opcoes = opcoes || []; };
  api.setValor = (value) => {
    const opt = api.opcoes.find((o) => o.value === value);
    api.valor = value || "";
    input.value = opt ? opt.label : (value || "");
  };
  api.limpar = () => { api.valor = ""; input.value = ""; api.modoLivre = false; };

  return api;
}

function formatarMoedaBRL(valor) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarDataBRSimples(iso) {
  const partes = String(iso || "").split("-");
  if (partes.length !== 3) return null;
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
}

// --- Barra de filtros padrão (2026-12-02) — ver bloco "Barra de filtros"
// em static/css/ajustes-gerais.css. Só visual: cada tela mantém os próprios filtros.
function filtroCampo(rotulo, controle) {
  const campo = document.createElement(controle.tagName === "DIV" ? "div" : "label");
  campo.className = "filtro";
  const span = document.createElement("span");
  span.className = "filtro-rotulo";
  span.textContent = rotulo;
  campo.append(span, controle);
  return campo;
}

// Barras de Implantação/Migração: filtros à esquerda (com rótulo em cima),
// botões que já estavam na toolbar vão pra .filtros-acoes à direita.
function montarBarraFiltrosToolbar(toolbar, campos) {
  const acoes = document.createElement("div");
  acoes.className = "filtros-acoes";
  Array.from(toolbar.children).forEach((filho) => acoes.appendChild(filho));
  toolbar.classList.add("filtros");
  campos.forEach((c) => toolbar.appendChild(c));
  toolbar.appendChild(acoes);
  filtrosAtualizarEstado(toolbar);
}

// Controles que contam como "filtro": select/input/checkbox dentro de um
// .filtro ou .filtro-check (fora do combobox pesquisável, que tem estado
// próprio). Chips não entram no "Limpar" — cada tela controla os seus.
function filtrosControles(barra) {
  return Array.from(barra.querySelectorAll(".filtro > select, .filtro > input, .filtro-check > input[type=checkbox]"));
}

function filtroControleAtivo(ctrl) {
  if (ctrl.type === "checkbox") return ctrl.checked;
  if (ctrl.tagName === "SELECT") {
    const temVazio = Array.from(ctrl.options).some((o) => o.value === "");
    return temVazio ? ctrl.value !== "" : ctrl.selectedIndex > 0;
  }
  return String(ctrl.value || "").trim() !== "";
}

function filtrosAtualizarEstado(barra) {
  if (!barra) return;
  let algumAtivo = false;
  filtrosControles(barra).forEach((ctrl) => {
    const ativo = filtroControleAtivo(ctrl);
    algumAtivo = algumAtivo || ativo;
    (ctrl.closest(".filtro-check") || ctrl.closest(".filtro")).classList.toggle("ativo", ativo);
  });
  let limpar = barra.querySelector(":scope > .filtros-limpar, :scope > .filtros-acoes > .filtros-limpar");
  if (!limpar && algumAtivo) {
    limpar = document.createElement("button");
    limpar.type = "button";
    limpar.className = "btn-ghost filtros-limpar";
    limpar.innerHTML = '<span class="material-symbols-outlined">filter_alt_off</span>Limpar filtros';
    limpar.addEventListener("click", () => filtrosLimpar(barra));
    const acoes = barra.querySelector(":scope > .filtros-acoes");
    if (acoes) acoes.prepend(limpar); else barra.appendChild(limpar);
  }
  if (limpar) limpar.classList.toggle("hidden", !algumAtivo);
}

function filtrosLimpar(barra) {
  filtrosControles(barra).forEach((ctrl) => {
    if (!filtroControleAtivo(ctrl)) return;
    if (ctrl.type === "checkbox") ctrl.checked = false;
    else if (ctrl.tagName === "SELECT") {
      const vazio = Array.from(ctrl.options).find((o) => o.value === "");
      if (vazio) ctrl.value = ""; else ctrl.selectedIndex = 0;
    } else ctrl.value = "";
    // Dispara os mesmos eventos de quando a pessoa mexe — cada tela refiltra
    // com o handler que já tem.
    ctrl.dispatchEvent(new Event("input", { bubbles: true }));
    ctrl.dispatchEvent(new Event("change", { bubbles: true }));
  });
  filtrosAtualizarEstado(barra);
}

document.addEventListener("input", (e) => filtrosAtualizarEstado(e.target.closest && e.target.closest(".filtros")));
document.addEventListener("change", (e) => filtrosAtualizarEstado(e.target.closest && e.target.closest(".filtros")));
// Valores definidos por código (estado salvo, selects populados depois) não
// disparam evento: revarre as barras visíveis quando a tela muda.
(function filtrosObservar() {
  let pendente = false;
  new MutationObserver(() => {
    if (pendente) return;
    pendente = true;
    requestAnimationFrame(() => {
      pendente = false;
      document.querySelectorAll(".filtros").forEach((b) => { if (b.offsetParent) filtrosAtualizarEstado(b); });
    });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
})();

// Fase de vida: só Onboarding -> Ongoing desde 2026-12-01 (Implantação virou
// trilha paralela). "implantacao" de dado antigo é lido como Onboarding.
const CRM_ESTAGIO_ORDEM = ["onboarding", "ongoing"];
const CRM_ESTAGIO_LABELS = { onboarding: "Onboarding", ongoing: "Ongoing" };
function normalizarFase(estagio) {
  return CRM_ESTAGIO_LABELS[estagio] ? estagio : "onboarding";
}
// Exibição (decisão da usuária, 2026-12-01): enquanto a implantação está em
// andamento, a fase mostrada é "Implantação" (sobrepõe Onboarding) e o
// responsável mostrado é o implantador. No banco a fase continua Onboarding.
function emImplantacao(c) {
  return !!c && c.tem_implantacao !== false && !c.implantado;
}
function chaveFaseExibida(c) {
  return emImplantacao(c) ? "implantacao" : normalizarFase(c && c.estagio);
}
function faseExibida(c) {
  return emImplantacao(c) ? "Implantação" : CRM_ESTAGIO_LABELS[normalizarFase(c && c.estagio)];
}
function responsavelExibido(c) {
  if (!c) return "";
  return emImplantacao(c) ? (c.implantador || c.csm || "") : (c.csm || "");
}
// Minúsculo e sem acento — "sao joao" acha "São João".
function normalizarBusca(texto) {
  return String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// Campo "Filtrar clientes…" das barras de Implantação/Migração: só filtra a
// lista da tela atual. Ícone de funil de propósito, pra não parecer a busca
// da topbar (que é "ir para o cliente").
function criarCampoFiltroLista(valorInicial, aoMudar) {
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Nome ou IdCentral…";
  input.value = valorInicial || "";
  input.addEventListener("input", () => aoMudar(input.value));
  const campo = filtroCampo("Filtrar", input);
  campo.classList.add("filtro-busca");
  return campo;
}

// Estado global da sessão SSX, da Importação/Consulta e dos conversores.
// Fica no núcleo pela ordem de carregamento: o conversor KML já usa no
// carregamento. Não pendurar estado novo de tela aqui.
const estado = {
  autenticado: false,
  // idcentral do cliente ao qual a sessão está vinculada (autenticação pela
  // Ficha) — null = autenticação avulsa (Ferramentas Auxiliares).
  idcentralAutenticado: null,
  importTipo: null,
  // idcentral da Ficha que abriu o modal de importação, se veio de lá — null
  // quando o modal é aberto de Ferramentas Auxiliares (uso avulso).
  importIdcentral: null,
  fileId: null,
  colunas: [],
  campos: [],
  // Só setado por abrirModalImportDeConvcli (mapeamento de significado
  // conhecido, ver CONVERSOR_CLIENTES_PARA_API em app.py) — null = usa o
  // auto-mapeamento por texto normal de renderMapaCampos().
  mapeamentoSugerido: null,
  credencialAtualNome: null,
  conversorArquivo: null,
  conversorCor: null,
  ultimaConsulta: null,
};

// Quem usa o plano de marcos (Marco 1 a 5): cliente que passou pela
// Implantação, ou que ENTROU DIRETO em Onboarding (usa os 5 marcos, com prazo
// contado da data de entrada — decisão da usuária em 2026-11-26). Quem entrou
// direto em Ongoing, ou existe só por causa da Migração, não usa marcos: sem
// aba Marcos e fora de todo KPI de marco/atraso.
function clienteUsaMarcos(c) {
  return !!c && (c.tem_implantacao !== false || c.fase_entrada === "onboarding");
}

// Cliente cancelado (churn): `em_churn` nas listas (/api/clientes), `churn`
// na Ficha (/api/ficha). Cancelado nunca está atrasado — em nenhum lugar do
// sistema (decisão da usuária, 2026-12-05).
function clienteCancelado(c) {
  return !!(c && (c.em_churn || c.churn));
}

function diasSemAtividade(c) {
  const ultima = [c.ultima_acao_data, c.marcos_atualizado_em, c.data_entrada]
    .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d || ""))
    .map((d) => d.slice(0, 10))
    .sort()
    .pop();
  return ultima ? diasDesdeEntrada(ultima) : null;
}

// Dias entre duas datas ISO (YYYY-MM-DD); null se alguma for inválida.
function diasEntre(inicioIso, fimIso) {
  const ini = diasDesdeEntrada(inicioIso);
  const fim = diasDesdeEntrada(fimIso);
  return ini === null || fim === null ? null : ini - fim;
}

function formatarDataBR(d) {
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

function formatarHoraBR(d) {
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mi}:${ss}`;
}

// data_entrada vem do <input type="date"> como "AAAA-MM-DD" — conta dias
// corridos até hoje (zera hora dos dois lados pra não variar por horário).
function diasDesdeEntrada(dataIso) {
  const partes = String(dataIso || "").split("-");
  if (partes.length !== 3) return null;
  const [ano, mes, dia] = partes.map(Number);
  const data = new Date(ano, mes - 1, dia);
  if (Number.isNaN(data.getTime())) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  data.setHours(0, 0, 0, 0);
  return Math.round((hoje - data) / 86400000);
}

// "AAAA-MM-DD" no fuso do navegador — é o que agrupa o comentário sob o
// divisor de data certo (criado_em vem em UTC do backend).
function dataLocalIsoDe(valor) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function horaLocalDe(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// Tabela de cores do manual de importação SSX (pág. 8).
const CORES_SSX = [
  { codigo: 1, hex: "#988383" },
  { codigo: 2, hex: "#D65E5E" },
  { codigo: 3, hex: "#D97B4C" },
  { codigo: 4, hex: "#D66B98" },
  { codigo: 5, hex: "#936BD6" },
  { codigo: 6, hex: "#608CE0" },
  { codigo: 7, hex: "#65D6B7" },
  { codigo: 8, hex: "#9FD96D" },
  { codigo: 9, hex: "#F0B132" },
  { codigo: 10, hex: "#949191" },
  { codigo: 11, hex: "#C2C0C0" },
  { codigo: 12, hex: "#555555" },
  { codigo: 13, hex: "#F6F6F6" },
];
const elConteudoPrincipal = document.querySelector("main.conteudo");

// --- Ordenação automática das tabelas antigas (2026-12-15) ---
// Regra: TODA tabela tem ordenação. As que já têm a sua (th.th-ordenavel)
// ficam como estão; as outras ganham aqui, sem código na tela: clique no
// título ordena as linhas do tbody pelo texto da célula (número, data
// dd/mm/aaaa e moeda entendidos; vazio/"—" sempre no fim). A ordem escolhida
// é reaplicada quando a tela redesenha o tbody. Fora daqui: tabelas dentro
// de ilha React ([data-ilha-react], o React ordena as suas) e tabelas com
// data-sem-ordem (opt-out explícito).
function valorOrdenavelCelula(td) {
  const texto = (td?.textContent || "").trim();
  if (!texto || texto === "—" || texto === "-") return null;
  const data = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (data) return Number(`${data[3]}${data[2]}${data[1]}${data[4] || "00"}${data[5] || "00"}`);
  const numTexto = texto.replace(/^R\$\s*/, "").replace(/%$/, "").trim();
  if (/^-?[\d.]+(,\d+)?$/.test(numTexto) && /\d/.test(numTexto)) {
    return Number(numTexto.replace(/\./g, "").replace(",", "."));
  }
  return texto.toLocaleLowerCase("pt-BR");
}

function ordenarTbodyAutomatico(tabela) {
  const ordem = tabela._ordemAuto;
  const tbody = tabela.tBodies[0];
  if (!ordem || !tbody) return;
  // Linha de detalhe (uma célula com colspan) anda junto com a linha de cima.
  const grupos = [];
  Array.from(tbody.rows).forEach((tr) => {
    const detalhe = tr.cells.length === 1 && tr.cells[0].colSpan > 1;
    if (detalhe && grupos.length) grupos[grupos.length - 1].push(tr);
    else grupos.push([tr]);
  });
  const chave = (g) => valorOrdenavelCelula(g[0].cells[ordem.indice]);
  grupos.sort((a, b) => {
    const va = chave(a), vb = chave(b);
    if (va === null || vb === null) return (va === null) - (vb === null);
    if (typeof va === "number" && typeof vb === "number") return ordem.dir * (va - vb);
    return ordem.dir * String(va).localeCompare(String(vb), "pt-BR", { numeric: true });
  });
  grupos.forEach((g) => g.forEach((tr) => tbody.appendChild(tr)));
}

function prepararOrdenacaoAutomatica(tabela) {
  if (tabela.hasAttribute("data-sem-ordem") || tabela.closest("[data-ilha-react]")) return;
  const thead = tabela.tHead;
  if (!thead || !thead.rows.length) return;
  if (thead.querySelector("th.th-ordenavel:not(.th-auto-ordem)")) return; // tem ordenação própria
  const linha = thead.rows[thead.rows.length - 1];
  Array.from(linha.cells).forEach((th, indice) => {
    if (th.classList.contains("th-auto-ordem")) return;
    if (!th.textContent.trim() || th.querySelector("input, button, select")) return;
    th.classList.add("th-ordenavel", "th-auto-ordem");
    th.title = "Clique para ordenar";
    th.addEventListener("click", (e) => {
      if (e.target.classList.contains("col-resize-handle")) return;
      const atual = tabela._ordemAuto;
      tabela._ordemAuto = { indice, dir: atual && atual.indice === indice ? -atual.dir : 1 };
      linha.querySelectorAll("th.th-auto-ordem").forEach((outro) => {
        aplicarSetaOrdenacao(outro, outro === th ? tabela._ordemAuto.dir : null);
      });
      ordenarTbodyAutomatico(tabela);
      observadorOrdenacaoAutomatica.takeRecords();
    });
    const ordem = tabela._ordemAuto;
    aplicarSetaOrdenacao(th, ordem && ordem.indice === indice ? ordem.dir : null);
  });
}

const observadorOrdenacaoAutomatica = new MutationObserver((registros) => {
  const tabelas = new Set();
  registros.forEach((r) => {
    const alvo = r.target.nodeType === 1 ? r.target : r.target.parentElement;
    const tabela = alvo?.closest?.("table");
    if (tabela) tabelas.add(tabela);
    r.addedNodes.forEach((n) => {
      if (n.nodeType !== 1) return;
      if (n.tagName === "TABLE") tabelas.add(n);
      else n.querySelectorAll?.("table").forEach((t) => tabelas.add(t));
    });
  });
  tabelas.forEach((t) => {
    prepararOrdenacaoAutomatica(t);
    if (t._ordemAuto) ordenarTbodyAutomatico(t);
  });
  observadorOrdenacaoAutomatica.takeRecords();
});

function iniciarOrdenacaoAutomatica() {
  document.querySelectorAll("table").forEach(prepararOrdenacaoAutomatica);
  observadorOrdenacaoAutomatica.observe(document.body, { childList: true, subtree: true });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciarOrdenacaoAutomatica);
else iniciarOrdenacaoAutomatica();
