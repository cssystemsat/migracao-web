// Controle de contatos ativos (2026-12-07). Regras no backend
// (contatos_sql.py); aqui só a interface.
//
// Componente único "botão de contato": criarBotaoContato(estado, opcoes).
// Usado na Ficha (cabeçalho), no card do Dashboard e na página Contatos
// (React, via window.criarBotaoContato). Fica em JS comum, e não em React,
// porque precisa morar nas telas antigas também — uma implementação só.
//
// - Clique: registra o contato de hoje (otimista: fica cinza na hora) e abre
//   um campo curto de nota (Enter salva, Esc fecha).
// - Já registrado hoje: o clique abre a nota para editar e "Desfazer".
// - Ícone pequeno ao lado: popover "Últimos contatos" (até 10). Nada disso
//   vai para o Histórico/Timeline da Ficha.

const CONTATO_STATUS_ROTULO = {
  hoje: "Contato feito hoje",
  verde: "Em dia",
  amarelo: "Perto do prazo",
  vermelho: "Atrasado",
  critico: "Muito atrasado",
};
const CONTATO_NOTA_MAX = 280;

function contatoDiasTexto(estado) {
  if (!estado || !estado.ultimo_contato) return "Nunca";
  if (estado.dias === 0) return "Hoje";
  if (estado.dias === 1) return "Ontem";
  return `${estado.dias} dias`;
}

function contatoHaDias(estado) {
  if (!estado || !estado.ultimo_contato || estado.dias === null) return "nunca";
  if (estado.dias === 1) return "há 1 dia";
  return `há ${estado.dias} dias`;
}

function contatoTitulo(estado) {
  if (!estado || !estado.status) return "Registrar contato de hoje";
  const base = estado.ultimo_contato
    ? `Último contato: ${formatarDataBRSimples(estado.ultimo_contato)}${estado.ultimo_por ? ` por ${estado.ultimo_por}` : ""} (${contatoDiasTexto(estado)})`
    : "Nunca contatado";
  const acao = estado.status === "hoje" ? "Clique para editar a nota ou desfazer" : "Clique para registrar o contato de hoje";
  return `${CONTATO_STATUS_ROTULO[estado.status] || ""} · ${base} · prazo ${estado.prazo} dias\n${acao}`;
}

