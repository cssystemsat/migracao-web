// ── Projetos do cliente (2026-12) ──────────────────────────────────────────
// A aba Projetos da Ficha é React desde 2026-12-21 (frontend/src/telas/
// ficha/projetos/; o cartão é o mesmo do CRM → Projetos). Aqui fica o estado
// que outras partes também mexem: a visão [Ativos | Histórico] e o projeto
// aberto (o modal "Novo projeto" e o CRM → Projetos, em crm.js, abrem um
// projeto por eles), o requisicaoProjeto do modal e o recarregar depois de
// uma escrita. Montagem em montarProjetosFichaReact (ficha.js).
// URL: /cliente/<IdCentral>/projetos?projeto=<id> abre direto um projeto.
let fichaProjetosVisao = "ativos";
let fichaProjetosClienteId = null;
let fichaProjetoAbertoId = null;
// Projeto a abrir quando a aba montar: vindo do ?projeto= da URL (F5/link
// direto — lido já no carregamento, porque a troca de aba reescreve a URL
// sem a query) ou do clique num cartão do CRM → Projetos.
let fichaProjetoPendente = (() => {
  if (!/\/projetos\/?$/.test(window.location.pathname)) return null;
  const id = Number(new URLSearchParams(window.location.search).get("projeto"));
  return id || null;
})();

async function requisicaoProjeto(url, method = "GET", body) {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "Erro ao salvar.");
  return data;
}

// Depois de qualquer escrita: relê os projetos do cliente, atualiza a
// contagem "Projetos (N)" e a Timeline (os marcos viram acontecimentos).
async function recarregarProjetosFicha(clienteId) {
  const data = await requisicaoProjeto(`/api/clientes/${clienteId}/projetos`);
  if (!fichaClienteAtual || fichaClienteAtual.implantacao?.id !== clienteId) return;
  fichaClienteAtual.projetos = data.projetos || [];
  fichaClienteAtual.implantacao.projetos_ativos = fichaClienteAtual.projetos.filter((p) => p.ativo).length;
  invalidarCacheFichaTimeline(clienteId);
  aplicarVisibilidadeAbasFicha(fichaClienteAtual);
  if (fichaAbaAtual === "projetos") mostrarFichaAba("projetos");
}

// "Novo projeto" pela Ficha (aba Projetos e menu Adicionar): o modal é React
// (window.abrirModalNovoProjeto); ao criar, vai pra aba Projetos com o
// projeto novo aberto.
function novoProjetoNaFicha(implantacao) {
  quandoIlhasReactProntas(() => window.abrirModalNovoProjeto(implantacao, async (projeto, cliente) => {
    if (fichaClienteAtual?.implantacao?.id !== cliente.id) return;
    fichaProjetoAbertoId = projeto.id;
    fichaProjetosClienteId = cliente.id;
    await recarregarProjetosFicha(cliente.id);
    if (fichaAbaAtual !== "projetos") mostrarFichaAba("projetos");
  }));
}

function sincronizarUrlProjetoFicha() {
  if (fichaAbaAtual !== "projetos" || !fichaClienteAtual) return;
  const caminho = caminhoFichaCliente(fichaClienteAtual.idcentral, "projetos");
  const alvo = caminho + (fichaProjetoAbertoId ? `?projeto=${fichaProjetoAbertoId}` : "");
  if (window.location.pathname + window.location.search !== alvo) {
    history.replaceState({ ...(history.state || {}), sub: "projetos" }, "", alvo);
  }
}

// Aba Implantação (descrição, diagnóstico de prontidão, objetivos e
// impedimentos) é React desde 2026-12-21: frontend/src/telas/ficha/implantacao/.
// O e-mail de boas-vindas (aba Ações) é React desde 2026-12-22:
// frontend/src/telas/ficha/acoes/.

// --- ABA MIGRAÇÃO DA FICHA (React desde 2026-12-21, telas/ficha/migracao/) ---
// Ativa | Histórico, acesso à plataforma de origem, resumo por modelo e o
// formulário de finalização são desenhados por AbaMigracao.tsx. Aqui fica só
// o que o cabeçalho e a montagem da aba (montarMigracaoFichaReact, ficha.js)
// usam: a sub-aba aberta (volta pra "Ativa" ao trocar de cliente), iniciar
// uma migração e recarregar a Ficha voltando pra aba.
let fichaMigracaoSubAba = "ativa";
let fichaMigracaoSubAbaClienteId = null;

async function iniciarMigracaoParaCliente(clienteId) {
  const r = await fetch(`/api/clientes/${clienteId}/migracoes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "falha desconhecida");
  return data.migracao;
}

// Recarrega a Ficha (sem trocar de tela) e volta pra aba Migração na
// sub-aba pedida — usado depois de iniciar/finalizar/cancelar.
async function recarregarFichaNaMigracao(idcentral, subAba) {
  const rf = await fetch(`/api/ficha/${encodeURIComponent(idcentral)}`);
  const dataFicha = await parseJsonResponse(rf);
  if (!dataFicha.ok) return;
  fichaClienteAtual = dataFicha;
  fichaClienteCache.set(idcentral, dataFicha);
  aplicarVisibilidadeAbasFicha(dataFicha);
  // Cabeçalho também muda (tag "Migração" some quando não há mais ativa).
  montarCabecalhoFichaReact(dataFicha);
  fichaMigracaoSubAba = subAba;
  mostrarFichaAba("migracao");
}

// Confirma e inicia uma migração nova (botão do cabeçalho e da aba Migração).
async function iniciarMigracaoNaFicha(implantacao) {
  if (!confirm(`Iniciar uma nova migração para "${implantacao.cliente}"?`)) return;
  try {
    await iniciarMigracaoParaCliente(implantacao.id);
    await recarregarFichaNaMigracao(implantacao.idcentral, "ativa");
  } catch (err) {
    alert(`Erro ao iniciar migração: ${String(err.message || err)}`);
  }
}
