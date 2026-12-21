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

// Texto livre da aba Implantação — o que está sendo implantado para esse
// cliente. Fica salvo por endpoint dedicado (PUT .../descricao-implantacao),
// separado do formulário geral, pra não ser apagado numa edição comum.
function construirFichaDescricaoImplantacaoCard(implantacao) {
  const podeEditar = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const card = document.createElement("section");
  card.className = "ficha-painel ficha-descricao-implantacao";
  const h = document.createElement("h3");
  h.textContent = "Descrição da implantação";
  card.appendChild(h);

  const textarea = document.createElement("textarea");
  textarea.className = "ficha-descricao-implantacao-textarea";
  textarea.rows = 4;
  textarea.maxLength = 4000;
  textarea.disabled = !podeEditar;
  textarea.placeholder = "Descreva o que está sendo implantado para esse cliente...";
  textarea.value = implantacao.descricao_implantacao || "";
  card.appendChild(textarea);

  if (podeEditar) {
    const salvar = document.createElement("button");
    salvar.type = "button";
    salvar.className = "btn-secondary ficha-descricao-implantacao-salvar";
    salvar.textContent = "Salvar";
    salvar.addEventListener("click", async () => {
      salvar.disabled = true;
      try {
        const r = await fetch(`/api/clientes/${implantacao.id}/descricao-implantacao`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ descricao_implantacao: textarea.value.trim() }),
        });
        const data = await parseJsonResponse(r);
        if (!data.ok) return alert(`Erro ao salvar: ${data.error || "falha desconhecida"}`);
        implantacao.descricao_implantacao = data.descricao_implantacao;
        const noCache = implantacaoClientesCache.find((c) => c.id === implantacao.id);
        if (noCache) noCache.descricao_implantacao = data.descricao_implantacao;
      } catch (err) {
        alert(`Erro ao salvar: ${String(err)}`);
      } finally {
        salvar.disabled = false;
      }
    });
    card.appendChild(salvar);
  }

  return card;
}

function construirPainelObjetivosImplantacao() {
  const painel = document.createElement("section");
  painel.className = "ficha-painel ficha-objetivos-painel";
  const podeEditar = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const resumoProgresso = calcularResumoProgressoObjetivosImplantacao();
  const cabecalho = document.createElement("div");
  cabecalho.className = "ficha-objetivos-cabecalho";
  const tituloGrupo = document.createElement("div");
  tituloGrupo.className = "ficha-objetivos-titulo-grupo";
  const tituloLinha = document.createElement("div");
  tituloLinha.className = "ficha-objetivos-titulo-linha";
  const iconeTitulo = document.createElement("span");
  iconeTitulo.className = "material-symbols-outlined ficha-objetivos-icone";
  iconeTitulo.textContent = "checklist";
  iconeTitulo.setAttribute("aria-hidden", "true");
  const titulo = document.createElement("h3");
  titulo.textContent = "Objetivos de Implantação";
  tituloLinha.append(iconeTitulo, titulo);
  const descricao = document.createElement("p");
  descricao.className = "ficha-objetivos-descricao";
  descricao.textContent = "Defina as metas essenciais e acompanhe a evolução desta conta";
  tituloGrupo.append(tituloLinha, descricao);
  cabecalho.appendChild(tituloGrupo);
  painel.appendChild(cabecalho);

  const percentualGeral = resumoProgresso.percentual;
  const progressoGeral = document.createElement("div");
  progressoGeral.className = "ficha-objetivos-progresso-geral";
  const progressoGeralResumo = document.createElement("div");
  progressoGeralResumo.className = "ficha-objetivos-progresso-geral-resumo";
  const progressoGeralRotulo = document.createElement("span");
  progressoGeralRotulo.className = "ficha-objetivos-progresso-geral-rotulo";
  progressoGeralRotulo.textContent = "Progresso geral";
  const progressoGeralValores = document.createElement("div");
  progressoGeralValores.className = "ficha-objetivos-progresso-geral-valores";
  const textoResumo = document.createElement("span");
  textoResumo.className = "ficha-objetivos-contador-texto";
  textoResumo.textContent = `${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos concluídos · ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades`;
  const percentualResumo = document.createElement("strong");
  percentualResumo.className = "ficha-objetivos-progresso-geral-percentual";
  percentualResumo.textContent = `${percentualGeral}%`;
  progressoGeralValores.append(textoResumo, percentualResumo);
  progressoGeralResumo.append(progressoGeralRotulo, progressoGeralValores);
  const trilhoProgresso = document.createElement("div");
  trilhoProgresso.className = "ficha-objetivos-progresso-geral-trilho";
  trilhoProgresso.setAttribute("role", "progressbar");
  trilhoProgresso.setAttribute("aria-label", "Progresso geral dos objetivos de implantação");
  trilhoProgresso.setAttribute("aria-valuemin", "0");
  trilhoProgresso.setAttribute("aria-valuemax", "100");
  trilhoProgresso.setAttribute("aria-valuenow", String(percentualGeral));
  trilhoProgresso.setAttribute(
    "aria-valuetext",
    `${percentualGeral}% de progresso geral; ${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos e ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades concluídas`,
  );
  const preenchimentoProgresso = document.createElement("span");
  preenchimentoProgresso.className = "ficha-objetivos-progresso-geral-preenchimento";
  preenchimentoProgresso.style.width = `${percentualGeral}%`;
  trilhoProgresso.appendChild(preenchimentoProgresso);
  progressoGeral.append(progressoGeralResumo, trilhoProgresso);
  progressoGeral.classList.toggle(
    "concluido",
    resumoProgresso.totalObjetivos > 0 && percentualGeral === 100,
  );
  painel.appendChild(progressoGeral);

  const lista = document.createElement("div");
  lista.className = `ficha-objetivos-lista${objetivosImplantacaoRascunho.length ? "" : " vazia"}`;
  if (objetivosImplantacaoRascunho.length === 0) {
    const vazio = document.createElement("div");
    vazio.className = "ficha-objetivos-vazio";
    const iconeVazioWrap = document.createElement("span");
    iconeVazioWrap.className = "ficha-objetivos-vazio-icone";
    const iconeVazio = document.createElement("span");
    iconeVazio.className = "material-symbols-outlined";
    iconeVazio.textContent = "checklist";
    iconeVazio.setAttribute("aria-hidden", "true");
    iconeVazioWrap.appendChild(iconeVazio);
    const textoVazio = document.createElement("div");
    textoVazio.className = "ficha-objetivos-vazio-texto";
    const tituloVazio = document.createElement("strong");
    tituloVazio.textContent = "Nenhum objetivo cadastrado";
    const descricaoVazia = document.createElement("p");
    descricaoVazia.textContent = podeEditar
      ? "Adicione os objetivos definidos para esta implantação escolhendo um template pronto ou criando uma meta personalizada abaixo."
      : "Ainda não há objetivos cadastrados para esta implantação.";
    textoVazio.append(tituloVazio, descricaoVazia);
    vazio.append(iconeVazioWrap, textoVazio);
    lista.appendChild(vazio);
  }
  objetivosImplantacaoRascunho.forEach((item) => {
    lista.appendChild(construirCartaoObjetivo(item, podeEditar));
  });
  painel.appendChild(lista);

  if (podeEditar) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-objetivos-acoes";
    const btnAdicionarObjetivo = document.createElement("button");
    btnAdicionarObjetivo.type = "button";
    btnAdicionarObjetivo.className = "btn-secondary ficha-objetivos-abrir-adicionar";
    const iconeAdicionarObjetivo = document.createElement("span");
    iconeAdicionarObjetivo.className = "material-symbols-outlined";
    iconeAdicionarObjetivo.textContent = "add_circle";
    iconeAdicionarObjetivo.setAttribute("aria-hidden", "true");
    btnAdicionarObjetivo.append(iconeAdicionarObjetivo, document.createTextNode("Adicionar objetivo"));
    btnAdicionarObjetivo.addEventListener("click", () => abrirModalAdicionarObjetivo());
    acoes.appendChild(btnAdicionarObjetivo);
    painel.appendChild(acoes);
  }

  if (podeEditar) {
    // Sem botão de salvar — toda alteração salva sozinha em segundo plano
    // (ver marcarObjetivosImplantacaoAlterados); isso aqui é só o indicador
    // de status, pra confirmar que não ficou nada pendente.
    const rodape = document.createElement("div");
    rodape.className = "ficha-objetivos-rodape";
    const estadoSalvamento = document.createElement("span");
    estadoSalvamento.className = "ficha-objetivos-estado-salvamento";
    estadoSalvamento.textContent = objetivosImplantacaoAlterado ? "Salvando alterações..." : "Tudo salvo";
    estadoSalvamento.classList.toggle("pendente", objetivosImplantacaoAlterado);
    rodape.appendChild(estadoSalvamento);
    painel.appendChild(rodape);
  }
  return painel;
}

