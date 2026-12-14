// Controle de contatos ativos (2026-12-07; modal em 2026-12-14). Regras no
// backend (contatos_sql.py); aqui só a interface.
//
// Componente único "botão de contato": criarBotaoContato(estado, opcoes).
// Usado na Ficha (cabeçalho), no painel do Dashboard, na página Contatos e
// na carteira do Meu painel (os React via window.criarBotaoContato). Fica em
// JS comum, e não em React, porque precisa morar nas telas antigas também —
// uma implementação só.
//
// - Clique: abre o modal "Registrar contato" (canal, resultado, data, nota).
//   O caso comum (hoje, falei, último canal) é abrir e dar Enter.
// - Já tenho registro hoje para o cliente: o modal abre preenchido, com
//   Salvar e Desfazer. Registro de outra pessoa hoje vira uma linha
//   informativa (cada pessoa tem o seu registro do dia).
// - Ícone: ✓ verde com contato "falei" hoje; senão o canal do último
//   contato, com o ponto de status.
// - "Últimos contatos": chevron (completo) ou link dentro do modal
//   (compacto). Nada disso vai para o Histórico/Timeline da Ficha.

const CONTATO_STATUS_ROTULO = {
  hoje: "Contato feito hoje",
  verde: "Em dia",
  amarelo: "Perto do prazo",
  vermelho: "Atrasado",
  critico: "Muito atrasado",
};
const CONTATO_NOTA_MAX = 280;
const CONTATO_JANELA_DIAS = 7;
// [valor, rótulo, ícone Material Symbols]. WhatsApp primeiro: é o canal
// mais comum (pedido da usuária, 2026-12-14).
const CONTATO_CANAIS = [
  ["whatsapp", "WhatsApp", "chat"],
  ["ligacao", "Ligação", "call"],
  ["email", "E-mail", "mail"],
  ["reuniao", "Reunião", "groups"],
];

function contatoCanal(valor) {
  return CONTATO_CANAIS.find((c) => c[0] === valor) || CONTATO_CANAIS[0];
}

// Último canal que ESTE usuário usou (chave por usuário: navegador
// compartilhado não mistura). Sem nada salvo, WhatsApp.
function contatoChaveCanal() { return `contatoUltimoCanal:${USUARIO_ID_ATUAL || ""}`; }
function contatoUltimoCanalUsado() {
  try {
    const v = localStorage.getItem(contatoChaveCanal());
    if (CONTATO_CANAIS.some((c) => c[0] === v)) return v;
  } catch (_) { /* localStorage indisponível */ }
  return "whatsapp";
}
function contatoGuardarCanal(valor) {
  try { localStorage.setItem(contatoChaveCanal(), valor); } catch (_) { /* ignora */ }
}

// Soma dias a uma data ISO (AAAA-MM-DD) sem passar por fuso.
function contatoSomarDias(iso, dias) {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(a, m - 1, d + dias);
  return dataLocalIsoDe(dt);
}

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
  if (!estado || !estado.status) return "Registrar contato";
  const canal = estado.ultimo_canal ? ` · ${contatoCanal(estado.ultimo_canal)[1]}` : "";
  const base = estado.ultimo_contato
    ? `Último contato: ${formatarDataBRSimples(estado.ultimo_contato)}${estado.ultimo_por ? ` por ${estado.ultimo_por}` : ""}${canal} (${contatoDiasTexto(estado)})`
    : "Nunca contatado";
  return `${CONTATO_STATUS_ROTULO[estado.status] || ""} · ${base} · prazo ${estado.prazo} dias`;
}

