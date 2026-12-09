// --- PERFIS DE ACESSO POR ABA (2026-12-09, etapa 1) ---
// Catálogo e regra moram em permissoes.py (backend); aqui só:
// 1. criarArvoreAbas — o componente ÚNICO de árvore de checkboxes, usado no
//    modal de usuário (usuarios.js) e no modal de template (abaixo);
// 2. Configurações → Templates → Perfis de acesso (lista + modal).
// Formato das permissões: {"clientes-crm": ["ver"], ...} — etapa 2 acrescenta
// outras ações além de "ver".

const PERMISSOES_CATALOGO = window.PERMISSOES_CATALOGO || { grupos: [], abas: [], sempre_liberadas: [] };
const ACAO_VER = "ver";

function abasDePermissoes(permissoes) {
  const chaves = new Set();
  if (!permissoes || typeof permissoes !== "object") return chaves;
  PERMISSOES_CATALOGO.abas.forEach((a) => {
    const acoes = permissoes[a.chave];
    if (Array.isArray(acoes) && acoes.includes(ACAO_VER)) chaves.add(a.chave);
  });
  return chaves;
}

function permissoesDeAbas(chaves) {
  const saida = {};
  PERMISSOES_CATALOGO.abas.forEach((a) => { if (chaves.has(a.chave)) saida[a.chave] = [ACAO_VER]; });
  return saida;
}

function todasAsAbas() {
  return new Set(PERMISSOES_CATALOGO.abas.map((a) => a.chave));
}

// Padrão de quem não tem template nem personalização: tudo menos as áreas de
// Configurações (mesma regra de permissoes.abas_efetivas).
function abasPadrao() {
  const config = new Set(PERMISSOES_CATALOGO.config_abas || []);
  return new Set([...todasAsAbas()].filter((c) => !config.has(c)));
}

