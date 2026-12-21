// ── Projetos do cliente (2026-12) ──────────────────────────────────────────
// Aba Projetos da Ficha: seletor [Ativos | Histórico (N)] (troca de
// visualização, não sub-aba — regra de 2026-12-04), cartões dos projetos e
// o detalhe de um projeto (Dados, Etapas, Histórico do projeto). Encerrado
// (concluído/cancelado) é só leitura, com "Reabrir". O cartão
// (construirCardProjeto) é o mesmo do CRM → Projetos.
// URL: /cliente/<IdCentral>/projetos?projeto=<id> abre direto um projeto.
const PROJETO_STATUS_LABELS = {
  planejado: "Planejado",
  em_andamento: "Em andamento",
  paralisado: "Paralisado",
  concluido: "Concluído",
  cancelado: "Cancelado",
};
const PROJETO_STATUS_ATIVOS = ["planejado", "em_andamento", "paralisado"];
const PROJETO_ETAPA_ESTADOS = [["pendente", "Pendente"], ["em_andamento", "Em andamento"], ["concluido", "Concluído"]];
const FICHA_PROJETOS_VISOES = (totalHistorico) => [
  ["ativos", "Ativos"],
  ["historico", `Histórico${totalHistorico ? ` (${totalHistorico})` : ""}`],
];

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

function seloStatusProjeto(status) {
  const selo = document.createElement("span");
  selo.className = `proj-selo proj-selo-${status}`;
  selo.textContent = PROJETO_STATUS_LABELS[status] || status;
  return selo;
}

function textoPrazoProjeto(p) {
  if (!p.prazo) return "Sem prazo";
  return formatarDataBRSimples(p.prazo) || p.prazo;
}

function construirBarraProgressoProjeto(p) {
  const wrap = document.createElement("div");
  wrap.className = "proj-progresso";
  const topo = document.createElement("div");
  topo.className = "proj-progresso-topo";
  const rotulo = document.createElement("span");
  rotulo.textContent = "Progresso";
  const valor = document.createElement("strong");
  valor.textContent = `${p.progresso}%`;
  topo.append(rotulo, valor);
  const barra = document.createElement("span");
  barra.className = "ficha-objetivo-progresso-barra";
  const fill = document.createElement("span");
  fill.className = "ficha-objetivo-progresso-barra-fill";
  fill.style.width = `${p.progresso}%`;
  barra.appendChild(fill);
  wrap.append(topo, barra);
  return wrap;
}

// Cartão de um projeto — Ficha (sem dados do cliente) e CRM → Projetos
// (`comCliente`: nome do cliente, fase, CSM e Comercial).
function construirCardProjeto(p, { comCliente = false, aoAbrir } = {}) {
  const card = document.createElement("article");
  card.className = "proj-card" + (p.ativo ? "" : " encerrado");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.addEventListener("click", () => aoAbrir && aoAbrir(p));
  card.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && aoAbrir) { e.preventDefault(); aoAbrir(p); }
  });

  const topo = document.createElement("div");
  topo.className = "proj-card-topo";
  const titulo = document.createElement("h4");
  titulo.className = "proj-card-titulo";
  titulo.textContent = p.titulo;
  topo.appendChild(titulo);
  topo.appendChild(seloStatusProjeto(p.status));
  card.appendChild(topo);

  const c = p.cliente;
  if (comCliente && c) {
    const nome = document.createElement("p");
    nome.className = "proj-card-cliente";
    nome.textContent = c.cliente || c.idcentral;
    card.appendChild(nome);
  }

  const selos = document.createElement("div");
  selos.className = "proj-card-selos";
  if (comCliente && c) {
    const fase = document.createElement("span");
    fase.className = "proj-selo proj-selo-fase";
    fase.textContent = faseExibida(c) || "—";
    selos.appendChild(fase);
  }
  if (p.sem_movimentacao) {
    const parado = document.createElement("span");
    parado.className = "proj-selo proj-selo-alerta";
    parado.textContent = `Sem movimentação há ${p.dias_sem_movimentacao} dias`;
    selos.appendChild(parado);
  }
  if (selos.childElementCount) card.appendChild(selos);

  const info = document.createElement("dl");
  info.className = "proj-card-info";
  const linha = (rotulo, valor, classe) => {
    const dt = document.createElement("dt");
    dt.textContent = rotulo;
    const dd = document.createElement("dd");
    dd.textContent = valor === null || valor === undefined || valor === "" ? "—" : String(valor);
    if (classe) dd.className = classe;
    info.append(dt, dd);
  };
  if (comCliente && c) {
    linha("CSM", responsavelExibido(c));
    linha("Comercial", c.vendedor);
  }
  linha("Prazo", textoPrazoProjeto(p), p.prazo_vencido ? "proj-prazo-vencido" : "");
  linha("Placas", p.qtd_placas);
  if (!p.ativo) linha("Encerrado em", formatarDataBRSimples(p.data_fim) || p.data_fim);
  card.appendChild(info);

  if (p.status === "paralisado" && p.motivo_parado) {
    const motivo = document.createElement("p");
    motivo.className = "proj-card-motivo";
    motivo.textContent = `Parado: ${p.motivo_parado}`;
    card.appendChild(motivo);
  }
  card.appendChild(construirBarraProgressoProjeto(p));
  return card;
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

function sincronizarUrlProjetoFicha() {
  if (fichaAbaAtual !== "projetos" || !fichaClienteAtual) return;
  const caminho = caminhoFichaCliente(fichaClienteAtual.idcentral, "projetos");
  const alvo = caminho + (fichaProjetoAbertoId ? `?projeto=${fichaProjetoAbertoId}` : "");
  if (window.location.pathname + window.location.search !== alvo) {
    history.replaceState({ ...(history.state || {}), sub: "projetos" }, "", alvo);
  }
}

function abrirProjetoNaFicha(projetoId) {
  fichaProjetoAbertoId = projetoId;
  mostrarFichaAba("projetos");
  window.scrollTo({ top: 0 });
}

