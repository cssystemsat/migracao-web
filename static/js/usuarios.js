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
// A sidebar de Configurações (config-nav-*) também é daqui. A tela é rota do
// React Router (frontend/src/roteador/rotas.tsx); aqui só o painel aberto,
// para o destaque da lateral e o "Voltar" (aplicarRotaNaCasca, navegacao.js).
const CONFIG_NAV = ["admin", "integracoes", "templates", "contatos", "health", "atualizacoes"];

function mostrarConfigPainel(painel, sub2 = null) {
  configPainelAtual = painel;
  configIntegracoesSubAtual = painel === "integracoes" ? sub2 : null;
  configTemplatesSubAtual = painel === "templates" ? sub2 : null;
  CONFIG_NAV.forEach((p) => el(`config-nav-${p}`)?.classList.toggle("ativo", painel === p));
}
CONFIG_NAV.forEach((p) => el(`config-nav-${p}`)?.addEventListener("click", () => irParaTela("configuracoes", { sub: p })));

// Templates de objetivos e perfis de acesso: React desde 2026-12-17
// (frontend/src/telas/configuracoes/templates/).

// --- MINHA CONTA ------------------------------------------------------------
// Tela, "Editar minha conta", foto e senha: React desde 2026-12-17
// (frontend/src/telas/minha-conta/). Aqui só o item do menu e o cargo curto
// do topbar.
el("btn-minha-conta").addEventListener("click", () => {
  appMenuDropdown.classList.add("hidden");
  irParaTela("minha-conta");
});

// Versão curta do tipo de acesso pro topbar (espaço apertado ao lado do
// avatar); a página Minha conta mostra o nome completo.
const CARGO_CURTO_POR_PERFIL = { adm: "Admin", analista: "Analista", visualizacao: "Visualização" };
el("topbar-usuario-cargo").textContent = CARGO_CURTO_POR_PERFIL[USUARIO_PERFIL_ATUAL] || "Analista";
