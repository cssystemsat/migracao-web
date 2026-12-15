// --- Flag na Ficha (fase 4, 2026-12-05) -------------------------------------
// As ocorrências vêm junto com /api/ficha (implantacao.flags, mais recente
// primeiro). Toda ação usa os componentes da página Flags
// (abrirOcorrenciaFlag / abrirEncerrarFlag) e, no fim, fichaFlagsAtualizar()
// rebusca só as flags e redesenha cabeçalho + Visão Geral.
const FLAG_NIVEIS_ORDEM = ["yellow", "red", "black"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function fichaFlagAberta(implantacao) {
  return ((implantacao && implantacao.flags) || []).find((f) => f.aberta) || null;
}

function fichaFlagTextoResumo(implantacao) {
  const f = fichaFlagAberta(implantacao);
  return f ? `${f.flag} · ${flagDiasTexto(f)}` : "Sem flag";
}

function fichaFlagComCliente(f, implantacao) {
  return { ...f, cliente: { id: implantacao.id, nome: implantacao.cliente, idcentral: implantacao.idcentral } };
}

async function fichaFlagsAtualizar() {
  const atual = fichaClienteAtual;
  if (!atual || !atual.implantacao) return;
  try {
    const { flags } = await flagApi(`/api/clientes/${atual.implantacao.id}/flags`);
    if (fichaClienteAtual !== atual) return; // trocou de cliente nesse meio tempo
    atual.implantacao.flags = flags;
    const aberta = flags.find((f) => f.aberta);
    atual.implantacao.flag = aberta ? aberta.flag : "";
    fichaClienteCache.delete(atual.idcentral);
    const cab = el("ficha-cliente-cabecalho");
    cab.innerHTML = "";
    cab.appendChild(construirFichaHeader(atual.implantacao, atual.migracao, true));
    if (fichaAbaAtual === "geral" || fichaAbaAtual === "historico") mostrarFichaAba(fichaAbaAtual, { semHistorico: true });
  } catch (e) {
    // Silencioso: a ação em si já deu certo; o F5 mostra o estado novo.
  }
}

function fichaAbrirTratativa(f) {
  abrirOcorrenciaFlag(f.id, { aoMudar: fichaFlagsAtualizar });
}

// Tag da flag aberta (clicável, com menu) ou botão discreto "Sinalizar".
function construirFichaFlagCabecalho(implantacao) {
  if (!implantacao || !implantacao.id) return null;
  const aberta = fichaFlagAberta(implantacao);
  const pode = podeOperarFicha();
  if (!aberta && !pode) return null;
  // Cliente cancelado não abre flag nova (o servidor também recusa).
  if (!aberta && implantacao.churn) return null;

  const wrap = document.createElement("span");
  wrap.className = "ficha-header-nova-tarefa-wrap ficha-flag-wrap";
  const btn = document.createElement("button");
  btn.type = "button";
  const menu = document.createElement("div");
  menu.className = "app-menu-dropdown ficha-header-nova-tarefa-menu hidden";
  wrap.append(btn, menu);

  if (aberta) {
    btn.className = `tag-resumo ${classeFlagTag(aberta.flag)} ficha-flag-tag`;
    btn.innerHTML = '<span class="tag-resumo-bolinha"></span><span></span>';
    btn.lastChild.textContent = `${aberta.flag} · ${flagDiasTexto(aberta)}`;
    btn.title = `${FLAGS_STATUS_ROTULO[aberta.status] || aberta.status} · ${aberta.dias_no_status}d no status`;
    menu.setAttribute("role", "menu");
    const fechar = ligarMenuCabecalhoFicha(wrap, btn, menu);
    menu.appendChild(criarItemMenuCabecalhoFicha("Ver tratativa", () => { fechar(); fichaAbrirTratativa(aberta); }));
    if (pode) {
      FLAG_NIVEIS_ORDEM.filter((n) => n !== aberta.nivel).forEach((n) => {
        const subir = FLAG_NIVEIS_ORDEM.indexOf(n) > FLAG_NIVEIS_ORDEM.indexOf(aberta.nivel);
        menu.appendChild(criarItemMenuCabecalhoFicha(`${subir ? "Escalar" : "Rebaixar"} para ${FLAGS_NIVEL_ROTULO[n]}`, async () => {
          fechar();
          try {
            await flagApi(`/api/flags/${aberta.id}/nivel`, "PUT", { nivel: n });
            fichaFlagsAtualizar();
          } catch (e) {
            alert(e.message);
          }
        }));
      });
      menu.appendChild(criarItemMenuCabecalhoFicha("Encerrar flag", () => {
        fechar();
        abrirEncerrarFlag(fichaFlagComCliente(aberta, implantacao), fichaFlagsAtualizar);
      }, "ficha-flag-menu-encerrar"));
    }
    return wrap;
  }

  // Sem flag aberta: "Sinalizar" -> popover com nível + problema (obrigatório).
  btn.className = "btn-ghost btn-sm ficha-flag-sinalizar";
  btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">flag</span><span>Sinalizar</span>';
  btn.title = "Abrir uma flag para este cliente";
  menu.classList.add("ficha-flag-popover");
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", "Sinalizar flag");
  menu.innerHTML = `
    <label class="flags-campo"><span>Nível</span><select>
      <option value="yellow">Yellow</option><option value="red">Red</option><option value="black">Black</option>
    </select></label>
    <label class="flags-campo"><span>Problema</span><textarea rows="3" maxlength="4000" placeholder="Qual é o problema do cliente?"></textarea></label>
    <p class="feed-erro hidden"></p>
    <div class="form-credencial-botoes">
      <button type="button" class="btn-primary btn-sm">Abrir flag</button>
      <button type="button" class="btn-ghost btn-sm">Cancelar</button>
    </div>`;
  const fechar = ligarMenuCabecalhoFicha(wrap, btn, menu);
  const [sel] = menu.getElementsByTagName("select");
  const [txt] = menu.getElementsByTagName("textarea");
  const erro = menu.querySelector(".feed-erro");
  const [btnAbrir, btnCancelar] = menu.querySelectorAll(".form-credencial-botoes button");
  btn.addEventListener("click", () => setTimeout(() => txt.focus(), 0));
  btnCancelar.addEventListener("click", () => fechar());
  btnAbrir.addEventListener("click", async () => {
    erro.classList.add("hidden");
    btnAbrir.disabled = true;
    try {
      // Sem "acompanhantes": o servidor sugere o supervisor da fase.
      await flagApi("/api/flags", "POST", { cliente_id: implantacao.id, nivel: sel.value, problema: txt.value });
      fechar();
      fichaFlagsAtualizar();
    } catch (e) {
      erro.textContent = e.message;
      erro.classList.remove("hidden");
    } finally {
      btnAbrir.disabled = false;
    }
  });
  return wrap;
}

// Tag "Cancelado em dd/mm/aaaa" (cliente com churn): leva direto pra aba
// Churn da Ficha (2026-12-07) — ver/editar/desfazer ficam lá.
function construirFichaChurnCabecalho(implantacao) {
  const churn = implantacao && implantacao.churn;
  if (!churn) return null;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tag-resumo tag-cancelado ficha-flag-tag";
  btn.textContent = `Cancelado em ${formatarDataBRSimples(churn.data_saida) || churn.data_saida}`;
  const motivo = String(churn.motivo_cancelamento || "") || "sem categoria";
  btn.title = [churn.tipo && `Fase: ${churn.tipo}`, `Motivo: ${motivo}`, "Abrir a aba Churn"].filter(Boolean).join("\n");
  btn.addEventListener("click", () => {
    if (fichaAbaAtual === "churn" || !podeSairDaAbaFicha()) return;
    mostrarFichaAba("churn");
  });
  return btn;
}

function flagMesAno(iso) {
  const d = new Date(iso);
  return `${MESES_CURTOS[d.getMonth()]}/${d.getFullYear()}`;
}

// Painel da Visão Geral: flag aberta -> card na cor do nível; só histórico ->
// linha discreta; nunca teve -> nada.
function construirFichaFlagsPainel(implantacao) {
  const flags = (implantacao && implantacao.flags) || [];
  if (!flags.length) return null;
  const aberta = fichaFlagAberta(implantacao);

  if (!aberta) {
    const ultima = flags[0];
    const linha = document.createElement("p");
    linha.className = "ficha-flag-historico-linha";
    linha.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">flag</span><span></span>';
    const qtd = `${flags.length} ocorrência${flags.length === 1 ? "" : "s"}`;
    const desfecho = FLAGS_DESFECHO_ROTULO[ultima.desfecho] || ultima.desfecho;
    linha.lastChild.textContent = `Histórico de flags: ${qtd} · última ${FLAGS_NIVEL_ROTULO[ultima.nivel]} em ${flagMesAno(ultima.aberta_em)} (${desfecho})`;
    const ver = document.createElement("button");
    ver.type = "button";
    ver.className = "btn-link-inline";
    ver.textContent = "ver";
    ver.addEventListener("click", () => abrirListaFlagsFicha(implantacao));
    linha.appendChild(ver);
    return linha;
  }

  const card = document.createElement("section");
  card.className = `ficha-flag-painel ficha-flag-painel-${aberta.nivel}`;
  const topo = document.createElement("div");
  topo.className = "ficha-flag-painel-topo";
  const titulo = document.createElement("strong");
  titulo.textContent = `${aberta.flag} · ${flagDiasTexto(aberta)} em flag`;
  const status = document.createElement("span");
  status.className = "ficha-flag-painel-status";
  status.textContent = `${FLAGS_STATUS_ROTULO[aberta.status] || aberta.status} há ${aberta.dias_no_status}d`;
  topo.append(flagBadge(aberta.nivel), titulo, status);

  const problema = document.createElement("p");
  problema.className = "ficha-flag-painel-problema";
  problema.textContent = aberta.problema;

  const rodape = document.createElement("div");
  rodape.className = "ficha-flag-painel-rodape";
  const resp = document.createElement("span");
  resp.textContent = `Responsável: ${aberta.responsavel_nome || "—"}`;
  rodape.appendChild(resp);
  const acoes = document.createElement("div");
  acoes.className = "ficha-flag-painel-acoes";
  if (flags.length > 1) {
    const hist = document.createElement("button");
    hist.type = "button";
    hist.className = "btn-ghost btn-sm";
    hist.textContent = `Histórico (${flags.length})`;
    hist.addEventListener("click", () => abrirListaFlagsFicha(implantacao));
    acoes.appendChild(hist);
  }
  const ver = document.createElement("button");
  ver.type = "button";
  ver.className = "btn-secondary btn-sm";
  ver.textContent = "Ver tratativa";
  ver.addEventListener("click", () => fichaAbrirTratativa(aberta));
  acoes.appendChild(ver);
  rodape.appendChild(acoes);

  card.append(topo, problema, rodape);
  return card;
}

// Várias ocorrências -> lista primeiro, depois o detalhe; uma só -> direto.
function abrirListaFlagsFicha(implantacao) {
  const flags = (implantacao && implantacao.flags) || [];
  if (flags.length === 1) return fichaAbrirTratativa(flags[0]);
  el("flag-lista-titulo").textContent = `Flags · ${implantacao.cliente}`;
  const lista = el("flag-lista");
  lista.innerHTML = "";
  flags.forEach((f) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "flag-lista-item";
    const info = document.createElement("span");
    info.className = "flag-lista-info";
    const periodo = f.aberta
      ? `Aberta desde ${f.data_aproximada ? "~" : ""}${flagDataBR(f.aberta_em)} · ${flagDiasTexto(f)}`
      : `${f.data_aproximada ? "~" : ""}${flagDataBR(f.aberta_em)} → ${flagDataBR(f.encerrada_em)} · ${flagDiasTexto(f)}`;
    const estado = f.aberta ? (FLAGS_STATUS_ROTULO[f.status] || f.status) : (FLAGS_DESFECHO_ROTULO[f.desfecho] || f.desfecho);
    info.innerHTML = "<strong></strong><small></small>";
    info.firstChild.textContent = f.problema;
    info.lastChild.textContent = `${periodo} · ${estado}`;
    b.append(flagBadge(f.nivel), info);
    b.addEventListener("click", () => {
      el("overlay-flag-lista").classList.add("hidden");
      fichaAbrirTratativa(f);
    });
    li.appendChild(b);
    lista.appendChild(li);
  });
  el("overlay-flag-lista").classList.remove("hidden");
}

el("flag-lista-fechar").addEventListener("click", () => el("overlay-flag-lista").classList.add("hidden"));
el("overlay-flag-lista").addEventListener("keydown", (e) => { if (e.key === "Escape") el("overlay-flag-lista").classList.add("hidden"); });

// --- Aba Timeline (Histórico da Ficha) ---
// "Caminho do cliente" em zigue-zague, mesmo formato do Acompanhamento de
// Cliente do kanban_dashboard_dev — mas sem busca de cliente: usa sempre o
// cliente da própria Ficha (implantacao.id). Eventos vêm do mesmo
// /api/clientes/<id>/eventos já usado pela linha do tempo em modal
// (abrirTimelineImplantacao) — não duplica cadastro, só a visualização.

// Filtro "por exclusão" (igual ao AutoFiltro do Excel): tudo marcado = mostra
// tudo; desmarcar um valor some só com ele. O conjunto guarda o que está
// DESMARCADO (vazio = nenhum filtro ativo) — não reseta ao trocar de
// cliente, de propósito (é preferência de quem está navegando, não do
// cliente específico). Sentinela "" representa "(Sem tag)" — evento sem tag
// (ex.: chamado do ssxdesk).
let fichaTimelineTagsExcluidas = new Set();
let fichaTimelineSetoresExcluidos = new Set();
// FICHA_TIMELINE_SEM_TAG ("" = "(Sem tag)") mora em ficha-historico-dados.js.

// Monta um filtro "Excel" genérico: botão que abre um popover com checkbox
// "Selecionar todos" + um checkbox por valor distinto. `excluidos` é o Set
// mutado em place (mesma referência guardada no estado do módulo);
// `aoMudar` é chamado a cada alteração pra redesenhar a Timeline.
function construirFiltroExcelCheckbox(rotuloBotao, opcoes, excluidos, aoMudar) {
  const wrap = document.createElement("div");
  wrap.className = "filtro-excel-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary filtro-excel-btn";
  const iconeFunil = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8v6l-4 2v-8z"></path></svg>';
  const atualizarRotuloBtn = () => {
    const ativos = opcoes.length - excluidos.size;
    btn.innerHTML = `${iconeFunil}<span>${rotuloBotao}${excluidos.size ? ` (${ativos}/${opcoes.length})` : ""}</span>`;
  };
  atualizarRotuloBtn();

  const popover = document.createElement("div");
  popover.className = "filtro-excel-popover hidden";

  const linhaTodos = document.createElement("label");
  linhaTodos.className = "filtro-excel-item filtro-excel-item-todos";
  const checkTodos = document.createElement("input");
  checkTodos.type = "checkbox";
  linhaTodos.appendChild(checkTodos);
  linhaTodos.appendChild(document.createTextNode("Selecionar todos"));
  popover.appendChild(linhaTodos);
  popover.appendChild(Object.assign(document.createElement("div"), { className: "filtro-excel-separador" }));

  const atualizarCheckTodos = () => {
    checkTodos.checked = excluidos.size === 0;
    checkTodos.indeterminate = excluidos.size > 0 && excluidos.size < opcoes.length;
  };
  atualizarCheckTodos();

  const checksIndividuais = [];
  opcoes.forEach(([valor, rotuloOpcao, cor]) => {
    const linha = document.createElement("label");
    linha.className = "filtro-excel-item";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = !excluidos.has(valor);
    check.addEventListener("change", () => {
      if (check.checked) excluidos.delete(valor); else excluidos.add(valor);
      atualizarCheckTodos();
      atualizarRotuloBtn();
      aoMudar();
    });
    linha.appendChild(check);
    if (cor) {
      const bolinha = document.createElement("span");
      bolinha.className = "filtro-excel-bolinha";
      bolinha.style.backgroundColor = cor;
      linha.appendChild(bolinha);
    }
    linha.appendChild(document.createTextNode(rotuloOpcao));
    popover.appendChild(linha);
    checksIndividuais.push(check);
  });

  checkTodos.addEventListener("change", () => {
    if (checkTodos.checked) {
      excluidos.clear();
    } else {
      opcoes.forEach(([valor]) => excluidos.add(valor));
    }
    checksIndividuais.forEach((check, i) => { check.checked = !excluidos.has(opcoes[i][0]); });
    atualizarCheckTodos();
    atualizarRotuloBtn();
    aoMudar();
  });

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    document.querySelectorAll(".filtro-excel-popover").forEach((p) => { if (p !== popover) p.classList.add("hidden"); });
    popover.classList.toggle("hidden");
  });

  wrap.appendChild(btn);
  wrap.appendChild(popover);
  return wrap;
}