async function contatoRequisicao(url, metodo, corpo) {
  const r = await fetch(url, {
    method: metodo,
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao salvar o contato.");
  return data;
}

// --- Popover flutuante (um por vez) ---------------------------------------
let contatoPopoverAtual = null;

function fecharPopoverContato() {
  if (!contatoPopoverAtual) return;
  contatoPopoverAtual.remove();
  document.removeEventListener("mousedown", contatoFecharAoClicarFora, true);
  document.removeEventListener("keydown", contatoFecharComEsc, true);
  contatoPopoverAtual = null;
}
function contatoFecharAoClicarFora(e) {
  if (contatoPopoverAtual && !contatoPopoverAtual.contains(e.target) && !contatoPopoverAtual._ancora.contains(e.target)) {
    fecharPopoverContato();
  }
}
function contatoFecharComEsc(e) {
  if (e.key === "Escape") { e.stopPropagation(); fecharPopoverContato(); }
}

function abrirPopoverContato(ancora, conteudo) {
  fecharPopoverContato();
  const pop = document.createElement("div");
  pop.className = "contato-popover";
  pop.setAttribute("role", "dialog");
  pop._ancora = ancora;
  pop.appendChild(conteudo);
  document.body.appendChild(pop);
  const r = ancora.getBoundingClientRect();
  const largura = pop.offsetWidth;
  const esquerda = Math.max(8, Math.min(r.left, window.innerWidth - largura - 8));
  const abaixo = r.bottom + 6 + pop.offsetHeight < window.innerHeight;
  pop.style.left = `${esquerda}px`;
  pop.style.top = abaixo ? `${r.bottom + 6}px` : `${Math.max(8, r.top - pop.offsetHeight - 6)}px`;
  contatoPopoverAtual = pop;
  document.addEventListener("mousedown", contatoFecharAoClicarFora, true);
  document.addEventListener("keydown", contatoFecharComEsc, true);
  return pop;
}

// --- Componente -----------------------------------------------------------

// estado: item de /api/contatos ou o "estado" das rotas do cliente (precisa
// de cliente_id; sem status ele busca sozinho). opcoes.aoMudar(estado) é
// chamado depois de registrar/desfazer (listas recalculam contagens).
// opcoes.variante: "completo" (cabeçalho da Ficha: botão dividido com texto
// "Contato · há X dias" + chevron que abre os últimos contatos) ou
// "compacto" (padrão; listas e card: só o ícone com o ponto de status, e os
// últimos contatos abrem ao parar o mouse em cima). A cor do status aparece
// só no ponto, nunca no fundo.
function criarBotaoContato(estado, opcoes) {
  opcoes = opcoes || {};
  const completo = opcoes.variante === "completo";
  const wrap = document.createElement("span");
  wrap.className = completo ? "contato-split" : "contato-compacto-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.innerHTML = '<span class="contato-ponto" aria-hidden="true"></span>'
    + '<span class="material-symbols-outlined contato-icone" aria-hidden="true">call</span>'
    + (completo ? '<span class="contato-texto"></span>' : "");
  const texto = btn.querySelector(".contato-texto");
  wrap.appendChild(btn);

  // Completo: segmento com chevron. Compacto: o próprio botão é a âncora e o
  // histórico abre no hover.
  let hist = btn;
  if (completo) {
    hist = document.createElement("button");
    hist.type = "button";
    hist.className = "btn-secondary contato-split-chevron";
    hist.title = "Últimos contatos";
    hist.setAttribute("aria-label", "Últimos contatos");
    hist.setAttribute("aria-haspopup", "dialog");
    hist.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">expand_more</span>';
    wrap.appendChild(hist);
  }
  const podeOperar = USUARIO_PERFIL_ATUAL !== "visualizacao";
  let atual = { ...estado };
  let salvando = false;

  function pintar() {
    const status = atual.status || "carregando";
    btn.className = completo
      ? `btn-secondary contato-split-principal contato-status-${status}`
      : `btn-secondary contato-compacto contato-status-${status}`;
    if (texto) {
      texto.textContent = !atual.status ? "Contato"
        : atual.status === "hoje" ? "✓ Contato hoje"
        : `Contato · ${contatoHaDias(atual)}`;
      texto.classList.toggle("text-success", atual.status === "hoje");
    }
    btn.title = podeOperar ? contatoTitulo(atual) : contatoTitulo(atual).split("\n")[0];
    btn.setAttribute("aria-label", btn.title.split("\n")[0]);
    btn.setAttribute("aria-disabled", String(!podeOperar || !atual.status));
  }

  function aplicar(novo) {
    atual = { ...atual, ...novo };
    pintar();
    if (opcoes.aoMudar) opcoes.aoMudar(atual);
  }

  async function registrar() {
    const anterior = { ...atual };
    // Otimista: cinza na hora; volta se o servidor recusar.
    aplicar({ status: "hoje", dias: 0, ultimo_contato: anterior.hoje || dataLocalIsoDe(new Date()), ultimo_por: "você", ultimo_por_id: USUARIO_ID_ATUAL, ultima_nota: "", em_dia: true });
    abrirNota(true);
    salvando = true;
    try {
      const data = await contatoRequisicao(`/api/clientes/${atual.cliente_id}/contato-hoje`, "POST", {});
      aplicar(data.estado);
    } catch (err) {
      fecharPopoverContato();
      aplicar(anterior);
      alert(err.message);
    } finally {
      salvando = false;
    }
  }

  function abrirNota(recemRegistrado) {
    const meu = atual.ultimo_por_id === USUARIO_ID_ATUAL || USUARIO_PERFIL_ATUAL === "adm";
    const box = document.createElement("div");
    box.className = "contato-nota";
    const titulo = document.createElement("div");
    titulo.className = "contato-popover-titulo";
    titulo.textContent = recemRegistrado ? "Contato de hoje registrado" : `Contato de hoje${atual.ultimo_por ? ` · ${atual.ultimo_por}` : ""}`;
    box.appendChild(titulo);

    if (!recemRegistrado && !meu) {
      const p = document.createElement("p");
      p.className = "contato-popover-texto";
      p.textContent = atual.ultima_nota || "Sem nota.";
      box.appendChild(p);
      const aviso = document.createElement("p");
      aviso.className = "contato-popover-aviso";
      aviso.textContent = "Só quem registrou ou um admin edita ou desfaz.";
      box.appendChild(aviso);
      abrirPopoverContato(btn, box);
      return;
    }

    const input = document.createElement("input");
    input.type = "text";
    input.className = "contato-nota-input";
    input.maxLength = CONTATO_NOTA_MAX;
    input.placeholder = "Nota (opcional) — Enter salva, Esc fecha";
    input.value = atual.ultima_nota || "";
    box.appendChild(input);

    const acoes = document.createElement("div");
    acoes.className = "contato-nota-acoes";
    const desfazer = document.createElement("button");
    desfazer.type = "button";
    desfazer.className = "btn-ghost btn-sm";
    desfazer.textContent = "Desfazer";
    const salvar = document.createElement("button");
    salvar.type = "button";
    salvar.className = "btn-primary btn-sm";
    salvar.textContent = "Salvar nota";
    acoes.append(desfazer, salvar);
    box.appendChild(acoes);

    async function salvarNota() {
      const nota = input.value.trim();
      if (nota === (atual.ultima_nota || "")) return fecharPopoverContato();
      salvar.disabled = true;
      try {
        // Se o registro otimista ainda está indo, espera ele antes.
        while (salvando) await new Promise((ok) => setTimeout(ok, 100));
        const data = await contatoRequisicao(`/api/clientes/${atual.cliente_id}/contato-hoje`, "POST", { nota });
        aplicar(data.estado);
        fecharPopoverContato();
      } catch (err) {
        salvar.disabled = false;
        alert(err.message);
      }
    }
    async function desfazerContato() {
      desfazer.disabled = true;
      try {
        while (salvando) await new Promise((ok) => setTimeout(ok, 100));
        const data = await contatoRequisicao(`/api/clientes/${atual.cliente_id}/contato-hoje`, "DELETE");
        aplicar(data.estado);
        fecharPopoverContato();
      } catch (err) {
        desfazer.disabled = false;
        alert(err.message);
      }
    }
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); salvarNota(); }
    });
    salvar.addEventListener("click", salvarNota);
    desfazer.addEventListener("click", desfazerContato);
    abrirPopoverContato(btn, box);
    input.focus();
  }

  async function abrirHistorico() {
    const box = document.createElement("div");
    box.className = "contato-historico";
    box.innerHTML = '<div class="contato-popover-titulo">Últimos contatos</div><p class="contato-popover-texto">Carregando…</p>';
    abrirPopoverContato(hist, box);
    try {
      const r = await fetch(`/api/clientes/${atual.cliente_id}/contatos?limite=10`);
      const data = await parseJsonResponse(r);
      if (!data.ok) throw new Error(data.error || "Falha ao carregar.");
      box.querySelector(".contato-popover-texto").remove();
      if (!data.contatos.length) {
        const p = document.createElement("p");
        p.className = "contato-popover-texto";
        p.textContent = "Nenhum contato registrado.";
        box.appendChild(p);
        return;
      }
      const lista = document.createElement("ul");
      lista.className = "contato-historico-lista";
      data.contatos.forEach((c) => {
        const li = document.createElement("li");
        const topo = document.createElement("div");
        topo.className = "contato-historico-topo";
        const quem = c.origem === "importado_planilha" ? "Planilha antiga" : (c.usuario_nome || "—");
        topo.innerHTML = `<strong></strong><span></span>`;
        topo.firstChild.textContent = formatarDataBRSimples(c.data);
        topo.lastChild.textContent = quem;
        li.appendChild(topo);
        if (c.nota) {
          const nota = document.createElement("div");
          nota.className = "contato-historico-nota";
          nota.textContent = c.nota;
          li.appendChild(nota);
        }
        lista.appendChild(li);
      });
      box.appendChild(lista);
    } catch (err) {
      const p = box.querySelector(".contato-popover-texto");
      if (p) p.textContent = err.message;
    }
  }

  btn.addEventListener("click", () => {
    clearTimeout(timerHover);
    if (!atual.status || !podeOperar) return;
    if (atual.status === "hoje") abrirNota(false);
    else registrar();
  });
  let timerHover = null;
  if (completo) {
    hist.addEventListener("click", () => {
      if (contatoPopoverAtual && contatoPopoverAtual._ancora === hist) fecharPopoverContato();
      else abrirHistorico();
    });
  } else {
    // Compacto: últimos contatos ao parar o mouse (não atrapalha o clique,
    // e não troca um popover de nota aberto).
    btn.addEventListener("mouseenter", () => {
      timerHover = setTimeout(() => { if (!contatoPopoverAtual) abrirHistorico(); }, 600);
    });
    btn.addEventListener("mouseleave", () => clearTimeout(timerHover));
  }

  pintar();
  if (!atual.status && atual.cliente_id) {
    fetch(`/api/clientes/${atual.cliente_id}/contatos?limite=1`)
      .then(parseJsonResponse)
      .then((data) => { if (data.ok && data.estado) { atual = { ...atual, ...data.estado }; pintar(); } })
      .catch(() => {});
  }
  return wrap;
}
window.criarBotaoContato = criarBotaoContato;

