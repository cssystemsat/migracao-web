// --- Configurações → Integrações: tela de escolha + uma área por integração ---
// Mesmo padrão de Templates (ver CONFIG_TEMPLATES_SUBABAS em perfis-acesso.js):
// /configuracoes/integracoes = os cards; cada card abre a área dele
// (/configuracoes/integracoes/urs | /bases-sem-cliente | /api | /radar). Null = escolha.
// Sub inválido volta para a escolha (o servidor também redireciona, ver
// CONFIG_INTEGRACOES_SUBABAS em rotas/paginas.py).
const CONFIG_INTEGRACOES_SUBABAS = ["urs", "bases-sem-cliente", "api", "radar"];
// Abas da área API (/configuracoes/integracoes/api/<aba>); a primeira é a
// padrão. Mesma lista do servidor (CONFIG_API_ABAS em rotas/paginas.py).
const CONFIG_API_ABAS = ["documentacao", "chaves"];
const CONFIG_API_ABAS_ROTULOS = [["documentacao", "Documentação", "menu_book"], ["chaves", "Chaves", "key"]];
let configIntegracoesSubAtual = null;
let configApiAbaAtual = null;

function mostrarSubIntegracoes(sub, aba) {
  configIntegracoesSubAtual = CONFIG_INTEGRACOES_SUBABAS.includes(sub) ? sub : null;
  el("config-integracoes-inicio").classList.toggle("hidden", configIntegracoesSubAtual !== null);
  CONFIG_INTEGRACOES_SUBABAS.forEach((s) =>
    el(`config-integracoes-${s}`).classList.toggle("hidden", s !== configIntegracoesSubAtual));
  if (configIntegracoesSubAtual === "bases-sem-cliente") carregarBasesUrsSemCliente();
  if (configIntegracoesSubAtual === "radar") {
    quandoIlhasReactProntas(() => window.montarPainelRadar?.(el("config-integracoes-radar")));
  }
  if (configIntegracoesSubAtual === "api") mostrarAbaApi(aba);
  else esconderChaveNovaApi();
}

// Barra de abas = componente padrão construirAbasNavegador (ficha.js).
function mostrarAbaApi(aba) {
  configApiAbaAtual = CONFIG_API_ABAS.includes(aba) ? aba : CONFIG_API_ABAS[0];
  const barra = el("config-api-abas");
  barra.innerHTML = "";
  barra.appendChild(construirAbasNavegador(CONFIG_API_ABAS_ROTULOS, configApiAbaAtual, (nova) =>
    irParaTela("configuracoes", { sub: "integracoes", sub2: "api", sub3: nova })));
  CONFIG_API_ABAS.forEach((a) => el(`config-api-aba-${a}`).classList.toggle("hidden", a !== configApiAbaAtual));
  if (configApiAbaAtual === "documentacao") { esconderChaveNovaApi(); carregarPainelApiExterna(); }
  if (configApiAbaAtual === "chaves") carregarChavesApi();
}

document.querySelectorAll("[data-sub-integracoes]").forEach((card) => {
  card.addEventListener("click", () =>
    irParaTela("configuracoes", { sub: "integracoes", sub2: card.dataset.subIntegracoes }));
});

// --- Área API: documentação lida de GET /api/admin/api-externa ---------------
// O endpoint devolve só os NOMES dos sistemas com chave, nunca as chaves.
function exemploCurlApiExterna(base) {
  return `curl -H "Authorization: Bearer <SUA_CHAVE>" \\\n  "${window.location.origin}${base}/clientes?fase=ongoing"`;
}

el("api-externa-curl").textContent = exemploCurlApiExterna("/api/externa/v1");

el("api-externa-copiar").addEventListener("click", async () => {
  const botao = el("api-externa-copiar");
  try {
    await navigator.clipboard.writeText(el("api-externa-curl").textContent);
    botao.textContent = "Copiado";
  } catch (e) {
    botao.textContent = "Não foi possível copiar";
  }
  setTimeout(() => { botao.textContent = "Copiar"; }, 2000);
});