// "Beto já registrou contato hoje (WhatsApp)"; vários: "Beto (WhatsApp) e
// Carla (Ligação) já registraram contato hoje".
function contatoTextoOutrosHoje(outros) {
  if (!outros || !outros.length) return "";
  const parte = (o) => `${contatoCanal(o.canal)[1]}${o.resultado === "sem_resposta" ? " · sem resposta" : ""}`;
  if (outros.length === 1) {
    return `${outros[0].usuario_nome || "Outra pessoa"} já registrou contato hoje (${parte(outros[0])})`;
  }
  const nomes = outros.map((o) => `${o.usuario_nome || "Outra pessoa"} (${parte(o)})`);
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]} já registraram contato hoje`;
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

// --- "Últimos contatos" ----------------------------------------------------

// Preenche `box` com a lista (data, canal, quem, "Sem resposta", nota).
function contatoRenderHistorico(box, contatos) {
  box.replaceChildren();
  if (!contatos.length) {
    const p = document.createElement("p");
    p.className = "contato-popover-texto";
    p.textContent = "Nenhum contato registrado.";
    box.appendChild(p);
    return;
  }
  const lista = document.createElement("ul");
  lista.className = "contato-historico-lista";
  contatos.forEach((c) => {
    const li = document.createElement("li");
    const topo = document.createElement("div");
    topo.className = "contato-historico-topo";
    const [, rotulo, icone] = contatoCanal(c.canal);
    topo.innerHTML = '<span class="material-symbols-outlined contato-historico-canal" aria-hidden="true"></span>'
      + '<strong></strong><span class="contato-historico-quem"></span>';
    topo.children[0].textContent = icone;
    topo.children[0].title = rotulo;
    topo.children[1].textContent = formatarDataBRSimples(c.data);
    topo.children[2].textContent = c.origem === "importado_planilha" ? "Planilha antiga" : (c.usuario_nome || "—");
    if (c.resultado === "sem_resposta") {
      const tag = document.createElement("span");
      tag.className = "contato-tag-sem-resposta";
      tag.textContent = "Sem resposta";
      topo.insertBefore(tag, topo.children[2]);
    }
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
}

async function contatoBuscarHistorico(clienteId, limite) {
  const r = await fetch(`/api/clientes/${clienteId}/contatos?limite=${limite || 10}`);
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Falha ao carregar.");
  return data;
}

// --- Popover flutuante (só "Últimos contatos" da variante completa) --------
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

// --- Modal "Registrar contato" (um por vez) --------------------------------
// Mesmo visual dos outros modais (.overlay/.modal/.modal-header/.modal-body/
// .modal-rodape, static/css/base.css — as classes do componentes/Modal.tsx).
let contatoModalAtual = null;
let contatoModalSeq = 0;

function fecharModalContato() {
  if (!contatoModalAtual) return;
  const { overlay, anterior } = contatoModalAtual;
  contatoModalAtual = null;
  overlay.remove();
  if (anterior && anterior.isConnected) anterior.focus();
}

// cfg: { titulo, hoje, valores: {canal, resultado, data, nota}, editando
// (bool), outros (lista de outros_hoje), erro, comHistorico (link "Ver
// últimos contatos"), clienteId, aoEnviar(valores), aoDesfazer() }.
// Devolve { atualizar(cfg parcial), mostrarErro(msg), ocupado(bool), tocado() }.
function abrirModalContato(cfg) {
  fecharPopoverContato();
  fecharModalContato();
  const id = `contato-modal-${++contatoModalSeq}`;
  const hoje = cfg.hoje;
  const minimo = contatoSomarDias(hoje, -CONTATO_JANELA_DIAS);
  const ontem = contatoSomarDias(hoje, -1);
  let tocado = false;

  const overlay = document.createElement("div");
  overlay.className = "overlay contato-overlay";
  overlay.innerHTML = `
    <div class="modal contato-modal" role="dialog" aria-modal="true" aria-labelledby="${id}-titulo" tabindex="-1">
      <div class="modal-header">
        <h3 id="${id}-titulo"></h3>
        <button type="button" class="btn-ghost btn-sm modal-fechar" aria-label="Fechar" data-enter-proprio>
          <span class="material-symbols-outlined" aria-hidden="true">close</span>
        </button>
      </div>
      <div class="modal-body contato-modal-corpo">
        <p class="contato-modal-info hidden"></p>
        <div class="contato-campo">
          <span class="contato-campo-rotulo" id="${id}-canal">Canal</span>
          <div class="contato-canais" role="radiogroup" aria-labelledby="${id}-canal"></div>
        </div>
        <div class="contato-campo" role="radiogroup" aria-labelledby="${id}-resultado">
          <span class="contato-campo-rotulo" id="${id}-resultado">Resultado</span>
          <div class="contato-resultados">
            <label><input type="radio" name="${id}-res" value="falei"> Falei com o cliente</label>
            <label><input type="radio" name="${id}-res" value="sem_resposta"> Sem resposta</label>
          </div>
        </div>
        <div class="contato-campo">
          <span class="contato-campo-rotulo">Data</span>
          <div class="contato-datas">
            <button type="button" class="btn-secondary btn-sm" data-atalho="hoje">Hoje</button>
            <button type="button" class="btn-secondary btn-sm" data-atalho="ontem">Ontem</button>
            <button type="button" class="btn-secondary btn-sm" data-atalho="escolher">Escolher</button>
            <input type="date" class="contato-data-input hidden" aria-label="Data do contato">
          </div>
        </div>
        <label class="contato-campo">
          <span class="contato-campo-rotulo">Nota <span class="contato-opcional">(opcional)</span></span>
          <textarea class="contato-nota-texto" rows="3" maxlength="${CONTATO_NOTA_MAX}"></textarea>
          <small class="contato-contador"></small>
        </label>
        <p class="contato-modal-erro hidden" role="alert"></p>
        <button type="button" class="contato-link-historico hidden" data-enter-proprio>Ver últimos contatos</button>
        <div class="contato-modal-historico hidden"></div>
      </div>
      <div class="modal-rodape">
        <button type="button" class="btn-ghost modal-acao-esquerda contato-desfazer hidden" data-enter-proprio>Desfazer</button>
        <button type="button" class="btn-secondary contato-cancelar" data-enter-proprio>Cancelar</button>
        <button type="button" class="btn-primary contato-enviar">Registrar</button>
      </div>
    </div>`;
  const q = (sel) => overlay.querySelector(sel);
  const caixa = q(".contato-modal");
  const canais = q(".contato-canais");
  const dataInput = q(".contato-data-input");
  const nota = q(".contato-nota-texto");
  const contador = q(".contato-contador");
  const erro = q(".contato-modal-erro");
  const enviar = q(".contato-enviar");
  const desfazer = q(".contato-desfazer");
  const info = q(".contato-modal-info");
  const linkHist = q(".contato-link-historico");
  const boxHist = q(".contato-modal-historico");
  q(`#${id}-titulo`).textContent = cfg.titulo;
  dataInput.min = minimo;
  dataInput.max = hoje;

  let canal = "whatsapp";
  CONTATO_CANAIS.forEach(([valor, rotulo, icone]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "contato-canal";
    b.dataset.canal = valor;
    b.setAttribute("role", "radio");
    b.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true"></span><span></span>';
    b.firstChild.textContent = icone;
    b.lastChild.textContent = rotulo;
    b.addEventListener("click", () => { tocado = true; marcarCanal(valor); });
    canais.appendChild(b);
  });
  function marcarCanal(valor) {
    canal = valor;
    canais.querySelectorAll(".contato-canal").forEach((b) => {
      const ativo = b.dataset.canal === valor;
      b.classList.toggle("ativo", ativo);
      b.setAttribute("aria-checked", String(ativo));
      b.tabIndex = ativo ? 0 : -1;
    });
  }
  // Setas trocam o canal (padrão de radiogroup).
  canais.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const i = CONTATO_CANAIS.findIndex((c) => c[0] === canal);
    const passo = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
    const novo = CONTATO_CANAIS[(i + passo + CONTATO_CANAIS.length) % CONTATO_CANAIS.length][0];
    tocado = true;
    marcarCanal(novo);
    canais.querySelector(`[data-canal="${novo}"]`).focus();
  });

  function marcarData(iso, escolher) {
    dataInput.value = iso;
    const atalho = escolher ? "escolher" : iso === hoje ? "hoje" : iso === ontem ? "ontem" : "escolher";
    overlay.querySelectorAll("[data-atalho]").forEach((b) => b.classList.toggle("ativo", b.dataset.atalho === atalho));
    dataInput.classList.toggle("hidden", atalho !== "escolher");
  }
  overlay.querySelectorAll("[data-atalho]").forEach((b) => b.addEventListener("click", () => {
    tocado = true;
    const a = b.dataset.atalho;
    if (a === "escolher") { marcarData(dataInput.value || hoje, true); dataInput.focus(); }
    else marcarData(a === "hoje" ? hoje : ontem);
  }));
  dataInput.addEventListener("change", () => { tocado = true; });
  overlay.querySelectorAll('input[type="radio"]').forEach((r) => r.addEventListener("change", () => { tocado = true; }));

  function contar() { contador.textContent = `${nota.value.length}/${CONTATO_NOTA_MAX}`; }
  nota.addEventListener("input", () => { tocado = true; contar(); });

  function mostrarErro(msg) {
    erro.textContent = msg || "";
    erro.classList.toggle("hidden", !msg);
  }

  function preencher(c) {
    if (c.titulo) q(`#${id}-titulo`).textContent = c.titulo;
    if (c.valores) {
      const v = c.valores;
      marcarCanal(v.canal || "whatsapp");
      overlay.querySelector(`input[value="${v.resultado === "sem_resposta" ? "sem_resposta" : "falei"}"]`).checked = true;
      marcarData(v.data || hoje);
      nota.value = v.nota || "";
      contar();
    }
    if ("editando" in c) {
      enviar.textContent = c.editando ? "Salvar" : "Registrar";
      desfazer.classList.toggle("hidden", !c.editando);
    }
    if ("outros" in c) {
      const texto = contatoTextoOutrosHoje(c.outros);
      info.textContent = texto;
      info.classList.toggle("hidden", !texto);
    }
    if ("erro" in c) mostrarErro(c.erro);
  }
  preencher(cfg);
  linkHist.classList.toggle("hidden", !cfg.comHistorico);

  function valores() {
    return {
      canal,
      resultado: overlay.querySelector('input[type="radio"]:checked').value,
      data: dataInput.value || hoje,
      nota: nota.value.trim(),
    };
  }

  function ocupado(sim) {
    enviar.disabled = sim;
    desfazer.disabled = sim;
  }

  function validarLocal(v) {
    if (v.data > hoje) return "A data do contato não pode ser no futuro.";
    if (v.data < minimo) return `Só dá para registrar contatos dos últimos ${CONTATO_JANELA_DIAS} dias.`;
    return "";
  }

  function submeter() {
    if (enviar.disabled) return;
    const v = valores();
    const problema = validarLocal(v);
    if (problema) return mostrarErro(problema);
    mostrarErro("");
    cfg.aoEnviar(v);
  }

  enviar.addEventListener("click", submeter);
  desfazer.addEventListener("click", () => { if (!desfazer.disabled) cfg.aoDesfazer(); });
  q(".contato-cancelar").addEventListener("click", fecharModalContato);
  q(".modal-fechar").addEventListener("click", fecharModalContato);
  linkHist.addEventListener("click", async () => {
    linkHist.classList.add("hidden");
    boxHist.classList.remove("hidden");
    boxHist.innerHTML = '<div class="contato-popover-titulo">Últimos contatos</div><div class="contato-historico-corpo"><p class="contato-popover-texto">Carregando…</p></div>';
    const alvo = boxHist.lastChild;
    try {
      const data = await contatoBuscarHistorico(cfg.clienteId, 10);
      contatoRenderHistorico(alvo, data.contatos);
    } catch (err) {
      alvo.textContent = err.message;
    }
  });

  // Enter (fora da textarea) registra; Ctrl+Enter na textarea registra; Esc
  // fecha. Botões marcados com data-enter-proprio (Cancelar, Desfazer, X,
  // link do histórico) mantêm o Enter deles.
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fecharModalContato(); return; }
    if (e.key !== "Enter" || e.isComposing) return;
    const alvo = e.target;
    if (alvo.tagName === "TEXTAREA") {
      if (!(e.ctrlKey || e.metaKey)) return;
    } else if (alvo.closest && alvo.closest("[data-enter-proprio]")) {
      return;
    }
    e.preventDefault();
    submeter();
  });
  // Foco não sai do modal (Tab cicla).
  overlay.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const focaveis = [...caixa.querySelectorAll("button, input, textarea, [tabindex]")]
      .filter((x) => !x.disabled && x.tabIndex >= 0 && x.offsetParent !== null);
    if (!focaveis.length) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  });

  document.body.appendChild(overlay);
  contatoModalAtual = { overlay, anterior: document.activeElement };
  // Foco no botão principal: o caso comum é clique + Enter.
  enviar.focus();
  return {
    atualizar: preencher,
    mostrarErro,
    ocupado,
    tocado: () => tocado,
    aberto: () => contatoModalAtual && contatoModalAtual.overlay === overlay,
  };
}

