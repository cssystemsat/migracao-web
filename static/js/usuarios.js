// Usuários, perfis de acesso e Transferir carteira: React desde 2026-12-17
// (frontend/src/telas/configuracoes/usuarios/). A transferência abre pela
// ponte window.abrirTransferirCarteira (registrada em frontend/src/main.tsx).

// Seleção múltipla nas listas de clientes (só admin): checkbox na 1ª coluna
// + botão "Transferir responsável (N)" ao lado de `ancora`. Tipo pré-marcado
// pelo que a coluna mostra (implantador se todos em implantação), editável.
// Com `alternar` (botão ⇄, CRM > Clientes), os checkboxes só aparecem com o
// modo ligado; desligar limpa a seleção. Sem ele, ficam sempre visíveis.
const selecoesTransferencia = {};
const modosTransferencia = {};
function selecaoTransferencia(chave, corpo, ancora, aoConcluir, alternar = null) {
  if (alternar) alternar.classList.toggle("hidden", USUARIO_PERFIL_ATUAL !== "adm");
  if (USUARIO_PERFIL_ATUAL !== "adm" || !ancora) return null;
  const sel = (selecoesTransferencia[chave] ||= new Map());
  const tabela = corpo.closest("table");
  const trHead = tabela.querySelector("thead tr");
  if (trHead && !trHead.querySelector(".th-selecao")) {
    const th = document.createElement("th");
    th.className = "th-selecao";
    trHead.prepend(th);
  }
  let btn = document.getElementById(`btn-transferir-${chave}`);
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = `btn-transferir-${chave}`;
    btn.className = "btn-secondary";
    btn.addEventListener("click", () => {
      const clientes = [...sel.values()];
      window.abrirTransferirCarteira?.({
        tipo: clientes.every((c) => emImplantacao(c)) ? "implantador" : "csm",
        clienteIds: clientes.map((c) => c.id),
        aoConcluir: () => { sel.clear(); aoConcluir(); },
      });
    });
    ancora.after(btn);
  }
  const atualizar = () => {
    btn.textContent = `Transferir responsável (${sel.size})`;
    btn.classList.toggle("hidden", !sel.size);
  };
  if (alternar) {
    const aplicarModo = () => {
      const ligado = !!modosTransferencia[chave];
      tabela.classList.toggle("selecao-oculta", !ligado);
      alternar.classList.toggle("ativo", ligado);
      alternar.setAttribute("aria-pressed", String(ligado));
    };
    if (!alternar.dataset.instalado) {
      alternar.dataset.instalado = "1";
      alternar.addEventListener("click", () => {
        modosTransferencia[chave] = !modosTransferencia[chave];
        if (!modosTransferencia[chave]) {
          sel.clear();
          tabela.querySelectorAll(".td-selecao input").forEach((cb) => { cb.checked = false; });
        }
        aplicarModo();
        atualizar();
      });
    }
    aplicarModo();
  }
  atualizar();
  return {
    linha(tr, c) {
      const td = document.createElement("td");
      td.className = "td-selecao";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = sel.has(c.id);
      cb.title = "Selecionar para transferir responsável";
      cb.addEventListener("change", () => {
        if (cb.checked) sel.set(c.id, c); else sel.delete(c.id);
        atualizar();
      });
      // A célula inteira é a área do checkbox: clicar nela marca/desmarca e
      // não abre a ficha do cliente (o clique da linha fica de fora).
      td.addEventListener("click", (e) => {
        e.stopPropagation();
        if (e.target !== cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event("change")); }
      });
      td.appendChild(cb);
      tr.prepend(td);
    },
  };
}

// --- MENU DA ENGRENAGEM (perfil / usuários) ---
const btnAppMenu = el("btn-app-menu");
const appMenuDropdown = el("app-menu-dropdown");

btnAppMenu.addEventListener("click", (e) => {
  e.stopPropagation();
  appMenuDropdown.classList.toggle("hidden");
});
document.addEventListener("click", (e) => {
  if (!appMenuDropdown.classList.contains("hidden") && !appMenuDropdown.contains(e.target)) {
    appMenuDropdown.classList.add("hidden");
  }
});

// Notificações (sininho e página /notificacoes): React desde 2026-12-17
// (frontend/src/telas/notificacoes/).

const btnConfiguracoes = el("btn-configuracoes");
if (btnConfiguracoes) {
  btnConfiguracoes.addEventListener("click", () => {
    appMenuDropdown.classList.add("hidden");
    irParaTela("configuracoes");
  });
}