async function carregarPainelApiExterna() {
  const status = el("api-externa-status");
  const corpoCampos = el("api-externa-campos");
  status.textContent = "Carregando…";
  status.className = "api-externa-status";
  corpoCampos.innerHTML = "";
  try {
    const data = await parseJsonResponse(await fetch("/api/admin/api-externa"));
    if (!data.ok) throw new Error(data.error || "Falha ao carregar.");

    status.textContent = "";
    status.classList.add(data.ligada ? "ligada" : "desligada");
    const titulo = document.createElement("strong");
    titulo.textContent = data.ligada ? "API ligada" : "API desligada";
    const detalhe = document.createElement("span");
    detalhe.textContent = data.ligada
      ? ` — sistemas com acesso: ${data.sistemas.join(", ")}.`
      : " — nenhuma chave ativa (nem na aba Chaves, nem na variável do Render). Toda chamada responde 503.";
    status.append(titulo, detalhe);

    el("api-externa-base").textContent = data.base;
    el("api-externa-curl").textContent = exemploCurlApiExterna(data.base);

    data.campos.forEach((c) => {
      const tr = document.createElement("tr");
      const tdCampo = document.createElement("td");
      const code = document.createElement("code");
      code.textContent = c.campo;
      tdCampo.appendChild(code);
      const tdTipo = document.createElement("td");
      tdTipo.textContent = c.tipo;
      const tdDesc = document.createElement("td");
      tdDesc.textContent = c.descricao;
      tr.append(tdCampo, tdTipo, tdDesc);
      corpoCampos.appendChild(tr);
    });
  } catch (err) {
    status.textContent = `Não foi possível carregar: ${String(err.message || err)}`;
  }
}

// --- Aba Chaves: lista, criar (chave mostrada UMA vez) e revogar -------------
// A chave só existe na resposta de criação: fica no <pre> até "Já copiei" e
// some ao sair da aba. Nenhum outro endpoint devolve chave.
function formatarDataHoraApi(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}

function mostrarMensagemChavesApi(texto, erro = false) {
  const msg = el("api-chaves-mensagem");
  msg.textContent = texto;
  msg.classList.toggle("hidden", !texto);
  msg.classList.toggle("erro", erro);
}

function esconderChaveNovaApi() {
  el("api-chaves-nova-valor").textContent = "";
  el("api-chaves-nova").classList.add("hidden");
}

function celulaTexto(texto, classe) {
  const td = document.createElement("td");
  td.textContent = texto;
  if (classe) td.className = classe;
  return td;
}

function linhaChaveApi(c) {
  const tr = document.createElement("tr");
  if (!c.ativa) tr.classList.add("api-chave-revogada");
  tr.appendChild(celulaTexto(c.nome));
  const tdPrefixo = document.createElement("td");
  const code = document.createElement("code");
  code.textContent = `${c.prefixo}…`;
  tdPrefixo.appendChild(code);
  tr.appendChild(tdPrefixo);
  const variavel = c.origem === "variavel";
  tr.appendChild(celulaTexto(variavel ? "—" : (c.criada_por || "—")));
  tr.appendChild(celulaTexto(variavel ? "—" : formatarDataHoraApi(c.criada_em)));
  tr.appendChild(celulaTexto(variavel ? "não registrado" : (formatarDataHoraApi(c.ultimo_uso_em) || "nunca usada")));

  const tdSituacao = document.createElement("td");
  const selo = document.createElement("span");
  selo.className = `api-chave-selo ${c.ativa ? "ativa" : "revogada"}`;
  selo.textContent = c.ativa ? "Ativa" : "Revogada";
  tdSituacao.appendChild(selo);
  const detalhes = [];
  if (variavel) detalhes.push("da variável do Render (somente leitura)");
  if (!c.ativa && c.revogada_em) {
    detalhes.push(`em ${formatarDataHoraApi(c.revogada_em)}${c.revogada_por ? ` por ${c.revogada_por}` : ""}`);
  }
  if (c.tambem_na_variavel || c.tambem_no_banco) {
    detalhes.push("Mesmo nome na tela e na variável do Render: as duas chaves funcionam "
      + "até você tirar este nome de API_EXTERNA_CHAVES.");
  }
  detalhes.forEach((texto) => {
    const p = document.createElement("small");
    p.className = "api-chave-detalhe" + (texto.startsWith("Mesmo nome") ? " api-chave-conflito" : "");
    p.textContent = texto;
    tdSituacao.appendChild(p);
  });
  tr.appendChild(tdSituacao);

  const tdAcao = document.createElement("td");
  if (c.ativa && !variavel) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-secondary";
    btn.textContent = "Revogar";
    btn.addEventListener("click", () => revogarChaveApi(c, btn));
    tdAcao.appendChild(btn);
  }
  tr.appendChild(tdAcao);
  return tr;
}