// --- Card do Dashboard: "Seus clientes sem contato" ------------------------
// Vermelhos e amarelos (inclui Nunca/muito atrasado) do usuário logado, top 8
// + "ver todos" (abre Contatos filtrada), e a % em dia e cobertura da semana
// dele contra as metas. Sem nome de responsável no login, o card não aparece.

function contatoMetaTexto(pct, meta) {
  if (pct === null || pct === undefined) return "–";
  return `${String(pct).replace(".", ",")}%`;
}

function construirCardContatosDashboard() {
  const card = document.createElement("div");
  card.className = "insight-card contatos-card-dashboard hidden";
  carregarCardContatosDashboard(card);
  return card;
}

async function carregarCardContatosDashboard(card) {
  try {
    const eu = document.body.dataset.usuarioResponsavel || "";
    if (!eu) return;
    const params = new URLSearchParams({ responsavel: eu, status: "amarelo,vermelho,critico", limite: "8", metricas: "1" });
    const r = await fetch(`/api/contatos?${params}`);
    const data = await parseJsonResponse(r);
    if (!data.ok || !data.metricas || !data.metricas.carteira) return;
    card.innerHTML = "";
    card.classList.remove("hidden");

    const topo = document.createElement("div");
    topo.className = "contatos-card-topo";
    topo.innerHTML = "<h3>Seus clientes sem contato</h3>";
    const metricas = document.createElement("div");
    metricas.className = "contatos-card-metricas";
    const m = data.metricas;
    [["Em dia hoje", m.pct_em_dia, m.metas.em_dia], ["Cobertura da semana", m.pct_semana, m.metas.semana]].forEach(([rotulo, pct, meta]) => {
      const item = document.createElement("div");
      const ok = pct !== null && pct >= meta;
      item.className = `contatos-card-metrica ${ok ? "meta-ok" : "meta-abaixo"}`;
      item.innerHTML = '<span class="contatos-card-metrica-valor"></span><span class="contatos-card-metrica-rotulo"></span>';
      item.firstChild.textContent = contatoMetaTexto(pct);
      item.lastChild.textContent = `${rotulo} · meta ${meta}%`;
      metricas.appendChild(item);
    });
    topo.appendChild(metricas);
    card.appendChild(topo);

    if (!data.contatos.length) {
      const p = document.createElement("p");
      p.className = "placeholder";
      p.textContent = "Nenhum cliente seu atrasado ou perto do prazo.";
      card.appendChild(p);
    } else {
      const lista = document.createElement("ul");
      lista.className = "contatos-card-lista";
      data.contatos.forEach((c) => lista.appendChild(construirLinhaContatoCard(c)));
      card.appendChild(lista);
    }
    const rodape = document.createElement("div");
    rodape.className = "contatos-card-rodape";
    const verTodos = document.createElement("button");
    verTodos.type = "button";
    verTodos.className = "btn-ghost btn-sm";
    verTodos.textContent = data.total > data.contatos.length ? `Ver todos (${data.total})` : "Ver todos";
    verTodos.addEventListener("click", () => irParaTela("contatos-crm", { filtros: { responsavel: eu, status: "atrasados" } }));
    rodape.appendChild(verTodos);
    card.appendChild(rodape);
  } catch (err) {
    // Silencioso, como o resto do Dashboard.
  }
}