// Chamado ao usar um template ou criar um objetivo personalizado — insere só
// o cartão novo no DOM em vez de reconstruir o painel inteiro (ver
// construirCartaoObjetivo). Se a lista estava vazia (saindo do estado
// "nenhum objetivo cadastrado"), cai pro rebuild completo — é uma transição
// rara e a estrutura do painel muda (placeholder vazio some).
function adicionarObjetivosImplantacaoNaTela(novosObjetivos) {
  const adicionados = novosObjetivos.filter((objetivo) => objetivo && objetivo.nome);
  if (!adicionados.length) return;
  const eraVazia = objetivosImplantacaoRascunho.length === 0;
  objetivosImplantacaoRascunho.push(...adicionados);
  marcarObjetivosImplantacaoAlterados();
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  if (!painel) return;
  const lista = painel.querySelector(".ficha-objetivos-lista");
  if (!lista) return;
  if (eraVazia) {
    lista.classList.remove("vazia");
    lista.replaceChildren();
  }
  adicionados.forEach((objetivo) => {
    lista.appendChild(construirCartaoObjetivo(objetivo, USUARIO_PERFIL_ATUAL !== "visualizacao"));
  });
  atualizarResumoVisualObjetivosImplantacao();
}

// Troca só o cartão de UM objetivo no DOM — usado por ações que mudam as
// sub-atividades dele (mover/adicionar/remover), que não afetam mais nenhum
// outro objetivo nem o contador do cabeçalho (conclusão é independente das
// sub-atividades, ver objetivoImplantacaoFeito).
function substituirCartaoObjetivoImplantacao(item) {
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  const atual = painel && painel.querySelector(`.ficha-objetivo[data-objetivo-id="${CSS.escape(String(item.id))}"]`);
  if (!atual) { atualizarPainelObjetivosImplantacao(); return; }
  atual.replaceWith(construirCartaoObjetivo(item, USUARIO_PERFIL_ATUAL !== "visualizacao"));
}