// --- Componente -----------------------------------------------------------

// estado: item de /api/contatos ou o "estado" das rotas do cliente (precisa
// de cliente_id; sem status ele busca sozinho). opcoes.aoMudar(estado) é
// chamado depois de registrar/editar/desfazer (listas recalculam contagens).
// opcoes.variante: "completo" (cabeçalho da Ficha: botão dividido com texto
// "Contato · há X dias" + chevron que abre os últimos contatos) ou
// "compacto" (padrão; listas e painéis: só o ícone com o ponto de status; os
// últimos contatos ficam num link dentro do modal). A cor do status aparece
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
  const icone = btn.querySelector(".contato-icone");
  const ponto = btn.querySelector(".contato-ponto");
  wrap.appendChild(btn);

  let hist = null;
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

  function hojeIso() { return atual.hoje || dataLocalIsoDe(new Date()); }

  function pintar() {
    const status = atual.status || "carregando";
    const feito = status === "hoje";
    btn.className = completo
      ? `btn-secondary contato-split-principal contato-status-${status}`
      : `btn-secondary contato-compacto contato-status-${status}`;
    btn.classList.toggle("contato-feito", feito);
    // ✓ verde com contato "falei" hoje; senão o canal do último contato.
    icone.textContent = feito ? "check" : atual.ultimo_canal ? contatoCanal(atual.ultimo_canal)[2] : "call";
    icone.classList.toggle("text-success", feito);
    ponto.classList.toggle("hidden", feito);
    if (texto) {
      texto.textContent = !atual.status ? "Contato" : feito ? "Contato hoje" : `Contato · ${contatoHaDias(atual)}`;
      texto.classList.toggle("text-success", feito);
    }
    const titulo = contatoTitulo(atual);
    btn.title = podeOperar && atual.status ? `${titulo}\nClique para registrar um contato` : titulo;
    btn.setAttribute("aria-label", podeOperar ? "Registrar contato" : titulo);
    btn.setAttribute("aria-disabled", String(!podeOperar || !atual.status));
  }

  function aplicar(novo) {
    atual = { ...atual, ...novo };
    pintar();
    if (opcoes.aoMudar) opcoes.aoMudar(atual);
  }

  function tituloModal() {
    return `Registrar contato · ${atual.cliente || atual.idcentral || "cliente"}`;
  }

  function valoresIniciais() {
    const meu = atual.meu_contato_hoje;
    if (meu) return { canal: meu.canal, resultado: meu.resultado, data: meu.data, nota: meu.nota };
    return { canal: contatoUltimoCanalUsado(), resultado: "falei", data: hojeIso(), nota: "" };
  }

  // Envia o registro (POST, ou PUT quando já tenho o meu de hoje). Otimista:
  // o modal fecha na hora e, se for "falei" hoje, o botão já vira ✓. Se o
  // servidor recusar, o estado volta e o modal reabre com o erro.
  async function enviar(valores) {
    contatoGuardarCanal(valores.canal);
    const anterior = { ...atual };
    const meu = atual.meu_contato_hoje;
    fecharModalContato();
    const provisorio = { ...(meu || {}), ...valores, usuario_nome: "você" };
    if (valores.resultado === "falei" && valores.data === hojeIso()) {
      aplicar({ status: "hoje", dias: 0, em_dia: true, ultimo_contato: hojeIso(), ultimo_por: "você",
        ultimo_por_id: USUARIO_ID_ATUAL, ultimo_canal: valores.canal, ultima_nota: valores.nota,
        meu_contato_hoje: valores.data === hojeIso() ? provisorio : meu });
    }
    try {
      const data = meu
        ? await contatoRequisicao(`/api/contatos/${meu.id}`, "PUT", valores)
        : await contatoRequisicao(`/api/clientes/${atual.cliente_id}/contatos`, "POST", valores);
      aplicar(data.estado);
    } catch (err) {
      aplicar(anterior);
      abrirModal({ valores, erro: err.message });
    }
  }

  async function excluirMeu(modal) {
    const meu = atual.meu_contato_hoje;
    if (!meu) return;
    modal.ocupado(true);
    try {
      const data = await contatoRequisicao(`/api/contatos/${meu.id}`, "DELETE");
      fecharModalContato();
      aplicar(data.estado);
    } catch (err) {
      modal.ocupado(false);
      modal.mostrarErro(err.message);
    }
  }

  // Abre na hora com o que já se sabe; busca o estado atualizado do usuário
  // (meu registro de hoje / outros de hoje) e, se o formulário ainda não foi
  // mexido, ajusta (modo edição, linha informativa).
  function abrirModal(extra) {
    extra = extra || {};
    const modal = abrirModalContato({
      titulo: tituloModal(),
      hoje: hojeIso(),
      valores: extra.valores || valoresIniciais(),
      editando: !!atual.meu_contato_hoje,
      outros: atual.outros_hoje || [],
      erro: extra.erro || "",
      comHistorico: !completo,
      clienteId: atual.cliente_id,
      aoEnviar: enviar,
      aoDesfazer: () => excluirMeu(modal),
    });
    if (extra.erro) return;
    contatoBuscarHistorico(atual.cliente_id, 1).then((data) => {
      if (!data.estado) return;
      const tinhaMeu = !!atual.meu_contato_hoje;
      atual = { ...atual, ...data.estado };
      pintar();
      if (!modal.aberto()) return;
      const mudanca = { titulo: tituloModal(), outros: atual.outros_hoje || [] };
      if (!modal.tocado() && tinhaMeu !== !!atual.meu_contato_hoje) {
        Object.assign(mudanca, { valores: valoresIniciais(), editando: !!atual.meu_contato_hoje });
      }
      modal.atualizar(mudanca);
    }).catch(() => {});
  }

  async function abrirHistorico() {
    const box = document.createElement("div");
    box.className = "contato-historico";
    box.innerHTML = '<div class="contato-popover-titulo">Últimos contatos</div><div class="contato-historico-corpo"><p class="contato-popover-texto">Carregando…</p></div>';
    abrirPopoverContato(hist, box);
    try {
      const data = await contatoBuscarHistorico(atual.cliente_id, 10);
      contatoRenderHistorico(box.lastChild, data.contatos);
    } catch (err) {
      box.lastChild.textContent = err.message;
    }
  }

  btn.addEventListener("click", () => {
    if (!atual.status || !podeOperar) return;
    abrirModal();
  });
  if (hist) {
    hist.addEventListener("click", () => {
      if (contatoPopoverAtual && contatoPopoverAtual._ancora === hist) fecharPopoverContato();
      else abrirHistorico();
    });
  }

  pintar();
  if (!atual.status && atual.cliente_id) {
    contatoBuscarHistorico(atual.cliente_id, 1)
      .then((data) => { if (data.estado) { atual = { ...atual, ...data.estado }; pintar(); } })
      .catch(() => {});
  }
  return wrap;
}
window.criarBotaoContato = criarBotaoContato;

