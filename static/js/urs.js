// URs por cliente (ver urs_sql.py):
//  1. Configurações > Integrações: importar a planilha de URs e vincular
//     bases SSX sem cliente a um cliente EXISTENTE (nunca cria cliente).
//  2. Ficha > Visão Geral: card "URs" (última medição + crescimento base x real).

// ---------------------------------------------------------------------------
// 1. Configurações > Integrações
// ---------------------------------------------------------------------------
let ursClientesParaVincular = null; // cache de /api/clientes pra busca do "Vincular"

function formatarNumeroUrs(n) {
  return (Number(n) || 0).toLocaleString("pt-BR");
}

function comSinalUrs(n) {
  const v = Number(n) || 0;
  return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${formatarNumeroUrs(Math.abs(v))}`;
}

function dataCurtaUrs(iso) {
  const p = String(iso || "").split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}` : "";
}

const btnImportarUrs = el("btn-importar-urs");
if (btnImportarUrs) {
  btnImportarUrs.addEventListener("click", async () => {
    const resumoEl = el("urs-importacao-resumo");
    btnImportarUrs.disabled = true;
    resumoEl.classList.remove("hidden");
    resumoEl.textContent = "Importando... (a primeira vez traz o histórico inteiro e pode levar alguns minutos)";
    try {
      const inicio = await parseJsonResponse(await fetch("/api/admin/urs/importar", { method: "POST" }));
      if (!inicio.ok) {
        resumoEl.textContent = `Erro: ${inicio.error || "falha desconhecida"}`;
        return;
      }
      // Roda em segundo plano no servidor; consulta o andamento a cada 3 s.
      let data;
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 3000));
        try {
          data = await parseJsonResponse(await fetch(`/api/admin/urs/importar/${inicio.job_id}`));
        } catch (err) {
          continue; // oscilação de rede: tenta de novo na próxima volta
        }
        if (!data.ok || data.status !== "rodando") break;
      }
      // "erro" ou "interrompido" (o servidor reiniciou durante a importação).
      if (!data.ok || data.status !== "concluido") {
        resumoEl.textContent = `${data.status === "interrompido" ? "Interrompido" : "Erro"}: ${data.error || "falha desconhecida"}`;
        return;
      }
      const { comunicacao, base, sem_cliente: semCliente } = data.resumo;
      resumoEl.textContent = "";
      const linha = document.createElement("p");
      linha.textContent = `Importação concluída: ${formatarNumeroUrs(comunicacao.gravadas)} linha(s) de comunicação e `
        + `${formatarNumeroUrs(base.gravadas)} de tamanho da base gravadas.`;
      resumoEl.appendChild(linha);
      if (semCliente.length) {
        const aviso = document.createElement("p");
        aviso.className = "urs-resumo-aviso";
        aviso.append(`${semCliente.length} base(s) SSX sem cliente vinculado. `);
        const link = document.createElement("a");
        link.href = "#urs-sem-cliente";
        link.textContent = "Ver lista";
        link.addEventListener("click", (e) => {
          e.preventDefault();
          el("urs-sem-cliente").scrollIntoView({ behavior: "smooth", block: "start" });
        });
        aviso.appendChild(link);
        resumoEl.appendChild(aviso);
      }
      ursClientesParaVincular = null;
      carregarBasesUrsSemCliente();
    } catch (err) {
      resumoEl.textContent = `Erro: ${String(err)}`;
    } finally {
      btnImportarUrs.disabled = false;
    }
  });
}

async function carregarBasesUrsSemCliente() {
  const lista = el("urs-sem-cliente-lista");
  if (!lista) return;
  lista.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    const data = await parseJsonResponse(await fetch("/api/admin/urs/sem-cliente"));
    if (!data.ok) throw new Error(data.error);
    renderBasesUrsSemCliente(lista, data.bases);
  } catch (err) {
    lista.innerHTML = "";
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = `Não foi possível carregar: ${String(err.message || err)}`;
    lista.appendChild(p);
  }
}

