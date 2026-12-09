// --- AUTOCOMPLETE DE @MENÇÃO (Feed: composer e comentário) ---
// Ao digitar "@", mostra um dropdown com usuários (reaproveita
// /api/app-usuarios/opcoes, já usado pros selects de responsável). Escolher
// uma opção insere "@Nome Completo " no texto e guarda o id numa Map do
// próprio elemento — no envio, `mentionColetarIds` re-varre o texto final e
// só manda o id de quem o texto ainda menciona de verdade (editar/apagar o
// @nome não deixa notificação fantasma).
let mentionUsuariosCache = null;
async function mentionCarregarUsuarios() {
  if (mentionUsuariosCache) return mentionUsuariosCache;
  try {
    const r = await fetch("/api/app-usuarios/opcoes");
    const data = await parseJsonResponse(r);
    mentionUsuariosCache = data.ok ? (data.usuarios || []) : [];
  } catch (e) {
    mentionUsuariosCache = [];
  }
  return mentionUsuariosCache;
}

const mentionMapaPorCampo = new WeakMap(); // textarea/input -> Map("@Nome Completo " -> usuarioId)

function mentionColetarIds(campo) {
  const mapa = mentionMapaPorCampo.get(campo);
  if (!mapa) return [];
  const texto = campo.value || "";
  const ids = [];
  mapa.forEach((id, chave) => { if (texto.includes(chave)) ids.push(id); });
  return [...new Set(ids)];
}

function attachMentionAutocomplete(campo) {
  mentionMapaPorCampo.set(campo, new Map());
  const wrapper = campo.closest(".mention-campo") || campo.parentElement;
  const dropdown = document.createElement("div");
  dropdown.className = "mention-dropdown hidden";
  wrapper.appendChild(dropdown);

  let ativo = -1;
  let opcoesAtuais = [];

  function fechar() {
    dropdown.classList.add("hidden");
    dropdown.innerHTML = "";
    ativo = -1;
    opcoesAtuais = [];
  }

  function escolher(usuario) {
    const inicioArroba = campo.value.lastIndexOf("@", campo.selectionStart - 1);
    if (inicioArroba === -1) return fechar();
    const nomeInserido = `@${usuario.nome} `;
    campo.value = campo.value.slice(0, inicioArroba) + nomeInserido + campo.value.slice(campo.selectionStart);
    mentionMapaPorCampo.get(campo).set(nomeInserido, usuario.id);
    const posicao = inicioArroba + nomeInserido.length;
    campo.setSelectionRange(posicao, posicao);
    campo.focus();
    fechar();
  }

  async function atualizar() {
    const antesDoCursor = campo.value.slice(0, campo.selectionStart);
    const match = antesDoCursor.match(/@([^\s@]{0,40})$/);
    if (!match) return fechar();
    const termo = match[1].toLowerCase();
    const usuarios = await mentionCarregarUsuarios();
    opcoesAtuais = usuarios.filter((u) => u.nome.toLowerCase().includes(termo)).slice(0, 8);
    if (!opcoesAtuais.length) return fechar();
    ativo = 0;
    dropdown.innerHTML = "";
    opcoesAtuais.forEach((u, i) => {
      const opcao = document.createElement("button");
      opcao.type = "button";
      opcao.className = "mention-opcao" + (i === 0 ? " mention-opcao-ativa" : "");
      opcao.textContent = u.nome;
      opcao.addEventListener("mousedown", (e) => { e.preventDefault(); escolher(u); });
      dropdown.appendChild(opcao);
    });
    dropdown.style.top = `${campo.offsetTop + campo.offsetHeight}px`;
    dropdown.classList.remove("hidden");
  }

  campo.addEventListener("input", atualizar);
  campo.addEventListener("blur", () => setTimeout(fechar, 120));
  campo.addEventListener("keydown", (e) => {
    if (dropdown.classList.contains("hidden") || !opcoesAtuais.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); ativo = (ativo + 1) % opcoesAtuais.length; }
    else if (e.key === "ArrowUp") { e.preventDefault(); ativo = (ativo - 1 + opcoesAtuais.length) % opcoesAtuais.length; }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); escolher(opcoesAtuais[ativo]); return; }
    else if (e.key === "Escape") { fechar(); return; }
    else return;
    dropdown.querySelectorAll(".mention-opcao").forEach((el, i) => el.classList.toggle("mention-opcao-ativa", i === ativo));
  });
}

// Transforma "@Nome" do texto em link pra página do funcionário (/equipe/<id>).
// A menção não é gravada no banco — o texto guarda só "@Nome" exatamente como
// o autocomplete inseriu (nome de /api/app-usuarios/opcoes), então reconhece
// comparando com essa mesma lista, nome mais longo primeiro (pra "@Ana Lima"
// não virar só "@Ana"). Vale também pra posts antigos. Nome que não bate com
// nenhum usuário (renomeado, excluído, digitado à mão) fica como texto comum.
function feedPreencherTextoComMencoes(elemento, texto) {
  elemento.textContent = "";
  texto = String(texto || "");
  const usuarios = (mentionUsuariosCache || []).filter((u) => u.nome && u.id);
  if (!usuarios.length || !texto.includes("@")) {
    elemento.textContent = texto;
    return;
  }
  const idPorNome = new Map();
  usuarios.forEach((u) => { if (!idPorNome.has(u.nome.toLowerCase())) idPorNome.set(u.nome.toLowerCase(), u.id); });
  const escapar = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nomes = [...new Set(usuarios.map((u) => u.nome))].sort((a, b) => b.length - a.length).map(escapar);
  // Só vale com o nome inteiro ("@Anabela" não é "@Ana") e fora de e-mail
  // ("a@Ana.com" não é menção).
  const regex = new RegExp(`(?<![\\p{L}\\p{N}_])@(${nomes.join("|")})(?![\\p{L}\\p{N}_])`, "giu");
  let ultimo = 0;
  for (const m of texto.matchAll(regex)) {
    if (m.index > ultimo) elemento.appendChild(document.createTextNode(texto.slice(ultimo, m.index)));
    const usuarioId = idPorNome.get(m[1].toLowerCase());
    const link = document.createElement("a");
    link.className = "feed-mencao";
    link.href = `/equipe/${encodeURIComponent(usuarioId)}`;
    link.textContent = m[0];
    link.title = `Ver página de ${m[1]}`;
    link.addEventListener("click", (ev) => {
      // Ctrl/⌘+clique continua abrindo em outra aba (href de verdade).
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
      ev.preventDefault();
      irParaPerfilEquipe(usuarioId);
    });
    elemento.appendChild(link);
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) elemento.appendChild(document.createTextNode(texto.slice(ultimo)));
}

// --- FEED (publicações da equipe, estilo comunidade) ---
// Tudo é montado com createElement/textContent (nunca innerHTML com texto de
// usuário). Sem atualização automática: cada leitura do feed custa leituras no
// Firestore, então a lista só é recarregada ao abrir a tela ou no botão
// "Atualizar".
// Espelham FEED_TEXTO_MAX e FEED_PAGINA do app.py.
const FEED_TEXTO_MAX_CLIENTE = 2000;
const FEED_PAGINA_CLIENTE = 20;
const feedComposer = el("feed-composer");
const feedTexto = el("feed-texto");
const feedImagemInput = el("feed-imagem-input");
const feedImagensPreview = el("feed-imagens-preview");
// Espelham FEED_IMAGENS_MAX / FEED_IMAGEM_MAX_CHARS do app.py.
const FEED_IMAGENS_MAX_CLIENTE = 4;
const FEED_IMAGEM_MAX_CHARS_CLIENTE = 1_500_000;
const FEED_IMAGEM_LADO_MAX = 1600;
// Data URLs (já redimensionadas) escolhidas no composer, ainda não publicadas.
let feedImagensPendentes = [];
const feedPublicar = el("feed-publicar");
const feedErro = el("feed-erro");
const feedLista = el("feed-lista");
const feedMais = el("feed-mais");
let feedCursor = null;
let feedCarregando = false;
const feedComentariosAbertos = new Set();
attachMentionAutocomplete(feedTexto);

// Publicação a destacar depois do próximo carregamento do Feed (ver
// feedIrParaPost, chamado ao clicar numa notificação de post/comentário/
// curtida/menção) — setado antes de `irParaTela("feed")`, consumido no fim
// de `carregarFeed` (que é sempre chamado de novo ao entrar na tela,
// mesmo se já era a tela atual, então funciona clicando em notificações
// seguidas sem sair do Feed).
let feedPostParaFocar = null;

function feedMostrarErro(msg) {
  feedErro.textContent = msg || "";
  feedErro.classList.toggle("hidden", !msg);
}

async function feedRequisicao(url, opcoes) {
  const r = await fetch(url, opcoes);
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Erro ao comunicar com o servidor.");
  return data;
}

function feedJsonHeaders() {
  return { "Content-Type": "application/json" };
}

