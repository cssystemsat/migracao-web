// Configurações → Contatos ativos (prazos, metas e pesos da urgência).
// O botão de contato (modal "Registrar contato" e "Últimos contatos") virou
// React em 2026-12-15: frontend/src/telas/contatos/BotaoContato.tsx (a
// Ficha usa pela ponte window.montarBotaoContato).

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