function renderBasesUrsSemCliente(lista, bases) {
  lista.innerHTML = "";
  if (!bases.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Todas as bases importadas estão vinculadas a um cliente.";
    lista.appendChild(p);
    return;
  }
  const table = document.createElement("table");
  table.className = "tabela-saida urs-sem-cliente-tabela";
  table.innerHTML = "<thead><tr><th>Base SSX</th><th>Linhas</th><th>Última aparição</th><th></th></tr></thead>";
  const tbody = document.createElement("tbody");
  bases.forEach((b) => {
    const tr = document.createElement("tr");
    [b.base_ssx, formatarNumeroUrs(b.linhas), formatarDataBRSimples(b.ultima_data) || b.ultima_data].forEach((txt) => {
      const td = document.createElement("td");
      td.textContent = txt;
      tr.appendChild(td);
    });
    const tdAcao = document.createElement("td");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-secondary";
    btn.textContent = "Vincular";
    btn.addEventListener("click", () => abrirBuscaVinculoUrs(tr, b.base_ssx));
    tdAcao.appendChild(btn);
    tr.appendChild(tdAcao);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  lista.appendChild(table);
}

// Linha de busca logo abaixo da base: filtra clientes existentes por nome
// ou IdCentral; clicar num resultado vincula. Uma busca aberta por vez.
async function abrirBuscaVinculoUrs(tr, baseSsx) {
  const tbody = tr.parentElement;
  tbody.querySelectorAll(".urs-vinculo-linha").forEach((l) => l.remove());
  const linha = document.createElement("tr");
  linha.className = "urs-vinculo-linha";
  const td = document.createElement("td");
  td.colSpan = 4;
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = `Buscar cliente para ${baseSsx} (nome ou IdCentral)`;
  input.className = "urs-vinculo-busca";
  const resultados = document.createElement("div");
  resultados.className = "urs-vinculo-resultados";
  const msg = document.createElement("p");
  msg.className = "placeholder";
  td.append(input, resultados, msg);
  linha.appendChild(td);
  tr.after(linha);
  input.focus();

  if (!ursClientesParaVincular) {
    msg.textContent = "Carregando clientes...";
    try {
      const data = await parseJsonResponse(await fetch("/api/clientes"));
      ursClientesParaVincular = data.ok ? data.clientes : [];
    } catch (err) {
      ursClientesParaVincular = [];
    }
    msg.textContent = "";
  }

  const normalizar = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const filtrar = () => {
    resultados.innerHTML = "";
    const termo = normalizar(input.value.trim());
    if (termo.length < 2) return;
    const achados = ursClientesParaVincular
      .filter((c) => normalizar(c.cliente).includes(termo) || normalizar(c.idcentral).includes(termo))
      .slice(0, 8);
    if (!achados.length) {
      resultados.textContent = "Nenhum cliente encontrado.";
      return;
    }
    achados.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "urs-vinculo-opcao";
      b.textContent = `${c.cliente} · ${c.idcentral}${c.base_ssx ? ` (já vinculado a ${c.base_ssx})` : ""}`;
      b.disabled = Boolean(c.base_ssx);
      b.addEventListener("click", () => vincularBaseUrs(baseSsx, c, msg));
      resultados.appendChild(b);
    });
  };
  input.addEventListener("input", filtrar);
}

async function vincularBaseUrs(baseSsx, cliente, msg) {
  msg.textContent = "Vinculando...";
  try {
    const r = await fetch("/api/admin/urs/vincular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ base_ssx: baseSsx, cliente_id: cliente.id }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      msg.textContent = `Erro: ${data.error}`;
      return;
    }
    cliente.base_ssx = baseSsx;
    carregarBasesUrsSemCliente();
  } catch (err) {
    msg.textContent = `Erro: ${String(err)}`;
  }
}

// ---------------------------------------------------------------------------
// 2. Ficha > Visão Geral: card "URs"
// ---------------------------------------------------------------------------
// Mesmo padrão de carregarWootricFicha: carrega em segundo plano depois de
// a Ficha abrir; null = carregando, "erro" = falhou.
// "tudo" = desde a primeira medição. O mesmo período vale para o gráfico
// "Evolução de URs" da seção Evolução (um seletor só para os dois).
const URS_PERIODOS = [7, 30, 90, "tudo"];
const URS_DIAS_SEM_VARIACAO = 7;
let fichaUrsAtual = null;
let fichaUrsCrescimento = null;
let fichaUrsClienteId = null;
let fichaUrsPeriodo = 30;

async function carregarUrsFicha(clienteId) {
  fichaUrsAtual = null;
  fichaUrsCrescimento = null;
  fichaUrsClienteId = clienteId;
  try {
    const [rUlt, rCresc] = await Promise.all([
      fetch(`/api/clientes/${clienteId}/urs`).then(parseJsonResponse),
      fetch(`/api/clientes/${clienteId}/urs/crescimento?dias=${fichaUrsPeriodo}`).then(parseJsonResponse),
    ]);
    if (fichaUrsClienteId !== clienteId) return;
    fichaUrsAtual = rUlt.ok ? rUlt : "erro";
    fichaUrsCrescimento = rCresc.ok ? rCresc.crescimento : "erro";
  } catch (err) {
    if (fichaUrsClienteId !== clienteId) return;
    fichaUrsAtual = "erro";
  }
  if (fichaUrsClienteId === clienteId) atualizarFichaAposSegundoPlano("urs", []);
}