function construirFichaProjetos(implantacao, projetos) {
  const wrap = document.createElement("div");
  wrap.className = "proj-ficha";
  if (!implantacao) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Esse cliente não tem cadastro — não há projetos pra mostrar.";
    wrap.appendChild(p);
    return wrap;
  }
  // Trocou de cliente: volta pra lista de ativos (ou abre o projeto pedido).
  if (fichaProjetosClienteId !== implantacao.id) {
    fichaProjetosClienteId = implantacao.id;
    fichaProjetosVisao = "ativos";
    fichaProjetoAbertoId = null;
  }
  if (fichaProjetoPendente) {
    fichaProjetoAbertoId = fichaProjetoPendente;
    fichaProjetoPendente = null;
  }
  const lista = projetos || [];
  const aberto = fichaProjetoAbertoId ? lista.find((p) => p.id === fichaProjetoAbertoId) : null;
  if (fichaProjetoAbertoId && !aberto) fichaProjetoAbertoId = null;
  queueMicrotask(sincronizarUrlProjetoFicha);
  if (aberto) {
    wrap.appendChild(construirDetalheProjeto(implantacao, aberto));
    return wrap;
  }

  const ativos = lista.filter((p) => p.ativo);
  const encerrados = lista.filter((p) => !p.ativo);
  const topo = document.createElement("div");
  topo.className = "proj-ficha-topo";
  topo.appendChild(construirSeletorSegmentadoFicha(FICHA_PROJETOS_VISOES(encerrados.length), fichaProjetosVisao, (chave) => {
    fichaProjetosVisao = chave;
    mostrarFichaAba("projetos");
  }, "Projetos ativos ou histórico"));
  if (USUARIO_PERFIL_ATUAL !== "visualizacao") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-primary";
    btn.textContent = "+ Novo projeto";
    btn.addEventListener("click", () => abrirModalNovoProjeto(implantacao));
    topo.appendChild(btn);
  }
  wrap.appendChild(topo);

  const visiveis = fichaProjetosVisao === "historico" ? encerrados : ativos;
  if (!visiveis.length) {
    const vazio = document.createElement("div");
    vazio.className = "ficha-painel";
    vazio.appendChild(construirFichaHistoricoVazio(
      fichaProjetosVisao === "historico" ? "Nenhum projeto encerrado" : "Nenhum projeto ativo",
      fichaProjetosVisao === "historico"
        ? "Projetos concluídos ou cancelados aparecem aqui."
        : (encerrados.length
          ? `Os projetos encerrados (${encerrados.length}) estão em Histórico.`
          : "Esse cliente ainda não tem projetos."),
    ));
    wrap.appendChild(vazio);
    return wrap;
  }
  const grade = document.createElement("div");
  grade.className = "proj-grade";
  visiveis.forEach((p) => grade.appendChild(construirCardProjeto(p, { aoAbrir: (x) => abrirProjetoNaFicha(x.id) })));
  wrap.appendChild(grade);
  return wrap;
}

function construirKpiProjeto(rotulo, valor, classe) {
  const item = document.createElement("div");
  item.className = "proj-kpi" + (classe ? ` ${classe}` : "");
  const v = document.createElement("strong");
  v.textContent = valor;
  const r = document.createElement("span");
  r.textContent = rotulo;
  item.append(v, r);
  return item;
}

async function executarAcaoProjeto(btn, clienteId, fn) {
  btn.disabled = true;
  try {
    await fn();
    await recarregarProjetosFicha(clienteId);
  } catch (err) {
    alert(String(err.message || err));
    btn.disabled = false;
  }
}

function criarBotaoProjeto(texto, classe, aoClicar) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = classe;
  btn.textContent = texto;
  btn.addEventListener("click", () => aoClicar(btn));
  return btn;
}

function construirDetalheProjeto(implantacao, p) {
  const operador = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const podeEditar = operador && p.ativo;
  const base = `/api/clientes/${implantacao.id}/projetos/${p.id}`;
  const executar = (btn, fn) => executarAcaoProjeto(btn, implantacao.id, fn);
  const wrap = document.createElement("div");
  wrap.className = "proj-detalhe";

  // Cabeçalho: voltar + título + selo + ações.
  const topo = document.createElement("div");
  topo.className = "proj-detalhe-topo";
  topo.appendChild(criarBotaoProjeto("← Projetos", "btn-secondary", () => {
    fichaProjetosVisao = p.ativo ? "ativos" : "historico";
    fichaProjetoAbertoId = null;
    mostrarFichaAba("projetos");
  }));
  const titulo = document.createElement("h3");
  titulo.className = "proj-detalhe-titulo";
  titulo.textContent = p.titulo;
  topo.append(titulo, seloStatusProjeto(p.status));

  const acoes = document.createElement("div");
  acoes.className = "proj-detalhe-acoes";
  if (operador && p.ativo) {
    acoes.appendChild(criarBotaoProjeto("Concluir projeto", "btn-primary", (btn) => {
      if (!confirm(`Concluir o projeto "${p.titulo}"? Ele vai pro Histórico e fica só leitura.`)) return;
      executar(btn, () => requisicaoProjeto(`${base}/encerrar`, "POST", { status: "concluido" }));
    }));
    acoes.appendChild(criarBotaoProjeto("Cancelar projeto", "btn-secondary", (btn) => {
      const motivo = prompt(`Cancelar o projeto "${p.titulo}"? Ele vai pro Histórico (nada é apagado).\n\nMotivo do cancelamento (opcional):`);
      if (motivo === null) return;
      executar(btn, () => requisicaoProjeto(`${base}/encerrar`, "POST", { status: "cancelado", motivo }));
    }));
  } else if (operador) {
    acoes.appendChild(criarBotaoProjeto("Reabrir", "btn-primary", (btn) => {
      if (!confirm(`Reabrir o projeto "${p.titulo}"? Ele volta como Em andamento.`)) return;
      executar(btn, async () => {
        await requisicaoProjeto(`${base}/reabrir`, "POST");
        fichaProjetosVisao = "ativos";
      });
    }));
  }
  if (USUARIO_PERFIL_ATUAL === "adm") {
    const excluir = criarBotaoProjeto("Excluir", "btn-secondary proj-btn-excluir", (btn) => {
      if (!confirm(`Excluir DE VEZ o projeto "${p.titulo}"? Use só pra cadastro feito por engano — o normal é cancelar.`)) return;
      executar(btn, async () => {
        await requisicaoProjeto(base, "DELETE");
        fichaProjetoAbertoId = null;
      });
    });
    excluir.title = "Só administrador. No uso normal, cancele em vez de excluir.";
    acoes.appendChild(excluir);
  }
  topo.appendChild(acoes);
  wrap.appendChild(topo);

  if (!p.ativo) {
    const aviso = document.createElement("p");
    aviso.className = "proj-aviso-encerrado";
    aviso.textContent = `Projeto ${PROJETO_STATUS_LABELS[p.status].toLowerCase()} em ${formatarDataBRSimples(p.data_fim) || p.data_fim || "?"} — só leitura. Pra alterar, reabra.`;
    wrap.appendChild(aviso);
  }

  // KPIs: Progresso / Etapas / Prazo (+ Sem movimentação, se for o caso).
  const kpis = document.createElement("div");
  kpis.className = "proj-kpis";
  kpis.append(
    construirKpiProjeto("Progresso", `${p.progresso}%`),
    construirKpiProjeto("Etapas", `${p.etapas_concluidas}/${p.etapas_total}`),
    construirKpiProjeto(p.prazo_vencido ? "Prazo vencido" : "Prazo", textoPrazoProjeto(p), p.prazo_vencido ? "alerta" : ""),
  );
  if (p.sem_movimentacao) kpis.appendChild(construirKpiProjeto("Sem movimentação", `${p.dias_sem_movimentacao} dias`, "alerta"));
  wrap.appendChild(kpis);

  wrap.appendChild(construirDadosProjeto(implantacao, p, podeEditar, base));
  wrap.appendChild(construirEtapasProjeto(implantacao, p, podeEditar, base));
  wrap.appendChild(construirHistoricoProjeto(base));
  return wrap;
}