function feedFormatarData(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function feedIniciais(nome) {
  const partes = String(nome || "?").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

// Cor fixa por pessoa (hash do nome), estilo Slack/Facebook.
const FEED_CORES_AVATAR = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#0891b2", "#4f46e5", "#b45309", "#0d9488", "#be123c"];
function feedCorAvatar(nome) {
  let h = 0;
  for (const ch of String(nome || "?")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FEED_CORES_AVATAR[h % FEED_CORES_AVATAR.length];
}

// Ids de quem tem foto de perfil (vem de /api/equipe, campo tem_foto) —
// carregado uma vez por abertura do Feed, pra só pedir a imagem de quem tem
// (sem 404 pra quem não tem).
let feedUsuariosComFoto = new Set();

async function feedCarregarFotos() {
  try {
    const data = await parseJsonResponse(await fetch("/api/equipe"));
    if (data && data.ok) feedUsuariosComFoto = new Set((data.usuarios || []).filter((u) => u.tem_foto).map((u) => u.id));
  } catch (e) { /* sem foto: ficam as iniciais */ }
}

// Iniciais coloridas por padrão; se a pessoa tem foto, a foto cobre as
// iniciais (que voltam sozinhas se a imagem falhar).
function feedCriarAvatar(nome, classeExtra, usuarioId) {
  const avatar = document.createElement("div");
  avatar.className = "feed-avatar" + (classeExtra ? " " + classeExtra : "");
  avatar.textContent = feedIniciais(nome);
  avatar.style.background = feedCorAvatar(nome);
  if (usuarioId && feedUsuariosComFoto.has(usuarioId)) {
    const img = document.createElement("img");
    img.className = "feed-avatar-foto";
    img.src = `/api/equipe/${encodeURIComponent(usuarioId)}/foto`;
    img.alt = nome || "";
    img.loading = "lazy";
    img.addEventListener("error", () => img.remove());
    avatar.appendChild(img);
  }
  return avatar;
}

// "agora", "há 5 min", "há 3 h", "ontem às 14:20", "12/11 às 09:00".
function feedTempoRelativo(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const seg = Math.round((Date.now() - d.getTime()) / 1000);
  if (seg < 60) return "agora";
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dia = feedChaveDia(iso);
  if (dia === feedChaveDia(new Date().toISOString())) return seg < 6 * 3600 ? `há ${Math.floor(seg / 3600)} h` : `hoje às ${hora}`;
  const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  if (dia === feedChaveDia(ontem.toISOString())) return `ontem às ${hora}`;
  const opts = { day: "2-digit", month: "2-digit" };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return `${d.toLocaleDateString("pt-BR", opts)} às ${hora}`;
}

function feedChaveDia(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function feedRotuloDia(iso) {
  const chave = feedChaveDia(iso);
  if (chave === feedChaveDia(new Date().toISOString())) return "Hoje";
  const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  if (chave === feedChaveDia(ontem.toISOString())) return "Ontem";
  const r = new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return r.charAt(0).toUpperCase() + r.slice(1);
}

// Separadores "Hoje / Ontem / data" entre os posts, refeitos a cada mudança
// da lista (carga, publicação, exclusão).
function feedAtualizarSeparadores() {
  feedLista.querySelectorAll(".feed-dia").forEach((s) => s.remove());
  let ultimo = null;
  feedLista.querySelectorAll(".feed-post").forEach((card) => {
    const iso = card.dataset.criadoEm;
    if (!iso) return;
    const chave = feedChaveDia(iso);
    if (chave === ultimo) return;
    ultimo = chave;
    const sep = document.createElement("div");
    sep.className = "feed-dia";
    const rot = document.createElement("span");
    rot.textContent = feedRotuloDia(iso);
    sep.appendChild(rot);
    card.before(sep);
  });
}

function feedPostsNaTela() {
  return feedLista.querySelectorAll(".feed-post").length;
}

function feedMostrarVazio() {
  if (feedLista.querySelector(".feed-post")) return;
  const vazio = document.createElement("p");
  vazio.className = "feed-vazio placeholder";
  vazio.textContent = "Nenhuma publicação ainda. Seja o primeiro a escrever.";
  feedLista.appendChild(vazio);
}

function feedCriarCard(post) {
  const card = document.createElement("article");
  card.className = "feed-post";
  card.dataset.id = post.id;
  if (post.criado_em) card.dataset.criadoEm = post.criado_em;

  const ehSasha = post.tipo === "aniversario";
  if (ehSasha) card.classList.add("feed-post-aniversario");

  const cabecalho = document.createElement("header");
  cabecalho.className = "feed-post-cabecalho";
  let avatar;
  if (ehSasha) {
    avatar = document.createElement("div");
    avatar.className = "feed-avatar feed-avatar-grande feed-avatar-robo";
    avatar.textContent = "🤖";
  } else {
    avatar = feedCriarAvatar(post.autor_nome, "feed-avatar-grande", post.autor_id);
    if (post.autor_id) avatar.dataset.presencaId = post.autor_id;
  }
  const meta = document.createElement("div");
  meta.className = "feed-post-meta";
  const autor = document.createElement("strong");
  autor.textContent = post.autor_nome || "Usuário";
  if (!ehSasha && post.autor_id) {
    autor.classList.add("equipe-link");
    autor.title = "Ver página de " + (post.autor_nome || "Usuário");
    autor.addEventListener("click", () => irParaPerfilEquipe(post.autor_id));
  }
  const detalhe = document.createElement("span");
  detalhe.textContent = feedTempoRelativo(post.criado_em);
  detalhe.title = feedFormatarData(post.criado_em);
  meta.append(autor, detalhe);
  cabecalho.append(avatar, meta);
  if (post.pode_excluir) {
    const excluir = document.createElement("button");
    excluir.type = "button";
    excluir.className = "feed-acao-excluir";
    excluir.title = "Excluir publicação";
    excluir.textContent = "×";
    excluir.addEventListener("click", () => feedExcluirPost(post.id, card));
    cabecalho.appendChild(excluir);
  }

  const texto = document.createElement("p");
  texto.className = "feed-post-texto";
  feedPreencherTextoComMencoes(texto, post.texto);
  if (!post.texto) texto.classList.add("hidden");

  const galeria = document.createElement("div");
  const idsImagens = post.imagens || [];
  galeria.className = `feed-post-imagens feed-post-imagens-${Math.min(idsImagens.length, 4)}`;
  if (!idsImagens.length) galeria.classList.add("hidden");
  idsImagens.forEach((imagemId) => {
    const link = document.createElement("a");
    link.href = `/api/feed/imagem/${encodeURIComponent(imagemId)}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.title = "Abrir imagem em tamanho real";
    const img = document.createElement("img");
    img.src = link.href;
    img.alt = "Imagem da publicação";
    img.loading = "lazy";
    link.appendChild(img);
    galeria.appendChild(link);
  });

  // Linha de contadores (estilo Facebook): só aparece quando há algo.
  const resumo = document.createElement("div");
  resumo.className = "feed-post-resumo";
  const resumoCurtidas = document.createElement("span");
  resumoCurtidas.className = "feed-resumo-curtidas";
  const resumoComentarios = document.createElement("button");
  resumoComentarios.type = "button";
  resumoComentarios.className = "feed-resumo-comentarios";
  resumo.append(resumoCurtidas, resumoComentarios);

  const acoes = document.createElement("footer");
  acoes.className = "feed-post-acoes";
  const btnCurtir = document.createElement("button");
  btnCurtir.type = "button";
  btnCurtir.className = "feed-acao";
  const btnComentar = document.createElement("button");
  btnComentar.type = "button";
  btnComentar.className = "feed-acao feed-acao-comentar";
  btnComentar.innerHTML = '<span class="material-symbols-outlined">chat_bubble</span> Comentar';
  acoes.append(btnCurtir, btnComentar);

  const areaComentarios = document.createElement("div");
  areaComentarios.className = "feed-comentarios hidden";

  function pintarAcoes() {
    const curtido = !!post.curtido_por_mim;
    btnCurtir.classList.toggle("ativo", curtido);
    btnCurtir.innerHTML = `<span class="material-symbols-outlined${curtido ? " preenchido" : ""}">favorite</span> ${curtido ? "Curtido" : "Curtir"}`;
    const nCurt = post.curtidas_total || 0;
    const nCom = post.comentarios_total || 0;
    resumoCurtidas.innerHTML = nCurt ? `<span class="feed-resumo-coracao">♥</span> ${nCurt}` : "";
    resumoComentarios.textContent = nCom ? `${nCom} comentário${nCom > 1 ? "s" : ""}` : "";
    resumo.classList.toggle("hidden", !nCurt && !nCom);
  }
  pintarAcoes();

  btnCurtir.addEventListener("click", async () => {
    try {
      const data = await feedRequisicao(`/api/feed/${encodeURIComponent(post.id)}/curtir`, { method: "POST" });
      post.curtido_por_mim = data.curtido_por_mim;
      post.curtidas_total = data.curtidas_total;
      pintarAcoes();
    } catch (e) {
      feedMostrarErro(e.message);
    }
  });
  btnComentar.addEventListener("click", () => {
    feedAlternarComentarios(post, areaComentarios, pintarAcoes);
    areaComentarios.querySelector(".feed-comentario-input")?.focus();
  });
  resumoComentarios.addEventListener("click", () => feedAlternarComentarios(post, areaComentarios, pintarAcoes));

  card.append(cabecalho, texto, galeria, resumo, acoes, areaComentarios);
  if (feedComentariosAbertos.has(post.id)) feedAbrirComentarios(post, areaComentarios, pintarAcoes);
  return card;
}

async function feedExcluirPost(postId, card) {
  if (!confirm("Excluir esta publicação e todos os comentários dela?")) return;
  try {
    await feedRequisicao(`/api/feed/${encodeURIComponent(postId)}`, { method: "DELETE" });
    feedComentariosAbertos.delete(postId);
    card.remove();
    feedAtualizarSeparadores();
    feedMostrarVazio();
  } catch (e) {
    feedMostrarErro(e.message);
  }
}

function feedAlternarComentarios(post, area, pintarAcoes) {
  if (area.classList.contains("hidden")) {
    feedAbrirComentarios(post, area, pintarAcoes);
  } else {
    area.classList.add("hidden");
    feedComentariosAbertos.delete(post.id);
  }
}

function feedAbrirComentarios(post, area, pintarAcoes) {
  feedComentariosAbertos.add(post.id);
  area.classList.remove("hidden");
  if (!area.dataset.montado) {
    area.dataset.montado = "1";
    const lista = document.createElement("div");
    lista.className = "feed-comentarios-lista";
    const form = document.createElement("form");
    form.className = "feed-comentario-form";
    const campoWrapper = document.createElement("div");
    campoWrapper.className = "mention-campo feed-comentario-campo";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = FEED_TEXTO_MAX_CLIENTE;
    input.placeholder = "Escreva um comentário… (use @ pra marcar alguém)";
    input.className = "feed-comentario-input";
    campoWrapper.appendChild(input);
    const enviar = document.createElement("button");
    enviar.type = "submit";
    enviar.className = "feed-comentario-enviar";
    enviar.title = "Enviar comentário";
    enviar.innerHTML = '<span class="material-symbols-outlined">send</span>';
    form.append(feedCriarAvatar(document.body.dataset.usuarioResponsavel || "Eu", "feed-avatar-pequeno", USUARIO_ID_ATUAL), campoWrapper, enviar);
    area.append(lista, form);
    attachMentionAutocomplete(input);

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const texto = input.value.trim();
      if (!texto) return;
      enviar.disabled = true;
      try {
        await feedRequisicao(`/api/feed/${encodeURIComponent(post.id)}/comentarios`, {
          method: "POST", headers: feedJsonHeaders(),
          body: JSON.stringify({ texto, mencionados: mentionColetarIds(input) }),
        });
        input.value = "";
        post.comentarios_total += 1;
        pintarAcoes();
        await feedCarregarComentarios(post, area, pintarAcoes);
      } catch (e) {
        feedMostrarErro(e.message);
      } finally {
        enviar.disabled = false;
      }
    });
  }
  feedCarregarComentarios(post, area, pintarAcoes);
}

async function feedCarregarComentarios(post, area, pintarAcoes) {
  const lista = area.querySelector(".feed-comentarios-lista");
  try {
    await mentionCarregarUsuarios();
    const data = await feedRequisicao(`/api/feed/${encodeURIComponent(post.id)}/comentarios`);
    lista.innerHTML = "";
    if (!data.comentarios.length) {
      const vazio = document.createElement("p");
      vazio.className = "feed-comentarios-vazio";
      vazio.textContent = "Sem comentários ainda.";
      lista.appendChild(vazio);
    }
    data.comentarios.forEach((c) => {
      const linha = document.createElement("div");
      linha.className = "feed-comentario";
      const corpo = document.createElement("div");
      corpo.className = "feed-comentario-corpo";
      const balao = document.createElement("div");
      balao.className = "feed-comentario-balao";
      const rodape = document.createElement("div");
      rodape.className = "feed-comentario-rodape";
      const autor = document.createElement("strong");
      autor.textContent = c.autor_nome || "Usuário";
      if (c.autor_id) {
        autor.classList.add("equipe-link");
        autor.title = `Ver página de ${c.autor_nome || "Usuário"}`;
        autor.addEventListener("click", () => irParaPerfilEquipe(c.autor_id));
      }
      const texto = document.createElement("span");
      texto.className = "feed-comentario-texto";
      feedPreencherTextoComMencoes(texto, c.texto);
      const quando = document.createElement("small");
      quando.textContent = feedTempoRelativo(c.criado_em);
      quando.title = feedFormatarData(c.criado_em);
      balao.append(autor, texto);
      rodape.appendChild(quando);
      corpo.append(balao, rodape);
      const avatarComentario = feedCriarAvatar(c.autor_nome, "feed-avatar-pequeno", c.autor_id);
      if (c.autor_id) avatarComentario.dataset.presencaId = c.autor_id;
      linha.append(avatarComentario, corpo);
      if (c.pode_excluir) {
        const excluir = document.createElement("button");
        excluir.type = "button";
        excluir.className = "feed-comentario-excluir";
        excluir.title = "Excluir comentário";
        excluir.textContent = "Excluir";
        excluir.addEventListener("click", async () => {
          if (!confirm("Excluir este comentário?")) return;
          try {
            await feedRequisicao(`/api/feed/comentarios/${encodeURIComponent(c.id)}`, { method: "DELETE" });
            post.comentarios_total = Math.max(0, post.comentarios_total - 1);
            pintarAcoes();
            feedCarregarComentarios(post, area, pintarAcoes);
          } catch (e) {
            feedMostrarErro(e.message);
          }
        });
        rodape.appendChild(excluir);
      }
      lista.appendChild(linha);
    });
    presencaPintar();
  } catch (e) {
    feedMostrarErro(e.message);
  }
}

// `reiniciar` refaz a lista do começo com a mesma quantidade já exibida, pra
// atualização automática não jogar fora as páginas que a pessoa já carregou.
async function feedCarregar({ reiniciar = false } = {}) {
  if (feedCarregando) return;
  feedCarregando = true;
  feedMais.disabled = true;
  const params = new URLSearchParams();
  if (reiniciar) {
    params.set("limite", String(Math.max(FEED_PAGINA_CLIENTE, feedPostsNaTela())));
  } else if (feedCursor) {
    params.set("antes_de", feedCursor);
  }
  try {
    const data = await feedRequisicao(`/api/feed?${params.toString()}`);
    if (reiniciar) feedLista.innerHTML = "";
    const vazioAntes = feedLista.querySelector(".feed-vazio");
    if (vazioAntes) vazioAntes.remove();
    data.posts.forEach((post) => feedLista.appendChild(feedCriarCard(post)));
    if (data.posts.length) feedCursor = data.posts[data.posts.length - 1].criado_em;
    feedMais.classList.toggle("hidden", data.posts.length < Number(params.get("limite") || FEED_PAGINA_CLIENTE));
    feedAtualizarSeparadores();
    presencaPintar();
    feedMostrarVazio();
    feedMostrarErro("");
  } catch (e) {
    feedMostrarErro(e.message);
  } finally {
    feedCarregando = false;
    feedMais.disabled = false;
  }
}

// Lê o arquivo e devolve uma data URL pronta pra enviar: JPG/PNG/WEBP são
// redimensionados (lado maior até FEED_IMAGEM_LADO_MAX) e regravados em JPEG
// (PNG com transparência fica PNG); GIF vai como está pra não perder animação.
function feedLerArquivoComoDataUrl(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    leitor.onload = () => resolve(String(leitor.result || ""));
    leitor.readAsDataURL(arquivo);
  });
}

async function feedPrepararImagem(arquivo) {
  const original = await feedLerArquivoComoDataUrl(arquivo);
  if (arquivo.type === "image/gif") return original;
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Arquivo de imagem inválido."));
    i.src = original;
  });
  const escala = Math.min(1, FEED_IMAGEM_LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * escala);
  canvas.height = Math.round(img.naturalHeight * escala);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  if (arquivo.type === "image/png") {
    const png = canvas.toDataURL("image/png");
    if (png.length <= FEED_IMAGEM_MAX_CHARS_CLIENTE) return png;
  }
  // Fundo branco só pro JPEG (PNG transparente que não coube vira JPEG).
  const ctx = canvas.getContext("2d");
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function feedRenderizarPreviewImagens() {
  feedImagensPreview.innerHTML = "";
  feedImagensPreview.classList.toggle("hidden", !feedImagensPendentes.length);
  feedImagensPendentes.forEach((dataUrl, indice) => {
    const item = document.createElement("div");
    item.className = "feed-imagem-preview-item";
    const img = document.createElement("img");
    img.src = dataUrl;
    img.alt = "Imagem anexada";
    const remover = document.createElement("button");
    remover.type = "button";
    remover.className = "feed-imagem-preview-remover";
    remover.title = "Remover imagem";
    remover.textContent = "×";
    remover.addEventListener("click", () => {
      feedImagensPendentes.splice(indice, 1);
      feedRenderizarPreviewImagens();
    });
    item.append(img, remover);
    feedImagensPreview.appendChild(item);
  });
}

async function feedAdicionarArquivos(arquivos) {
  const imagens = Array.from(arquivos || []).filter((a) => a.type.startsWith("image/"));
  if (!imagens.length) return;
  const vagas = FEED_IMAGENS_MAX_CLIENTE - feedImagensPendentes.length;
  if (vagas <= 0) {
    feedMostrarErro(`No máximo ${FEED_IMAGENS_MAX_CLIENTE} imagens por publicação.`);
    return;
  }
  feedMostrarErro(imagens.length > vagas ? `No máximo ${FEED_IMAGENS_MAX_CLIENTE} imagens por publicação — as excedentes foram ignoradas.` : "");
  for (const arquivo of imagens.slice(0, vagas)) {
    try {
      const dataUrl = await feedPrepararImagem(arquivo);
      if (dataUrl.length > FEED_IMAGEM_MAX_CHARS_CLIENTE) {
        feedMostrarErro(`"${arquivo.name}" é muito grande — tente uma imagem menor.`);
        continue;
      }
      feedImagensPendentes.push(dataUrl);
    } catch (e) {
      feedMostrarErro(e.message);
    }
  }
  feedRenderizarPreviewImagens();
}

el("feed-btn-imagem").addEventListener("click", () => feedImagemInput.click());
feedImagemInput.addEventListener("change", async () => {
  await feedAdicionarArquivos(feedImagemInput.files);
  feedImagemInput.value = "";
});
// Colar imagem (Ctrl+V de um print) direto no campo de texto.
feedTexto.addEventListener("paste", (ev) => {
  const arquivos = Array.from(ev.clipboardData?.files || []);
  if (!arquivos.some((a) => a.type.startsWith("image/"))) return;
  ev.preventDefault();
  feedAdicionarArquivos(arquivos);
});

async function carregarFeed() {
  const podePublicar = document.body.dataset.usuarioPerfil !== "visualizacao";
  feedComposer.classList.toggle("hidden", !podePublicar);
  const avatarComposer = el("feed-composer-avatar");
  const meuNome = document.body.dataset.usuarioResponsavel || "Eu";
  avatarComposer.replaceChildren(...feedCriarAvatar(meuNome, "", USUARIO_ID_ATUAL).childNodes);
  avatarComposer.style.background = feedCorAvatar(meuNome);
  feedCursor = null;
  // Lista de usuários antes de desenhar os posts, pra os @nomes já nascerem
  // como link (ver feedPreencherTextoComMencoes).
  await Promise.all([mentionCarregarUsuarios(), feedCarregarFotos()]);
  await feedCarregar({ reiniciar: true });
  if (feedPostParaFocar) {
    const alvo = feedPostParaFocar;
    feedPostParaFocar = null;
    await feedFocarPost(alvo.postId, alvo.abrirComentarios);
  }
}

// Chamado ao clicar numa notificação de publicação (ver notifClicarItem).
function feedIrParaPost(postId, abrirComentarios) {
  feedPostParaFocar = { postId, abrirComentarios };
  irParaTela("feed");
}

async function feedFocarPost(postId, abrirComentarios) {
  let card = feedLista.querySelector(`.feed-post[data-id="${postId}"]`);
  if (!card) {
    // Não está entre os últimos carregados — busca só essa publicação e
    // encaixa no topo da lista (ver GET /api/feed/<id>, feed_sql.buscar_post_completo).
    try {
      const data = await feedRequisicao(`/api/feed/${encodeURIComponent(postId)}`);
      card = feedCriarCard(data.post);
      const vazio = feedLista.querySelector(".feed-vazio");
      if (vazio) vazio.remove();
      feedLista.prepend(card);
      feedAtualizarSeparadores();
    } catch (e) {
      feedMostrarErro("Não foi possível abrir essa publicação — pode ter sido removida.");
      return;
    }
  }
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.add("feed-post-destacado");
  setTimeout(() => card.classList.remove("feed-post-destacado"), 2200);
  const areaComentarios = card.querySelector(".feed-comentarios");
  if (abrirComentarios && areaComentarios && areaComentarios.classList.contains("hidden")) {
    card.querySelector(".feed-acao-comentar")?.click();
  }
}

feedComposer.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const texto = feedTexto.value.trim();
  if (!texto && !feedImagensPendentes.length) {
    feedMostrarErro("Escreva algo ou anexe uma imagem antes de publicar.");
    return;
  }
  feedPublicar.disabled = true;
  try {
    const data = await feedRequisicao("/api/feed", {
      method: "POST", headers: feedJsonHeaders(),
      body: JSON.stringify({ texto, imagens: feedImagensPendentes, mencionados: mentionColetarIds(feedTexto) }),
    });
    feedTexto.value = "";
    feedImagensPendentes = [];
    feedRenderizarPreviewImagens();
    feedMostrarErro("");
    const vazio = feedLista.querySelector(".feed-vazio");
    if (vazio) vazio.remove();
    feedLista.prepend(feedCriarCard(data.post));
    feedAtualizarSeparadores();
  } catch (e) {
    feedMostrarErro(e.message);
  } finally {
    feedPublicar.disabled = false;
  }
});
feedTexto.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    feedComposer.requestSubmit();
  }
});
feedMais.addEventListener("click", () => feedCarregar());
el("feed-atualizar").addEventListener("click", () => {
  feedCursor = null;
  feedCarregar({ reiniciar: true });
});

NAV_BOTOES.feed?.addEventListener("click", () => irParaTela("feed"));

// --- EQUIPE (lista de funcionários + página de cada um) ---
// "/equipe" = grade com todo mundo; "/equipe/<usuario_id>" = página da
// pessoa: contato, aniversário, carteira de clientes e tarefas que um passou
// pro outro (só entre quem está vendo e ela — ver GET /api/equipe/<id>).
const MESES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro"];
let equipeUsuarios = [];
let equipePerfilAtual = null;

function irParaPerfilEquipe(usuarioId) {
  if (usuarioId) irParaTela("equipe", { usuarioId });
}

function equipeFormatarAniversario(mmdd) {
  const [mes, dia] = String(mmdd || "").split("-").map(Number);
  if (!mes || !dia || !MESES_PT[mes - 1]) return "";
  return `${dia} de ${MESES_PT[mes - 1]}`;
}

function equipeLinkWhatsapp(telefone) {
  let digitos = String(telefone || "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.length <= 11) digitos = `55${digitos}`;
  return `https://wa.me/${digitos}`;
}

function equipeMontarAvatar(alvo, usuario) {
  alvo.innerHTML = "";
  if (usuario.tem_foto) {
    const img = document.createElement("img");
    img.src = `/api/equipe/${encodeURIComponent(usuario.id)}/foto`;
    img.alt = usuario.nome || "";
    img.loading = "lazy";
    alvo.appendChild(img);
  } else {
    alvo.textContent = feedIniciais(usuario.nome);
  }
}

async function carregarEquipe(usuarioId) {
  const naLista = !usuarioId;
  el("equipe-lista-view").classList.toggle("hidden", !naLista);
  el("equipe-perfil-view").classList.toggle("hidden", naLista);
  if (naLista) {
    topbarTitulo.textContent = "Equipe";
    await carregarListaEquipe();
  } else {
    await carregarPerfilEquipe(usuarioId);
  }
}

async function carregarListaEquipe() {
  const erro = el("equipe-erro");
  erro.classList.add("hidden");
  try {
    const data = await parseJsonResponse(await fetch("/api/equipe"));
    if (!data.ok) throw new Error(data.error || "Falha ao carregar a equipe.");
    equipeUsuarios = data.usuarios || [];
    renderizarGradeEquipe();
  } catch (e) {
    erro.textContent = e.message;
    erro.classList.remove("hidden");
  }
}

// "Analista · CS - Implantação" — cargo e área juntos, o que tiver.
function equipeRotuloCargoArea(u) {
  return [u.cargo, rotuloAreaUsuario(u)].filter(Boolean).join(" · ") || "Sem área definida";
}

function renderizarGradeEquipe() {
  const grid = el("equipe-grid");
  const termo = el("equipe-busca").value.trim().toLowerCase();
  const filtrados = equipeUsuarios.filter((u) => u.ativo !== false).filter((u) =>
    !termo || `${u.nome} ${u.area} ${u.cargo || ""}`.toLowerCase().includes(termo));
  grid.innerHTML = "";
  if (!filtrados.length) {
    grid.innerHTML = '<p class="placeholder">Ninguém encontrado.</p>';
    return;
  }
  // Divisão por setor (2026-12-01): uma seção por área, sem subárea.
  const ordemSetor = ["CS", "Comercial", "Suporte", "Treinamento", "Financeiro"];
  const setorDe = (u) => u.area || "Sem setor";
  const grupos = new Map();
  filtrados.forEach((u) => {
    const k = setorDe(u);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(u);
  });
  const posicao = (k) => (ordemSetor.includes(k) ? ordemSetor.indexOf(k) : (k === "Sem setor" ? 999 : 500));
  [...grupos.keys()].sort((a, b) => posicao(a) - posicao(b) || a.localeCompare(b, "pt-BR")).forEach((setor) => {
    const secao = document.createElement("section");
    secao.className = "equipe-setor";
    const titulo = document.createElement("h3");
    titulo.className = "equipe-setor-titulo";
    titulo.innerHTML = `<span></span><small>${grupos.get(setor).length}</small>`;
    titulo.firstChild.textContent = setor;
    const gradeSetor = document.createElement("div");
    gradeSetor.className = "equipe-grid";
    secao.append(titulo, gradeSetor);
    grid.appendChild(secao);
    grupos.get(setor)
      .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"))
      .forEach((u) => gradeSetor.appendChild(equipeMontarCard(u)));
  });
  presencaPintar();
}

function equipeMontarCard(u) {
  {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "equipe-card";
    const avatar = document.createElement("div");
    avatar.className = "equipe-avatar";
    avatar.dataset.presencaId = u.id;
    equipeMontarAvatar(avatar, u);
    const info = document.createElement("div");
    info.className = "equipe-card-info";
    const nome = document.createElement("strong");
    nome.textContent = u.nome || "Usuário";
    const area = document.createElement("span");
    area.textContent = equipeRotuloCargoArea(u);
    info.append(nome, area);
    card.append(avatar, info);
    card.addEventListener("click", () => irParaPerfilEquipe(u.id));
    return card;
  }
}

function equipeLinhaContato(icone, rotulo, valor, href, extra) {
  const linha = document.createElement("div");
  linha.className = "equipe-contato";
  const ic = document.createElement("span");
  ic.className = "material-symbols-outlined";
  ic.textContent = icone;
  const corpo = document.createElement("div");
  const r = document.createElement("small");
  r.textContent = rotulo;
  corpo.appendChild(r);
  if (valor && href) {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = valor;
    corpo.appendChild(a);
  } else {
    const v = document.createElement("span");
    v.textContent = valor || "Não informado";
    if (!valor) v.className = "equipe-contato-vazio";
    corpo.appendChild(v);
  }
  if (extra) corpo.appendChild(extra);
  linha.append(ic, corpo);
  return linha;
}

async function carregarPerfilEquipe(usuarioId) {
  const nomeEl = el("equipe-perfil-nome");
  nomeEl.textContent = "Carregando...";
  el("equipe-perfil-area").textContent = "";
  el("equipe-perfil-contatos").innerHTML = "";
  el("equipe-perfil-clientes").innerHTML = "";
  el("equipe-tarefas-passei").innerHTML = "";
  el("equipe-tarefas-recebi").innerHTML = "";
  el("equipe-perfil-avatar").innerHTML = "";
  try {
    const data = await parseJsonResponse(await fetch(`/api/equipe/${encodeURIComponent(usuarioId)}`));
    if (!data.ok) throw new Error(data.error || "Funcionário não encontrado.");
    equipePerfilAtual = data;
    renderizarPerfilEquipe();
  } catch (e) {
    nomeEl.textContent = e.message;
  }
}

function renderizarPerfilEquipe() {
  const { perfil, clientes, tarefas, eu_mesmo: euMesmo } = equipePerfilAtual;
  topbarTitulo.textContent = perfil.nome || "Equipe";
  el("equipe-perfil-nome").textContent = perfil.nome || perfil.usuario || "Usuário";
  el("equipe-perfil-area").textContent = equipeRotuloCargoArea(perfil);
  equipeMontarAvatar(el("equipe-perfil-avatar"), perfil);
  const primeiroNome = (perfil.nome || "").split(" ")[0] || "essa pessoa";
  document.querySelectorAll(".equipe-perfil-primeiro-nome").forEach((s) => { s.textContent = primeiroNome; });

  const contatos = el("equipe-perfil-contatos");
  contatos.innerHTML = "";
  let extraTelefone = null;
  if (perfil.telefone) {
    extraTelefone = document.createElement("a");
    extraTelefone.href = equipeLinkWhatsapp(perfil.telefone);
    extraTelefone.target = "_blank";
    extraTelefone.rel = "noopener";
    extraTelefone.className = "equipe-contato-whatsapp";
    extraTelefone.textContent = "Abrir no WhatsApp";
  }
  contatos.append(
    equipeLinhaContato("cake", "Aniversário", equipeFormatarAniversario(perfil.aniversario)),
    equipeLinhaContato("call", "Celular", perfil.telefone,
      perfil.telefone ? `tel:${perfil.telefone.replace(/[^\d+]/g, "")}` : "", extraTelefone),
    equipeLinhaContato("mail", "E-mail", perfil.email, perfil.email ? `mailto:${perfil.email}` : ""),
  );

  const listaClientes = el("equipe-perfil-clientes");
  listaClientes.innerHTML = "";
  el("equipe-perfil-clientes-contagem").textContent = String(clientes.length);
  if (!clientes.length) listaClientes.innerHTML = '<p class="placeholder">Nenhum cliente na carteira.</p>';
  clientes.forEach((c) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "equipe-cliente";
    const nome = document.createElement("strong");
    nome.textContent = c.cliente || c.idcentral;
    const sub = document.createElement("span");
    const papeis = (c.papeis || []).map((p) => ({ comercial: "Comercial", implantador: "Implantador" })[p] || "CS");
    sub.textContent = [
      CRM_ESTAGIO_LABELS[c.estagio] || c.estagio,
      [c.cidade, c.estado].filter(Boolean).join("/"),
      papeis.join(" + "),
    ].filter(Boolean).join(" · ");
    item.append(nome, sub);
    item.addEventListener("click", () => irParaFicha(c.idcentral));
    listaClientes.appendChild(item);
  });

  // Na própria página não há "tarefas entre vocês" — as suas ficam em Minha Conta.
  el("equipe-perfil-bloco-tarefas").classList.toggle("hidden", euMesmo);
  if (euMesmo) return;
  const mostrarConcluidas = el("equipe-mostrar-concluidas").checked;
  const visiveis = tarefas
    .filter((t) => mostrarConcluidas || !t.concluida)
    .sort((a, b) => Number(a.concluida) - Number(b.concluida)
      || String(a.data_limite).localeCompare(String(b.data_limite)));
  const passei = visiveis.filter((t) => t.criado_por === USUARIO_ID_ATUAL);
  const recebi = visiveis.filter((t) => t.responsavel_id === USUARIO_ID_ATUAL);
  const recarregar = () => carregarPerfilEquipe(perfil.id);
  const opcoesLista = {
    mostrarCliente: true, compacta: true, aoMudar: recarregar,
    aoClicar: (t) => abrirDetalhesTarefa(t, recarregar),
  };
  el("equipe-tarefas-passei-contagem").textContent = String(passei.length);
  el("equipe-tarefas-recebi-contagem").textContent = String(recebi.length);
  el("equipe-tarefas-passei").innerHTML = "";
  el("equipe-tarefas-recebi").innerHTML = "";
  el("equipe-tarefas-passei").appendChild(construirListaTarefas(passei, opcoesLista));
  el("equipe-tarefas-recebi").appendChild(construirListaTarefas(recebi, opcoesLista));
}

NAV_BOTOES.equipe?.addEventListener("click", () => irParaTela("equipe"));
NAV_BOTOES["quadro-tarefas"]?.addEventListener("click", () => irParaTela("quadro-tarefas"));
el("equipe-busca").addEventListener("input", renderizarGradeEquipe);
el("equipe-voltar").addEventListener("click", () => irParaTela("equipe"));
el("equipe-mostrar-concluidas").addEventListener("change", () => {
  if (equipePerfilAtual) renderizarPerfilEquipe();
});

// --- TAREFAS (vinculadas a cliente, atribuídas a um app_usuario) ---
// Compartilhado entre Ficha > Visão Geral (mostrarResponsavel) e Minha Conta >
// Tarefas (mostrarCliente) — mesmo componente de lista, o que muda é só quais
// colunas de contexto aparecem em cada lugar.

// diasDesdeEntrada(data) já devolve hoje-data — negativo quando "data" é no
// futuro, o que é exatamente "quantos dias faltam" pro prazo, sem precisar de
// nenhuma conta de data nova.
// Tarefa encerrada antes de existir "resultado" conta como concluída.
function resultadoTarefa(t) {
  return t.resultado === "cancelada" ? "cancelada" : "concluida";
}

function statusTarefa(t) {
  if (t.concluida && resultadoTarefa(t) === "cancelada") return { texto: "Cancelada", classe: "cancelado" };
  if (t.concluida) return { texto: "Concluída", classe: "concluido" };
  const diff = diasDesdeEntrada(t.data_limite);
  if (diff === null) return { texto: "", classe: "" };
  if (diff > 0) return { texto: `Atrasada há ${diff} dia${diff === 1 ? "" : "s"}`, classe: "atrasado" };
  if (diff === 0) return { texto: "Vence hoje", classe: "atrasado" };
  return { texto: `Faltam ${-diff} dia${-diff === 1 ? "" : "s"}`, classe: "ok" };
}

function construirListaTarefas(tarefas, opcoes) {
  opcoes = opcoes || {};
  const wrap = document.createElement("div");
  if (!tarefas.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhuma tarefa.";
    wrap.appendChild(p);
    return wrap;
  }

  tarefas.forEach((t) => {
    const item = document.createElement("div");
    item.className = "tarefa-item" + (t.concluida ? " concluida" : "")
      + (t.concluida && resultadoTarefa(t) === "cancelada" ? " cancelada" : "");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !!t.concluida;
    checkbox.addEventListener("click", (e) => e.stopPropagation());
    checkbox.addEventListener("change", async () => {
      // Marcar abre o modal de Concluída/Cancelada — se a pessoa desistir,
      // o checkbox volta ao estado anterior.
      const ok = await alternarConclusaoTarefa(t.id, checkbox.checked, opcoes.aoMudar);
      if (!ok) checkbox.checked = !checkbox.checked;
    });
    item.appendChild(checkbox);

    const corpo = document.createElement("div");
    corpo.className = "tarefa-item-corpo";
    const titulo = document.createElement("div");
    titulo.className = "tarefa-item-titulo";
    titulo.textContent = t.titulo;
    corpo.appendChild(titulo);

    const meta = document.createElement("div");
    meta.className = "tarefa-item-meta";
    if (opcoes.mostrarCliente && t.cliente_nome) {
      const clienteSpan = document.createElement("span");
      clienteSpan.className = "tarefa-item-cliente";
      clienteSpan.textContent = t.cliente_nome;
      clienteSpan.addEventListener("click", () => irParaFicha(t.idcentral));
      meta.appendChild(clienteSpan);
    }
    if (opcoes.mostrarResponsavel && t.responsavel_nome) {
      const respSpan = document.createElement("span");
      respSpan.textContent = t.responsavel_nome;
      meta.appendChild(respSpan);
    }
    const dataSpan = document.createElement("span");
    dataSpan.textContent = formatarDataBRSimples(t.data_limite) || t.data_limite;
    meta.appendChild(dataSpan);
    const st = statusTarefa(t);
    if (st.texto) {
      const statusSpan = document.createElement("span");
      statusSpan.className = `tarefa-status ${st.classe}`;
      statusSpan.textContent = st.texto;
      meta.appendChild(statusSpan);
    }
    corpo.appendChild(meta);
    item.appendChild(corpo);

    if (opcoes.compacta) {
      // Modo compacto (hub de Minha Conta): sem botões inline — Editar/Excluir
      // ficam dentro do modal de detalhes, aberto ao clicar na linha.
      item.classList.add("tarefa-item-compacta");
      if (opcoes.aoClicar) {
        item.addEventListener("click", () => opcoes.aoClicar(t));
      }
    } else {
      const acoes = document.createElement("div");
      acoes.className = "tarefa-item-acoes";
      const btnEditar = document.createElement("button");
      btnEditar.type = "button";
      btnEditar.className = "btn-secondary";
      btnEditar.textContent = "Editar";
      btnEditar.addEventListener("click", () => abrirModalTarefa({ tarefa: t, aoSalvar: opcoes.aoMudar }));
      acoes.appendChild(btnEditar);
      const btnExcluir = document.createElement("button");
      btnExcluir.type = "button";
      btnExcluir.className = "btn-secondary";
      btnExcluir.textContent = "Excluir";
      btnExcluir.addEventListener("click", () => excluirTarefa(t.id, opcoes.aoMudar));
      acoes.appendChild(btnExcluir);
      item.appendChild(acoes);
    }

    wrap.appendChild(item);
  });
  return wrap;
}

// --- Modal "Finalizar tarefa": Concluída ou Cancelada (+ descrição, obrigatória
// se cancelada). Devolve uma Promise com { resultado, descricao }, ou null se a
// pessoa fechou sem salvar. ---
const overlayTarefaFinalizar = el("overlay-tarefa-finalizar");
const formTarefaFinalizar = el("form-tarefa-finalizar");
const tarefaFinalizarDescricao = el("tarefa-finalizar-descricao");
const tarefaFinalizarErro = el("tarefa-finalizar-erro");
let tarefaFinalizarResolver = null;

function resultadoEscolhidoFinalizar() {
  return formTarefaFinalizar.querySelector('input[name="tarefa-resultado"]:checked').value;
}

function atualizarRotuloFinalizar() {
  el("tarefa-finalizar-descricao-label").textContent = resultadoEscolhidoFinalizar() === "cancelada"
    ? "Por que não pôde ser concluída? (obrigatório)"
    : "Descrição (opcional)";
}

function pedirResultadoTarefa(resultadoInicial = "concluida") {
  formTarefaFinalizar.querySelector(`input[value="${resultadoInicial}"]`).checked = true;
  tarefaFinalizarDescricao.value = "";
  tarefaFinalizarErro.classList.add("hidden");
  atualizarRotuloFinalizar();
  overlayTarefaFinalizar.classList.remove("hidden");
  tarefaFinalizarDescricao.focus();
  return new Promise((resolve) => { tarefaFinalizarResolver = resolve; });
}

function fecharFinalizar(valor) {
  overlayTarefaFinalizar.classList.add("hidden");
  if (tarefaFinalizarResolver) tarefaFinalizarResolver(valor);
  tarefaFinalizarResolver = null;
}

formTarefaFinalizar.querySelectorAll('input[name="tarefa-resultado"]').forEach((r) => {
  r.addEventListener("change", atualizarRotuloFinalizar);
});
el("tarefa-finalizar-fechar").addEventListener("click", () => fecharFinalizar(null));
formTarefaFinalizar.addEventListener("submit", (e) => {
  e.preventDefault();
  const resultado = resultadoEscolhidoFinalizar();
  const descricao = tarefaFinalizarDescricao.value.trim();
  if (resultado === "cancelada" && !descricao) {
    tarefaFinalizarErro.textContent = "Descreva por que a tarefa não pôde ser concluída.";
    tarefaFinalizarErro.classList.remove("hidden");
    return;
  }
  fecharFinalizar({ resultado, descricao });
});

async function alternarConclusaoTarefa(id, concluida, aoMudar, resultadoInicial) {
  let corpo = null;
  if (concluida) {
    corpo = await pedirResultadoTarefa(resultadoInicial);
    if (!corpo) return false;
  }
  try {
    const r = await fetch(`/api/tarefas/${id}/${concluida ? "concluir" : "reabrir"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo || {}),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(`Erro: ${data.error || "falha desconhecida"}`);
      return false;
    }
    if (aoMudar) aoMudar();
    return true;
  } catch (err) {
    alert(`Erro: ${String(err)}`);
    return false;
  }
}

async function excluirTarefa(id, aoMudar) {
  if (!confirm("Excluir esta tarefa?")) return false;
  try {
    const r = await fetch(`/api/tarefas/${id}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      alert(`Erro: ${data.error || "falha desconhecida"}`);
      return false;
    }
    if (aoMudar) aoMudar();
    return true;
  } catch (err) {
    alert(`Erro: ${String(err)}`);
    return false;
  }
}

// --- Modal de detalhes da tarefa (aberto ao clicar na linha, no hub de
// Minha Conta e no histórico de concluídas) — visualização rápida, com
// atalho pra Editar (abre o form) e pra concluir/reabrir/excluir. ---
const overlayTarefaDetalhes = el("overlay-tarefa-detalhes");
let tarefaDetalhesAtual = null;
let tarefaDetalhesAoMudar = null;

function abrirDetalhesTarefa(tarefa, aoMudar) {
  tarefaDetalhesAtual = tarefa;
  tarefaDetalhesAoMudar = aoMudar || null;

  el("tarefa-detalhes-titulo").textContent = tarefa.titulo;
  const descricao = el("tarefa-detalhes-descricao");
  descricao.textContent = tarefa.descricao || "Sem descrição.";
  el("tarefa-detalhes-cliente").textContent = tarefa.cliente_nome || "—";
  el("tarefa-detalhes-responsavel").textContent = tarefa.responsavel_nome || "—";
  el("tarefa-detalhes-criador").textContent = tarefa.criado_por_nome || "—";
  el("tarefa-detalhes-criada").textContent = formatarDataBRSimples(tarefa.criado_em) || tarefa.criado_em || "—";
  el("tarefa-detalhes-prazo").textContent = formatarDataBRSimples(tarefa.data_limite) || tarefa.data_limite || "—";
  const st = statusTarefa(tarefa);
  el("tarefa-detalhes-status").textContent = st.texto || (tarefa.concluida ? "Concluída" : "—");

  // Desfecho deixado por quem finalizou — é o que quem criou a tarefa quer ver.
  const boxResultado = el("tarefa-detalhes-resultado");
  boxResultado.classList.toggle("hidden", !tarefa.concluida);
  if (tarefa.concluida) {
    const cancelada = resultadoTarefa(tarefa) === "cancelada";
    boxResultado.classList.toggle("cancelada", cancelada);
    const quem = tarefa.finalizada_por_nome ? ` por ${tarefa.finalizada_por_nome}` : "";
    const quando = formatarDataBRSimples(tarefa.concluida_em);
    el("tarefa-detalhes-resultado-titulo").textContent =
      `${cancelada ? "Cancelada" : "Concluída"}${quem}${quando ? ` em ${quando}` : ""}`;
    el("tarefa-detalhes-resultado-texto").textContent = tarefa.resultado_descricao || "Sem descrição.";
  }

  const btnConcluir = el("tarefa-detalhes-concluir");
  btnConcluir.textContent = tarefa.concluida ? "Reabrir tarefa" : "Finalizar tarefa";

  overlayTarefaDetalhes.classList.remove("hidden");
}

el("tarefa-detalhes-fechar").addEventListener("click", () => overlayTarefaDetalhes.classList.add("hidden"));

el("tarefa-detalhes-concluir").addEventListener("click", async () => {
  if (!tarefaDetalhesAtual) return;
  const ok = await alternarConclusaoTarefa(tarefaDetalhesAtual.id, !tarefaDetalhesAtual.concluida, tarefaDetalhesAoMudar);
  if (ok) overlayTarefaDetalhes.classList.add("hidden");
});

el("tarefa-detalhes-editar").addEventListener("click", () => {
  if (!tarefaDetalhesAtual) return;
  overlayTarefaDetalhes.classList.add("hidden");
  abrirModalTarefa({ tarefa: tarefaDetalhesAtual, aoSalvar: tarefaDetalhesAoMudar });
});

el("tarefa-detalhes-excluir").addEventListener("click", async () => {
  if (!tarefaDetalhesAtual) return;
  const excluiu = await excluirTarefa(tarefaDetalhesAtual.id, tarefaDetalhesAoMudar);
  if (excluiu) overlayTarefaDetalhes.classList.add("hidden");
});

// --- Modal Nova/Editar Tarefa ---
const overlayTarefa = el("overlay-tarefa");
const tarefaModalTitulo = el("tarefa-modal-titulo");
const tarefaCampoCliente = el("tarefa-campo-cliente");
const tarefaClienteBusca = el("tarefa-cliente-busca");
const tarefaClientesDatalist = el("tarefa-clientes-datalist");
const tarefaResponsavelSelect = el("tarefa-responsavel");
const tarefaErro = el("tarefa-erro");

// clienteFixo != null => aberta de dentro da Ficha (campo Cliente escondido);
// null => aberta de Minha Conta (precisa escolher o cliente no campo de busca).
let tarefaClienteFixo = null;
let tarefaEditandoId = null;
let tarefaAoSalvar = null;
let tarefaClientesMapa = {};
let tarefaUsuariosCarregados = false;

async function garantirOpcoesResponsavel() {
  if (tarefaUsuariosCarregados) return;
  try {
    const r = await fetch("/api/app-usuarios/opcoes");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    tarefaResponsavelSelect.innerHTML = "";
    (data.usuarios || []).forEach((u) => {
      const opt = document.createElement("option");
      opt.value = u.id;
      opt.textContent = u.nome || "(sem nome)";
      tarefaResponsavelSelect.appendChild(opt);
    });
    tarefaUsuariosCarregados = true;
  } catch (err) {
    // Silencioso — select fica vazio, some da falta de opção ao tentar salvar.
  }
}

async function garantirClientesParaBusca() {
  if (Object.keys(tarefaClientesMapa).length) return;
  try {
    const r = await fetch("/api/clientes");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    tarefaClientesDatalist.innerHTML = "";
    (data.clientes || []).forEach((c) => {
      if (!c.cliente) return;
      tarefaClientesMapa[c.cliente] = { id: c.id, idcentral: c.idcentral };
      const opt = document.createElement("option");
      opt.value = c.cliente;
      tarefaClientesDatalist.appendChild(opt);
    });
  } catch (err) {
    // Silencioso — campo de busca fica sem sugestões.
  }
}

async function abrirModalTarefa(opcoes) {
  opcoes = opcoes || {};
  const tarefa = opcoes.tarefa || null;
  tarefaEditandoId = tarefa ? tarefa.id : null;
  tarefaAoSalvar = opcoes.aoSalvar || null;
  tarefaErro.classList.add("hidden");
  tarefaErro.textContent = "";

  el("tarefa-titulo").value = tarefa ? tarefa.titulo : "";
  el("tarefa-descricao").value = tarefa ? (tarefa.descricao || "") : "";
  el("tarefa-data-limite").value = tarefa ? tarefa.data_limite : "";
  tarefaModalTitulo.textContent = tarefa ? "Editar tarefa" : "Nova tarefa";
  // Nova tarefa nasce pública; editando, mantém o que a tarefa já tem.
  el("tarefa-publica").checked = tarefa ? !!tarefa.publica : true;

  await garantirOpcoesResponsavel();
  tarefaResponsavelSelect.value = tarefa ? tarefa.responsavel_id : USUARIO_ID_ATUAL;

  const clienteId = opcoes.clienteId || (tarefa && tarefa.cliente_id);
  if (clienteId) {
    tarefaCampoCliente.classList.add("hidden");
    tarefaClienteFixo = { id: clienteId };
  } else {
    tarefaCampoCliente.classList.remove("hidden");
    tarefaClienteFixo = null;
    tarefaClienteBusca.value = tarefa ? (tarefa.cliente_nome || "") : "";
    await garantirClientesParaBusca();
  }

  overlayTarefa.classList.remove("hidden");
}

el("tarefa-modal-fechar").addEventListener("click", () => overlayTarefa.classList.add("hidden"));

el("form-tarefa").addEventListener("submit", async (e) => {
  e.preventDefault();
  tarefaErro.classList.add("hidden");

  // Cliente é opcional aqui (modo Minha Conta) — campo em branco = tarefa sem
  // cliente, só aparece em Minha Conta de quem for o responsável.
  let clienteId = "";
  if (tarefaClienteFixo) {
    clienteId = tarefaClienteFixo.id;
  } else {
    const nomeDigitado = tarefaClienteBusca.value.trim();
    if (nomeDigitado) {
      const achado = tarefaClientesMapa[nomeDigitado];
      if (!achado) {
        tarefaErro.textContent = "Cliente não encontrado — escolha um da lista ou deixe em branco.";
        tarefaErro.classList.remove("hidden");
        return;
      }
      clienteId = achado.id;
    }
  }

  const corpo = {
    cliente_id: clienteId,
    titulo: el("tarefa-titulo").value.trim(),
    descricao: el("tarefa-descricao").value.trim(),
    data_limite: el("tarefa-data-limite").value,
    responsavel_id: tarefaResponsavelSelect.value,
    publica: el("tarefa-publica").checked,
  };

  try {
    const url = tarefaEditandoId ? `/api/tarefas/${tarefaEditandoId}` : "/api/tarefas";
    const r = await fetch(url, {
      method: tarefaEditandoId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      tarefaErro.textContent = data.error || "Falha ao salvar.";
      tarefaErro.classList.remove("hidden");
      return;
    }
    overlayTarefa.classList.add("hidden");
    if (tarefaAoSalvar) tarefaAoSalvar();
  } catch (err) {
    tarefaErro.textContent = String(err);
    tarefaErro.classList.remove("hidden");
  }
});

// --- QUADRO DE TAREFAS (Equipe) ---
// Kanban das tarefas PÚBLICAS (tarefas.publica), visível a todo usuário
// logado — pros supervisores acompanharem a equipe. Colunas = status que a
// tarefa já tem (pendente / concluída / cancelada); arrastar usa as mesmas
// rotas de concluir/reabrir (cancelar pede o motivo no modal de finalizar).
// Visual reaproveita o kanban das Flags (flags-board/flags-coluna/flags-card).
const QUADRO_TAREFAS_COLUNAS = [
  ["pendente", "Pendentes", "#3b82f6"],
  ["andamento", "Em andamento", "#f59e0b"],
  ["concluida", "Concluídas", "#16a34a"],
  ["cancelada", "Canceladas", "#94a3b8"],
];
let quadroTarefas = [];
// Área do responsável vem do cadastro atual dele (/api/equipe), não fica
// gravada na tarefa — se a pessoa mudar de área, o filtro acompanha.
let quadroTarefasAreaPorUsuario = {};
let quadroTarefasUsuarios = [];
// Responsável / Criada por: combobox pesquisável (digita e filtra a pessoa).
// Campo vazio = todos.
const comboQuadroResponsavel = criarComboboxPesquisavel("Todos — digite um nome");
const comboQuadroCriador = criarComboboxPesquisavel("Todos — digite um nome");
el("quadro-tarefas-filtro-responsavel").appendChild(comboQuadroResponsavel.wrap);
el("quadro-tarefas-filtro-criador").appendChild(comboQuadroCriador.wrap);
[comboQuadroResponsavel, comboQuadroCriador].forEach((combo) => {
  combo.aoSelecionar = () => renderizarQuadroTarefas();
  // Apagar o texto volta pra "todos".
  combo.input.addEventListener("input", () => { if (!combo.input.value) renderizarQuadroTarefas(); });
  combo.input.addEventListener("blur", () => setTimeout(renderizarQuadroTarefas, 160));
});

function statusQuadroTarefa(t) {
  if (!t.concluida) return t.em_andamento ? "andamento" : "pendente";
  return resultadoTarefa(t) === "cancelada" ? "cancelada" : "concluida";
}

// opcoes: lista de [valor, rótulo]. Mostra todos os usuários/áreas, não só
// quem tem tarefa no quadro (pedido da usuária).
function preencherFiltroQuadroTarefas(select, opcoes, rotuloTodos = "Todos") {
  const atual = select.value;
  select.innerHTML = "";
  select.appendChild(new Option(rotuloTodos, ""));
  opcoes.forEach(([valor, rotulo]) => select.appendChild(new Option(rotulo, valor)));
  if ([...select.options].some((o) => o.value === atual)) select.value = atual;
}

async function carregarQuadroTarefas() {
  const erro = el("quadro-tarefas-erro");
  erro.classList.add("hidden");
  try {
    const data = await parseJsonResponse(await fetch("/api/tarefas?publicas=1"));
    if (!data.ok) throw new Error(data.error || "Falha ao carregar as tarefas.");
    quadroTarefas = data.tarefas || [];
    const equipe = await parseJsonResponse(await fetch("/api/equipe"));
    quadroTarefasUsuarios = (equipe && equipe.usuarios) || [];
    quadroTarefasAreaPorUsuario = Object.fromEntries(quadroTarefasUsuarios.map((u) => [u.id, u.area || ""]));
  } catch (e) {
    erro.textContent = String(e.message || e);
    erro.classList.remove("hidden");
    quadroTarefas = [];
  }
  const areas = [...new Set(quadroTarefasUsuarios.map((u) => u.area).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR")).map((a) => [a, a]);
  const pessoas = quadroTarefasUsuarios.map((u) => [u.id, u.nome || "(sem nome)"]);
  preencherFiltroQuadroTarefas(el("quadro-tarefas-filtro-area"), areas, "Todas");
  const opcoesPessoas = pessoas.map(([value, label]) => ({ value, label }));
  [comboQuadroResponsavel, comboQuadroCriador].forEach((combo) => {
    const atual = combo.valor;
    combo.setOpcoes(opcoesPessoas);
    if (atual) combo.setValor(atual);
  });
  renderizarQuadroTarefas();
}

function quadroTarefasMontarCartao(t) {
  const card = document.createElement("div");
  card.className = "flags-card";
  // Só o responsável pela tarefa move o card (pedido da usuária).
  const podeMover = podeOperarFicha() && t.responsavel_id === USUARIO_ID_ATUAL;
  card.draggable = podeMover;
  if (!podeMover) {
    card.title = "Só o responsável pela tarefa pode mudar o status";
    card.classList.add("bloqueado");
  }
  card.addEventListener("dragstart", (e) => {
    // Bloqueia também o arrasto "nativo" (texto/imagem de dentro do card).
    if (!podeMover) { e.preventDefault(); return; }
    e.dataTransfer.setData("text/plain", String(t.id));
    card.classList.add("arrastando");
  });
  card.addEventListener("dragend", () => card.classList.remove("arrastando"));
  card.addEventListener("click", () => abrirDetalhesTarefa(t, carregarQuadroTarefas));

  const topo = document.createElement("div");
  topo.className = "flags-card-topo";
  const titulo = document.createElement("span");
  titulo.className = "flags-card-nome quadro-tarefas-card-titulo";
  titulo.textContent = t.titulo;
  topo.appendChild(titulo);
  const st = statusTarefa(t);
  if (!t.concluida && st.classe === "atrasado") {
    const badge = document.createElement("span");
    badge.className = "flags-badge flags-badge-red";
    badge.textContent = st.texto;
    topo.appendChild(badge);
  }
  card.appendChild(topo);

  if (t.descricao) {
    const desc = document.createElement("p");
    desc.className = "quadro-tarefas-descricao";
    desc.textContent = t.descricao;
    card.appendChild(desc);
  }

  const info = document.createElement("div");
  info.className = "flags-card-info";
  const linha = (icone, texto) => {
    const p = document.createElement("p");
    p.innerHTML = '<span class="material-symbols-outlined"></span><span></span>';
    p.firstChild.textContent = icone;
    p.lastChild.textContent = texto;
    return p;
  };
  info.appendChild(linha("person", `Responsável: ${t.responsavel_nome || "-"}`));
  info.appendChild(linha("calendar_month", `Prazo: ${formatarDataBRSimples(t.data_limite) || "-"}`));
  if (t.cliente_nome) info.appendChild(linha("domain", t.cliente_nome));
  if (t.criado_por_nome) info.appendChild(linha("edit", `Criada por ${t.criado_por_nome}`));
  card.appendChild(info);
  return card;
}

function renderizarQuadroTarefas() {
  const board = el("quadro-tarefas-board");
  const resp = comboQuadroResponsavel.valor;
  const criador = comboQuadroCriador.valor;
  const area = el("quadro-tarefas-filtro-area").value;
  const visiveis = quadroTarefas.filter((t) =>
    (!area || quadroTarefasAreaPorUsuario[t.responsavel_id] === area)
    && (!resp || t.responsavel_id === resp) && (!criador || t.criado_por === criador));
  el("quadro-tarefas-contagem").textContent = `${visiveis.length} de ${quadroTarefas.length} tarefas`;
  board.innerHTML = "";
  QUADRO_TAREFAS_COLUNAS.forEach(([chave, rotulo, cor]) => {
    const doStatus = visiveis.filter((t) => statusQuadroTarefa(t) === chave)
      .sort((a, b) => String(a.data_limite || "").localeCompare(String(b.data_limite || "")));
    const col = document.createElement("section");
    col.className = "flags-coluna";
    col.style.setProperty("--flags-cor", cor);
    const cab = document.createElement("header");
    cab.className = "flags-coluna-cabecalho";
    cab.innerHTML = "<h3></h3><span></span>";
    cab.firstChild.textContent = rotulo;
    cab.lastChild.textContent = String(doStatus.length);
    const lista = document.createElement("div");
    lista.className = "flags-coluna-lista";
    doStatus.forEach((t) => lista.appendChild(quadroTarefasMontarCartao(t)));
    if (!doStatus.length) lista.innerHTML = '<p class="flags-vazio">Nenhuma tarefa</p>';
    col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("alvo"); });
    col.addEventListener("dragleave", () => col.classList.remove("alvo"));
    col.addEventListener("drop", (e) => {
      e.preventDefault();
      col.classList.remove("alvo");
      const t = quadroTarefas.find((x) => String(x.id) === e.dataTransfer.getData("text/plain"));
      if (t) moverTarefaNoQuadro(t, chave);
    });
    col.append(cab, lista);
    board.appendChild(col);
  });
}

async function moverTarefaNoQuadro(t, destino) {
  const origem = statusQuadroTarefa(t);
  if (origem === destino || t.responsavel_id !== USUARIO_ID_ATUAL) return;
  if (destino === "pendente" || destino === "andamento") {
    // A rota de andamento já reabre a tarefa se ela estava encerrada.
    try {
      const data = await parseJsonResponse(await fetch(`/api/tarefas/${t.id}/andamento`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ em_andamento: destino === "andamento" }),
      }));
      if (!data.ok) alert(`Erro: ${data.error || "falha desconhecida"}`);
    } catch (err) {
      alert(`Erro: ${String(err)}`);
    }
    carregarQuadroTarefas();
    return;
  }
  // Entre concluída e cancelada: reabre e encerra de novo com o desfecho novo.
  if (origem === "concluida" || origem === "cancelada") {
    const ok = await alternarConclusaoTarefa(t.id, false, null);
    if (!ok) return;
  }
  const ok = await alternarConclusaoTarefa(t.id, true, carregarQuadroTarefas, destino);
  if (!ok) carregarQuadroTarefas();
}

el("quadro-tarefas-filtro-area").addEventListener("change", renderizarQuadroTarefas);
el("quadro-tarefas-atualizar").addEventListener("click", carregarQuadroTarefas);
el("quadro-tarefas-nova").addEventListener("click", () => abrirModalTarefa({ aoSalvar: carregarQuadroTarefas }));

// --- Presença (quem está online agora) — 2026-12-02 ---
// Heartbeat a cada 60s com a aba visível; o servidor grava o último acesso
// (before_request) e devolve os ids online. Elementos com data-presenca-id
// ganham a bolinha verde (classe "esta-online").
var presencaOnline = new Set(); // var: evita TDZ se algo pintar antes desta linha
var presencaTimer = null;

function presencaPintar() {
  document.querySelectorAll("[data-presenca-id]").forEach((n) => {
    n.classList.toggle("esta-online", presencaOnline.has(n.dataset.presencaId));
  });
  const contador = document.getElementById("feed-online");
  if (contador) {
    const n = presencaOnline.size;
    contador.textContent = `${n} online`;
    contador.classList.toggle("hidden", !n);
    const nomes = (mentionUsuariosCache || []).filter((u) => presencaOnline.has(u.id)).map((u) => u.nome);
    contador.title = nomes.length ? "Online agora: " + nomes.join(", ") : "";
  }
}

async function presencaAtualizar() {
  if (document.hidden) return;
  try {
    const r = await fetch("/api/presenca");
    if (r.status === 401) { window.location.href = "/login-app"; return; }
    const data = await r.json();
    if (data && data.ok) {
      presencaOnline = new Set(data.online || []);
      presencaPintar();
    }
  } catch (e) { /* rede instável: tenta de novo no próximo ciclo */ }
}

function presencaIniciar() {
  presencaAtualizar();
  clearInterval(presencaTimer);
  presencaTimer = setInterval(presencaAtualizar, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) presencaAtualizar(); });
}
presencaIniciar();