// Mesmo visual do filtro "Excel", mas de escolha única (radio): usado no
// Período do Detalhado. `opcoes`: [[valor, rótulo]]; o 1º é o padrão.
function construirFiltroExcelUnico(rotuloBotao, opcoes, valorAtual, aoMudar) {
  const wrap = document.createElement("div");
  wrap.className = "filtro-excel-wrap";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary filtro-excel-btn";
  const iconeFunil = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8v6l-4 2v-8z"></path></svg>';
  let atual = valorAtual;
  const atualizarRotuloBtn = () => {
    const escolhida = opcoes.find(([v]) => v === atual);
    const ativo = atual !== opcoes[0][0] && escolhida;
    btn.innerHTML = `${iconeFunil}<span>${rotuloBotao}${ativo ? `: ${escolhida[1]}` : ""}</span>`;
    btn.classList.toggle("ativo", !!ativo);
  };
  atualizarRotuloBtn();
  const popover = document.createElement("div");
  popover.className = "filtro-excel-popover hidden";
  const nome = `filtro-unico-${Math.random().toString(36).slice(2)}`;
  opcoes.forEach(([valor, rotulo]) => {
    const linha = document.createElement("label");
    linha.className = "filtro-excel-item";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = nome;
    radio.checked = valor === atual;
    radio.addEventListener("change", () => {
      atual = valor;
      atualizarRotuloBtn();
      popover.classList.add("hidden");
      aoMudar(valor);
    });
    linha.append(radio, document.createTextNode(rotulo));
    popover.appendChild(linha);
  });
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    document.querySelectorAll(".filtro-excel-popover").forEach((p) => { if (p !== popover) p.classList.add("hidden"); });
    popover.classList.toggle("hidden");
  });
  wrap.append(btn, popover);
  return wrap;
}

// Fecha qualquer popover de filtro aberto ao clicar fora dele — um listener
// só, registrado uma vez (os popovers em si são recriados a cada render da
// Timeline, mas a busca abaixo é sempre pelo que está no DOM agora).
document.addEventListener("click", (e) => {
  document.querySelectorAll(".filtro-excel-popover").forEach((pop) => {
    if (!pop.classList.contains("hidden") && !pop.parentElement.contains(e.target)) {
      pop.classList.add("hidden");
    }
  });
});
let fichaTimelineClienteIdCache = null;
let fichaTimelineEventosCache = [];

function invalidarCacheFichaTimeline(clienteId) {
  if (fichaTimelineClienteIdCache !== null && fichaTimelineClienteIdCache !== clienteId) return;
  fichaTimelineClienteIdCache = null;
  fichaTimelineEventosCache = [];
}

async function obterFichaTimelineEventos(clienteId, forcarRecarga) {
  if (!forcarRecarga && fichaTimelineClienteIdCache === clienteId) return fichaTimelineEventosCache;
  const r = await fetch(`/api/clientes/${encodeURIComponent(clienteId)}/eventos`);
  const data = await parseJsonResponse(r);
  fichaTimelineClienteIdCache = clienteId;
  fichaTimelineEventosCache = data.ok ? (data.eventos || []) : [];
  return fichaTimelineEventosCache;
}

// Diferença em dias corridos entre duas datas "AAAA-MM-DD" (sem hora, pra não
// variar por fuso) — mesma ideia de diasDesdeEntrada, mas entre duas datas
// quaisquer em vez de "até hoje".
function diasEntreDatasIso(dataA, dataB) {
  const partesA = String(dataA || "").split("-");
  const partesB = String(dataB || "").split("-");
  if (partesA.length !== 3 || partesB.length !== 3) return null;
  const [anoA, mesA, diaA] = partesA.map(Number);
  const [anoB, mesB, diaB] = partesB.map(Number);
  const a = new Date(anoA, mesA - 1, diaA);
  const b = new Date(anoB, mesB - 1, diaB);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b - a) / 86400000);
}

function construirFichaTimelineGap(dias) {
  const gap = document.createElement("span");
  gap.className = "ficha-timeline-gap";
  gap.textContent = dias === null ? "" : `${dias} dia${Math.abs(dias) === 1 ? "" : "s"}`;
  return gap;
}

function construirFichaTimelineItem(ev) {
  const item = document.createElement("div");
  item.className = "ficha-timeline-item";

  const data = document.createElement("span");
  data.className = "ficha-timeline-item-data";
  data.textContent = formatarDataBRSimples(ev.data) || "Sem data";
  item.appendChild(data);

  const bolinha = document.createElement("button");
  bolinha.type = "button";
  bolinha.className = "ficha-timeline-item-bolinha";
  bolinha.style.backgroundColor = ev.cor
    || (ev.tag && EVENTO_TAG_COR[ev.tag])
    || IMPLANTACAO_SETOR_COR[ev.setor]
    || EVENTO_TAG_COR_PADRAO;
  bolinha.setAttribute("aria-expanded", "false");
  bolinha.title = `Abrir detalhes: ${ev.titulo}`;
  item.appendChild(bolinha);

  const rotulo = document.createElement("p");
  rotulo.className = "ficha-timeline-item-rotulo";
  rotulo.textContent = ev.titulo;
  item.appendChild(rotulo);

  const detalhe = document.createElement("div");
  detalhe.className = "ficha-timeline-item-detalhe hidden";
  const dTitulo = document.createElement("p");
  dTitulo.className = "ficha-timeline-item-detalhe-titulo";
  dTitulo.textContent = "Detalhes do acontecimento";
  detalhe.appendChild(dTitulo);
  [
    ["Setor", ev.setor || "—"],
    ["Tag", ev.tag || "Sem tag"],
    ["Descrição", ev.descricao || "—"],
    ["CSM", ev.responsavel || "Não informado"],
  ].forEach(([rotuloCampo, valor]) => {
    const p = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = `${rotuloCampo}: `;
    p.appendChild(strong);
    p.appendChild(document.createTextNode(valor));
    detalhe.appendChild(p);
  });
  item.appendChild(detalhe);

  bolinha.addEventListener("click", () => {
    const vaiAbrir = detalhe.classList.contains("hidden");
    detalhe.classList.toggle("hidden", !vaiAbrir);
    bolinha.setAttribute("aria-expanded", String(vaiAbrir));
  });

  return item;
}

// Largura "ocupada" por um acontecimento na linha, pra decidir quantos cabem
// por linha a partir da largura REAL do container (em vez de um número fixo
// que ou sobrava espaço vazio enorme numa tela larga — o que estica os
// pontos pra extremidades e quebra o efeito "cobrinha" — ou não cabia numa
// tela estreita). min-width do item (.ficha-timeline-item) é 77px; soma-se
// o gap da linha (5px) e uma margem pro badge "N dias" entre itens.
const FICHA_TIMELINE_LARGURA_POR_ITEM = 108;
const FICHA_TIMELINE_ITENS_POR_LINHA_MIN = 2;
const FICHA_TIMELINE_ITENS_POR_LINHA_MAX = 6;
// Espaço horizontal reservado após o último ponto antes da curva de descida.
const FICHA_TIMELINE_RESPIRO_VIRADA = 88;

// Calcula quantos acontecimentos cabem na largura restante após reservar
// espaço para a curva (recalculado no render e a cada resize).
function calcularFichaTimelineItensPorLinha(larguraContainer) {
  if (!larguraContainer || larguraContainer <= 0) return 4;
  const larguraUtil = larguraContainer - (2 * FICHA_TIMELINE_RESPIRO_VIRADA);
  const cabem = Math.floor(larguraUtil / FICHA_TIMELINE_LARGURA_POR_ITEM);
  return Math.max(FICHA_TIMELINE_ITENS_POR_LINHA_MIN, Math.min(FICHA_TIMELINE_ITENS_POR_LINHA_MAX, cabem));
}

// Cria (ou reaproveita) o <svg> que desenha o traçado "cobrinha" — fica
// sempre como primeiro filho do container, atrás de tudo (z-index 0).
function obterOuCriarSvgCobrinha(container) {
  let svg = container.querySelector(":scope > svg.ficha-timeline-cobrinha-svg");
  if (!svg) {
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ficha-timeline-cobrinha-svg");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("class", "ficha-timeline-cobrinha-path");
    svg.appendChild(path);
    container.prepend(svg);
  }
  return svg;
}

function pontoNaDistancia(de, para, distancia) {
  const dx = para.x - de.x, dy = para.y - de.y;
  const d = Math.hypot(dx, dy) || 1;
  const t = Math.min(distancia, d) / d;
  return { x: de.x + dx * t, y: de.y + dy * t };
}

// Prolonga a reta de "de" até "para" por mais "distancia" ALÉM de "para" —
// ao contrário de pontoNaDistancia (que nunca passa de "para"), este
// extrapola na mesma direção. Usado pro respiro horizontal depois do
// último ponto de uma linha.
function pontoAlemDe(de, para, distancia) {
  const dx = para.x - de.x, dy = para.y - de.y;
  const d = Math.hypot(dx, dy) || 1;
  const t = distancia / d;
  return { x: para.x + dx * t, y: para.y + dy * t };
}

// Monta o "d" de um path reto entre todos os pontos, arredondando cada
// vértice (onde o traçado muda de direção) com uma curva — é isso que dá o
// efeito "cobrinha" de uma linha única e contínua em vez de segmentos soltos.
// `viradas` é um Set com os índices i tais que pontos[i] é o ÚLTIMO ponto de
// uma linha e pontos[i+1] é o PRIMEIRO da linha seguinte. Nesses casos, o
// traçado continua reto além do último evento, desce pelo afastamento e volta
// horizontalmente até o primeiro evento da linha seguinte.
function montarCaminhoSvgArredondado(pontos, raio, viradas) {
  if (pontos.length < 2) return "";
  viradas = viradas || new Set();

  // Expande cada virada com dois pontos virtuais: o fim do respiro horizontal
  // e o fim da descida vertical, ambos afastados dos marcadores.
  const expandido = [];
  for (let k = 0; k < pontos.length; k++) {
    const atual = pontos[k];
    const ehVirada = viradas.has(k) && k > 0 && k < pontos.length - 1;
    const inicioAposVirada = k > 0 && viradas.has(k - 1);
    expandido.push({ pt: atual, reto: ehVirada || inicioAposVirada });
    if (ehVirada) {
      const respiro = pontoAlemDe(pontos[k - 1], atual, FICHA_TIMELINE_RESPIRO_VIRADA);
      expandido.push({ pt: respiro, reto: false });
      expandido.push({ pt: { x: respiro.x, y: pontos[k + 1].y }, reto: false });
    }
  }

  let d = `M ${expandido[0].pt.x} ${expandido[0].pt.y}`;
  for (let i = 1; i < expandido.length - 1; i++) {
    const atual = expandido[i].pt;
    if (expandido[i].reto) {
      // Passagem reta (sem mudança de direção): o ponto do evento fica
      // exatamente em cima do traçado, sem arredondar.
      d += ` L ${atual.x} ${atual.y}`;
      continue;
    }
    const anterior = expandido[i - 1].pt, proximo = expandido[i + 1].pt;
    const distAnterior = Math.hypot(atual.x - anterior.x, atual.y - anterior.y);
    const distProximo = Math.hypot(proximo.x - atual.x, proximo.y - atual.y);
    // O raio nunca passa de metade da distância pros vizinhos — é isso que
    // garante que a curva de virada de linha nunca estoure o espaço vertical
    // real disponível entre as linhas (gap menor → raio menor, automático).
    const r = Math.min(raio, distAnterior / 2, distProximo / 2);
    const entrada = pontoNaDistancia(atual, anterior, r);
    const saida = pontoNaDistancia(atual, proximo, r);
    d += ` L ${entrada.x} ${entrada.y} Q ${atual.x} ${atual.y} ${saida.x} ${saida.y}`;
  }
  const ultimo = expandido[expandido.length - 1].pt;
  d += ` L ${ultimo.x} ${ultimo.y}`;
  return d;
}

// Redesenha o traçado "cobrinha" (Início + todos os acontecimentos, na ordem
// em que aparecem no DOM — que já é a ordem cronológica do caminho, mesmo
// nas linhas invertidas em row-reverse) e reposiciona os badges "N dias"
// entre linhas, medindo a posição REAL de cada bolinha via
// getBoundingClientRect — não um valor fixo em CSS, que quebrava sempre que
// o container mudava de largura (ex.: sidebar retrátil abrindo/fechando).
// Chamada no render e pelo ResizeObserver sempre que o container mudar de
// tamanho (ver final de renderFichaTimelineCaminho), pra nunca ficar
// desalinhada do layout de verdade.
function atualizarTimelineCaminhoVisual(container) {
  // Agrupadas por .ficha-timeline-linha (em vez de uma busca única "achatada")
  // pra saber exatamente onde cada linha termina — é essa fronteira que marca
  // uma "virada" (último ponto da linha → primeiro da próxima), sem alterar
  // a ordem cronológica dos pontos.
  const linhasEls = container.querySelectorAll(".ficha-timeline-linha");
  const bolinhasPorLinha = Array.from(linhasEls).map((linha) =>
    Array.from(linha.querySelectorAll(".ficha-timeline-inicio-bolinha, .ficha-timeline-item-bolinha"))
  );
  const bolinhas = bolinhasPorLinha.flat();
  const svg = obterOuCriarSvgCobrinha(container);
  const path = svg.querySelector("path");
  if (!bolinhas.length) {
    path.setAttribute("d", "");
    return;
  }
  // getBoundingClientRect vem na escala da tela; o SVG e os badges são
  // posicionados em px de CSS — divide pelo zoom da interface (escalaUi).
  const z = escalaUi();
  const r0 = container.getBoundingClientRect();
  const baseRect = { left: r0.left, top: r0.top, width: r0.width / z, height: r0.height / z };
  const centro = (el) => {
    const r = el.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - baseRect.left) / z, y: (r.top + r.height / 2 - baseRect.top) / z };
  };
  const pontos = Array.from(bolinhas).map(centro);

  const viradas = new Set();
  let acumulado = -1;
  bolinhasPorLinha.forEach((itensDaLinha) => {
    acumulado += itensDaLinha.length;
    if (acumulado < pontos.length - 1) viradas.add(acumulado);
  });

  svg.setAttribute("width", baseRect.width);
  svg.setAttribute("height", baseRect.height);
  svg.setAttribute("viewBox", `0 0 ${baseRect.width} ${baseRect.height}`);
  path.setAttribute("d", montarCaminhoSvgArredondado(pontos, 16, viradas));

  container.querySelectorAll(".ficha-timeline-gap-entre-linhas").forEach((gap) => {
    if (!gap._anchorA || !gap._anchorB) return;
    const a = centro(gap._anchorA);
    const b = centro(gap._anchorB);
    gap.style.left = `${(a.x + b.x) / 2}px`;
    gap.style.top = `${(a.y + b.y) / 2}px`;
  });
}

// ResizeObserver do "Caminho do cliente": um por contêiner, criado antes do
// primeiro desenho (inclusive do adiado) e mantido entre re-renders.
function observarLarguraTimelineCaminho(container) {
  // Redesenha o traçado sempre que o container mudar de tamanho — inclusive
  // ao recolher/expandir o sidebar retrátil, que muda a largura da área de
  // conteúdo e, por consequência, a posição de cada bolinha. Observer é
  // criado uma única vez por container (guardado nele mesmo) e sobrevive a
  // re-renders (filtro de tag/setor, por exemplo), já que container.innerHTML
  // = "" não apaga propriedades JS do próprio elemento.
  if (typeof ResizeObserver !== "undefined" && !container._cobrinhaResizeObserver) {
    const ro = new ResizeObserver(() => {
      // Bloqueio de reentrância: um reflow completo (innerHTML = "" +
      // reconstrução) pode por si só mudar a altura do container e,
      // por tabela, fazer a barra de rolagem aparecer/desaparecer — o que
      // dispara ESTE MESMO observer de novo. Sem essa trava, isso oscila
      // indefinidamente e congela a aba inteira (foi o que travou o
      // carregamento do SSXDesk). Ignora qualquer notificação que chegue
      // enquanto um reflow nosso ainda está assentando.
      if (container._cobrinhaReflowTravado) return;
      const larguraAtual = container.getBoundingClientRect().width / escalaUi();
      const itensPorLinhaAtual = calcularFichaTimelineItensPorLinha(larguraAtual);
      // Só refaz a distribuição inteira se a largura mudou o bastante (> 40px
      // — bem maior que uma barra de rolagem, ~15-17px) E isso de fato muda
      // quantos acontecimentos cabem por linha. Resize pequeno só redesenha
      // o traçado por cima do layout atual.
      // "??" e não "||": largura 0 guardada é valor, não ausência.
      const larguraAnterior = container._cobrinhaLarguraRender ?? larguraAtual;
      const mudouBastante = Math.abs(larguraAtual - larguraAnterior) > 40;
      if (mudouBastante && itensPorLinhaAtual !== container._cobrinhaItensPorLinha && container._cobrinhaArgsRender) {
        container._cobrinhaReflowTravado = true;
        const a = container._cobrinhaArgsRender;
        renderFichaTimelineCaminho(container, a.contadorEl, a.eventosTodos, a.tagsExcluidas, a.setoresExcluidos, a.dataEntrada);
        // Duas animation frames pra deixar o layout (e uma eventual
        // barra de rolagem) assentar antes de voltar a reagir a resize.
        requestAnimationFrame(() => requestAnimationFrame(() => {
          container._cobrinhaReflowTravado = false;
        }));
      } else {
        atualizarTimelineCaminhoVisual(container);
      }
    });
    ro.observe(container);
    container._cobrinhaResizeObserver = ro;
  }
}