function construirLinhaContatoCard(c) {
  const li = document.createElement("li");
  li.className = "contatos-card-item";
  li.appendChild(criarBotaoContato(c));
  const nome = document.createElement("button");
  nome.type = "button";
  nome.className = "contatos-card-nome";
  nome.textContent = c.cliente;
  nome.addEventListener("click", () => irParaFicha(c.idcentral));
  const dias = document.createElement("span");
  dias.className = `contatos-card-dias contato-texto-${c.status}`;
  dias.textContent = contatoDiasTexto(c);
  li.append(nome, dias);
  return li;
}

// --- Configurações → Contatos ativos (só admin) ---------------------------

const CONTATO_CONFIG_CAMPOS = [
  ["prazo_padrao_dias", "Prazo padrão (dias)", "Usado quando a fase não tem prazo próprio.", true],
  ["prazo_implantacao_dias", "Prazo — Implantação (dias)", "Vazio = usa o padrão.", false],
  ["prazo_onboarding_dias", "Prazo — Onboarding (dias)", "Vazio = usa o padrão.", false],
  ["prazo_ongoing_dias", "Prazo — Ongoing (dias)", "Vazio = usa o padrão.", false],
  ["meta_em_dia", "Meta de clientes em dia (%)", "", true],
  ["meta_cobertura_semanal", "Meta de cobertura semanal (%)", "", true],
  ["meta_cobertura_mensal", "Meta de cobertura mensal (%)", "", true],
];