// --- Configurações → Contatos ativos (só admin) ---------------------------

const CONTATO_CONFIG_CAMPOS = [
  ["prazo_padrao_dias", "Prazo padrão (dias)", "Usado quando a fase não tem prazo próprio.", true],
  ["prazo_implantacao_dias", "Prazo — Implantação (dias)", "Vazio = usa o padrão.", false],
  ["prazo_onboarding_dias", "Prazo — Onboarding (dias)", "Vazio = usa o padrão.", false],
  ["prazo_ongoing_dias", "Prazo — Ongoing (dias)", "Vazio = usa o padrão.", false],
  ["meta_em_dia", "Meta de clientes em dia (%)", "", true],
  ["meta_cobertura_semanal", "Meta de cobertura semanal (%)", "", true],
  ["meta_cobertura_mensal", "Meta de cobertura mensal (%)", "", true],
  ["peso_tempo", "Urgência — peso do tempo sem contato", "0 a 100.", true],
  ["peso_queda_urs", "Urgência — peso da queda de URs", "0 a 100. Cliente sem medição não conta este fator.", true],
  ["peso_flag", "Urgência — peso da flag aberta", "0 a 100.", true],
  ["peso_health_score", "Urgência — peso do health score", "Ainda sem fonte de dados: deixe 0.", true],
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
      if (chave.startsWith("meta_") || chave.startsWith("peso_")) input.max = "100";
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