// Monta o "Caminho do cliente": linhas de N eventos em zigue-zague (linha par
// → esquerda pra direita, ímpar → invertida), com o marcador "Início" antes
// do primeiro evento, um badge de dias entre cada par de eventos consecutivos
// (dentro da linha ou entre linhas) e detalhe que expande ao clicar na
// bolinha. O traçado "cobrinha" entre as bolinhas é desenhado à parte, por
// atualizarTimelineCaminhoVisual, no final desta função.
function renderFichaTimelineCaminho(container, contadorEl, eventosTodos, tagsExcluidas, setoresExcluidos, dataEntrada) {
  // Guardado no próprio container pra o ResizeObserver (no final desta
  // função) conseguir chamar renderFichaTimelineCaminho de novo — com os
  // MESMOS dados/filtros — quando a largura mudar o suficiente pra alterar
  // quantos acontecimentos cabem por linha. Sem isso, um resize só redesenha
  // o traçado por cima da distribuição antiga (fixa), que é o motivo de a
  // "cobrinha" ficar errada ao redimensionar.
  container._cobrinhaArgsRender = { contadorEl, eventosTodos, tagsExcluidas, setoresExcluidos, dataEntrada };

  const filtroAtivo = tagsExcluidas.size > 0 || setoresExcluidos.size > 0;
  const eventos = (eventosTodos || [])
    .filter((ev) => !tagsExcluidas.has(ev.tag || FICHA_TIMELINE_SEM_TAG))
    .filter((ev) => !setorHistoricoExcluido(ev.setor, setoresExcluidos))
    .slice()
    .sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));

  contadorEl.textContent = `${eventos.length} acontecimento${eventos.length === 1 ? "" : "s"}`;

  // Sem largura = ainda fora da página ou oculto (ex.: cartão montado antes
  // de entrar no DOM, com os dados em cache). Antes disso caía no padrão de
  // 4 por linha e ficava preso nele — por isso o formato mudava conforme o
  // caminho até a aba. Agora espera: o observer (abaixo) ou o próximo frame
  // desenham assim que houver largura real.
  observarLarguraTimelineCaminho(container);
  if (!container.isConnected || container.getBoundingClientRect().width <= 0) {
    container._cobrinhaPendente = true;
    requestAnimationFrame(() => {
      if (container._cobrinhaPendente && container.isConnected && container.getBoundingClientRect().width > 0) {
        const a = container._cobrinhaArgsRender;
        renderFichaTimelineCaminho(container, a.contadorEl, a.eventosTodos, a.tagsExcluidas, a.setoresExcluidos, a.dataEntrada);
      }
    });
    return;
  }
  container._cobrinhaPendente = false;

  // Largura real do container ANTES de reconstruir o conteúdo (innerHTML =
  // "" não muda a largura, já que ela vem do pai via flex column / block,
  // não do conteúdo) — é a partir dela que se decide quantos acontecimentos
  // cabem por linha, nunca um número fixo.
  const larguraContainer = container.getBoundingClientRect().width / escalaUi();
  const itensPorLinha = calcularFichaTimelineItensPorLinha(larguraContainer);
  container._cobrinhaItensPorLinha = itensPorLinha;
  container._cobrinhaLarguraRender = larguraContainer;

  container.innerHTML = "";
  if (!eventos.length) {
    // O marcador "Início" não depende de haver acontecimentos — só da data de
    // entrada do cliente. Sem eventos E sem data de entrada, não há nada pra
    // desenhar; com data de entrada, mostra só o "Início" sozinho.
    if (!dataEntrada) {
      container.appendChild(construirFichaHistoricoVazio(
        "Nenhum acontecimento ainda",
        filtroAtivo ? "Nenhum acontecimento bate com os filtros marcados." : 'Clique em "Adicionar acontecimento" pra começar a registrar.'
      ));
      return;
    }
  }

  const linhas = [];
  let inicioLinha = 0;
  while (inicioLinha < eventos.length) {
    // A primeira linha também contém o marcador "Início", então reserva um
    // lugar a menos para que o traçado tenha espaço até a curva.
    const limiteLinha = linhas.length === 0 ? Math.max(1, itensPorLinha - 1) : itensPorLinha;
    linhas.push(eventos.slice(inicioLinha, inicioLinha + limiteLinha));
    inicioLinha += limiteLinha;
  }
  // Sem acontecimentos mas com data de entrada: linha única só com o
  // marcador "Início" (o forEach abaixo precisa de ao menos uma linha pra
  // entrar no ramo idxLinha === 0 que o desenha).
  if (!linhas.length) linhas.push([]);

  // Badge "N dias" entre a linha atual e a próxima, criado logo após a linha
  // atual (pra manter a ordem certa no DOM no fallback mobile, que volta a
  // posição estática) — a âncora B (primeira bolinha da próxima linha) só é
  // preenchida na iteração seguinte, antes de atualizarTimelineCaminhoVisual
  // rodar.
  let gapEntreLinhasPendente = null;

  linhas.forEach((eventosDaLinha, idxLinha) => {
    const invertida = idxLinha % 2 === 1;
    const linha = document.createElement("div");
    linha.className = "ficha-timeline-linha" + (invertida ? " invertida" : "");
    linha.style.setProperty("--ficha-timeline-respiro-virada", `${FICHA_TIMELINE_RESPIRO_VIRADA}px`);
    let primeiraBolinha = null;
    let ultimaBolinha = null;

    if (idxLinha === 0) {
      const inicio = document.createElement("div");
      inicio.className = "ficha-timeline-inicio";
      // Mesmo padrão dos itens normais (data em cima, bolinha, rótulo
      // embaixo) — "Início" vira o rótulo, no lugar do título do evento.
      if (dataEntrada) {
        const dataInicio = document.createElement("span");
        dataInicio.className = "ficha-timeline-inicio-data";
        dataInicio.textContent = formatarDataBRSimples(dataEntrada) || "";
        inicio.appendChild(dataInicio);
      }
      const bolinhaInicio = document.createElement("span");
      bolinhaInicio.className = "ficha-timeline-inicio-bolinha";
      inicio.appendChild(bolinhaInicio);
      const rotuloInicio = document.createElement("span");
      rotuloInicio.className = "ficha-timeline-inicio-rotulo";
      rotuloInicio.textContent = "Início";
      inicio.appendChild(rotuloInicio);
      linha.appendChild(inicio);
      primeiraBolinha = bolinhaInicio;
    }

    eventosDaLinha.forEach((ev, idxNaLinha) => {
      if (idxNaLinha > 0) {
        linha.appendChild(construirFichaTimelineGap(diasEntreDatasIso(eventosDaLinha[idxNaLinha - 1].data, ev.data)));
      }
      const item = construirFichaTimelineItem(ev);
      linha.appendChild(item);
      const bolinha = item.querySelector(".ficha-timeline-item-bolinha");
      if (!primeiraBolinha) primeiraBolinha = bolinha;
      ultimaBolinha = bolinha;
    });

    if (gapEntreLinhasPendente) {
      gapEntreLinhasPendente._anchorB = primeiraBolinha;
      gapEntreLinhasPendente = null;
    }
    container.appendChild(linha);

    const proximaLinha = linhas[idxLinha + 1];
    if (proximaLinha) {
      const ultimoDaLinha = eventosDaLinha[eventosDaLinha.length - 1];
      const gap = construirFichaTimelineGap(diasEntreDatasIso(ultimoDaLinha.data, proximaLinha[0].data));
      gap.classList.add("ficha-timeline-gap-entre-linhas");
      gap._anchorA = ultimaBolinha;
      container.appendChild(gap);
      gapEntreLinhasPendente = gap;
    }
  });

  atualizarTimelineCaminhoVisual(container);
}


async function carregarFichaTimeline(implantacao, forcarRecarga, card) {
  const contadorEl = card._fichaTimelineContador;
  const caminhoWrap = card._fichaTimelineCaminhoWrap;
  caminhoWrap.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    const eventos = await obterFichaTimelineEventos(implantacao.id, forcarRecarga);
    const chamados = construirEventosSinteticosChamados(fichaChamadosConcluidosGeralAtuais(implantacao.id));
    const wootric = construirEventosSinteticosWootric(fichaWootricAtuaisValidas(implantacao.id));
    renderFichaTimelineCaminho(
      caminhoWrap, contadorEl, eventos.concat(chamados).concat(wootric).concat(construirEventosSinteticosFlags(fichaFlagsAtuais(implantacao), true)),
      fichaTimelineTagsExcluidas, fichaTimelineSetoresExcluidos, implantacao.data_entrada
    );
  } catch (err) {
    mostrarErroEmNode(caminhoWrap, String(err));
  }
}

// Estado vazio padrão das abas da Histórico (sem Implantação, área sem
// registro ainda etc.) — cartão discreto com ícone, em vez de um parágrafo
// solto, pra manter a mesma linguagem visual em toda a aba.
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

// `barra`: linha de controles do Histórico (ver construirFichaHistorico).
function construirFichaTimelineCard(implantacao, barra) {
  const card = document.createElement("div");
  card.className = "ficha-painel";

  if (!implantacao) {
    card.appendChild(construirFichaHistoricoVazio(
      "Sem Implantação",
      "Esse cliente não tem Implantação — não há linha do tempo pra mostrar."
    ));
    return card;
  }

  // Controles na barra única do Histórico, no mesmo padrão do Detalhado
  // (2026-12-04): Adicionar acontecimento + Tags + Atualizar + ⓘ à direita.
  // A legenda de cores das tags fica no topo do cartão, como antes.
  const legendaWrap = document.createElement("div");
  legendaWrap.className = "ficha-timeline-toolbar";
  const legenda = document.createElement("div");
  legenda.className = "ficha-timeline-legenda";
  const legendaTitulo = document.createElement("span");
  legendaTitulo.className = "ficha-timeline-legenda-titulo";
  legendaTitulo.textContent = "TAGS";
  legenda.appendChild(legendaTitulo);
  EVENTO_TAGS_FILTRAVEIS.forEach(([nome, cor]) => {
    const item = document.createElement("span");
    item.className = "ficha-timeline-legenda-item";
    const bolinha = document.createElement("span");
    bolinha.className = "ficha-timeline-legenda-bolinha";
    bolinha.style.backgroundColor = cor;
    item.appendChild(bolinha);
    item.appendChild(document.createTextNode(nome));
    legenda.appendChild(item);
  });
  legendaWrap.appendChild(legenda);
  card.appendChild(legendaWrap);
  const rerenderTimelineFiltrada = () => {
    const chamadosAtuais = construirEventosSinteticosChamados(fichaChamadosConcluidosGeralAtuais(implantacao.id));
    const wootricAtuais = construirEventosSinteticosWootric(fichaWootricAtuaisValidas(implantacao.id));
    renderFichaTimelineCaminho(
      card._fichaTimelineCaminhoWrap, card._fichaTimelineContador,
      fichaTimelineEventosCache.concat(chamadosAtuais).concat(wootricAtuais).concat(construirEventosSinteticosFlags(fichaFlagsAtuais(implantacao), true)), fichaTimelineTagsExcluidas, fichaTimelineSetoresExcluidos,
      implantacao.data_entrada
    );
  };
  const opcoesTags = EVENTO_TAGS_FILTRAVEIS.map(([nome, cor]) => [nome, nome, cor])
    .concat([[FICHA_TIMELINE_SEM_TAG, "(Sem tag)", EVENTO_TAG_COR_PADRAO]]);
  const direita = document.createElement("div");
  direita.className = "ficha-historico-topo-direita";
  if (podeOperarFicha()) {
    const btnAdicionar = document.createElement("button");
    btnAdicionar.type = "button";
    btnAdicionar.className = "btn-secondary";
    btnAdicionar.textContent = "Adicionar acontecimento";
    btnAdicionar.addEventListener("click", () => abrirModalFichaChatEvento(implantacao));
    direita.appendChild(btnAdicionar);
  }
  direita.appendChild(construirFiltroExcelCheckbox("Setor", opcoesFiltroSetorHistorico(), fichaTimelineSetoresExcluidos, rerenderTimelineFiltrada));
  direita.appendChild(construirFiltroExcelCheckbox("Tags", opcoesTags, fichaTimelineTagsExcluidas, rerenderTimelineFiltrada));
  direita.appendChild(construirBotaoAtualizarHistorico(() => carregarFichaTimeline(implantacao, true, card)));
  direita.appendChild(construirInfoHistorico(
    "Timeline: acontecimentos registrados, chamados do SSXDesk e avaliações NPS, em ordem de data. Notas não aparecem aqui."
  ));
  barra.appendChild(direita);

  const corpo = document.createElement("div");
  corpo.className = "ficha-timeline-corpo";
  card.appendChild(corpo);

  const cabecalho = document.createElement("div");
  cabecalho.className = "ficha-timeline-cabecalho";
  const tituloCaminho = document.createElement("div");
  tituloCaminho.className = "ficha-timeline-cabecalho-titulo";
  tituloCaminho.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13v8"></path><path d="M12 3v3"></path><path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z"></path></svg><span>Caminho do cliente</span>';
  cabecalho.appendChild(tituloCaminho);
  const contador = document.createElement("span");
  contador.className = "ficha-timeline-contador";
  cabecalho.appendChild(contador);
  corpo.appendChild(cabecalho);

  const caminhoWrap = document.createElement("div");
  caminhoWrap.className = "ficha-timeline-caminho";
  corpo.appendChild(caminhoWrap);

  card._fichaTimelineContador = contador;
  card._fichaTimelineCaminhoWrap = caminhoWrap;

  if (fichaTimelineClienteIdCache === implantacao.id) {
    const chamados = construirEventosSinteticosChamados(fichaChamadosConcluidosGeralAtuais(implantacao.id));
    const wootric = construirEventosSinteticosWootric(fichaWootricAtuaisValidas(implantacao.id));
    renderFichaTimelineCaminho(
      caminhoWrap, contador, fichaTimelineEventosCache.concat(chamados).concat(wootric).concat(construirEventosSinteticosFlags(fichaFlagsAtuais(implantacao), true)),
      fichaTimelineTagsExcluidas, fichaTimelineSetoresExcluidos, implantacao.data_entrada
    );
  } else {
    caminhoWrap.innerHTML = '<p class="placeholder">Carregando...</p>';
    carregarFichaTimeline(implantacao, false, card);
  }

  return card;
}

// --- Aba Detalhado (Histórico da Ficha) — eventos em formato de chat ---
// Mesmos eventos da Timeline (/api/clientes/<id>/eventos, cache
// compartilhado via obterFichaTimelineEventos) + as tentativas de migração
// "traduzidas" em eventos sintéticos (tag "Migração", não gravados no
// backend) — tudo numa lista só, ordenada por data crescente (mais antigo no
// topo, mais recente embaixo), aberta já rolada pro final. Um composer fixo
// embaixo registra um novo acontecimento de verdade, com os mesmos campos do
// modal de acontecimento (Setor/Título/Tag/Descrição/Data/Responsável).

// Início/fim de uma tentativa de migração viram "acontecimentos" de leitura
// (sem id real no backend — nunca editáveis/excluíveis por aqui), pra
// aparecerem misturados aos outros no mesmo chat cronológico.
function construirEventosSinteticosMigracao(migracoes) {
  const eventos = [];
  (migracoes || []).forEach((m) => {
    if (m.data_inicio) {
      eventos.push({
        id: `sintetico-mig-inicio-${m.id}`,
        setor: "Migração",
        tag: "Migração",
        titulo: "Migração iniciada",
        descricao: m.motivo ? `Motivo: ${m.motivo}` : "",
        data: m.data_inicio,
        responsavel: "",
        sintetico: true,
        sinteticoRotulo: "registrado no cadastro de migração",
      });
    }
    if (m.data_fim) {
      eventos.push({
        id: `sintetico-mig-fim-${m.id}`,
        setor: "Migração",
        tag: "Migração",
        titulo: `Migração ${MIGRACAO_STATUS_LABELS[m.status] || m.status}`,
        descricao: m.motivo ? `Motivo: ${m.motivo}` : "",
        data: m.data_fim,
        responsavel: "",
        sintetico: true,
        sinteticoRotulo: "registrado no cadastro de migração",
      });
    }
  });
  return eventos;
}

// As duas únicas categorias que a API do ssxdesk devolve hoje (conferido
// direto na resposta real — não é um enum documentado à parte): "Geral" é
// chamado de verdade (aberto por alguém, com título/descrição própria);
// "Atendimento Chat" é registro automático de uma conversa de chat. Usado
// pra filtrar a aba Suporte e pra decidir o que entra na Timeline (só Geral
// — ver eventosTimelineComChamados) vs. no Detalhado (os dois).
// CHAMADO_CATEGORIA_GERAL / CHAMADO_CATEGORIA_ATENDIMENTO_CHAT: em
// ficha-historico-dados.js.

