// --- PERFIS DE ACESSO POR ABA (2026-12-09, etapa 1) ---
// Catálogo e regra moram em permissoes.py (backend); aqui só:
// criarArvoreAbas e o cache de templates, usados pelo modal de usuário
// (usuarios.js). Configurações → Templates → Perfis de acesso virou React em
// 2026-12-17 (frontend/src/telas/configuracoes/templates/, com a árvore em
// ArvoreAbas.tsx): esta cópia sai quando o modal de usuário migrar.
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