function campoProjeto(rotulo, input, classe) {
  const label = document.createElement("label");
  label.className = "proj-campo" + (classe ? ` ${classe}` : "");
  const span = document.createElement("span");
  span.className = "proj-campo-rotulo";
  span.textContent = rotulo;
  label.append(span, input);
  return label;
}

function inputProjeto(tipo, valor, disabled, attrs = {}) {
  const input = document.createElement(tipo === "textarea" ? "textarea" : "input");
  if (tipo !== "textarea") input.type = tipo;
  else input.rows = 3;
  input.value = valor === null || valor === undefined ? "" : String(valor);
  input.disabled = disabled;
  Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
  return input;
}

function formatarDataHoraProjeto(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function construirDadosProjeto(implantacao, p, podeEditar, base) {
  const sec = document.createElement("section");
  sec.className = "ficha-painel proj-dados";
  const h = document.createElement("h3");
  h.textContent = "Dados do projeto";
  sec.appendChild(h);

  const ro = !podeEditar;
  const titulo = inputProjeto("text", p.titulo, ro, { maxlength: "200" });
  const placas = inputProjeto("number", p.qtd_placas, ro, { min: "0" });
  const hardware = inputProjeto("text", p.hardware, ro, { maxlength: "200" });
  const prazo = inputProjeto("date", p.prazo, ro);
  const status = document.createElement("select");
  status.disabled = ro;
  (p.ativo ? PROJETO_STATUS_ATIVOS : [p.status]).forEach((s) => {
    const o = document.createElement("option");
    o.value = s;
    o.textContent = PROJETO_STATUS_LABELS[s];
    o.selected = s === p.status;
    status.appendChild(o);
  });
  const oQueFalta = inputProjeto("textarea", p.o_que_falta, ro);
  const motivo = inputProjeto("textarea", p.motivo_parado, ro);
  const anotacoes = inputProjeto("textarea", p.anotacoes, ro);

  const grade = document.createElement("div");
  grade.className = "proj-dados-grade";
  const campoMotivo = campoProjeto("Por que parou", motivo, "largo");
  grade.append(
    campoProjeto("Título", titulo, "largo"),
    campoProjeto("Estado atual", status),
    campoProjeto("Quantidade de placas", placas),
    campoProjeto("Hardware", hardware),
    campoProjeto("Prazo", prazo),
    campoProjeto("O que falta", oQueFalta, "largo"),
    campoMotivo,
    campoProjeto("Anotações gerais", anotacoes, "largo"),
  );
  sec.appendChild(grade);
  // "Por que parou" só aparece quando faz sentido (paralisado, ou já tem texto).
  const atualizarMotivo = () => {
    const paralisado = status.value === "paralisado";
    campoMotivo.classList.toggle("hidden", !paralisado && !motivo.value.trim());
    campoMotivo.querySelector(".proj-campo-rotulo").textContent = paralisado ? "Por que parou *" : "Por que parou";
  };
  status.addEventListener("change", atualizarMotivo);
  atualizarMotivo();

  const meta = document.createElement("p");
  meta.className = "proj-meta";
  const criado = p.criado_em ? formatarDataHoraProjeto(p.criado_em) : "";
  const atualizado = p.atualizado_em ? formatarDataHoraProjeto(p.atualizado_em) : "";
  meta.textContent = `Criado${p.criado_por_nome ? ` por ${p.criado_por_nome}` : ""}${criado ? ` em ${criado}` : ""}`
    + ` · Início ${formatarDataBRSimples(p.data_inicio) || "—"}`
    + (atualizado ? ` · Última mudança ${atualizado}${p.atualizado_por_nome ? ` (${p.atualizado_por_nome})` : ""}` : "");
  sec.appendChild(meta);

  if (podeEditar) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-acoes";
    acoes.appendChild(criarBotaoProjeto("Salvar dados", "btn-primary", (btn) => {
      if (status.value === "paralisado" && !motivo.value.trim()) {
        alert("Informe por que o projeto parou.");
        motivo.focus();
        return;
      }
      executarAcaoProjeto(btn, implantacao.id, () => requisicaoProjeto(base, "PUT", {
        titulo: titulo.value, status: status.value, qtd_placas: placas.value,
        hardware: hardware.value, prazo: prazo.value, o_que_falta: oQueFalta.value,
        motivo_parado: motivo.value, anotacoes: anotacoes.value,
      }));
    }));
    sec.appendChild(acoes);
  }
  return sec;
}