// Chamados CONCLUÍDOS do ssxdesk viram "acontecimentos" de leitura do setor
// Suporte (mesma ideia de construirEventosSinteticosMigracao — sem id real
// no nosso backend, nunca editáveis/excluíveis por aqui) pra aparecerem
// misturados com o resto na Timeline e no chat Detalhado. Os em aberto ficam
// só no card da Visão Geral — aqui é histórico, então só os concluídos.
//
// Vínculo automático setor->tag: todo chamado vindo da API já nasce com
// tag "Suporte" (mesma regra que os eventos sintéticos de Migração sempre
// tiveram pra tag "Migração") — a cor vem de EVENTO_TAG_COR["Suporte"],
// então nunca dessincroniza com a cor do setor Suporte (ver
// IMPLANTACAO_SETOR_COR). Só "Atendimento Chat" ganha um `cor` PRÓPRIO,
// mais claro, pra diferenciar dos "Geral" quando os dois aparecem juntos no
// Detalhado (na Timeline só entra "Geral" — ver fichaChamadosConcluidosGeralAtuais).
function construirEventosSinteticosChamados(chamadosConcluidos) {
  return (chamadosConcluidos || []).map((c) => ({
    id: `sintetico-chamado-${c.id}`,
    setor: "Suporte",
    tag: "Suporte",
    categoriaChamado: c.category,
    titulo: c.title || "(sem título)",
    descricao: [c.category, c.description].filter(Boolean).join(" — "),
    detalhe: c.description || "",
    data: String(c.createdAt || "").slice(0, 10), // ISO datetime -> "AAAA-MM-DD"
    responsavel: "",
    sintetico: true,
    sinteticoRotulo: "importado do ssxdesk",
    cor: c.category === CHAMADO_CATEGORIA_ATENDIMENTO_CHAT ? "var(--violeta-claro)" : null,
  }));
}

// Avaliações de NPS da Wootric viram "acontecimentos" de leitura do setor
// NPS (mesma ideia de construirEventosSinteticosChamados/Migração — sem id
// real no nosso backend, nunca editáveis/excluíveis por aqui), pra
// aparecerem misturados com o resto na Timeline e no chat Detalhado.
// Vínculo automático setor->tag: toda avaliação já nasce com tag "NPS" —
// a cor vem de EVENTO_TAG_COR["NPS"], nunca dessincroniza da cor do setor
// NPS (ver IMPLANTACAO_SETOR_COR), mesmo racional do setor Suporte.
function construirEventosSinteticosWootric(avaliacoes) {
  return (avaliacoes || []).map((a) => ({
    id: `sintetico-wootric-${a.wootric_id}`,
    setor: "NPS",
    tag: "NPS",
    titulo: `Avaliação NPS: ${a.score}/10`,
    descricao: (a.text || "").trim() || "O cliente não deixou comentário.",
    data: String(a.created_at || "").slice(0, 10), // ISO datetime -> "AAAA-MM-DD"
    responsavel: "",
    sintetico: true,
    sinteticoRotulo: "importado da Wootric",
  }));
}

// Ocorrências de flag (implantacao.flags, cada uma com seus eventos) viram
// acontecimentos de leitura do setor CS. Na Timeline entram só os marcos
// (abertura, mudança de nível, encerramento); no Detalhado, TODOS os eventos
// (status, notas, data corrigida, notificação...). Não são gravados em
// cliente_eventos: a fonte é sempre flag_eventos, então nunca duplicam nem
// dessincronizam. A cor da bolinha segue o nível da flag naquele momento.
const FLAG_EVENTOS_MARCO = new Set(["abertura", "mudou_nivel", "encerramento"]);
const FLAG_NIVEL_COR_TIMELINE = { yellow: "#EAB308", red: "#DC2626", black: "#111827" };
function construirEventosSinteticosFlags(flags, soMarcos) {
  const eventos = [];
  (flags || []).forEach((f) => {
    let nivel = f.nivel;
    (f.eventos || []).forEach((e) => {
      if (e.tipo === "abertura" || e.tipo === "mudou_nivel") nivel = e.para || nivel;
      if (soMarcos && !FLAG_EVENTOS_MARCO.has(e.tipo)) return;
      const titulo = (FLAG_EVENTO_TITULO[e.tipo] || (() => e.tipo))(e);
      eventos.push({
        id: `sintetico-flag-${e.id}`,
        setor: "CS",
        tag: "",
        cor: e.tipo === "encerramento" ? "var(--cinza-400)" : (FLAG_NIVEL_COR_TIMELINE[nivel] || "#DC2626"),
        titulo: e.tipo === "nota" ? "Nota na flag" : titulo,
        descricao: e.texto || (e.tipo === "abertura" ? f.problema : "") || "",
        data: String(e.data || "").slice(0, 10),
        responsavel: e.autor_nome || "",
        sintetico: true,
        sinteticoRotulo: "registrado na flag",
      });
    });
  });
  return eventos;
}

// --- Tarefas no Detalhado (2026-12-10) ---
// Momentos das tarefas vinculadas ao cliente (criada, concluída, cancelada,
// reaberta, vinculada, desvinculada), lidos de /historico-tarefas. Só
// leitura: não entram na Timeline nem em "Acontecimentos" e não têm lápis.
// Itens de tarefa desvinculada depois continuam (o backend guarda o cliente
// da época).
const FICHA_TAREFA_COR = "#4F46E5";
const FICHA_TAREFA_MOMENTO_ROTULO = {
  criada: "Criada",
  concluida: "Concluída",
  cancelada: "Cancelada",
  reaberta: "Reaberta",
  vinculada: "Vinculada ao cliente",
  desvinculada: "Desvinculada do cliente",
};
const ICONE_TAREFA_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"></rect><path d="m8 12 3 3 5-6"></path></svg>';
let fichaTarefasHistClienteId = null;
let fichaTarefasHistCache = [];
let fichaTarefasHistErro = false;

async function obterFichaTarefasHistorico(clienteId, forcarRecarga) {
  if (!forcarRecarga && fichaTarefasHistClienteId === clienteId) return fichaTarefasHistCache;
  // Falha aqui não derruba o Detalhado: vira aviso (avisosFichaDetalhado).
  try {
    const r = await fetch(`/api/clientes/${encodeURIComponent(clienteId)}/historico-tarefas`);
    const data = await parseJsonResponse(r);
    if (!data.ok) throw new Error(data.error || "");
    fichaTarefasHistCache = data.itens || [];
    fichaTarefasHistErro = false;
  } catch (_) {
    fichaTarefasHistCache = [];
    fichaTarefasHistErro = true;
  }
  fichaTarefasHistClienteId = clienteId;
  return fichaTarefasHistCache;
}