async function carregarConfigContatos() {
  const form = el("config-contatos-form");
  if (!form) return;
  const status = el("config-contatos-status");
  status.textContent = "Carregando…";
  try {
    const r = await fetch("/api/contatos/config");
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar.");
    form.innerHTML = "";
    CONTATO_CONFIG_CAMPOS.forEach(([chave, rotulo, ajuda, obrigatorio]) => {
      const campo = document.createElement("label");
      campo.className = "config-contatos-campo";
      campo.innerHTML = '<span class="config-contatos-rotulo"></span><input type="number" min="0" step="1"><small></small>';
      campo.querySelector("span").textContent = rotulo;
      const input = campo.querySelector("input");
      input.name = chave;
      input.required = obrigatorio;
      input.value = data.config[chave] ?? "";
      if (chave.startsWith("meta_")) input.max = "100";
      campo.querySelector("small").textContent = ajuda;
      form.appendChild(campo);
    });
    status.textContent = "";
  } catch (err) {
    status.textContent = err.message;
  }
}

async function salvarConfigContatos() {
  const form = el("config-contatos-form");
  const status = el("config-contatos-status");
  const corpo = {};
  form.querySelectorAll("input").forEach((i) => { corpo[i.name] = i.value; });
  status.textContent = "Salvando…";
  try {
    const data = await contatoRequisicao("/api/contatos/config", "PUT", corpo);
    status.textContent = "Salvo.";
    form.querySelectorAll("input").forEach((i) => { i.value = data.config[i.name] ?? ""; });
  } catch (err) {
    status.textContent = err.message;
  }
}

if (el("config-contatos-salvar")) el("config-contatos-salvar").addEventListener("click", salvarConfigContatos);