// Árvore no estilo "Funções deste template" do SSX: setinha expande/recolhe o
// grupo, checkbox do grupo marca/desmarca os filhos e fica intermediário com
// parte marcada; "Liberar todas" / "Limpar" no topo. aoMudar(chaves) só é
// chamado quando a PESSOA mexe (definir() não dispara).
function criarArvoreAbas(container, { aoMudar = null } = {}) {
  container.replaceChildren();
  container.classList.add("arvore-abas");
  const caixas = new Map(); // chave -> input
  const grupos = []; // { input, filhos: [input] }
  let desabilitada = false;

  const topo = document.createElement("div");
  topo.className = "arvore-abas-topo";
  const contador = document.createElement("span");
  contador.className = "arvore-abas-contador";
  const acoes = document.createElement("span");
  acoes.className = "arvore-abas-acoes";
  const linkTodas = document.createElement("button");
  linkTodas.type = "button";
  linkTodas.className = "arvore-abas-link";
  linkTodas.textContent = "Liberar todas";
  const linkLimpar = document.createElement("button");
  linkLimpar.type = "button";
  linkLimpar.className = "arvore-abas-link";
  linkLimpar.textContent = "Limpar";
  acoes.append(linkTodas, linkLimpar);
  topo.append(contador, acoes);

  const lista = document.createElement("ul");
  lista.className = "arvore-abas-lista";
  container.append(topo, lista);

  function caixaDeAba(aba) {
    const label = document.createElement("label");
    label.className = "arvore-abas-item";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = aba.chave;
    const icone = document.createElement("span");
    icone.className = "material-symbols-outlined arvore-abas-icone";
    icone.setAttribute("aria-hidden", "true");
    icone.textContent = aba.icone || "";
    const texto = document.createElement("span");
    texto.textContent = aba.rotulo;
    label.append(input, icone, texto);
    caixas.set(aba.chave, input);
    input.addEventListener("change", () => { atualizarGrupos(); notificar(); });
    return { label, input };
  }

  // Itens na ordem do catálogo; cada grupo entra na posição do 1º item dele.
  const grupoPorChave = Object.fromEntries(PERMISSOES_CATALOGO.grupos.map((g) => [g.chave, g]));
  const gruposMontados = new Set();
  PERMISSOES_CATALOGO.abas.forEach((aba) => {
    if (!aba.grupo) {
      const li = document.createElement("li");
      li.className = "arvore-abas-solto";
      li.appendChild(caixaDeAba(aba).label);
      lista.appendChild(li);
      return;
    }
    if (gruposMontados.has(aba.grupo)) return;
    gruposMontados.add(aba.grupo);
    const grupo = grupoPorChave[aba.grupo] || { chave: aba.grupo, rotulo: aba.grupo, icone: "" };
    const li = document.createElement("li");
    li.className = "arvore-abas-grupo";
    const linha = document.createElement("div");
    linha.className = "arvore-abas-grupo-linha";
    const seta = document.createElement("button");
    seta.type = "button";
    seta.className = "arvore-abas-seta";
    seta.setAttribute("aria-expanded", "true");
    seta.setAttribute("aria-label", `Expandir ou recolher ${grupo.rotulo}`);
    seta.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">expand_more</span>';
    const label = document.createElement("label");
    label.className = "arvore-abas-item arvore-abas-item-grupo";
    const inputGrupo = document.createElement("input");
    inputGrupo.type = "checkbox";
    const icone = document.createElement("span");
    icone.className = "material-symbols-outlined arvore-abas-icone";
    icone.setAttribute("aria-hidden", "true");
    icone.textContent = grupo.icone || "";
    const texto = document.createElement("span");
    texto.textContent = grupo.rotulo;
    const contagem = document.createElement("span");
    contagem.className = "arvore-abas-grupo-contagem";
    label.append(inputGrupo, icone, texto, contagem);
    linha.append(seta, label);

    const sub = document.createElement("ul");
    sub.className = "arvore-abas-filhos";
    const filhos = PERMISSOES_CATALOGO.abas.filter((a) => a.grupo === aba.grupo).map((a) => {
      const filho = document.createElement("li");
      const { label: lf, input } = caixaDeAba(a);
      filho.appendChild(lf);
      sub.appendChild(filho);
      return input;
    });
    seta.addEventListener("click", () => {
      const aberto = seta.getAttribute("aria-expanded") === "true";
      seta.setAttribute("aria-expanded", String(!aberto));
      sub.classList.toggle("hidden", aberto);
    });
    inputGrupo.addEventListener("change", () => {
      filhos.forEach((f) => { f.checked = inputGrupo.checked; });
      atualizarGrupos();
      notificar();
    });
    grupos.push({ input: inputGrupo, filhos, contagem });
    li.append(linha, sub);
    lista.appendChild(li);
  });

  function atualizarGrupos() {
    grupos.forEach(({ input, filhos, contagem }) => {
      const marcados = filhos.filter((f) => f.checked).length;
      input.checked = marcados === filhos.length;
      input.indeterminate = marcados > 0 && marcados < filhos.length;
      contagem.textContent = `${marcados}/${filhos.length}`;
    });
    const total = [...caixas.values()].filter((c) => c.checked).length;
    contador.textContent = `${total} de ${caixas.size} abas liberadas`;
  }

  function ler() {
    return new Set([...caixas].filter(([, c]) => c.checked).map(([chave]) => chave));
  }

  function notificar() {
    if (aoMudar) aoMudar(ler());
  }

  function definir(chaves) {
    caixas.forEach((c, chave) => { c.checked = chaves.has(chave); });
    atualizarGrupos();
  }

  function marcarTodas(valor) {
    if (desabilitada) return;
    caixas.forEach((c) => { c.checked = valor; });
    atualizarGrupos();
    notificar();
  }
  linkTodas.addEventListener("click", () => marcarTodas(true));
  linkLimpar.addEventListener("click", () => marcarTodas(false));

  function desabilitar(valor) {
    desabilitada = !!valor;
    container.classList.toggle("arvore-abas-desabilitada", desabilitada);
    container.querySelectorAll("input").forEach((i) => { i.disabled = desabilitada; });
    linkTodas.disabled = desabilitada;
    linkLimpar.disabled = desabilitada;
  }

  definir(new Set());
  return { definir, ler, desabilitar };
}

// Cache dos templates (GET /api/perfis-acesso) — compartilhado com o modal de
// usuário e a tag da lista de usuários (usuarios.js).
let perfisAcessoCache = null;

async function carregarPerfisAcesso() {
  const data = await parseJsonResponse(await fetch("/api/perfis-acesso"));
  if (!data.ok) throw new Error(data.error || "Falha ao carregar perfis de acesso.");
  perfisAcessoCache = data.templates || [];
  return perfisAcessoCache;
}

function perfilAcessoPorId(id) {
  return (perfisAcessoCache || []).find((t) => t.id === id) || null;
}

function pluralAcesso(n, singular, pluralTexto) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