// Uma linha por tarefa (2026-12-14): o vai-e-volta (concluir/reabrir,
// trocar desfecho) poluía o Detalhado. A linha resume "Criada em X ·
// <último momento> em Y por Z" e fica na data do último momento; cada passo
// continua no "Histórico da tarefa" do modal de detalhes.
function construirEventosSinteticosTarefas(itens, clienteId) {
  const grupos = new Map();
  (itens || []).forEach((h) => {
    const chave = h.tarefa_id != null ? `t${h.tarefa_id}` : `h${h.id}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(h); // backend já manda do mais antigo ao mais recente
  });
  const dataCurta = (iso) => formatarDataBRSimples(dataLocalIsoDe(iso)) || "";
  return [...grupos.values()].map((lista) => {
    const ultimo = lista[lista.length - 1];
    const criada = lista.find((h) => h.momento === "criada");
    const partes = [];
    if (criada) partes.push(`Criada em ${dataCurta(criada.criado_em)}`);
    if (ultimo !== criada && ultimo.momento !== "criada") {
      const rotulo = FICHA_TAREFA_MOMENTO_ROTULO[ultimo.momento] || "Atualizada";
      partes.push(`${rotulo} em ${dataCurta(ultimo.criado_em)}${ultimo.autor_nome ? ` por ${ultimo.autor_nome}` : ""}`);
    }
    const descricao = ultimo.descricao
      ? (ultimo.momento === "cancelada" ? `Motivo: ${ultimo.descricao}` : ultimo.descricao)
      : "";
    return {
      id: `sintetico-tarefa-${ultimo.id}`,
      setor: "",
      tag: "",
      cor: FICHA_TAREFA_COR,
      titulo: partes.join(" · ") || "Tarefa",
      descricao,
      data: dataLocalIsoDe(ultimo.criado_em),
      criado_em: ultimo.criado_em,
      responsavel: (criada || ultimo).autor_nome || "",
      sintetico: true,
      tarefa: {
        id: ultimo.tarefa_id,
        titulo: ultimo.titulo_tarefa || "",
        existe: !!ultimo.tarefa_existe,
        podeAbrir: !!ultimo.pode_abrir,
        clienteId,
      },
    };
  });
}

// Só é chamado com pode_abrir. Procura a tarefa onde a pessoa a vê: na
// lista do cliente (ela pode não ser responsável nem criadora) e, se a
// tarefa saiu do cliente, entre as públicas; senão pelo id (minhas/criadas).
async function abrirTarefaDoHistorico(clienteId, tarefaId) {
  if (typeof window.abrirDetalhesTarefa !== "function") return;
  let tarefa = null;
  for (const url of [`/api/tarefas?cliente_id=${encodeURIComponent(clienteId)}`, "/api/tarefas?publicas=1"]) {
    try {
      const data = await parseJsonResponse(await fetch(url));
      tarefa = ((data.ok && data.tarefas) || []).find((t) => t.id === tarefaId) || null;
    } catch (_) { tarefa = null; }
    if (tarefa) break;
  }
  window.abrirDetalhesTarefa(tarefa || tarefaId);
}

// Tarefa mudou em qualquer lugar: o Detalhado aberto recarrega as tarefas.
window.addEventListener("tarefas:mudou", () => {
  fichaTarefasHistClienteId = null;
  const card = document.querySelector(".ficha-detalhado-card");
  if (card && card.isConnected && card._fichaImplantacao) {
    const impl = card._fichaImplantacao;
    obterFichaTarefasHistorico(impl.id, true).then(() => {
      if (card.isConnected) renderFichaDetalhado(card, impl);
    });
  }
});

// --- Ocorrências do Radar (Treinamento) no Detalhado (2026-12-14) ---
// Lidas de /api/clientes/<id>/radar (cópia local no nosso banco; a busca no
// Radar roda em segundo plano no servidor). Itens de leitura, setor
// Treinamento: entram em "Tudo" e no chip Treinamento, não na Timeline nem
// em "Acontecimentos". "Ver e comentar" abre o modal React da ocorrência
// (window.abrirOcorrenciaRadar), onde se registra atualização que vai pro Radar.
let fichaRadarClienteId = null;
let fichaRadarOcorrencias = [];
let fichaRadarErro = false;

async function obterFichaRadarOcorrencias(clienteId, forcarRecarga) {
  if (!forcarRecarga && fichaRadarClienteId === clienteId) return fichaRadarOcorrencias;
  try {
    const data = await parseJsonResponse(await fetch(`/api/clientes/${encodeURIComponent(clienteId)}/radar`));
    if (!data.ok) throw new Error(data.error || "");
    fichaRadarOcorrencias = data.ocorrencias || [];
    fichaRadarErro = false;
  } catch (_) {
    fichaRadarOcorrencias = [];
    fichaRadarErro = true;
  }
  fichaRadarClienteId = clienteId;
  return fichaRadarOcorrencias;
}

function construirEventosSinteticosRadar(ocorrencias, clienteId) {
  return (ocorrencias || []).map((o) => {
    const qtd = (o.atualizacoes || []).length;
    const numero = numeroOcorrenciaRadar(o.numero);
    return {
      id: `sintetico-radar-${o.id}`,
      setor: "Treinamento",
      tag: "Treinamento",
      titulo: `Ocorrência do Radar${numero ? ` #${numero}` : ""}: ${o.tipo || "sem tipo"}`,
      radarNumero: numero,
      radarTipo: o.tipo || "",
      radarLeitura: lerTextoRadar(o.descricao),
      radarDescricao: o.descricao || "",
      descricao: [o.descricao, qtd ? `${qtd} atualizaç${qtd === 1 ? "ão" : "ões"}` : ""].filter(Boolean).join(" — "),
      data: String(o.dataOcorrencia || o.criadaEm || "").slice(0, 10),
      responsavel: o.responsavel || "",
      sintetico: true,
      sinteticoRotulo: "importada do Radar",
      radar: { clienteId, ocorrenciaId: o.id },
    };
  });
}

function abrirOcorrenciaRadarDoHistorico(clienteId, ocorrenciaId) {
  quandoIlhasReactProntas(() => window.abrirOcorrenciaRadar?.(clienteId, ocorrenciaId, () => {
    // Registrou atualização: recarrega as ocorrências do Detalhado aberto.
    fichaRadarClienteId = null;
    const card = document.querySelector(".ficha-detalhado-card");
    if (card && card.isConnected && card._fichaImplantacao) {
      const impl = card._fichaImplantacao;
      obterFichaRadarOcorrencias(impl.id, true).then(() => {
        if (card.isConnected) renderFichaDetalhado(card, impl);
      });
    }
  }));
}

function fichaFlagsAtuais(implantacao) {
  return (implantacao && implantacao.flags) || [];
}

function montarFichaChatEventos(eventosReais, migracoes, chamadosConcluidos, avaliacoesWootric, flags) {
  return (eventosReais || [])
    .concat(construirEventosSinteticosFlags(flags, false))
    .concat(construirEventosSinteticosMigracao(migracoes))
    .concat(construirEventosSinteticosChamados(chamadosConcluidos))
    .concat(construirEventosSinteticosWootric(avaliacoesWootric))
    .slice()
    .sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));
}

// Cor da bolinha do rail (timeline à esquerda do chat) — mesma lógica de
// prioridade que antes virava borda do cartão: Tag primeiro, senão Setor.
function corFichaChatEvento(ev) {
  if (ev.cor) return ev.cor;
  return ev.tag ? (EVENTO_TAG_COR[ev.tag] || EVENTO_TAG_COR_PADRAO) : (IMPLANTACAO_SETOR_COR[ev.setor] || "var(--cinza-300)");
}

// Callbacks do chat — ligados por quem desenha (Detalhado, painel de
// Anotações) só durante o desenho: "editar" e "voltar a ser nota".
let fichaChatAoEditarEvento = null;
let fichaChatAoVoltarNota = null;
let fichaChatAoExcluirEvento = null;
const ICONE_VOLTAR_NOTA_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path></svg>';

// Cartão compacto do acontecimento (2026-12-04), em 2 linhas:
//   1) tag + título (negrito) + data à direita (+ editado / lápis)
//   2) autor · setor · origem (importado…) · descrição (1 linha)
// A descrição fica cortada; clicar no cartão mostra ela inteira.
function construirFichaChatMensagem(ev) {
  const bolha = document.createElement("div");
  bolha.className = "ficha-chat-mensagem" + (ev.sintetico ? " sintetico" : "");
  // Faixa de cor à esquerda = cor da tag (senão a do setor).
  bolha.style.setProperty("--ficha-chat-acento", corFichaChatEvento(ev));

  const linha1 = document.createElement("div");
  linha1.className = "ficha-chat-mensagem-linha1";
  if (ev.tag) {
    const chip = EVENTO_TAG_CHIP[ev.tag];
    const tagSpan = document.createElement("span");
    tagSpan.className = "ficha-chat-mensagem-tag";
    tagSpan.style.backgroundColor = chip ? chip.bg : "var(--cinza-100)";
    tagSpan.style.color = chip ? chip.fg : "var(--cinza-700)";
    tagSpan.textContent = ev.tag;
    linha1.appendChild(tagSpan);
  }
  if (ev.tarefa) {
    const rotulo = document.createElement("span");
    rotulo.className = "ficha-chat-mensagem-tarefa-rotulo";
    rotulo.innerHTML = ICONE_TAREFA_SVG;
    rotulo.appendChild(document.createTextNode("Tarefa"));
    linha1.appendChild(rotulo);
  }
  const titulo = document.createElement("span");
  titulo.className = "ficha-chat-mensagem-titulo";
  titulo.textContent = ev.titulo;
  titulo.title = ev.titulo || "";
  linha1.appendChild(titulo);
  if (ev.tarefa) {
    // Título da tarefa: link para os detalhes só se a pessoa ainda vê a
    // tarefa (pode_abrir, calculado no servidor); senão fica só o texto.
    const nome = ev.tarefa.titulo || "Tarefa sem título";
    let alvo;
    if (ev.tarefa.existe && ev.tarefa.podeAbrir && ev.tarefa.id) {
      alvo = document.createElement("button");
      alvo.type = "button";
      alvo.className = "ficha-chat-mensagem-tarefa-link";
      alvo.textContent = nome;
      alvo.title = "Abrir a tarefa";
      const { id, clienteId } = ev.tarefa;
      alvo.addEventListener("click", (e) => {
        e.stopPropagation();
        abrirTarefaDoHistorico(clienteId, id);
      });
    } else {
      alvo = document.createElement("span");
      alvo.className = "ficha-chat-mensagem-tarefa-excluida";
      alvo.textContent = `${nome} ${ev.tarefa.existe ? "(sem acesso)" : "(tarefa excluída)"}`;
    }
    alvo.title = alvo.title || nome;
    // Hierarquia (2026-12-14): o nome da tarefa vem primeiro e em destaque;
    // o resumo de datas ("Criada em X · ...") fica depois, secundário.
    alvo.classList.add("ficha-chat-mensagem-tarefa-nome");
    titulo.classList.add("ficha-chat-mensagem-tarefa-resumo");
    linha1.insertBefore(alvo, titulo);
  }
  if (ev.radar) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ficha-chat-mensagem-tarefa-link";
    btn.textContent = "Ver e comentar";
    btn.title = "Abrir a ocorrência do Radar (atualizações e registrar atualização)";
    const { clienteId, ocorrenciaId } = ev.radar;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      abrirOcorrenciaRadarDoHistorico(clienteId, ocorrenciaId);
    });
    linha1.appendChild(btn);
  }
  if (ev.editado_em) {
    const ed = document.createElement("span");
    ed.className = "ficha-chat-mensagem-editado";
    const quando = new Date(ev.editado_em);
    const txt = Number.isNaN(quando.getTime()) ? "" : `${quando.toLocaleDateString("pt-BR")} ${horaLocalDe(ev.editado_em)}`;
    ed.textContent = "(editado)";
    ed.title = `Editado em ${txt}${ev.editado_por ? ` por ${ev.editado_por}` : ""}`;
    linha1.appendChild(ed);
  }
  const horaEv = horaOrdemEventoChat(ev, dataLocalIsoDe);
  if (horaEv) {
    const horaSpan = document.createElement("time");
    horaSpan.className = "ficha-chat-mensagem-data";
    horaSpan.dateTime = horaEv;
    horaSpan.textContent = horaLocalDe(horaEv);
    horaSpan.title = `${formatarDataBRSimples(ev.data)} ${horaLocalDe(horaEv)}`;
    linha1.appendChild(horaSpan);
  }
  // Sem hora, a data não aparece no cartão: o divisor do dia já mostra.
  if (!ev.sintetico && ev.id && fichaChatAoEditarEvento && podeOperarFicha()) {
    const btnEditar = document.createElement("button");
    btnEditar.type = "button";
    btnEditar.className = "ficha-chat-mensagem-editar";
    btnEditar.title = "Editar acontecimento";
    btnEditar.setAttribute("aria-label", "Editar acontecimento");
    btnEditar.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';
    const cb = fichaChatAoEditarEvento;
    btnEditar.addEventListener("click", (e) => { e.stopPropagation(); cb(ev); });
    linha1.appendChild(btnEditar);
  }
  if (!ev.sintetico && ev.id && fichaChatAoExcluirEvento && podeOperarFicha()) {
    const btnExcluir = document.createElement("button");
    btnExcluir.type = "button";
    btnExcluir.className = "ficha-chat-mensagem-editar ficha-chat-mensagem-excluir";
    btnExcluir.title = "Excluir acontecimento";
    btnExcluir.setAttribute("aria-label", "Excluir acontecimento");
    btnExcluir.innerHTML = ICONE_LIXEIRA_SVG;
    const cbExcluir = fichaChatAoExcluirEvento;
    btnExcluir.addEventListener("click", (e) => { e.stopPropagation(); cbExcluir(ev, btnExcluir); });
    linha1.appendChild(btnExcluir);
  }
  if (!ev.sintetico && ev.nota_id && fichaChatAoVoltarNota && podeOperarFicha()) {
    const btnVoltar = document.createElement("button");
    btnVoltar.type = "button";
    btnVoltar.className = "ficha-chat-mensagem-editar ficha-chat-mensagem-voltar-nota";
    btnVoltar.title = "Voltar a ser nota";
    btnVoltar.setAttribute("aria-label", "Voltar a ser nota");
    btnVoltar.innerHTML = ICONE_VOLTAR_NOTA_SVG;
    const cbVoltar = fichaChatAoVoltarNota;
    btnVoltar.addEventListener("click", (e) => { e.stopPropagation(); cbVoltar(ev, btnVoltar); });
    linha1.appendChild(btnVoltar);
  }
  bolha.appendChild(linha1);

  const linha2 = document.createElement("div");
  linha2.className = "ficha-chat-mensagem-linha2";
  const partes = [];
  if (ev.responsavel) partes.push(["ficha-chat-mensagem-responsavel", ev.responsavel]);
  if (ev.setor) partes.push(["ficha-chat-mensagem-setor", ev.setor]);
  if (ev.sintetico && !ev.tarefa) partes.push(["ficha-chat-mensagem-sintetico-rotulo", ev.sinteticoRotulo || "registrado no cadastro de migração"]);
  if (ev.nota_id) {
    const quando = ev.nota_criado_em ? `${formatarDataBRSimples(dataLocalIsoDe(ev.nota_criado_em))} às ${horaLocalDe(ev.nota_criado_em)}` : "";
    partes.push(["ficha-chat-mensagem-sintetico-rotulo ficha-chat-mensagem-veio-nota", "veio de uma nota",
      `Nota de ${ev.nota_autor_nome || "Usuário"}${quando ? ` em ${quando}` : ""}`]);
  }
  partes.forEach(([classe, texto, dica]) => {
    const span = document.createElement("span");
    span.className = classe;
    span.textContent = texto;
    if (dica) span.title = dica;
    linha2.appendChild(span);
  });
  if (ev.descricao) {
    const desc = document.createElement("span");
    desc.className = "ficha-chat-mensagem-descricao";
    desc.textContent = ev.descricao;
    linha2.appendChild(desc);
    bolha.classList.add("com-descricao");
    bolha.title = "Clique para ver a descrição inteira";
    bolha.addEventListener("click", () => bolha.classList.toggle("expandido"));
  }
  if (linha2.children.length) bolha.appendChild(linha2);
  return bolha;
}

// Linha do rail (bolinha + linha vertical contínua) + o cartão da mensagem —
// é o "item" que entra na lista do chat (a linha conecta visualmente um item
// ao próximo via CSS, ver .ficha-chat-rail::before).
function construirFichaChatItem(ev) {
  const item = document.createElement("div");
  item.className = "ficha-chat-item";

  const rail = document.createElement("div");
  rail.className = "ficha-chat-rail";
  const ponto = document.createElement("span");
  ponto.className = "ficha-chat-rail-ponto";
  ponto.style.backgroundColor = corFichaChatEvento(ev);
  rail.appendChild(ponto);
  item.appendChild(rail);

  const compacta = ev.tarefa || eventoHistoricoExterno(ev);
  if (compacta) item.classList.add("ficha-chat-item-compacto");
  item.appendChild(compacta ? construirFichaChatLinhaCompacta(ev) : construirFichaChatMensagem(ev));
  return item;
}

// Etiqueta da área nas linhas compactas (cor do chip da tag).
function construirEtiquetaAreaChat(ev) {
  if (ev.tarefa) {
    const rotulo = document.createElement("span");
    rotulo.className = "ficha-chat-mensagem-tarefa-rotulo";
    rotulo.innerHTML = ICONE_TAREFA_SVG;
    rotulo.appendChild(document.createTextNode("Tarefa"));
    return rotulo;
  }
  const chip = EVENTO_TAG_CHIP[ev.tag];
  const tagSpan = document.createElement("span");
  tagSpan.className = "ficha-chat-mensagem-tag";
  tagSpan.style.backgroundColor = chip ? chip.bg : "var(--cinza-100)";
  tagSpan.style.color = chip ? chip.fg : "var(--cinza-700)";
  tagSpan.textContent = ev.tag || ev.setor || "";
  return tagSpan;
}

// Resumo de uma linha das "Outras áreas".
function resumoLinhaCompacta(ev) {
  if (ev.radar) {
    const l = ev.radarLeitura;
    if (l) return [l.participantes ? `Participantes: ${l.participantes}` : "", `Nota: ${l.nota}`].filter(Boolean).join(" · ");
    const inicio = String(ev.radarDescricao || "").replace(/\s+/g, " ").trim().slice(0, 90);
    return [ev.radarTipo || "Ocorrência", inicio].filter(Boolean).join(" — ");
  }
  if (ev.grupoAtendimentos) return ev.titulo;
  if (categoriaSuporteDoEvento(ev) === "atendimento") return `Atendimento de chat: ${ev.titulo}`;
  if (String(ev.id || "").startsWith("sintetico-chamado-")) return `Chamado: ${ev.titulo}`;
  return ev.titulo;
}

// Linha compacta (2026-12-15), sem borda de cartão: tarefas e Outras áreas
// (SSXDesk, Radar, NPS). Etiqueta da área + resumo + responsável + ação de
// sempre (abrir tarefa, "Ver e comentar"); hora quando houver. Chamados,
// atendimentos, NPS e o grupo de atendimentos abrem a descrição ao clicar.
function construirFichaChatLinhaCompacta(ev) {
  const linha = document.createElement("div");
  linha.className = "ficha-chat-compacta";
  linha.style.setProperty("--ficha-chat-acento", corFichaChatEvento(ev));
  if (ev.radar && ev.radarNumero) linha.title = `Ocorrência #${ev.radarNumero}${ev.radarTipo ? ` · ${ev.radarTipo}` : ""}`;

  const topo = document.createElement("div");
  topo.className = "ficha-chat-compacta-linha";
  topo.appendChild(construirEtiquetaAreaChat(ev));

  if (ev.tarefa) {
    const nome = ev.tarefa.titulo || "Tarefa sem título";
    let alvo;
    if (ev.tarefa.existe && ev.tarefa.podeAbrir && ev.tarefa.id) {
      alvo = document.createElement("button");
      alvo.type = "button";
      alvo.className = "ficha-chat-mensagem-tarefa-link";
      alvo.textContent = nome;
      alvo.title = "Abrir a tarefa";
      const { id, clienteId } = ev.tarefa;
      alvo.addEventListener("click", (e) => { e.stopPropagation(); abrirTarefaDoHistorico(clienteId, id); });
    } else {
      alvo = document.createElement("span");
      alvo.className = "ficha-chat-mensagem-tarefa-excluida";
      alvo.textContent = `${nome} ${ev.tarefa.existe ? "(sem acesso)" : "(tarefa excluída)"}`;
      alvo.title = nome;
    }
    alvo.classList.add("ficha-chat-mensagem-tarefa-nome");
    topo.appendChild(alvo);
  }

  const resumo = document.createElement("span");
  resumo.className = "ficha-chat-compacta-resumo";
  resumo.textContent = resumoLinhaCompacta(ev);
  if (!linha.title) resumo.title = resumo.textContent;
  topo.appendChild(resumo);

  if (ev.responsavel) {
    const resp = document.createElement("span");
    resp.className = "ficha-chat-compacta-responsavel";
    resp.textContent = ev.responsavel;
    topo.appendChild(resp);
  }
  if (ev.radar) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ficha-chat-mensagem-tarefa-link";
    btn.textContent = "Ver e comentar";
    btn.title = "Abrir a ocorrência do Radar (relatório completo, atualizações e registrar atualização)";
    const { clienteId, ocorrenciaId } = ev.radar;
    btn.addEventListener("click", (e) => { e.stopPropagation(); abrirOcorrenciaRadarDoHistorico(clienteId, ocorrenciaId); });
    topo.appendChild(btn);
  }
  if (ev.criado_em) {
    const hora = document.createElement("time");
    hora.className = "ficha-chat-mensagem-data";
    hora.dateTime = ev.criado_em;
    hora.textContent = horaLocalDe(ev.criado_em);
    topo.appendChild(hora);
  }
  linha.appendChild(topo);

  // Detalhe que abre ao clicar (não no Radar: o relatório fica no "Ver e comentar").
  let detalhe = null;
  if (ev.grupoAtendimentos) {
    detalhe = document.createElement("ul");
    detalhe.className = "ficha-chat-compacta-detalhe ficha-chat-compacta-grupo";
    ev.grupoAtendimentos.forEach((a) => {
      const li = document.createElement("li");
      const t = document.createElement("strong");
      t.textContent = a.titulo;
      li.appendChild(t);
      const texto = a.detalhe ?? a.descricao;
      if (texto) li.appendChild(document.createTextNode(` — ${texto}`));
      detalhe.appendChild(li);
    });
  } else if (!ev.radar) {
    const texto = ev.detalhe ?? ev.descricao;
    if (texto) {
      detalhe = document.createElement("p");
      detalhe.className = "ficha-chat-compacta-detalhe";
      detalhe.textContent = texto;
    }
  }
  if (detalhe) {
    linha.appendChild(detalhe);
    linha.classList.add("com-descricao");
    linha.tabIndex = 0;
    linha.setAttribute("role", "button");
    linha.setAttribute("aria-expanded", "false");
    if (!linha.title) linha.title = ev.grupoAtendimentos ? "Clique para ver os atendimentos" : "Clique para ver a descrição";
    const alternar = () => {
      const aberto = linha.classList.toggle("expandido");
      linha.setAttribute("aria-expanded", String(aberto));
    };
    linha.addEventListener("click", alternar);
    linha.addEventListener("keydown", (e) => {
      if (e.target === linha && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); alternar(); }
    });
  }
  return linha;
}

// --- Notas (Histórico → Detalhado) ---
// Na tela é "Nota" (2026-12-04); no banco/API continua "comentário".
// Nota é anotação interna: mora em /api/clientes/<id>/comentarios
// (tabela própria), aparece SÓ no Detalhado e nunca vira acontecimento —
// não entra na Timeline, nas abas por setor nem na "última ação" do cliente.
let fichaComentariosClienteId = null;
let fichaComentariosCache = [];

async function obterFichaComentarios(clienteId, forcarRecarga) {
  if (!forcarRecarga && fichaComentariosClienteId === clienteId) return fichaComentariosCache;
  const r = await fetch(`/api/clientes/${encodeURIComponent(clienteId)}/comentarios`);
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "falha ao carregar comentários");
  fichaComentariosClienteId = clienteId;
  fichaComentariosCache = data.comentarios || [];
  return fichaComentariosCache;
}

// Balão de nota (Detalhado e painel de Notas — mesmo visual nos dois).
// Ações (registrar como acontecimento / excluir) ficam no canto superior
// direito do balão e só aparecem ao passar o mouse; em tela de toque viram
// um menu "⋯" da nota.
const ICONE_ACONTECIMENTO_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13v8"></path><path d="M12 3v3"></path><path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z"></path></svg>';
const ICONE_LIXEIRA_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"></path><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>';

function construirFichaComentarioItem(c, aoExcluir, aoRegistrar, aoEditar) {
  const item = document.createElement("div");
  item.className = "ficha-chat-item ficha-chat-item-comentario";

  const rail = document.createElement("div");
  rail.className = "ficha-chat-rail";
  const ponto = document.createElement("span");
  ponto.className = "ficha-chat-rail-ponto comentario";
  rail.appendChild(ponto);
  item.appendChild(rail);

  const bolha = document.createElement("div");
  bolha.className = "ficha-comentario";

  const avatar = document.createElement("span");
  avatar.className = "ficha-comentario-avatar";
  avatar.textContent = iniciaisNome(c.autor_nome) || "?";
  avatar.setAttribute("aria-hidden", "true");
  bolha.appendChild(avatar);

  const conteudo = document.createElement("div");
  conteudo.className = "ficha-comentario-conteudo";

  const topo = document.createElement("div");
  topo.className = "ficha-comentario-topo";
  const autor = document.createElement("span");
  autor.className = "ficha-comentario-autor";
  autor.textContent = c.autor_nome || "Usuário";
  topo.appendChild(autor);
  const hora = document.createElement("time");
  hora.className = "ficha-comentario-hora";
  hora.dateTime = c.criado_em;
  hora.textContent = `${formatarDataBRSimples(dataLocalIsoDe(c.criado_em))} às ${horaLocalDe(c.criado_em)}`;
  hora.title = formatarDataHoraChamado(c.criado_em);
  topo.appendChild(hora);
  if (c.editado_em) {
    const ed = document.createElement("span");
    ed.className = "ficha-chat-mensagem-editado";
    ed.textContent = "(editado)";
    ed.title = `Editado em ${formatarDataBRSimples(dataLocalIsoDe(c.editado_em))} ${horaLocalDe(c.editado_em)}${c.editado_por ? ` por ${c.editado_por}` : ""}`;
    topo.appendChild(ed);
  }
  conteudo.appendChild(topo);

  const texto = document.createElement("p");
  texto.className = "ficha-comentario-texto";
  texto.textContent = c.texto;

  // Contato ativo com comentário (origem "contato"): aparece como nota, mas
  // sem ações — edita/exclui pelo modal de contato.
  const ehContato = c.origem === "contato";
  if (ehContato) {
    const selo = document.createElement("span");
    selo.className = "ficha-chat-mensagem-editado";
    selo.textContent = ["Contato", c.contato_canal, c.contato_resultado].filter(Boolean).join(" · ");
    topo.appendChild(selo);
  }
  const podeRegistrar = !ehContato && !!aoRegistrar && podeOperarFicha();
  const podeExcluir = !!(c.pode_excluir && aoExcluir);
  const podeEditar = !!(c.pode_excluir && aoEditar && podeOperarFicha());
  if (podeRegistrar || podeExcluir || podeEditar) {
    const acoes = document.createElement("div");
    acoes.className = "ficha-comentario-acoes";
    const btnMais = document.createElement("button");
    btnMais.type = "button";
    btnMais.className = "ficha-comentario-acao ficha-comentario-mais";
    btnMais.title = "Ações da nota";
    btnMais.setAttribute("aria-label", "Ações da nota");
    btnMais.setAttribute("aria-expanded", "false");
    btnMais.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">more_horiz</span>';
    btnMais.addEventListener("click", (e) => {
      e.stopPropagation();
      const abrir = !acoes.classList.contains("aberto");
      document.querySelectorAll(".ficha-comentario-acoes.aberto").forEach((a) => a.classList.remove("aberto"));
      acoes.classList.toggle("aberto", abrir);
      btnMais.setAttribute("aria-expanded", String(abrir));
    });
    acoes.appendChild(btnMais);
    const grupo = document.createElement("div");
    grupo.className = "ficha-comentario-acoes-grupo";
    if (podeEditar) {
      const btnEditar = document.createElement("button");
      btnEditar.type = "button";
      btnEditar.className = "ficha-comentario-acao";
      btnEditar.title = "Editar nota";
      btnEditar.setAttribute("aria-label", "Editar nota");
      btnEditar.innerHTML = ICONE_LAPIS_SVG + '<span class="ficha-comentario-acao-rotulo">Editar nota</span>';
      btnEditar.addEventListener("click", () => {
        acoes.classList.remove("aberto");
        abrirEdicaoNota(bolha, texto, c, aoEditar);
      });
      grupo.appendChild(btnEditar);
    }
    if (podeRegistrar) {
      const btnReg = document.createElement("button");
      btnReg.type = "button";
      btnReg.className = "ficha-comentario-acao";
      btnReg.title = "Transformar em acontecimento";
      btnReg.setAttribute("aria-label", "Transformar em acontecimento");
      btnReg.innerHTML = ICONE_ACONTECIMENTO_SVG + '<span class="ficha-comentario-acao-rotulo">Transformar em acontecimento</span>';
      btnReg.addEventListener("click", () => { acoes.classList.remove("aberto"); aoRegistrar(c); });
      grupo.appendChild(btnReg);
    }
    if (podeExcluir) {
      const btnExcluir = document.createElement("button");
      btnExcluir.type = "button";
      btnExcluir.className = "ficha-comentario-acao ficha-comentario-excluir";
      btnExcluir.title = "Excluir nota";
      btnExcluir.setAttribute("aria-label", "Excluir nota");
      btnExcluir.innerHTML = ICONE_LIXEIRA_SVG + '<span class="ficha-comentario-acao-rotulo">Excluir nota</span>';
      btnExcluir.addEventListener("click", () => { acoes.classList.remove("aberto"); aoExcluir(c, btnExcluir); });
      grupo.appendChild(btnExcluir);
    }
    acoes.appendChild(grupo);
    conteudo.appendChild(acoes);
  }

  conteudo.appendChild(texto);

  bolha.appendChild(conteudo);
  item.appendChild(bolha);
  return item;
}
const ICONE_LAPIS_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';