function construirEtapasProjeto(implantacao, p, podeEditar, base) {
  const sec = document.createElement("section");
  sec.className = "ficha-painel proj-etapas";
  const h = document.createElement("h3");
  h.textContent = "Acompanhamento por etapas";
  sec.appendChild(h);
  const executar = (btn, fn) => executarAcaoProjeto(btn, implantacao.id, fn);

  if (!p.etapas.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhuma etapa.";
    sec.appendChild(vazio);
  }
  p.etapas.forEach((e, idx) => {
    const linha = document.createElement("div");
    linha.className = `proj-etapa estado-${e.estado}`;
    const num = document.createElement("span");
    num.className = "proj-etapa-num";
    num.textContent = String(idx + 1);
    const nome = inputProjeto("text", e.nome, !podeEditar, { maxlength: "200", "aria-label": "Nome da etapa" });
    nome.classList.add("proj-etapa-nome");
    const estado = document.createElement("select");
    estado.disabled = !podeEditar;
    estado.setAttribute("aria-label", "Estado da etapa");
    PROJETO_ETAPA_ESTADOS.forEach(([v, r]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = r;
      o.selected = v === e.estado;
      estado.appendChild(o);
    });
    const data = inputProjeto("date", e.data, !podeEditar, { "aria-label": "Data da etapa" });
    const obs = inputProjeto("text", e.observacao, !podeEditar, { placeholder: "Observação", "aria-label": "Observação" });
    obs.classList.add("proj-etapa-obs");
    linha.append(num, nome, estado, data, obs);
    if (podeEditar) {
      linha.appendChild(criarBotaoProjeto("Salvar", "btn-secondary", (btn) => executar(btn, () => requisicaoProjeto(`${base}/etapas/${e.id}`, "PUT", {
        nome: nome.value, estado: estado.value, data: data.value, observacao: obs.value,
      }))));
      const excluir = criarBotaoProjeto("", "btn-secondary proj-etapa-excluir", (btn) => {
        if (!confirm(`Excluir a etapa "${e.nome}"?`)) return;
        executar(btn, () => requisicaoProjeto(`${base}/etapas/${e.id}`, "DELETE"));
      });
      excluir.title = "Excluir etapa";
      excluir.setAttribute("aria-label", "Excluir etapa");
      excluir.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">delete</span>';
      linha.appendChild(excluir);
    } else if (e.concluida_em) {
      const quando = document.createElement("span");
      quando.className = "proj-etapa-quando";
      quando.textContent = `Concluída em ${formatarDataHoraProjeto(e.concluida_em)}`;
      linha.appendChild(quando);
    }
    sec.appendChild(linha);
  });

  if (podeEditar) {
    const nova = document.createElement("form");
    nova.className = "proj-etapa-nova";
    const nome = inputProjeto("text", "", false, { placeholder: "Nome da nova etapa", maxlength: "200", "aria-label": "Nome da nova etapa", required: "" });
    const data = inputProjeto("date", "", false, { "aria-label": "Data da nova etapa" });
    const btn = document.createElement("button");
    btn.type = "submit";
    btn.className = "btn-secondary";
    btn.textContent = "+ Adicionar etapa";
    nova.append(nome, data, btn);
    nova.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (!nome.value.trim()) return;
      executar(btn, () => requisicaoProjeto(`${base}/etapas`, "POST", { nome: nome.value, data: data.value }));
    });
    sec.appendChild(nova);
  }
  return sec;
}

// Linha do tempo do projeto = log de auditoria (quem, quando, antes → depois).
function construirHistoricoProjeto(base) {
  const sec = document.createElement("section");
  sec.className = "ficha-painel proj-historico";
  const h = document.createElement("h3");
  h.textContent = "Histórico do projeto";
  sec.appendChild(h);
  const lista = document.createElement("ol");
  lista.className = "proj-historico-lista";
  const aviso = (texto) => {
    lista.innerHTML = "";
    const li = document.createElement("li");
    li.className = "placeholder";
    li.textContent = texto;
    lista.appendChild(li);
  };
  aviso("Carregando...");
  sec.appendChild(lista);
  requisicaoProjeto(`${base}/historico`)
    .then((data) => {
      const itens = data.historico || [];
      if (!itens.length) { aviso("Nenhum registro."); return; }
      lista.innerHTML = "";
      itens.forEach((log) => {
        const li = document.createElement("li");
        li.className = "proj-historico-item";
        const cab = document.createElement("div");
        cab.className = "proj-historico-cab";
        const t = document.createElement("strong");
        t.textContent = log.titulo || log.acao;
        const quem = document.createElement("span");
        quem.textContent = `${formatarDataHoraProjeto(log.timestamp)}${log.usuario_nome ? ` · ${log.usuario_nome}` : ""}`;
        cab.append(t, quem);
        li.appendChild(cab);
        // Na criação, só os campos preenchidos (o "de" é sempre vazio).
        const mudancas = (log.mudancas || []).filter((m) => log.acao !== "criar" || m.valor_para);
        if (mudancas.length) {
          const ul = document.createElement("ul");
          ul.className = "proj-historico-mudancas";
          mudancas.forEach((m) => {
            const item = document.createElement("li");
            const rot = document.createElement("span");
            rot.className = "proj-historico-rotulo";
            rot.textContent = `${m.rotulo}: `;
            item.appendChild(rot);
            if (m.valor_de && log.acao !== "criar") {
              const de = document.createElement("s");
              de.textContent = m.valor_de;
              item.append(de, document.createTextNode(" → "));
            }
            const para = document.createElement("span");
            para.textContent = m.valor_para || "(vazio)";
            item.appendChild(para);
            ul.appendChild(item);
          });
          li.appendChild(ul);
        }
        lista.appendChild(li);
      });
    })
    .catch((err) => aviso(`Erro ao carregar o histórico: ${String(err.message || err)}`));
  return sec;
}

// Aba Implantação (descrição, diagnóstico de prontidão, objetivos e
// impedimentos) é React desde 2026-12-21: frontend/src/telas/ficha/implantacao/.

// E-mail de boas-vindas. Texto padrão da Systemsat com os dados de acesso do
// cliente preenchidos. Enquanto o e-mail do cliente não é informado no modal,
// aparece o marcador EMAIL DO CLIENTE pra não sair em branco por engano.
const EMAIL_BOAS_VINDAS_MARCADOR_EMAIL = "EMAIL DO CLIENTE";

function montarEmailBoasVindas(emailCliente, nomeUsuario) {
  const email = emailCliente || EMAIL_BOAS_VINDAS_MARCADOR_EMAIL;
  const assinante = nomeUsuario || "NOME DO USUARIO";

  const paragrafos = [
    "Sejam bem-vindos à Systemsat.",
    "Em nome de toda a nossa equipe, queremos expressar a satisfação em tê-los como parceiros. Estamos animados para embarcar nessa jornada conjunta e confiantes de que essa parceria será um passo importante para alcançarmos excelentes resultados.",
    [
      "Informações de acesso ao SSX:",
      "Acesse a plataforma:",
      `LOGIN: ${email}`,
      "SENHA: admin",
    ].join("\n"),
    [
      "Material de apoio ao uso:",
      "Pensando em proporcionar uma experiência fluida desde o início, disponibilizamos a nossa universidade online — um ambiente completo de aprendizado, desenvolvido para apoiar cada etapa da sua operação dentro da plataforma SSX.",
      "Lá, vocês terão acesso a trilhas de treinamento estruturadas, conteúdos práticos, vídeos explicativos e boas práticas de mercado, tudo organizado para acelerar a adoção da plataforma e potencializar os resultados da operação.",
    ].join("\n\n"),
    [
      "Informações de acesso à universidade:",
      "Link: https://universidadesystemsat.com.br/login",
      `E-mail: ${email}`,
      "Senha provisória: 123456",
    ].join("\n"),
    "Recomendamos que a equipe explore os conteúdos desde o início — isso fará toda a diferença na autonomia e performance ao longo da jornada.",
    "Conte conosco ao longo desse caminho. Estamos à disposição para apoiar no que for necessário para o sucesso da operação.",
    [
      "Atenciosamente,",
      assinante,
      "Sucesso do Cliente",
    ].join("\n"),
  ];
  return {
    assunto: "Sejam bem-vindos à Systemsat!",
    corpo: paragrafos.join("\n\n"),
  };
}