// Um cartão de objetivo é independente dos outros — ações que só afetam ESTE
// objetivo (mover/adicionar/remover sub-atividade) reconstroem só este
// elemento (ver substituirCartaoObjetivoImplantacao), em vez do
// construirPainelObjetivosImplantacao inteiro. Antes disso, qualquer clique
// num objetivo recriava TODOS os cartões + todos os listeners da tela — é o
// que deixava a Ficha lenta em clientes com vários objetivos/sub-atividades.
function construirCartaoObjetivo(item, podeEditar) {
    const objetivo = document.createElement("article");
    const objetivoId = String(item.id);
    const editando = objetivosImplantacaoEmEdicao.has(objetivoId);
    objetivo.className = `ficha-objetivo${item.universal ? " universal" : ""}${objetivoImplantacaoFeito(item) ? " feito" : ""}${editando ? " editando" : ""}`;
    objetivo.dataset.objetivoId = String(item.id);
    const cabecalho = document.createElement("div");
    cabecalho.className = "ficha-objetivo-cabecalho";
    const nome = document.createElement(editando ? "input" : "span");
    if (editando) {
      nome.type = "text";
      nome.maxLength = 300;
      nome.value = item.nome;
      nome.setAttribute("aria-label", "Nome do objetivo");
      nome.addEventListener("change", () => {
        const novoNome = nome.value.trim();
        if (!novoNome) {
          nome.value = item.nome;
          return;
        }
        item.nome = novoNome;
        marcarObjetivosImplantacaoAlterados();
      });
    } else {
      nome.className = "ficha-objetivo-nome";
      nome.textContent = item.nome;
    }
    cabecalho.appendChild(nome);
    if (item.universal) {
      const universalChip = document.createElement("span");
      universalChip.className = "objetivo-template-prazo-chip";
      universalChip.title = "Objetivo obrigatório de todo cliente de Implantação — não pode ser excluído.";
      universalChip.textContent = "Universal";
      cabecalho.appendChild(universalChip);
    }
    if (podeEditar && !editando) {
      const botaoEditar = document.createElement("button");
      botaoEditar.type = "button";
      botaoEditar.className = "btn-secondary ficha-objetivo-editar";
      botaoEditar.textContent = "Editar";
      botaoEditar.setAttribute("aria-expanded", "false");
      botaoEditar.setAttribute("aria-label", `Editar objetivo ${item.nome}`);
      botaoEditar.addEventListener("click", () => {
        objetivosImplantacaoEmEdicao.add(objetivoId);
        substituirCartaoObjetivoImplantacao(item);
      });
      cabecalho.appendChild(botaoEditar);
    }
    objetivo.appendChild(cabecalho);

    // Conclusão/prazo do objetivo — sempre manuais e independentes das
    // sub-atividades abaixo (ver objetivoImplantacaoFeito). `concluido_em` é
    // carimbado com a data de hoje ao marcar concluído (se ainda vazio); a
    // edição manual fica disponível no modo de edição do objetivo.
    const controle = document.createElement("div");
    controle.className = "ficha-objetivo-controle";
    const concluidoLabel = document.createElement("label");
    concluidoLabel.className = `ficha-objetivo-feito${item.feito ? " marcado" : ""}`;
    const concluidoCheckbox = document.createElement("input");
    concluidoCheckbox.type = "checkbox";
    concluidoCheckbox.checked = item.feito === true;
    concluidoCheckbox.disabled = !podeEditar;
    concluidoCheckbox.setAttribute("aria-label", `Marcar objetivo "${item.nome}" como concluído`);
    const dataConcluido = document.createElement("input");
    dataConcluido.type = "date";
    dataConcluido.className = "ficha-objetivo-data-conclusao";
    dataConcluido.value = item.concluido_em || "";
    dataConcluido.disabled = !podeEditar;
    dataConcluido.setAttribute("aria-label", `Data de conclusão de "${item.nome}"`);
    concluidoCheckbox.addEventListener("change", () => {
      item.feito = concluidoCheckbox.checked;
      if (concluidoCheckbox.checked && !item.concluido_em) {
        item.concluido_em = new Date().toISOString().slice(0, 10);
        dataConcluido.value = item.concluido_em;
      } else if (!concluidoCheckbox.checked) {
        item.concluido_em = "";
        dataConcluido.value = "";
      }
      concluidoLabel.classList.toggle("marcado", concluidoCheckbox.checked);
      dataResumo.textContent = item.concluido_em
        ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
        : "Sem data de conclusão";
      marcarObjetivosImplantacaoAlterados();
      atualizarResumoVisualObjetivosImplantacao();
    });
    dataConcluido.addEventListener("change", () => {
      item.concluido_em = dataConcluido.value || "";
      dataResumo.textContent = item.concluido_em
        ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
        : "Sem data de conclusão";
      marcarObjetivosImplantacaoAlterados();
    });
    const dataResumo = document.createElement("span");
    dataResumo.className = "ficha-objetivo-data-resumo";
    dataResumo.textContent = item.concluido_em
      ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
      : "Sem data de conclusão";
    concluidoLabel.append(concluidoCheckbox, document.createTextNode("Objetivo concluído"), dataResumo, dataConcluido);

    const prazoLabel = document.createElement("label");
    prazoLabel.className = "ficha-objetivo-prazo ficha-objetivo-edicao";
    const prazoInput = document.createElement("input");
    prazoInput.type = "number";
    prazoInput.min = "1";
    prazoInput.max = "3650";
    prazoInput.placeholder = "—";
    prazoInput.value = item.prazo_dias ?? "";
    prazoInput.disabled = !podeEditar;
    prazoInput.setAttribute("aria-label", `Prazo em dias de "${item.nome}"`);
    prazoInput.addEventListener("change", () => {
      const valor = parseInt(prazoInput.value, 10);
      item.prazo_dias = Number.isFinite(valor) && valor > 0 ? valor : null;
      prazoInput.value = item.prazo_dias ?? "";
      marcarObjetivosImplantacaoAlterados();
    });
    prazoLabel.append(document.createTextNode("Prazo (dias)"), prazoInput);

    controle.append(concluidoLabel, prazoLabel);
    if (item.prazo_dias && item.dias_impedimento > 0) {
      const prazoAjustadoChip = document.createElement("span");
      prazoAjustadoChip.className = "ficha-objetivo-prazo-ajustado-chip";
      prazoAjustadoChip.title = `Prazo original: ${item.prazo_dias} dia(s) — ${item.dias_impedimento} dia(s) em impedimento.`;
      prazoAjustadoChip.textContent = `Prazo ajustado: ${item.prazo_ajustado_dias} dia${item.prazo_ajustado_dias === 1 ? "" : "s"}`;
      controle.appendChild(prazoAjustadoChip);
    }

    const itens = item.itens || [];
    const concluidos = itens.filter((subatividade) => subatividade.feito).length;
    const percentual = itens.length ? Math.round(concluidos / itens.length * 100) : 0;
    const progresso = document.createElement("p");
    progresso.className = "ficha-objetivo-progresso";
    const progressoTexto = document.createElement("span");
    progressoTexto.className = "ficha-objetivo-progresso-texto";
    progressoTexto.textContent = `${concluidos} de ${itens.length} sub-atividades concluídas (${percentual}%)`;
    const progressoBarra = document.createElement("span");
    progressoBarra.className = "ficha-objetivo-progresso-barra";
    const progressoBarraFill = document.createElement("span");
    progressoBarraFill.className = "ficha-objetivo-progresso-barra-fill";
    progressoBarraFill.style.width = `${percentual}%`;
    objetivo.classList.toggle("subatividades-concluidas", itens.length > 0 && concluidos === itens.length);
    progressoBarra.appendChild(progressoBarraFill);
    progresso.append(progressoTexto, progressoBarra);
    objetivo.appendChild(progresso);
    objetivo.appendChild(controle);
    if (itens.length) {
      const subLista = document.createElement("div");
      subLista.className = "ficha-objetivo-subatividades";
      itens.forEach((subatividade, indice) => {
        const linha = document.createElement("div");
        linha.className = `ficha-objetivo-subatividade${subatividade.feito ? " feito" : ""}`;
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = subatividade.feito === true;
        checkbox.disabled = !podeEditar;
        checkbox.setAttribute("aria-label", `Marcar "${subatividade.texto}" como ${checkbox.checked ? "pendente" : "concluída"}`);
        checkbox.addEventListener("change", () => {
          subatividade.feito = checkbox.checked;
          if (checkbox.checked && !subatividade.concluido_em) {
            subatividade.concluido_em = new Date().toISOString().slice(0, 10);
          } else if (!checkbox.checked) {
            subatividade.concluido_em = "";
          }
          linha.classList.toggle("feito", checkbox.checked);
          data.textContent = subatividade.feito && subatividade.concluido_em
            ? (formatarDataBRSimples(subatividade.concluido_em) || subatividade.concluido_em)
            : "";
          atualizarProgressoVisualCartaoObjetivo(item, objetivo);
          marcarObjetivosImplantacaoAlterados();
          atualizarResumoVisualObjetivosImplantacao();
        });
        const texto = document.createElement(editando ? "input" : "span");
        if (editando) {
          texto.type = "text";
          texto.maxLength = 300;
          texto.value = subatividade.texto;
          texto.setAttribute("aria-label", "Descrição da sub-atividade");
          texto.addEventListener("change", () => {
            const novoTexto = texto.value.trim();
            if (!novoTexto) {
              texto.value = subatividade.texto;
              return;
            }
            subatividade.texto = novoTexto;
            marcarObjetivosImplantacaoAlterados();
          });
        } else {
          texto.className = "ficha-objetivo-subatividade-texto";
          texto.textContent = subatividade.texto;
        }
        const data = document.createElement("span");
        data.className = "ficha-objetivo-subatividade-data";
        data.textContent = subatividade.feito && subatividade.concluido_em
          ? (formatarDataBRSimples(subatividade.concluido_em) || subatividade.concluido_em)
          : "";
        const cima = document.createElement("button");
        cima.type = "button";
        cima.className = "btn-secondary ficha-objetivo-edicao";
        cima.textContent = "↑";
        cima.title = "Mover sub-atividade para cima";
        cima.disabled = !podeEditar || indice === 0;
        cima.addEventListener("click", () => {
          [itens[indice - 1], itens[indice]] = [itens[indice], itens[indice - 1]];
          marcarObjetivosImplantacaoAlterados();
          substituirCartaoObjetivoImplantacao(item);
        });
        const baixo = document.createElement("button");
        baixo.type = "button";
        baixo.className = "btn-secondary ficha-objetivo-edicao";
        baixo.textContent = "↓";
        baixo.title = "Mover sub-atividade para baixo";
        baixo.disabled = !podeEditar || indice === itens.length - 1;
        baixo.addEventListener("click", () => {
          [itens[indice], itens[indice + 1]] = [itens[indice + 1], itens[indice]];
          marcarObjetivosImplantacaoAlterados();
          substituirCartaoObjetivoImplantacao(item);
        });
        const removerItem = document.createElement("button");
        removerItem.type = "button";
        removerItem.className = "btn-remover-item-marco ficha-objetivo-edicao";
        removerItem.textContent = "×";
        removerItem.title = "Remover sub-atividade";
        removerItem.disabled = !podeEditar;
        removerItem.addEventListener("click", () => {
          item.itens = item.itens.filter((entrada) => entrada.id !== subatividade.id);
          marcarObjetivosImplantacaoAlterados();
          substituirCartaoObjetivoImplantacao(item);
        });
        linha.append(checkbox, texto, data, cima, baixo, removerItem);
        subLista.appendChild(linha);
      });
      objetivo.appendChild(subLista);
    } else {
      const vazio = document.createElement("p");
      vazio.className = "placeholder ficha-objetivo-sem-subatividades ficha-objetivo-edicao";
      vazio.textContent = "Sem sub-atividades cadastradas.";
      objetivo.appendChild(vazio);
    }

    if (!objetivoImplantacaoFeito(item)) {
      objetivo.appendChild(construirPainelImpedimentosObjetivo(item, podeEditar));
    }

    if (podeEditar && editando) {
      const formItem = document.createElement("form");
      formItem.className = "marco-extra-form ficha-objetivo-subatividade-form ficha-objetivo-edicao";
      const inputItem = document.createElement("input");
      inputItem.type = "text";
      inputItem.maxLength = 300;
      inputItem.placeholder = "Nova sub-atividade...";
      inputItem.setAttribute("aria-label", `Nova sub-atividade para ${item.nome}`);
      const adicionarItem = document.createElement("button");
      adicionarItem.type = "submit";
      adicionarItem.className = "btn-add-inline btn-sm";
      adicionarItem.textContent = "Adicionar etapa";
      formItem.append(inputItem, adicionarItem);
      formItem.addEventListener("submit", (event) => {
        event.preventDefault();
        const textoNovo = inputItem.value.trim();
        if (!textoNovo) return;
        item.itens = item.itens || [];
        item.itens.push({ id: novoIdItemMarco(), texto: textoNovo, feito: false });
        marcarObjetivosImplantacaoAlterados();
        substituirCartaoObjetivoImplantacao(item);
      });
      objetivo.appendChild(formItem);

      const acoesEdicao = document.createElement("div");
      acoesEdicao.className = "ficha-objetivo-acoes-edicao";
      if (!item.universal) {
        const excluirObjetivo = document.createElement("button");
        excluirObjetivo.type = "button";
        excluirObjetivo.className = "btn-secondary ficha-objetivo-excluir";
        excluirObjetivo.textContent = "Excluir objetivo";
        excluirObjetivo.addEventListener("click", () => {
          if (!confirm(`Excluir o objetivo "${item.nome}" e todas as suas sub-atividades?`)) return;
          objetivosImplantacaoEmEdicao.delete(objetivoId);
          const eraUltimo = objetivosImplantacaoRascunho.length === 1;
          objetivosImplantacaoRascunho = objetivosImplantacaoRascunho.filter((outro) => outro.id !== item.id);
          marcarObjetivosImplantacaoAlterados();
          if (eraUltimo) { atualizarPainelObjetivosImplantacao(); return; }
          objetivo.remove();
          atualizarResumoVisualObjetivosImplantacao();
        });
        acoesEdicao.appendChild(excluirObjetivo);
      }
      const salvarEdicao = document.createElement("button");
      salvarEdicao.type = "button";
      salvarEdicao.className = "btn-primary ficha-objetivo-salvar-edicao";
      salvarEdicao.textContent = "Concluir edição";
      salvarEdicao.title = "As alterações já salvam sozinhas — isso só fecha o modo de edição.";
      salvarEdicao.addEventListener("click", () => salvarObjetivosImplantacao(objetivoId));
      acoesEdicao.appendChild(salvarEdicao);
      objetivo.appendChild(acoesEdicao);
    }
    return objetivo;
}