// Edição no próprio balão: o texto vira um campo com Salvar/Cancelar
// (Ctrl+Enter salva, Esc cancela). `aoEditar(nota, texto)` grava e devolve
// uma Promise; quem chamou redesenha a lista depois.
function abrirEdicaoNota(bolha, textoEl, nota, aoEditar) {
  if (bolha.querySelector(".ficha-comentario-edicao")) return;
  const form = document.createElement("form");
  form.className = "ficha-comentario-edicao";
  const campo = document.createElement("textarea");
  campo.className = "ficha-comentario-composer-texto";
  campo.maxLength = 4000;
  campo.rows = 3;
  campo.value = nota.texto;
  campo.setAttribute("aria-label", "Editar nota");
  const botoes = document.createElement("div");
  botoes.className = "ficha-comentario-edicao-acoes";
  const btnCancelar = document.createElement("button");
  btnCancelar.type = "button";
  btnCancelar.className = "btn-secondary ficha-comentario-composer-btn";
  btnCancelar.textContent = "Cancelar";
  const btnSalvar = document.createElement("button");
  btnSalvar.type = "submit";
  btnSalvar.className = "btn-primary ficha-comentario-composer-btn";
  btnSalvar.textContent = "Salvar";
  botoes.append(btnCancelar, btnSalvar);
  form.append(campo, botoes);
  const fechar = () => { form.remove(); textoEl.classList.remove("hidden"); };
  btnCancelar.addEventListener("click", fechar);
  campo.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  campo.addEventListener("input", () => { btnSalvar.disabled = !campo.value.trim(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const novo = campo.value.trim();
    if (!novo) return;
    if (novo === nota.texto) return fechar();
    btnSalvar.disabled = true;
    try {
      await aoEditar(nota, novo);
    } catch (err) {
      btnSalvar.disabled = false;
      alert(`Erro ao editar nota: ${String(err.message || err)}`);
    }
  });
  textoEl.classList.add("hidden");
  textoEl.after(form);
  campo.focus();
  campo.setSelectionRange(campo.value.length, campo.value.length);
}

// Toque fora fecha o menu "⋯" aberto de uma nota.
document.addEventListener("click", (e) => {
  if (e.target.closest && e.target.closest(".ficha-comentario-acoes")) return;
  document.querySelectorAll(".ficha-comentario-acoes.aberto").forEach((a) => a.classList.remove("aberto"));
});

function construirFichaChatDivisorData(dataIso) {
  const divisor = document.createElement("div");
  divisor.className = "ficha-chat-divisor";
  const span = document.createElement("span");
  const dataBR = formatarDataBRSimples(dataIso);
  span.textContent = !dataBR ? "Sem data" : dataIso === dataLocalIsoDe(Date.now()) ? `Hoje, ${dataBR}` : dataBR;
  divisor.appendChild(span);
  return divisor;
}

// Rola pro final só depois do nó estar de verdade no documento (scrollHeight
// de um elemento ainda desconectado vem zerado) — por isso o rAF, tanto na
// primeira montagem quanto depois de registrar um acontecimento novo.
//
// `comentarios` (opcional, só o Detalhado passa) entram misturados com os
// acontecimentos: no mesmo dia, acontecimentos (que só têm data) vêm antes
// e os comentários depois, na ordem da hora em que foram escritos.
function renderFichaChat(container, eventos, comentarios = [], opcoes = {}) {
  container.innerHTML = "";
  // Tarefa tem data e hora (criado_em): entra na ordem da hora, junto das notas.
  // Acontecimento que veio de uma nota fica na hora da nota (no mesmo dia).
  const itens = (eventos || []).map((ev) => {
    const hora = horaOrdemEventoChat(ev, dataLocalIsoDe);
    return {
      dia: ev.data || "", chave: hora ? `${ev.data || ""} 1 ${hora}` : `${ev.data || ""} 0`,
      montar: () => construirFichaChatItem(ev),
    };
  }).concat((comentarios || []).map((c) => {
    const dia = dataLocalIsoDe(c.criado_em);
    return { dia, chave: `${dia} 1 ${c.criado_em}`, montar: () => construirFichaComentarioItem(c, opcoes.aoExcluirComentario, opcoes.aoRegistrarComentario, opcoes.aoEditarComentario) };
  }));
  if (!itens.length) {
    container.appendChild(construirFichaHistoricoVazio(
      opcoes.vazioTitulo || "Nenhum acontecimento ainda",
      opcoes.vazioTexto || 'Clique em "Adicionar acontecimento" para registrar o primeiro.'
    ));
    return;
  }
  // Formato chat: mais antigo em cima, mais recente embaixo (e rola pro fim).
  itens.sort((a, b) => a.chave.localeCompare(b.chave));
  // Mensagens do mesmo dia ficam juntas sob um só divisor de data (igual
  // chat de verdade) — cada mensagem individual não repete mais a data.
  let dataAnterior = null;
  itens.forEach((it) => {
    if (it.dia !== dataAnterior) {
      container.appendChild(construirFichaChatDivisorData(it.dia));
      dataAnterior = it.dia;
    }
    container.appendChild(it.montar());
  });
  requestAnimationFrame(() => { container.scrollTop = container.scrollHeight; });
}

// --- Modal "Novo acontecimento" compartilhado pela Timeline e Detalhado ---
// Setor e Tag são chips (radio) no próprio modal; a cor de cada chip vem de
// IMPLANTACAO_SETOR_COR/EVENTO_TAG_COR (mesma cor da Timeline).
const overlayFichaChatEvento = el("overlay-ficha-chat-evento");
const formFichaChatEvento = el("form-ficha-chat-evento");
const inputFichaChatEventoTitulo = el("ficha-chat-evento-titulo");
const inputFichaChatEventoData = el("ficha-chat-evento-data");
const inputFichaChatEventoHora = el("ficha-chat-evento-hora");
const inputFichaChatEventoResponsavel = el("ficha-chat-evento-responsavel");
const textareaFichaChatEventoDescricao = el("ficha-chat-evento-descricao");
const btnSalvarFichaChatEvento = el("btn-salvar-ficha-chat-evento");
const fichaChatEventoTextoBotaoSalvar = btnSalvarFichaChatEvento.textContent;
let fichaChatEventoImplantacaoAtual = null;
let fichaChatEventoEditandoId = null;
let fichaChatEventoAoSalvar = null;
// Nota sendo transformada em acontecimento (POST .../transformar em vez de
// /eventos): a nota fica ligada ao acontecimento, sem duplicar.
let fichaChatEventoNota = null;

el("ficha-chat-evento-setores").querySelectorAll("input").forEach((input) => {
  input.parentElement.style.setProperty("--chip-cor", IMPLANTACAO_SETOR_COR[input.value] || "var(--cinza-500)");
});
el("ficha-chat-evento-tags").querySelectorAll("input").forEach((input) => {
  input.parentElement.style.setProperty("--chip-cor", (input.value && EVENTO_TAG_COR[input.value]) || EVENTO_TAG_COR_PADRAO);
});

function valorRadioFichaChatEvento(nome) {
  const marcado = formFichaChatEvento.querySelector(`input[name="${nome}"]:checked`);
  return marcado ? marcado.value : "";
}

function abrirModalFichaChatEvento(implantacao, evento = null, opcoes = {}) {
  fichaChatEventoImplantacaoAtual = implantacao;
  fichaChatEventoAoSalvar = opcoes.aoSalvar || null;
  fichaChatEventoEditandoId = evento ? evento.id : null;
  fichaChatEventoNota = (!evento && opcoes.nota) || null;
  formFichaChatEvento.reset();
  el("ficha-chat-evento-modal-titulo").textContent = evento ? "Editar acontecimento"
    : fichaChatEventoNota ? "Transformar em acontecimento" : "Novo acontecimento";
  btnSalvarFichaChatEvento.textContent = evento ? "Salvar alterações" : fichaChatEventoTextoBotaoSalvar;
  if (evento) {
    const marcar = (nome, valor) => {
      const input = [...formFichaChatEvento.querySelectorAll(`input[name="${nome}"]`)].find((i) => i.value === (valor || ""));
      if (input) input.checked = true;
    };
    marcar("ficha-chat-evento-setor", evento.setor);
    marcar("ficha-chat-evento-tag", evento.tag);
    inputFichaChatEventoTitulo.value = evento.titulo || "";
    textareaFichaChatEventoDescricao.value = evento.descricao || "";
    inputFichaChatEventoData.value = evento.data || "";
    // Hora: a que ele mostra hoje (da nota de origem ou do registro).
    inputFichaChatEventoHora.value = horaHHMMLocal(horaOrdemEventoChat(evento, dataLocalIsoDe));
    inputFichaChatEventoResponsavel.value = evento.responsavel || "";
    overlayFichaChatEvento.classList.remove("hidden");
    inputFichaChatEventoTitulo.focus();
    return;
  }
  if (opcoes.setor) {
    const inputSetor = [...formFichaChatEvento.querySelectorAll('input[name="ficha-chat-evento-setor"]')].find((i) => i.value === opcoes.setor);
    if (inputSetor) inputSetor.checked = true;
  }
  inputFichaChatEventoData.value = opcoes.data || dataLocalIsoDe(Date.now());
  // Padrão: hora atual (ou a hora da nota, ao transformar). Pode apagar.
  inputFichaChatEventoHora.value = horaHHMMLocal(opcoes.registradoEm || new Date().toISOString());
  inputFichaChatEventoResponsavel.value = opcoes.responsavel || document.body.dataset.usuarioResponsavel || "";
  if (opcoes.titulo) inputFichaChatEventoTitulo.value = opcoes.titulo;
  // Texto vindo da caixa de escrita / de uma nota vira a descrição.
  if (opcoes.descricao) textareaFichaChatEventoDescricao.value = opcoes.descricao;
  overlayFichaChatEvento.classList.remove("hidden");
  inputFichaChatEventoTitulo.focus();
}

function fecharModalFichaChatEvento() {
  overlayFichaChatEvento.classList.add("hidden");
}

el("ficha-chat-evento-modal-fechar").addEventListener("click", fecharModalFichaChatEvento);
el("ficha-chat-evento-cancelar").addEventListener("click", fecharModalFichaChatEvento);
overlayFichaChatEvento.addEventListener("keydown", (e) => {
  if (e.key === "Escape") fecharModalFichaChatEvento();
});

formFichaChatEvento.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!fichaChatEventoImplantacaoAtual) return;
  const payload = {
    setor: valorRadioFichaChatEvento("ficha-chat-evento-setor"),
    titulo: inputFichaChatEventoTitulo.value.trim(),
    tag: valorRadioFichaChatEvento("ficha-chat-evento-tag"),
    descricao: textareaFichaChatEventoDescricao.value.trim(),
    data: inputFichaChatEventoData.value,
    // Data + hora no fuso local -> instante (UTC). Sem hora = null (sem hora).
    registrado_em: isoDeDataHoraLocal(inputFichaChatEventoData.value, inputFichaChatEventoHora.value),
    responsavel: inputFichaChatEventoResponsavel.value.trim(),
  };
  if (!payload.titulo) return;
  btnSalvarFichaChatEvento.disabled = true;
  const clienteId = fichaChatEventoImplantacaoAtual.id;
  const nota = fichaChatEventoNota;
  try {
    const base = `/api/clientes/${clienteId}/eventos`;
    const url = nota ? `/api/clientes/${clienteId}/comentarios/${nota.id}/transformar`
      : fichaChatEventoEditandoId ? `${base}/${fichaChatEventoEditandoId}` : base;
    const r = await fetch(url, {
      method: fichaChatEventoEditandoId && !nota ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (nota && r.status === 409) {
        // Já transformada (clique duplo / outra aba): só sincroniza a tela.
        fecharModalFichaChatEvento();
        await fichaRegistrosMudaram(clienteId, { recarregarNotas: true });
        return;
      }
      return alert(`Erro ao registrar: ${data.error || "falha desconhecida"}`);
    }
    fecharModalFichaChatEvento();
    if (nota && fichaComentariosClienteId === clienteId) {
      fichaComentariosCache = fichaComentariosCache.filter((c) => c.id !== nota.id);
    }
    if (fichaChatEventoAoSalvar) await fichaChatEventoAoSalvar();
    // Timeline, Detalhado, painel e contador — com qualquer aba aberta.
    await fichaRegistrosMudaram(clienteId);
  } catch (err) {
    alert(`Erro ao registrar: ${String(err)}`);
  } finally {
    btnSalvarFichaChatEvento.disabled = false;
  }
});

// --- Histórico da Ficha (2026-12-04) ---
// Um nível só: seletor [Timeline | Detalhado], sem abas internas.
// - Timeline: "Caminho do cliente", como antes; filtro só de Tags.
// - Detalhado: história completa — acontecimentos registrados + automáticos
//   de migração + chamados/atendimentos (SSXDesk) + NPS (Wootric) + notas.
//   Filtros combináveis: tipo (Tudo/Acontecimentos/Notas), chips de setor
//   (reproduzem as antigas abas CS/Treinamento/Suporte/Comercial/
//   Financeiro/NPS), Tags e, só com o chip Suporte, Chamado/Atendimento/
//   Registrado.
// "Nota" é o rótulo de tela do que o banco chama de comentário
// (cliente_comentarios) — só mudou o nome exibido.

const FICHA_HISTORICO_VISOES = [["timeline", "Timeline"], ["detalhado", "Detalhado"]];
let fichaHistoricoVisao = "timeline";

// Tipo (FICHA_DETALHADO_FILTROS), setores (FICHA_HISTORICO_SETORES,
// chaveSetorHistorico), período e o filtro em si (filtrarFichaDetalhado)
// moram em ficha-historico-dados.js (funções puras, testadas).
let fichaDetalhadoFiltro = "tudo";
let fichaDetalhadoPeriodo = "tudo";
// Cliente dono dos filtros acima: trocou de cliente, os filtros voltam ao
// padrão (estadoFiltrosHistoricoDoCliente); na mesma Ficha ficam guardados.
let fichaHistoricoFiltrosClienteId = null;

// Filtro de setor (Timeline e Detalhado, mesmo estado): por exclusão, igual
// às Tags. fichaTimelineSetoresExcluidos guarda as CHAVES dos grupos
// (cs, suporte...). Setor fora de qualquer grupo nunca é escondido.
function setorHistoricoExcluido(setor, excluidos = fichaTimelineSetoresExcluidos) {
  const chave = chaveSetorHistorico(setor);
  return !!chave && excluidos.has(chave);
}
function opcoesFiltroSetorHistorico() {
  return FICHA_HISTORICO_SETORES.filter(([chave]) => chave)
    .map(([chave, rotulo, setores]) => [chave, rotulo, IMPLANTACAO_SETOR_COR[setores[0]] || "var(--cinza-500)"]);
}

