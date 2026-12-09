// --- Configurações → Integrações: tela de escolha + uma área por integração ---
// Mesmo padrão de Templates (ver CONFIG_TEMPLATES_SUBABAS em perfis-acesso.js):
// /configuracoes/integracoes = os cards; cada card abre a área dele
// (/configuracoes/integracoes/urs | /bases-sem-cliente | /api). Null = escolha.
// Sub inválido volta para a escolha (o servidor também redireciona, ver
// CONFIG_INTEGRACOES_SUBABAS em rotas/paginas.py).
const CONFIG_INTEGRACOES_SUBABAS = ["urs", "bases-sem-cliente", "api"];
let configIntegracoesSubAtual = null;

function mostrarSubIntegracoes(sub) {
  configIntegracoesSubAtual = CONFIG_INTEGRACOES_SUBABAS.includes(sub) ? sub : null;
  el("config-integracoes-inicio").classList.toggle("hidden", configIntegracoesSubAtual !== null);
  CONFIG_INTEGRACOES_SUBABAS.forEach((s) =>
    el(`config-integracoes-${s}`).classList.toggle("hidden", s !== configIntegracoesSubAtual));
  if (configIntegracoesSubAtual === "bases-sem-cliente") carregarBasesUrsSemCliente();
  if (configIntegracoesSubAtual === "api") carregarPainelApiExterna();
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
      : " — nenhuma chave configurada em API_EXTERNA_CHAVES. Toda chamada responde 503.";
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