async function trocarPeriodoUrsFicha(dias) {
  const clienteId = fichaUrsClienteId;
  fichaUrsPeriodo = dias;
  fichaUrsCrescimento = null;
  atualizarFichaAposSegundoPlano("urs", []);
  atualizarPeriodoEvolucaoFicha(clienteId, dias);
  try {
    const r = await parseJsonResponse(await fetch(`/api/clientes/${clienteId}/urs/crescimento?dias=${dias}`));
    if (fichaUrsClienteId !== clienteId || fichaUrsPeriodo !== dias) return;
    fichaUrsCrescimento = r.ok ? r.crescimento : "erro";
  } catch (err) {
    if (fichaUrsClienteId !== clienteId) return;
    fichaUrsCrescimento = "erro";
  }
  atualizarFichaAposSegundoPlano("urs", []);
}

function diasDesdeUrs(iso) {
  const [a, m, d] = String(iso).split("-").map(Number);
  const hoje = new Date();
  const ref = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((ref - Date.UTC(a, m - 1, d)) / 86400000);
}

// "medido em dd/mm" — com mais de 7 dias, cinza e "sem variação desde dd/mm".
function construirDataMedicaoUrs(iso) {
  const span = document.createElement("span");
  span.className = "ficha-urs-data";
  if (diasDesdeUrs(iso) > URS_DIAS_SEM_VARIACAO) {
    span.classList.add("ficha-urs-data-antiga");
    span.textContent = `sem variação desde ${dataCurtaUrs(iso)}`;
  } else {
    span.textContent = `medido em ${dataCurtaUrs(iso)}`;
  }
  return span;
}

function construirStatUrs(rotulo, valor, classe = "") {
  const box = document.createElement("div");
  box.className = `ficha-urs-stat ${classe}`.trim();
  const v = document.createElement("span");
  v.className = "ficha-urs-stat-valor";
  v.textContent = valor;
  const r = document.createElement("span");
  r.className = "ficha-urs-stat-rotulo";
  r.textContent = rotulo;
  box.append(v, r);
  return box;
}

function construirFichaUrsCard(estado) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-urs";
  const h = document.createElement("h3");
  h.textContent = "URs";
  card.appendChild(h);
  const placeholder = (texto) => {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = texto;
    card.appendChild(p);
    return card;
  };
  if (estado === null) return placeholder("Carregando...");
  if (estado === "erro") return placeholder("Não foi possível carregar as URs agora.");
  const { comunicacao: com, base } = estado;
  if (!com && !base) return placeholder("Sem medição de URs");

  if (com) {
    const topo = document.createElement("div");
    topo.className = "ficha-urs-linha-topo";
    const sub = document.createElement("span");
    sub.className = "ficha-urs-subtitulo";
    sub.textContent = "Comunicação";
    topo.append(sub, construirDataMedicaoUrs(com.data));
    card.appendChild(topo);
    const stats = document.createElement("div");
    stats.className = "ficha-urs-stats";
    // Desatualizadas negativo = mais atualizadas que o total (ex.: URs
    // apagadas no dia, o total já sem elas). Mostra como veio, com aviso.
    const pct = com.total ? (com.desatualizadas / com.total) * 100 : null;
    stats.append(
      construirStatUrs("atualizadas", formatarNumeroUrs(com.total - com.desatualizadas)),
      construirStatUrs("desatualizadas", com.desatualizadas < 0
        ? comSinalUrs(com.desatualizadas) : formatarNumeroUrs(com.desatualizadas),
        com.desatualizadas < 0 ? "negativo" : ""),
      construirStatUrs("desatualizadas (%)",
        pct === null ? "—" : `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`,
        com.desatualizadas < 0 ? "negativo" : ""),
    );
    card.appendChild(stats);
    if (com.desatualizadas < 0) {
      const aviso = document.createElement("p");
      aviso.className = "ficha-urs-aviso";
      aviso.textContent = `Mais URs atualizadas (${formatarNumeroUrs(com.total - com.desatualizadas)}) `
        + `do que o total da base (${formatarNumeroUrs(com.total)}): possível exclusão de URs nessa data.`;
      card.appendChild(aviso);
    }
  }

  if (base) {
    const linha = document.createElement("div");
    linha.className = "ficha-urs-base";
    const texto = document.createElement("span");
    texto.append(`Base: ${formatarNumeroUrs(base.qtd_atual)} URs`);
    if (base.dif_7d !== null) {
      const variacao = document.createElement("span");
      const seta = base.dif_7d > 0 ? "↑" : base.dif_7d < 0 ? "↓" : "→";
      variacao.className = `ficha-urs-variacao ${base.dif_7d > 0 ? "sobe" : base.dif_7d < 0 ? "desce" : ""}`.trim();
      variacao.textContent = ` · 7 dias ${seta} ${comSinalUrs(base.dif_7d)}`
        + (base.pct_7d !== null ? ` (${base.pct_7d.toLocaleString("pt-BR")}%)` : "");
      texto.appendChild(variacao);
    }
    linha.append(texto, construirDataMedicaoUrs(base.data));
    card.appendChild(linha);
  }

  if (com) card.appendChild(construirFichaUrsCrescimento(fichaUrsCrescimento));
  return card;
}