// Conclusão do objetivo é sempre manual e independente das sub-atividades
// (decisão do Dashboard de Implantação, ver docs/HISTORICO_DECISOES.md) — os
// itens abaixo são só um checklist de apoio, nunca determinam `feito`.
function objetivoImplantacaoFeito(item) {
  return item.feito === true;
}

const DIAGNOSTICO_PRONTIDAO_PERGUNTAS = [
  ["possui_equipamentos", "Possui equipamentos?"],
  ["possui_chips", "Possui chips/SIM cards?"],
  ["possui_operacao_definida", "Possui operação definida?"],
  ["possui_clientes_proprios", "Possui clientes para iniciar?"],
  ["equipe_disponivel_treinamento", "Possui equipe disponível para treinamento?"],
  ["estrutura_para_operar", "Já possui estrutura para começar a operar?"],
];
const DIAGNOSTICO_PRONTIDAO_CLASSIFICACOES = {
  pronto: "Pronto para iniciar",
  parcial: "Parcialmente preparado",
  nao_preparado: "Não preparado para iniciar",
  nao_avaliado: "Não avaliado",
};

function textoResumoDiagnostico(diagnostico) {
  const rotulo = DIAGNOSTICO_PRONTIDAO_CLASSIFICACOES[diagnostico.classificacao] || diagnostico.classificacao;
  return diagnostico.nota != null ? `Nota ${diagnostico.nota.toFixed(1)}/10 — ${rotulo}` : rotulo;
}

function construirPainelDiagnosticoProntidao() {
  const podeEditar = USUARIO_PERFIL_ATUAL !== "visualizacao";
  const secao = document.createElement("section");
  secao.className = "ficha-painel ficha-diagnostico-secao";
  const titulo = document.createElement("h3");
  titulo.textContent = "Diagnóstico de Implantação";
  secao.appendChild(titulo);

  const cabecalho = document.createElement("button");
  cabecalho.type = "button";
  cabecalho.className = "btn-secondary ficha-objetivo-impedimentos-toggle";
  cabecalho.disabled = true;
  cabecalho.append(document.createTextNode("Ver/editar"));
  const resumoChip = document.createElement("span");
  resumoChip.className = "ficha-diagnostico-classificacao";
  resumoChip.textContent = "Carregando...";
  cabecalho.appendChild(resumoChip);
  cabecalho.setAttribute("aria-expanded", "false");

  // Corpo colapsado por padrão e recolhido de novo depois de salvar — o
  // resumo (nota + classificação) no botão já basta pra leitura rápida, sem
  // deixar o card do objetivo universal poluído de informação (pedido
  // explícito da usuária).
  const corpo = document.createElement("div");
  corpo.className = "ficha-diagnostico-corpo";
  corpo.hidden = true;

  cabecalho.addEventListener("click", () => {
    if (cabecalho.disabled) return;
    const abrir = corpo.hidden;
    corpo.hidden = !abrir;
    cabecalho.setAttribute("aria-expanded", abrir ? "true" : "false");
  });

  secao.append(cabecalho, corpo);

  const cliente = objetivosImplantacaoCliente;
  if (cliente) {
    fetch(`/api/clientes/${cliente.id}/diagnostico-prontidao`)
      .then(parseJsonResponse)
      .then((data) => {
        cabecalho.disabled = false;
        if (!data.ok) {
          resumoChip.textContent = data.error || "Falha ao carregar";
          return;
        }
        resumoChip.className = `ficha-diagnostico-classificacao ficha-diagnostico-classificacao-${data.diagnostico.classificacao}`;
        resumoChip.textContent = textoResumoDiagnostico(data.diagnostico);
        corpo.appendChild(construirFormDiagnosticoProntidao(cliente.id, data.diagnostico, podeEditar, resumoChip, corpo, cabecalho));
      })
      .catch((error) => {
        cabecalho.disabled = false;
        resumoChip.textContent = String(error);
      });
  }

  return secao;
}

function construirFormDiagnosticoProntidao(clienteId, diagnostico, podeEditar, resumoChip, corpo, cabecalho) {
  const form = document.createElement("div");
  form.className = "ficha-diagnostico-form";

  const selects = {};
  DIAGNOSTICO_PRONTIDAO_PERGUNTAS.forEach(([campo, pergunta]) => {
    const label = document.createElement("label");
    label.className = "ficha-diagnostico-campo";
    label.appendChild(document.createTextNode(pergunta));
    const select = document.createElement("select");
    select.disabled = !podeEditar;
    [["", "Não avaliado"], ["true", "Sim"], ["false", "Não"]].forEach(([valor, texto]) => {
      const opcao = document.createElement("option");
      opcao.value = valor;
      opcao.textContent = texto;
      select.appendChild(opcao);
    });
    const atual = diagnostico[campo];
    select.value = atual === true ? "true" : atual === false ? "false" : "";
    selects[campo] = select;
    label.appendChild(select);
    form.appendChild(label);
  });

  const observacoesLabel = document.createElement("label");
  observacoesLabel.className = "ficha-diagnostico-campo ficha-diagnostico-campo-largo";
  observacoesLabel.appendChild(document.createTextNode("Observações"));
  const observacoesInput = document.createElement("textarea");
  observacoesInput.maxLength = 2000;
  observacoesInput.rows = 2;
  observacoesInput.disabled = !podeEditar;
  observacoesInput.value = diagnostico.observacoes || "";
  observacoesLabel.appendChild(observacoesInput);
  form.appendChild(observacoesLabel);

  if (podeEditar) {
    const salvar = document.createElement("button");
    salvar.type = "button";
    salvar.className = "btn-primary";
    salvar.textContent = "Salvar diagnóstico";
    salvar.addEventListener("click", async () => {
      salvar.disabled = true;
      try {
        const corpo = { observacoes: observacoesInput.value.trim() };
        DIAGNOSTICO_PRONTIDAO_PERGUNTAS.forEach(([campo]) => {
          const valor = selects[campo].value;
          corpo[campo] = valor === "" ? null : valor === "true";
        });
        const response = await fetch(`/api/clientes/${clienteId}/diagnostico-prontidao`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
        });
        const data = await parseJsonResponse(response);
        if (!data.ok) { alert(data.error || "Falha ao salvar o diagnóstico."); return; }
        resumoChip.className = `ficha-diagnostico-classificacao ficha-diagnostico-classificacao-${data.diagnostico.classificacao}`;
        resumoChip.textContent = textoResumoDiagnostico(data.diagnostico);
        // Recolhe de novo depois de salvar — evita o card do objetivo
        // universal ficar com o formulário inteiro aberto pra sempre.
        corpo.hidden = true;
        cabecalho.setAttribute("aria-expanded", "false");
      } finally {
        salvar.disabled = false;
      }
    });
    form.appendChild(salvar);
  }

  return form;
}