// --- Configurações → Templates: tela de escolha + uma área por tipo ----------
// /configuracoes/templates = os dois cards; cada card abre a área dele
// (/configuracoes/templates/objetivos | /perfis-acesso). Null = tela de escolha.
const CONFIG_TEMPLATES_SUBABAS = ["objetivos", "perfis-acesso"];
let configTemplatesSubAtual = null;

function mostrarSubTemplates(sub) {
  configTemplatesSubAtual = CONFIG_TEMPLATES_SUBABAS.includes(sub) ? sub : null;
  el("config-templates-inicio").classList.toggle("hidden", configTemplatesSubAtual !== null);
  CONFIG_TEMPLATES_SUBABAS.forEach((s) =>
    el(`config-templates-${s}`).classList.toggle("hidden", s !== configTemplatesSubAtual));
  if (configTemplatesSubAtual === "objetivos") carregarTemplatesObjetivosAdmin();
  if (configTemplatesSubAtual === "perfis-acesso") carregarListaPerfisAcesso();
}

document.querySelectorAll("[data-sub-templates]").forEach((card) => {
  card.addEventListener("click", () =>
    irParaTela("configuracoes", { sub: "templates", sub2: card.dataset.subTemplates }));
});

// --- Perfis de acesso: lista ----------------------------------------------------
const perfisAcessoLista = el("perfis-acesso-lista");
const perfisAcessoMensagem = el("perfis-acesso-mensagem");

function mostrarMensagemPerfisAcesso(texto, erro = false) {
  perfisAcessoMensagem.textContent = texto;
  perfisAcessoMensagem.classList.toggle("hidden", !texto);
  perfisAcessoMensagem.classList.toggle("erro", erro);
}

function chipPerfilAcesso(texto, titulo = "") {
  const chip = document.createElement("span");
  chip.className = "objetivo-template-prazo-chip";
  chip.textContent = texto;
  if (titulo) chip.title = titulo;
  return chip;
}

function renderizarListaPerfisAcesso() {
  perfisAcessoLista.replaceChildren();
  const templates = perfisAcessoCache || [];
  if (!templates.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum perfil de acesso cadastrado. Usuário sem template vê todas as abas.";
    perfisAcessoLista.appendChild(vazio);
    return;
  }
  templates.forEach((t) => {
    const card = document.createElement("article");
    card.className = "objetivo-template-card";
    const cabecalho = document.createElement("div");
    cabecalho.className = "objetivo-template-card-cabecalho";
    const nome = document.createElement("strong");
    nome.textContent = t.nome;
    if (t.area) nome.appendChild(chipPerfilAcesso(t.area, "Área"));
    nome.appendChild(chipPerfilAcesso(pluralAcesso(t.n_abas, "aba", "abas")));
    nome.appendChild(chipPerfilAcesso(pluralAcesso(t.n_usuarios, "usuário", "usuários"),
      (t.usuarios || []).map((u) => u.nome + (u.personalizado ? " (personalizado)" : "")).join(", ")));
    const acoes = document.createElement("div");
    [["Editar", () => abrirModalPerfilAcesso(t)],
     ["Duplicar", () => abrirModalPerfilAcesso(t, { duplicar: true })],
     ["Excluir", () => excluirPerfilAcesso(t)]].forEach(([rotulo, acao]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn-secondary";
      b.textContent = rotulo;
      b.addEventListener("click", acao);
      acoes.appendChild(b);
    });
    cabecalho.append(nome, acoes);
    card.appendChild(cabecalho);
    if (t.descricao) {
      const desc = document.createElement("p");
      desc.className = "placeholder perfil-acesso-card-desc";
      desc.textContent = t.descricao;
      card.appendChild(desc);
    }
    perfisAcessoLista.appendChild(card);
  });
}

async function carregarListaPerfisAcesso() {
  mostrarMensagemPerfisAcesso("");
  if (!perfisAcessoCache) perfisAcessoLista.innerHTML = '<p class="placeholder">Carregando perfis de acesso...</p>';
  try {
    await carregarPerfisAcesso();
    renderizarListaPerfisAcesso();
  } catch (erro) {
    mostrarMensagemPerfisAcesso(String(erro.message || erro), true);
    perfisAcessoLista.replaceChildren();
  }
}