// Crescimento da base x crescimento real (só ur_comunicacao) — ver
// urs_sql.calcular_crescimento. Sempre "sem comunicação", nunca "vazio".
function construirFichaUrsCrescimento(c) {
  const bloco = document.createElement("div");
  bloco.className = "ficha-urs-crescimento";

  const topo = document.createElement("div");
  topo.className = "ficha-urs-linha-topo";
  const sub = document.createElement("span");
  sub.className = "ficha-urs-subtitulo";
  sub.textContent = "Crescimento da base x real";
  const seletor = document.createElement("div");
  seletor.className = "ficha-urs-periodos";
  seletor.setAttribute("role", "group");
  seletor.setAttribute("aria-label", "Período");
  URS_PERIODOS.forEach((dias) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = dias === "tudo" ? "Tudo" : `${dias} dias`;
    b.className = dias === fichaUrsPeriodo ? "ativo" : "";
    b.setAttribute("aria-pressed", String(dias === fichaUrsPeriodo));
    b.addEventListener("click", () => { if (dias !== fichaUrsPeriodo) trocarPeriodoUrsFicha(dias); });
    seletor.appendChild(b);
  });
  topo.append(sub, seletor);
  bloco.appendChild(topo);

  const aviso = (texto) => {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = texto;
    bloco.appendChild(p);
    return bloco;
  };
  if (c === null) return aviso("Carregando...");
  if (c === "erro") return aviso("Não foi possível calcular agora.");
  if (c.situacao === "dados insuficientes") return aviso("Dados insuficientes (menos de 2 medições).");

  const voltaram = c.sem_comunicacao < 0;
  const stats = document.createElement("div");
  stats.className = "ficha-urs-stats";
  stats.append(
    construirStatUrs("Base", comSinalUrs(c.crescimento_base)),
    construirStatUrs("Real", comSinalUrs(c.crescimento_real), "real"),
    voltaram
      ? construirStatUrs("Voltaram a comunicar", `+${formatarNumeroUrs(-c.sem_comunicacao)}`, "real")
      : construirStatUrs("Sem comunicação", comSinalUrs(c.sem_comunicacao), "sem-comunicacao"),
  );
  bloco.appendChild(stats);

  // Barra só com a base crescendo: real (verde) + sem comunicação (âmbar).
  if (c.crescimento_base > 0) {
    const pctVerde = Math.max(0, Math.min(100, (c.crescimento_real / c.crescimento_base) * 100));
    const barraWrap = document.createElement("div");
    barraWrap.className = "ficha-urs-barra-wrap";
    const barra = document.createElement("div");
    barra.className = "ficha-urs-barra";
    barra.setAttribute("role", "img");
    barra.setAttribute("aria-label",
      `${c.pct_real.toLocaleString("pt-BR")}% do crescimento da base é real`);
    const verde = document.createElement("span");
    verde.className = "ficha-urs-barra-real";
    verde.style.width = `${pctVerde}%`;
    const ambar = document.createElement("span");
    ambar.className = "ficha-urs-barra-sem-comunicacao";
    ambar.style.width = `${100 - pctVerde}%`;
    barra.append(verde, ambar);
    const pct = document.createElement("span");
    pct.className = "ficha-urs-pct-real";
    pct.textContent = `${c.pct_real.toLocaleString("pt-BR")}% real`;
    barraWrap.append(barra, pct);
    bloco.appendChild(barraWrap);
  }

  const legenda = document.createElement("p");
  legenda.className = "ficha-urs-legenda";
  const inicio = document.createElement("span");
  inicio.textContent = dataCurtaUrs(c.inicio_data);
  if (c.inicio_antes_da_janela) {
    inicio.className = "ficha-urs-data-antiga";
    inicio.title = `Sem medição entre ${dataCurtaUrs(c.inicio_data)} e o início do período (${dataCurtaUrs(c.janela_inicio)})`;
  }
  legenda.append(`${c.situacao.charAt(0).toUpperCase()}${c.situacao.slice(1)} · de `, inicio,
    ` a ${dataCurtaUrs(c.fim_data)}`);
  bloco.appendChild(legenda);
  return bloco;
}