const FICHA_SUPORTE_FILTROS_CATEGORIA = [
  ["", "Suporte: todos"],
  ["chamado", "Chamado"],
  ["atendimento", "Atendimento"],
  ["registrado", "Acontecimento registrado"],
];
let fichaSuporteFiltroCategoria = "";

// Texto digitado e ainda não salvo na caixa do Detalhado: sobrevive ao
// redesenho da aba (troca de filtro, chamados/NPS chegando em segundo plano).
let fichaNotaRascunho = { clienteId: null, texto: "" };

function podeOperarFicha() {
  return document.body.dataset.usuarioPerfil !== "visualizacao";
}

// Filtros do Histórico pertencem a um cliente: ao abrir o Histórico de
// outro cliente, todos voltam ao padrão (tipo, período, setor, tags, Suporte).
function garantirFiltrosHistoricoDoCliente(clienteId) {
  const atual = {
    clienteId: fichaHistoricoFiltrosClienteId,
    tipo: fichaDetalhadoFiltro,
    periodo: fichaDetalhadoPeriodo,
    categoriaSuporte: fichaSuporteFiltroCategoria,
    setoresExcluidos: fichaTimelineSetoresExcluidos,
    tagsExcluidas: fichaTimelineTagsExcluidas,
  };
  const novo = estadoFiltrosHistoricoDoCliente(atual, clienteId);
  if (novo === atual) return;
  fichaHistoricoFiltrosClienteId = novo.clienteId;
  fichaDetalhadoFiltro = novo.tipo;
  fichaDetalhadoPeriodo = novo.periodo;
  fichaSuporteFiltroCategoria = novo.categoriaSuporte;
  fichaTimelineSetoresExcluidos = novo.setoresExcluidos;
  fichaTimelineTagsExcluidas = novo.tagsExcluidas;
}

function filtrosAtuaisFichaDetalhado(categoriaSuporte) {
  return {
    setoresExcluidos: fichaTimelineSetoresExcluidos,
    tagsExcluidas: fichaTimelineTagsExcluidas,
    categoriaSuporte,
    periodo: fichaDetalhadoPeriodo,
    hoje: dataLocalIsoDe(Date.now()),
    dataLocal: dataLocalIsoDe,
  };
}

// Avisos de fonte que não carregou (ou ainda está carregando) — só quando o
// filtro atual mostraria dados dela.
function avisosFichaDetalhado(implantacao) {
  const avisos = [];
  const comExternos = fichaDetalhadoFiltro === "tudo" || fichaDetalhadoFiltro === "outras";
  const mostraChamados = comExternos && !fichaTimelineSetoresExcluidos.has("suporte");
  const mostraWootric = comExternos && !fichaTimelineSetoresExcluidos.has("nps");
  if (mostraChamados) {
    const carregando = fichaChamadosClienteId !== implantacao.id || fichaChamadosAtual === null;
    if (carregando) avisos.push("Buscando chamados e atendimentos do SSXDesk...");
    else if (fichaChamadosAtual === "erro") avisos.push(`Não foi possível carregar chamados do SSXDesk: ${fichaChamadosErro || "tente novamente mais tarde."}`);
  }
  if ((fichaDetalhadoFiltro === "tudo" || fichaDetalhadoFiltro === "tarefas")
      && fichaTarefasHistClienteId === implantacao.id && fichaTarefasHistErro) {
    avisos.push("Não foi possível carregar as tarefas do cliente. Clique em Atualizar para tentar de novo.");
  }
  if (comExternos && !fichaTimelineSetoresExcluidos.has("treinamento")
      && fichaRadarClienteId === implantacao.id && fichaRadarErro) {
    avisos.push("Não foi possível carregar as ocorrências do Radar. Clique em Atualizar para tentar de novo.");
  }
  if (mostraWootric && fichaWootricClienteId === implantacao.id && fichaWootricAtual === "erro") {
    avisos.push("Não foi possível carregar as avaliações da Wootric. Os acontecimentos NPS registrados continuam disponíveis.");
  }
  return avisos;
}

function renderFichaDetalhado(card, implantacao) {
  const migracoes = (fichaClienteAtual && fichaClienteAtual.migracoes) || [];
  const eventos = montarFichaChatEventos(
    fichaTimelineClienteIdCache === implantacao.id ? fichaTimelineEventosCache : [], migracoes,
    fichaChamadosConcluidosAtuais(implantacao.id), fichaWootricAtuaisValidas(implantacao.id),
    fichaFlagsAtuais(implantacao)
  ).concat(construirEventosSinteticosTarefas(fichaTarefasHistClienteId === implantacao.id ? fichaTarefasHistCache : [], implantacao.id))
    .concat(construirEventosSinteticosRadar(fichaRadarClienteId === implantacao.id ? fichaRadarOcorrencias : [], implantacao.id));
  const notas = fichaComentariosClienteId === implantacao.id ? fichaComentariosCache : [];
  // Select do Suporte: só em Tudo/Outras áreas e se o cliente tem registro
  // do Suporte; escondido, não filtra nada.
  const comSuporte = mostrarFiltroSuporte(fichaDetalhadoFiltro, eventos, fichaTimelineSetoresExcluidos);
  if (card._fichaSuporteSelect) card._fichaSuporteSelect.classList.toggle("hidden", !comSuporte);
  const porTipo = filtrarFichaDetalhado(eventos, notas, filtrosAtuaisFichaDetalhado(comSuporte ? fichaSuporteFiltroCategoria : ""));

  // Contadores somam cada item solto (antes de agrupar atendimentos).
  FICHA_DETALHADO_FILTROS.forEach(([chave]) => {
    const grupo = porTipo[chave];
    card._fichaDetalhadoContadores[chave].textContent = String(grupo.eventos.length + grupo.notas.length);
  });

  card._fichaDetalhadoAvisos.innerHTML = "";
  avisosFichaDetalhado(implantacao).forEach((texto) => {
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = texto;
    card._fichaDetalhadoAvisos.appendChild(p);
  });

  const filtroAtivo = fichaTimelineSetoresExcluidos.size > 0 || (comSuporte && fichaSuporteFiltroCategoria)
    || fichaTimelineTagsExcluidas.size > 0 || fichaDetalhadoPeriodo !== "tudo";
  const atual = porTipo[fichaDetalhadoFiltro] || porTipo.tudo;
  fichaChatAoEditarEvento = (ev) => abrirModalFichaChatEvento(implantacao, ev);
  fichaChatAoVoltarNota = (ev, btn) => voltarEventoANota(implantacao, ev, btn);
  fichaChatAoExcluirEvento = (ev, btn) => excluirEventoFicha(implantacao, ev, btn);
  renderFichaChat(card._fichaChatLista, agruparAtendimentosChat(atual.eventos), atual.notas, {
    aoExcluirComentario: (c, btn) => excluirFichaComentario(implantacao, c, btn),
    aoRegistrarComentario: (c) => transformarNotaEmAcontecimento(implantacao, c),
    aoEditarComentario: (c, texto) => editarNotaFicha(implantacao.id, c, texto),
    vazioTitulo: filtroAtivo ? "Nada com esses filtros"
      : fichaDetalhadoFiltro === "notas" ? "Nenhuma nota ainda"
      : fichaDetalhadoFiltro === "tarefas" ? "Nenhuma tarefa deste cliente ainda"
      : fichaDetalhadoFiltro === "outras" ? "Nada de outras áreas ainda" : "Nada registrado ainda",
    vazioTexto: filtroAtivo ? "Troque o período, o setor ou as tags para ver mais registros."
      : fichaDetalhadoFiltro === "outras" ? "Chamados e atendimentos do SSXDesk, ocorrências do Radar e NPS aparecem aqui."
      : fichaDetalhadoFiltro === "notas" ? "Escreva no campo abaixo — notas ficam só aqui, fora da Timeline."
      : fichaDetalhadoFiltro === "tarefas" ? "Tarefas vinculadas a este cliente aparecem aqui quando são criadas, concluídas, canceladas ou reabertas."
      : "Registre um acontecimento ou escreva uma nota no campo abaixo.",
  });
  fichaChatAoEditarEvento = null;
  fichaChatAoVoltarNota = null;
  fichaChatAoExcluirEvento = null;
}

async function carregarFichaDetalhadoChat(implantacao, forcarRecarga, card) {
  const chatEl = card._fichaChatLista;
  chatEl.innerHTML = '<p class="placeholder">Carregando...</p>';
  try {
    await Promise.all([
      obterFichaTimelineEventos(implantacao.id, forcarRecarga),
      obterFichaComentarios(implantacao.id, forcarRecarga),
      obterFichaTarefasHistorico(implantacao.id, forcarRecarga),
      obterFichaRadarOcorrencias(implantacao.id, forcarRecarga),
    ]);
    renderFichaDetalhado(card, implantacao);
  } catch (err) {
    mostrarErroEmNode(chatEl, String(err));
  }
}

// Notas mudaram (criada/excluída/editada): redesenha quem estiver mostrando
// elas. Ponto único de aviso — painel de Anotações, contador e Histórico.
function fichaNotasMudaram(clienteId) {
  atualizarContadorNotas(clienteId);
  if (painelNotasAberto() && painelNotasCliente?.id === clienteId) renderPainelNotas();
  if (fichaAbaAtual === "historico" && fichaClienteAtual?.implantacao?.id === clienteId) {
    mostrarFichaAba("historico");
  }
}

// Acontecimentos (e talvez notas) mudaram: recarrega o que for preciso e
// avisa todo mundo (Timeline, Detalhado, painel, contador), com qualquer aba
// da Ficha aberta. `recarregarNotas`: busca as notas de novo no servidor
// (ex.: a nota reapareceu ao excluir o acontecimento).
async function fichaRegistrosMudaram(clienteId, opcoes = {}) {
  invalidarCacheFichaTimeline(clienteId);
  const tarefas = [obterFichaTimelineEventos(clienteId, true)];
  if (opcoes.recarregarNotas) tarefas.push(obterFichaComentarios(clienteId, true));
  try { await Promise.all(tarefas); } catch (_) { /* quem desenhar mostra o erro */ }
  fichaNotasMudaram(clienteId);
}

function transformarNotaEmAcontecimento(implantacao, nota) {
  const setores = [...formFichaChatEvento.querySelectorAll('input[name="ficha-chat-evento-setor"]')].map((i) => i.value);
  const dados = dadosAcontecimentoDaNota(nota, setores, dataLocalIsoDe);
  abrirModalFichaChatEvento(implantacao, null, { ...dados, setor: dados.setor || undefined, registradoEm: nota.criado_em, nota });
}

async function voltarEventoANota(implantacao, ev, btn) {
  if (!confirm("Voltar a ser nota?\n\nO título, o setor e a tag deste acontecimento serão descartados. "
    + "A descrição (ou, se estiver vazia, o texto original) volta como nota, e ele sai da Timeline.")) return;
  if (btn) btn.disabled = true;
  try {
    const r = await fetch(`/api/clientes/${implantacao.id}/eventos/${ev.id}/voltar-nota`, { method: "POST" });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (btn) btn.disabled = false;
      return alert(`Erro: ${data.error || "falha desconhecida"}`);
    }
    if (fichaComentariosClienteId === implantacao.id) {
      fichaComentariosCache = fichaComentariosCache.filter((c) => c.id !== data.comentario.id).concat([data.comentario]);
    }
    await fichaRegistrosMudaram(implantacao.id);
  } catch (err) {
    if (btn) btn.disabled = false;
    alert(`Erro: ${String(err)}`);
  }
}

// Excluir acontecimento (Detalhado e Anotações). Se veio de uma nota, avisa:
// a nota volta a aparecer (o servidor solta o vínculo).
async function excluirEventoFicha(implantacao, ev, btn) {
  const aviso = ev.nota_id
    ? "\n\nEle veio de uma nota: a nota volta a aparecer nas Anotações e no Detalhado."
    : "\n\nEle sai da Timeline e do Histórico.";
  if (!confirm(`Excluir o acontecimento "${ev.titulo}"?${aviso}`)) return;
  if (btn) btn.disabled = true;
  try {
    const r = await fetch(`/api/clientes/${implantacao.id}/eventos/${ev.id}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      if (btn) btn.disabled = false;
      return alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`);
    }
    await fichaRegistrosMudaram(implantacao.id, { recarregarNotas: !!ev.nota_id });
  } catch (err) {
    if (btn) btn.disabled = false;
    alert(`Erro ao excluir: ${String(err)}`);
  }
}