function construirPainelImpedimentosObjetivo(item, podeEditar) {
  const painel = document.createElement("div");
  painel.className = "ficha-objetivo-impedimentos";

  const aberto = objetivosImpedimentosAbertos.has(String(item.id));
  const cabecalho = document.createElement("button");
  cabecalho.type = "button";
  cabecalho.className = "ficha-objetivo-impedimentos-toggle ficha-disclosure-toggle";
  cabecalho.setAttribute("aria-expanded", aberto ? "true" : "false");
  const rotulo = item.impedimentos_ativos
    ? `Impedimentos (${item.impedimentos_ativos} ativo${item.impedimentos_ativos === 1 ? "" : "s"})`
    : "Impedimentos";
  // Seta de disclosure (mesmo ícone/comportamento dos grupos do sidebar:
  // expand_more, girando com aria-expanded) — deixa claro que é um
  // expandir/recolher, não uma ação.
  const seta = document.createElement("span");
  seta.className = "material-symbols-outlined ficha-objetivo-impedimentos-seta";
  seta.textContent = "expand_more";
  seta.setAttribute("aria-hidden", "true");
  cabecalho.append(document.createTextNode(rotulo), seta);

  // Classe "hidden" (padrão do projeto, display:none !important) em vez do
  // atributo nativo hidden — a classe ficha-objetivo-impedimentos-corpo tem
  // display:flex no CSS, que empata em especificidade com o [hidden] do
  // navegador e ganha por vir depois; o atributo sozinho nunca escondia nada.
  const corpo = document.createElement("div");
  corpo.className = `ficha-objetivo-impedimentos-corpo${aberto ? "" : " hidden"}`;

  cabecalho.addEventListener("click", async () => {
    const abrir = corpo.classList.contains("hidden");
    corpo.classList.toggle("hidden", !abrir);
    cabecalho.setAttribute("aria-expanded", abrir ? "true" : "false");
    if (abrir) {
      objetivosImpedimentosAbertos.add(String(item.id));
      await renderizarCorpoImpedimentosObjetivo(item, corpo, podeEditar);
    } else {
      objetivosImpedimentosAbertos.delete(String(item.id));
    }
  });

  painel.append(cabecalho, corpo);
  if (aberto) renderizarCorpoImpedimentosObjetivo(item, corpo, podeEditar);
  return painel;
}

// Cache (objetivosImpedimentosCache) é lido aqui antes de ir pra rede — sem
// isso, toda vez que o card reconstrói com o painel já aberto (re-render do
// auto-save, trocar de aba e voltar, etc.) refazia a mesma consulta. Só
// invalida de verdade quando o impedimento muda (resolver/reabrir/criar).
async function renderizarCorpoImpedimentosObjetivo(item, corpo, podeEditar) {
  const idStr = String(item.id);
  if (objetivosImpedimentosCache.has(idStr)) {
    renderizarListaImpedimentos(objetivosImpedimentosCache.get(idStr), item, corpo, podeEditar);
    return;
  }
  corpo.replaceChildren();
  const carregando = document.createElement("p");
  carregando.className = "placeholder";
  carregando.textContent = "Carregando impedimentos...";
  corpo.appendChild(carregando);

  const cliente = objetivosImplantacaoCliente;
  if (!cliente) return;
  let impedimentos;
  try {
    const response = await fetch(`/api/clientes/${cliente.id}/objetivos/${item.id}/impedimentos`);
    const data = await parseJsonResponse(response);
    if (!data.ok) throw new Error(data.error || "Falha ao carregar impedimentos.");
    impedimentos = data.impedimentos;
    objetivosImpedimentosCache.set(idStr, impedimentos);
  } catch (error) {
    corpo.replaceChildren();
    const erro = document.createElement("p");
    erro.className = "placeholder";
    erro.textContent = String(error.message || error);
    corpo.appendChild(erro);
    return;
  }
  renderizarListaImpedimentos(impedimentos, item, corpo, podeEditar);
}

function renderizarListaImpedimentos(impedimentos, item, corpo, podeEditar) {
  corpo.replaceChildren();
  if (!impedimentos.length) {
    const vazio = document.createElement("p");
    vazio.className = "placeholder";
    vazio.textContent = "Nenhum impedimento registrado.";
    corpo.appendChild(vazio);
  } else {
    const lista = document.createElement("div");
    lista.className = "ficha-objetivo-impedimentos-lista";
    impedimentos.forEach((impedimento) => lista.appendChild(construirLinhaImpedimento(impedimento, item, corpo, podeEditar)));
    corpo.appendChild(lista);
  }

  if (podeEditar) {
    corpo.appendChild(construirFormNovoImpedimento(item, corpo));
  }
}

function construirLinhaImpedimento(impedimento, item, corpo, podeEditar) {
  const linha = document.createElement("article");
  linha.className = `ficha-impedimento${impedimento.status === "resolvido" ? " resolvido" : ""}`;

  const cabecalho = document.createElement("div");
  cabecalho.className = "ficha-impedimento-cabecalho";
  const titulo = document.createElement("strong");
  titulo.textContent = `${impedimento.categoria} — ${RESPONSABILIDADE_ROTULOS[impedimento.responsabilidade] || impedimento.responsabilidade}`;
  const statusChip = document.createElement("span");
  statusChip.className = `ficha-impedimento-status ${impedimento.status}`;
  statusChip.textContent = impedimento.status === "resolvido" ? "Resolvido" : "Ativo";
  cabecalho.append(titulo, statusChip);
  linha.appendChild(cabecalho);

  const datas = document.createElement("p");
  datas.className = "ficha-impedimento-datas";
  const inicio = impedimento.data_inicio ? (formatarDataBRSimples(impedimento.data_inicio) || impedimento.data_inicio) : "—";
  const fim = impedimento.data_resolucao ? (formatarDataBRSimples(impedimento.data_resolucao) || impedimento.data_resolucao) : "em aberto";
  datas.textContent = `De ${inicio} até ${fim}`;
  linha.appendChild(datas);

  if (impedimento.descricao) {
    const descricao = document.createElement("p");
    descricao.textContent = impedimento.descricao;
    linha.appendChild(descricao);
  }
  if (impedimento.proxima_acao) {
    const proximaAcao = document.createElement("p");
    proximaAcao.className = "ficha-impedimento-proxima-acao";
    proximaAcao.textContent = `Próxima ação: ${impedimento.proxima_acao}`;
    linha.appendChild(proximaAcao);
  }

  if (podeEditar) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-impedimento-acoes";
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "btn-secondary";
    const resolvendo = impedimento.status !== "resolvido";
    botao.textContent = resolvendo ? "Marcar como resolvido" : "Reabrir";
    botao.addEventListener("click", async () => {
      botao.disabled = true;
      try {
        const url = resolvendo ? `/api/impedimentos/${impedimento.id}/resolver` : `/api/impedimentos/${impedimento.id}/reabrir`;
        const response = await fetch(url, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const data = await parseJsonResponse(response);
        if (!data.ok) { alert(data.error || "Falha ao atualizar impedimento."); return; }
        objetivosImpedimentosCache.delete(String(item.id));
        await atualizarObjetivosImplantacaoAposImpedimento(item.id);
      } finally {
        botao.disabled = false;
      }
    });
    acoes.appendChild(botao);
    linha.appendChild(acoes);
  }

  return linha;
}