const overlayEmailBoasVindas = el("overlay-email-boas-vindas");
const inputEmailBoasVindasEmailCliente = el("email-boas-vindas-email-cliente");
const inputEmailBoasVindasAssunto = el("email-boas-vindas-assunto");
const inputEmailBoasVindasCorpo = el("email-boas-vindas-corpo");
const btnEmailBoasVindasCopiar = el("btn-email-boas-vindas-copiar");

function abrirEmailBoasVindas() {
  // O nome de quem está logado é o Responsável (CS) ligado ao login — o mesmo
  // que o servidor já guarda na sessão e expõe no body da página.
  const { assunto, corpo } = montarEmailBoasVindas("", document.body.dataset.usuarioResponsavel || "");
  inputEmailBoasVindasEmailCliente.value = "";
  inputEmailBoasVindasAssunto.value = assunto;
  inputEmailBoasVindasCorpo.value = corpo;
  btnEmailBoasVindasCopiar.textContent = "Copiar";
  overlayEmailBoasVindas.classList.remove("hidden");
  inputEmailBoasVindasEmailCliente.focus();
}

// Troca só as linhas "LOGIN:" e "E-mail:" (com âncora de linha), em vez de gerar
// o texto de novo — assim o resto do que a pessoa já editou na mensagem não se perde.
inputEmailBoasVindasEmailCliente.addEventListener("input", () => {
  const novo = inputEmailBoasVindasEmailCliente.value.trim() || EMAIL_BOAS_VINDAS_MARCADOR_EMAIL;
  inputEmailBoasVindasCorpo.value = inputEmailBoasVindasCorpo.value
    .replace(/^LOGIN: .*$/m, `LOGIN: ${novo}`)
    .replace(/^E-mail: .*$/m, `E-mail: ${novo}`);
});

el("email-boas-vindas-modal-fechar").addEventListener("click", () => overlayEmailBoasVindas.classList.add("hidden"));

btnEmailBoasVindasCopiar.addEventListener("click", async () => {
  const texto = `Assunto: ${inputEmailBoasVindasAssunto.value}\n\n${inputEmailBoasVindasCorpo.value}`;
  try {
    await navigator.clipboard.writeText(texto);
    btnEmailBoasVindasCopiar.textContent = "Copiado ✓";
    setTimeout(() => { btnEmailBoasVindasCopiar.textContent = "Copiar"; }, 1500);
  } catch (err) {
    alert(`Não foi possível copiar: ${String(err)}`);
  }
});

// Linha de acesso rápido (login/senha da plataforma de origem) com botão de
// copiar e, pra senha, um "olhinho" (👁) pra revelar antes de copiar — ela
// nasce mascarada (••••••••), igual ao padrão já usado na lista de logins
// salvos da tela de entrada (spanSenha em renderListaCredenciais).
function criarLinhaAcessoCopiavel(label, valor, mascarar) {
  const linha = document.createElement("div");
  linha.className = "acesso-origem-linha";

  const lbl = document.createElement("span");
  lbl.className = "acesso-origem-label";
  lbl.textContent = label;
  linha.appendChild(lbl);

  const span = document.createElement("span");
  span.className = "acesso-origem-valor";
  let revelado = !mascarar;
  const renderizar = () => { span.textContent = valor ? (revelado ? valor : "••••••••") : "-"; };
  renderizar();
  linha.appendChild(span);

  if (mascarar && valor) {
    const btnOlho = document.createElement("button");
    btnOlho.type = "button";
    btnOlho.className = "acesso-origem-botao";
    btnOlho.title = "Mostrar/ocultar";
    btnOlho.textContent = "👁";
    btnOlho.addEventListener("click", () => {
      revelado = !revelado;
      renderizar();
    });
    linha.appendChild(btnOlho);
  }

  if (valor) {
    const btnCopiar = document.createElement("button");
    btnCopiar.type = "button";
    btnCopiar.className = "acesso-origem-botao";
    btnCopiar.title = "Copiar";
    btnCopiar.textContent = "📋";
    btnCopiar.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(valor);
        btnCopiar.textContent = "✓";
        setTimeout(() => { btnCopiar.textContent = "📋"; }, 1200);
      } catch (err) {
        alert(`Não foi possível copiar: ${String(err)}`);
      }
    });
    linha.appendChild(btnCopiar);
  }

  return linha;
}

// Card de acesso rápido à plataforma de origem — o cliente costuma passar
// link/login/senha de lá pra gente exportar os dados dele na migração.
function construirCardAcessoOrigem(migracao) {
  const card = document.createElement("div");
  card.className = "acesso-origem-card";

  const cabecalho = document.createElement("div");
  cabecalho.className = "acesso-origem-cabecalho";
  const titulo = document.createElement("h3");
  titulo.textContent = "Acesso à plataforma de origem";
  cabecalho.appendChild(titulo);
  if (migracao.link_acesso_origem) {
    const btnAbrir = document.createElement("button");
    btnAbrir.type = "button";
    btnAbrir.className = "acesso-origem-abrir";
    btnAbrir.textContent = "Abrir ↗";
    btnAbrir.addEventListener("click", () => window.open(migracao.link_acesso_origem, "_blank", "noopener"));
    cabecalho.appendChild(btnAbrir);
  }
  card.appendChild(cabecalho);

  if (!migracao.link_acesso_origem && !migracao.login_acesso_origem && !migracao.senha_acesso_origem) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhum acesso cadastrado ainda.";
    card.appendChild(p);
    return card;
  }

  const corpo = document.createElement("div");
  corpo.className = "acesso-origem-corpo";
  corpo.appendChild(criarLinhaAcessoCopiavel("Login", migracao.login_acesso_origem, false));
  corpo.appendChild(criarLinhaAcessoCopiavel("Senha", migracao.senha_acesso_origem, true));
  card.appendChild(corpo);

  return card;
}