// --- CONFIGURAÇÕES — painéis -----------------------------------------------
// A tela é React desde 2026-12-17 (frontend/src/telas/configuracoes/): cards
// de escolha, Integrações, Contatos ativos, Health Score e Últimas
// atualizações, Templates e Usuários (painel "admin").
// A sidebar de Configurações (config-nav-*) também é daqui.
const CONFIG_NAV = ["admin", "integracoes", "templates", "contatos", "health", "atualizacoes"];

function mostrarConfigPainel(painel, sub2 = null, sub3 = null) {
  configPainelAtual = painel;
  configIntegracoesSubAtual = painel === "integracoes" ? sub2 : null;
  configTemplatesSubAtual = painel === "templates" ? sub2 : null;
  CONFIG_NAV.forEach((p) => el(`config-nav-${p}`)?.classList.toggle("ativo", painel === p));
  quandoIlhasReactProntas(() => window.montarTelaConfiguracoes(el("config-react-raiz"), { painel, sub2, sub3 }));
}
CONFIG_NAV.forEach((p) => el(`config-nav-${p}`)?.addEventListener("click", () => irParaTela("configuracoes", { sub: p })));

// Templates de objetivos e perfis de acesso: React desde 2026-12-17
// (frontend/src/telas/configuracoes/templates/).

// --- MINHA SENHA (troca a própria senha de acesso à ferramenta) ---
const overlayMinhaSenha = el("overlay-minha-senha");
const formMinhaSenha = el("form-minha-senha");
const inputMinhaSenhaAtual = el("minha-senha-atual");
const inputMinhaSenhaNova = el("minha-senha-nova");
const minhaSenhaMsg = el("minha-senha-msg");

function abrirMinhaSenha() {
  appMenuDropdown.classList.add("hidden");
  overlayMinhaConta.classList.add("hidden");
  formMinhaSenha.reset();
  minhaSenhaMsg.textContent = "";
  overlayMinhaSenha.classList.remove("hidden");
}

el("btn-minha-conta-senha").addEventListener("click", abrirMinhaSenha);
el("minha-senha-fechar").addEventListener("click", () => overlayMinhaSenha.classList.add("hidden"));

// Senha provisória: troca obrigatória em /trocar-senha, antes de entrar
// (ver trocar_senha_app em app.py) — não passa mais por este modal.

el("btn-minha-conta").addEventListener("click", () => {
  appMenuDropdown.classList.add("hidden");
  irParaTela("minha-conta");
});

// --- MODAL DE EDIÇÃO DE "MINHA CONTA" (aberto pela engrenagem da tela) ---
const overlayMinhaConta = el("overlay-minha-conta");
el("btn-minha-conta-editar").addEventListener("click", () => overlayMinhaConta.classList.remove("hidden"));
el("minha-conta-fechar").addEventListener("click", () => overlayMinhaConta.classList.add("hidden"));

formMinhaSenha.addEventListener("submit", async (e) => {
  e.preventDefault();
  minhaSenhaMsg.textContent = "";
  try {
    const r = await fetch("/api/app-usuario/senha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        senha_atual: inputMinhaSenhaAtual.value,
        senha_nova: inputMinhaSenhaNova.value,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      minhaSenhaMsg.textContent = data.error || "Falha ao trocar senha.";
      minhaSenhaMsg.style.color = "#b91c1c";
      return;
    }
    formMinhaSenha.reset();
    el("minha-senha-aviso-provisoria").classList.add("hidden");
    el("minha-senha-depois").classList.add("hidden");
    minhaSenhaMsg.textContent = "Senha alterada com sucesso.";
    minhaSenhaMsg.style.color = "";
  } catch (err) {
    minhaSenhaMsg.textContent = String(err);
    minhaSenhaMsg.style.color = "#b91c1c";
  }
});

// --- MINHA CONTA (dados pessoais + foto de perfil) ---
const topbarAvatarImg = el("topbar-avatar-img");
const topbarAvatarPlaceholder = el("topbar-avatar-placeholder");
const minhaContaTitulo = el("minha-conta-titulo");
const minhaContaFotoImg = el("minha-conta-foto-img");
const minhaContaFotoPlaceholder = el("minha-conta-foto-placeholder");
const minhaContaMsg = el("minha-conta-msg");
const formMinhaConta = el("form-minha-conta");
// Guarda a foto (data URL já redimensionada) escolhida na tela, separado do
// que já está salvo — só vai pro banco quando o formulário é enviado.
let fotoMinhaContaAtual = "";

function aplicarFotoNoTopbar(foto) {
  const temFoto = !!foto;
  topbarAvatarImg.src = foto || "";
  topbarAvatarImg.classList.toggle("hidden", !temFoto);
  topbarAvatarPlaceholder.classList.toggle("hidden", temFoto);
}