async function excluirPerfilAcesso(t) {
  if (!confirm(`Excluir o perfil de acesso "${t.nome}"?`)) return;
  try {
    const r = await fetch(`/api/perfis-acesso/${t.id}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (r.status === 409) {
      const nomes = (data.usuarios || []).map((u) => u.nome).join(", ");
      return mostrarMensagemPerfisAcesso(`${data.error} Usam este template: ${nomes}.`, true);
    }
    if (!data.ok) return mostrarMensagemPerfisAcesso(data.error || "Falha ao excluir.", true);
    perfisAcessoCache = (perfisAcessoCache || []).filter((x) => x.id !== t.id);
    renderizarListaPerfisAcesso();
    mostrarMensagemPerfisAcesso("Perfil de acesso excluído.");
  } catch (erro) {
    mostrarMensagemPerfisAcesso(String(erro), true);
  }
}

// --- Perfis de acesso: modal criar/editar/duplicar ----------------------------
const overlayPerfilAcesso = el("overlay-perfil-acesso");
const formPerfilAcesso = el("form-perfil-acesso");
const inputPerfilAcessoNome = el("perfil-acesso-nome");
const selectPerfilAcessoArea = el("perfil-acesso-area");
const inputPerfilAcessoDescricao = el("perfil-acesso-descricao");
const perfilAcessoFormMensagem = el("perfil-acesso-form-mensagem");
const arvorePerfilAcesso = criarArvoreAbas(el("perfil-acesso-arvore"));
let perfilAcessoEditando = null; // template em edição (null = criando)

function mostrarErroFormPerfilAcesso(texto) {
  perfilAcessoFormMensagem.textContent = texto;
  perfilAcessoFormMensagem.classList.toggle("hidden", !texto);
}

function preencherAreasPerfilAcesso(valor) {
  const areas = (window.EQUIPE_REGRAS && window.EQUIPE_REGRAS.areas) || [];
  selectPerfilAcessoArea.replaceChildren(new Option("Nenhuma", ""), ...areas.map((a) => new Option(a, a)));
  selectPerfilAcessoArea.value = valor || "";
}

function abrirModalPerfilAcesso(t = null, { duplicar = false } = {}) {
  perfilAcessoEditando = t && !duplicar ? t : null;
  el("perfil-acesso-form-titulo").textContent = perfilAcessoEditando ? "Editar perfil de acesso" : "Criar perfil de acesso";
  inputPerfilAcessoNome.value = t ? (duplicar ? `${t.nome} (cópia)` : t.nome) : "";
  inputPerfilAcessoDescricao.value = t ? t.descricao : "";
  preencherAreasPerfilAcesso(t ? t.area : "");
  arvorePerfilAcesso.definir(t ? abasDePermissoes(t.permissoes) : new Set());
  mostrarErroFormPerfilAcesso("");
  overlayPerfilAcesso.classList.remove("hidden");
  inputPerfilAcessoNome.focus();
}

function fecharModalPerfilAcesso() {
  overlayPerfilAcesso.classList.add("hidden");
  perfilAcessoEditando = null;
}

formPerfilAcesso.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    nome: inputPerfilAcessoNome.value.trim(),
    area: selectPerfilAcessoArea.value || null,
    descricao: inputPerfilAcessoDescricao.value.trim(),
    permissoes: permissoesDeAbas(arvorePerfilAcesso.ler()),
  };
  if (!payload.nome) return mostrarErroFormPerfilAcesso("Informe o nome do template.");
  // Quem é personalizado "baseado em" este template não muda com ele.
  const seguindo = perfilAcessoEditando ? (perfilAcessoEditando.usuarios || []).filter((u) => !u.personalizado).length : 0;
  if (seguindo && !confirm(`Isso muda o acesso de ${pluralAcesso(seguindo, "usuário", "usuários")}. Continuar?`)) return;
  try {
    const url = perfilAcessoEditando ? `/api/perfis-acesso/${perfilAcessoEditando.id}` : "/api/perfis-acesso";
    const r = await fetch(url, {
      method: perfilAcessoEditando ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return mostrarErroFormPerfilAcesso(data.error || "Falha ao salvar.");
    const editou = !!perfilAcessoEditando;
    fecharModalPerfilAcesso();
    await carregarListaPerfisAcesso();
    mostrarMensagemPerfisAcesso(editou ? "Perfil de acesso salvo." : "Perfil de acesso criado.");
  } catch (erro) {
    mostrarErroFormPerfilAcesso(String(erro));
  }
});
el("btn-criar-perfil-acesso").addEventListener("click", () => abrirModalPerfilAcesso());
el("btn-fechar-perfil-acesso").addEventListener("click", fecharModalPerfilAcesso);
el("btn-cancelar-perfil-acesso").addEventListener("click", fecharModalPerfilAcesso);
overlayPerfilAcesso.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharModalPerfilAcesso(); });