async function editarNotaFicha(clienteId, nota, texto) {
  const r = await fetch(`/api/clientes/${clienteId}/comentarios/${nota.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texto }),
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "falha desconhecida");
  if (fichaComentariosClienteId === clienteId) {
    fichaComentariosCache = fichaComentariosCache.map((c) => (c.id === nota.id ? data.comentario : c));
  }
  fichaNotasMudaram(clienteId);
}

// Grava uma nota e atualiza o cache compartilhado. Usado pela caixa do
// Detalhado (e, na etapa 5, pelo painel de Notas). Lança erro se falhar.
async function salvarNotaFicha(clienteId, texto) {
  const r = await fetch(`/api/clientes/${clienteId}/comentarios`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texto }),
  });
  const data = await parseJsonResponse(r);
  if (!data.ok) throw new Error(data.error || "falha desconhecida");
  if (fichaComentariosClienteId === clienteId) fichaComentariosCache = fichaComentariosCache.concat([data.comentario]);
  fichaNotasMudaram(clienteId);
  return data.comentario;
}

// --- Painel lateral "Anotações" da Ficha (2026-12-04; 2026-12-15) ---
// Drawer por cima do conteúdo (position: fixed, ~380px; tela inteira no
// celular): não empurra nem redimensiona a página — nenhuma aba muda de
// layout ao abrir/fechar (a Timeline, que recalcula pela largura, nem
// percebe). Painel do dia: notas + acontecimentos de Hoje ou dos últimos
// 7 dias (sem chamados, NPS, Radar nem tarefas), com os MESMOS caches do
// Histórico (fichaComentariosCache, fichaTimelineEventosCache).
// O número do botão continua sendo o total de notas.
// Desligável em produção: NOTAS_PAINEL_ATIVO=0 (app.py) esconde o botão.
let painelNotasCliente = null;
let painelNotasRascunho = { clienteId: null, texto: "" };
const PAINEL_ANOTACOES_MODOS = [["hoje", "Hoje"], ["7dias", "7 dias"]];
let painelNotasModo = "hoje";

function painelNotasHabilitado() {
  return document.body.dataset.painelNotas === "1";
}

function painelNotasAberto() {
  const painel = el("painel-notas");
  return !!painel && !painel.classList.contains("hidden");
}

// Botão "Notas (N)" do cabeçalho da Ficha, ao lado do lápis.
function construirBotaoNotasCabecalho(implantacao) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary ficha-header-notas";
  btn.id = "ficha-header-notas";
  btn.title = "Anotações do cliente";
  btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">sticky_note_2</span><span class="ficha-header-notas-texto">Anotações</span>';
  btn.addEventListener("click", () => abrirPainelNotas(implantacao));
  // Contagem: do cache se já carregado pra este cliente; senão busca.
  if (fichaComentariosClienteId === implantacao.id) {
    atualizarContadorNotas(implantacao.id, btn);
  } else {
    obterFichaComentarios(implantacao.id, false)
      .then(() => atualizarContadorNotas(implantacao.id))
      .catch(() => {});
  }
  return btn;
}

// `btn`: o botão recém-criado (ainda fora da página); sem ele, usa o do
// cabeçalho atual — só se o cabeçalho for deste mesmo cliente.
function atualizarContadorNotas(clienteId, btn) {
  if (fichaComentariosClienteId !== clienteId) return;
  const n = fichaComentariosCache.length;
  if (!btn && fichaClienteAtual?.implantacao?.id === clienteId) btn = el("ficha-header-notas");
  if (btn) {
    btn.querySelector(".ficha-header-notas-texto").textContent = `Anotações (${n})`;
    btn.setAttribute("aria-label", `Anotações do cliente: ${n} nota${n === 1 ? "" : "s"}`);
    btn.title = `Anotações do cliente (${n} nota${n === 1 ? "" : "s"})`;
  }
  const contador = el("painel-notas-contador");
  if (contador && painelNotasCliente?.id === clienteId) contador.textContent = `(${n})`;
}

async function abrirPainelNotas(implantacao) {
  if (!implantacao) return;
  painelNotasCliente = implantacao;
  painelNotasModo = "hoje";
  const painel = el("painel-notas");
  montarBarraPainelNotas();
  const rodape = el("painel-notas-rodape");
  rodape.innerHTML = "";
  let composer = null;
  if (podeOperarFicha()) {
    composer = construirComposerNota(implantacao, {
      classe: "painel-notas-composer",
      placeholder: "O que está acontecendo com o cliente hoje?",
      rotuloSalvar: "Salvar nota",
      comAcontecimento: true,
      rotuloAcontecimento: "Acontecimento",
      dica: "Ctrl+Enter salva",
      rascunho: {
        ler: () => (painelNotasRascunho.clienteId === implantacao.id ? painelNotasRascunho.texto : ""),
        gravar: (texto) => { painelNotasRascunho = { clienteId: implantacao.id, texto }; },
      },
    });
    rodape.appendChild(composer);
  }
  rodape.classList.toggle("hidden", !composer);
  el("painel-notas-fundo").classList.remove("hidden");
  painel.classList.remove("hidden");
  el("ficha-header-notas")?.setAttribute("aria-expanded", "true");
  if (composer) { composer._ajustar(); composer._focar(); } else el("painel-notas-fechar").focus({ preventScroll: true });

  const lista = el("painel-notas-lista");
  if (fichaComentariosClienteId !== implantacao.id || fichaTimelineClienteIdCache !== implantacao.id) {
    lista.innerHTML = '<p class="placeholder">Carregando...</p>';
    try {
      await Promise.all([
        obterFichaComentarios(implantacao.id, false),
        obterFichaTimelineEventos(implantacao.id, false),
      ]);
      if (painelNotasCliente !== implantacao) return;
    } catch (err) {
      lista.innerHTML = "";
      mostrarErroEmNode(lista, String(err));
      return;
    }
  }
  renderPainelNotas();
}

function fecharPainelNotas() {
  if (!painelNotasAberto()) return;
  el("painel-notas").classList.add("hidden");
  el("painel-notas-fundo").classList.add("hidden");
  const btn = el("ficha-header-notas");
  if (btn) {
    btn.setAttribute("aria-expanded", "false");
    // Sem rolar: o foco volta ao botão sem mexer na posição da página.
    if (telaNavAtual === "ficha") btn.focus({ preventScroll: true });
  }
}

// Barra do painel: [Hoje | 7 dias] + "Ver histórico completo".
function montarBarraPainelNotas() {
  const barra = el("painel-notas-barra");
  if (!barra) return;
  barra.innerHTML = "";
  barra.appendChild(construirSeletorSegmentadoFicha(PAINEL_ANOTACOES_MODOS, painelNotasModo, (modo) => {
    painelNotasModo = modo;
    montarBarraPainelNotas();
    renderPainelNotas();
  }, "Período das anotações"));
  barra.appendChild(construirLinkHistoricoCompleto());
}

function construirLinkHistoricoCompleto() {
  const link = document.createElement("button");
  link.type = "button";
  link.className = "painel-notas-link";
  link.textContent = "Ver histórico completo";
  link.addEventListener("click", abrirHistoricoCompletoDoPainel);
  return link;
}

function abrirHistoricoCompletoDoPainel() {
  fecharPainelNotas();
  fichaHistoricoVisao = "detalhado";
  mostrarFichaAba("historico");
}

// Formato chat: mais antigo em cima, mais recente embaixo (junto da caixa),
// abrindo já rolado até o fim, com divisor por dia. Mesmos balões (nota) e
// cartões (acontecimento) do Detalhado.
function renderPainelNotas() {
  const implantacao = painelNotasCliente;
  const lista = el("painel-notas-lista");
  if (!implantacao || !lista) return;
  lista.innerHTML = "";
  atualizarContadorNotas(implantacao.id);
  const notas = fichaComentariosClienteId === implantacao.id ? fichaComentariosCache : [];
  const eventos = fichaTimelineClienteIdCache === implantacao.id ? fichaTimelineEventosCache : [];
  const hoje = dataLocalIsoDe(Date.now());
  const itens = itensPainelAnotacoes(eventos, notas, painelNotasModo, hoje, dataLocalIsoDe);
  if (!itens.eventos.length && !itens.notas.length) {
    lista.appendChild(construirPainelNotasVazio(itens.ultimoDia));
    return;
  }
  fichaChatAoEditarEvento = podeOperarFicha() ? (ev) => abrirModalFichaChatEvento(implantacao, ev) : null;
  fichaChatAoVoltarNota = (ev, btn) => voltarEventoANota(implantacao, ev, btn);
  fichaChatAoExcluirEvento = (ev, btn) => excluirEventoFicha(implantacao, ev, btn);
  try {
    renderFichaChat(lista, itens.eventos, itens.notas, {
      aoExcluirComentario: (nota, btn) => excluirFichaComentario(implantacao, nota, btn),
      aoRegistrarComentario: (nota) => transformarNotaEmAcontecimento(implantacao, nota),
      aoEditarComentario: (nota, texto) => editarNotaFicha(implantacao.id, nota, texto),
    });
  } finally {
    fichaChatAoEditarEvento = null;
    fichaChatAoVoltarNota = null;
    fichaChatAoExcluirEvento = null;
  }
  lista.querySelectorAll(".ficha-chat-item").forEach((item) => item.classList.add("painel-notas-item"));
}

// Sem nada no período: data do último registro + atalhos.
function construirPainelNotasVazio(ultimoDia) {
  const hoje = painelNotasModo === "hoje";
  const vazio = construirFichaHistoricoVazio(
    hoje ? "Nada anotado hoje" : "Nada anotado nos últimos 7 dias",
    ultimoDia ? `Último registro em ${formatarDataBRSimples(ultimoDia)}.` : "Este cliente ainda não tem notas nem acontecimentos."
  );
  if (ultimoDia) {
    const atalhos = document.createElement("div");
    atalhos.className = "painel-notas-vazio-atalhos";
    if (hoje) {
      const ver7 = document.createElement("button");
      ver7.type = "button";
      ver7.className = "painel-notas-link";
      ver7.textContent = "Ver 7 dias";
      ver7.addEventListener("click", () => {
        painelNotasModo = "7dias";
        montarBarraPainelNotas();
        renderPainelNotas();
      });
      atalhos.appendChild(ver7);
    }
    atalhos.appendChild(construirLinkHistoricoCompleto());
    vazio.appendChild(atalhos);
  }
  return vazio;
}

el("painel-notas-fechar").addEventListener("click", fecharPainelNotas);
el("painel-notas-fundo").addEventListener("click", fecharPainelNotas);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !painelNotasAberto()) return;
  // Esc dentro de um modal (ex.: "Novo acontecimento" aberto pelo painel)
  // fecha só o modal.
  if (e.target.closest && e.target.closest(".overlay")) return;
  if (document.querySelector(".overlay:not(.hidden)")) return;
  fecharPainelNotas();
});
async function excluirFichaComentario(implantacao, comentario, btn) {
  if (!confirm("Excluir esta nota?")) return;
  btn.disabled = true;
  try {
    const r = await fetch(`/api/clientes/${implantacao.id}/comentarios/${comentario.id}`, { method: "DELETE" });
    const data = await parseJsonResponse(r);
    if (!data.ok) {
      btn.disabled = false;
      return alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`);
    }
    if (fichaComentariosClienteId === implantacao.id) {
      fichaComentariosCache = fichaComentariosCache.filter((c) => c.id !== comentario.id);
    }
    fichaNotasMudaram(implantacao.id);
  } catch (err) {
    btn.disabled = false;
    alert(`Erro ao excluir: ${String(err)}`);
  }
}

// Caixa de escrita de nota — componente único (Detalhado e painel de Anotações).
// opcoes: rascunho {ler(), gravar(texto)}, placeholder, rotuloSalvar, dica,
// classe, comAcontecimento (botão que abre a janela de acontecimento com o
// texto digitado; rótulo em rotuloAcontecimento), aoSalvar.
function construirComposerNota(implantacao, opcoes = {}) {
  const rascunho = opcoes.rascunho || {
    ler: () => (fichaNotaRascunho.clienteId === implantacao.id ? fichaNotaRascunho.texto : ""),
    gravar: (texto) => { fichaNotaRascunho = { clienteId: implantacao.id, texto }; },
  };
  const composer = document.createElement("form");
  composer.className = "ficha-comentario-composer" + (opcoes.classe ? ` ${opcoes.classe}` : "");

  const textarea = document.createElement("textarea");
  textarea.className = "ficha-comentario-composer-texto";
  textarea.rows = 1;
  textarea.maxLength = 4000;
  textarea.placeholder = opcoes.placeholder || "Escreva uma nota…";
  textarea.setAttribute("aria-label", "Nova nota");
  textarea.value = rascunho.ler();
  composer.appendChild(textarea);

  const acoes = document.createElement("div");
  acoes.className = "ficha-comentario-composer-acoes";
  const dica = document.createElement("span");
  dica.className = "ficha-comentario-composer-dica";
  dica.textContent = opcoes.dica || "Ctrl + Enter salva a nota";
  acoes.appendChild(dica);

  if (opcoes.comAcontecimento) {
  const btnAcontecimento = document.createElement("button");
  btnAcontecimento.type = "button";
  btnAcontecimento.className = "btn-secondary ficha-comentario-composer-btn";
  btnAcontecimento.title = "Registrar um acontecimento (entra na Timeline)";
  btnAcontecimento.innerHTML = `${ICONE_ACONTECIMENTO_SVG}<span>${opcoes.rotuloAcontecimento || "Registrar acontecimento"}</span>`;
  btnAcontecimento.addEventListener("click", () => {
    abrirModalFichaChatEvento(implantacao, null, {
      descricao: textarea.value.trim(),
      // Registrou: limpa o rascunho E o campo (no painel a caixa continua na tela).
      aoSalvar: () => {
        rascunho.gravar("");
        textarea.value = "";
        ajustarAltura();
      },
    });
  });
  acoes.appendChild(btnAcontecimento);
  }

  const btnEnviar = document.createElement("button");
  btnEnviar.type = "submit";
  btnEnviar.className = "btn-primary ficha-comentario-composer-btn";
  btnEnviar.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><span>${opcoes.rotuloSalvar || "Salvar nota"}</span>`;
  acoes.appendChild(btnEnviar);
  composer.appendChild(acoes);

  // Cresce com o texto até um limite (depois rola dentro do próprio campo).
  let enviando = false;
  const ajustarAltura = () => {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 112)}px`; // ~5 linhas
    // Barra de rolagem só quando passa do limite.
    textarea.style.overflowY = textarea.scrollHeight > 112 ? "auto" : "hidden";
    btnEnviar.disabled = enviando || !textarea.value.trim();
  };
  textarea.addEventListener("input", () => {
    rascunho.gravar(textarea.value);
    ajustarAltura();
  });
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      composer.requestSubmit();
    }
  });
  requestAnimationFrame(ajustarAltura);

  composer.addEventListener("submit", async (e) => {
    e.preventDefault();
    const texto = textarea.value.trim();
    if (!texto || enviando) return;
    enviando = true;
    btnEnviar.disabled = true;
    textarea.disabled = true;
    try {
      rascunho.gravar("");
      await salvarNotaFicha(implantacao.id, texto);
      // Se a caixa continua na tela (painel), limpa e devolve o foco.
      enviando = false;
      textarea.disabled = false;
      textarea.value = "";
      ajustarAltura();
      if (composer.isConnected) textarea.focus({ preventScroll: true });
      opcoes.aoSalvar?.();
    } catch (err) {
      rascunho.gravar(texto);
      alert(`Erro ao salvar nota: ${String(err.message || err)}`);
      enviando = false;
      textarea.disabled = false;
      ajustarAltura();
    }
  });
  composer._focar = () => textarea.focus({ preventScroll: true });
  composer._ajustar = ajustarAltura;
  return composer;
}

function construirFichaDetalhadoComposer(implantacao) {
  return construirComposerNota(implantacao, {
    comAcontecimento: true,
    placeholder: "Escreva uma nota… (não entra na Timeline)",
  });
}

// Controle segmentado (mesmo visual do filtro de tipo do Detalhado).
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

// `barra`: a linha de controles do Histórico (já com [Timeline | Detalhado]);
// tipo, setor, subfiltro do Suporte, Tags, Atualizar e ⓘ entram nela.
function construirFichaDetalhadoChat(implantacao, barra) {
  const card = document.createElement("div");
  card.className = "ficha-painel ficha-detalhado-card";

  if (!implantacao) {
    card.appendChild(construirFichaHistoricoVazio(
      "Sem Implantação",
      "Esse cliente não tem Implantação — não há histórico detalhado pra mostrar."
    ));
    return card;
  }

  // Tipo (com contadores).
  const tipos = construirSeletorSegmentadoFicha(FICHA_DETALHADO_FILTROS, fichaDetalhadoFiltro, (chave) => {
    fichaDetalhadoFiltro = chave;
    mostrarFichaAba("historico");
  }, "Tipo de registro");
  card._fichaDetalhadoContadores = {};
  Object.entries(tipos._botoes).forEach(([chave, btn]) => {
    const contador = document.createElement("span");
    contador.className = "ficha-detalhado-filtro-contador";
    contador.textContent = "–";
    btn.appendChild(contador);
    card._fichaDetalhadoContadores[chave] = contador;
  });
  barra.appendChild(tipos);

  // Suporte: Chamado / Atendimento / Registrado — visível só em Tudo/Outras
  // áreas e com registro do Suporte (renderFichaDetalhado decide).
  {
    const selectCategoria = document.createElement("select");
    selectCategoria.className = "ficha-historico-select hidden";
    selectCategoria.setAttribute("aria-label", "Tipo no suporte");
    FICHA_SUPORTE_FILTROS_CATEGORIA.forEach(([valor, rotulo]) => {
      const opt = document.createElement("option");
      opt.value = valor;
      opt.textContent = rotulo;
      selectCategoria.appendChild(opt);
    });
    selectCategoria.value = fichaSuporteFiltroCategoria;
    selectCategoria.classList.toggle("ativo", !!fichaSuporteFiltroCategoria);
    selectCategoria.addEventListener("change", () => {
      fichaSuporteFiltroCategoria = selectCategoria.value;
      mostrarFichaAba("historico");
    });
    barra.appendChild(selectCategoria);
    card._fichaSuporteSelect = selectCategoria;
  }

  // Tags (mesmo filtro da Timeline) + Atualizar + ⓘ, à direita.
  const direita = document.createElement("div");
  direita.className = "ficha-historico-topo-direita";
  const opcoesTags = EVENTO_TAGS_FILTRAVEIS.map(([nome, cor]) => [nome, nome, cor])
    .concat([[FICHA_TIMELINE_SEM_TAG, "(Sem tag)", EVENTO_TAG_COR_PADRAO]]);
  direita.appendChild(construirFiltroExcelCheckbox("Setor", opcoesFiltroSetorHistorico(), fichaTimelineSetoresExcluidos, () => mostrarFichaAba("historico")));
  direita.appendChild(construirFiltroExcelCheckbox("Tags", opcoesTags, fichaTimelineTagsExcluidas, () => renderFichaDetalhado(card, implantacao)));
  direita.appendChild(construirFiltroExcelUnico("Período", FICHA_DETALHADO_PERIODOS, fichaDetalhadoPeriodo, (valor) => {
    fichaDetalhadoPeriodo = valor;
    renderFichaDetalhado(card, implantacao);
  }));
  direita.appendChild(construirBotaoAtualizarHistorico(() => carregarFichaDetalhadoChat(implantacao, true, card)));
  direita.appendChild(construirInfoHistorico(
    "Acontecimento: entra na Timeline. Nota: anotação interna, só aparece aqui. Equipe: acontecimentos + notas. Tarefa: momentos das tarefas vinculadas ao cliente, só leitura. Outras áreas: chamados e atendimentos do SSXDesk, ocorrências do Radar e NPS."
  ));
  barra.appendChild(direita);

  const avisos = document.createElement("div");
  avisos.className = "ficha-detalhado-avisos";
  card.appendChild(avisos);
  card._fichaDetalhadoAvisos = avisos;

  const chat = document.createElement("div");
  chat.className = "ficha-chat-lista";
  card.appendChild(chat);
  card._fichaChatLista = chat;

  // Caixa de escrita fixa no rodapé (formato chat).
  if (podeOperarFicha()) card.appendChild(construirFichaDetalhadoComposer(implantacao));

  card._fichaImplantacao = implantacao;
  if (fichaTimelineClienteIdCache === implantacao.id && fichaComentariosClienteId === implantacao.id
      && fichaTarefasHistClienteId === implantacao.id && fichaRadarClienteId === implantacao.id) {
    renderFichaDetalhado(card, implantacao);
  } else {
    carregarFichaDetalhadoChat(implantacao, false, card);
  }
  return card;
}

// Atualizar (só ícone) e ⓘ da barra do Histórico — mesmos nas duas visões.
function construirBotaoAtualizarHistorico(aoClicar) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary ficha-historico-btn-icone";
  btn.title = "Atualizar";
  btn.setAttribute("aria-label", "Atualizar");
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>';
  btn.addEventListener("click", aoClicar);
  return btn;
}

function construirInfoHistorico(texto) {
  const info = document.createElement("span");
  info.className = "material-symbols-outlined ficha-historico-info";
  info.textContent = "info";
  info.tabIndex = 0;
  info.title = texto;
  info.setAttribute("aria-label", texto);
  return info;
}

function construirFichaHistorico(implantacao) {
  garantirFiltrosHistoricoDoCliente(implantacao ? implantacao.id : null);
  const wrap = document.createElement("div");
  wrap.className = "ficha-historico-wrap";
  const topo = document.createElement("div");
  topo.className = "ficha-historico-topo";
  topo.appendChild(construirSeletorSegmentadoFicha(FICHA_HISTORICO_VISOES, fichaHistoricoVisao, (chave) => {
    fichaHistoricoVisao = chave;
    mostrarFichaAba("historico");
  }, "Visualização do histórico"));
  wrap.appendChild(topo);
  wrap.appendChild(fichaHistoricoVisao === "detalhado"
    ? construirFichaDetalhadoChat(implantacao, topo)
    : construirFichaTimelineCard(implantacao, topo));
  return wrap;
}