const minhaContaAvatarHubImg = el("minha-conta-avatar-hub-img");
const minhaContaAvatarHubPlaceholder = el("minha-conta-avatar-hub-placeholder");

function aplicarFotoNaTelaConta(foto) {
  const temFoto = !!foto;
  minhaContaFotoImg.src = foto || "";
  minhaContaFotoImg.classList.toggle("hidden", !temFoto);
  minhaContaFotoPlaceholder.classList.toggle("hidden", temFoto);
  minhaContaAvatarHubImg.src = foto || "";
  minhaContaAvatarHubImg.classList.toggle("hidden", !temFoto);
  minhaContaAvatarHubPlaceholder.classList.toggle("hidden", temFoto);
}

// Topbar mostra o nome de exibição (senão Nome + Sobrenome) — atualiza na
// hora ao salvar Minha conta, sem esperar o F5.
function aplicarNomeNoTopbar(p) {
  const nome = (p.nome_responsavel || "").trim() || `${p.nome || ""} ${p.sobrenome || ""}`.trim();
  if (p.nome_responsavel) document.body.dataset.usuarioResponsavel = p.nome_responsavel;
  if (!nome) return;
  document.querySelectorAll(".topbar-usuario-nome, .app-usuario-nome").forEach((n) => { n.textContent = nome; });
}

function atualizarTituloMinhaConta(p) {
  const nomeCompleto = `${p.nome || ""} ${p.sobrenome || ""}`.trim();
  minhaContaTitulo.textContent = (p.nome_responsavel || "").trim() || nomeCompleto || p.usuario || "";
}

// Não existe campo de "cargo" próprio ainda — usa o perfil de acesso (o que
// mais se aproxima de um cargo hoje) só pra identificação no cabeçalho.
const CARGO_POR_PERFIL = { adm: "Administrador", analista: "Analista", visualizacao: "Visualização" };
el("minha-conta-cargo").textContent = CARGO_POR_PERFIL[USUARIO_PERFIL_ATUAL] || "Analista";
// Versão curta só pra topbar (espaço apertado do lado do avatar) — a página
// Minha Conta continua com o nome completo do cargo.
const CARGO_CURTO_POR_PERFIL = { adm: "Admin", analista: "Analista", visualizacao: "Visualização" };
el("topbar-usuario-cargo").textContent = CARGO_CURTO_POR_PERFIL[USUARIO_PERFIL_ATUAL] || "Analista";

async function carregarMinhaConta() {
  minhaContaMsg.classList.add("hidden");
  try {
    const r = await fetch("/api/app-usuario/perfil");
    const data = await parseJsonResponse(r);
    if (!data.ok) return;
    const p = data.perfil;
    el("minha-conta-nome-exibicao").value = p.nome_responsavel || "";
    el("minha-conta-nome").value = p.nome || "";
    el("minha-conta-sobrenome").value = p.sobrenome || "";
    const [mes, dia] = (p.aniversario || "").split("-");
    el("minha-conta-aniversario-dia").value = dia || "";
    el("minha-conta-aniversario-mes").value = mes || "";
    el("minha-conta-aniversario-banner").classList.toggle("hidden", !p.aniversario_hoje);
    el("minha-conta-login").value = p.usuario || "";
    el("minha-conta-telefone").value = p.telefone_profissional || "";
    el("minha-conta-email").value = p.email || "";
    fotoMinhaContaAtual = p.foto || "";
    aplicarFotoNaTelaConta(fotoMinhaContaAtual);
    atualizarTituloMinhaConta(p);
  } catch (err) {
    minhaContaMsg.textContent = String(err);
    minhaContaMsg.style.color = "#b91c1c";
    minhaContaMsg.classList.remove("hidden");
  }
}

// Painel de Tarefas do hub "Minha Conta": módulo de tarefas React
// (frontend/src/tarefas/PainelTarefas.tsx, modo "minha-conta"): pendentes em
// "Minhas tarefas" (sou responsável) e "Tarefas delegadas" (criei pra outra
// pessoa); o histórico fica na Central. Chamar de novo recarrega os dados.
function carregarMinhasTarefas() {
  quandoIlhasReactProntas(() => window.montarPainelTarefas(el("minha-conta-tarefas-raiz"), { modo: "minha-conta" }));
}

// Central de tarefas: React (frontend/src/tarefas/CentralTarefas.tsx),
// window.abrirCentralTarefas({ visao, status, clienteId, pessoaId }).