function construirFormNovoImpedimento(item, corpo) {
  const form = document.createElement("form");
  form.className = "marco-extra-form ficha-impedimento-form";

  const responsabilidadeSelect = document.createElement("select");
  responsabilidadeSelect.setAttribute("aria-label", "Responsabilidade do impedimento");
  [["", "Responsabilidade..."], ["cliente", "Cliente"], ["systemsat", "Systemsat"], ["terceiro", "Terceiro"]]
    .forEach(([valor, texto]) => {
      const opcao = document.createElement("option");
      opcao.value = valor;
      opcao.textContent = texto;
      responsabilidadeSelect.appendChild(opcao);
    });

  const categoriaSelect = document.createElement("select");
  categoriaSelect.setAttribute("aria-label", "Categoria do impedimento");
  categoriaSelect.disabled = true;
  const opcaoCategoriaPadrao = document.createElement("option");
  opcaoCategoriaPadrao.value = "";
  opcaoCategoriaPadrao.textContent = "Categoria...";
  categoriaSelect.appendChild(opcaoCategoriaPadrao);

  responsabilidadeSelect.addEventListener("change", async () => {
    categoriaSelect.replaceChildren(opcaoCategoriaPadrao);
    categoriaSelect.disabled = !responsabilidadeSelect.value;
    if (!responsabilidadeSelect.value) return;
    const categorias = await obterCategoriasImpedimento();
    (categorias[responsabilidadeSelect.value] || []).forEach((categoria) => {
      const opcao = document.createElement("option");
      opcao.value = categoria;
      opcao.textContent = categoria;
      categoriaSelect.appendChild(opcao);
    });
  });

  const descricaoInput = document.createElement("input");
  descricaoInput.type = "text";
  descricaoInput.maxLength = 2000;
  descricaoInput.placeholder = "Descrição do impedimento...";
  descricaoInput.setAttribute("aria-label", "Descrição do impedimento");

  const dataInicioInput = document.createElement("input");
  dataInicioInput.type = "date";
  dataInicioInput.setAttribute("aria-label", "Data de início do impedimento");

  const adicionar = document.createElement("button");
  adicionar.type = "submit";
  adicionar.className = "btn-add-inline btn-sm";
  adicionar.textContent = "Registrar impedimento";

  form.append(responsabilidadeSelect, categoriaSelect, descricaoInput, dataInicioInput, adicionar);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!responsabilidadeSelect.value || !categoriaSelect.value) {
      alert("Selecione a responsabilidade e a categoria do impedimento.");
      return;
    }
    const cliente = objetivosImplantacaoCliente;
    if (!cliente) return;
    adicionar.disabled = true;
    try {
      const response = await fetch(`/api/clientes/${cliente.id}/objetivos/${item.id}/impedimentos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          responsabilidade: responsabilidadeSelect.value,
          categoria: categoriaSelect.value,
          descricao: descricaoInput.value.trim(),
          data_inicio: dataInicioInput.value || "",
        }),
      });
      const data = await parseJsonResponse(response);
      if (!data.ok) { alert(data.error || "Falha ao registrar impedimento."); return; }
      objetivosImpedimentosCache.delete(String(item.id));
      await atualizarObjetivosImplantacaoAposImpedimento(item.id);
    } finally {
      adicionar.disabled = false;
    }
  });
  return form;
}

let _categoriasImpedimentoCache = null;
async function obterCategoriasImpedimento() {
  if (_categoriasImpedimentoCache) return _categoriasImpedimentoCache;
  const response = await fetch("/api/impedimentos/categorias");
  const data = await parseJsonResponse(response);
  _categoriasImpedimentoCache = data.ok ? data.categorias : {};
  return _categoriasImpedimentoCache;
}

// Depois de criar/resolver/reabrir um impedimento, recarrega os objetivos do
// servidor (prazo_ajustado_dias/impedimentos_ativos mudaram) e redesenha só
// o cartão afetado, preservando o painel de impedimentos aberto.
async function atualizarObjetivosImplantacaoAposImpedimento(objetivoId) {
  const cliente = objetivosImplantacaoCliente;
  if (!cliente) return;
  try {
    const response = await fetch(`/api/clientes/${cliente.id}/objetivos-implantacao-detalhados`);
    const data = await parseJsonResponse(response);
    if (!data.ok) return;
    objetivosImplantacaoRascunho = data.objetivos;
    const atualizado = objetivosImplantacaoRascunho.find((obj) => String(obj.id) === String(objetivoId));
    if (atualizado) substituirCartaoObjetivoImplantacao(atualizado);
    atualizarResumoVisualObjetivosImplantacao();
  } catch (error) {
    // Silencioso — a próxima abertura da ficha/painel traz o estado certo.
  }
}

function calcularResumoProgressoObjetivosImplantacao() {
  const totalObjetivos = objetivosImplantacaoRascunho.length;
  let objetivosConcluidos = 0;
  let totalSubatividades = 0;
  let subatividadesConcluidas = 0;
  let progressoAcumulado = 0;

  objetivosImplantacaoRascunho.forEach((item) => {
    const subatividades = item.itens || [];
    const concluidas = subatividades.filter((subatividade) => subatividade.feito).length;
    totalSubatividades += subatividades.length;
    subatividadesConcluidas += concluidas;
    if (objetivoImplantacaoFeito(item)) objetivosConcluidos += 1;
    progressoAcumulado += objetivoImplantacaoFeito(item)
      ? 1
      : subatividades.length
        ? concluidas / subatividades.length
        : 0;
  });

  return {
    objetivosConcluidos,
    totalObjetivos,
    subatividadesConcluidas,
    totalSubatividades,
    percentual: totalObjetivos ? Math.round(progressoAcumulado / totalObjetivos * 100) : 0,
  };
}

function atualizarProgressoVisualCartaoObjetivo(item, objetivo) {
  const subatividades = item.itens || [];
  const concluidos = subatividades.filter((subatividade) => subatividade.feito).length;
  const percentual = subatividades.length ? Math.round(concluidos / subatividades.length * 100) : 0;
  const progressoTexto = objetivo.querySelector(".ficha-objetivo-progresso-texto");
  if (progressoTexto) {
    progressoTexto.textContent = `${concluidos} de ${subatividades.length} sub-atividades concluídas (${percentual}%)`;
  }
  const progressoBarraFill = objetivo.querySelector(".ficha-objetivo-progresso-barra-fill");
  if (progressoBarraFill) progressoBarraFill.style.width = `${percentual}%`;
  objetivo.classList.toggle("subatividades-concluidas", subatividades.length > 0 && concluidos === subatividades.length);
  objetivo.querySelectorAll(".ficha-objetivo-subatividade").forEach((linha, indice) => {
    linha.classList.toggle("feito", subatividades[indice]?.feito === true);
  });
}

function atualizarResumoVisualObjetivosImplantacao() {
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  if (!painel) return;
  const resumoProgresso = calcularResumoProgressoObjetivosImplantacao();
  const textoResumo = painel.querySelector(".ficha-objetivos-contador-texto");
  const progressoGeral = painel.querySelector(".ficha-objetivos-progresso-geral");
  const percentualGeral = resumoProgresso.percentual;
  if (progressoGeral) {
    progressoGeral.classList.toggle(
      "concluido",
      resumoProgresso.totalObjetivos > 0 && percentualGeral === 100,
    );
    if (textoResumo) {
      textoResumo.textContent = `${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos concluídos · ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades`;
    }
    const percentualResumo = progressoGeral.querySelector(".ficha-objetivos-progresso-geral-percentual");
    if (percentualResumo) percentualResumo.textContent = `${percentualGeral}%`;
    const trilhoProgresso = progressoGeral.querySelector(".ficha-objetivos-progresso-geral-trilho");
    if (trilhoProgresso) {
      trilhoProgresso.setAttribute("aria-valuenow", String(percentualGeral));
      trilhoProgresso.setAttribute(
        "aria-valuetext",
        `${percentualGeral}% de progresso geral; ${resumoProgresso.objetivosConcluidos} de ${resumoProgresso.totalObjetivos} objetivos e ${resumoProgresso.subatividadesConcluidas} de ${resumoProgresso.totalSubatividades} sub-atividades concluídas`,
      );
    }
    const preenchimentoProgresso = progressoGeral.querySelector(".ficha-objetivos-progresso-geral-preenchimento");
    if (preenchimentoProgresso) preenchimentoProgresso.style.width = `${percentualGeral}%`;
  }

  objetivosImplantacaoRascunho.forEach((item) => {
    const objetivo = painel.querySelector(`.ficha-objetivo[data-objetivo-id="${CSS.escape(String(item.id))}"]`);
    if (!objetivo) return;
    const concluido = objetivoImplantacaoFeito(item);
    objetivo.classList.toggle("feito", concluido);
    atualizarProgressoVisualCartaoObjetivo(item, objetivo);
    const dataResumo = objetivo.querySelector(".ficha-objetivo-data-resumo");
    if (dataResumo) {
      dataResumo.textContent = item.concluido_em
        ? `Concluído em ${formatarDataBRSimples(item.concluido_em) || item.concluido_em}`
        : "Sem data de conclusão";
    }
  });
}

function marcarObjetivosImplantacaoAlterados() {
  objetivosImplantacaoAlterado = true;
  atualizarEstadoSalvamentoObjetivosImplantacao("Salvando alterações...", true);
  // Debounce: só dispara o PUT depois de meio segundo sem nenhuma mudança
  // nova, pra um clique rápido em vários checkboxes/sub-atividades virar um
  // salvamento só, não um por clique.
  if (objetivosImplantacaoAutoSalvarTimer) clearTimeout(objetivosImplantacaoAutoSalvarTimer);
  objetivosImplantacaoAutoSalvarTimer = setTimeout(() => {
    objetivosImplantacaoAutoSalvarTimer = null;
    salvarObjetivosImplantacao();
  }, 600);
}

// Atualiza só o texto de status (sem reconstruir os cartões) — chamado o
// tempo todo pelo auto-save, inclusive enquanto um cartão está em edição
// (reconstruir tudo nesse momento perderia o foco/texto sendo digitado).
function atualizarEstadoSalvamentoObjetivosImplantacao(texto, pendente) {
  const painel = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  const estadoSalvamento = painel?.querySelector(".ficha-objetivos-estado-salvamento");
  if (!estadoSalvamento) return;
  estadoSalvamento.textContent = texto;
  estadoSalvamento.classList.toggle("pendente", pendente);
}

function selecionarAbaAdicionarObjetivo(aba) {
  const usarTemplates = aba === "template";
  document.querySelectorAll(".objetivo-adicionar-tab").forEach((botao) => {
    const ativo = botao.dataset.tab === aba;
    botao.classList.toggle("ativo", ativo);
    botao.setAttribute("aria-selected", String(ativo));
  });
  el("objetivo-adicionar-painel-template").classList.toggle("hidden", !usarTemplates);
  formularioObjetivoPersonalizado.classList.toggle("hidden", usarTemplates);
}

function atualizarBotaoAplicarTemplatesObjetivo() {
  botaoAplicarTemplatesAdicionarObjetivo.disabled = objetivosAdicionarTemplatesSelecionados.size === 0;
  const quantidade = objetivosAdicionarTemplatesSelecionados.size;
  botaoAplicarTemplatesAdicionarObjetivo.querySelector(".objetivo-adicionar-aplicar-texto").textContent =
    quantidade > 1 ? `Aplicar ${quantidade} templates selecionados` : "Aplicar template selecionado";
}

function renderizarTemplatesModalAdicionarObjetivo() {
  gridTemplatesAdicionarObjetivo.replaceChildren();
  const templates = objetivosTemplatesCache || [];
  if (!templates.length) {
    estadoTemplatesAdicionarObjetivo.textContent = "Nenhum template disponível. Você pode criar um objetivo personalizado na outra opção.";
    estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
    atualizarBotaoAplicarTemplatesObjetivo();
    return;
  }

  estadoTemplatesAdicionarObjetivo.textContent = "";
  estadoTemplatesAdicionarObjetivo.classList.add("hidden");
  templates.forEach((template) => {
    const opcao = document.createElement("label");
    opcao.className = "objetivo-adicionar-template";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = String(template.id);
    checkbox.checked = objetivosAdicionarTemplatesSelecionados.has(checkbox.value);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) objetivosAdicionarTemplatesSelecionados.add(checkbox.value);
      else objetivosAdicionarTemplatesSelecionados.delete(checkbox.value);
      opcao.classList.toggle("selecionado", checkbox.checked);
      atualizarBotaoAplicarTemplatesObjetivo();
    });

    const conteudo = document.createElement("span");
    conteudo.className = "objetivo-adicionar-template-conteudo";
    const topo = document.createElement("span");
    topo.className = "objetivo-adicionar-template-topo";
    const nome = document.createElement("strong");
    nome.textContent = template.nome;
    topo.appendChild(nome);
    if (template.prazo_dias) {
      const prazo = document.createElement("span");
      prazo.className = "objetivo-adicionar-template-prazo";
      prazo.textContent = `${template.prazo_dias} dias`;
      topo.appendChild(prazo);
    }
    const resumo = document.createElement("span");
    resumo.className = "objetivo-adicionar-template-resumo";
    const itens = template.itens || [];
    resumo.textContent = itens.length
      ? `${itens.length} sub-atividade${itens.length === 1 ? "" : "s"}`
      : "Sem sub-atividades";
    conteudo.append(topo, resumo);
    opcao.append(checkbox, conteudo);
    opcao.classList.toggle("selecionado", checkbox.checked);
    gridTemplatesAdicionarObjetivo.appendChild(opcao);
  });
  atualizarBotaoAplicarTemplatesObjetivo();
}

async function carregarTemplatesModalAdicionarObjetivo() {
  estadoTemplatesAdicionarObjetivo.textContent = "Carregando templates...";
  estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
  botaoAplicarTemplatesAdicionarObjetivo.disabled = true;
  try {
    if (!objetivosTemplatesCache) {
      if (!objetivosTemplatesRequisicao) {
        objetivosTemplatesRequisicao = fetch("/api/objetivos-templates")
          .then(parseJsonResponse)
          .then((data) => {
            if (!data.ok) throw new Error(data.error || "Falha ao carregar templates.");
            objetivosTemplatesCache = data.templates || [];
            return objetivosTemplatesCache;
          })
          .finally(() => { objetivosTemplatesRequisicao = null; });
      }
      await objetivosTemplatesRequisicao;
    }
    if (!overlayAdicionarObjetivo.isConnected || overlayAdicionarObjetivo.classList.contains("hidden")) return;
    renderizarTemplatesModalAdicionarObjetivo();
  } catch (error) {
    if (overlayAdicionarObjetivo.classList.contains("hidden")) return;
    gridTemplatesAdicionarObjetivo.replaceChildren();
    estadoTemplatesAdicionarObjetivo.textContent = `Não foi possível carregar templates: ${String(error)}`;
    estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
    atualizarBotaoAplicarTemplatesObjetivo();
  }
}

function abrirModalAdicionarObjetivo() {
  objetivosAdicionarTemplatesSelecionados.clear();
  objetivoAdicionarElementoOrigem = document.activeElement;
  selecionarAbaAdicionarObjetivo("template");
  gridTemplatesAdicionarObjetivo.replaceChildren();
  estadoTemplatesAdicionarObjetivo.textContent = "Carregando templates...";
  estadoTemplatesAdicionarObjetivo.classList.remove("hidden");
  atualizarBotaoAplicarTemplatesObjetivo();
  overlayAdicionarObjetivo.classList.remove("hidden");
  carregarTemplatesModalAdicionarObjetivo();
  el("objetivo-adicionar-fechar").focus();
}

function fecharModalAdicionarObjetivo() {
  if (overlayAdicionarObjetivo.classList.contains("hidden")) return;
  overlayAdicionarObjetivo.classList.add("hidden");
  const origem = objetivoAdicionarElementoOrigem;
  objetivoAdicionarElementoOrigem = null;
  if (origem?.isConnected) origem.focus();
  else el("ficha-cliente-corpo").querySelector(".ficha-objetivos-abrir-adicionar")?.focus();
}

el("objetivo-adicionar-fechar").addEventListener("click", fecharModalAdicionarObjetivo);
overlayAdicionarObjetivo.addEventListener("click", (event) => {
  if (event.target === overlayAdicionarObjetivo) fecharModalAdicionarObjetivo();
});
document.querySelectorAll(".objetivo-adicionar-tab").forEach((botao) => {
  botao.addEventListener("click", () => selecionarAbaAdicionarObjetivo(botao.dataset.tab));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !overlayAdicionarObjetivo.classList.contains("hidden")) {
    fecharModalAdicionarObjetivo();
  }
});

botaoAplicarTemplatesAdicionarObjetivo.addEventListener("click", () => {
  const selecionados = (objetivosTemplatesCache || []).filter((template) =>
    objetivosAdicionarTemplatesSelecionados.has(String(template.id))
  );
  if (!selecionados.length) return;
  const ordemInicial = objetivosImplantacaoRascunho.length;
  adicionarObjetivosImplantacaoNaTela(selecionados.map((template, indice) => ({
    id: novoIdItemMarco(),
    nome: template.nome,
    ordem: ordemInicial + indice,
    feito: false,
    concluido_em: "",
    prazo_dias: template.prazo_dias ?? null,
    origem_template_id: template.id,
    itens: (template.itens || []).map((subatividade) => ({
      id: novoIdItemMarco(),
      texto: subatividade.texto,
      feito: false,
      concluido_em: "",
    })),
  })));
  fecharModalAdicionarObjetivo();
});

function atualizarPrevisaoObjetivoPersonalizado() {
  const prazoDias = Number(inputPrazoObjetivoPersonalizado.value);
  const prazoValido = Number.isInteger(prazoDias) && prazoDias > 0 && prazoDias <= 3650;
  if (!prazoValido) {
    previsaoObjetivoPersonalizado.textContent = "";
    previsaoObjetivoPersonalizado.classList.add("hidden");
    return;
  }
  const data = new Date();
  data.setHours(0, 0, 0, 0);
  data.setDate(data.getDate() + prazoDias);
  previsaoObjetivoPersonalizado.textContent =
    `Previsão de conclusão: ${data.toLocaleDateString("pt-BR")} (${prazoDias} dias a partir de hoje).`;
  previsaoObjetivoPersonalizado.classList.remove("hidden");
}

inputPrazoObjetivoPersonalizado.addEventListener("input", atualizarPrevisaoObjetivoPersonalizado);
formularioObjetivoPersonalizado.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!formularioObjetivoPersonalizado.reportValidity()) return;
  const nome = inputNomeObjetivoPersonalizado.value.trim();
  if (!nome) {
    inputNomeObjetivoPersonalizado.focus();
    return;
  }
  const prazoValor = inputPrazoObjetivoPersonalizado.value.trim();
  const prazoDias = prazoValor ? Number(prazoValor) : null;
  if (prazoDias !== null && (!Number.isInteger(prazoDias) || prazoDias < 1 || prazoDias > 3650)) {
    inputPrazoObjetivoPersonalizado.setCustomValidity("Informe um prazo entre 1 e 3650 dias.");
    formularioObjetivoPersonalizado.reportValidity();
    inputPrazoObjetivoPersonalizado.addEventListener("input", () => inputPrazoObjetivoPersonalizado.setCustomValidity(""), { once: true });
    return;
  }
  adicionarObjetivosImplantacaoNaTela([{
    id: novoIdItemMarco(),
    nome,
    ordem: objetivosImplantacaoRascunho.length,
    feito: false,
    concluido_em: "",
    prazo_dias: prazoDias,
    origem_template_id: null,
    itens: [],
  }]);
  formularioObjetivoPersonalizado.reset();
  atualizarPrevisaoObjetivoPersonalizado();
  fecharModalAdicionarObjetivo();
});

function atualizarPainelObjetivosImplantacao() {
  const atual = el("ficha-cliente-corpo").querySelector(".ficha-objetivos-painel");
  if (!atual) return;
  atual.replaceWith(construirPainelObjetivosImplantacao());
}

// Reconcilia só os ids depois de um salvamento — objetivo/sub-atividade
// novos nascem com id temporário no front (novoIdItemMarco) e só ganham o id
// de verdade do Postgres na resposta deste PUT. "enviados" é o clone exato
// do que foi mandado (mesma ordem/tamanho da resposta, sempre), usado só pra
// casar posição a posição; quem é atualizado de fato é o rascunho AO VIVO
// (por isso não dá pra simplesmente substituir o rascunho pela resposta:
// perderia qualquer edição feita em outro cartão enquanto este PUT estava no
// ar). Resolve também objetivosImplantacaoEmEdicao, que guarda esses ids.
function aplicarIdsReaisObjetivosImplantacao(enviados, recebidos) {
  const mapaIds = new Map();
  enviados.forEach((objetivoEnviado, indice) => {
    const objetivoRecebido = recebidos[indice];
    if (!objetivoRecebido) return;
    if (String(objetivoEnviado.id) !== String(objetivoRecebido.id)) {
      mapaIds.set(String(objetivoEnviado.id), objetivoRecebido.id);
    }
    (objetivoEnviado.itens || []).forEach((itemEnviado, indiceItem) => {
      const itemRecebido = (objetivoRecebido.itens || [])[indiceItem];
      if (itemRecebido && String(itemEnviado.id) !== String(itemRecebido.id)) {
        mapaIds.set(String(itemEnviado.id), itemRecebido.id);
      }
    });
  });
  if (mapaIds.size === 0) return;
  objetivosImplantacaoRascunho.forEach((objetivo) => {
    if (mapaIds.has(String(objetivo.id))) objetivo.id = mapaIds.get(String(objetivo.id));
    (objetivo.itens || []).forEach((item) => {
      if (mapaIds.has(String(item.id))) item.id = mapaIds.get(String(item.id));
    });
  });
  mapaIds.forEach((novoId, idAntigo) => {
    if (objetivosImplantacaoEmEdicao.has(idAntigo)) {
      objetivosImplantacaoEmEdicao.delete(idAntigo);
      objetivosImplantacaoEmEdicao.add(String(novoId));
    }
  });
}

async function salvarObjetivosImplantacao(objetivoIdFecharEdicao = null) {
  const cliente = objetivosImplantacaoCliente;
  if (!cliente) return;
  // Já tem um salvamento no ar: não dispara outro em cima (duplicaria
  // objetivo/sub-atividade nova, que ainda não tem id real) — só marca pra
  // salvar de novo assim que esse terminar, com o estado mais recente.
  if (objetivosImplantacaoSalvando) {
    objetivosImplantacaoReSalvarPendente = true;
    if (objetivoIdFecharEdicao !== null) objetivosImplantacaoReSalvarFecharEdicaoId = objetivoIdFecharEdicao;
    return;
  }
  if (!objetivosImplantacaoAlterado) {
    if (objetivoIdFecharEdicao !== null) {
      objetivosImplantacaoEmEdicao.delete(String(objetivoIdFecharEdicao));
      const objetivo = objetivosImplantacaoRascunho.find((item) => String(item.id) === String(objetivoIdFecharEdicao));
      if (objetivo) substituirCartaoObjetivoImplantacao(objetivo);
    }
    return;
  }
  if (objetivosImplantacaoAutoSalvarTimer) {
    clearTimeout(objetivosImplantacaoAutoSalvarTimer);
    objetivosImplantacaoAutoSalvarTimer = null;
  }
  objetivosImplantacaoSalvando = true;
  // Clone fixo do que está sendo enviado agora — ver aplicarIdsReaisObjetivosImplantacao.
  const enviados = JSON.parse(JSON.stringify(objetivosImplantacaoRascunho));
  let sucesso = false;
  try {
    const response = await fetch(`/api/clientes/${cliente.id}/objetivos-implantacao-detalhados`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objetivos: enviados }),
    });
    const data = await parseJsonResponse(response);
    if (!data.ok) {
      alert(`Erro ao salvar objetivos: ${data.error || "falha desconhecida"}`);
      atualizarEstadoSalvamentoObjetivosImplantacao("Erro ao salvar — tente de novo", true);
      return;
    }
    invalidarCacheFichaTimeline(cliente.id);
    cliente.objetivos_implantacao_detalhados = objetivosImplantacaoRascunho;
    aplicarIdsReaisObjetivosImplantacao(enviados, data.objetivos);
    if (objetivoIdFecharEdicao !== null) {
      objetivosImplantacaoEmEdicao.delete(String(objetivoIdFecharEdicao));
    }
    sucesso = true;
  } catch (error) {
    alert(`Erro ao salvar objetivos: ${String(error)}`);
    atualizarEstadoSalvamentoObjetivosImplantacao("Erro ao salvar — tente de novo", true);
  } finally {
    objetivosImplantacaoSalvando = false;
    if (objetivosImplantacaoReSalvarPendente) {
      objetivosImplantacaoReSalvarPendente = false;
      const fecharEdicaoId = objetivosImplantacaoReSalvarFecharEdicaoId;
      objetivosImplantacaoReSalvarFecharEdicaoId = null;
      salvarObjetivosImplantacao(fecharEdicaoId);
    } else {
      if (sucesso) objetivosImplantacaoAlterado = false;
      if (fichaClienteAtual?.implantacao?.id === cliente.id && objetivosImplantacaoEmEdicao.size === 0) {
        atualizarPainelObjetivosImplantacao();
      } else if (sucesso) {
        atualizarEstadoSalvamentoObjetivosImplantacao("Tudo salvo", false);
      }
    }
  }
}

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