// Tabela "Modelo | % | Aguardando | Enviar | Enviado | Comunicou | Total" —
// valores já calculados na aba "Infos gerais" da planilha (fórmulas de lá),
// só lidos e exibidos aqui depois de "Importar da planilha". Sem textContent
// com dado de planilha em innerHTML — evita XSS se alguém digitar algo
// esquisito numa célula "Modelo".
function renderResumoModelos(container, resumo) {
  container.innerHTML = "";
  if (!resumo || !resumo.length) return;
  const titulo = document.createElement("h4");
  titulo.className = "form-credencial-titulo";
  titulo.textContent = "Resumo por modelo (da planilha)";
  container.appendChild(titulo);
  const table = document.createElement("table");
  table.className = "tabela-credenciais";
  const thead = document.createElement("thead");
  const trCab = document.createElement("tr");
  ["Modelo", "%", "Aguardando", "Enviar", "Enviado", "Comunicou", "Total"].forEach((rotulo) => {
    const th = document.createElement("th");
    th.textContent = rotulo;
    trCab.appendChild(th);
  });
  thead.appendChild(trCab);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  resumo.forEach((linha) => {
    const tr = document.createElement("tr");
    ["modelo", "percentual", "aguardando", "enviar", "enviado", "comunicou", "total"].forEach((campo) => {
      const td = document.createElement("td");
      td.textContent = linha[campo] || "";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

// --- ABA MIGRAÇÃO DA FICHA: Ativa | Histórico (2026-11-26) ---
// Só UMA migração ativa por cliente. Enquanto ela está ativa, tudo que o
// cliente mandar entra nela. Ao finalizar (formulário de finalização) ou
// cancelar, ela vira um card no Histórico, com os números congelados no
// encerramento (snapshot_encerramento, gravado pelo backend) — e não pode
// mais ser alterada. Migração é criada a partir de um cliente já cadastrado:
// "+ Adicionar migração" (Controle de Migração) ou "Iniciar migração" aqui.
let fichaMigracaoSubAba = "ativa";
let fichaMigracaoSubAbaClienteId = null;

const MIGRACAO_RESULTADO_LABELS = {
  concluida: "Concluída",
  concluida_pendencias: "Concluída com pendências",
};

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

function construirFichaMigracaoSubAbas(ativa, totalHistorico) {
  return construirAbasNavegador(
    [
      ["ativa", "Ativa", "sync_alt"],
      ["historico", `Histórico${totalHistorico ? ` (${totalHistorico})` : ""}`, "history"],
    ],
    ativa,
    (chave) => {
      fichaMigracaoSubAba = chave;
      mostrarFichaAba("migracao");
    },
  );
}

function construirFichaMigracao(implantacao, migracao, migracoes) {
  const wrap = document.createElement("div");
  if (!implantacao) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Esse cliente não tem cadastro — não há migração pra mostrar.";
    wrap.appendChild(p);
    return wrap;
  }
  // Trocou de cliente: sempre começa na sub-aba Ativa.
  if (fichaMigracaoSubAbaClienteId !== implantacao.id) {
    fichaMigracaoSubAbaClienteId = implantacao.id;
    fichaMigracaoSubAba = "ativa";
  }
  const lista = migracoes || [];
  const ativa = lista.find((m) => m.status === "em_andamento") || null;
  const encerradas = lista
    .filter((m) => m.status !== "em_andamento")
    .sort((a, b) => String(b.data_fim || b.data_inicio || "").localeCompare(String(a.data_fim || a.data_inicio || "")));

  wrap.appendChild(construirFichaMigracaoSubAbas(fichaMigracaoSubAba, encerradas.length));
  if (fichaMigracaoSubAba === "historico") {
    wrap.appendChild(construirFichaMigracaoHistorico(implantacao, encerradas));
  } else if (ativa) {
    wrap.appendChild(construirFichaMigracaoAtiva(implantacao, ativa));
  } else {
    wrap.appendChild(construirFichaMigracaoSemAtiva(implantacao, encerradas.length));
  }
  return wrap;
}

function construirFichaMigracaoSemAtiva(implantacao, totalHistorico) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-migracao-vazia";
  const titulo = document.createElement("h3");
  titulo.textContent = "Nenhuma migração ativa no momento";
  card.appendChild(titulo);
  const texto = document.createElement("p");
  texto.textContent = totalHistorico
    ? `As migrações anteriores (${totalHistorico}) estão na aba Histórico.`
    : "Esse cliente ainda não teve nenhuma migração.";
  card.appendChild(texto);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-primary ficha-migracao-iniciar";
  btn.textContent = "Iniciar migração";
  btn.addEventListener("click", async () => {
    if (!confirm(`Iniciar uma nova migração para "${implantacao.cliente}"?`)) return;
    btn.disabled = true;
    try {
      await iniciarMigracaoParaCliente(implantacao.id);
      await recarregarFichaNaMigracao(implantacao.idcentral, "ativa");
    } catch (err) {
      alert(`Erro ao iniciar migração: ${String(err.message || err)}`);
      btn.disabled = false;
    }
  });
  card.appendChild(btn);
  return card;
}

function construirFichaMigracaoAtiva(implantacao, migracao) {
  const wrap = document.createElement("div");
  const sec = document.createElement("div");
  sec.className = "ficha-secao";
  const grid = document.createElement("div");
  grid.className = "info-grid";
  const diasMigracao = diasDesdeEntrada(migracao.data_inicio);
  grid.appendChild(criarInfoItem("Etapa", MIGRACAO_ETAPA_LABELS[migracao.etapa] || migracao.etapa));
  grid.appendChild(criarInfoItem("Plataforma de origem", migracao.plataforma_origem));
  // Referência guardada pra "Importar da planilha" atualizar o número na hora.
  const itemProgressoMigracao = criarInfoItem("Progresso da migração", `${migracao.percentual_migracao || 0}%`);
  grid.appendChild(itemProgressoMigracao);
  grid.appendChild(criarInfoItem(
    "Dias em migração",
    diasMigracao === null ? "-" : `${diasMigracao} dia${diasMigracao === 1 ? "" : "s"}`
  ));
  grid.appendChild(criarInfoItem("Início", formatarDataBRSimples(migracao.data_inicio) || migracao.data_inicio));
  sec.appendChild(grid);

  const acoes = document.createElement("div");
  acoes.className = "ficha-acoes";
  const novoBotao = (texto, aoClicar, classe = "btn-secondary") => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = classe;
    b.textContent = texto;
    b.addEventListener("click", aoClicar);
    acoes.appendChild(b);
    return b;
  };
  novoBotao("Ver veículos", () => abrirVeiculosCliente(implantacao.id, migracao.id, implantacao.cliente));
  novoBotao("Informações da migração", () => abrirConfigMigracaoCliente(implantacao, migracao));
  novoBotao("Planilha de Migração", () => {
    if (!migracao.link_planilha) {
      return alert('Nenhuma planilha vinculada ainda. Crie ou informe o link em "Informações da migração".');
    }
    window.open(migracao.link_planilha, "_blank", "noopener");
  });

  // Resumo por modelo/progresso: calculado em cima de `migracao_veiculos`
  // (local, pelo backend). Atualiza ao abrir a aba e após "Importar".
  const resumoModelosDiv = document.createElement("div");
  resumoModelosDiv.className = "resumo-modelos-planilha";

  if (migracao.link_planilha) {
    const btnImportar = novoBotao("Importar da planilha", async () => {
      const textoOriginal = btnImportar.textContent;
      btnImportar.disabled = true;
      btnImportar.textContent = "Importando...";
      try {
        const r = await fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/importar-planilha`, { method: "POST" });
        const data = await parseJsonResponse(r);
        if (!data.ok) return alert(`Erro ao importar: ${data.error || "falha desconhecida"}`);
        alert(`Importação concluída: ${data.importados} veículo(s) (${data.qtd_clientes} cliente(s), ${data.qtd_placas} placa(s)).`);
        renderResumoModelos(resumoModelosDiv, data.resumo_modelos);
        const valorProgresso = itemProgressoMigracao.querySelector(".info-item-valor");
        if (valorProgresso && data.percentual_migracao !== undefined) {
          valorProgresso.textContent = `${data.percentual_migracao}%`;
        }
      } catch (err) {
        alert(`Erro ao importar: ${String(err)}`);
      } finally {
        btnImportar.disabled = false;
        btnImportar.textContent = textoOriginal;
      }
    });
    btnImportar.title = "Lê a aba \"Migração\" da planilha e atualiza os veículos desta migração (cliente+veículo repetido só atualiza, não duplica).";
  }

  // Encerrar: Finalizar (formulário) ou Cancelar (motivo) — os dois levam a
  // migração pro Histórico.
  const separador = document.createElement("span");
  separador.className = "ficha-acoes-separador";
  acoes.appendChild(separador);
  novoBotao("Finalizar migração", () => abrirModalFinalizarMigracao(implantacao, migracao), "btn-primary ficha-migracao-finalizar");
  novoBotao("Cancelar migração", async () => {
    if (!confirm(`Cancelar a migração de "${implantacao.cliente}"? Os veículos continuam registrados e a migração vai pro Histórico como cancelada.`)) return;
    const motivo = prompt("Motivo do cancelamento (opcional):", "") || "";
    try {
      const r = await fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/cancelar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo }),
      });
      const data = await parseJsonResponse(r);
      if (!data.ok) return alert(`Erro ao cancelar: ${data.error || "falha desconhecida"}`);
      await recarregarFichaNaMigracao(implantacao.idcentral, "historico");
    } catch (err) {
      alert(`Erro ao cancelar: ${String(err)}`);
    }
  });

  sec.appendChild(acoes);
  sec.appendChild(resumoModelosDiv);
  if (migracao.link_planilha) {
    fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/resumo-planilha`)
      .then(parseJsonResponse)
      .then((data) => {
        if (!data.ok) return;
        renderResumoModelos(resumoModelosDiv, data.resumo_modelos);
        if (data.percentual_migracao !== null && data.percentual_migracao !== undefined) {
          const valorProgresso = itemProgressoMigracao.querySelector(".info-item-valor");
          if (valorProgresso) valorProgresso.textContent = `${data.percentual_migracao}%`;
        }
      })
      .catch(() => {}); // só um "a mais" — a Ficha já carregou normalmente
  }

  wrap.appendChild(sec);
  wrap.appendChild(construirCardAcessoOrigem(migracao));
  return wrap;
}

function construirFichaMigracaoHistorico(implantacao, encerradas) {
  const wrap = document.createElement("div");
  wrap.className = "ficha-migracao-historico";
  if (!encerradas.length) {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "Nenhuma migração encerrada ainda. Quando uma migração for finalizada ou cancelada, ela aparece aqui.";
    wrap.appendChild(p);
    return wrap;
  }
  encerradas.forEach((m, idx) => {
    wrap.appendChild(construirCardHistoricoMigracao(implantacao, m, encerradas.length - idx));
  });
  return wrap;
}

function construirCardHistoricoMigracao(implantacao, m, numero) {
  const snap = m.snapshot_encerramento || null;
  const cancelada = m.status === "cancelada";
  const card = document.createElement("article");
  card.className = "ficha-painel ficha-migracao-hist-card" + (cancelada ? " cancelada" : "");

  const topo = document.createElement("div");
  topo.className = "ficha-migracao-hist-topo";
  const titulo = document.createElement("h3");
  const plataforma = (snap && snap.plataforma_origem) || m.plataforma_origem;
  titulo.textContent = `Migração ${numero}${plataforma ? ` · ${plataforma}` : ""}`;
  topo.appendChild(titulo);
  const selo = document.createElement("span");
  const chaveSelo = cancelada ? "cancelada" : (m.resultado || "concluida");
  selo.className = `ficha-migracao-hist-selo selo-${chaveSelo}`;
  selo.textContent = cancelada ? "Cancelada" : (MIGRACAO_RESULTADO_LABELS[m.resultado] || "Concluída");
  topo.appendChild(selo);
  card.appendChild(topo);

  const meta = document.createElement("p");
  meta.className = "ficha-migracao-hist-meta";
  const inicio = formatarDataBRSimples(m.data_inicio) || m.data_inicio || "?";
  const fim = formatarDataBRSimples(m.data_fim) || m.data_fim || "?";
  const dias = m.data_inicio && m.data_fim ? diasEntre(m.data_inicio, m.data_fim) : null;
  meta.textContent = `${inicio} → ${fim}${dias !== null ? ` (${dias} dia${dias === 1 ? "" : "s"})` : ""}`
    + (m.encerrado_por ? ` · ${cancelada ? "cancelada" : "finalizada"} por ${m.encerrado_por}` : "");
  card.appendChild(meta);

  // Números congelados no encerramento. Migração encerrada antes desse
  // registro existir (sem snapshot) só não mostra os números.
  if (snap) {
    const numeros = document.createElement("div");
    numeros.className = "ficha-migracao-hist-numeros";
    [
      ["Veículos", snap.veiculos_validos],
      ["Comunicando", snap.comunicando],
      ["Não comunicando", snap.nao_comunicando],
      ["Sem rastreador", snap.sem_rastreador],
      ["Progresso", `${snap.percentual_migracao || 0}%`],
    ].forEach(([rotulo, valor]) => {
      const item = document.createElement("div");
      item.className = "ficha-migracao-hist-numero";
      const v = document.createElement("strong");
      v.textContent = valor === undefined || valor === null ? "—" : String(valor);
      const r = document.createElement("span");
      r.textContent = rotulo;
      item.append(v, r);
      numeros.appendChild(item);
    });
    card.appendChild(numeros);
  }

  const blocoTexto = (rotulo, texto) => {
    if (!texto) return;
    const b = document.createElement("div");
    b.className = "ficha-migracao-hist-texto";
    const h = document.createElement("h4");
    h.textContent = rotulo;
    const p = document.createElement("p");
    p.textContent = texto;
    b.append(h, p);
    card.appendChild(b);
  };
  if (cancelada) {
    blocoTexto("Motivo do cancelamento", m.motivo || "Não informado.");
  } else {
    blocoTexto("O que aconteceu", m.resumo);
    blocoTexto("Pendências / problemas", m.pendencias);
  }

  const acoes = document.createElement("div");
  acoes.className = "ficha-acoes";
  const btnVeiculos = document.createElement("button");
  btnVeiculos.type = "button";
  btnVeiculos.className = "btn-secondary";
  btnVeiculos.textContent = "Ver veículos";
  btnVeiculos.addEventListener("click", () => abrirVeiculosCliente(implantacao.id, m.id, `${implantacao.cliente} (Migração ${numero})`, true));
  acoes.appendChild(btnVeiculos);
  const link = (snap && snap.link_planilha) || m.link_planilha;
  if (link) {
    const a = document.createElement("a");
    a.className = "btn-secondary ficha-migracao-hist-link";
    a.href = link;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Planilha usada";
    acoes.appendChild(a);
  }
  card.appendChild(acoes);
  return card;
}

// --- Formulário de finalização ---
const overlayFinalizarMigracao = el("overlay-finalizar-migracao");
const formFinalizarMigracao = el("form-finalizar-migracao");
let finalizarMigracaoContexto = null; // { implantacao, migracao }

function abrirModalFinalizarMigracao(implantacao, migracao) {
  finalizarMigracaoContexto = { implantacao, migracao };
  el("finalizar-migracao-titulo").textContent = `Finalizar migração — ${implantacao.cliente}`;
  formFinalizarMigracao.reset();
  el("finalizar-migracao-data").value = new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD local
  el("finalizar-migracao-pendencias-obrig").classList.add("hidden");
  el("finalizar-migracao-salvar").disabled = false;
  overlayFinalizarMigracao.classList.remove("hidden");
}

function fecharModalFinalizarMigracao() {
  overlayFinalizarMigracao.classList.add("hidden");
  finalizarMigracaoContexto = null;
}
el("finalizar-migracao-fechar").addEventListener("click", fecharModalFinalizarMigracao);
el("finalizar-migracao-cancelar").addEventListener("click", fecharModalFinalizarMigracao);
formFinalizarMigracao.querySelectorAll('input[name="finalizar-migracao-resultado"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    el("finalizar-migracao-pendencias-obrig").classList.toggle("hidden", radio.value !== "concluida_pendencias" || !radio.checked);
  });
});

formFinalizarMigracao.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!finalizarMigracaoContexto) return;
  const { implantacao, migracao } = finalizarMigracaoContexto;
  const marcado = formFinalizarMigracao.querySelector('input[name="finalizar-migracao-resultado"]:checked');
  const resumo = el("finalizar-migracao-resumo").value.trim();
  const pendencias = el("finalizar-migracao-pendencias").value.trim();
  if (!marcado) return alert("Escolha o resultado da migração.");
  if (!resumo) { el("finalizar-migracao-resumo").focus(); return alert("Descreva o que aconteceu na migração."); }
  if (marcado.value === "concluida_pendencias" && !pendencias) {
    el("finalizar-migracao-pendencias").focus();
    return alert("Descreva as pendências encontradas.");
  }
  const btn = el("finalizar-migracao-salvar");
  btn.disabled = true;
  try {
    const r = await fetch(`/api/clientes/${implantacao.id}/migracoes/${migracao.id}/finalizar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resultado: marcado.value, resumo, pendencias, data_fim: el("finalizar-migracao-data").value,
      }),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      btn.disabled = false;
      return alert(`Erro ao finalizar: ${data.error || "falha desconhecida"}`);
    }
    fecharModalFinalizarMigracao();
    if (data.aviso) alert(data.aviso);
    await recarregarFichaNaMigracao(implantacao.idcentral, "historico");
  } catch (err) {
    btn.disabled = false;
    alert(`Erro ao finalizar: ${String(err)}`);
  }
});

// Estado vazio com ícone (mesmo visual do EstadoVazio das telas React,
// frontend/src/componentes/EstadoVazio.tsx). Usado pela aba Projetos.
function construirFichaHistoricoVazio(titulo, texto) {
  const vazio = document.createElement("div");
  vazio.className = "ficha-historico-vazio";
  vazio.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>';
  const h4 = document.createElement("p");
  h4.className = "ficha-historico-vazio-titulo";
  h4.textContent = titulo;
  vazio.appendChild(h4);
  if (texto) {
    const p = document.createElement("p");
    p.className = "ficha-historico-vazio-texto";
    p.textContent = texto;
    vazio.appendChild(p);
  }
  return vazio;
}

// Controle segmentado (mesmo visual do filtro de tipo do Histórico →
// Detalhado, .ficha-detalhado-filtros). Usado pela aba Projetos.
function construirSeletorSegmentadoFicha(opcoes, ativa, aoTrocar, rotuloAria) {
  const grupo = document.createElement("div");
  grupo.className = "ficha-detalhado-filtros";
  grupo.setAttribute("role", "tablist");
  if (rotuloAria) grupo.setAttribute("aria-label", rotuloAria);
  const botoes = {};
  opcoes.forEach(([chave, rotulo]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ficha-detalhado-filtro" + (chave === ativa ? " ativo" : "");
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(chave === ativa));
    const texto = document.createElement("span");
    texto.textContent = rotulo;
    btn.appendChild(texto);
    btn.addEventListener("click", () => { if (chave !== ativa) aoTrocar(chave); });
    botoes[chave] = btn;
    grupo.appendChild(btn);
  });
  grupo._botoes = botoes;
  return grupo;
}