el("minha-conta-foto-btn").addEventListener("click", () => el("minha-conta-foto-input").click());
el("minha-conta-foto-trocar").addEventListener("click", () => el("minha-conta-foto-input").click());

el("minha-conta-foto-input").addEventListener("change", (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  if (!arquivo) return;
  const leitor = new FileReader();
  leitor.onload = () => {
    const img = new Image();
    img.onload = () => abrirCorteFoto(img);
    img.onerror = () => alert("Não foi possível abrir essa imagem.");
    img.src = leitor.result;
  };
  leitor.readAsDataURL(arquivo);
});

// --- AJUSTE DA FOTO DE PERFIL (arrastar + zoom, prévia em círculo) ---
// A imagem é posicionada dentro de um quadrado de FOTO_CORTE_VISOR px; ao
// confirmar, o mesmo enquadramento é redesenhado em FOTO_PERFIL_TAMANHO px e
// vira JPEG base64 — avatar pequeno, evita documento gigante no Firestore.
const FOTO_CORTE_VISOR = 260;
const FOTO_PERFIL_TAMANHO = 200;
const fotoCorteCanvas = el("foto-corte-canvas");
const fotoCorteZoom = el("foto-corte-zoom");
// escalaMin = menor escala que ainda cobre o quadrado inteiro (zoom 1);
// x/y = posição do canto superior esquerdo da imagem dentro do visor.
const fotoCorte = { img: null, escalaMin: 1, escala: 1, x: 0, y: 0 };

function limitarPosicaoFotoCorte() {
  // Nunca deixa aparecer "buraco" (fundo vazio) dentro do quadrado.
  const w = fotoCorte.img.width * fotoCorte.escala;
  const h = fotoCorte.img.height * fotoCorte.escala;
  fotoCorte.x = Math.min(0, Math.max(FOTO_CORTE_VISOR - w, fotoCorte.x));
  fotoCorte.y = Math.min(0, Math.max(FOTO_CORTE_VISOR - h, fotoCorte.y));
}

function desenharFotoCorte(canvas, tamanho) {
  const ctx = canvas.getContext("2d");
  const k = tamanho / FOTO_CORTE_VISOR;
  ctx.fillStyle = "#fff"; // JPEG não tem transparência — PNG transparente fica em fundo branco
  ctx.fillRect(0, 0, tamanho, tamanho);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    fotoCorte.img,
    fotoCorte.x * k, fotoCorte.y * k,
    fotoCorte.img.width * fotoCorte.escala * k, fotoCorte.img.height * fotoCorte.escala * k,
  );
}

function redesenharVisorFotoCorte() {
  const dpr = window.devicePixelRatio || 1;
  fotoCorteCanvas.width = FOTO_CORTE_VISOR * dpr;
  fotoCorteCanvas.height = FOTO_CORTE_VISOR * dpr;
  desenharFotoCorte(fotoCorteCanvas, FOTO_CORTE_VISOR * dpr);
}

function aplicarZoomFotoCorte(zoom, centroX, centroY) {
  // Mantém parado o ponto sob o cursor (ou o centro, pelo slider) enquanto
  // aproxima/afasta — senão a imagem "foge" pro canto ao dar zoom.
  zoom = Math.min(Number(fotoCorteZoom.max), Math.max(1, zoom));
  const cx = centroX ?? FOTO_CORTE_VISOR / 2;
  const cy = centroY ?? FOTO_CORTE_VISOR / 2;
  const novaEscala = fotoCorte.escalaMin * zoom;
  const fator = novaEscala / fotoCorte.escala;
  fotoCorte.x = cx - (cx - fotoCorte.x) * fator;
  fotoCorte.y = cy - (cy - fotoCorte.y) * fator;
  fotoCorte.escala = novaEscala;
  fotoCorteZoom.value = String(zoom);
  limitarPosicaoFotoCorte();
  redesenharVisorFotoCorte();
}

function abrirCorteFoto(img) {
  fotoCorte.img = img;
  fotoCorte.escalaMin = FOTO_CORTE_VISOR / Math.min(img.width, img.height);
  fotoCorte.escala = fotoCorte.escalaMin;
  // Começa centralizado — igual ao corte automático de antes.
  fotoCorte.x = (FOTO_CORTE_VISOR - img.width * fotoCorte.escala) / 2;
  fotoCorte.y = (FOTO_CORTE_VISOR - img.height * fotoCorte.escala) / 2;
  fotoCorteZoom.value = "1";
  redesenharVisorFotoCorte();
  el("overlay-foto-corte").classList.remove("hidden");
}