// Ao entrar na aba: limpa mensagem e chave recém-criada e carrega a lista.
async function carregarChavesApi() {
  esconderChaveNovaApi();
  mostrarMensagemChavesApi("");
  el("api-chaves-status").textContent = "Carregando…";
  el("api-chaves-lista").innerHTML = "";
  await recarregarListaChavesApi();
}

// Só a lista (depois de criar/revogar, sem esconder a chave recém-criada).
async function recarregarListaChavesApi() {
  const corpo = el("api-chaves-lista");
  try {
    const data = await parseJsonResponse(await fetch("/api/admin/api-externa/chaves"));
    if (!data.ok) throw new Error(data.error || "Falha ao carregar.");
    corpo.innerHTML = "";
    el("api-chaves-status").textContent = data.chaves.length ? "" : "Nenhuma chave criada ainda.";
    data.chaves.forEach((c) => corpo.appendChild(linhaChaveApi(c)));
  } catch (err) {
    el("api-chaves-status").textContent = `Não foi possível carregar: ${String(err.message || err)}`;
  }
}

el("api-chaves-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const campo = el("api-chaves-nome");
  const botao = el("api-chaves-criar");
  const nome = campo.value.trim();
  if (!nome) { mostrarMensagemChavesApi("Informe o nome do sistema.", true); campo.focus(); return; }
  botao.disabled = true;
  mostrarMensagemChavesApi("");
  esconderChaveNovaApi();
  try {
    const data = await parseJsonResponse(await fetch("/api/admin/api-externa/chaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome }),
    }));
    if (!data.ok) throw new Error(data.error || "Falha ao criar a chave.");
    campo.value = "";
    el("api-chaves-nova-titulo").textContent = `Chave criada para "${data.item.nome}".`;
    el("api-chaves-nova-valor").textContent = data.chave;
    el("api-chaves-nova").classList.remove("hidden");
    await recarregarListaChavesApi();
  } catch (err) {
    mostrarMensagemChavesApi(String(err.message || err), true);
  } finally {
    botao.disabled = false;
  }
});

el("api-chaves-nova-copiar").addEventListener("click", async () => {
  const botao = el("api-chaves-nova-copiar");
  try {
    await navigator.clipboard.writeText(el("api-chaves-nova-valor").textContent);
    botao.textContent = "Copiado";
  } catch (e) {
    botao.textContent = "Não foi possível copiar";
  }
  setTimeout(() => { botao.textContent = "Copiar"; }, 2000);
});

el("api-chaves-nova-fechar").addEventListener("click", esconderChaveNovaApi);

async function revogarChaveApi(c, botao) {
  if (!confirm(`Revogar a chave de "${c.nome}" (${c.prefixo}…)?\n\nO sistema perde o acesso na hora. Não dá para desfazer: para voltar, crie uma chave nova.`)) return;
  botao.disabled = true;
  try {
    const data = await parseJsonResponse(await fetch(`/api/admin/api-externa/chaves/${c.id}/revogar`, { method: "POST" }));
    if (!data.ok) throw new Error(data.error || "Falha ao revogar.");
    mostrarMensagemChavesApi(`Chave de "${c.nome}" revogada.`);
    await recarregarListaChavesApi();
  } catch (err) {
    mostrarMensagemChavesApi(String(err.message || err), true);
    botao.disabled = false;
  }
}
