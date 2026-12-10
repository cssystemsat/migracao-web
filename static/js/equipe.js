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

// Limpa os @ escolhidos de um campo (depois de enviar, quando o campo é
// reaproveitado sem recriar — comentário de tarefa em React).
function mentionLimparCampo(campo) {
  const mapa = mentionMapaPorCampo.get(campo);
  if (mapa) mapa.clear();
}

// `opcoes` (comentário de tarefa, 2026-12-10): `carregarUsuarios` troca a
// lista de todos os usuários por uma própria (quem vê a tarefa) e `dica`
// aparece no rodapé do dropdown (ex.: tarefa privada). Sem opções = Feed.
function attachMentionAutocomplete(campo, opcoes = {}) {
  const carregarUsuarios = opcoes.carregarUsuarios || mentionCarregarUsuarios;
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
    const usuarios = await carregarUsuarios();
    opcoesAtuais = usuarios.filter((u) => u.nome.toLowerCase().includes(termo)).slice(0, 8);
    if (!opcoesAtuais.length && !opcoes.dica) return fechar();
    ativo = opcoesAtuais.length ? 0 : -1;
    dropdown.innerHTML = "";
    opcoesAtuais.forEach((u, i) => {
      const opcao = document.createElement("button");
      opcao.type = "button";
      opcao.className = "mention-opcao" + (i === 0 ? " mention-opcao-ativa" : "");
      opcao.textContent = u.nome;
      opcao.addEventListener("mousedown", (e) => { e.preventDefault(); escolher(u); });
      dropdown.appendChild(opcao);
    });
    if (opcoes.dica) {
      const dica = document.createElement("p");
      dica.className = "mention-dica";
      dica.textContent = opcoes.dica;
      dropdown.appendChild(dica);
    }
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
    // preventDefault: num modal React, o Esc fecha só o dropdown (o Modal
    // ignora tecla já tratada).
    else if (e.key === "Escape") { e.preventDefault(); fechar(); return; }
    else return;
    dropdown.querySelectorAll(".mention-opcao").forEach((el, i) => el.classList.toggle("mention-opcao-ativa", i === ativo));
  });
}

// --- FEED (Mural da equipe) ---
// A tela é React desde 2026-12-10 (frontend/src/telas/feed/; o roteador chama
// window.montarTelaFeed). Aqui ficam só as pontes e os helpers que outras
// telas usam: a @menção acima (também nos comentários de tarefa),
// feedIniciais (Equipe), feedFormatarData (Usuários) e feedIrParaPost
// (notificações).

function feedFormatarData(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function feedIniciais(nome) {
  const partes = String(nome || "?").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

// Chamado ao clicar numa notificação de post/comentário/curtida/menção (ver
// notifClicarItem): a tela React lê e limpa window.feedPostParaFocar ao montar.
function feedIrParaPost(postId, abrirComentarios) {
  window.feedPostParaFocar = { postId: Number(postId), abrirComentarios: !!abrirComentarios };
  irParaTela("feed");
}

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
  const { perfil, clientes, eu_mesmo: euMesmo } = equipePerfilAtual;
  topbarTitulo.textContent = perfil.nome || "Equipe";
  el("equipe-perfil-nome").textContent = perfil.nome || perfil.usuario || "Usuário";
  el("equipe-perfil-area").textContent = equipeRotuloCargoArea(perfil);
  equipeMontarAvatar(el("equipe-perfil-avatar"), perfil);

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
  // Mesmo painel da Minha Conta (módulo de tarefas React, modo "equipe"):
  // pendentes que você passou / que recebeu; o histórico fica na Central.
  const blocoTarefas = el("equipe-perfil-bloco-tarefas");
  blocoTarefas.classList.toggle("hidden", euMesmo);
  if (euMesmo) return;
  quandoIlhasReactProntas(() => window.montarPainelTarefas(blocoTarefas, {
    modo: "equipe", usuarioId: perfil.id, nome: perfil.nome || perfil.usuario || "",
  }));
}

NAV_BOTOES.equipe?.addEventListener("click", () => irParaTela("equipe"));
NAV_BOTOES["quadro-tarefas"]?.addEventListener("click", () => irParaTela("quadro-tarefas"));
el("equipe-busca").addEventListener("input", renderizarGradeEquipe);
el("equipe-voltar").addEventListener("click", () => irParaTela("equipe"));

// Tarefas: módulo React em frontend/src/tarefas/ (modais, Central, painéis e
// Quadro), exposto em window.abrirModalTarefa / abrirDetalhesTarefa /
// abrirCentralTarefas / montarPainelTarefas / montarQuadroTarefas (main.tsx).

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