fotoCorteZoom.addEventListener("input", () => aplicarZoomFotoCorte(Number(fotoCorteZoom.value)));

fotoCorteCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = fotoCorteCanvas.getBoundingClientRect();
  const escalaTela = FOTO_CORTE_VISOR / r.width;
  aplicarZoomFotoCorte(
    Number(fotoCorteZoom.value) * (e.deltaY < 0 ? 1.08 : 1 / 1.08),
    (e.clientX - r.left) * escalaTela, (e.clientY - r.top) * escalaTela,
  );
}, { passive: false });

// Pointer events cobrem mouse e toque (celular) com o mesmo código.
let fotoCorteArrasto = null;
fotoCorteCanvas.addEventListener("pointerdown", (e) => {
  fotoCorteCanvas.setPointerCapture(e.pointerId);
  fotoCorteArrasto = { px: e.clientX, py: e.clientY, x: fotoCorte.x, y: fotoCorte.y };
  fotoCorteCanvas.classList.add("arrastando");
});
fotoCorteCanvas.addEventListener("pointermove", (e) => {
  if (!fotoCorteArrasto) return;
  const escalaTela = FOTO_CORTE_VISOR / fotoCorteCanvas.getBoundingClientRect().width;
  fotoCorte.x = fotoCorteArrasto.x + (e.clientX - fotoCorteArrasto.px) * escalaTela;
  fotoCorte.y = fotoCorteArrasto.y + (e.clientY - fotoCorteArrasto.py) * escalaTela;
  limitarPosicaoFotoCorte();
  redesenharVisorFotoCorte();
});
["pointerup", "pointercancel"].forEach((ev) => fotoCorteCanvas.addEventListener(ev, () => {
  fotoCorteArrasto = null;
  fotoCorteCanvas.classList.remove("arrastando");
}));

el("foto-corte-fechar").addEventListener("click", () => {
  el("overlay-foto-corte").classList.add("hidden");
  fotoCorte.img = null;
});

el("btn-foto-corte-aplicar").addEventListener("click", async () => {
  if (!fotoCorte.img) return;
  const canvas = document.createElement("canvas");
  canvas.width = FOTO_PERFIL_TAMANHO;
  canvas.height = FOTO_PERFIL_TAMANHO;
  desenharFotoCorte(canvas, FOTO_PERFIL_TAMANHO);
  const foto = canvas.toDataURL("image/jpeg", 0.85);

  // Grava a foto na hora (endpoint só dela) — assim o topbar já troca, sem
  // depender do "Salvar" do formulário de dados pessoais.
  const btn = el("btn-foto-corte-aplicar");
  btn.disabled = true;
  try {
    const r = await fetch("/api/app-usuario/foto", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ foto }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) return alert(`Erro ao salvar a foto: ${data.error || "falha desconhecida"}`);
    fotoMinhaContaAtual = foto;
    aplicarFotoNaTelaConta(foto);
    aplicarFotoNoTopbar(foto);
    el("overlay-foto-corte").classList.add("hidden");
    fotoCorte.img = null;
  } catch (err) {
    alert(`Erro ao salvar a foto: ${String(err)}`);
  } finally {
    btn.disabled = false;
  }
});

formMinhaConta.addEventListener("submit", async (e) => {
  e.preventDefault();
  minhaContaMsg.classList.remove("hidden");
  minhaContaMsg.textContent = "Salvando...";
  minhaContaMsg.style.color = "";
  const dia = el("minha-conta-aniversario-dia").value;
  const mes = el("minha-conta-aniversario-mes").value;
  try {
    const r = await fetch("/api/app-usuario/perfil", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nome_responsavel: el("minha-conta-nome-exibicao").value.trim(),
        nome: el("minha-conta-nome").value.trim(),
        sobrenome: el("minha-conta-sobrenome").value.trim(),
        aniversario: dia && mes ? `${mes}-${dia}` : "",
        telefone_profissional: el("minha-conta-telefone").value.trim(),
        email: el("minha-conta-email").value.trim(),
        foto: fotoMinhaContaAtual,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      minhaContaMsg.textContent = data.error || "Falha ao salvar.";
      minhaContaMsg.style.color = "#b91c1c";
      return;
    }
    minhaContaMsg.textContent = "Dados salvos com sucesso.";
    aplicarFotoNoTopbar(fotoMinhaContaAtual);
    atualizarTituloMinhaConta(data.perfil);
    aplicarNomeNoTopbar(data.perfil);
  } catch (err) {
    minhaContaMsg.textContent = String(err);
    minhaContaMsg.style.color = "#b91c1c";
  }
});

